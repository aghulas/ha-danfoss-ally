"""Water and outdoor sensors chosen by the user (contract §3.11): storage, rights, analysis."""

from __future__ import annotations

import json
from typing import Any
from unittest.mock import patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.storage import Store
from homeassistant.util.file import WriteError
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.components.recorder.common import (
    async_wait_recording_done,
)

from custom_components.danfoss_ally_cloud import async_remove_entry
from custom_components.danfoss_ally_cloud import heating_probes as hp
from custom_components.danfoss_ally_cloud import websocket_api as ws
from custom_components.danfoss_ally_cloud.const import DATA_HEATING_PROBES, DOMAIN

from .test_heating_history import (
    ENTRY,
    ZIGBEE_CIRCUIT,
    _history,
    _import,
    _setpoints,
    _store,
    auto_enable_custom_integrations,  # noqa: F401 - the recorder before ``hass``
)
from .test_heating_journal import _call

KEY = f"{DOMAIN}.{ENTRY}.heating_probes"
OUTDOOR, WATER = "sensor.outdoor", "sensor.flow"


def _sensor(hass: HomeAssistant, entity_id: str, unit: str = "°C", **attributes: Any) -> None:
    fields = {"unit_of_measurement": unit, "state_class": "measurement", **attributes}
    hass.states.async_set(entity_id, "10", {"friendly_name": entity_id[7:].title(), **fields})


async def _setup(hass: HomeAssistant) -> dict[str, Any]:
    store = _store(hass)
    await hp.async_setup(hass, store, ENTRY)
    _sensor(hass, OUTDOOR)
    _sensor(hass, WATER)
    return store


async def _save(hass: HomeAssistant, **fields: Any) -> Any:
    return await _call(hass, ws.ws_heating_probes_save, **fields)


async def _analysis(hass: HomeAssistant, **fields: Any) -> dict[str, Any]:
    fields = fields or {"circuit": ZIGBEE_CIRCUIT}
    connection = await _call(hass, ws.ws_heating_analysis, admin=False, **fields)
    assert connection.errors == {}
    result: dict[str, Any] = connection.results[1]
    return result


async def test_choose_change_and_forget(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    await _setup(hass)
    outdoor = {"entity_id": OUTDOOR, "name": "Outdoor"}
    water = {"entity_id": WATER, "name": "Flow"}
    saved = await _save(hass, circuit=ZIGBEE_CIRCUIT, outdoor=OUTDOOR, water=WATER)
    assert saved.results[1] == {"outdoor": outdoor, "water": water, "ready_at": None}
    # The outdoor sensor serves every circuit, the water sensor its own only.
    assert (await _analysis(hass, circuit="relay:devR"))["probes"] == {
        "outdoor": outdoor,
        "water": None,
    }
    rooms = [{"type": "room", "id": "room_1"}]
    assert (await _analysis(hass, targets=rooms))["probes"]["water"] is None
    # A field that is not given stays.
    changed = await _save(hass, circuit=ZIGBEE_CIRCUIT, outdoor=None)
    assert changed.results[1] == {"outdoor": None, "water": water, "ready_at": None}
    await _save(hass, circuit=ZIGBEE_CIRCUIT, water=None)
    assert hass_storage[KEY]["data"] == {"outdoor": None, "water": {}, "ready_at": None}


async def test_the_time_of_the_morning_is_kept(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    # A file written before 2.17.0 has no time.
    old = {"outdoor": OUTDOOR, "water": {ZIGBEE_CIRCUIT: WATER}}
    hass_storage[KEY] = {"version": 1, "minor_version": 1, "key": KEY, "data": old}
    await _setup(hass)
    await _history(hass, {"0xA1": 30.0, "0xA2": 30.0, "0xA3": 30.0})
    await _setpoints(hass, "room_1", "room_2")
    before = await _analysis(hass)
    assert before["ready_at"] is None and before["indicators"]["morning"] is None
    saved = await _save(hass, ready_at="08:30")
    assert saved.results[1]["ready_at"] == "08:30"
    assert hass_storage[KEY]["data"] == {**old, "ready_at": "08:30"}
    await _setup(hass)  # as after a restart
    # Used by every request that does not say otherwise.
    result = await _analysis(hass)
    assert (result["ready_at"], result["indicators"]["morning"]["ready_at"]) == ("08:30", "08:30")
    other = await _analysis(hass, circuit=ZIGBEE_CIRCUIT, ready_at="07:15")
    assert (other["ready_at"], other["indicators"]["morning"]["ready_at"]) == ("08:30", "07:15")
    assert (await _analysis(hass, circuit=ZIGBEE_CIRCUIT, ready_at=None))["indicators"][
        "morning"
    ] is None
    # Choosing a sensor leaves it; None forgets it.
    assert (await _save(hass, outdoor=None)).results[1]["ready_at"] == "08:30"
    assert (await _save(hass, ready_at=None)).results[1]["ready_at"] is None
    assert (await _analysis(hass))["ready_at"] is None
    json.dumps(result)


async def test_a_time_saved_during_an_analysis_is_not_that_of_its_figures(
    hass: HomeAssistant,
) -> None:
    store = await _setup(hass)
    await _history(hass, {"0xA1": 30.0, "0xA2": 30.0, "0xA3": 30.0})
    await _setpoints(hass, "room_1", "room_2")
    await _save(hass, ready_at="07:00")
    read = ws.heating.analysis

    async def slow(*args: Any, **kwargs: Any) -> dict[str, Any]:
        result: dict[str, Any] = await read(*args, **kwargs)
        await _save(hass, ready_at="08:30")
        return result

    with patch.object(ws.heating, "analysis", slow):
        result = await _analysis(hass)
    assert (result["ready_at"], result["indicators"]["morning"]["ready_at"]) == ("07:00", "07:00")
    assert hp.of(store).ready_text == "08:30"


async def test_follows_a_renamed_sensor_and_tells_a_deleted_one(hass: HomeAssistant) -> None:
    await _setup(hass)
    registry = er.async_get(hass)
    own = registry.async_get_or_create("sensor", "demo", "out", suggested_object_id="roof")
    _sensor(hass, own.entity_id)
    await _save(hass, outdoor=own.entity_id)
    registry.async_update_entity(own.entity_id, new_entity_id="sensor.north")
    store = await _setup(hass)  # as after a restart
    assert hp.of(store).payload(None)["outdoor"]["entity_id"] == "sensor.north"
    registry.async_remove("sensor.north")
    assert hp.of(store).payload(None)["outdoor"] == {"entity_id": None, "name": None}
    assert (await _analysis(hass))["indicators"]["slope"]["reading"] == "unknown"


@pytest.mark.parametrize(
    ("fields", "code"),
    [
        ({"outdoor": "sensor.none"}, "unknown_sensor"),
        ({"outdoor": "climate.room"}, "unknown_sensor"),
        ({"outdoor": "sensor.humidity"}, "not_a_temperature"),
        ({"outdoor": "sensor.no_statistics"}, "not_a_temperature"),
        ({"water": WATER}, "unknown_target"),
        ({"water": WATER, "circuit": "relay:none"}, "unknown_target"),
        ({"outdoor": OUTDOOR, "water": "sensor.none", "circuit": ZIGBEE_CIRCUIT}, "unknown_sensor"),
    ],
)
async def test_refused_sensors(hass: HomeAssistant, fields: dict[str, Any], code: str) -> None:
    store = await _setup(hass)
    _sensor(hass, "sensor.humidity", "%")
    _sensor(hass, "sensor.no_statistics", state_class=None)
    hass.states.async_set("climate.room", "auto", {"unit_of_measurement": "°C"})
    assert (await _save(hass, **fields)).errors[1][0] == code
    assert (hp.of(store).outdoor, hp.of(store).water) == (None, {})


@pytest.mark.parametrize(
    "content",
    [
        {"version": 99, "minor_version": 1, "data": {"outdoor": OUTDOOR, "water": {}}},
        {"version": 1, "minor_version": 1, "data": {"outdoor": 3, "water": {}}},
        {"version": 1, "minor_version": 1, "data": {"outdoor": None, "water": {"c": None}}},
        {"version": 1, "minor_version": 1, "data": {"outdoor": None, "ready_at": "soon"}},
        {"version": 1, "minor_version": 1, "data": {"outdoor": None, "ready_at": 830}},
    ],
)
async def test_an_unreadable_file_is_left_alone(
    hass: HomeAssistant, hass_storage: dict[str, Any], content: dict[str, Any]
) -> None:
    hass_storage[KEY] = {**content, "key": KEY}
    assert DATA_HEATING_PROBES not in await _setup(hass)
    assert (await _save(hass, outdoor=OUTDOOR)).errors[1][0] == "probes_unavailable"
    assert hass_storage[KEY] == {**content, "key": KEY}
    result = await _analysis(hass)
    assert result["probes"] is None and result["ready_at"] is None
    assert "slope" not in result["indicators"]


async def test_removed_with_the_entry(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    await _setup(hass)
    await _save(hass, outdoor=OUTDOOR)
    assert KEY in hass_storage
    await async_remove_entry(hass, MockConfigEntry(domain=DOMAIN, entry_id=ENTRY))
    assert KEY not in hass_storage


async def test_writing_is_for_administrators(hass: HomeAssistant) -> None:
    store = await _setup(hass)
    with pytest.raises(Unauthorized):
        await _call(hass, ws.ws_heating_probes_save, admin=False, outdoor=OUTDOOR)
    assert hp.of(store).outdoor is None


async def test_a_write_the_disk_refuses_changes_nothing(hass: HomeAssistant) -> None:
    store = await _setup(hass)
    with patch.object(Store, "_async_write_data", side_effect=WriteError("no space left")):
        assert (await _save(hass, outdoor=OUTDOOR)).errors[1][0] == "probes_not_saved"
    assert hp.of(store).outdoor is None


async def test_the_analysis_reads_both_sensors(hass: HomeAssistant) -> None:
    await _setup(hass)
    await _history(hass, {"0xA1": 40.0, "0xA2": 45.0, "0xA3": 50.0})
    await _setpoints(hass, "room_1", "room_2")
    before = await _analysis(hass)
    assert before["probes"] == {"outdoor": None, "water": None}
    assert before["indicators"]["slope"] is None
    # Fahrenheit is converted; 08:00-17:00 only.
    _sensor(hass, WATER, "°F")
    _import(hass, OUTDOOR, "°C", lambda hour: 5.0 if 8 <= hour < 17 else -20.0)
    _import(hass, WATER, "°F", lambda hour: 122.0 if 8 <= hour < 17 else 50.0)
    await async_wait_recording_done(hass)
    await _save(hass, circuit=ZIGBEE_CIRCUIT, outdoor=OUTDOOR, water=WATER)
    result = await _analysis(hass)
    days = result["indicators"]["days"]
    assert {(d["outdoor"], d["water"]) for d in days} == {(5.0, 50.0)}
    assert result["indicators"]["slope"]["reasons"] == ["weather_alike"]
    reasons = result["indicators"]["confidence"]["reasons"]
    assert not [r for r in reasons if r.endswith("temperature_unknown")]
    # What the valves say is the same with or without the sensors.
    assert result["heads"] == before["heads"]
    assert result["indicators"]["reading"] == before["indicators"]["reading"]
    json.dumps(result)
