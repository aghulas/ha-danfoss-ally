"""Switches of a head and of a coordinator room, and the mode select of that room."""

from __future__ import annotations

import json
from typing import Any

import pytest
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from custom_components.danfoss_ally_cloud.const import DOMAIN
from custom_components.danfoss_ally_cloud.select import DanfossRoomCoordinatorModeSelect
from custom_components.danfoss_ally_cloud.switch import (
    ROOM_COORDINATOR_SWITCHES,
    SWITCHES,
    DanfossRoomCoordinatorSwitch,
    DanfossSwitch,
)

from .common import CLOUD, ROOMS, Z2M, Bridges, announced

HEAD = "dev-1"
ROOM = "salle-1"
LOCK = next(d for d in SWITCHES if d.key == "child_lock")
WINDOW = next(d for d in SWITCHES if d.key == "window_detection")


def _entity_id(bridges: Bridges, unique_id: str, domain: str = "switch") -> str | None:
    return er.async_get(bridges.hass).async_get_entity_id(domain, DOMAIN, unique_id)


def _state(bridges: Bridges, unique_id: str, domain: str = "switch") -> Any:
    entity_id = _entity_id(bridges, unique_id, domain)
    assert entity_id is not None, unique_id
    return bridges.hass.states.get(entity_id)


async def _turn(bridges: Bridges, unique_id: str, service: str) -> None:
    await bridges.hass.services.async_call(
        "switch", service, {"entity_id": _entity_id(bridges, unique_id)}, blocking=True
    )


def _answer(bridges: Bridges, **reply: Any) -> None:
    """Make the bridges answer every request with ``reply`` (accepted by default)."""

    async def publish(_hass: Any, topic: str, payload: str, **_kw: Any) -> None:
        if "/bridge/request/" in topic:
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


# --- settings of a head --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("unique_id", "key", "on", "off"),
    [
        (f"{HEAD}_child_lock", "keypad_lockout", "lock", "unlock"),
        (f"{HEAD}_window_detection", "window_open_feature", True, False),
    ],
)
async def test_head_switch_writes_to_its_bridge_and_shows_what_it_publishes(
    bridges: Bridges, unique_id: str, key: str, on: Any, off: Any
) -> None:
    await bridges.online()
    await bridges.push(f"{Z2M}/bridge/devices", [announced(HEAD, prefix=Z2M)])
    assert _state(bridges, unique_id).state == "unknown"  # nothing read yet
    await bridges.push(f"{Z2M}/{HEAD}", {key: off})
    state = _state(bridges, unique_id)
    assert state.state == "off"
    assert state.attributes["write_path"] == "mqtt_companion"
    assert state.attributes["write_scope"] == "head"
    assert state.attributes["mqtt_bridge"] == Z2M

    await _turn(bridges, unique_id, "turn_on")
    assert bridges.sent() == [(f"{Z2M}/{HEAD}/set", {key: on})]
    assert _state(bridges, unique_id).state == "off"  # not the value asked for
    await bridges.push(f"{Z2M}/{HEAD}", {key: on})
    assert _state(bridges, unique_id).state == "on"

    await _turn(bridges, unique_id, "turn_off")
    assert bridges.sent()[-1] == (f"{Z2M}/{HEAD}/set", {key: off})


async def test_cloud_head_switch_follows_the_keys_its_bridge_advertises(bridges: Bridges) -> None:
    await bridges.online()
    await bridges.push(
        f"{CLOUD}/bridge/devices", [announced(HEAD, set_keys=["window_open_feature"])]
    )
    await bridges.push(f"{CLOUD}/{HEAD}", {"keypad_lockout": "lock", "window_open_feature": True})
    assert _state(bridges, f"{HEAD}_window_detection").state == "on"
    assert _state(bridges, f"{HEAD}_child_lock").state == "unavailable"

    # Called past Home Assistant's own guard: still nothing is sent.
    lock = DanfossSwitch(bridges.view, HEAD, LOCK)
    assert lock.extra_state_attributes == {"write_path": "none"}
    await lock.async_turn_off()
    assert bridges.sent() == []


async def test_grouped_cloud_head_switch_says_that_the_whole_room_takes_it(
    bridges: Bridges,
) -> None:
    await bridges.online()
    await bridges.push(
        f"{CLOUD}/bridge/devices",
        [announced(h, set_keys=["keypad_lockout"]) for h in (HEAD, "dev-2")],
    )
    await bridges.push(
        f"{CLOUD}/bridge/rooms", [{"group_id": "77", "name": "Salle", "members": [HEAD, "dev-2"]}]
    )
    attrs = DanfossSwitch(bridges.view, HEAD, LOCK).extra_state_attributes
    assert attrs == {
        "write_path": "mqtt_companion",
        "write_scope": "room",
        "mqtt_bridge": CLOUD,
        "room_head_count": 2,
    }


async def test_head_switch_unavailable_while_the_head_is_offline(bridges: Bridges) -> None:
    await bridges.online()
    await bridges.push(f"{Z2M}/bridge/devices", [announced(HEAD, prefix=Z2M)])
    await bridges.push(f"{Z2M}/{HEAD}", {"keypad_lockout": "lock"})
    assert _state(bridges, f"{HEAD}_child_lock").state == "on"
    await bridges.push(f"{Z2M}/{HEAD}/availability", "offline")
    assert _state(bridges, f"{HEAD}_child_lock").state == "unavailable"


async def test_head_switch_of_a_device_that_left_sends_nothing(bridges: Bridges) -> None:
    switch = DanfossSwitch(bridges.view, "absent", WINDOW)
    assert switch.is_on is None and switch.available is False
    await switch.async_turn_on()
    assert bridges.sent() == []


async def test_head_switch_reports_a_refused_command(
    bridges: Bridges, monkeypatch: pytest.MonkeyPatch
) -> None:
    await bridges.online()
    await bridges.push(f"{Z2M}/bridge/devices", [announced(HEAD, prefix=Z2M)])

    async def refuse(*_args: Any, **_kw: Any) -> None:
        raise ValueError("synthetic")

    monkeypatch.setattr(bridges.companion, "async_send_device_set", refuse)
    with pytest.raises(HomeAssistantError, match="synthetic"):
        await _turn(bridges, f"{HEAD}_child_lock", "turn_on")


async def test_no_switch_for_a_relay_nor_a_head_of_another_brand(bridges: Bridges) -> None:
    popp = announced("popp-1", prefix=Z2M)
    popp["definition"] = {"vendor": "Popp", "model": "701721"}
    await bridges.push(
        f"{Z2M}/bridge/devices", [announced("relay-1", prefix=Z2M, model="014G2479"), popp]
    )
    assert set(bridges.view.data) == {"relay-1", "popp-1"}
    for dev_id in ("relay-1", "popp-1"):
        assert _entity_id(bridges, f"{dev_id}_child_lock") is None
        assert _entity_id(bridges, f"{dev_id}_window_detection") is None


# --- room driven by a room coordinator -----------------------------------------------------------


def _room(**kw: Any) -> dict[str, Any]:
    return {"group_id": ROOM, "name": "Salle 1", "members": [HEAD, "dev-2"], **kw}


@pytest.fixture
async def room(bridges: Bridges) -> Bridges:
    """A coordinator room of two Zigbee2MQTT heads."""
    await bridges.online()
    await bridges.push(f"{Z2M}/bridge/devices", [announced(h, prefix=Z2M) for h in (HEAD, "dev-2")])
    await bridges.push(
        f"{ROOMS}/bridge/rooms", [_room(desired={"preheat": False, "mode": "schedule"})]
    )
    return bridges


@pytest.mark.parametrize("setting", ["preheat", "child_lock", "window_detection"])
async def test_room_switch_asks_the_coordinator(room: Bridges, setting: str) -> None:
    _answer(room)
    await _turn(room, f"{ROOM}_room_{setting}", "turn_on")
    await _turn(room, f"{ROOM}_room_{setting}", "turn_off")
    topic = f"{ROOMS}/bridge/request/room/set-settings"
    assert _requests(room) == [
        (topic, {"room_id": ROOM, setting: True}),
        (topic, {"room_id": ROOM, setting: False}),
    ]


async def test_room_switch_shows_the_coordinator_s_value_only(room: Bridges) -> None:
    _answer(room)
    await _turn(room, f"{ROOM}_room_preheat", "turn_on")
    assert _state(room, f"{ROOM}_room_preheat").state == "off"
    await room.push(f"{ROOMS}/bridge/rooms", [_room(desired={"preheat": True})])
    assert _state(room, f"{ROOM}_room_preheat").state == "on"


async def test_room_switch_unknown_while_its_heads_disagree(room: Bridges) -> None:
    await room.push(f"{Z2M}/{HEAD}", {"keypad_lockout": "lock"})
    assert _state(room, f"{ROOM}_room_child_lock").state == "on"  # the only head that says
    await room.push(f"{Z2M}/dev-2", {"keypad_lockout": "unlock"})
    assert _state(room, f"{ROOM}_room_child_lock").state == "unknown"


async def test_room_controls_report_a_refusal(room: Bridges) -> None:
    _answer(room, status="closed", error="room is not armed")
    with pytest.raises(HomeAssistantError, match="not armed"):
        await _turn(room, f"{ROOM}_room_preheat", "turn_on")
    with pytest.raises(HomeAssistantError, match="not armed"):
        await DanfossRoomCoordinatorModeSelect(room.view, ROOM).async_select_option("pause")
    assert _state(room, f"{ROOM}_room_preheat").state == "off"
    assert _state(room, f"{ROOM}_room_mode", "select").state == "schedule"


async def test_room_controls_unavailable_while_the_coordinator_is_offline(room: Bridges) -> None:
    await room.push(f"{ROOMS}/bridge/state", "offline")
    assert _state(room, f"{ROOM}_room_preheat").state == "unavailable"
    assert _state(room, f"{ROOM}_room_mode", "select").state == "unavailable"


async def test_room_controls_unavailable_while_every_head_is_offline(room: Bridges) -> None:
    for dev_id in (HEAD, "dev-2"):
        await room.push(f"{Z2M}/{dev_id}/availability", "offline")
    assert _state(room, f"{ROOM}_room_preheat").state == "unavailable"
    assert _state(room, f"{ROOM}_room_mode", "select").state == "unavailable"


async def test_room_controls_go_with_the_room_and_come_back(room: Bridges) -> None:
    controls = [("switch", f"{ROOM}_{d.key}") for d in ROOM_COORDINATOR_SWITCHES]
    controls.append(("select", f"{ROOM}_room_mode"))
    assert all(_entity_id(room, uid, domain) for domain, uid in controls)
    await room.push(f"{ROOMS}/bridge/rooms", [])
    assert not any(_entity_id(room, uid, domain) for domain, uid in controls)
    assert _entity_id(room, f"{HEAD}_child_lock") is not None  # the heads are still there
    await room.push(f"{ROOMS}/bridge/rooms", [_room()])
    assert all(_entity_id(room, uid, domain) for domain, uid in controls)


async def test_room_of_the_cloud_bridge_has_no_room_controls(bridges: Bridges) -> None:
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced(HEAD)])
    await bridges.push(f"{CLOUD}/bridge/rooms", [{"group_id": "77", "members": [HEAD]}])
    assert "77" in bridges.view.rooms
    assert _entity_id(bridges, "77_room_mode", "select") is None
    for desc in ROOM_COORDINATOR_SWITCHES:
        assert _entity_id(bridges, f"77_{desc.key}") is None
        with pytest.raises(HomeAssistantError, match="unavailable for this room"):
            await DanfossRoomCoordinatorSwitch(bridges.view, "77", desc).async_turn_on()
    with pytest.raises(HomeAssistantError, match="unavailable for this room"):
        await DanfossRoomCoordinatorModeSelect(bridges.view, "77").async_select_option("manual")
    assert bridges.sent() == []


async def test_mode_select_asks_the_coordinator(room: Bridges) -> None:
    _answer(room)
    entity_id = _entity_id(room, f"{ROOM}_room_mode", "select")
    await room.hass.services.async_call(
        "select", "select_option", {"entity_id": entity_id, "option": "manual"}, blocking=True
    )
    assert _requests(room) == [
        (f"{ROOMS}/bridge/request/room/set-mode", {"room_id": ROOM, "mode": "manual"})
    ]
    assert _state(room, f"{ROOM}_room_mode", "select").state == "schedule"
    await room.push(f"{ROOMS}/bridge/rooms", [_room(desired={"mode": "manual"})])
    assert _state(room, f"{ROOM}_room_mode", "select").state == "manual"


async def test_mode_select_refuses_an_unknown_mode(room: Bridges) -> None:
    select = DanfossRoomCoordinatorModeSelect(room.view, ROOM)
    with pytest.raises(HomeAssistantError, match="unknown room mode"):
        await select.async_select_option("boost")
    assert room.sent() == []


@pytest.mark.parametrize(
    ("published", "shown"),
    [({"mode": "PAUSE"}, "pause"), ({"mode": "auto"}, "schedule"), ({"mode": "odd"}, "unknown")],
)
async def test_mode_select_reads_the_room_s_mode(
    room: Bridges, published: dict[str, Any], shown: str
) -> None:
    await room.push(f"{ROOMS}/bridge/rooms", [_room(**published)])
    assert _state(room, f"{ROOM}_room_mode", "select").state == shown
