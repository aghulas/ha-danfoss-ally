"""Numbers of a room: its comfort and setback setpoints."""

from __future__ import annotations

import json
from typing import Any

import pytest
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from custom_components.danfoss_ally_cloud.const import DOMAIN
from custom_components.danfoss_ally_cloud.number import SETPOINTS, DanfossRoomSetpoint

from .common import CLOUD, ROOMS, Z2M, Bridges, announced

HEAD = "dev-1"
ROOM = "salle-1"
COMFORT, SETBACK = f"{ROOM}_comfort_setpoint", f"{ROOM}_setback_setpoint"
REQUEST = f"{ROOMS}/bridge/request/room/set-comfort-setback"


def _entity_id(bridges: Bridges, unique_id: str) -> str | None:
    return er.async_get(bridges.hass).async_get_entity_id("number", DOMAIN, unique_id)


def _state(bridges: Bridges, unique_id: str) -> Any:
    entity_id = _entity_id(bridges, unique_id)
    assert entity_id is not None, unique_id
    return bridges.hass.states.get(entity_id)


async def _set(bridges: Bridges, unique_id: str, value: float) -> None:
    await bridges.hass.services.async_call(
        "number",
        "set_value",
        {"entity_id": _entity_id(bridges, unique_id), "value": value},
        blocking=True,
    )


def _answer(bridges: Bridges, **reply: Any) -> None:
    """Make the bridges answer every request with ``reply`` (accepted by default)."""

    async def publish(_hass: Any, topic: str, payload: str, **_kw: Any) -> None:
        body = {"status": "ok", **reply, "transaction": json.loads(payload)["transaction"]}
        bridges.companion.process_mqtt_message(
            topic.replace("/bridge/request/", "/bridge/response/"), json.dumps(body)
        )

    bridges.published.side_effect = publish


def _requests(bridges: Bridges) -> list[tuple[str, Any]]:
    return [
        (topic, {k: v for k, v in body.items() if k != "transaction"})
        for topic, body in bridges.sent()
    ]


def _room(**kw: Any) -> dict[str, Any]:
    desired = {"comfort": 20.0, "setback": 15.0}
    return {"group_id": ROOM, "name": "Salle 1", "members": [HEAD], "desired": desired, **kw}


@pytest.fixture
async def room(bridges: Bridges) -> Bridges:
    """A room driven by a room coordinator."""
    await bridges.online()
    await bridges.push(f"{Z2M}/bridge/devices", [announced(HEAD, prefix=Z2M)])
    await bridges.push(f"{ROOMS}/bridge/rooms", [_room(min_setpoint=6.0, max_setpoint=24.0)])
    return bridges


@pytest.fixture
async def cloud_room(bridges: Bridges) -> Bridges:
    """The same room, served by ``danfoss2mqtt`` itself."""
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced(HEAD)])
    await bridges.push(
        f"{CLOUD}/{HEAD}",
        {
            "max_heat_setpoint_limit": 28.0,
            "danfoss": {"setpoints": {"comfort": 21.0, "setback": 16.5}},
        },
    )
    await bridges.push(
        f"{CLOUD}/bridge/rooms",
        [{"group_id": ROOM, "name": "Salle 1", "pid": "03wvrwpv", "members": [HEAD]}],
    )
    return bridges


async def test_room_setpoints_and_their_bounds(room: Bridges) -> None:
    comfort, setback = _state(room, COMFORT), _state(room, SETBACK)
    assert (comfort.state, setback.state) == ("20.0", "15.0")
    for state in (comfort, setback):
        assert (state.attributes["min"], state.attributes["max"]) == (6.0, 24.0)
        assert state.attributes["step"] == 0.5


@pytest.mark.parametrize(("unique_id", "key"), [(COMFORT, "comfort"), (SETBACK, "setback")])
async def test_write_asks_the_coordinator_for_that_setpoint_alone(
    room: Bridges, unique_id: str, key: str
) -> None:
    _answer(room)
    before = _state(room, unique_id).state
    await _set(room, unique_id, 18.3)
    assert _requests(room) == [(REQUEST, {"room_id": ROOM, key: 18.5})]  # half-degree step
    assert _state(room, unique_id).state == before  # until the coordinator publishes it
    await room.push(f"{ROOMS}/bridge/rooms", [_room(desired={key: 18.5})])
    assert _state(room, unique_id).state == "18.5"


async def test_refused_write_is_reported(room: Bridges) -> None:
    _answer(room, status="closed", error="room is not armed")
    with pytest.raises(HomeAssistantError, match="not armed"):
        await _set(room, COMFORT, 19.0)
    assert _state(room, COMFORT).state == "20.0"


async def test_value_outside_the_room_s_bounds_is_not_sent(room: Bridges) -> None:
    comfort = DanfossRoomSetpoint(room.view, ROOM, SETPOINTS[0])
    for value in (5.0, 24.5):
        with pytest.raises(HomeAssistantError, match="out of range"):
            await comfort.async_set_native_value(value)
    assert room.sent() == []


async def test_unavailable_while_the_coordinator_or_the_heads_are_offline(room: Bridges) -> None:
    await room.push(f"{ROOMS}/bridge/state", "offline")
    assert _state(room, COMFORT).state == "unavailable"
    with pytest.raises(HomeAssistantError, match="offline"):
        await DanfossRoomSetpoint(room.view, ROOM, SETPOINTS[0]).async_set_native_value(19.0)
    assert room.sent() == []
    await room.push(f"{ROOMS}/bridge/state", "online")
    assert _state(room, COMFORT).state == "20.0"
    await room.push(f"{Z2M}/{HEAD}/availability", "offline")
    assert _state(room, COMFORT).state == "unavailable"


async def test_setpoints_go_with_the_room_and_come_back(room: Bridges) -> None:
    await room.push(f"{ROOMS}/bridge/rooms", [])
    assert _entity_id(room, COMFORT) is None and _entity_id(room, SETBACK) is None
    assert _entity_id(room, f"{HEAD}_upper_bound") is not None  # the head is still there
    gone = DanfossRoomSetpoint(room.view, ROOM, SETPOINTS[0])
    assert gone.native_value is None and gone.available is False
    await room.push(f"{ROOMS}/bridge/rooms", [_room()])
    assert _state(room, COMFORT).state == "20.0"


@pytest.mark.parametrize(("unique_id", "value"), [(COMFORT, "21.0"), (SETBACK, "16.5")])
async def test_room_of_the_cloud_bridge_is_read_only(
    cloud_room: Bridges, unique_id: str, value: str
) -> None:
    state = _state(cloud_room, unique_id)
    assert state.state == value and state.attributes["max"] == 28.0
    with pytest.raises(HomeAssistantError, match="Read-only"):
        await _set(cloud_room, unique_id, 19.0)
    assert cloud_room.sent() == []
    assert _state(cloud_room, unique_id).state == value


async def test_room_of_the_cloud_bridge_unavailable_without_it(cloud_room: Bridges) -> None:
    await cloud_room.push(f"{CLOUD}/bridge/state", "offline")
    assert _state(cloud_room, COMFORT).state == "unavailable"


async def test_no_setpoint_for_a_room_of_an_unverified_product(bridges: Bridges) -> None:
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced(HEAD)])
    await bridges.push(
        f"{CLOUD}/bridge/rooms", [{"group_id": ROOM, "pid": "other", "members": [HEAD]}]
    )
    assert ROOM in bridges.view.rooms
    assert _entity_id(bridges, COMFORT) is None and _entity_id(bridges, SETBACK) is None
