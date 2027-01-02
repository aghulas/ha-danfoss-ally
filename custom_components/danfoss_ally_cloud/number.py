"""Numbers: the setpoints of a room (comfort and setback), and the setpoint bounds of a head.

Per ROOM, the **comfort** and **setback** setpoints of its schedule, whatever the mode (the room
thermostat writes the setpoint in force). Written through the room coordinator
(``room/set-comfort-setback``); a room over ``danfoss2mqtt`` shows them read only, its bridge having
no such request.

Per head, the **upper** and **lower** bound of its setpoint, written through its bridge and only
when that bridge accepts them for this head. Over ``danfoss2mqtt`` a grouped head is written through
its room (``write_scope`` attribute), and its lower bound has no route: no entity then, rather than
a lying one.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from homeassistant.components.number import (
    NumberEntity,
    NumberEntityDescription,
    NumberMode,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory, UnitOfTemperature
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from pydanfoss_cloud import MQTT_TENTHS_RANGE, CloudError, DanfossDevice, encode_setpoint

from .companion_adapter import CompanionCoordinatorView
from .companion_icon_write import async_track_icon_trial
from .const import (
    DATA_COORDINATOR,
    DOMAIN,
    DP_LOWER_TEMP,
    DP_UPPER_TEMP,
    SETPOINT_MAX,
    SETPOINT_MIN,
    SETPOINT_STEP,
    WRITE_VERIFIED_PRODUCTS,
)
from .entity import (
    DanfossEntity,
    DanfossRoomEntity,
    companion_write_attrs,
    remove_registry_entries,
)
from .mqtt_companion import CompanionBridgeError

# Write paths of a head's bound (``write_path`` attribute).
PATH_COMPANION = "mqtt_companion"  # its MQTT bridge
PATH_NONE = "none"


@dataclass(frozen=True, kw_only=True)
class RoomSetpointDescription(NumberEntityDescription):
    """Describes a room setpoint."""

    setpoint: str  # key in RoomState.setpoints: "comfort" | "setback"


SETPOINTS: tuple[RoomSetpointDescription, ...] = (
    RoomSetpointDescription(
        key="comfort_setpoint",
        translation_key="comfort_setpoint",
        setpoint="comfort",
    ),
    RoomSetpointDescription(
        key="setback_setpoint",
        translation_key="setback_setpoint",
        setpoint="setback",
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: CompanionCoordinatorView = hass.data[DOMAIN][entry.entry_id][DATA_COORDINATOR]
    companion = coordinator.companion

    known_rooms: set[str] = set()
    known_head_uids: set[str] = set()

    def _collect_new_entities() -> list[NumberEntity]:
        entities: list[NumberEntity] = []
        for group_id, room in coordinator.rooms.items():
            if group_id not in known_rooms and (
                room.pid in WRITE_VERIFIED_PRODUCTS or companion.is_coordinator_room(group_id)
            ):
                known_rooms.add(group_id)
                entities += [DanfossRoomSetpoint(coordinator, group_id, desc) for desc in SETPOINTS]
        closed: list[str] = []
        for dev in coordinator.data.values():
            if not dev.is_head or dev.read_only:
                continue
            for desc in HEAD_BOUNDS:
                uid = f"{dev.id}_{desc.key}"
                if desc.bound == "lower" and companion.lacks_lower_bound_route(dev.id):
                    # Removed only on the word of a connected bridge; it comes back as soon as the
                    # bridge advertises the bound (head taken out of its room).
                    if companion.bridge_online.get(companion.device_route[dev.id][0], False):
                        closed.append(uid)
                        known_head_uids.discard(uid)
                elif uid not in known_head_uids:
                    known_head_uids.add(uid)
                    entities.append(DanfossHeadBound(coordinator, dev.id, desc))
        remove_registry_entries(hass, entry, "number", closed)
        return entities

    async_add_entities(_collect_new_entities())

    # Setpoint of the one Icon room under supervised trial: none by default.
    entry.async_on_unload(async_track_icon_trial(hass, entry, companion, async_add_entities))

    @callback
    def _async_sync_topology() -> None:
        """Create or retire number entities when rooms or group memberships change at runtime."""
        retired = {gid for gid in known_rooms if coordinator.room_retired(gid)}
        known_rooms.difference_update(retired)
        remove_registry_entries(
            hass, entry, "number", [f"{gid}_{desc.key}" for gid in retired for desc in SETPOINTS]
        )
        added = _collect_new_entities()
        if added:
            async_add_entities(added)

    entry.async_on_unload(coordinator.async_add_listener(_async_sync_topology))


class DanfossRoomSetpoint(DanfossRoomEntity, NumberEntity):
    """Comfort or setback setpoint of a ROOM."""

    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
    _attr_native_step = SETPOINT_STEP
    _attr_mode = NumberMode.BOX
    entity_description: RoomSetpointDescription

    def __init__(
        self,
        coordinator: CompanionCoordinatorView,
        group_id: str,
        description: RoomSetpointDescription,
    ) -> None:
        super().__init__(coordinator, group_id)
        self.entity_description = description
        self._attr_unique_id = f"{group_id}_{description.key}"

    @property
    def native_min_value(self) -> float:
        room = self.room
        return room.min_setpoint if room and room.min_setpoint is not None else SETPOINT_MIN

    @property
    def native_max_value(self) -> float:
        room = self.room
        return room.max_setpoint if room and room.max_setpoint is not None else SETPOINT_MAX

    @property
    def native_value(self) -> float | None:
        room = self.room
        if room is None:
            return None
        return room.setpoints.get(self.entity_description.setpoint)

    async def async_set_native_value(self, value: float) -> None:
        """Ask the room coordinator for the new setpoint; no other bridge takes it."""
        companion = self.coordinator.companion
        prefix = companion.prefix_of_room(self._group_id)
        if prefix is None or not companion.is_coordinator_room(self._group_id):
            raise HomeAssistantError(
                "Read-only: this room's bridge has no request for the comfort or setback setpoint; "
                "set the temperature of its thermostat, or use the Danfoss app"
            )
        try:
            encoded = encode_setpoint(
                value, self.native_min_value, self.native_max_value, SETPOINT_STEP
            )
            await companion.async_bridge_request(
                prefix,
                "room/set-comfort-setback",
                {"room_id": self._group_id, self.entity_description.setpoint: encoded / 10},
            )
        except (CloudError, CompanionBridgeError) as err:
            raise HomeAssistantError(f"setpoint write refused: {err}") from err


@dataclass(frozen=True, kw_only=True)
class HeadBoundDescription(NumberEntityDescription):
    """A setpoint bound of a head: its DP and the read of the decoded value."""

    dp: int  # gives its range
    bound: str  # "upper" | "lower"


HEAD_BOUNDS: tuple[HeadBoundDescription, ...] = (
    HeadBoundDescription(
        key="upper_bound",
        translation_key="upper_bound",
        entity_category=EntityCategory.CONFIG,
        dp=DP_UPPER_TEMP,
        bound="upper",
    ),
    HeadBoundDescription(
        key="lower_bound",
        translation_key="lower_bound",
        entity_category=EntityCategory.CONFIG,
        dp=DP_LOWER_TEMP,
        bound="lower",
    ),
)


class DanfossHeadBound(DanfossEntity, NumberEntity):
    """Upper or lower setpoint bound of a head, written through its bridge.

    Never optimistic: the value shown is the one the bridge publishes back.
    """

    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
    _attr_native_step = SETPOINT_STEP
    _attr_mode = NumberMode.BOX
    entity_description: HeadBoundDescription

    def __init__(
        self,
        coordinator: CompanionCoordinatorView,
        device_id: str,
        description: HeadBoundDescription,
    ) -> None:
        super().__init__(coordinator, device_id)
        self.entity_description = description
        self._z2m_key = (
            "max_heat_setpoint_limit" if description.bound == "upper" else "min_heat_setpoint_limit"
        )
        self._attr_unique_id = f"{device_id}_{description.key}"
        low, high = MQTT_TENTHS_RANGE[description.dp]
        self._attr_native_min_value = low / 10
        self._attr_native_max_value = high / 10

    def _write_path(self, dev: DanfossDevice | None) -> str:
        if dev is None:
            return PATH_NONE
        supported = self.coordinator.companion.supports_device_set(dev.id, self._z2m_key)
        return PATH_COMPANION if supported else PATH_NONE

    @property
    def available(self) -> bool:
        return super().available and self._write_path(self.device) != PATH_NONE

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        dev = self.device
        path = self._write_path(dev)
        attrs: dict[str, Any] = {"write_path": path}
        if path == PATH_COMPANION and dev is not None:
            # A grouped cloud-bridge head's bound is written on its room: every head takes it.
            attrs.update(companion_write_attrs(self.coordinator, dev))
        return attrs

    @property
    def native_value(self) -> float | None:
        dev = self.device
        if dev is None:
            return None
        return dev.max_setpoint if self.entity_description.bound == "upper" else dev.min_setpoint

    async def async_set_native_value(self, value: float) -> None:
        dev = self.device
        if dev is None or self._write_path(dev) == PATH_NONE:
            raise HomeAssistantError("bound write unavailable for this head")
        try:
            raw = encode_setpoint(
                value, self._attr_native_min_value, self._attr_native_max_value, SETPOINT_STEP
            )
        except CloudError as err:
            raise HomeAssistantError(f"bound refused: {err}") from err
        kw = "max_setpoint" if self.entity_description.bound == "upper" else "min_setpoint"
        try:
            await self.coordinator.companion.async_send_device_set(dev.id, **{kw: raw / 10})
        except (KeyError, ValueError) as err:
            raise HomeAssistantError(f"bound write failed: {err}") from err
