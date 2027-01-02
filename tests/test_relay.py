"""Boiler relay read through the cloud bridge, its linked rooms, and a coordinator's heat demand."""

from __future__ import annotations

from typing import Any

import pytest
from homeassistant.helpers import entity_registry as er
from pydanfoss_cloud.decode import decode_device

from custom_components.danfoss_ally_cloud.const import DOMAIN

from .common import CLOUD, ROOMS, Bridges, announced

RELAY = "relay-1"
ON_OFF = ("binary_sensor", f"{RELAY}_boiler_relay")
LINKED = ("sensor", f"{RELAY}_relay_rooms")


def _state(bridges: Bridges, entity: tuple[str, str]) -> Any:
    entity_id = er.async_get(bridges.hass).async_get_entity_id(entity[0], DOMAIN, entity[1])
    assert entity_id is not None, entity
    return bridges.hass.states.get(entity_id)


@pytest.fixture
async def relay(bridges: Bridges) -> Bridges:
    await bridges.online()
    await bridges.push(
        f"{CLOUD}/bridge/devices",
        [announced(RELAY, model="014G2479", category="relay", product_id="ypieax1h")],
    )
    return bridges


def test_dp_1_is_the_state_of_a_relay_only() -> None:
    for value in (True, False):
        relay = decode_device({"devId": "r1", "category": "kg", "dps": {"1": value}})
        assert relay.is_relay and relay.relay_on is value
    head = decode_device({"devId": "h1", "category": "wk", "dps": {"1": True}})
    assert not head.is_relay and head.relay_on is None


async def test_state_follows_the_relay(relay: Bridges) -> None:
    assert _state(relay, ON_OFF).state == "unknown"  # nothing read yet: never "off"
    await relay.push(f"{CLOUD}/{RELAY}", {"state": "ON"})
    assert _state(relay, ON_OFF).state == "on"
    await relay.push(f"{CLOUD}/{RELAY}", {"state": "OFF"})
    assert _state(relay, ON_OFF).state == "off"


async def test_offline_relay_is_unavailable_not_off(relay: Bridges) -> None:
    """Regression (real install, 2026-11-19): the cloud keeps the last state of an unreachable
    relay, which then read ``off``."""
    await relay.push(f"{CLOUD}/{RELAY}", {"state": "OFF"})
    await relay.push(f"{CLOUD}/{RELAY}/availability", "offline")
    assert _state(relay, ON_OFF).state == "unavailable"
    await relay.push(f"{CLOUD}/{RELAY}/availability", "online")
    assert _state(relay, ON_OFF).state == "off"
    await relay.push(f"{CLOUD}/bridge/devices", [])  # gone from the account
    assert _state(relay, ON_OFF).state == "unavailable"


async def test_only_linked_rooms_are_counted_even_while_the_relay_is_offline(
    relay: Bridges,
) -> None:
    """The linkage is a setting of the account, not a reading of the relay."""
    empty = _state(relay, LINKED)
    assert empty.state == "0" and empty.attributes["rooms"] == []
    rooms = [
        {"room_id": 1, "name": "A", "linked": True},
        {"room_id": 2, "name": "B", "linked": False},
        {"room_id": 3, "name": "C", "linked": True},
    ]
    await relay.push(f"{CLOUD}/bridge/relays", {RELAY: rooms})
    await relay.push(f"{CLOUD}/{RELAY}/availability", "offline")
    state = _state(relay, LINKED)
    assert state.state == "2" and state.attributes["rooms"] == ["A", "C"]


async def test_heat_demand_follows_the_coordinator(bridges: Bridges) -> None:
    demand = ("sensor", f"{bridges.entry.entry_id}_heat_demand_{ROOMS}")
    topic = f"{ROOMS}/bridge/heat_demand"
    await bridges.online()
    await bridges.push(topic, {"calling": True, "rooms_calling": ["salle-1"], "max_valve": 65})
    state = _state(bridges, demand)
    assert state.state == "65.0"
    assert state.attributes["calling"] is True and state.attributes["rooms_calling"] == ["salle-1"]
    await bridges.push(topic, {"calling": False, "rooms_calling": [], "max_valve": 0})
    assert _state(bridges, demand).state == "0.0"
    await bridges.push(f"{ROOMS}/bridge/state", "offline")
    assert _state(bridges, demand).state == "unavailable"
