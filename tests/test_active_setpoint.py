"""Active setpoint sensors: one per thermostat, same value and availability. Synthetic data only."""

from __future__ import annotations

import json
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud.const import (
    CONF_CONNECTION_MODE,
    CONF_MQTT_PREFIXES,
    CONNECTION_MODE_MQTT_COMPANION,
    DOMAIN,
)

from .common import ENTRY_DATA, FakeCloudClient, head

ROOM = "77"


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


async def test_direct_cloud(hass: HomeAssistant) -> None:
    entry = MockConfigEntry(domain=DOMAIN, data=ENTRY_DATA, unique_id="compte@exemple.fr")
    entry.add_to_hass(hass)
    registry = er.async_get(hass)
    # Left by the v1 MQTT publisher for the isolated head, holding the plain "setpoint" name.
    legacy = registry.async_get_or_create(
        "sensor", "mqtt", f"{DOMAIN}_solo_setpoint", suggested_object_id="solo_setpoint"
    )
    # Left by a head that joined the room while Home Assistant was stopped.
    joined = registry.async_get_or_create("sensor", DOMAIN, "a_active_setpoint", config_entry=entry)
    room_head, solo = head("a", "Salle 1 #1", setpoint=21.5), head("solo", "Solo", setpoint=17.0)
    fake = FakeCloudClient(
        devices=[room_head, solo],
        groups=[{"group_id": ROOM, "name": "Salle 1", "pid": "03wvrwpv", "head_count": 1}],
        members={ROOM: ["a"]},
    )
    with patch("custom_components.danfoss_ally_cloud.CloudClient", return_value=fake):
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()

    _assert_same(hass, ROOM, 21.5)
    _assert_same(hass, "solo", 17.0)
    assert registry.async_get(joined.entity_id) is None  # a grouped head has none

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

    coordinator = hass.data[DOMAIN][entry.entry_id]["coordinator"]
    room_head.setpoint = 16.0
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    _assert_same(hass, ROOM, 16.0)

    room_head.online = solo.online = False
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    _assert_unavailable(hass, ROOM)
    _assert_unavailable(hass, "solo")

    await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()


async def test_companion(hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch) -> None:
    """A room of a room coordinator, and an isolated Zigbee2MQTT head, arriving after setup."""
    monkeypatch.setattr(mqtt_mod, "async_wait_for_mqtt_client", AsyncMock(return_value=True))
    monkeypatch.setattr(mqtt_mod, "async_subscribe", AsyncMock(return_value=lambda: None))
    monkeypatch.setattr(mqtt_mod, "async_publish", AsyncMock())
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={
            CONF_CONNECTION_MODE: CONNECTION_MODE_MQTT_COMPANION,
            CONF_MQTT_PREFIXES: "zigbee2mqtt,danfoss_rooms",
        },
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    comp = hass.data[DOMAIN][entry.entry_id]["companion"]

    async def push(topic: str, payload: Any) -> None:
        text = payload if isinstance(payload, str) else json.dumps(payload)
        comp.process_mqtt_message(topic, text)
        await hass.async_block_till_done()

    for prefix in ("zigbee2mqtt", "danfoss_rooms"):
        await push(f"{prefix}/bridge/state", {"state": "online"})
    definition = {"vendor": "Danfoss", "model": "014G2461"}
    await push(
        "zigbee2mqtt/bridge/devices",
        [
            {"ieee_address": "0xA1", "friendly_name": "Salle 1 #1", "definition": definition},
            {"ieee_address": "0xA2", "friendly_name": "Solo", "definition": definition},
        ],
    )
    await push("zigbee2mqtt/Salle 1 #1", {"occupied_heating_setpoint": 20.5})
    await push("zigbee2mqtt/Solo", {"occupied_heating_setpoint": 18.0})
    room = {"group_id": "salle_1", "name": "Salle 1", "prefix": "zigbee2mqtt", "members": ["0xA1"]}
    await push("danfoss_rooms/bridge/rooms", [room])

    _assert_same(hass, "salle_1", 20.5)
    _assert_same(hass, "0xA2", 18.0)
    # The head was seen before its room: its own sensor went with its own thermostat.
    registry = er.async_get(hass)
    assert registry.async_get_entity_id("sensor", DOMAIN, "0xA1_active_setpoint") is None

    await push("danfoss_rooms/bridge/state", "offline")
    _assert_unavailable(hass, "salle_1")
    _assert_same(hass, "0xA2", 18.0)
    await push("zigbee2mqtt/Solo/availability", "offline")
    _assert_unavailable(hass, "0xA2")

    await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
