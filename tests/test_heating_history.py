"""Circuits, recorder history and WebSocket commands of the heating indicators (contract §3.7).

A real recorder (in memory) holds synthetic history: 5-minute statistics for the valves and the
temperatures, recorded states for the setpoints and the boiler relay.
"""

from __future__ import annotations

import json
from datetime import timedelta
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

import pytest
import voluptuous as vol
from homeassistant.components.recorder import get_instance
from homeassistant.components.recorder.db_schema import Statistics, StatisticsShortTerm
from homeassistant.components.recorder.models import statistics as recorder_models
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.components.recorder.common import (
    async_wait_recording_done,
)

from custom_components.danfoss_ally_cloud import heating_history as heating
from custom_components.danfoss_ally_cloud import websocket_api as ws
from custom_components.danfoss_ally_cloud.companion_adapter import build_companion_store
from custom_components.danfoss_ally_cloud.companion_relays import relay_slug
from custom_components.danfoss_ally_cloud.companion_rooms import CompanionRoomManager
from custom_components.danfoss_ally_cloud.const import DATA_COORDINATOR, DOMAIN
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator
from custom_components.danfoss_ally_cloud.ops_common import OperationError

ENTRY = "entry1"
COORD = "danfoss_rooms"
HEADS = ("0xA1", "0xA2", "0xA3")
DAYS = 6


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(recorder_mock, enable_custom_integrations):
    """Overrides the suite's fixture: the recorder must be set up before ``hass``."""
    yield


def _device(address: str, name: str, model: str = "014G2461", **danfoss: Any) -> dict[str, Any]:
    device: dict[str, Any] = {
        "ieee_address": address,
        "friendly_name": name,
        "definition": {"vendor": "Danfoss", "model": model},
    }
    if danfoss:
        device["danfoss"] = {"dev_id": address, **danfoss}
    return device


def _store(hass: HomeAssistant) -> dict[str, Any]:
    comp = MqttCompanionCoordinator(hass, ("zigbee2mqtt", "danfoss2mqtt", COORD))

    def push(topic: str, payload: Any) -> None:
        comp.process_mqtt_message(topic, json.dumps(payload))

    push(
        "zigbee2mqtt/bridge/devices",
        [
            _device("0xA1", "Tete 1"),
            _device("0xA2", "Tete 2"),
            _device("0xA3", "Tete 3"),
            _device("0x51", "Capteur 1", "014G2480"),
        ],
    )
    push(
        "danfoss2mqtt/bridge/devices",
        [
            _device("devC", "Tete C", room_id="501"),
            _device("devD", "Tete D", room_id=502),
            _device("devR", "Relais cloud", "014G2479", home_id="1"),
        ],
    )
    push(
        f"{COORD}/bridge/rooms",
        [
            {"group_id": "room_1", "name": "Salle 1", "members": ["0xA1", "0xA2"]},
            {"group_id": "room_2", "name": "Salle 2", "members": ["0xA3"], "sensor": "0x51"},
        ],
    )
    push("danfoss2mqtt/bridge/rooms", [{"group_id": "g3", "name": "Salle 3", "members": ["devC"]}])
    push(
        "danfoss2mqtt/bridge/relays",
        {
            "devR": [
                {"room_id": "501", "name": "Salle 3", "linked": True},
                {"room_id": "502", "name": "Salle 4", "linked": True},
                {"room_id": "503", "name": "Salle 5", "linked": True},
                {"room_id": "504", "name": "Salle 6", "linked": False},
            ]
        },
    )
    push(
        f"{COORD}/bridge/relays",
        {
            "mode": "shadow",
            "relays": {
                "0xEE": {
                    "name": "Relais Zigbee",
                    "rooms": [
                        {"room_id": "room_1", "name": "Salle 1"},
                        {"room_id": "room_2", "name": "Salle 2"},
                        {"room_id": "gone", "name": "Ancienne salle"},
                    ],
                }
            },
        },
    )
    store = build_companion_store(comp, CompanionRoomManager(comp))
    hass.data.setdefault(DOMAIN, {})[ENTRY] = store
    return store


def _empty_store(hass: HomeAssistant) -> dict[str, Any]:
    """Another entry, whose bridges have announced nothing."""
    comp = MqttCompanionCoordinator(hass, ("zigbee2mqtt",))
    return build_companion_store(comp, CompanionRoomManager(comp))


ZIGBEE_CIRCUIT = f"coordinator:{relay_slug(COORD, '0xEE')}"


class _Connection:
    def __init__(self, is_admin: bool = False) -> None:
        self.user = SimpleNamespace(is_admin=is_admin)
        self.results: dict[int, Any] = {}
        self.errors: dict[int, tuple[str, str]] = {}

    def send_result(self, msg_id: int, result: Any = None) -> None:
        self.results[msg_id] = result

    def send_error(self, msg_id: int, code: str, message: str) -> None:
        self.errors[msg_id] = (code, message)


async def _call(hass: HomeAssistant, handler: Any, **fields: Any) -> _Connection:
    """Validate the message with the command's own schema, then run it as a non-administrator."""
    connection = _Connection()
    command = {"id": 1, "type": handler._ws_command, **fields}
    handler(hass, connection, handler._ws_schema(command))
    await hass.async_block_till_done(wait_background_tasks=True)
    return connection


# --- Circuits -------------------------------------------------------------------------------------


async def test_circuits_of_both_bridges(hass: HomeAssistant) -> None:
    _store(hass)
    connection = await _call(hass, ws.ws_heating_circuits)
    cloud, zigbee = connection.results[1]["circuits"]
    assert cloud == {
        "id": "relay:devR",
        "kind": "relay",
        "source": "cloud",
        "name": "Relais cloud",
        "rooms": [
            {"target": {"type": "room", "id": "g3"}, "name": "Salle 3", "head_ids": ["devC"]},
            {"target": {"type": "device", "id": "devD"}, "name": "Tete D", "head_ids": ["devD"]},
        ],
        # Linked, but no head says it is in that room; the unlinked room is not in the circuit.
        "unresolved_rooms": [{"room_id": "503", "name": "Salle 5"}],
    }
    assert zigbee["id"] == ZIGBEE_CIRCUIT and zigbee["source"] == "coordinator"
    assert [r["head_ids"] for r in zigbee["rooms"]] == [["0xA1", "0xA2"], ["0xA3"]]
    assert zigbee["unresolved_rooms"] == [{"room_id": "gone", "name": "Ancienne salle"}]


async def test_relay_known_as_a_device_and_by_the_coordinator_is_listed_once(
    hass: HomeAssistant,
) -> None:
    store = _store(hass)
    comp = store["companion"]
    comp.process_mqtt_message(
        "zigbee2mqtt/bridge/devices",
        json.dumps([_device(h, h) for h in HEADS] + [_device("0xEE", "Relais Z", "014G2479")]),
    )
    circuits = heating.circuits_payload(store)["circuits"]
    assert [c["id"] for c in circuits] == ["relay:devR", "relay:0xEE"]
    assert circuits[1]["source"] == "coordinator" and len(circuits[1]["rooms"]) == 2


async def test_rooms_of_an_older_bridge_are_never_guessed(hass: HomeAssistant) -> None:
    """Without the Danfoss room of each head, a room of the same name proves nothing."""
    store = _store(hass)
    store["companion"].process_mqtt_message(
        "danfoss2mqtt/bridge/devices",
        json.dumps(
            [
                _device("devC", "Tete C", home_id="1"),
                _device("devR", "Relais cloud", "014G2479", home_id="1"),
            ]
        ),
    )
    circuit = heating.circuits_payload(store)["circuits"][0]
    assert circuit["id"] == "relay:devR" and circuit["rooms"] == []
    assert circuit["unresolved_rooms"] == [
        {"room_id": "501", "name": "Salle 3"},
        {"room_id": "502", "name": "Salle 4"},
        {"room_id": "503", "name": "Salle 5"},
    ]


async def test_cloud_room_of_a_head_is_forgotten_with_it(hass: HomeAssistant) -> None:
    comp = _store(hass)["companion"]
    assert comp.head_cloud_room == {"devC": "501", "devD": "502"}
    comp.process_mqtt_message(
        "danfoss2mqtt/bridge/devices", json.dumps([_device("devC", "Tete C", home_id="1")])
    )
    assert comp.head_cloud_room == {}


# --- Analysis -------------------------------------------------------------------------------------


def _midnight(days_ago: int):
    return dt_util.start_of_local_day(dt_util.now().date() - timedelta(days=days_ago))


def _import(
    hass: HomeAssistant, entity_id: str, unit: str, value: Any, table: Any = StatisticsShortTerm
) -> None:
    """``value(hour)`` as statistics of the last ``DAYS`` days."""
    step = 300 if table is StatisticsShortTerm else 3600
    metadata: dict[str, Any] = {
        "has_sum": False,
        "name": None,
        "source": "recorder",
        "statistic_id": entity_id,
        "unit_of_measurement": unit,
    }
    if hasattr(recorder_models, "StatisticMeanType"):  # HA >= 2025.5
        metadata["mean_type"] = recorder_models.StatisticMeanType.ARITHMETIC
        metadata["unit_class"] = "temperature" if unit.startswith("°") else "unitless"
    else:
        metadata["has_mean"] = True
    rows = [
        {
            "start": _midnight(day) + timedelta(seconds=i * step),
            "mean": float(value(i * step / 3600)),
        }
        for day in range(1, DAYS + 1)
        for i in range(86400 // step)
    ]
    get_instance(hass).async_import_statistics(metadata, rows, table)  # type: ignore[arg-type]


def _register(hass: HomeAssistant, domain: str, platform: str, unique_id: str) -> str:
    return er.async_get(hass).async_get_or_create(domain, platform, unique_id).entity_id


async def _history(hass: HomeAssistant, valves: dict[str, float], **temperatures: Any) -> None:
    for head_id, opening in valves.items():
        valve = _register(hass, "sensor", DOMAIN, f"{head_id}_valve_opening")
        _import(hass, valve, "%", lambda _h, v=opening: v)
        temperature = _register(hass, "sensor", "mqtt", f"{head_id}_local_temperature_zigbee2mqtt")
        value = temperatures.get(head_id, 20.0)
        _import(hass, temperature, "°C", value if callable(value) else lambda _h, v=value: v)
    await async_wait_recording_done(hass)


async def _setpoints(hass: HomeAssistant, *groups: str, holiday: int | None = None) -> None:
    """Comfort 08:00-17:00 every day but ``holiday`` (days ago); the state never changes."""
    for group in groups:
        entity_id = _register(hass, "climate", DOMAIN, group)
        for day in range(DAYS, 0, -1):
            for hour, value in ((0, 16.0), (8, 16.0 if day == holiday else 20.0), (17, 16.0)):
                hass.states.async_set(
                    entity_id,
                    "auto",
                    {"temperature": value},
                    timestamp=(_midnight(day) + timedelta(hours=hour)).timestamp(),
                )
    await async_wait_recording_done(hass)


async def test_analysis_of_a_relay_circuit(hass: HomeAssistant) -> None:
    _store(hass)
    await _history(hass, {"0xA1": 100.0, "0xA2": 5.0, "0xA3": 50.0}, **{"0xA1": 18.0})
    # The setpoint changes are attribute-only changes: a history read that skips them sees none.
    await _setpoints(hass, "room_1", "room_2", holiday=3)
    connection = await _call(hass, ws.ws_heating_analysis, circuit=ZIGBEE_CIRCUIT)
    assert connection.errors == {}
    result = connection.results[1]

    occupancy = result["occupancy"]
    holiday = _midnight(3).date().isoformat()
    assert len(occupancy["days"]) == DAYS - 1 and holiday not in occupancy["days"]
    assert (occupancy["start_hour"], occupancy["end_hour"]) == (8, 17)
    assert occupancy["days_source"] == "setpoints"

    heads = {h["head_id"]: h for h in result["heads"]}
    assert {k: h["reading"] for k, h in heads.items()} == {
        "0xA1": "short_net",
        "0xA2": "well_served",
        "0xA3": "normal",
    }
    assert heads["0xA1"]["setpoint"] == 20.0 and heads["0xA1"]["target"]["id"] == "room_1"
    assert heads["0xA2"]["throttle_candidate"] is True
    assert result["indicators"]["reading"] == "imbalance"
    assert result["indicators"]["confidence"]["level"] == "medium"
    assert result["circuit"]["id"] == ZIGBEE_CIRCUIT
    assert result["window"]["step"] == "15min"
    assert result["window"]["last_day"] == _midnight(1).date().isoformat()
    assert result["window"]["recorder_keep_days"] == get_instance(hass).keep_days
    # room_1 holds one radiator short of heat and one almost closed, which has nothing to give.
    compared = result["comparisons"]
    assert [r["target"]["id"] for r in compared["rooms"]] == ["room_1", "room_2"]
    assert compared["rooms"][0]["reading"] == "no_spare"
    # Two rooms only: nothing to call one of them the bottleneck of the circuit.
    assert compared["bottlenecks"] == {"compared": 0, "places": []}
    assert compared["rooms"][0]["short"] == "0xA1"
    assert sum(len(p) for p in compared["periods"]) == DAYS - 1
    assert heads["0xA1"]["parts"][1] == {"valve_mean": 100.0, "gap": -2.0, "head_temperature": 18.0}
    json.dumps(result)  # plain data only


async def test_analysis_of_chosen_rooms_without_a_relay_nor_setpoints(hass: HomeAssistant) -> None:
    _store(hass)
    await _history(hass, {"0xA1": 100.0, "0xA2": 50.0, "0xA3": 50.0})
    targets = [{"type": "room", "id": "room_1"}, {"type": "room", "id": "room_2"}]
    result = (await _call(hass, ws.ws_heating_analysis, targets=targets)).results[1]
    assert result["circuit"]["kind"] == "rooms" and result["circuit"]["id"] is None
    assert result["indicators"]["confidence"]["reasons"] == ["occupancy_unknown"]

    days = [_midnight(d).date().isoformat() for d in range(1, 6)]
    asked = {"days": days, "exclude_days": days[:1], "start_hour": 9, "end_hour": 16}
    result = (await _call(hass, ws.ws_heating_analysis, targets=targets, **asked)).results[1]
    assert result["occupancy"]["days"] == sorted(days[1:])
    assert result["occupancy"]["days_source"] == "request"
    assert [h["reading"] for h in result["heads"]] == ["always_open", "unknown", "unknown"]
    # No setpoint, no reading of the circuit.
    assert result["indicators"]["reading"] == "unknown"
    assert {e["reason"] for e in result["indicators"]["excluded"]} == {"setpoint_not_read"}


async def test_hourly_step_reads_the_long_term_statistics(hass: HomeAssistant) -> None:
    _store(hass)
    valve = _register(hass, "sensor", DOMAIN, "0xA3_valve_opening")
    temperature = _register(hass, "sensor", "mqtt", "0xA3_local_temperature_zigbee2mqtt")
    _import(hass, valve, "%", lambda _h: 100, Statistics)
    _import(hass, temperature, "°F", lambda _h: 64.4, Statistics)  # 18 °C
    await _setpoints(hass, "room_2")
    targets = [{"type": "room", "id": "room_2"}]
    result = (await _call(hass, ws.ws_heating_analysis, targets=targets, step="hour")).results[1]
    (head,) = result["heads"]
    assert head["reading"] == "short_net" and head["temperature"] == 18.0
    assert "hourly_means" in head["confidence"]["reasons"]
    # Nothing at the 15-minute step.
    result = (await _call(hass, ws.ws_heating_analysis, targets=targets)).results[1]
    assert "no_valve_history" in result["heads"][0]["confidence"]["reasons"]


async def test_setpoint_statistics_come_first_then_the_thermostat_states(
    hass: HomeAssistant,
) -> None:
    _store(hass)
    await _history(hass, {"0xA1": 50.0, "0xA3": 50.0})
    sensor = _register(hass, "sensor", DOMAIN, "room_1_active_setpoint")
    _import(hass, sensor, "°C", lambda h: 21.0 if 8 <= h < 17 else 16.0)
    # room_1: both sources, which disagree; room_2: the recorded states only.
    await _setpoints(hass, "room_1", "room_2")
    targets = [{"type": "room", "id": "room_1"}, {"type": "room", "id": "room_2"}]
    result = (await _call(hass, ws.ws_heating_analysis, targets=targets)).results[1]
    setpoints = {h["head_id"]: h["setpoint"] for h in result["heads"]}
    assert setpoints["0xA1"] == 21.0 and setpoints["0xA3"] == 20.0
    assert result["occupancy"]["days_source"] == "setpoints"


async def test_setpoint_sources_are_merged_step_by_step() -> None:
    head = SimpleNamespace(setpoint="sensor.s", climate="climate.c")
    history = SimpleNamespace(
        statistics={"sensor.s": {900.0: 21.0}}, thermostats={"climate.c": {0.0: 20.0, 900.0: 20.0}}
    )
    # Before the sensor existed: the thermostat's recorded state.
    assert heating._setpoint(head, history) == {0.0: 20.0, 900.0: 21.0}


async def test_long_term_setpoints_need_no_recorded_state(hass: HomeAssistant) -> None:
    _store(hass)
    for unique_id, unit, value in (
        ("0xA3_valve_opening", "%", lambda _h: 100),
        ("room_2_active_setpoint", "°C", lambda h: 20.0 if 8 <= h < 17 else 16.0),
    ):
        _import(hass, _register(hass, "sensor", DOMAIN, unique_id), unit, value, Statistics)
    temperature = _register(hass, "sensor", "mqtt", "0xA3_local_temperature_zigbee2mqtt")
    _import(hass, temperature, "°C", lambda _h: 18.0, Statistics)
    await async_wait_recording_done(hass)
    targets = [{"type": "room", "id": "room_2"}]
    result = (await _call(hass, ws.ws_heating_analysis, targets=targets, step="hour")).results[1]
    assert result["heads"][0]["reading"] == "short_net"
    assert result["heads"][0]["setpoint"] == 20.0


async def test_room_sensor_and_boiler_relay_are_used(hass: HomeAssistant) -> None:
    _store(hass)
    await _history(hass, {"0xA3": 100.0}, **{"0xA3": 25.0})
    sensor = _register(hass, "sensor", "mqtt", "0x51_temperature_zigbee2mqtt")
    _import(hass, sensor, "°C", lambda h: 12.0 + min(h, 8.0))  # 1 °C/h until 08:00
    await _setpoints(hass, "room_2")
    relay = _register(
        hass,
        "binary_sensor",
        DOMAIN,
        f"{ENTRY}_coordinator_relay_{relay_slug(COORD, '0xEE')}_reported",
    )
    for state, hours in (("off", 0), ("unavailable", 1), ("on", 2)):
        at = _midnight(DAYS) + timedelta(hours=hours)
        hass.states.async_set(relay, state, timestamp=at.timestamp())
    await async_wait_recording_done(hass)
    result = (await _call(hass, ws.ws_heating_analysis, circuit=ZIGBEE_CIRCUIT)).results[1]
    head = next(h for h in result["heads"] if h["head_id"] == "0xA3")
    assert head["temperature_source"] == "room_sensor" and head["temperature"] == 20.0
    assert head["rise"] == {"c_per_h": 1.0, "mornings": DAYS, "relay_checked": True}
    # What the head reads itself is kept beside the sensor's.
    assert head["head_temperature"] == 25.0
    assert head["parts"][0]["head_temperature"] == 25.0


# --- Refusals -------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("fields", "code"),
    [
        ({}, "unknown_target"),
        ({"circuit": "relay:devR", "targets": []}, "unknown_target"),
        ({"circuit": "relay:none"}, "unknown_target"),
        ({"targets": []}, "unknown_target"),
        ({"targets": [{"type": "room", "id": "none"}]}, "unknown_target"),
        ({"targets": [{"type": "device", "id": "devR"}]}, "unknown_target"),
        ({"targets": [{"type": "device", "id": "0xA1"}]}, "grouped_device"),
        ({"circuit": "relay:devR", "start_hour": 9}, "invalid_period"),
        ({"circuit": "relay:devR", "start_hour": 9, "end_hour": 9}, "invalid_period"),
        ({"circuit": "relay:devR", "days": []}, "invalid_period"),
        ({"circuit": "relay:devR", "days": ["2020-01-06"]}, "invalid_period"),
        ({"circuit": "relay:devR", "entry_id": "other"}, "unknown_target"),
    ],
)
async def test_refused_requests(hass: HomeAssistant, fields: dict[str, Any], code: str) -> None:
    _store(hass)
    connection = await _call(hass, ws.ws_heating_analysis, **fields)
    assert connection.results == {} and connection.errors[1][0] == code


async def test_isolated_head_is_a_target(hass: HomeAssistant) -> None:
    _store(hass)
    targets = [{"type": "device", "id": "devD"}]
    result = (await _call(hass, ws.ws_heating_analysis, targets=targets)).results[1]
    assert [h["head_id"] for h in result["heads"]] == ["devD"]


async def test_without_the_recorder(hass: HomeAssistant) -> None:
    store = _store(hass)
    with (
        patch.object(hass.config, "components", set()),
        pytest.raises(OperationError) as err,
    ):
        await heating.analysis(hass, store, circuit_id="relay:devR")
    assert err.value.code == "recorder_unavailable"


async def test_schema_bounds(hass: HomeAssistant) -> None:
    for fields in ({"period_days": 36}, {"step": "day"}, {"days": ["x"]}, {"end_hour": 25}):
        with pytest.raises(vol.Invalid):
            ws.ws_heating_analysis._ws_schema(
                {"id": 1, "type": "danfoss_ally_cloud/heating/analysis", **fields}
            )


async def test_the_entry_is_the_one_that_owns_the_circuit(hass: HomeAssistant) -> None:
    store = _store(hass)
    entries = {"other": _empty_store(hass), ENTRY: store}
    room, unknown = ({"type": "room", "id": i} for i in ("room_1", "none"))
    assert ws._owners(entries, {"circuit": ZIGBEE_CIRCUIT}) == [store]
    assert ws._owners(entries, {"targets": [room]}) == [store]
    assert ws._owners(entries, {"targets": [room, unknown]}) == []
    assert ws._owners(entries, {"targets": []}) == []


@pytest.mark.parametrize(
    ("sent", "kept"),
    [
        ("none", "none"),
        ("Found", "found"),
        (0, "none"),
        (1, "in_progress"),
        (3, "found"),
        (6, "lost"),
        ("new word", None),
        (True, None),
        (None, None),
        (64, None),
    ],
)
async def test_valve_calibration_is_read_from_the_bridge(
    hass: HomeAssistant, sent: Any, kept: str | None
) -> None:
    comp = _store(hass)[DATA_COORDINATOR].companion
    comp.process_mqtt_message("zigbee2mqtt/Tete 1", json.dumps({"adaptation_run_status": sent}))
    assert comp.valve_calibration.get("0xA1") == kept
    # A later message without it changes nothing; a head that is gone is forgotten.
    comp.process_mqtt_message("zigbee2mqtt/Tete 1", json.dumps({"battery": 50}))
    assert comp.valve_calibration.get("0xA1") == kept
    comp.process_mqtt_message("zigbee2mqtt/bridge/devices", "[]")
    assert comp.valve_calibration == {}


async def test_morning_and_calibration_in_the_analysis(hass: HomeAssistant) -> None:
    comp = _store(hass)[DATA_COORDINATOR].companion
    comp.process_mqtt_message("zigbee2mqtt/Tete 1", json.dumps({"adaptation_run_status": "none"}))
    await _history(hass, {"0xA1": 30.0, "0xA2": 30.0, "0xA3": 30.0})
    await _setpoints(hass, "room_1", "room_2")
    connection = await _call(hass, ws.ws_heating_analysis, circuit=ZIGBEE_CIRCUIT, ready_at="08:30")
    assert connection.errors == {}
    result = connection.results[1]
    morning = result["indicators"]["morning"]
    assert morning["ready_at"] == "08:30" and morning["mornings"] == DAYS
    assert morning["tight"] is False
    heads = {h["head_id"]: h for h in result["heads"]}
    assert heads["0xA1"]["calibration"] == "none" and heads["0xA2"]["calibration"] is None
    assert "valve_not_calibrated" in heads["0xA1"]["confidence"]["reasons"]
    json.dumps(result)


# --- Heads that seem not to regulate --------------------------------------------------------------


def _alive(base: float) -> Any:
    """A temperature that is never stuck: 0.1 °C up and down."""
    return lambda h: base + (0.1 if int(h) % 2 else 0.0)


async def _regulation(hass: HomeAssistant, **fields: Any) -> dict[str, Any]:
    asked = fields if "targets" in fields else {"circuit": ZIGBEE_CIRCUIT, **fields}
    connection = await _call(hass, ws.ws_heating_analysis, **asked)
    assert connection.errors == {}
    json.dumps(connection.results[1])
    return {h["head_id"]: h for h in connection.results[1]["heads"]}


async def test_regulation_in_the_analysis(hass: HomeAssistant) -> None:
    _store(hass)
    await _history(
        hass,
        {"0xA1": 60.0, "0xA2": 30.0, "0xA3": 60.0},
        **{"0xA1": _alive(21.5), "0xA2": _alive(20.5), "0xA3": _alive(22.0)},
    )
    await _setpoints(hass, "room_1", "room_2")
    heads = await _regulation(hass)
    days = [_midnight(d).date().isoformat() for d in range(DAYS, 0, -1)]
    assert heads["0xA1"]["regulation"] == {
        "code": "open_while_warm",
        "days": DAYS,
        "flagged_days": days,
        "reasons": ["no_room_sensor"],
    }
    assert heads["0xA1"]["reading"] == "normal"
    assert heads["0xA2"]["regulation"]["code"] is None
    assert heads["0xA2"]["regulation"]["days"] == DAYS
    # Its room sensor has no entity: the head's own 22 °C proves nothing.
    assert heads["0xA3"]["temperature_source"] == "head"
    assert heads["0xA3"]["regulation"] == {
        "code": None,
        "days": 0,
        "flagged_days": [],
        "reasons": ["sensor_history_missing"],
    }
    heads = await _regulation(hass, step="hour")
    assert all(h["regulation"]["reasons"] == ["hourly_means"] for h in heads.values())


async def test_regulation_keeps_to_the_sensor_even_when_the_reading_does_not(
    hass: HomeAssistant,
) -> None:
    _store(hass)
    await _history(hass, {"0xA3": 60.0}, **{"0xA3": _alive(20.0)})
    sensor = _register(hass, "sensor", "mqtt", "0x51_temperature_zigbee2mqtt")
    # Four days out of six: too little for the other indicators, which read the head instead.
    with patch(f"{__name__}.DAYS", 4):
        _import(hass, sensor, "°C", _alive(21.5))
    await _setpoints(hass, "room_2")
    head = (await _regulation(hass))["0xA3"]
    assert head["temperature_source"] == "head" and head["temperature"] < 20.2
    assert head["regulation"]["code"] == "open_while_warm"
    assert head["regulation"]["days"] == 4 and head["regulation"]["reasons"] == []


async def test_a_covered_head_is_not_judged_without_a_sensor(hass: HomeAssistant) -> None:
    comp = _store(hass)[DATA_COORDINATOR].companion
    comp.process_mqtt_message("zigbee2mqtt/Tete 1", json.dumps({"radiator_covered": True}))
    await _history(hass, {"0xA1": 60.0, "0xA2": 60.0}, **{"0xA1": 22.0, "0xA2": 22.0})
    await _setpoints(hass, "room_1")
    targets = [{"type": "room", "id": "room_1"}]
    connection = await _call(hass, ws.ws_heating_analysis, targets=targets)
    told = {h["head_id"]: h["regulation"] for h in connection.results[1]["heads"]}
    assert told["0xA1"]["reasons"] == ["covered_without_sensor"]
    assert told["0xA2"]["reasons"] == ["room_incomplete"]


async def test_a_head_of_the_room_outside_the_circuit_is_missed(hass: HomeAssistant) -> None:
    comp = _store(hass)[DATA_COORDINATOR].companion
    # The second head of the group is in a Tuya room the relay does not serve.
    comp.process_mqtt_message(
        "danfoss2mqtt/bridge/devices",
        json.dumps(
            [
                _device("devC", "Tete C", room_id="501"),
                _device("devE", "Tete E", room_id="504"),
                _device("devR", "Relais cloud", "014G2479", home_id="1"),
            ]
        ),
    )
    rooms = [{"group_id": "g3", "name": "Salle 3", "members": ["devC", "devE"]}]
    comp.process_mqtt_message("danfoss2mqtt/bridge/rooms", json.dumps(rooms))
    await _history(hass, {"devC": 60.0})
    own = _register(hass, "sensor", DOMAIN, "devC_temperature")
    _import(hass, own, "°C", _alive(22.0))
    await _setpoints(hass, "g3")
    heads = await _regulation(hass, circuit="relay:devR")
    assert list(heads) == ["devC"]
    assert heads["devC"]["regulation"]["reasons"] == ["room_incomplete"]


async def test_a_linked_sensor_absent_from_the_fleet_is_still_linked(hass: HomeAssistant) -> None:
    comp = _store(hass)[DATA_COORDINATOR].companion
    comp.process_mqtt_message(
        "zigbee2mqtt/bridge/devices", json.dumps([_device(h, h) for h in HEADS])
    )
    await _history(hass, {"0xA3": 60.0}, **{"0xA3": _alive(22.0)})
    await _setpoints(hass, "room_2")
    head = (await _regulation(hass))["0xA3"]
    assert head["temperature_source"] == "head" and head["reading"] == "normal"
    assert head["regulation"]["code"] is None and head["regulation"]["days"] == 0
    assert head["regulation"]["reasons"] == ["sensor_history_missing"]


async def test_a_member_absent_from_the_fleet_makes_the_room_incomplete(
    hass: HomeAssistant,
) -> None:
    comp = _store(hass)[DATA_COORDINATOR].companion
    comp.process_mqtt_message("zigbee2mqtt/bridge/devices", json.dumps([_device("0xA1", "Tete 1")]))
    await _history(hass, {"0xA1": 60.0}, **{"0xA1": _alive(22.0)})
    await _setpoints(hass, "room_1")
    told = (await _regulation(hass))["0xA1"]["regulation"]
    assert told["days"] == 0 and told["reasons"] == ["room_incomplete"]


async def test_a_member_that_is_not_a_head_is_not_waited_for(hass: HomeAssistant) -> None:
    comp = _store(hass)[DATA_COORDINATOR].companion
    rooms = [{"group_id": "room_1", "name": "Salle 1", "members": ["0xA1", "0x51"]}]
    comp.process_mqtt_message(f"{COORD}/bridge/rooms", json.dumps(rooms))
    await _history(hass, {"0xA1": 60.0}, **{"0xA1": _alive(22.0)})
    await _setpoints(hass, "room_1")
    assert (await _regulation(hass))["0xA1"]["regulation"]["code"] == "open_while_warm"


async def _ungrouped_pair(
    hass: HomeAssistant, temperatures: dict[str, float], **danfoss: Any
) -> None:
    """devD and devE: no schedule group, the same Danfoss room, valves at 60 %."""
    comp = _store(hass)[DATA_COORDINATOR].companion
    devices = [
        _device("devD", "Tete D", room_id=502, **danfoss),
        _device("devE", "Tete E", room_id=502, **danfoss),
        _device("devS", "Capteur S", "014G2480", home_id="1"),
        _device("devR", "Relais cloud", "014G2479", home_id="1"),
    ]
    comp.process_mqtt_message("danfoss2mqtt/bridge/devices", json.dumps(devices))
    await _history(hass, {"devD": 60.0, "devE": 60.0})
    for dev_id, base in temperatures.items():
        own = _register(hass, "sensor", DOMAIN, f"{dev_id}_temperature")
        _import(hass, own, "°C", _alive(base))
    await _setpoints(hass, "devD", "devE")


async def test_ungrouped_heads_of_one_danfoss_room_are_one_room(hass: HomeAssistant) -> None:
    await _ungrouped_pair(hass, {"devD": 21.5, "devE": 18.5})
    told = (await _regulation(hass, circuit="relay:devR"))["devD"]["regulation"]
    assert told["code"] is None and told["days"] == DAYS
    # Alone in what is asked: the other head of the room was not read.
    alone = await _regulation(hass, targets=[{"type": "device", "id": "devD"}])
    assert alone["devD"]["regulation"]["reasons"] == ["room_incomplete"]


async def test_ungrouped_heads_that_share_a_sensor_are_both_judged_with_it(
    hass: HomeAssistant,
) -> None:
    await _ungrouped_pair(hass, {"devD": 20.0, "devE": 20.0, "devS": 21.5}, room_sensor="devS")
    heads = await _regulation(hass, circuit="relay:devR")
    for head_id in ("devD", "devE"):
        told = heads[head_id]["regulation"]
        assert told["code"] == "open_while_warm" and told["reasons"] == []
    # The other indicators keep the sensor for the first head only, as before.
    sources = [heads[i]["temperature_source"] for i in ("devD", "devE")]
    assert sources == ["room_sensor", "head"]


async def test_a_stuck_sensor_is_believed_for_no_head_of_its_room(hass: HomeAssistant) -> None:
    comp = _store(hass)[DATA_COORDINATOR].companion
    room = {"group_id": "room_1", "name": "Salle 1", "members": ["0xA1", "0xA2"], "sensor": "0x51"}
    comp.process_mqtt_message(f"{COORD}/bridge/rooms", json.dumps([room]))
    sensor = _register(hass, "sensor", "mqtt", "0x51_temperature_zigbee2mqtt")
    _import(hass, sensor, "°C", lambda _h: 18.0)
    valve = _register(hass, "sensor", DOMAIN, "0xA1_valve_opening")
    _import(hass, valve, "%", lambda h: 20.0 + 80.0 * (int(h) % 2))
    await _history(hass, {"0xA2": 5.0})
    await _setpoints(hass, "room_1")
    # The valve of the first head moves, that of the second does not.
    for head in (await _regulation(hass)).values():
        assert head["regulation"]["days"] == 0
        assert head["regulation"]["reasons"] == ["temperature_frozen"]
