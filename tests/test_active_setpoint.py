"""Active setpoint sensors: one per thermostat, same value and availability. Synthetic data only."""

from __future__ import annotations

from unittest.mock import AsyncMock

from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import entity_registry as er

from custom_components.danfoss_ally_cloud.const import DOMAIN

from .common import CLOUD, ROOMS, Z2M, Bridges, announced

ROOM = "room_1"


def _pair(hass: HomeAssistant, target_id: str) -> tuple[State, State]:
    """(thermostat, active setpoint sensor) of a room or of an isolated head."""
    registry = er.async_get(hass)
    climate_id = registry.async_get_entity_id("climate", DOMAIN, target_id)
    sensor_id = registry.async_get_entity_id("sensor", DOMAIN, f"{target_id}_active_setpoint")
    assert climate_id is not None and sensor_id is not None, target_id
    climate, sensor = hass.states.get(climate_id), hass.states.get(sensor_id)
    assert climate is not None and sensor is not None
    return climate, sensor


def _assert_same(hass: HomeAssistant, target_id: str, expected: float) -> None:
    climate, sensor = _pair(hass, target_id)
    assert float(sensor.state) == climate.attributes["temperature"] == expected


def _assert_unavailable(hass: HomeAssistant, target_id: str) -> None:
    assert [s.state for s in _pair(hass, target_id)] == ["unavailable"] * 2


def _sensor_id(hass: HomeAssistant, target_id: str) -> str | None:
    return er.async_get(hass).async_get_entity_id("sensor", DOMAIN, f"{target_id}_active_setpoint")


async def _fleet(bridges: Bridges) -> None:
    """A head of a coordinator room and an isolated one, both on Zigbee2MQTT."""
    await bridges.online()
    await bridges.push(
        f"{Z2M}/bridge/devices", [announced("grouped", prefix=Z2M), announced("solo", prefix=Z2M)]
    )
    await bridges.push(f"{Z2M}/grouped", {"occupied_heating_setpoint": 20.5})
    await bridges.push(f"{Z2M}/solo", {"occupied_heating_setpoint": 18.0})
    await bridges.push(
        f"{ROOMS}/bridge/rooms", [{"group_id": ROOM, "name": "Room 1", "members": ["grouped"]}]
    )


async def test_sensor_follows_its_thermostat(hass: HomeAssistant, bridges: Bridges) -> None:
    await _fleet(bridges)
    _assert_same(hass, ROOM, 20.5)
    _assert_same(hass, "solo", 18.0)
    # The head was seen before its room: its own sensor went with its own thermostat.
    assert _sensor_id(hass, "grouped") is None

    await bridges.push(f"{Z2M}/grouped", {"occupied_heating_setpoint": 16.0})
    _assert_same(hass, ROOM, 16.0)
    _assert_same(hass, "solo", 18.0)

    await bridges.push(f"{ROOMS}/bridge/state", "offline")
    _assert_unavailable(hass, ROOM)
    _assert_same(hass, "solo", 18.0)
    await bridges.push(f"{Z2M}/solo/availability", "offline")
    _assert_unavailable(hass, "solo")


async def test_sensors_follow_the_rooms(hass: HomeAssistant, bridges: Bridges) -> None:
    """A room of the cloud bridge goes: its sensor too, and its head gets its own back."""
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced("h1")])
    await bridges.push(f"{CLOUD}/h1", {"occupied_heating_setpoint": 19.0})
    await bridges.push(
        f"{CLOUD}/bridge/rooms", [{"group_id": ROOM, "name": "Room 1", "members": ["h1"]}]
    )
    _assert_same(hass, ROOM, 19.0)
    assert _sensor_id(hass, "h1") is None
    await bridges.push(f"{CLOUD}/bridge/rooms", [])
    _assert_same(hass, "h1", 19.0)
    assert _sensor_id(hass, ROOM) is None


async def test_names_and_leftovers(hass: HomeAssistant, mqtt_broker: AsyncMock) -> None:
    bridges = Bridges(hass, mqtt_broker)
    registry = er.async_get(hass)
    # Left by the 1.x MQTT publisher for the isolated head, holding the plain "setpoint" name.
    legacy = registry.async_get_or_create(
        "sensor", "mqtt", f"{DOMAIN}_solo_setpoint", suggested_object_id="solo_setpoint"
    )
    # Left by a head that joined the room while Home Assistant was stopped.
    registry.async_get_or_create(
        "sensor", DOMAIN, "grouped_active_setpoint", config_entry=bridges.entry
    )
    await bridges.setup()
    await _fleet(bridges)

    assert _sensor_id(hass, "grouped") is None
    _, sensor = _pair(hass, "solo")
    assert sensor.attributes["state_class"] == "measurement"
    assert sensor.attributes["device_class"] == "temperature"
    assert sensor.attributes["unit_of_measurement"] == "°C"
    registered = registry.async_get(sensor.entity_id)
    # Diagnostic: not to be taken for a measured temperature (contract §8.3).
    assert registered is not None and registered.entity_category == "diagnostic"
    # The legacy entity is left alone, and ours does not take over its statistics.
    assert registry.async_get(legacy.entity_id) is not None
    assert sensor.entity_id == "sensor.solo_active_setpoint"
