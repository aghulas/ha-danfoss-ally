"""Binary sensors: open window and heat request of a head, boiler relay, holiday, and the state of
each MQTT bridge."""

from __future__ import annotations

from functools import partial
from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .companion_adapter import CompanionCoordinatorView
from .companion_icon import async_track_icon_entities
from .companion_relays import BINARY_SENSOR_CLASSES, async_track_relay_entities
from .const import DATA_COORDINATOR, DOMAIN
from .entity import DanfossEntity, DanfossHomeEntity, async_track_homes, is_cloud_relay
from .mqtt_companion import MqttCompanionCoordinator
from .window import window_state


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: CompanionCoordinatorView = hass.data[DOMAIN][entry.entry_id][DATA_COORDINATOR]
    companion = coordinator.companion
    # Holiday (read only, contract §4.5): one per home.
    entry.async_on_unload(
        async_track_homes(coordinator, partial(DanfossHoliday, coordinator), async_add_entities)
    )
    async_add_entities(
        DanfossBridgeConnectivity(entry.entry_id, companion, prefix)
        for prefix in companion.prefixes
    )

    # The fleet arrives over MQTT AFTER the platforms are set up: the devices are added as they
    # appear. A boiler relay the cloud reads gets its on/off (contract §4.6; a relay on Zigbee2MQTT
    # already has its state from there and from the room coordinator, below). A head served by a
    # cloud-only bridge gets its open window and its heat request, so Home Assistant's history
    # records them (a Zigbee2MQTT head already has Zigbee2MQTT's own); its connectivity is its
    # availability.
    known: set[str] = set()

    @callback
    def _sync_companion_devices() -> None:
        added: list[BinarySensorEntity] = []
        for dev in list(coordinator.data.values()):
            if dev.id in known:
                continue
            if is_cloud_relay(dev, companion):
                added.append(DanfossRelay(coordinator, dev.id))
            elif dev.is_head and companion.is_cloud_bridge_device(dev.id):
                added.append(DanfossWindow(coordinator, dev.id))
                added.append(DanfossHeatRequired(coordinator, dev.id))
            else:
                continue
            known.add(dev.id)
        if added:
            async_add_entities(added)

    entry.async_on_unload(async_track_icon_entities(companion, async_add_entities, sensors=False))
    entry.async_on_unload(companion.async_add_listener(_sync_companion_devices))
    _sync_companion_devices()

    # Boiler relays a room coordinator shadows or drives (``<prefix>/bridge/relays``): their
    # reported state and an aggregated alarm sensor, read only (companion_relays).
    entry.async_on_unload(
        async_track_relay_entities(
            entry.entry_id, companion, BINARY_SENSOR_CLASSES, async_add_entities
        )
    )


class DanfossBridgeConnectivity(BinarySensorEntity):
    """Online/offline connectivity of a v2.x MQTT bridge (e.g. ``danfoss2mqtt``, ``zigbee2mqtt``).

    Tracks ``<prefix>/bridge/state`` pushed by ``MqttCompanionCoordinator`` so Home Assistant
    automations and daily health checks can detect a stopped bridge.
    """

    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_should_poll = False

    def __init__(
        self,
        entry_id: str,
        companion: MqttCompanionCoordinator,
        prefix: str,
    ) -> None:
        self._companion = companion
        self._prefix = prefix
        self._attr_unique_id = f"{entry_id}_bridge_{prefix}"
        self._attr_name = f"{prefix} bridge"

    async def async_added_to_hass(self) -> None:
        @callback
        def _on_update() -> None:
            self.async_write_ha_state()

        self.async_on_remove(self._companion.async_add_listener(_on_update))

    @property
    def is_on(self) -> bool:
        return bool(self._companion.bridge_online.get(self._prefix, False))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        count = sum(1 for p, _ in self._companion.device_route.values() if p == self._prefix)
        return {
            "prefix": self._prefix,
            "state": "online" if self.is_on else "offline",
            "devices": count,
            # Only a cloud bridge says how its reads go (``bridge/cloud``).
            **{
                k: v
                for k, v in self._companion.cloud_status.get(self._prefix, {}).items()
                if v is not None
            },
        }


class DanfossWindow(DanfossEntity, BinarySensorEntity):
    """Open window detected by the head (DP 25); unknown when it does not detect one."""

    _attr_device_class = BinarySensorDeviceClass.WINDOW
    _attr_translation_key = "window"

    def __init__(self, coordinator: CompanionCoordinatorView, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_window"

    @property
    def is_on(self) -> bool | None:
        dev = self.device
        return window_state(dev) if dev else None


class DanfossHeatRequired(DanfossEntity, BinarySensorEntity):
    """The head asks the heat source for heat (DP 162 ``heat_supply_request``, read only).

    Same notion as Zigbee2MQTT's ``heat_required`` (docs/archive/zigbee2mqtt-alignment.md). Unknown
    when the cloud does not carry the DP.
    """

    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_translation_key = "heat_required"

    def __init__(self, coordinator: CompanionCoordinatorView, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_heat_required"

    @property
    def is_on(self) -> bool | None:
        dev = self.device
        return dev.heat_request if dev else None


class DanfossRelay(DanfossEntity, BinarySensorEntity):
    """Boiler relay on/off (DP 1, read only — contract §4.6).

    Read only by design: the app has no manual relay on/off (confirmed 2026-11-18); the relay is
    server-driven from the heat demand of the linked rooms. The control lever is the room↔relay link
    (the panel's ``relay/link_room``), not a DP 1 switch. Unavailable while the relay is offline:
    the cloud then keeps its last DP 1, which read ``off`` for a relay that was simply unreachable
    (real install, 2026-11-19). ``is_on`` is ``None`` when the DP is absent.
    """

    _attr_device_class = BinarySensorDeviceClass.RUNNING
    _attr_translation_key = "boiler_relay"

    def __init__(self, coordinator: CompanionCoordinatorView, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_boiler_relay"

    @property
    def is_on(self) -> bool | None:
        dev = self.device
        return dev.relay_on if dev else None


class DanfossHoliday(DanfossHomeEntity, BinarySensorEntity):
    """Holiday *in progress* on a home (read only, contract §4.5).

    ``vacation.detail`` also returns a *planned* holiday, so the state follows the record's
    ``isRunning`` flag, not its presence (a planned holiday two weeks ahead read ``on`` before,
    measured 2026-11-19). Unknown when a record lacks the flag. Attributes: ``scheduled`` (a
    holiday is on record but not started yet) and the full record as ``detail``. Read only: the
    Danfoss holidays are set in the Danfoss app.
    """

    _attr_translation_key = "holiday"

    def __init__(self, coordinator: CompanionCoordinatorView, gid: str, name: str | None) -> None:
        super().__init__(coordinator, gid, name)
        self._attr_unique_id = f"home_{gid}_holiday"

    @property
    def is_on(self) -> bool | None:
        holiday = self.holiday
        if not holiday:
            return None
        active = holiday.get("active")
        return bool(active) if active is not None else None

    @property
    def extra_state_attributes(self) -> dict | None:
        holiday = self.holiday
        if not holiday:
            return None
        attrs: dict = {"scheduled": holiday.get("scheduled")}
        if holiday.get("detail"):
            attrs["detail"] = holiday["detail"]
        return attrs
