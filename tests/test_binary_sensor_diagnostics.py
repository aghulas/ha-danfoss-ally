"""Diagnostic entities of a head the cloud bridge serves: heat request and battery."""

from __future__ import annotations

from typing import Any

import pytest
from homeassistant.const import EntityCategory
from homeassistant.helpers import entity_registry as er

from custom_components.danfoss_ally_cloud.const import DOMAIN

from .common import CLOUD, Bridges, announced

HEAD = "dev-1"
HEAT = ("binary_sensor", f"{HEAD}_heat_required")
WINDOW = ("binary_sensor", f"{HEAD}_window")
BATTERY = ("sensor", f"{HEAD}_battery")


def _state(bridges: Bridges, entity: tuple[str, str]) -> str:
    entity_id = er.async_get(bridges.hass).async_get_entity_id(entity[0], DOMAIN, entity[1])
    assert entity_id is not None, entity
    state = bridges.hass.states.get(entity_id)
    assert state is not None
    return state.state


@pytest.fixture
async def head(bridges: Bridges) -> Bridges:
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced(HEAD)])
    return bridges


async def test_readings_are_unknown_until_the_bridge_gives_them(head: Bridges) -> None:
    assert [_state(head, e) for e in (HEAT, WINDOW, BATTERY)] == ["unknown"] * 3


@pytest.mark.parametrize(("asked", "shown"), [(True, "on"), (False, "off")])
async def test_heat_request_follows_the_head(head: Bridges, asked: bool, shown: str) -> None:
    await head.push(f"{CLOUD}/{HEAD}", {"heat_required": asked, "battery": 64})
    assert _state(head, HEAT) == shown
    assert float(_state(head, BATTERY)) == 64


async def test_unavailable_while_the_head_is_offline(head: Bridges) -> None:
    reading: dict[str, Any] = {
        "heat_required": True,
        "battery": 64,
        "window_open": False,
        "window_open_feature": True,
    }
    await head.push(f"{CLOUD}/{HEAD}", reading)
    assert _state(head, WINDOW) == "off"
    await head.push(f"{CLOUD}/{HEAD}/availability", "offline")
    assert [_state(head, e) for e in (HEAT, WINDOW, BATTERY)] == ["unavailable"] * 3


async def test_heat_request_and_battery_are_diagnostic(head: Bridges) -> None:
    registry = er.async_get(head.hass)
    for domain, unique_id in (HEAT, BATTERY):
        registered = registry.async_get(registry.async_get_entity_id(domain, DOMAIN, unique_id))
        assert registered.entity_category is EntityCategory.DIAGNOSTIC


async def test_a_relay_has_none_of_them(bridges: Bridges) -> None:
    relay = announced("relay-1", model="014G2479", category="relay", product_id="ypieax1h")
    await bridges.push(f"{CLOUD}/bridge/devices", [relay])
    assert bridges.view.data["relay-1"].is_relay
    registry = er.async_get(bridges.hass)
    for domain, key in (
        ("binary_sensor", "heat_required"),
        ("binary_sensor", "window"),
        ("sensor", "battery"),
    ):
        assert registry.async_get_entity_id(domain, DOMAIN, f"relay-1_{key}") is None
