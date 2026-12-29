"""Danfoss Icon / Icon2 floor heating read through Zigbee2MQTT, READ ONLY (contract §2.5).

Kept apart from the Companion's fleet on purpose. ``MqttCompanionCoordinator.data`` feeds the rooms,
the heat demand, the balancing, the repairs and every write path; an Icon room is none of their
business, so it never enters that table: it lives in ``IconFleet``, which has no way to send.
The one exception, a setpoint trial closed by default, is in ``companion_icon_write``.

Sensors only, no thermostat entity: Zigbee2MQTT's own discovery already gives one that works, and
one that refuses every setpoint would only be in the way. No such hardware was at hand.
"""

from __future__ import annotations

import asyncio
import copy
import json
import re
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import PERCENTAGE, EntityCategory, UnitOfTemperature
from homeassistant.core import CALLBACK_TYPE, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity
from pydanfoss_cloud import (
    IconDevice,
    IconRoom,
    decode_icon_descriptor,
    decode_icon_state,
    update_icon_descriptor,
)

from .const import DOMAIN

if TYPE_CHECKING:
    from .mqtt_companion import MqttCompanionCoordinator


_LIMIT_KEY = re.compile(r"(min|max)_heat_setpoint_limit_l?(\d+)")


class IconFleet:
    """The Icon devices the bridges declare, by id, with the topic each one publishes on."""

    def __init__(self) -> None:
        self.devices: dict[str, IconDevice] = {}
        self._topics: dict[tuple[str, str], str] = {}  # (prefix, friendly name) -> id
        # Setpoint trial (``companion_icon_write``): the ONE room it is open on, None = closed.
        self.trial_room: str | None = None
        self.limits: dict[tuple[str, int], tuple[float | None, float | None]] = {}
        self.write_lock = asyncio.Lock()
        self._watchers: list[tuple[str, int, Callable[[float], None]]] = []

    def prefix_of(self, dev_id: str) -> str | None:
        return next((key[0] for key, value in self._topics.items() if value == dev_id), None)

    def declare(self, prefix: str, entries: Iterable[Any]) -> None:
        """Take a bridge's whole device list: what it no longer holds is forgotten."""
        for key in [k for k in self._topics if k[0] == prefix]:
            del self._topics[key]
        for entry in entries:
            fresh = decode_icon_descriptor(entry) if isinstance(entry, Mapping) else None
            if fresh is None:
                continue
            known = self.devices.setdefault(fresh.id, fresh)
            if known is not fresh:
                update_icon_descriptor(known, fresh)
            self._topics[(prefix, fresh.name)] = fresh.id
        listed = set(self._topics.values())
        self.devices = {k: v for k, v in self.devices.items() if k in listed}

    def get(self, prefix: str, friendly: str) -> IconDevice | None:
        dev_id = self._topics.get((prefix, friendly))
        return self.devices.get(dev_id) if dev_id is not None else None

    def apply_state(self, dev: IconDevice, payload: dict[str, Any]) -> bool:
        """Apply a state message; True when it changed what the entities show."""
        before = copy.deepcopy(dev)
        return self._apply_limits(dev, payload) | (decode_icon_state(dev, payload) != before)

    def _apply_limits(self, dev: IconDevice, payload: dict[str, Any]) -> bool:
        """Keep each room's own setpoint limits, the bounds of the trial's setpoint."""
        changed = False
        for key, value in payload.items():
            match = _LIMIT_KEY.fullmatch(key)
            if match is None or isinstance(value, bool) or not isinstance(value, int | float):
                continue
            room = (dev.id, int(match[2]))
            low, high = self.limits.get(room, (None, None))
            fresh = (float(value), high) if match[1] == "min" else (low, float(value))
            changed |= fresh != (low, high)
            self.limits[room] = fresh
        return changed

    def watch(self, dev_id: str, endpoint: int, heard: Callable[[float], None]) -> CALLBACK_TYPE:
        """Call ``heard`` with the setpoint of EVERY state message of a room, repeats included."""
        watcher = (dev_id, endpoint, heard)
        self._watchers.append(watcher)
        return lambda: self._watchers.remove(watcher)

    def observe(self, prefix: str, friendly: str, raw_payload: str | bytes) -> None:
        """Show a raw state message to the watchers; free when there is none."""
        if not self._watchers or (dev := self.get(prefix, friendly)) is None:
            return
        try:
            payload = json.loads(raw_payload)
        except (ValueError, UnicodeDecodeError):
            return
        if not isinstance(payload, dict):
            return
        for dev_id, endpoint, heard in list(self._watchers):
            value = payload.get(
                f"occupied_heating_setpoint_{endpoint}",
                payload.get(f"occupied_heating_setpoint_l{endpoint}"),
            )
            if dev_id == dev.id and isinstance(value, int | float):
                heard(float(value))


@dataclass(frozen=True, kw_only=True)
class IconSensorDescription(SensorEntityDescription):
    value: Callable[[IconDevice, IconRoom], float | str | None]


ICON_SENSORS: tuple[IconSensorDescription, ...] = (
    IconSensorDescription(
        key="temperature",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        value=lambda _dev, room: room.temperature,
    ),
    # Diagnostic, like the heads': otherwise taken for a measured temperature.
    IconSensorDescription(
        key="active_setpoint",
        translation_key="active_setpoint",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        value=lambda _dev, room: room.setpoint,
    ),
    IconSensorDescription(
        key="icon_action",
        translation_key="icon_action",
        device_class=SensorDeviceClass.ENUM,
        options=["heating", "cooling", "idle"],
        value=lambda dev, room: dev.action(room),
    ),
    IconSensorDescription(
        key="floor_temperature",
        translation_key="floor_temperature",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        value=lambda _dev, room: room.floor_temperature,
    ),
    IconSensorDescription(
        key="humidity",
        device_class=SensorDeviceClass.HUMIDITY,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=PERCENTAGE,
        value=lambda _dev, room: room.humidity,
    ),
    IconSensorDescription(
        key="battery",
        device_class=SensorDeviceClass.BATTERY,
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        native_unit_of_measurement=PERCENTAGE,
        value=lambda _dev, room: room.battery,
    ),
)


def icon_room_key(dev_id: str, endpoint: int) -> str:
    """Identifier of an Icon room's device in the registry."""
    return f"icon_{dev_id}_{endpoint}"


def icon_device_keys(companion: MqttCompanionCoordinator) -> set[str]:
    return {icon_room_key(d.id, n) for d in companion.icons.devices.values() for n in d.rooms}


class IconEntity(Entity):
    """One reading of one room. Unavailable rather than wrong."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(
        self, companion: MqttCompanionCoordinator, dev_id: str, endpoint: int, key: str
    ) -> None:
        self._companion = companion
        self._dev_id = dev_id
        self._endpoint = endpoint
        self._attr_unique_id = f"{icon_room_key(dev_id, endpoint)}_{key}"
        dev = companion.icons.devices[dev_id]
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, icon_room_key(dev_id, endpoint))},
            # The controller does not know the rooms' names: only its endpoints' numbers.
            name=f"{dev.name} {endpoint}" if dev.is_controller else dev.name,
            manufacturer="Danfoss",
            model={1: "Icon", 2: "Icon2"}.get(dev.generation or 0, "Icon / Icon2"),
        )

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self._companion.async_add_listener(self.async_write_ha_state))

    @property
    def _reading(self) -> tuple[IconDevice, IconRoom] | None:
        """The device and the room while both are there and their bridge answers."""
        dev = self._companion.icons.devices.get(self._dev_id)
        room = dev.rooms.get(self._endpoint) if dev is not None else None
        prefix = self._companion.icons.prefix_of(self._dev_id)
        if dev is None or room is None or not dev.online or prefix is None:
            return None
        return (dev, room) if self._companion.bridge_online.get(prefix, False) else None


class IconSensor(IconEntity, SensorEntity):
    entity_description: IconSensorDescription

    def __init__(
        self,
        companion: MqttCompanionCoordinator,
        dev_id: str,
        endpoint: int,
        description: IconSensorDescription,
    ) -> None:
        super().__init__(companion, dev_id, endpoint, description.key)
        self.entity_description = description

    @property
    def available(self) -> bool:
        # A thermostat its controller lost: Zigbee2MQTT repeats the last readings.
        return (reading := self._reading) is not None and reading[1].reachable

    @property
    def native_value(self) -> float | str | None:
        reading = self._reading
        return None if reading is None else self.entity_description.value(*reading)


class IconRoomProblem(IconEntity, BinarySensorEntity):
    """Fault the controller reports in a room; stays available when the thermostat is lost."""

    _attr_device_class = BinarySensorDeviceClass.PROBLEM
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, companion: MqttCompanionCoordinator, dev_id: str, endpoint: int) -> None:
        super().__init__(companion, dev_id, endpoint, "problem")

    @property
    def available(self) -> bool:
        return self._reading is not None

    @property
    def is_on(self) -> bool | None:
        reading = self._reading
        return None if reading is None else reading[1].problem

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        reading = self._reading
        return {} if reading is None else {"status": reading[1].status}


@callback
def async_track_icon_entities(
    companion: MqttCompanionCoordinator,
    add: Callable[[list[Any]], None],
    *,
    sensors: bool,
) -> CALLBACK_TYPE:
    """Create the Icon entities now and as readings come; return the unsub.

    An entity is made for a reading heard at least once: no floor temperature without a floor
    sensor, nothing at all for a room that does not exist. ``sensors`` False = the faults.
    """
    known: set[tuple[str, int, str]] = set()

    @callback
    def _sync() -> None:
        added: list[IconEntity] = []
        for dev in companion.icons.devices.values():
            for number, room in dev.rooms.items():
                for desc in ICON_SENSORS if sensors else ():
                    key = (dev.id, number, desc.key)
                    if key not in known and desc.value(dev, room) is not None:
                        known.add(key)
                        added.append(IconSensor(companion, dev.id, number, desc))
                key = (dev.id, number, "problem")
                if not sensors and key not in known and room.status is not None:
                    known.add(key)
                    added.append(IconRoomProblem(companion, dev.id, number))
        if added:
            add(added)

    _sync()
    return companion.async_add_listener(_sync)
