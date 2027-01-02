"""Holiday of a home: in progress or planned, and its setpoint (read only)."""

from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.helpers import entity_registry as er
from pydanfoss_cloud.decode import holiday_running

from custom_components.danfoss_ally_cloud.binary_sensor import DanfossHoliday
from custom_components.danfoss_ally_cloud.const import DOMAIN
from custom_components.danfoss_ally_cloud.sensor import DanfossHolidaySetpoint

from .common import CLOUD, ROOMS, Bridges, device_of

TOPIC = f"{CLOUD}/bridge/holidays"
HOLIDAY = ("binary_sensor", "home_77_holiday")
SETPOINT = ("sensor", "home_77_holiday_setpoint")
RUNNING = {"startDate": "20261205", "isRunning": True, "temperature": 145}
PLANNED = {**RUNNING, "isRunning": False}


def _home(active: bool | None, detail: dict[str, Any] | None = None, **kw: Any) -> dict[str, Any]:
    scheduled = None if active is None else bool(detail) and not active
    return {
        "77": {
            "gid": "77",
            "name": "Maison",
            "active": active,
            "scheduled": scheduled,
            "detail": detail,
            **kw,
        }
    }


def _entity_id(bridges: Bridges, entity: tuple[str, str]) -> str | None:
    return er.async_get(bridges.hass).async_get_entity_id(entity[0], DOMAIN, entity[1])


def _state(bridges: Bridges, entity: tuple[str, str]) -> Any:
    entity_id = _entity_id(bridges, entity)
    assert entity_id is not None, entity
    return bridges.hass.states.get(entity_id)


@pytest.fixture
async def home(hass: Any, mqtt_broker: AsyncMock, monkeypatch: pytest.MonkeyPatch) -> Bridges:
    """An entry whose broker replays a retained holiday record as soon as it is subscribed to."""
    retained = {
        TOPIC: _home(True, RUNNING),
        f"{ROOMS}/bridge/holidays": {"closing": {"active": True, "applied_rooms": ["salle-1"]}},
    }

    async def subscribe(_hass: Any, topic: str, callback: Any) -> Any:
        if topic in retained:
            callback(SimpleNamespace(topic=topic, payload=json.dumps(retained[topic])))
        return lambda: None

    monkeypatch.setattr(mqtt_mod, "async_subscribe", subscribe)
    played = Bridges(hass, mqtt_broker)
    await played.setup()
    return played


@pytest.mark.parametrize(
    ("detail", "running"),
    [
        ({"isRunning": True}, True),
        ({"isRunning": False, "startDate": "20261205"}, False),
        ({"isRunning": "false"}, False),
        ({}, False),  # no holiday on record
        (None, False),
        ({"startDate": "20261205"}, None),  # flag missing
    ],
)
def test_a_record_says_whether_it_is_running(
    detail: dict[str, Any] | None, running: bool | None
) -> None:
    assert holiday_running(detail) is running


async def test_running_holiday(home: Bridges) -> None:
    state = _state(home, HOLIDAY)
    assert state.state == "on"
    assert state.attributes["scheduled"] is False and state.attributes["detail"] == RUNNING
    assert _state(home, SETPOINT).state == "14.5"
    # Both hang off a device of the home.
    device = device_of(home.hass, home.entry.entry_id, "home_77")
    assert device is not None and device.name == "Maison"


async def test_holiday_of_a_room_coordinator_is_not_a_home(home: Bridges) -> None:
    assert "closing" in home.view.holidays
    assert _entity_id(home, ("binary_sensor", "home_closing_holiday")) is None
    assert _entity_id(home, ("sensor", "home_closing_holiday_setpoint")) is None


async def test_planned_holiday_is_off_and_scheduled(home: Bridges) -> None:
    """Regression (real hardware, 2026-11-19): a holiday planned two weeks ahead read ``on``."""
    await home.push(TOPIC, _home(False, PLANNED))
    state = _state(home, HOLIDAY)
    assert state.state == "off"
    assert state.attributes["scheduled"] is True and state.attributes["detail"] == PLANNED
    assert _state(home, SETPOINT).state == "14.5"  # the setpoint to come


async def test_no_holiday_on_record(home: Bridges) -> None:
    await home.push(TOPIC, _home(False))
    state = _state(home, HOLIDAY)
    assert state.state == "off"
    assert state.attributes["scheduled"] is False and "detail" not in state.attributes
    assert _state(home, SETPOINT).state == "unknown"


async def test_record_that_does_not_say_is_unknown(home: Bridges) -> None:
    await home.push(TOPIC, _home(None, {"startDate": "20261205"}))
    assert _state(home, HOLIDAY).state == "unknown"
    assert _state(home, SETPOINT).state == "unknown"


async def test_home_gone_from_the_account_is_unknown(home: Bridges) -> None:
    await home.push(TOPIC, {})
    assert _state(home, HOLIDAY).state == "unknown"
    assert DanfossHoliday(home.view, "77", "Maison").extra_state_attributes is None
    assert DanfossHolidaySetpoint(home.view, "77", "Maison").native_value is None


@pytest.mark.parametrize(
    ("detail", "shown"),
    [
        ({"temp": 160}, "16.0"),  # tenths of a degree
        ({"temperature": 7.0}, "7.0"),  # already degrees
        ({"temp": "abc"}, "unknown"),
        ({"other": 1}, "unknown"),
    ],
)
async def test_setpoint_is_read_from_the_record(
    home: Bridges, detail: dict[str, Any], shown: str
) -> None:
    await home.push(TOPIC, _home(True, detail))
    assert _state(home, SETPOINT).state == shown
