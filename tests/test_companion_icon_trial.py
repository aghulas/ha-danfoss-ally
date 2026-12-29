"""Setpoint of one Icon room, a supervised trial closed by default. Synthetic data only."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable
from typing import Any
from unittest.mock import AsyncMock

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud import companion_icon_write as trial
from custom_components.danfoss_ally_cloud.const import DOMAIN
from custom_components.danfoss_ally_cloud.diagnostics import async_get_config_entry_diagnostics
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator

ICON = "0x00000000000d0001"
ROOM_1 = f"icon_{ICON}_1"
ROOM_2 = f"icon_{ICON}_2"
OPTION = "companion_icon_trial_room"


class Bridge:
    """A made-up Zigbee2MQTT in front of an Icon: acknowledges, stores, answers readings."""

    def __init__(self) -> None:
        self.companion: MqttCompanionCoordinator | None = None
        self.sent: list[tuple[str, Any]] = []
        self.suffix = "_"
        self.acks = True
        self.answers = True
        self.holds: float | None = None  # what the controller kept, whatever was asked
        self.state: dict[str, Any] = {}

    def push(self, topic: str, payload: Any) -> None:
        assert self.companion is not None
        text = payload if isinstance(payload, str) else json.dumps(payload)
        self.companion.process_mqtt_message(f"zigbee2mqtt/{topic}", text)

    async def publish(self, _hass: Any, topic: str, payload: str, **_kw: Any) -> None:
        body = json.loads(payload)
        self.sent.append((topic, body))
        _prefix, name, endpoint, action = topic.split("/")
        key = f"occupied_heating_setpoint{self.suffix}{endpoint}"
        if action == "set" and self.acks:
            self.state[key] = body["occupied_heating_setpoint"]
            self.push(name, self.state)
        elif action == "get" and self.answers:
            if self.holds is not None:
                self.push(name, self.state)  # an unrelated report comes first
                self.state[key] = self.holds
            self.push(name, self.state)


@pytest.fixture
def bridge(monkeypatch: pytest.MonkeyPatch) -> Bridge:
    fake = Bridge()
    monkeypatch.setattr(mqtt_mod, "async_publish", fake.publish)
    monkeypatch.setattr(MqttCompanionCoordinator, "async_start", AsyncMock())
    monkeypatch.setattr(trial, "ANSWER_TIMEOUT_S", 0.05)
    monkeypatch.setattr(trial, "SETTLE_S", 0.0)
    return fake


Setup = Callable[..., Any]


@pytest.fixture
def start(hass: HomeAssistant, bridge: Bridge) -> Setup:
    async def _start(room: str | None = None, model: str = "Icon2") -> MockConfigEntry:
        entry = MockConfigEntry(
            domain=DOMAIN,
            data={"connection_mode": "mqtt_companion", "mqtt_prefixes": ["zigbee2mqtt"]},
            options={OPTION: room} if room else {},
        )
        entry.add_to_hass(hass)
        assert await hass.config_entries.async_setup(entry.entry_id)
        bridge.companion = hass.data[DOMAIN][entry.entry_id]["companion"]
        bridge.suffix = "_" if model == "Icon2" else "_l"
        inputs = {"clusters": {"input": ["hvacThermostat"]}}
        bridge.push("bridge/state", "online")
        bridge.push(
            "bridge/devices",
            [
                {
                    "ieee_address": ICON,
                    "friendly_name": "floor",
                    "definition": {"vendor": "Danfoss", "model": model},
                    "endpoints": {"1": inputs, "2": inputs, "232": {"clusters": {"input": []}}},
                }
            ],
        )
        for n in (1, 2):
            bridge.state |= {
                f"local_temperature{bridge.suffix}{n}": 20.0,
                f"occupied_heating_setpoint{bridge.suffix}{n}": 21,
                f"max_heat_setpoint_limit{bridge.suffix}{n}": 28,
                f"min_heat_setpoint_limit{bridge.suffix}{n}": 4,
            }
        bridge.push("floor", bridge.state)
        await hass.async_block_till_done()
        return entry

    return _start


def _entity(hass: HomeAssistant, room: str) -> str | None:
    return er.async_get(hass).async_get_entity_id("number", DOMAIN, f"{room}_setpoint_trial")


async def _set(hass: HomeAssistant, value: float) -> None:
    await hass.services.async_call(
        "number",
        "set_value",
        {"entity_id": _entity(hass, ROOM_1), "value": value},
        blocking=True,
    )


async def test_closed_by_default(hass: HomeAssistant, bridge: Bridge, start: Setup) -> None:
    await start()
    assert _entity(hass, ROOM_1) is None and _entity(hass, ROOM_2) is None
    assert bridge.companion is not None
    with pytest.raises(HomeAssistantError, match="not the one open"):
        await trial.async_write_icon_setpoint(bridge.companion, ICON, 1, 22.0)
    assert bridge.sent == []


@pytest.mark.parametrize("model", ["Icon", "Icon2"])
async def test_writes_the_chosen_room_then_reads_it_again(
    hass: HomeAssistant, bridge: Bridge, start: Setup, model: str
) -> None:
    await start(ROOM_1, model)
    assert _entity(hass, ROOM_2) is None
    state = hass.states.get(_entity(hass, ROOM_1))
    assert state.state == "21.0" and state.attributes["write_trial"] is True
    assert (state.attributes["min"], state.attributes["max"]) == (5.0, 28.0)
    await _set(hass, 22.5)
    assert bridge.sent == [
        ("zigbee2mqtt/floor/1/set", {"occupied_heating_setpoint": 22.5}),
        ("zigbee2mqtt/floor/1/get", {"occupied_heating_setpoint": ""}),
    ]
    await hass.async_block_till_done()
    assert hass.states.get(_entity(hass, ROOM_1)).state == "22.5"
    assert bridge.companion is not None
    with pytest.raises(HomeAssistantError, match="not the one open"):
        await trial.async_write_icon_setpoint(bridge.companion, ICON, 2, 22.0)


async def test_every_doubt_is_an_error(hass: HomeAssistant, bridge: Bridge, start: Setup) -> None:
    await start(ROOM_1)
    bridge.holds = 21.0
    with pytest.raises(HomeAssistantError, match=r"holds 21\.0"):
        await _set(hass, 22.0)
    bridge.holds, bridge.answers = None, False
    with pytest.raises(HomeAssistantError, match="did not answer"):
        await _set(hass, 23.0)
    bridge.acks = False
    with pytest.raises(HomeAssistantError, match="not acknowledged"):
        await _set(hass, 24.0)
    assert bridge.companion is not None
    # Junk and other devices heard while waiting change nothing.
    waiting = asyncio.create_task(trial.async_write_icon_setpoint(bridge.companion, ICON, 1, 25.0))
    await asyncio.sleep(0)
    for topic, payload in (("floor", "{"), ("floor", []), ("other", {"x": 1}), ("floor", {"y": 1})):
        bridge.push(topic, payload)
    with pytest.raises(HomeAssistantError, match="not acknowledged"):
        await waiting


@pytest.mark.parametrize("value", [4.5, 28.5, 21.2, float("nan")])
async def test_value_out_of_the_room_limits(bridge: Bridge, start: Setup, value: float) -> None:
    await start(ROOM_1)
    assert bridge.companion is not None
    with pytest.raises(HomeAssistantError, match="refused"):
        await trial.async_write_icon_setpoint(bridge.companion, ICON, 1, value)
    assert bridge.sent == []


@pytest.mark.parametrize(
    ("topic", "payload", "error"),
    [
        ("floor", {"room_status_code_1": "missing_rt"}, "not reachable"),
        ("floor/availability", "offline", "not reachable"),
        ("bridge/state", "offline", "not reachable"),
        ("floor", {"occupied_heating_setpoint_1": 70}, "not known in"),
        ("floor", {"system_status_water_232": "cool_water_flow_in_pipes"}, "cooling"),
        ("bridge/devices", [], "not there"),
    ],
)
async def test_nothing_sent_in_a_doubtful_state(
    bridge: Bridge, start: Setup, topic: str, payload: Any, error: str
) -> None:
    await start(ROOM_1)
    bridge.push(topic, payload)
    assert bridge.companion is not None
    with pytest.raises(HomeAssistantError, match=error):
        await trial.async_write_icon_setpoint(bridge.companion, ICON, 1, 22.0)
    assert bridge.sent == []


async def test_option_opens_moves_and_closes_the_trial(
    hass: HomeAssistant, bridge: Bridge, start: Setup
) -> None:
    entry = await start()

    async def choose(room: str) -> None:
        form = await hass.config_entries.options.async_init(entry.entry_id)
        done = await hass.config_entries.options.async_configure(
            form["flow_id"], {"mqtt_prefixes": "zigbee2mqtt", OPTION: room}
        )
        assert done["type"] == "create_entry"
        await hass.async_block_till_done()

    await choose(ROOM_1)
    assert _entity(hass, ROOM_1) and not _entity(hass, ROOM_2)
    diag = await async_get_config_entry_diagnostics(hass, entry)
    assert ICON not in json.dumps(diag["options"])
    await choose(ROOM_2)
    assert _entity(hass, ROOM_2) and not _entity(hass, ROOM_1)
    # The room is gone: the option keeps it selectable, and can still close the trial.
    bridge.push("bridge/devices", [])
    await choose("")
    assert not _entity(hass, ROOM_1) and not _entity(hass, ROOM_2)
    assert bridge.sent == []


async def test_option_is_hidden_without_an_icon(
    hass: HomeAssistant, bridge: Bridge, start: Setup
) -> None:
    entry = await start()
    bridge.push("bridge/devices", [])
    form = await hass.config_entries.options.async_init(entry.entry_id)
    assert OPTION not in {str(key) for key in form["data_schema"].schema}
