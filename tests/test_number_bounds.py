"""Numbers of a head: the upper and lower bounds of its setpoint.

Which bounds exist for a grouped head: ``test_companion_lower_bound``.
"""

from __future__ import annotations

from typing import Any

import pytest
from homeassistant.const import EntityCategory
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from custom_components.danfoss_ally_cloud.const import DOMAIN
from custom_components.danfoss_ally_cloud.number import HEAD_BOUNDS, DanfossHeadBound

from .common import CLOUD, Z2M, Bridges, announced

HEAD = "dev-1"
UPPER = next(d for d in HEAD_BOUNDS if d.bound == "upper")
LOWER = next(d for d in HEAD_BOUNDS if d.bound == "lower")
MAX, MIN = "max_heat_setpoint_limit", "min_heat_setpoint_limit"


def _entity_id(bridges: Bridges, bound: str, dev_id: str = HEAD) -> str | None:
    return er.async_get(bridges.hass).async_get_entity_id(
        "number", DOMAIN, f"{dev_id}_{bound}_bound"
    )


def _state(bridges: Bridges, bound: str) -> Any:
    entity_id = _entity_id(bridges, bound)
    assert entity_id is not None, bound
    return bridges.hass.states.get(entity_id)


async def _set(bridges: Bridges, bound: str, value: float) -> None:
    await bridges.hass.services.async_call(
        "number",
        "set_value",
        {"entity_id": _entity_id(bridges, bound), "value": value},
        blocking=True,
    )


@pytest.fixture
async def z2m(bridges: Bridges) -> Bridges:
    await bridges.online()
    await bridges.push(f"{Z2M}/bridge/devices", [announced(HEAD, prefix=Z2M)])
    await bridges.push(f"{Z2M}/{HEAD}", {MAX: 28.0, MIN: 6.5})
    return bridges


async def test_bounds_show_the_head_s_values_and_their_range(z2m: Bridges) -> None:
    upper, lower = _state(z2m, "upper"), _state(z2m, "lower")
    assert (upper.state, upper.attributes["min"], upper.attributes["max"]) == ("28.0", 20.0, 35.0)
    assert (lower.state, lower.attributes["min"], lower.attributes["max"]) == ("6.5", 5.0, 20.0)
    for state in (upper, lower):
        assert state.attributes["write_path"] == "mqtt_companion"
        assert state.attributes["write_scope"] == "head"
        registered = er.async_get(z2m.hass).async_get(state.entity_id)
        assert registered is not None and registered.entity_category is EntityCategory.CONFIG


@pytest.mark.parametrize(
    ("bound", "asked", "key", "sent"),
    [("upper", 34.5, MAX, 34.5), ("upper", 30.2, MAX, 30.0), ("lower", 5.5, MIN, 5.5)],
)
async def test_write_goes_to_the_bridge_and_shows_what_it_publishes(
    z2m: Bridges, bound: str, asked: float, key: str, sent: float
) -> None:
    before = _state(z2m, bound).state
    await _set(z2m, bound, asked)
    assert z2m.sent() == [(f"{Z2M}/{HEAD}/set", {key: sent})]
    assert _state(z2m, bound).state == before
    await z2m.push(f"{Z2M}/{HEAD}", {key: sent})
    assert _state(z2m, bound).state == str(sent)


@pytest.mark.parametrize(
    ("desc", "value", "match"),
    [
        (UPPER, 19.5, "out of range"),
        (UPPER, 36.0, "out of range"),
        (LOWER, 4.5, "out of range"),
        (LOWER, 20.5, "out of range"),
        (UPPER, "abc", "non-numeric"),
    ],
)
async def test_wrong_value_is_refused_before_sending(
    z2m: Bridges, desc: Any, value: Any, match: str
) -> None:
    with pytest.raises(HomeAssistantError, match=match):
        await DanfossHeadBound(z2m.view, HEAD, desc).async_set_native_value(value)
    assert z2m.sent() == []


async def test_bound_without_a_route_is_unavailable_and_refused(bridges: Bridges) -> None:
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced(HEAD, set_keys=[])])
    await bridges.push(f"{CLOUD}/{HEAD}", {MAX: 28.0, MIN: 6.5})
    for desc, value in ((UPPER, 30.0), (LOWER, 7.0)):
        assert _state(bridges, desc.bound).state == "unavailable"
        bound = DanfossHeadBound(bridges.view, HEAD, desc)
        assert bound.extra_state_attributes == {"write_path": "none"}
        with pytest.raises(HomeAssistantError, match="unavailable"):
            await bound.async_set_native_value(value)
    assert bridges.sent() == []


async def test_bound_unavailable_while_the_head_is_offline_or_gone(z2m: Bridges) -> None:
    await z2m.push(f"{Z2M}/{HEAD}/availability", "offline")
    assert _state(z2m, "upper").state == "unavailable"
    await z2m.push(f"{Z2M}/bridge/devices", [])
    bound = DanfossHeadBound(z2m.view, HEAD, UPPER)
    assert bound.native_value is None and bound.available is False
    with pytest.raises(HomeAssistantError, match="unavailable"):
        await bound.async_set_native_value(30.0)
    assert z2m.sent() == []


async def test_refused_command_is_reported(z2m: Bridges, monkeypatch: pytest.MonkeyPatch) -> None:
    async def refuse(*_args: Any, **_kw: Any) -> None:
        raise ValueError("synthetic")

    monkeypatch.setattr(z2m.companion, "async_send_device_set", refuse)
    with pytest.raises(HomeAssistantError, match="synthetic"):
        await _set(z2m, "upper", 30.0)


async def test_no_bound_for_a_relay_nor_a_head_of_another_brand(bridges: Bridges) -> None:
    popp = announced("popp-1", prefix=Z2M)
    popp["definition"] = {"vendor": "Popp", "model": "701721"}
    await bridges.push(
        f"{Z2M}/bridge/devices", [announced("relay-1", prefix=Z2M, model="014G2479"), popp]
    )
    assert set(bridges.view.data) == {"relay-1", "popp-1"}
    for dev_id in ("relay-1", "popp-1"):
        assert _entity_id(bridges, "upper", dev_id) is None
        assert _entity_id(bridges, "lower", dev_id) is None
