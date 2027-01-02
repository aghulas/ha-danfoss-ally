"""Binary sensors: online (connectivity), window open, heat required, mounting mode.

`online` is authoritative for connectivity (not `update_time`, an event-driven registration
timestamp that can stay frozen - see docs/architecture/overview.md).
"""

from __future__ import annotations

from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from pydanfoss_cloud.mqtt_client import CloudMqttLink

from .companion_icon import async_track_icon_entities
from .companion_relays import BINARY_SENSOR_CLASSES, async_track_relay_entities
from .const import DATA_COORDINATOR, DATA_LOCAL, DATA_MQTT_LINK, DOMAIN
from .coordinator import DanfossCoordinator, DanfossLocalCoordinator
from .entity import (
    DanfossEntity,
    DanfossHomeEntity,
    DanfossLocalEntity,
    home_holidays,
    is_cloud_relay,
)
from .mqtt_companion import MqttCompanionCoordinator
from .window import window_state


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    data = hass.data[DOMAIN][entry.entry_id]
    coordinator: DanfossCoordinator = data[DATA_COORDINATOR]
    companion: MqttCompanionCoordinator | None = data.get("companion")
    entities: list[BinarySensorEntity] = []
    for dev in coordinator.data.values():
        # Direct cloud: every head. Companion: the open window only, added below as it arrives.
        if not dev.is_head or companion is not None:
            continue
        entities.append(DanfossConnectivity(coordinator, dev.id))
        entities.append(DanfossWindow(coordinator, dev.id))
        entities.append(DanfossHeatRequired(coordinator, dev.id))
        entities.append(DanfossMountingMode(coordinator, dev.id))
    # Boiler relay on/off (read only, contract §4.6): one per relay the cloud reads. A relay on
    # Zigbee2MQTT already has its state from there and from the room coordinator (below).
    for dev in coordinator.data.values():
        if is_cloud_relay(dev, companion):
            entities.append(DanfossRelay(coordinator, dev.id))
    # Holiday (read only, contract §4.5): one per home.
    for gid, holiday in home_holidays(coordinator).items():
        entities.append(DanfossHoliday(coordinator, gid, holiday.get("name")))
    # Cloud-MQTT link connectivity (only when the live link exists, i.e. enable_cloud_mqtt on): a
    # diagnostic so the link never fails silently.
    # Read through the local tunnel by the daily settings pass: the heads it can address.
    local: DanfossLocalCoordinator | None = data.get(DATA_LOCAL)
    if local is not None:
        gws = local.manager.gateway_ids
        local_heads = [
            dev
            for dev in coordinator.data.values()
            if dev.is_head and dev.node_id and dev.mesh_id in gws
        ]
        entities.extend(DanfossRadiatorCovered(local, coordinator, dev.id) for dev in local_heads)
        entities.extend(DanfossHeatAvailable(local, coordinator, dev.id) for dev in local_heads)
    link: CloudMqttLink | None = data.get(DATA_MQTT_LINK)
    if link is not None:
        entities.append(DanfossCloudMqttConnectivity(entry.entry_id, link))
    if companion is not None:
        for prefix in companion.prefixes:
            entities.append(DanfossBridgeConnectivity(entry.entry_id, companion, prefix))
    async_add_entities(entities)

    if companion is not None:
        # The Companion fleet arrives over MQTT AFTER the platforms are set up: a boiler relay
        # known only later had no on/off entity (and no device). Add it when it appears. A head
        # served by a cloud-only bridge gets its open-window entity the same way (a Zigbee2MQTT
        # head already has Zigbee2MQTT's `heat_required` too); its connectivity is its
        # availability, and mounting mode stays on the side panel. Its heat request (DP 162,
        # diagnostic) is added as well, so Home Assistant's history records it: it is the signal
        # the boiler-relay observation needs (docs/archive/relay-zigbee.md, stage A).
        known: set[str] = {
            dev.id for dev in coordinator.data.values() if is_cloud_relay(dev, companion)
        }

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

        entry.async_on_unload(
            async_track_icon_entities(companion, async_add_entities, sensors=False)
        )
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


class DanfossCloudMqttConnectivity(BinarySensorEntity):
    """Connectivity of the experimental cloud-MQTT link (one per entry). Polled; no secret."""

    _attr_name = "Cloud MQTT link"
    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_should_poll = True

    def __init__(self, entry_id: str, link: CloudMqttLink) -> None:
        self._link = link
        self._attr_unique_id = f"{entry_id}_cloud_mqtt_link"

    @property
    def is_on(self) -> bool:
        return self._link.connected

    @property
    def extra_state_attributes(self) -> dict[str, str | bool]:
        # ``state`` tells a link in backoff (connecting) from one that gave up (refused).
        return {"state": self._link.state, "listen_only": self._link.listen_only}


class DanfossConnectivity(DanfossEntity, BinarySensorEntity):
    """Online / offline - available even offline (that is its purpose)."""

    _require_online = False
    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_translation_key = "online"

    def __init__(self, coordinator: DanfossCoordinator, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_online"

    @property
    def is_on(self) -> bool | None:
        dev = self.device
        return dev.online if dev else None


class DanfossWindow(DanfossEntity, BinarySensorEntity):
    """Open window detected by the head (DP 25); unknown when it does not detect one."""

    _attr_device_class = BinarySensorDeviceClass.WINDOW
    _attr_translation_key = "window"

    def __init__(self, coordinator: DanfossCoordinator, device_id: str) -> None:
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

    def __init__(self, coordinator: DanfossCoordinator, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_heat_required"

    @property
    def is_on(self) -> bool | None:
        dev = self.device
        return dev.heat_request if dev else None


class DanfossMountingMode(DanfossEntity, BinarySensorEntity):
    """The head is in mounting mode, hence not regulating (DP 149, read only).

    Same notion as Zigbee2MQTT's ``mounted_mode_active`` (docs/archive/zigbee2mqtt-alignment.md).
    Unknown when the cloud does not carry the DP.
    """

    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_translation_key = "mounting_mode"

    def __init__(self, coordinator: DanfossCoordinator, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_mounting_mode"

    @property
    def is_on(self) -> bool | None:
        dev = self.device
        return dev.mounting if dev else None


class DanfossRadiatorCovered(DanfossLocalEntity, BinarySensorEntity):
    """The head is set as "radiator covered" (Danfoss attribute 0x4016, read only).

    Same notion as Zigbee2MQTT's ``radiator_covered``. Read by the local tunnel's daily settings
    pass; see ``DanfossLocalEntity`` for availability and freshness.
    """

    _daily = True
    _attribute = "radiator_covered"
    _attr_translation_key = "radiator_covered"

    def __init__(
        self, local: DanfossLocalCoordinator, cloud: DanfossCoordinator, device_id: str
    ) -> None:
        super().__init__(local, cloud, device_id)
        self._attr_unique_id = f"{device_id}_radiator_covered"

    @property
    def is_on(self) -> bool | None:
        raw = self._raw
        return raw if isinstance(raw, bool) else None


class DanfossHeatAvailable(DanfossLocalEntity, BinarySensorEntity):
    """Heat is available to the head from its heat source (Danfoss attribute 0x4030, read only).

    Same notion as Zigbee2MQTT's ``heat_available``. Read by the local tunnel's daily settings pass;
    see ``DanfossLocalEntity`` for availability and freshness. Read only here: on an Ally gateway
    this is driven by the gateway (the boiler-relay link), not a per-head lever, so no write entity
    (like ``load_balancing``); Zigbee2MQTT exposes it writable, we do not.
    """

    _daily = True
    _attribute = "heat_available"
    _attr_translation_key = "heat_available"

    def __init__(
        self, local: DanfossLocalCoordinator, cloud: DanfossCoordinator, device_id: str
    ) -> None:
        super().__init__(local, cloud, device_id)
        self._attr_unique_id = f"{device_id}_heat_available"

    @property
    def is_on(self) -> bool | None:
        raw = self._raw
        return raw if isinstance(raw, bool) else None


class DanfossRelay(DanfossEntity, BinarySensorEntity):
    """Boiler relay on/off (DP 1, read only — contract §4.6).

    Read only by design: the app has no manual relay on/off (confirmed 2026-11-18); the relay is
    server-driven from the heat demand of the linked rooms. The control lever is the room↔relay link
    (``set_relay_room``), not a DP 1 switch. Unavailable while the relay is offline: the cloud then
    keeps its last DP 1, which read ``off`` for a relay that was simply unreachable (real install,
    2026-11-19). ``is_on`` is ``None`` when the DP is absent.
    """

    _attr_device_class = BinarySensorDeviceClass.RUNNING
    _attr_translation_key = "boiler_relay"

    def __init__(self, coordinator: DanfossCoordinator, device_id: str) -> None:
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
    holiday is on record but not started yet) and the full record as ``detail``. Writes go through
    the gated vacation services, not this entity.
    """

    _attr_translation_key = "holiday"

    def __init__(self, coordinator: DanfossCoordinator, gid: str, name: str | None) -> None:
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
