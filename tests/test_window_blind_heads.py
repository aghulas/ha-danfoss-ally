"""Heads that do not detect an open window: covered radiator, or detection off (§3.3, §3.6).

Synthetic data only.
"""

from __future__ import annotations

import json
from typing import Any

import pytest
from homeassistant.core import HomeAssistant

from custom_components.danfoss_ally_cloud import operations as ops
from custom_components.danfoss_ally_cloud.binary_sensor import DanfossWindow
from custom_components.danfoss_ally_cloud.companion_adapter import build_companion_store
from custom_components.danfoss_ally_cloud.companion_rooms import CompanionRoomManager
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator


@pytest.mark.parametrize("prefix", ["zigbee2mqtt", "danfoss2mqtt"])
async def test_covered_heads_are_told_apart(hass: HomeAssistant, prefix: str) -> None:
    comp = MqttCompanionCoordinator(hass, ("zigbee2mqtt", "danfoss2mqtt"))

    def push(topic: str, payload: Any) -> None:
        comp.process_mqtt_message(f"{prefix}/{topic}", json.dumps(payload))

    states = {"covered": {"radiator_covered": True}, "free": {"radiator_covered": False}}
    states |= {"unknown": {}, "alone": {"radiator_covered": True}}
    push(
        "bridge/devices",
        [
            {
                "ieee_address": dev,
                "friendly_name": dev,
                "definition": {"vendor": "Danfoss", "model": "014G2461"},
            }
            for dev in states
        ],
    )
    for dev, extra in states.items():
        push(dev, {"local_temperature": 19.0, "window_open": False, **extra})
    push(
        "bridge/rooms",
        [{"group_id": "g1", "name": "Room 1", "members": ["covered", "free", "unknown"]}],
    )
    store = build_companion_store(comp, CompanionRoomManager(comp))
    heads = {h["device_id"]: h for r in ops.rooms_payload(store)["rooms"] for h in r["heads"]}
    assert {d: heads[d]["radiator_covered"] for d in ("covered", "free", "unknown")} == {
        "covered": True,
        "free": False,
        "unknown": None,
    }
    overview = ops.overview_payload(store)
    rooms = {r["id"]: r for home in overview["homes"] for r in home["rooms"]}
    assert rooms["g1"]["window_blind"] == 1
    assert rooms["g1"]["window_open"] is False
    assert rooms["alone"]["window_blind"] == 1


@pytest.mark.parametrize("prefix", ["zigbee2mqtt", "danfoss2mqtt"])
@pytest.mark.parametrize(
    ("state", "expected", "blind"),
    [
        ({"window_open": True, "window_open_feature": True}, True, 0),
        ({"window_open": False, "window_open_feature": True}, False, 0),
        ({"window_open": False}, False, 0),  # detection unknown: as before
        ({"window_open": True}, True, 0),
        ({"window_open": False, "window_open_feature": False}, None, 1),
        ({"window_open": True, "window_open_feature": False}, None, 1),  # a leftover
        (
            {
                "window_open": True,
                "window_open_internal": "external_open",
                "window_open_feature": False,
            },
            True,
            1,
        ),
        # The head's own word alone is not enough: the bridge may hold an old one.
        (
            {
                "window_open": False,
                "window_open_internal": "external_open",
                "window_open_feature": False,
            },
            None,
            1,
        ),
        ({"window_open_internal": "external_open", "window_open_feature": False}, True, 1),
        ({"window_open": False, "radiator_covered": True}, None, 1),
        ({"window_open": True, "radiator_covered": True}, True, 1),
    ],
)
async def test_closed_is_said_only_when_proven(
    hass: HomeAssistant, prefix: str, state: dict[str, Any], expected: bool | None, blind: int
) -> None:
    comp = MqttCompanionCoordinator(hass, (prefix,))
    device = {
        "ieee_address": "h1",
        "friendly_name": "h1",
        "definition": {"vendor": "Danfoss", "model": "014G2461"},
    }
    comp.process_mqtt_message(f"{prefix}/bridge/devices", json.dumps([device]))
    comp.process_mqtt_message(f"{prefix}/h1", json.dumps({"local_temperature": 19.0, **state}))
    store = build_companion_store(comp, CompanionRoomManager(comp))
    assert DanfossWindow(store["coordinator"], "h1").is_on is expected

    (room,) = [r for home in ops.overview_payload(store)["homes"] for r in home["rooms"]]
    assert (room["window_open"], room["window_blind"]) == (bool(expected), blind)
    rooms = json.dumps([{"group_id": "g1", "name": "Room 1", "members": ["h1"]}])
    comp.process_mqtt_message(f"{prefix}/bridge/rooms", rooms)
    (room,) = ops.rooms_payload(store)["rooms"]
    assert room["heads"][0]["window_open"] is expected
    (room,) = [r for home in ops.overview_payload(store)["homes"] for r in home["rooms"]]
    assert (room["window_open"], room["window_blind"]) == (bool(expected), blind)
