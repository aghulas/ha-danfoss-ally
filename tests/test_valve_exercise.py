"""A demand the room coordinator proves to be a valve exercise is not shown as heat demand (§3.6).

Synthetic data only.
"""

from __future__ import annotations

import json
import time
from typing import Any

import pytest
from homeassistant.core import HomeAssistant

from custom_components.danfoss_ally_cloud import operations as ops
from custom_components.danfoss_ally_cloud.climate import DanfossRoomClimate
from custom_components.danfoss_ally_cloud.companion_adapter import build_companion_store
from custom_components.danfoss_ally_cloud.companion_rooms import CompanionRoomManager
from custom_components.danfoss_ally_cloud.const import DATA_COORDINATOR
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator

Z2M, CLOUD, COORD = "zigbee2mqtt", "danfoss2mqtt", "danfoss_rooms"
DEFINITION = {"vendor": "Danfoss", "model": "014G2461"}
OPEN = {"heat_required": True, "pi_heating_demand": 40, "running_state": "heat"}
SHUT = {"heat_required": False, "pi_heating_demand": 0, "running_state": "idle"}


class Bus:
    """Room ``r1`` (heads A, B) and ``r2`` (head C) of the coordinator; an isolated head D on
    Zigbee2MQTT; room ``g3`` (head E) on the cloud bridge."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.comp = MqttCompanionCoordinator(hass, (Z2M, CLOUD, COORD))
        for prefix in (Z2M, CLOUD, COORD):
            self.comp.process_mqtt_message(f"{prefix}/bridge/state", "online")
        self.push(
            f"{Z2M}/bridge/devices",
            [
                {"ieee_address": f"0x{n}", "friendly_name": n, "definition": DEFINITION}
                for n in "ABCD"
            ],
        )
        self.push(
            f"{CLOUD}/bridge/devices",
            [
                {
                    "ieee_address": "0xE",
                    "friendly_name": "E",
                    "definition": DEFINITION,
                    "danfoss": {"dev_id": "0xE", "category": "head"},
                }
            ],
        )
        self.push(
            f"{COORD}/bridge/rooms",
            [
                {"group_id": "r1", "name": "Room 1", "members": ["0xA", "0xB"]},
                {"group_id": "r2", "name": "Room 2", "members": ["0xC"]},
            ],
        )
        self.push(
            f"{CLOUD}/bridge/rooms", [{"group_id": "g3", "name": "Room 3", "members": ["0xE"]}]
        )
        for name in "ABCD":
            self.head(name, SHUT)
        self.push(f"{CLOUD}/E", SHUT)
        self.store = build_companion_store(self.comp, CompanionRoomManager(self.comp))

    def push(self, topic: str, payload: Any) -> None:
        self.comp.process_mqtt_message(topic, json.dumps(payload))

    def head(self, name: str, state: dict[str, Any]) -> None:
        self.push(f"{Z2M}/{name}", {"local_temperature": 10.5, **state})

    def verdict(
        self, room: str = "r1", heads: int = 1, *, prefix: str = COORD, **over: Any
    ) -> None:
        payload = {
            "calling": False,
            "rooms_calling": [],
            "rooms_discounted": [
                {"group_id": room, "name": room, "heads": heads, "reason": "adaptation_run"}
            ],
            "max_valve": 40.0,
            "ts": int(time.time()),
            "valid_for_s": 900,
            **over,
        }
        self.push(f"{prefix}/bridge/heat_demand", {k: v for k, v in payload.items() if v != "-"})

    def overview(self) -> tuple[dict[str, dict], dict]:
        payload = ops.overview_payload(self.store)
        return {r["id"]: r for h in payload["homes"] for r in h["rooms"]}, payload["totals"]

    def flags(self, room: str = "r1") -> tuple[bool, bool]:
        entry = self.overview()[0][room]
        return entry["heating"], entry["valve_exercise"]


DEMAND, EXERCISE = (True, False), (False, True)


async def test_proven_exercise_leaves_the_demand_and_the_totals(hass: HomeAssistant) -> None:
    bus = Bus(hass)
    bus.head("A", OPEN)
    bus.head("C", OPEN)
    bus.verdict("r1")
    # The coordinator says nothing of room 2: its demand is real.
    rooms, totals = bus.overview()
    assert (rooms["r1"]["heating"], rooms["r1"]["valve_exercise"]) == EXERCISE
    assert (rooms["r2"]["heating"], rooms["r2"]["valve_exercise"]) == DEMAND
    assert totals["heating"] == 1

    room = next(r for r in ops.rooms_payload(bus.store)["rooms"] if r["id"] == "r1")
    assert (room["heating"], room["valve_exercise"]) == EXERCISE
    heads = {h["device_id"]: h for h in room["heads"]}
    assert heads["0xA"]["heat_request"] is True and heads["0xA"]["valve_exercise"] is True
    assert heads["0xB"]["valve_exercise"] is False

    # The room thermostat carries it, for the recorder; it is a flag, not another demand.
    climate = DanfossRoomClimate(bus.store[DATA_COORDINATOR], "r1")
    assert climate.extra_state_attributes["valve_exercise"] is True
    bus.head("A", SHUT)
    assert bus.flags() == (False, False)
    assert climate.extra_state_attributes["valve_exercise"] is False


@pytest.mark.parametrize(
    "over",
    [
        {"rooms_calling": [{"group_id": "r1", "name": "Room 1", "valve": 40.0}]},  # both are true
        {"rooms_discounted": "-"},  # coordinator older than 0.16.0
        {"rooms_calling": "-"},
        {"rooms_calling": ["r1"]},
        {"rooms_discounted": []},
        {"rooms_discounted": [{"group_id": "r1", "heads": 1, "reason": "other"}]},
        {"rooms_discounted": [{"group_id": "r1", "reason": "adaptation_run"}]},
        {"ts": int(time.time()) - 5000},  # stale
        {"ts": "-"},
        {"valid_for_s": "-"},
    ],
)
async def test_demand_stays_shown_without_a_full_proof(
    hass: HomeAssistant, over: dict[str, Any]
) -> None:
    bus = Bus(hass)
    bus.head("A", OPEN)
    bus.verdict()
    assert bus.flags() == EXERCISE
    bus.verdict(**over)
    assert bus.flags() == DEMAND


async def test_demand_stays_shown_while_a_bridge_or_the_head_is_offline(
    hass: HomeAssistant,
) -> None:
    bus = Bus(hass)
    bus.head("A", OPEN)
    bus.verdict()
    for topic in (f"{COORD}/bridge/state", f"{Z2M}/bridge/state", f"{Z2M}/A/availability"):
        bus.comp.process_mqtt_message(topic, "offline")
        assert bus.flags() == DEMAND, topic
        bus.comp.process_mqtt_message(topic, "online")
        assert bus.flags() == EXERCISE, topic


async def test_second_demand_since_the_last_verdict_hides_nothing(hass: HomeAssistant) -> None:
    bus = Bus(hass)
    bus.head("A", OPEN)
    bus.verdict(heads=1)
    bus.head("B", OPEN)
    assert bus.flags() == DEMAND
    bus.verdict(heads=2)
    assert bus.flags() == EXERCISE


async def test_no_verdict_for_an_isolated_head_nor_a_cloud_room(hass: HomeAssistant) -> None:
    """A head's own "in progress" does not say that the room needs no heat."""
    bus = Bus(hass)
    bus.head("D", {**OPEN, "adaptation_run_status": "in_progress"})
    bus.push(f"{CLOUD}/E", {**OPEN, "adaptation_run_status": 1})
    bus.verdict("g3")  # the coordinator does not own that room
    bus.verdict("g3", prefix=CLOUD)
    assert bus.flags("0xD") == DEMAND
    assert bus.flags("g3") == DEMAND
    cloud_room = DanfossRoomClimate(bus.store[DATA_COORDINATOR], "g3")
    assert "valve_exercise" not in cloud_room.extra_state_attributes
