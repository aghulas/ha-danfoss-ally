"""Common entity base: coordinator binding and device info."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import BaseCoordinatorEntity
from pydanfoss_cloud import DanfossDevice
from pydanfoss_cloud.rooms import RoomState

from .companion_adapter import CompanionCoordinatorView
from .const import DOMAIN
from .mqtt_companion import MqttCompanionCoordinator


class DanfossCoordinatorEntity(BaseCoordinatorEntity[CompanionCoordinatorView]):
    """Entity rewritten each time the bridges publish something (nothing is ever polled)."""

    @property
    def available(self) -> bool:
        return self.coordinator.last_update_success

    async def async_update(self) -> None:
        """Nothing to fetch: the state comes from MQTT."""


def remove_registry_entries(
    hass: HomeAssistant, entry: ConfigEntry, platform: str, unique_ids: Iterable[str]
) -> None:
    """Remove the registry entries (of this config entry only) of entities the configuration no
    longer provides, so they do not linger "restored, unavailable"."""
    unique_ids = list(unique_ids)
    if not unique_ids:
        return
    registry = er.async_get(hass)
    for unique_id in unique_ids:
        entity_id = registry.async_get_entity_id(platform, DOMAIN, unique_id)
        if entity_id is None:
            continue
        registered = registry.async_get(entity_id)
        if registered is not None and registered.config_entry_id == entry.entry_id:
            registry.async_remove(entity_id)


def is_cloud_relay(dev: DanfossDevice, companion: MqttCompanionCoordinator) -> bool:
    """True for a boiler relay read through the Danfoss cloud (``danfoss2mqtt``).

    Only such a relay has a linkage in the account (``room_link``) and no entity of its own
    elsewhere. A relay paired to Zigbee2MQTT has no linkage to count, and its state is already
    shown by Zigbee2MQTT and by the room coordinator's entities (``companion_relays``).
    """
    return dev.is_relay and companion.is_cloud_bridge_device(dev.id)


def companion_write_attrs(
    coordinator: CompanionCoordinatorView, dev: DanfossDevice
) -> dict[str, Any]:
    """Scope attributes of a head setting written through an MQTT bridge (``mqtt_companion``).

    ``write_scope`` is ``head``, except for a grouped head served by a cloud-only bridge: that
    bridge writes the setting on the room's group publish, so every head of the room takes it
    (``write_scope: room`` and ``room_head_count``). ``mqtt_bridge`` names the bridge.
    """
    attrs: dict[str, Any] = {"write_scope": "head"}
    companion = coordinator.companion
    route = companion.device_route.get(dev.id)
    if route is not None:
        attrs["mqtt_bridge"] = route[0]
    group_id = coordinator.group_of(dev.id)
    if companion.is_cloud_bridge_device(dev.id) and group_id:
        attrs["write_scope"] = "room"
        attrs["room_head_count"] = len(coordinator.room_members(group_id))
    return attrs


class DanfossEntity(DanfossCoordinatorEntity):
    """Entity attached to a Danfoss device, driven by the coordinator."""

    _attr_has_entity_name = True
    # Measurement entities become unavailable when the head is offline (frozen values would be
    # misleading, cf. docs/architecture/overview.md). Connectivity does not.
    _require_online = True

    def __init__(self, coordinator: CompanionCoordinatorView, device_id: str) -> None:
        super().__init__(coordinator)
        self._device_id = device_id

    @property
    def device(self) -> DanfossDevice | None:
        return self.coordinator.data.get(self._device_id)

    @property
    def available(self) -> bool:
        """False too while the bridge that serves the device is stopped: its values are frozen, and
        nothing would take a command."""
        dev = self.device
        if not super().available or dev is None:
            return False
        companion = self.coordinator.companion
        route = companion.device_route.get(self._device_id)
        if route is not None and not companion.bridge_online.get(route[0], False):
            return False
        return dev.online or not self._require_online

    @property
    def device_info(self) -> DeviceInfo:
        dev = self.device
        return DeviceInfo(
            identifiers={(DOMAIN, self._device_id)},
            name=(dev.name if dev and dev.name else self._device_id),
            manufacturer=(dev.vendor if dev else "Danfoss"),
            model=(dev.product_id if dev else None),
        )


class DanfossRoomEntity(DanfossCoordinatorEntity):
    """Entity attached to a ROOM (schedule group), available when its thermostat is."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: CompanionCoordinatorView, group_id: str) -> None:
        super().__init__(coordinator)
        self._group_id = group_id

    @property
    def room(self) -> RoomState | None:
        return self.coordinator.rooms.get(self._group_id)

    @property
    def available(self) -> bool:
        room = self.room
        if not (super().available and room is not None and room.online):
            return False
        companion = self.coordinator.companion
        prefix = companion.prefix_of_room(self._group_id)
        if prefix is not None:
            return bool(companion.bridge_online.get(prefix, False))
        # A room held here: its heads' own bridges.
        return any(
            dev.online and companion.bridge_online.get(companion.device_route[head_id][0], False)
            for head_id in self.coordinator.room_members(self._group_id)
            if (dev := companion.data.get(head_id)) and head_id in companion.device_route
        )

    @property
    def device_info(self) -> DeviceInfo:
        room = self.room
        return DeviceInfo(
            identifiers={(DOMAIN, f"group_{self._group_id}")},
            name=(room.name if room and room.name else self._group_id),
            manufacturer="Danfoss",
            model="Danfoss Ally room (group)",
        )


def home_holidays(coordinator: Any) -> dict[str, dict[str, Any]]:
    """The holiday records that belong to a HOME of the account, keyed by home gid.

    A room coordinator publishes its own holidays on the same topic name, keyed by holiday id and
    targeting rooms (``applied_rooms``): those are not homes and must not be shown as such.
    """
    return {
        gid: record
        for gid, record in coordinator.holidays.items()
        if not (isinstance(record, dict) and "applied_rooms" in record)
    }


@callback
def async_track_homes(
    coordinator: CompanionCoordinatorView,
    create: Callable[[str, str | None], Entity],
    async_add_entities: AddEntitiesCallback,
) -> CALLBACK_TYPE:
    """One holiday entity per home, added when its bridge first publishes the home's record: that
    message may come after the platform is set up. Returns what stops the tracking."""
    known: set[str] = set()

    @callback
    def _sync() -> None:
        new = {gid: r for gid, r in home_holidays(coordinator).items() if gid not in known}
        known.update(new)
        if new:
            async_add_entities(create(gid, r.get("name")) for gid, r in new.items())

    _sync()
    return coordinator.async_add_listener(_sync)


class DanfossHomeEntity(DanfossCoordinatorEntity):
    """Entity attached to a HOME (account "home"), not to a device.

    Home-level reads (holiday, contract §4.5) have no device of their own: they hang off a dedicated
    "home" device so they group cleanly in the UI. Always available (connectivity is per head).
    """

    _attr_has_entity_name = True

    def __init__(self, coordinator: CompanionCoordinatorView, gid: str, name: str | None) -> None:
        super().__init__(coordinator)
        self._gid = gid
        self._home_name = name

    @property
    def holiday(self) -> dict | None:
        return self.coordinator.holidays.get(self._gid)

    @property
    def device_info(self) -> DeviceInfo:
        return DeviceInfo(
            identifiers={(DOMAIN, f"home_{self._gid}")},
            name=self._home_name or f"Home {self._gid}",
            manufacturer="Danfoss",
        )
