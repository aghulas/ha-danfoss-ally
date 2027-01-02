"""Thermostats of the rooms and of the isolated heads (``climate.py``). Synthetic data only."""

from __future__ import annotations

import json
from typing import Any

import pytest
from homeassistant.components.climate import HVACAction, HVACMode
from homeassistant.const import ATTR_TEMPERATURE
from homeassistant.core import HomeAssistant, State
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import async_capture_events

from custom_components.danfoss_ally_cloud.climate import DanfossHeadClimate, DanfossRoomClimate
from custom_components.danfoss_ally_cloud.const import DOMAIN

from .common import CLOUD, ROOMS, Z2M, Bridges, announced

ROOM = "room-1"
READING = {
    "local_temperature": 19.0,
    "occupied_heating_setpoint": 20.0,
    "running_state": "heat",
}
# The bridge's own block of a head's state: mode and per-mode setpoints.
SETBACK = {
    "mode": "leaving_home",
    "setpoints": {"temp_set": 21.0, "comfort": 21.0, "setback": 14.0},
}


async def _heads(bridges: Bridges, prefix: str, **states: dict[str, Any]) -> None:
    await bridges.online()
    await bridges.push(f"{prefix}/bridge/devices", [announced(h, prefix=prefix) for h in states])
    for head_id, state in states.items():
        await bridges.push(f"{prefix}/{head_id}", {**READING, **state})


async def _room(bridges: Bridges, *members: str, prefix: str = CLOUD, **fields: Any) -> None:
    room = {"group_id": ROOM, "name": "Room 1", "members": list(members), **fields}
    await bridges.push(f"{prefix}/bridge/rooms", [room])


def _state(hass: HomeAssistant, target_id: str) -> State:
    entity_id = er.async_get(hass).async_get_entity_id("climate", DOMAIN, target_id)
    assert entity_id is not None, target_id
    state = hass.states.get(entity_id)
    assert state is not None
    return state


async def _set_by_service(hass: HomeAssistant, target_id: str, temperature: float) -> None:
    await hass.services.async_call(
        "climate",
        "set_temperature",
        {"entity_id": _state(hass, target_id).entity_id, ATTR_TEMPERATURE: temperature},
        blocking=True,
    )


def _answer(bridges: Bridges, **response: Any) -> None:
    """The room coordinator answers every request with ``response``."""

    async def _publish(_hass: HomeAssistant, topic: str, payload: str, **_kw: Any) -> None:
        if "/bridge/request/" in topic:
            transaction = json.loads(payload)["transaction"]
            bridges.companion.process_mqtt_message(
                topic.replace("/request/", "/response/"),
                json.dumps({**response, "transaction": transaction}),
            )

    bridges.published.side_effect = _publish


# --- room -------------------------------------------------------------------------------------


async def test_room_aggregates_its_heads(hass: HomeAssistant, bridges: Bridges) -> None:
    await _heads(
        bridges,
        CLOUD,
        h1={"local_temperature": 19.0, "running_state": "idle", "danfoss": SETBACK},
        h2={"local_temperature": 20.0, "running_state": "heat"},
    )
    await _room(bridges, "h1", "h2")

    state = _state(hass, ROOM)
    assert state.state == HVACMode.HEAT
    attrs = state.attributes
    assert attrs["current_temperature"] == 19.5
    assert attrs["temperature"] == attrs["active_setpoint"] == 20.0
    assert attrs["hvac_action"] == HVACAction.HEATING  # one head is enough
    assert attrs["head_count"] == 2
    assert attrs["mode"] == "setback"
    # ``setpoint`` is the deprecated alias of ``temp_set``, not the active setpoint.
    assert attrs["setpoints"] == {**SETBACK["setpoints"], "setpoint": 21.0}
    assert "valve_exercise" not in attrs  # only the room coordinator tells

    await bridges.push(f"{CLOUD}/h2", {**READING, "running_state": "idle"})
    assert _state(hass, ROOM).attributes["hvac_action"] == HVACAction.IDLE


async def test_room_action_is_unknown_until_a_head_tells(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced("h1")])
    await _room(bridges, "h1")
    attrs = _state(hass, ROOM).attributes
    assert attrs.get("hvac_action") is None
    assert "active_setpoint" not in attrs and "setpoints" not in attrs and "mode" not in attrs


async def test_room_is_unavailable_without_a_head_or_its_bridge(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await _heads(bridges, CLOUD, h1={}, h2={})
    await _room(bridges, "h1", "h2")
    await bridges.push(f"{CLOUD}/h1/availability", "offline")
    assert _state(hass, ROOM).state == HVACMode.HEAT
    await bridges.push(f"{CLOUD}/h2/availability", "offline")
    assert _state(hass, ROOM).state == "unavailable"
    await bridges.push(f"{CLOUD}/h2/availability", "online")
    assert _state(hass, ROOM).state == HVACMode.HEAT
    await bridges.push(f"{CLOUD}/bridge/state", "offline")
    assert _state(hass, ROOM).state == "unavailable"


async def test_cloud_room_setpoint_goes_to_every_head(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await _heads(bridges, CLOUD, h1={}, h2={})
    await _room(bridges, "h1", "h2")
    await _set_by_service(hass, ROOM, 21.5)
    assert bridges.sent() == [
        (f"{CLOUD}/{head_id}/set", {"occupied_heating_setpoint": 21.5}) for head_id in ("h1", "h2")
    ]
    # Never optimistic: the thermostat waits for the bridge.
    assert _state(hass, ROOM).attributes["temperature"] == 20.0


async def test_coordinator_room_setpoint_is_one_request(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await _heads(bridges, Z2M, h1={}, h2={})
    await _room(bridges, "h1", "h2", prefix=ROOMS)
    _answer(bridges, status="ok")
    await _set_by_service(hass, ROOM, 21.5)
    ((topic, body),) = bridges.sent()
    assert topic == f"{ROOMS}/bridge/request/room/set-setpoint"
    del body["transaction"]
    assert body == {"room_id": ROOM, "setpoint": 21.5, "source": "user"}


async def test_coordinator_refusal_is_reported(hass: HomeAssistant, bridges: Bridges) -> None:
    await _heads(bridges, Z2M, h1={})
    await _room(bridges, "h1", prefix=ROOMS)
    _answer(bridges, status="error", code="closed", error="room is not armed")
    with pytest.raises(HomeAssistantError, match="setpoint refused: .*not armed"):
        await _set_by_service(hass, ROOM, 21.5)

    await bridges.push(f"{ROOMS}/bridge/state", "offline")
    bridges.published.reset_mock()
    with pytest.raises(HomeAssistantError, match="offline"):
        await DanfossRoomClimate(bridges.view, ROOM).async_set_temperature(temperature=21.5)
    assert bridges.sent() == []


async def test_coordinator_room_shows_what_the_coordinator_wants(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await _heads(bridges, Z2M, h1={})
    await _room(
        bridges,
        "h1",
        prefix=ROOMS,
        desired={"comfort": 20.0, "setback": 16.0, "mode": "pause"},
        min_setpoint=7.0,
        max_setpoint=23.0,
    )
    attrs = _state(hass, ROOM).attributes
    assert attrs["mode"] == "pause"
    assert attrs["setpoints"] == {"comfort": 20.0, "setback": 16.0}  # no temp_set, no alias
    assert (attrs["min_temp"], attrs["max_temp"]) == (7.0, 23.0)
    assert attrs["valve_exercise"] is False


async def test_room_setpoint_stays_within_the_heads_bounds(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await _heads(bridges, CLOUD, h1={})
    await _room(bridges, "h1")
    attrs = _state(hass, ROOM).attributes
    assert (attrs["min_temp"], attrs["max_temp"]) == (5.0, 35.0)

    bounds = {"min_heat_setpoint_limit": 8.0, "max_heat_setpoint_limit": 21.0}
    await bridges.push(f"{CLOUD}/h1", {**READING, **bounds})
    attrs = _state(hass, ROOM).attributes
    assert (attrs["min_temp"], attrs["max_temp"]) == (8.0, 21.0)

    room = DanfossRoomClimate(bridges.view, ROOM)
    for refused in (7.5, 21.5):
        with pytest.raises(HomeAssistantError, match="setpoint refused: .*out of range"):
            await room.async_set_temperature(temperature=refused)
    await room.async_set_temperature()  # no temperature asked
    assert bridges.sent() == []
    await room.async_set_temperature(temperature=21.0)  # the bound itself
    assert bridges.sent() == [(f"{CLOUD}/h1/set", {"occupied_heating_setpoint": 21.0})]


async def test_room_that_disappeared_sends_nothing(hass: HomeAssistant, bridges: Bridges) -> None:
    room = DanfossRoomClimate(bridges.view, "gone")
    assert room.available is False
    assert room.native_current_temperature is None and room.native_target_temperature is None
    assert room.hvac_action is None and room.extra_state_attributes == {}
    assert (room.min_temp, room.max_temp) == (5.0, 35.0)
    await room.async_set_temperature(temperature=20.0)
    assert bridges.sent() == []


# --- isolated head ----------------------------------------------------------------------------


async def test_isolated_head_shows_its_active_setpoint(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await _heads(bridges, CLOUD, h1={"occupied_heating_setpoint": 14.0, "danfoss": SETBACK})
    attrs = _state(hass, "h1").attributes
    assert attrs["current_temperature"] == 19.0
    assert attrs["temperature"] == attrs["active_setpoint"] == 14.0
    assert attrs["mode"] == "setback"
    assert attrs["setpoints"] == {**SETBACK["setpoints"], "setpoint": 21.0}
    assert bridges.view.data["h1"].setpoints == SETBACK["setpoints"]  # the alias stays here


async def test_isolated_head_action_follows_what_the_head_says(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    """A valve left ajar is not a demand once the head says it does not heat."""
    await bridges.online()
    await bridges.push(f"{Z2M}/bridge/devices", [announced("h1", prefix=Z2M)])
    assert _state(hass, "h1").attributes.get("hvac_action") is None
    await bridges.push(f"{Z2M}/h1", {"running_state": "idle", "pi_heating_demand": 1})
    assert _state(hass, "h1").attributes["hvac_action"] == HVACAction.IDLE
    await bridges.push(f"{Z2M}/h1", {"running_state": "heat", "pi_heating_demand": 40})
    assert _state(hass, "h1").attributes["hvac_action"] == HVACAction.HEATING

    await bridges.push(f"{Z2M}/h1/availability", "offline")
    assert _state(hass, "h1").state == "unavailable"
    assert DanfossHeadClimate(bridges.view, "h1").hvac_action is None


async def test_isolated_zigbee_head_is_written_on_its_bridge(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await _heads(bridges, Z2M, h1={"max_heat_setpoint_limit": 21.0, "min_heat_setpoint_limit": 8.0})
    attrs = _state(hass, "h1").attributes
    assert (attrs["write_path"], attrs["mqtt_bridge"]) == ("mqtt_companion", Z2M)
    assert (attrs["min_temp"], attrs["max_temp"]) == (8.0, 21.0)

    climate = DanfossHeadClimate(bridges.view, "h1")
    for refused in (7.5, 21.5):
        with pytest.raises(HomeAssistantError, match="setpoint refused: .*out of range"):
            await climate.async_set_temperature(temperature=refused)
    await climate.async_set_temperature()  # no temperature asked
    assert bridges.sent() == []
    await _set_by_service(hass, "h1", 21.0)  # the bound itself
    assert bridges.sent() == [(f"{Z2M}/h1/set", {"occupied_heating_setpoint": 21.0})]
    assert _state(hass, "h1").attributes["temperature"] == 20.0  # never optimistic


async def test_isolated_cloud_head_refuses_a_setpoint(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await _heads(bridges, CLOUD, h1={})
    attrs = _state(hass, "h1").attributes
    assert (attrs["write_path"], attrs["mqtt_bridge"]) == ("none", CLOUD)
    with pytest.raises(HomeAssistantError, match="Read-only: isolated heads") as refused:
        await _set_by_service(hass, "h1", 21.0)
    assert not isinstance(refused.value, ServiceValidationError)  # ours, not a bounds check
    assert bridges.sent() == []


async def test_head_dropped_by_its_bridge_sends_nothing(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await _heads(bridges, Z2M, h1={})
    await bridges.push(f"{Z2M}/bridge/devices", [])
    assert _state(hass, "h1").state == "unavailable"
    climate = DanfossHeadClimate(bridges.view, "h1")
    assert climate.native_current_temperature is None and climate.native_target_temperature is None
    assert climate.extra_state_attributes == {}
    assert (climate.min_temp, climate.max_temp) == (5.0, 35.0)
    await climate.async_set_temperature(temperature=20.0)
    assert bridges.sent() == []


async def test_head_without_a_route_reports_the_failure(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await _heads(bridges, Z2M, h1={})
    del bridges.companion.device_route["h1"]
    climate = DanfossHeadClimate(bridges.view, "h1")
    assert "mqtt_bridge" not in climate.extra_state_attributes
    with pytest.raises(HomeAssistantError, match="setpoint write failed"):
        await climate.async_set_temperature(temperature=21.0)


# --- arrivals and departures ------------------------------------------------------------------


async def test_thermostats_follow_the_rooms(hass: HomeAssistant, bridges: Bridges) -> None:
    """A head that joins a room gives its thermostat up, and gets it back when the room goes."""
    registry = er.async_get(hass)
    await _heads(bridges, CLOUD, h1={}, h2={})
    assert registry.async_get_entity_id("climate", DOMAIN, "h1")

    await _room(bridges, "h1")
    _state(hass, ROOM)
    assert registry.async_get_entity_id("climate", DOMAIN, "h1") is None
    assert registry.async_get_entity_id("climate", DOMAIN, "h2")

    created = async_capture_events(hass, er.EVENT_ENTITY_REGISTRY_UPDATED)
    await bridges.push(f"{CLOUD}/h1", {**READING, "local_temperature": 18.0})
    assert created == []  # a plain reading moves nothing

    await bridges.push(f"{CLOUD}/bridge/rooms", [])
    assert registry.async_get_entity_id("climate", DOMAIN, ROOM) is None
    assert _state(hass, "h1").attributes["current_temperature"] == 18.0
