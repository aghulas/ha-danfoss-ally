"""Sensors: temperature, battery and valve opening of a head, setpoint in force of a thermostat,
room sensors, boiler relays, holidays, and the heat demand of a room coordinator.

Each bridge already has, or not, entities of its own for a device: what is created here fills the
gaps (``COMPANION_HEAD_SENSORS``, ``Z2M_HEAD_SENSORS``).
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from functools import partial
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import PERCENTAGE, EntityCategory, UnitOfTemperature
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from pydanfoss_cloud import DanfossDevice, holiday_temperature

from .companion_adapter import CompanionCoordinatorView
from .companion_icon import async_track_icon_entities
from .companion_relays import SENSOR_CLASSES, async_track_relay_entities
from .const import DATA_COORDINATOR, DOMAIN
from .entity import (
    DanfossEntity,
    DanfossHomeEntity,
    DanfossRoomEntity,
    async_track_homes,
    is_cloud_relay,
    remove_registry_entries,
)
from .mqtt_companion import MqttCompanionCoordinator


@dataclass(frozen=True, kw_only=True)
class DanfossSensorDescription(SensorEntityDescription):
    """Describes a sensor, with access to the decoded value."""

    value: Callable[[DanfossDevice], object]


# Per-head readings created for heads served by a cloud-only bridge (``danfoss2mqtt``) only: they
# have no other source of entities, whereas a Zigbee2MQTT head already has Zigbee2MQTT's own (but
# for ``Z2M_HEAD_SENSORS`` below). No fault sensor: faults are raised as Repairs issues and shown on
# the side panel, and a fleet of ~100 heads would carry ~100 more always-"none" entities.
COMPANION_HEAD_SENSORS: tuple[DanfossSensorDescription, ...] = (
    DanfossSensorDescription(
        # Temperature measured by the head: a sensor specific to EACH head (the climate is at room
        # level, the per-head temperature must stay visible per head).
        key="temperature",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        value=lambda d: d.temperature,
    ),
    DanfossSensorDescription(
        key="battery",
        device_class=SensorDeviceClass.BATTERY,
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        native_unit_of_measurement=PERCENTAGE,
        value=lambda d: d.battery,
    ),
    DanfossSensorDescription(
        key="valve_opening",
        translation_key="valve_opening",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        value=lambda d: d.valve_opening,
    ),
)

# The one reading also created for a Zigbee2MQTT head: Zigbee2MQTT publishes the valve opening
# (``pi_heating_demand``) without a ``state_class``, so Home Assistant keeps no long-term statistics
# of it and its history stops at the recorder's retention.
Z2M_HEAD_SENSORS: tuple[DanfossSensorDescription, ...] = tuple(
    desc for desc in COMPANION_HEAD_SENSORS if desc.key == "valve_opening"
)

# Setpoint in force, the thermostat's target temperature: Home Assistant keeps no long-term
# statistics of a climate attribute, so its history stops at the recorder's retention. One per
# THERMOSTAT (room, or isolated head), hence outside the lists above, which are per head.
# - Diagnostic: a plain temperature sensor would be taken for a measured one (area averages, and the
#   side panel's fallback reading, contract §8.3).
# - Key: not ``setpoint``, the name of the sensors the former 1.x MQTT publisher left (platform
#   ``mqtt``). Their
#   unique ids cannot clash with ours, but statistics are kept by entity id: a freed
#   ``sensor.*_setpoint`` would continue their frozen series.
ACTIVE_SETPOINT = DanfossSensorDescription(
    key="active_setpoint",
    translation_key="active_setpoint",
    device_class=SensorDeviceClass.TEMPERATURE,
    state_class=SensorStateClass.MEASUREMENT,
    entity_category=EntityCategory.DIAGNOSTIC,
    native_unit_of_measurement=UnitOfTemperature.CELSIUS,
    value=lambda d: d.setpoint,
)

# Danfoss Ally room sensor (014G2480, Tuya category ``wsdcg``): temperature, humidity, battery,
# all read only (cloud device list, DP 1 / 2 / 4). A device of its own, not a head.
ROOM_SENSORS: tuple[DanfossSensorDescription, ...] = (
    DanfossSensorDescription(
        key="temperature",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        value=lambda d: d.temperature,
    ),
    DanfossSensorDescription(
        key="humidity",
        device_class=SensorDeviceClass.HUMIDITY,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=PERCENTAGE,
        value=lambda d: d.humidity,
    ),
    DanfossSensorDescription(
        key="battery",
        device_class=SensorDeviceClass.BATTERY,
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        native_unit_of_measurement=PERCENTAGE,
        value=lambda d: d.battery,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: CompanionCoordinatorView = hass.data[DOMAIN][entry.entry_id][DATA_COORDINATOR]
    companion = coordinator.companion
    # Holiday setpoint (read only, contract §4.5): one per home.
    entry.async_on_unload(
        async_track_homes(
            coordinator, partial(DanfossHolidaySetpoint, coordinator), async_add_entities
        )
    )
    _track_active_setpoints(hass, entry, coordinator, async_add_entities)

    known_heat_demand: set[str] = set()

    @callback
    def _sync_heat_demand() -> None:
        added: list[SensorEntity] = []
        for prefix in companion.heat_demand_by_prefix:
            if prefix not in known_heat_demand:
                known_heat_demand.add(prefix)
                added.append(DanfossBridgeHeatDemandSensor(entry.entry_id, companion, prefix))
        if added:
            async_add_entities(added)

    _sync_heat_demand()
    entry.async_on_unload(companion.async_add_listener(_sync_heat_demand))
    # Boiler relays a room coordinator shadows or drives (``<prefix>/bridge/relays``): the drive's
    # target, its reason and the mode, read only (companion_relays).
    entry.async_on_unload(
        async_track_relay_entities(entry.entry_id, companion, SENSOR_CLASSES, async_add_entities)
    )

    # The fleet arrives over MQTT AFTER the platforms are set up: the devices are added as they
    # appear. Danfoss Ally room sensors (temperature, humidity, battery); boiler relays the cloud
    # reads, for the rooms driving them (contract §4.6; a relay on Zigbee2MQTT has no linkage in the
    # account, a 0 would be false); and heads, tracked per reading, not per device: one first taken
    # for a Zigbee2MQTT head still gets its other readings once its cloud bridge is known.
    known_devices: set[str] = set()
    known_readings: set[tuple[str, str]] = set()

    @callback
    def _sync_companion_devices() -> None:
        added: list[SensorEntity] = []
        for dev in list(coordinator.data.values()):
            if dev.id in known_devices:
                continue
            if dev.is_sensor:
                added.extend(DanfossSensor(coordinator, dev.id, desc) for desc in ROOM_SENSORS)
            elif is_cloud_relay(dev, companion):
                added.append(DanfossRelayRooms(coordinator, dev.id))
            elif dev.is_head:
                cloud = companion.is_cloud_bridge_device(dev.id)
                for desc in COMPANION_HEAD_SENSORS if cloud else Z2M_HEAD_SENSORS:
                    if (dev.id, desc.key) not in known_readings:
                        known_readings.add((dev.id, desc.key))
                        added.append(DanfossSensor(coordinator, dev.id, desc))
                continue
            else:
                continue
            known_devices.add(dev.id)
        if added:
            async_add_entities(added)

    entry.async_on_unload(async_track_icon_entities(companion, async_add_entities, sensors=True))
    entry.async_on_unload(companion.async_add_listener(_sync_companion_devices))
    _sync_companion_devices()


def _track_active_setpoints(
    hass: HomeAssistant,
    entry: ConfigEntry,
    coordinator: CompanionCoordinatorView,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """One setpoint sensor per thermostat, created and removed when the thermostats are."""
    known_rooms: set[str] = set()
    known_heads: set[str] = set()
    # Grouped heads whose own sensor was removed: the first pass also covers a head that joined a
    # room while Home Assistant was stopped.
    cleared: set[str] = set()

    @callback
    def _sync() -> None:
        # Never on a mere absence from ``rooms`` (a partial device list empties it).
        retired = {gid for gid in known_rooms if coordinator.room_retired(gid)}
        known_rooms.difference_update(retired)
        grouped = set(coordinator.grouped_ids)
        known_heads.difference_update(grouped)
        gone = retired | (grouped - cleared)
        cleared.clear()
        cleared.update(grouped)
        remove_registry_entries(
            hass, entry, "sensor", (f"{uid}_{ACTIVE_SETPOINT.key}" for uid in gone)
        )
        added: list[SensorEntity] = []
        for group_id in coordinator.rooms:
            if group_id not in known_rooms:
                known_rooms.add(group_id)
                added.append(DanfossRoomActiveSetpoint(coordinator, group_id))
        for dev in coordinator.data.values():
            if dev.is_head and dev.id not in grouped and dev.id not in known_heads:
                known_heads.add(dev.id)
                added.append(DanfossSensor(coordinator, dev.id, ACTIVE_SETPOINT))
        if added:
            async_add_entities(added)

    _sync()
    entry.async_on_unload(coordinator.async_add_listener(_sync))


class DanfossSensor(DanfossEntity, SensorEntity):
    """Sensor of a Danfoss head."""

    entity_description: DanfossSensorDescription

    def __init__(
        self,
        coordinator: CompanionCoordinatorView,
        device_id: str,
        description: DanfossSensorDescription,
    ) -> None:
        super().__init__(coordinator, device_id)
        self.entity_description = description
        self._attr_unique_id = f"{device_id}_{description.key}"

    @property
    def native_value(self):
        dev = self.device
        return self.entity_description.value(dev) if dev else None


class DanfossRoomActiveSetpoint(DanfossRoomEntity, SensorEntity):
    """Setpoint in force in a room: its thermostat's target temperature (read only)."""

    entity_description = ACTIVE_SETPOINT

    def __init__(self, coordinator: CompanionCoordinatorView, group_id: str) -> None:
        super().__init__(coordinator, group_id)
        self._attr_unique_id = f"{group_id}_{ACTIVE_SETPOINT.key}"

    @property
    def native_value(self) -> float | None:
        room = self.room
        return room.setpoint if room else None


class DanfossHolidaySetpoint(DanfossHomeEntity, SensorEntity):
    """Holiday setpoint of a home (read only, contract §4.5).

    Temperature of the holiday on record, in progress **or planned** (the holiday binary_sensor
    tells which, its ``scheduled`` attribute flags a planned one). ``None`` when no holiday is on
    record or the record carries no recognised temperature field.
    """

    _attr_device_class = SensorDeviceClass.TEMPERATURE
    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
    _attr_translation_key = "holiday_setpoint"

    def __init__(self, coordinator: CompanionCoordinatorView, gid: str, name: str | None) -> None:
        super().__init__(coordinator, gid, name)
        self._attr_unique_id = f"home_{gid}_holiday_setpoint"

    @property
    def native_value(self) -> float | None:
        holiday = self.holiday
        if not holiday or not holiday.get("detail"):
            return None
        return holiday_temperature(holiday["detail"])


class DanfossRelayRooms(DanfossEntity, SensorEntity):
    """Number of rooms LINKED to a boiler relay (read only — contract §4.6).

    The rooms whose heat demand the cloud uses to switch the relay, as configured in the account
    (``room_link``). It is NOT the number of rooms calling for heat right now: that is not computed
    here (the head's own heat request is the ``heat_required`` binary sensor). Named "Rooms calling
    for heat" until 2.4.2, which was misleading.

    Stays available while the relay is offline, unlike the relay's on/off: the linkage is a cloud
    configuration read from the account, not a reading of the relay, so it is still true then. The
    linked rooms are exposed as the ``rooms`` attribute.
    """

    _require_online = False
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_translation_key = "relay_rooms"

    def __init__(self, coordinator: CompanionCoordinatorView, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_relay_rooms"

    def _linked(self) -> list[dict]:
        rooms = self.coordinator.relay_rooms.get(self._device_id) or []
        return [r for r in rooms if r.get("linked")]

    @property
    def native_value(self) -> int:
        return len(self._linked())

    @property
    def extra_state_attributes(self) -> dict:
        return {"rooms": [r.get("name") for r in self._linked()]}


class DanfossBridgeHeatDemandSensor(SensorEntity):
    """Heat demand published by a room coordinator on ``<prefix>/bridge/heat_demand``."""

    _attr_native_unit_of_measurement = PERCENTAGE
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_should_poll = False

    def __init__(
        self,
        entry_id: str,
        companion: MqttCompanionCoordinator,
        prefix: str,
    ) -> None:
        self._companion = companion
        self._prefix = prefix
        self._attr_unique_id = f"{entry_id}_heat_demand_{prefix}"
        self._attr_name = f"{prefix} heat demand"

    async def async_added_to_hass(self) -> None:
        @callback
        def _on_update() -> None:
            self.async_write_ha_state()

        self.async_on_remove(self._companion.async_add_listener(_on_update))

    @property
    def available(self) -> bool:
        if not self._companion.bridge_online.get(self._prefix, False):
            return False
        raw = self._companion.heat_demand_by_prefix.get(self._prefix)
        if not raw:
            return False
        ts = raw.get("ts")
        valid_for = raw.get("valid_for_s")
        if isinstance(ts, (int, float)) and isinstance(valid_for, (int, float)):
            return (time.time() - float(ts)) <= float(valid_for)
        return True

    @property
    def native_value(self) -> float | None:
        raw = self._companion.heat_demand_by_prefix.get(self._prefix)
        if not raw:
            return None
        val = raw.get("max_valve")
        return float(val) if isinstance(val, (int, float)) else 0.0

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        raw = self._companion.heat_demand_by_prefix.get(self._prefix) or {}
        return {
            "prefix": self._prefix,
            "calling": bool(raw.get("calling", False)),
            "rooms_calling": list(raw.get("rooms_calling") or []),
            "ts": raw.get("ts"),
            "valid_for_s": raw.get("valid_for_s"),
        }
