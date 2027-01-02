"""Life of a Companion entry: setup, unload, removal, and the rooms it builds."""

from unittest.mock import AsyncMock

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud import DanfossRuntimeData, async_remove_entry
from custom_components.danfoss_ally_cloud.const import (
    CONF_MQTT_PREFIXES,
    DATA_COORDINATOR,
    DATA_JOBS,
    DATA_SCHEDULES,
    DOMAIN,
)

from .common import CLOUD, COMPANION_DATA, Z2M, Bridges, announced

_INIT = "custom_components.danfoss_ally_cloud"
_ROOM = {"group_id": "77", "name": "Room", "pid": "03wvrwpv", "members": ["a", "b"]}


async def _heads(bridges: Bridges, **temperatures: float) -> None:
    await bridges.online(CLOUD)
    await bridges.push(f"{CLOUD}/bridge/devices", [announced(h) for h in temperatures])
    for head_id, temperature in temperatures.items():
        await bridges.push(f"{CLOUD}/{head_id}/availability", "online")
        await bridges.push(f"{CLOUD}/{head_id}", {"local_temperature": temperature, "battery": 90})


async def test_setup_and_unload(hass: HomeAssistant, bridges: Bridges, monkeypatch):
    await _heads(bridges, a=20.5)
    assert float(hass.states.get("sensor.a_battery").state) == 90
    assert hass.states.get("climate.a").attributes["current_temperature"] == 20.5

    stop = AsyncMock(wraps=bridges.companion.async_stop)
    monkeypatch.setattr(bridges.companion, "async_stop", stop)
    assert await hass.config_entries.async_unload(bridges.entry.entry_id)
    await hass.async_block_till_done()
    stop.assert_awaited_once()
    assert bridges.entry.entry_id not in hass.data[DOMAIN]
    assert hass.states.get("climate.a").state == "unavailable"


async def test_runtime_data_is_the_store(hass: HomeAssistant, bridges: Bridges):
    runtime = bridges.entry.runtime_data
    assert isinstance(runtime, DanfossRuntimeData)
    assert runtime.coordinator is bridges.store[DATA_COORDINATOR]
    assert runtime.jobs is bridges.store[DATA_JOBS]
    assert runtime.schedules is bridges.store[DATA_SCHEDULES]


async def test_prefixes_come_from_the_options_then_the_entry_then_the_default(
    hass: HomeAssistant, mqtt_broker: AsyncMock
):
    cases = [
        ({CONF_MQTT_PREFIXES: ["edited"]}, {CONF_MQTT_PREFIXES: "first,second"}, ("edited",)),
        ({}, {CONF_MQTT_PREFIXES: "first, second"}, ("first", "second")),
        ({}, {CONF_MQTT_PREFIXES: []}, (Z2M, CLOUD)),
    ]
    for options, data, expected in cases:
        mqtt_mod.async_subscribe.reset_mock()
        entry = MockConfigEntry(domain=DOMAIN, data={**COMPANION_DATA, **data}, options=options)
        entry.add_to_hass(hass)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        assert hass.data[DOMAIN][entry.entry_id]["companion"].prefixes == expected
        topics = [call.args[1] for call in mqtt_mod.async_subscribe.await_args_list]
        assert {t.split("/", 1)[0] for t in topics} == set(expected)
        assert await hass.config_entries.async_unload(entry.entry_id)


async def test_room_is_built_from_its_heads(hass: HomeAssistant, bridges: Bridges):
    await _heads(bridges, a=18.0, b=20.0, c=25.0)
    await bridges.push(f"{CLOUD}/bridge/rooms", [_ROOM])
    view = bridges.view
    assert set(view.data) == {"a", "b", "c"}
    assert view.rooms["77"].temperature == 19.0  # mean
    assert view.grouped_ids == {"a", "b"}
    assert (view.group_of("a"), view.group_of("c")) == ("77", None)


async def test_heads_are_isolated_without_a_room_list(hass: HomeAssistant, bridges: Bridges):
    await _heads(bridges, a=18.0)
    await bridges.push(f"{CLOUD}/bridge/rooms", "{not json")
    assert bridges.view.rooms == {} and bridges.view.grouped_ids == set()
    assert hass.states.get("climate.a") is not None


async def test_removal_drops_every_stored_file(hass: HomeAssistant, bridges: Bridges, hass_storage):
    """A reload keeps them; the files left by earlier versions go too."""
    entry_id = bridges.entry.entry_id
    left = [f"{DOMAIN}.{entry_id}.{name}" for name in ("homes", "messages")]
    for key in left:
        hass_storage[key] = {"version": 1, "minor_version": 1, "key": key, "data": {}}

    assert await hass.config_entries.async_reload(entry_id)
    assert bridges.entry.state is ConfigEntryState.LOADED
    assert all(key in hass_storage for key in left)

    await hass.config_entries.async_remove(entry_id)
    await hass.async_block_till_done()
    assert [key for key in hass_storage if entry_id in key] == []


async def test_frontend_goes_with_the_last_entry_only(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
):
    unregister = AsyncMock()
    monkeypatch.setattr(f"{_INIT}.async_unregister_frontend", unregister)
    removed = MockConfigEntry(domain=DOMAIN, data=dict(COMPANION_DATA))
    other = MockConfigEntry(domain=DOMAIN, data=dict(COMPANION_DATA))
    # Called as Home Assistant does: the removed entry is no longer in its list.
    other.add_to_hass(hass)
    await async_remove_entry(hass, removed)
    unregister.assert_not_awaited()

    await hass.config_entries.async_remove(other.entry_id)
    unregister.reset_mock()
    await async_remove_entry(hass, removed)
    unregister.assert_awaited_once()
