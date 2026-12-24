"""Selects under supervised trial: the mounting orientation of an isolated head (DP 133, cloud
MQTT) and the valve exercise day of a head (attribute 0x4010, local tunnel).

Orientation (Zigbee2MQTT ``thermostat_orientation``, the app's "mounting vertical / horizontal")
is a CANDIDATE on Tuya cloud MQTT, closed by default. The select exists only while its supervised
trial is armed for the designated isolated head of a verified model, with the local tunnel on
(docs/first-write-procedure.md):

- state: the head's own flag (Danfoss attribute 0x4014), read through the local tunnel by the
  daily settings pass or by the read-back after a write; never the cloud's DP 133, which is only
  shown as the ``cloud_value`` attribute for the cross-check;
- write: ``{"133": "Vertical" | "Horizontal"}`` over cloud MQTT, confirmed by reading the flag
  back through the tunnel (``mqtt_write.async_mqtt_write_orientation``);
- after a write that sent its frame without being confirmed, the select is unavailable until the
  head is read again: the value shown before can no longer be trusted.

The meaning of the flag (false horizontal, true vertical) is Zigbee2MQTT's, not established here.

Valve exercise day (Zigbee2MQTT ``day_of_week`` of the valve exercise): written through the local
tunnel with the time it already has (read from the head first), by the descale service's path, and
read back through the tunnel (``local_write``). Exists only while its local-tunnel trial is armed
for the designated head. An undefined day (raw 7) reads unknown.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import dt as dt_util
from pydanfoss_cloud.local import tunnel
from pydanfoss_cloud.mqtt_client import CloudMqttLink

from .const import (
    DATA_COORDINATOR,
    DATA_LOCAL,
    DATA_MQTT_LINK,
    DOMAIN,
    DP_ORIENTATION,
)
from .coordinator import DanfossCoordinator, DanfossLocalCoordinator
from .entity import (
    TRIAL_PATH_MQTT,
    DanfossLocalTrialEntity,
    DanfossTrialEntity,
    remove_registry_entries,
)
from .local_write import async_local_write_valve_exercise, local_trial_split
from .mqtt_companion import CompanionBridgeError
from .mqtt_write import (
    ORIENTATION_FLAG,
    async_mqtt_write_orientation,
    supervised_for,
    trial_dp_armed,
)

# Option (HA state) -> value of the app's frame.
_OPTIONS = {"horizontal": "Horizontal", "vertical": "Vertical"}


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    data = hass.data[DOMAIN][entry.entry_id]
    coordinator: DanfossCoordinator = data[DATA_COORDINATOR]
    local: DanfossLocalCoordinator | None = data.get(DATA_LOCAL)
    link: CloudMqttLink | None = data.get(DATA_MQTT_LINK)
    gws = local.manager.gateway_ids if local is not None else set()

    entities: list[SelectEntity] = []
    closed: list[str] = []
    for dev in coordinator.data.values():
        if not dev.is_head:
            continue
        uid = f"{dev.id}_orientation_setting"
        addressable = bool(dev.node_id) and dev.mesh_id in gws
        if not (
            local is not None
            and addressable
            and trial_dp_armed(data, coordinator, dev, DP_ORIENTATION)
        ):
            closed.append(uid)  # trial disarmed or moved, or no tunnel to confirm with
        elif link is not None:
            entities.append(
                DanfossOrientation(coordinator, local, dev.id, link, supervised_for(data, dev.id))
            )
        # Armed but no link (it failed to start): transient, the registry entry is kept.
    armed, closed_local = local_trial_split(
        data, coordinator.data.values(), local, "valve_exercise", VALVE_EXERCISE_DAY_UID
    )
    if local is not None:
        entities += [DanfossValveExerciseDay(local, coordinator, dev_id) for dev_id in armed]
    remove_registry_entries(hass, entry, "select", [*closed, *closed_local])

    companion = getattr(coordinator, "companion", None)
    known_room_modes: set[str] = set()

    def _collect_room_modes() -> list[SelectEntity]:
        added: list[SelectEntity] = []
        if companion is None:
            return added
        for group_id in list(known_room_modes):
            if coordinator.room_retired(group_id):
                known_room_modes.discard(group_id)
                remove_registry_entries(hass, entry, "select", [f"{group_id}_room_mode"])
        for group_id in coordinator.rooms:
            if group_id not in known_room_modes and companion.is_coordinator_room(group_id):
                known_room_modes.add(group_id)
                added.append(DanfossRoomCoordinatorModeSelect(coordinator, group_id))
        return added

    entities += _collect_room_modes()
    async_add_entities(entities)

    if companion is not None:

        @callback
        def _sync_room_modes() -> None:
            added = _collect_room_modes()
            if added:
                async_add_entities(added)

        entry.async_on_unload(coordinator.async_add_listener(_sync_room_modes))


VALVE_EXERCISE_DAY_UID = "valve_exercise_day"


class DanfossValveExerciseDay(DanfossLocalTrialEntity, SelectEntity):
    """Valve exercise day (Danfoss attribute 0x4010), local-tunnel write under supervised trial."""

    _attr_translation_key = "valve_exercise_day"
    _attr_options = list(tunnel.WEEKDAYS)
    _attribute = "descale_day"

    def __init__(
        self, local: DanfossLocalCoordinator, cloud: DanfossCoordinator, device_id: str
    ) -> None:
        super().__init__(local, cloud, device_id, VALVE_EXERCISE_DAY_UID)

    @property
    def current_option(self) -> str | None:
        day = self._value(self._attribute)
        return day if day in tunnel.WEEKDAYS else None

    async def async_select_option(self, option: str) -> None:
        if option not in tunnel.WEEKDAYS:
            raise HomeAssistantError(f"unknown day: {option!r}")
        head = self._head
        if head is None:
            raise HomeAssistantError("the local tunnel cannot reach this head")
        await self._async_run_trial(
            async_local_write_valve_exercise(self.hass, self.coordinator, head, day=option)
        )


class DanfossOrientation(DanfossTrialEntity, SelectEntity):
    """Mounting orientation of an ISOLATED head (DP 133), under supervised trial on cloud MQTT."""

    _attr_translation_key = "orientation_setting"
    _attr_options = list(_OPTIONS)
    _dp = DP_ORIENTATION

    def __init__(
        self,
        coordinator: DanfossCoordinator,
        local: DanfossLocalCoordinator,
        device_id: str,
        link: CloudMqttLink,
        supervised_dps: frozenset[int],
    ) -> None:
        super().__init__(coordinator, device_id, link, supervised_dps)
        self._local = local
        self._attr_unique_id = f"{device_id}_orientation_setting"
        # Set when a frame went out without confirmation: values read before it are not shown.
        self._untrusted_before: datetime | None = None

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        # The state comes from the local coordinator: follow its updates too.
        self.async_on_remove(self._local.async_add_listener(self.async_write_ha_state))

    @property
    def _settings(self) -> dict[str, Any] | None:
        return self._local.settings.get(self._device_id)

    @property
    def _flag(self) -> bool | None:
        settings = self._settings
        if settings is None:
            return None
        flag = settings.get("orientation")
        if not isinstance(flag, bool):
            return None
        if self._untrusted_before is not None:
            read_at = settings.get("read_at")
            if not isinstance(read_at, datetime) or read_at <= self._untrusted_before:
                return None
        return flag

    @property
    def available(self) -> bool:
        return super().available and self._flag is not None

    @property
    def current_option(self) -> str | None:
        flag = self._flag
        if flag is None:
            return None
        return next(opt for opt, value in _OPTIONS.items() if ORIENTATION_FLAG[value] is flag)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        attrs = super().extra_state_attributes
        settings = self._settings or {}
        dev = self.device
        attrs["raw"] = settings.get("orientation")
        attrs["read_at"] = settings.get("read_at")
        attrs["cloud_value"] = dev.orientation if dev else None
        return attrs

    def _on_not_confirmed(self) -> None:
        self._untrusted_before = dt_util.utcnow()

    async def async_select_option(self, option: str) -> None:
        dev = self.device
        if dev is None or self._write_path(dev) != TRIAL_PATH_MQTT:
            raise HomeAssistantError("orientation write unavailable for this head")
        if option not in _OPTIONS:
            raise HomeAssistantError(f"unknown orientation: {option!r}")
        await self._async_run_trial(
            async_mqtt_write_orientation(
                self._local,
                self.coordinator,
                self._link,
                dev,
                _OPTIONS[option],
                supervised=self._supervised_dps,
            )
        )


ROOM_MODES: tuple[str, ...] = ("schedule", "manual", "pause")
# Shown while the room coordinator holds the room on a holiday, never written from here: a holiday
# needs dates (``companion_set_holiday``).
ROOM_MODE_HOLIDAY = "holiday"


class DanfossRoomCoordinatorModeSelect(CoordinatorEntity[DanfossCoordinator], SelectEntity):
    """Programming mode selector (``schedule`` / ``manual`` / ``pause``) for a coordinator room.

    A room on holiday reads ``holiday``, an option listed only during the holiday and refused as a
    choice.
    """

    _attr_has_entity_name = True
    _attr_translation_key = "room_mode"

    def __init__(self, coordinator: DanfossCoordinator, group_id: str) -> None:
        super().__init__(coordinator)
        self._group_id = group_id
        self._attr_unique_id = f"{group_id}_room_mode"

    @property
    def _companion(self):
        return getattr(self.coordinator, "companion", None)

    @property
    def _room(self):
        return self.coordinator.rooms.get(self._group_id)

    @property
    def available(self) -> bool:
        comp = self._companion
        room = self._room
        if not (super().available and room is not None and room.online and comp is not None):
            return False
        prefix = comp.prefix_of_room(self._group_id)
        return prefix is not None and bool(comp.bridge_online.get(prefix, False))

    @property
    def device_info(self) -> DeviceInfo:
        room = self._room
        return DeviceInfo(
            identifiers={(DOMAIN, f"group_{self._group_id}")},
            name=(room.name if room and room.name else self._group_id),
            manufacturer="Danfoss",
            model="Danfoss Ally room (group)",
        )

    @property
    def options(self) -> list[str]:
        if self.current_option == ROOM_MODE_HOLIDAY:
            return [*ROOM_MODES, ROOM_MODE_HOLIDAY]
        return list(ROOM_MODES)

    @property
    def current_option(self) -> str | None:
        comp = self._companion
        if comp is None:
            return None
        raw = comp.native_rooms.get(self._group_id) or {}
        raw_desired = raw.get("desired")
        desired: dict[str, Any] = raw_desired if isinstance(raw_desired, dict) else {}
        raw_mode = desired.get("mode") or raw.get("mode")
        if isinstance(raw_mode, str) and raw_mode.lower() in (*ROOM_MODES, ROOM_MODE_HOLIDAY):
            return raw_mode.lower()
        room = self._room
        if room is not None and room.mode == "auto":
            return "schedule"
        return None

    async def async_select_option(self, option: str) -> None:
        if option == ROOM_MODE_HOLIDAY:
            raise HomeAssistantError(
                "a holiday needs dates: use the companion_set_holiday action instead"
            )
        if option not in ROOM_MODES:
            raise HomeAssistantError(f"unknown room mode: {option!r}")
        comp = self._companion
        if comp is None or not comp.is_coordinator_room(self._group_id):
            raise HomeAssistantError("room mode write unavailable for this room")
        prefix = comp.prefix_of_room(self._group_id)
        if prefix is None:
            raise HomeAssistantError("room mode write unavailable for this room")
        try:
            await comp.async_bridge_request(
                prefix, "room/set-mode", {"room_id": self._group_id, "mode": option}
            )
        except CompanionBridgeError as err:
            raise HomeAssistantError(f"room mode write refused: {err}") from err
