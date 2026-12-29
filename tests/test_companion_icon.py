"""Danfoss Icon / Icon2 floor heating in the Companion: shown, never written, seen by nothing else.

No Icon at hand: synthetic data, in the shape owners of one published.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any
from unittest.mock import AsyncMock

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud import async_remove_config_entry_device
from custom_components.danfoss_ally_cloud.const import DATA_COORDINATOR, DOMAIN
from custom_components.danfoss_ally_cloud.diagnostics import async_get_config_entry_diagnostics
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator

ICON = "0x00000000000d0001"
ALONE = "0x00000000000d0002"
HEAD = "0x00000000000a0001"
ROOM = {"clusters": {"input": ["genPowerCfg", "hvacThermostat"]}}


def _icon(rooms: tuple[int, ...], ieee: str = ICON, name: str = "floor", **extra: Any) -> dict:
    endpoints = {str(n): ROOM for n in rooms}
    if ieee == ICON:
        endpoints["232"] = {"clusters": {"input": ["haDiagnostic"]}}
    return {
        "ieee_address": ieee,
        "friendly_name": name,
        "manufacturer": "Danfoss",
        "model_id": "0x0210" if ieee == ICON else "0x8040",
        "definition": {"vendor": "Danfoss", "model": "Icon2", "description": "Main Controller"},
        "endpoints": endpoints,
        **extra,
    }


HEAD_ENTRY = {
    "ieee_address": HEAD,
    "friendly_name": "head",
    "definition": {"vendor": "Danfoss", "model": "014G2461", "description": "Head"},
}
STATE = {
    "local_temperature_1": 20.5,
    "occupied_heating_setpoint_1": 21,
    "output_status_1": "active",
    "running_state_1": "heat",
    "battery_1": 90,
    "humidity_1": 48,
    "temperature_1": -327.68,
    "room_status_code_1": "no_error",
    "local_temperature_2": 19.0,
    "temperature_2": 24.5,
    "local_temperature_3": None,
    "system_status_water_232": "hot_water_flow_in_pipes",
}

Send = Callable[[str, Any], None]


@pytest.fixture
def pub(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    mock = AsyncMock()
    monkeypatch.setattr(mqtt_mod, "async_publish", mock)
    return mock


@pytest.fixture
async def entry(
    hass: HomeAssistant, pub: AsyncMock, monkeypatch: pytest.MonkeyPatch
) -> MockConfigEntry:
    monkeypatch.setattr(MqttCompanionCoordinator, "async_start", AsyncMock())
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={"connection_mode": "mqtt_companion", "mqtt_prefixes": ["zigbee2mqtt"]},
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


@pytest.fixture
def send(hass: HomeAssistant, entry: MockConfigEntry) -> Send:
    companion = hass.data[DOMAIN][entry.entry_id]["companion"]

    def _send(topic: str, payload: Any) -> None:
        text = payload if isinstance(payload, str) else json.dumps(payload)
        companion.process_mqtt_message(f"zigbee2mqtt/{topic}", text)

    _send("bridge/state", "online")
    return _send


def _state(hass: HomeAssistant, domain: str, endpoint: int, key: str, ieee: str = ICON) -> Any:
    entity_id = er.async_get(hass).async_get_entity_id(
        domain, DOMAIN, f"icon_{ieee}_{endpoint}_{key}"
    )
    return hass.states.get(entity_id) if entity_id else None


def _icon_entities(hass: HomeAssistant, entry: MockConfigEntry) -> list[er.RegistryEntry]:
    entries = er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    return [e for e in entries if e.unique_id.startswith("icon_")]


async def test_one_device_per_room_with_what_it_reports(
    hass: HomeAssistant, entry: MockConfigEntry, send: Send
) -> None:
    send("bridge/devices", [_icon((1, 2, 3))])
    send("floor", STATE)
    await hass.async_block_till_done()

    expected = {
        "temperature": "20.5",
        "active_setpoint": "21.0",
        "icon_action": "heating",
        "humidity": "48.0",
        "battery": "90.0",
    }
    assert {key: _state(hass, "sensor", 1, key).state for key in expected} == expected
    problem = _state(hass, "binary_sensor", 1, "problem")
    assert (problem.state, problem.attributes["status"]) == ("off", "no_error")
    # No floor sensor in room 1; room 2 has one; endpoint 3 never spoke.
    assert _state(hass, "sensor", 1, "floor_temperature") is None
    assert _state(hass, "sensor", 2, "floor_temperature").state == "24.5"
    assert not [e for e in _icon_entities(hass, entry) if e.unique_id.startswith(f"icon_{ICON}_3")]
    names = {d.name for d in dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)}
    assert {"floor 1", "floor 2"} <= names


async def test_nothing_can_be_commanded(
    hass: HomeAssistant, entry: MockConfigEntry, send: Send, pub: AsyncMock
) -> None:
    send("bridge/devices", [_icon((1, 2))])
    send("floor", STATE)
    await hass.async_block_till_done()
    assert {e.domain for e in _icon_entities(hass, entry)} == {"sensor", "binary_sensor"}
    companion = hass.data[DOMAIN][entry.entry_id]["companion"]
    assert not companion.supports_device_set(ICON, "occupied_heating_setpoint")
    with pytest.raises(KeyError):
        await companion.async_send_device_set(ICON, setpoint=21.0)
    with pytest.raises(KeyError):
        await companion.async_send_raw_device_set(ICON, {"occupied_heating_setpoint_1": 21})
    pub.assert_not_awaited()


async def test_out_of_the_fleet_and_the_head_unchanged(
    hass: HomeAssistant, entry: MockConfigEntry, send: Send
) -> None:
    store = hass.data[DOMAIN][entry.entry_id]
    send("bridge/devices", [_icon((1, 2)), HEAD_ENTRY])
    send("floor", STATE)
    send("head", {"local_temperature": 19.0, "occupied_heating_setpoint": 20.0})
    await hass.async_block_till_done()
    view = store[DATA_COORDINATOR]
    assert set(view.data) == set(store["companion"].device_route) == {HEAD}
    assert view.data[HEAD].temperature == 19.0
    assert not view.rooms


async def test_state_and_availability_before_the_device_list(
    hass: HomeAssistant, entry: MockConfigEntry, send: Send
) -> None:
    send("floor", STATE)
    send("floor/availability", {"state": "offline"})
    send("bridge/devices", [_icon((1, 2))])
    await hass.async_block_till_done()
    assert _state(hass, "sensor", 1, "temperature").state == "unavailable"
    send("floor/availability", {"state": "online"})
    await hass.async_block_till_done()
    assert _state(hass, "sensor", 1, "temperature").state == "20.5"
    send("bridge/state", "offline")
    await hass.async_block_till_done()
    assert _state(hass, "sensor", 1, "temperature").state == "unavailable"


async def test_lost_thermostat_shows_its_fault_only(
    hass: HomeAssistant, entry: MockConfigEntry, send: Send
) -> None:
    send("bridge/devices", [_icon((1, 2))])
    send("floor", STATE)
    send("floor", {**STATE, "room_status_code_1": "missing_rt"})
    await hass.async_block_till_done()
    assert _state(hass, "sensor", 1, "temperature").state == "unavailable"
    assert _state(hass, "binary_sensor", 1, "problem").state == "on"
    assert _state(hass, "sensor", 2, "temperature").state == "19.0"


async def test_cold_water_is_cooling(
    hass: HomeAssistant, entry: MockConfigEntry, send: Send
) -> None:
    send("bridge/devices", [_icon((1, 2))])
    send("floor", {**STATE, "system_status_water_232": "cool_water_flow_in_pipes"})
    await hass.async_block_till_done()
    assert _state(hass, "sensor", 1, "icon_action").state == "cooling"


async def test_thermostat_on_its_own_keeps_its_name(
    hass: HomeAssistant, entry: MockConfigEntry, send: Send
) -> None:
    send("bridge/devices", [_icon((1,), ALONE, "bath")])
    send("bath", {"local_temperature_1": 22.0})
    await hass.async_block_till_done()
    state = _state(hass, "sensor", 1, "temperature", ALONE)
    assert state.state == "22.0"
    assert state.name.startswith("bath ") and "1" not in state.name


async def test_room_removed_then_device_gone(
    hass: HomeAssistant, entry: MockConfigEntry, send: Send
) -> None:
    send("bridge/devices", [_icon((1, 2))])
    send("floor", STATE)
    await hass.async_block_till_done()
    registry = dr.async_get(hass)
    device = {
        next(iter(d.identifiers))[1]: d
        for d in dr.async_entries_for_config_entry(registry, entry.entry_id)
    }[f"icon_{ICON}_2"]
    assert not await async_remove_config_entry_device(hass, entry, device)
    send("bridge/devices", [_icon((1,), friendly_name="renamed")])
    await hass.async_block_till_done()
    assert _state(hass, "sensor", 2, "temperature").state == "unavailable"
    assert await async_remove_config_entry_device(hass, entry, device)
    # Same readings under the new name, updates included.
    send("renamed", {"local_temperature_1": 21.5})
    await hass.async_block_till_done()
    assert _state(hass, "sensor", 1, "temperature").state == "21.5"
    send("bridge/devices", [])
    await hass.async_block_till_done()
    assert _state(hass, "sensor", 1, "temperature").state == "unavailable"


async def test_bad_or_unchanged_messages_do_not_refresh(
    hass: HomeAssistant, entry: MockConfigEntry, send: Send
) -> None:
    send("bridge/devices", [_icon((1, 2))])
    send("floor", STATE)
    calls: list[None] = []
    hass.data[DOMAIN][entry.entry_id]["companion"].async_add_listener(lambda: calls.append(None))
    for payload in ("{", [], {**STATE, "linkquality": 12}):
        send("floor", payload)
    assert calls == []


async def test_diagnostics_help_an_owner_and_hide_ids(
    hass: HomeAssistant, entry: MockConfigEntry, send: Send
) -> None:
    send("bridge/devices", [_icon((1, 2))])
    send("floor", STATE)
    diag = await async_get_config_entry_diagnostics(hass, entry)
    assert diag["icon"][0]["declared_rooms"] == [1, 2]
    assert diag["icon"][0]["rooms"][1]["temperature"] == 20.5
    text = json.dumps(diag["icon"])
    assert ICON not in text and "floor" not in text.replace("floor_temperature", "")
