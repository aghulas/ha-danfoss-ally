"""Heads in covered-radiator mode, which do not detect an open window (contract §3.3, §3.6).

Synthetic data only.
"""

from __future__ import annotations

import json
from typing import Any

import pytest
from homeassistant.core import HomeAssistant

from custom_components.danfoss_ally_cloud import operations as ops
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
