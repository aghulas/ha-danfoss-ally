"""Switches: child lock and window detection of a head, and the room-wide settings of a room
coordinator (preheat, child lock, window detection).

A head's setting goes to its bridge (``mqtt_companion``), and only when that bridge accepts it for
this head (``supports_device_set``): otherwise the switch is unavailable rather than lying. The
state is the one the bridge publishes back, never the value asked for. Over ``danfoss2mqtt`` a
GROUPED head is written through its room, so every head of the room takes it (``write_scope`` and
``room_head_count`` attributes). Preheat is a room setting here: no bridge offers it for one head.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from homeassistant.components.switch import SwitchEntity, SwitchEntityDescription
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from pydanfoss_cloud import DanfossDevice

from .companion_adapter import CompanionCoordinatorView
from .const import DATA_COORDINATOR, DOMAIN
from .entity import (
    DanfossCoordinatorEntity,
    DanfossEntity,
    companion_write_attrs,
    remove_registry_entries,
)
from .mqtt_companion import CompanionBridgeError

# Write paths of a setting switch (``write_path`` attribute).
PATH_COMPANION = "mqtt_companion"  # its MQTT bridge (zigbee2mqtt / danfoss2mqtt)
PATH_NONE = "none"  # no proven path: the switch is unavailable

_COMPANION_SWITCH_KWARGS: dict[str, str] = {
    "child_lock": "child_lock",
    "window_detection": "window_detection",
}

_COMPANION_SWITCH_Z2M_KEYS: dict[str, str] = {
    "child_lock": "keypad_lockout",
    "window_detection": "window_open_feature",
}


@dataclass(frozen=True, kw_only=True)
class DanfossSwitchDescription(SwitchEntityDescription):
    """Switch: how its state is read."""

    value: Callable[[DanfossDevice], bool | None]


SWITCHES: tuple[DanfossSwitchDescription, ...] = (
    DanfossSwitchDescription(
        key="child_lock",
        translation_key="child_lock",
        entity_category=EntityCategory.CONFIG,
        value=lambda d: d.child_lock,
    ),
    DanfossSwitchDescription(
        key="window_detection",
        translation_key="window_detection",
        entity_category=EntityCategory.CONFIG,
        value=lambda d: d.window_detection,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    data = hass.data[DOMAIN][entry.entry_id]
    coordinator: CompanionCoordinatorView = data[DATA_COORDINATOR]
    companion = coordinator.companion
    known_switch_uids: set[str] = set()
    known_room_uids: dict[str, str] = {}  # unique id -> its room

    def _collect_switches() -> list[SwitchEntity]:
        new_entities: list[SwitchEntity] = []
        for uid_key, gid in list(known_room_uids.items()):
            if coordinator.room_retired(gid):
                del known_room_uids[uid_key]
                remove_registry_entries(hass, entry, "switch", [uid_key])
        for group_id in coordinator.rooms:
            if not companion.is_coordinator_room(group_id):
                continue
            for rdesc in ROOM_COORDINATOR_SWITCHES:
                uid = f"{group_id}_{rdesc.key}"
                if uid in known_room_uids:
                    continue
                known_room_uids[uid] = group_id
                new_entities.append(DanfossRoomCoordinatorSwitch(coordinator, group_id, rdesc))
        for dev in coordinator.data.values():
            if not dev.is_head or dev.read_only:
                continue
            for desc in SWITCHES:
                uid = f"{dev.id}_{desc.key}"
                if uid in known_switch_uids:
                    continue
                known_switch_uids.add(uid)
                new_entities.append(DanfossSwitch(coordinator, dev.id, desc))
        return new_entities

    async_add_entities(_collect_switches())

    @callback
    def _sync_companion_switches() -> None:
        added = _collect_switches()
        if added:
            async_add_entities(added)

    entry.async_on_unload(coordinator.async_add_listener(_sync_companion_switches))


class DanfossSwitch(DanfossEntity, SwitchEntity):
    """Setting switch of a head, written through its bridge."""

    entity_description: DanfossSwitchDescription

    def __init__(
        self,
        coordinator: CompanionCoordinatorView,
        device_id: str,
        description: DanfossSwitchDescription,
    ) -> None:
        super().__init__(coordinator, device_id)
        self.entity_description = description
        self._attr_unique_id = f"{device_id}_{description.key}"

    def _write_path(self, dev: DanfossDevice | None) -> str:
        z2m_key = _COMPANION_SWITCH_Z2M_KEYS.get(self.entity_description.key)
        if dev is None or z2m_key is None:
            return PATH_NONE
        supported = self.coordinator.companion.supports_device_set(dev.id, z2m_key)
        return PATH_COMPANION if supported else PATH_NONE

    @property
    def available(self) -> bool:
        return super().available and self._write_path(self.device) != PATH_NONE

    @property
    def is_on(self) -> bool | None:
        dev = self.device
        return self.entity_description.value(dev) if dev else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        dev = self.device
        path = self._write_path(dev)
        attrs: dict[str, Any] = {"write_path": path}
        if path == PATH_COMPANION and dev is not None:
            attrs.update(companion_write_attrs(self.coordinator, dev))
        return attrs

    async def _async_write(self, state: bool) -> None:
        dev = self.device
        if dev is None or self._write_path(dev) == PATH_NONE:
            return
        kw = _COMPANION_SWITCH_KWARGS[self.entity_description.key]
        try:
            await self.coordinator.companion.async_send_device_set(dev.id, **{kw: state})
        except (KeyError, ValueError) as err:
            raise HomeAssistantError(f"companion switch write failed: {err}") from err

    async def async_turn_on(self, **kwargs) -> None:
        await self._async_write(True)

    async def async_turn_off(self, **kwargs) -> None:
        await self._async_write(False)


@dataclass(frozen=True, kw_only=True)
class RoomCoordinatorSwitchDescription(SwitchEntityDescription):
    """Room-wide setting of a ``danfoss-room-coordinator`` room (Stage 5)."""

    setting: str  # key in desired & room/set-settings payload
    dev_attr: str  # attribute on member DanfossDevice fallback


ROOM_COORDINATOR_SWITCHES: tuple[RoomCoordinatorSwitchDescription, ...] = (
    RoomCoordinatorSwitchDescription(
        key="room_preheat",
        translation_key="preheat",
        setting="preheat",
        dev_attr="preheat",
    ),
    RoomCoordinatorSwitchDescription(
        key="room_child_lock",
        translation_key="child_lock",
        setting="child_lock",
        dev_attr="child_lock",
        entity_category=EntityCategory.CONFIG,
    ),
    RoomCoordinatorSwitchDescription(
        key="room_window_detection",
        translation_key="window_detection",
        setting="window_detection",
        dev_attr="window_detection",
        entity_category=EntityCategory.CONFIG,
    ),
)


class DanfossRoomCoordinatorSwitch(DanfossCoordinatorEntity, SwitchEntity):
    """Room-wide switch for a ``danfoss-room-coordinator`` room (``room/set-settings``)."""

    _attr_has_entity_name = True
    entity_description: RoomCoordinatorSwitchDescription

    def __init__(
        self,
        coordinator: CompanionCoordinatorView,
        group_id: str,
        description: RoomCoordinatorSwitchDescription,
    ) -> None:
        super().__init__(coordinator)
        self._group_id = group_id
        self.entity_description = description
        self._attr_unique_id = f"{group_id}_{description.key}"

    @property
    def _companion(self):
        return self.coordinator.companion

    @property
    def _room(self):
        return self.coordinator.rooms.get(self._group_id)

    @property
    def available(self) -> bool:
        comp = self._companion
        room = self._room
        if not (super().available and room is not None and room.online):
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
    def is_on(self) -> bool | None:
        raw = self._companion.native_rooms.get(self._group_id) or {}
        raw_desired = raw.get("desired")
        desired: dict[str, Any] = raw_desired if isinstance(raw_desired, dict) else {}
        val = desired.get(self.entity_description.setting)
        if isinstance(val, bool):
            return val
        members = self.coordinator.room_members(self._group_id)
        vals = {
            getattr(self.coordinator.data[m], self.entity_description.dev_attr)
            for m in members
            if m in self.coordinator.data
            and getattr(self.coordinator.data[m], self.entity_description.dev_attr) is not None
        }
        if len(vals) == 1:
            only = next(iter(vals))
            return only if isinstance(only, bool) else None
        return None

    async def _async_set_setting(self, enabled: bool) -> None:
        comp = self._companion
        if not comp.is_coordinator_room(self._group_id):
            raise HomeAssistantError("room setting write unavailable for this room")
        prefix = comp.prefix_of_room(self._group_id)
        if prefix is None:
            raise HomeAssistantError("room setting write unavailable for this room")
        try:
            await comp.async_bridge_request(
                prefix,
                "room/set-settings",
                {"room_id": self._group_id, self.entity_description.setting: enabled},
            )
        except CompanionBridgeError as err:
            raise HomeAssistantError(f"room setting write refused: {err}") from err

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._async_set_setting(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._async_set_setting(False)
