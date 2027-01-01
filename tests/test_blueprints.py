"""The Zigbee2MQTT blueprints, run by Home Assistant itself on made-up sensors and heads."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncGenerator
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

import pytest
from homeassistant.components.blueprint.models import Blueprint, BlueprintInputs
from homeassistant.components.mqtt import MQTT_PUBLISH_SCHEMA
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from homeassistant.util.yaml import load_yaml_dict
from pytest_homeassistant_custom_component.common import (
    async_fire_mqtt_message,
    async_fire_time_changed,
    async_mock_service,
)

FOLDER = Path(__file__).parent.parent / "blueprints" / "automation" / "danfoss_ally_cloud"
HEADS = ["Room 1 head", "Room 1/second"]
A, B = "binary_sensor.window_a", "binary_sensor.window_b"
SENSOR, SEEN = "sensor.room_1", "sensor.room_1_last_seen"


def _blueprint(name: str) -> Blueprint:
    data = load_yaml_dict(str(FOLDER / name))
    try:
        from homeassistant.components.automation.config import AUTOMATION_BLUEPRINT_SCHEMA as schema
    except ImportError:  # Home Assistant 2025.1
        from homeassistant.components.blueprint.schemas import BLUEPRINT_SCHEMA as schema
    return Blueprint(data, path=name, expected_domain="automation", schema=schema)


async def settle() -> None:
    """Let the automation go on (``async_block_till_done`` would wait for the end of its delays)."""
    for _ in range(25):
        await asyncio.sleep(0)


class Bench:
    """One automation made from a blueprint, and what it publishes."""

    def __init__(self, hass, freezer) -> None:
        self.hass = hass
        self.freezer = freezer
        # The real schema: a payload that is not text is refused, as by Home Assistant.
        self.calls = async_mock_service(hass, "mqtt", "publish", schema=MQTT_PUBLISH_SCHEMA)

    async def start(self, name: str, **values) -> None:
        self.name, self.values = name, values
        config = self._config()
        assert await async_setup_component(self.hass, "automation", {"automation": [config]})
        await self.hass.async_block_till_done()
        state = self.hass.states.get("automation.bench")
        assert state is not None and state.state == "on"

    async def reload(self, **changes) -> None:
        """Save the automations again, this one with ``changes``."""
        self.values |= changes
        with patch(
            "homeassistant.config.async_hass_config_yaml",
            return_value={"automation": [self._config()]},
        ):
            await self.hass.services.async_call("automation", "reload", blocking=True)
        await settle()

    def _config(self) -> dict:
        blueprint = _blueprint(self.name)
        assert blueprint.validate() is None
        values = {"heads": HEADS, **self.values}
        inputs = BlueprintInputs(blueprint, {"use_blueprint": {"path": self.name, "input": values}})
        inputs.validate()
        return {"id": "bench", "alias": "bench", **inputs.async_substitute()}

    async def wait(self, *, minutes: float = 0, seconds: float = 0) -> None:
        """Let the time pass, 5 s at a time, so that every delay and timer is met on the way."""
        for _ in range(round((minutes * 60 + seconds) / 5)):
            self.freezer.tick(timedelta(seconds=5))
            async_fire_time_changed(self.hass, dt_util.utcnow())
            await settle()

    async def put(self, entity_id: str, state: str, **attributes) -> None:
        self.hass.states.async_set(entity_id, state, attributes)
        await settle()

    def sent(self, key: str) -> list:
        """The values sent since the last call, one per round of the heads."""
        calls, rounds = list(self.calls), []
        self.calls.clear()
        assert len(calls) % len(HEADS) == 0
        for i in range(0, len(calls), len(HEADS)):
            batch = calls[i : i + len(HEADS)]
            assert [c.data["topic"] for c in batch] == [f"zigbee2mqtt/{h}/set" for h in HEADS]
            assert not any(c.data.get("retain") for c in batch)
            values = [json.loads(c.data["payload"]) for c in batch]
            assert all(list(v) == [key] for v in values)
            assert values[0] == values[1]
            rounds.append(values[0][key])
        return rounds


@pytest.fixture
async def bench(hass, freezer) -> AsyncGenerator[Bench]:
    freezer.move_to("2026-01-05 08:01:00+00:00")
    yield Bench(hass, freezer)
    # Stops the timers of the automation with it.
    await hass.services.async_call(
        "automation", "turn_off", {"entity_id": "automation.bench"}, blocking=True
    )


@pytest.mark.parametrize("path", sorted(FOLDER.glob("*.yaml")), ids=lambda p: p.stem)
def test_every_blueprint_is_valid(path) -> None:
    assert _blueprint(path.name).validate() is None


# --- Window contact ------------------------------------------------------------------------------

WINDOW = "zigbee2mqtt_window_contact.yaml"


async def _window(bench: Bench, a: str = "off", b: str = "off") -> None:
    await bench.put(A, a)
    await bench.put(B, b)
    await bench.start(WINDOW, contacts=[A, B])


def _told(bench: Bench) -> list:
    return bench.sent("window_open_external")


async def test_window_open_then_closed(bench) -> None:
    await _window(bench)
    await bench.put(A, "on")
    await bench.wait(minutes=1.5)
    assert _told(bench) == []
    await bench.wait(minutes=1)
    assert _told(bench) == [True]
    await bench.wait(minutes=10)
    await bench.put(A, "off")
    await bench.wait(seconds=40)
    assert _told(bench) == []
    await bench.wait(seconds=90)  # waits are looked at once a minute
    assert _told(bench) == [False]
    # Again five minutes later, then never more.
    await bench.wait(minutes=6)
    assert _told(bench) == [False]
    await bench.wait(minutes=60)
    assert _told(bench) == []


async def test_short_openings_do_not_wake_the_heads(bench) -> None:
    await _window(bench)
    for _ in range(3):
        await bench.put(A, "on")
        await bench.wait(seconds=30)
        await bench.put(A, "off")
        await bench.wait(minutes=3)
    assert _told(bench) == []


async def test_closed_only_when_every_contact_is(bench) -> None:
    await _window(bench)
    await bench.put(A, "on")
    await bench.wait(minutes=3)
    await bench.put(B, "on")
    await bench.wait(minutes=3)
    await bench.put(A, "off")
    await bench.wait(minutes=3)
    assert _told(bench) == [True]
    # The last one closes after a short opening of its own: the heads are still told.
    await bench.put(B, "off")
    await bench.wait(minutes=2.5)
    assert _told(bench) == [False]


async def test_open_too_long_heats_again_and_stays_so(bench) -> None:
    await _window(bench)
    await bench.put(A, "on")
    await bench.wait(minutes=30)
    assert _told(bench) == [True]
    await bench.wait(minutes=9)
    assert _told(bench) == [False, False]
    await bench.put(B, "on")
    await bench.wait(minutes=60)
    assert _told(bench) == []


async def test_a_contact_lost_for_a_moment_does_not_extend_the_maximum(bench) -> None:
    await _window(bench)
    for minute in range(120):
        if minute % 7 == 0:
            await bench.put(A, "unavailable")
            await bench.wait(seconds=5)
            await bench.put(A, "on")
        await bench.wait(minutes=1)
    assert _told(bench) == [True, False, False]
    # Really closed, then open again: a new opening.
    await bench.put(A, "off")
    await bench.wait(minutes=3)
    await bench.put(A, "on")
    await bench.wait(minutes=4)
    assert _told(bench) == [True]


@pytest.mark.parametrize(("closed", "reopened"), [(31, 34), (29.5, 33)])
async def test_closed_then_reopened_around_the_maximum(bench, closed, reopened) -> None:
    await _window(bench)
    await bench.put(A, "on")
    await bench.wait(minutes=2 + closed)
    await bench.put(A, "off")
    await bench.wait(minutes=reopened - closed)
    assert _told(bench)[:2] == [True, False]
    await bench.put(A, "on")
    await bench.wait(minutes=10)
    assert _told(bench)[-1] is True


async def test_a_busy_door_after_an_opening(bench) -> None:
    await _window(bench)
    await bench.put(A, "on")
    await bench.wait(minutes=3)
    await bench.put(A, "off")
    for _ in range(30):
        await bench.wait(minutes=3)
        await bench.put(B, "on")
        await bench.wait(seconds=20)
        await bench.put(B, "off")
    assert _told(bench) == [True, False, False]


@pytest.mark.parametrize("still_open", [True, False])
async def test_changed_while_the_heads_are_open(bench, still_open) -> None:
    await _window(bench)
    await bench.put(A, "on")
    await bench.wait(minutes=3)
    assert _told(bench) == [True]
    if not still_open:
        await bench.put(A, "off")
        await bench.wait(seconds=30)
    await bench.reload(max_open=20)
    await bench.wait(minutes=60)
    assert _told(bench) == ([True, False, False] if still_open else [False, False])


async def test_another_automation_changed(bench) -> None:
    await _window(bench)
    await bench.wait(minutes=10)
    await bench.reload()
    await bench.wait(minutes=10)
    assert _told(bench) == []
    await bench.put(A, "on")
    await bench.wait(minutes=20)
    await bench.reload()
    await bench.wait(minutes=15)
    assert _told(bench) == [True, False]  # the maximum time did not start again


async def test_reopened_while_closing(bench) -> None:
    await _window(bench)
    await bench.put(A, "on")
    await bench.wait(minutes=3)
    await bench.put(A, "off")
    await bench.wait(minutes=2.5)
    assert _told(bench) == [True, False]
    await bench.put(A, "on")
    await bench.wait(minutes=10)
    assert _told(bench) == [True]


@pytest.mark.parametrize("gone", ["unavailable", "unknown"])
async def test_a_lost_contact_counts_as_closed(bench, gone) -> None:
    await _window(bench)
    await bench.put(A, "on")
    await bench.wait(minutes=3)
    await bench.put(A, gone)
    await bench.wait(minutes=2.5)
    assert _told(bench) == [True, False]


@pytest.mark.parametrize(("state", "expected"), [("off", [False]), ("on", [True])])
async def test_start_of_home_assistant(bench, state, expected) -> None:
    from homeassistant.core import CoreState

    bench.hass.set_state(CoreState.not_running)
    await _window(bench, a=state)
    await bench.hass.async_start()
    await settle()
    await bench.wait(minutes=3)
    assert _told(bench) == expected


# --- Room sensor ---------------------------------------------------------------------------------

FEED = "zigbee2mqtt_room_sensor.yaml"


def _fed(bench: Bench) -> list:
    return bench.sent("external_measured_room_sensor")


async def _read(bench: Bench, state: str, unit: str = "°C") -> None:
    """A message of the sensor, even without a change."""
    bench.hass.states.async_set(
        SENSOR, state, {"device_class": "temperature", "unit_of_measurement": unit}
    )
    await settle()


async def _steady(bench: Bench, state: str, minutes: int) -> None:
    for _ in range(minutes // 5):
        await _read(bench, state)
        await bench.wait(minutes=5)


@pytest.mark.parametrize(("covered", "expected"), [(True, 4), (False, 1)])
async def test_steady_value_is_repeated(bench, covered, expected) -> None:
    await _read(bench, "20.53")
    await bench.start(FEED, sensor=SENSOR, covered=covered)
    await _steady(bench, "20.53", 5)
    assert _fed(bench) == [2053]
    await _steady(bench, "20.53", 60)
    assert _fed(bench) == [2053] * expected


async def test_a_change_is_sent_early_but_not_too_often(bench) -> None:
    await _read(bench, "20.0")
    await bench.start(FEED, sensor=SENSOR)
    await bench.wait(minutes=5)
    assert _fed(bench) == [2000]
    await _read(bench, "21.0")
    await bench.wait(seconds=30)
    assert _fed(bench) == []  # less than five minutes after the last one
    await bench.wait(minutes=5)
    await _read(bench, "21.05")
    await bench.wait(seconds=30)
    assert _fed(bench) == []  # too small
    await _read(bench, "21.5")
    await bench.wait(seconds=30)
    assert _fed(bench) == [2150]


async def _seen(bench: Bench) -> None:
    await bench.put(SEEN, dt_util.utcnow().isoformat(), device_class="timestamp")


async def test_silent_sensor_is_dropped_once_then_taken_back(bench) -> None:
    await _read(bench, "20.0")
    await _seen(bench)
    await bench.start(FEED, sensor=SENSOR, last_seen=SEEN, max_silence=30)
    await bench.wait(minutes=30)
    assert set(_fed(bench)) == {2000}
    await bench.wait(minutes=120)
    assert _fed(bench) == [-8000]
    await _seen(bench)
    await _read(bench, "19.0")
    await bench.wait(minutes=6)
    assert _fed(bench)[0] == 1900


async def test_last_seen_in_the_future_is_not_trusted(bench) -> None:
    await _read(bench, "20.0")
    later = dt_util.utcnow() + timedelta(hours=5)
    await bench.put(SEEN, later.isoformat(), device_class="timestamp")
    await bench.start(FEED, sensor=SENSOR, last_seen=SEEN)
    await bench.wait(minutes=60)
    assert _fed(bench) == []


async def test_noise_costs_no_message(bench) -> None:
    await _read(bench, "20.08")
    await bench.start(FEED, sensor=SENSOR)
    for turn in range(120):
        await _read(bench, "20.12" if turn % 2 else "20.08")
        await bench.wait(seconds=30)
    assert len(_fed(bench)) <= 4


async def test_silent_sensor_without_last_seen(bench) -> None:
    await _read(bench, "20.0")
    await bench.start(FEED, sensor=SENSOR, max_unchanged=2)
    await bench.wait(minutes=119)
    assert set(_fed(bench)) == {2000}
    await bench.wait(minutes=60)
    assert _fed(bench) == [-8000]


async def test_real_mqtt_sensor_repeating_the_same_value(hass, mqtt_mock, bench) -> None:
    """Home Assistant keeps the old ``last_reported`` then: it must not pass for a silence."""
    config = {
        "name": "room 1",
        "unique_id": "room_1",
        "state_topic": "zigbee2mqtt/sensor",
        "value_template": "{{ value_json.temperature }}",
        "unit_of_measurement": "°C",
        "device_class": "temperature",
    }
    async_fire_mqtt_message(hass, "homeassistant/sensor/room_1/config", json.dumps(config))
    await hass.async_block_till_done()
    async_fire_mqtt_message(hass, "zigbee2mqtt/sensor", '{"temperature": 20.5}')
    await hass.async_block_till_done()
    await bench.start(FEED, sensor=SENSOR)
    for quality in range(36):
        message = {"temperature": 20.5, "linkquality": quality}
        async_fire_mqtt_message(hass, "zigbee2mqtt/sensor", json.dumps(message))
        await bench.wait(minutes=5)
    sent = _fed(bench)
    assert set(sent) == {2050}
    assert len(sent) >= 11


@pytest.mark.parametrize("bad", ["unavailable", "unknown"])
async def test_unavailable_sensor(bench, bad) -> None:
    await _read(bench, "20.0")
    await bench.start(FEED, sensor=SENSOR)
    await bench.wait(minutes=5)
    _fed(bench)
    await bench.put(SENSOR, bad)
    await bench.wait(minutes=60)
    assert _fed(bench) == [-8000]


async def test_a_short_loss_changes_nothing(bench) -> None:
    await _read(bench, "20.0")
    await bench.start(FEED, sensor=SENSOR)
    await bench.wait(minutes=5)
    await bench.put(SENSOR, "unavailable")
    await bench.wait(minutes=5)
    await _steady(bench, "20.0", 20)
    assert set(_fed(bench)) == {2000}


@pytest.mark.parametrize("bad", ["-40", "85", "nan", "inf"])
async def test_an_impossible_value_is_never_sent(bench, bad) -> None:
    await _read(bench, bad)
    await bench.start(FEED, sensor=SENSOR)
    await bench.wait(minutes=30)
    assert _fed(bench) == []


async def test_fahrenheit(bench) -> None:
    await _read(bench, "68", "°F")
    await bench.start(FEED, sensor=SENSOR)
    await bench.wait(minutes=5)
    assert _fed(bench) == [2000]


async def test_run_by_hand(bench) -> None:
    await _read(bench, "unavailable")
    await bench.start(FEED, sensor=SENSOR)
    run = {"entity_id": "automation.bench"}
    await bench.hass.services.async_call("automation", "trigger", run, blocking=False)
    await bench.wait(seconds=30)
    assert _fed(bench) == []
    await _read(bench, "20.0")
    await bench.hass.services.async_call("automation", "trigger", run, blocking=False)
    await bench.wait(seconds=30)
    assert _fed(bench) == [2000]
