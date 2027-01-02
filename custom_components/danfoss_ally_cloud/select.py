"""Select: the programming mode of a room driven by a room coordinator."""

from __future__ import annotations

from typing import Any

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .companion_adapter import CompanionCoordinatorView
from .const import DATA_COORDINATOR, DOMAIN
from .entity import DanfossCoordinatorEntity, remove_registry_entries
from .mqtt_companion import CompanionBridgeError


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: CompanionCoordinatorView = hass.data[DOMAIN][entry.entry_id][DATA_COORDINATOR]
    known_room_modes: set[str] = set()

    def _collect_room_modes() -> list[SelectEntity]:
        for group_id in list(known_room_modes):
            if coordinator.room_retired(group_id):
                known_room_modes.discard(group_id)
                remove_registry_entries(hass, entry, "select", [f"{group_id}_room_mode"])
        added: list[SelectEntity] = []
        for group_id in coordinator.rooms:
            if group_id not in known_room_modes and coordinator.companion.is_coordinator_room(
                group_id
            ):
                known_room_modes.add(group_id)
                added.append(DanfossRoomCoordinatorModeSelect(coordinator, group_id))
        return added

    async_add_entities(_collect_room_modes())

    @callback
    def _sync_room_modes() -> None:
        added = _collect_room_modes()
        if added:
            async_add_entities(added)

    entry.async_on_unload(coordinator.async_add_listener(_sync_room_modes))


ROOM_MODES: tuple[str, ...] = ("schedule", "manual", "pause")
# Shown while the room coordinator holds the room on a holiday, never written from here: a holiday
# needs dates (``companion_set_holiday``).
ROOM_MODE_HOLIDAY = "holiday"


class DanfossRoomCoordinatorModeSelect(DanfossCoordinatorEntity, SelectEntity):
    """Programming mode selector (``schedule`` / ``manual`` / ``pause``) for a coordinator room.

    A room on holiday reads ``holiday``, an option listed only during the holiday and refused as a
    choice.
    """

    _attr_has_entity_name = True
    _attr_translation_key = "room_mode"

    def __init__(self, coordinator: CompanionCoordinatorView, group_id: str) -> None:
        super().__init__(coordinator)
        self._group_id = group_id
        self._attr_unique_id = f"{group_id}_room_mode"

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
    def options(self) -> list[str]:
        if self.current_option == ROOM_MODE_HOLIDAY:
            return [*ROOM_MODES, ROOM_MODE_HOLIDAY]
        return list(ROOM_MODES)

    @property
    def current_option(self) -> str | None:
        raw = self._companion.native_rooms.get(self._group_id) or {}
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
        if not comp.is_coordinator_room(self._group_id):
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
