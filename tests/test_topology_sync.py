"""Entities follow the rooms and their heads while the entry runs, without a reload."""

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er

from custom_components.danfoss_ally_cloud.const import DOMAIN

from .common import CLOUD, ROOMS, Z2M, Bridges, announced

_ROOM_CLOUD = ("climate:77", "number:77_comfort_setpoint", "number:77_setback_setpoint")
_ROOM_COORDINATOR = (
    *_ROOM_CLOUD,
    "sensor:77_active_setpoint",
    "select:77_room_mode",
    "switch:77_room_preheat",
    "switch:77_room_child_lock",
    "switch:77_room_window_detection",
)


async def _heads(bridges: Bridges, *head_ids: str, prefix: str = CLOUD) -> None:
    await bridges.online(prefix, ROOMS)
    await bridges.push(f"{prefix}/bridge/devices", [announced(h, prefix=prefix) for h in head_ids])
    for head_id in head_ids:
        await bridges.push(f"{prefix}/{head_id}/availability", "online")
        await bridges.push(f"{prefix}/{head_id}", {"local_temperature": 20.0})


async def _room(bridges: Bridges, *members: str, prefix: str = CLOUD) -> None:
    """The bridge lists room 77 with these heads, or no room at all."""
    room = {"group_id": "77", "name": "Room", "pid": "03wvrwpv", "members": members}
    await bridges.push(f"{prefix}/bridge/rooms", [room] if members else [])


def _entity(hass: HomeAssistant, key: str) -> str | None:
    """Entity id for ``platform:unique_id``, checked to be really added and not only reserved."""
    platform, unique_id = key.split(":")
    entity_id = er.async_get(hass).async_get_entity_id(platform, DOMAIN, unique_id)
    assert entity_id is None or hass.states.get(entity_id) is not None
    return entity_id


@pytest.mark.parametrize(
    ("heads_on", "rooms_on", "keys"),
    [(CLOUD, CLOUD, _ROOM_CLOUD), (Z2M, ROOMS, _ROOM_COORDINATOR)],
)
async def test_room_appears_then_goes(
    hass: HomeAssistant, bridges: Bridges, heads_on, rooms_on, keys
):
    """The room gets its entities and its heads lose their own thermostat; and the reverse."""
    await _heads(bridges, "a", "b", prefix=heads_on)
    own = ("climate:a", "climate:b", "sensor:a_active_setpoint", "sensor:b_active_setpoint")
    assert all(_entity(hass, key) for key in own)
    assert not any(_entity(hass, key) for key in keys)

    await _room(bridges, "a", "b", prefix=rooms_on)
    assert all(_entity(hass, key) for key in keys)
    assert not any(_entity(hass, key) for key in own)

    await _room(bridges, prefix=rooms_on)
    assert not any(_entity(hass, key) for key in keys)
    assert all(_entity(hass, key) for key in own)


async def test_same_room_again_adds_nothing(hass: HomeAssistant, bridges: Bridges):
    await _heads(bridges, "a", "b", "c")
    await _room(bridges, "a", "b")
    before = set(er.async_get(hass).entities)
    await _room(bridges, "b", "a")
    await bridges.push(f"{CLOUD}/a", {"local_temperature": 21.0})
    assert set(er.async_get(hass).entities) == before


async def test_head_leaving_a_room_that_lives_on(hass: HomeAssistant, bridges: Bridges):
    await _heads(bridges, "a", "b", "c")
    await _room(bridges, "a", "b", "c")
    room = _entity(hass, "climate:77")
    assert room and not any(_entity(hass, f"climate:{h}") for h in "abc")

    await _room(bridges, "a", "b")
    assert _entity(hass, "climate:c")
    assert not _entity(hass, "climate:a") and not _entity(hass, "climate:b")
    assert _entity(hass, "climate:77") == room


async def test_a_bridge_that_stops_costs_no_entity(hass: HomeAssistant, bridges: Bridges):
    """Its entities are unavailable, not removed: their names and areas are the user's."""
    await _heads(bridges, "a", "b")
    await _room(bridges, "a", "b")
    before = set(er.async_get(hass).entities)

    await bridges.push(f"{CLOUD}/bridge/state", "offline")
    assert set(er.async_get(hass).entities) == before
    assert hass.states.get(_entity(hass, "climate:77")).state == "unavailable"

    await bridges.online(CLOUD)
    assert hass.states.get(_entity(hass, "climate:77")).state != "unavailable"
