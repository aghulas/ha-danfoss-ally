"""Operations shared by the actions and the WebSocket commands: rooms, schedule writes, jobs.

The schedule requests answered by a bridge (reply, cache, errors) are in
``test_companion_bridge_rpc.py`` and ``test_companion_room_coordinator.py``.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.danfoss_ally_cloud import operations as ops
from custom_components.danfoss_ally_cloud.companion_rooms import CompanionRoomConfig
from custom_components.danfoss_ally_cloud.const import DATA_JOBS

from .common import CLOUD, Z2M, Bridges, announced

_ROOM = {"type": "room", "id": "room-1"}  # held here: two Zigbee2MQTT heads
_CLOUD_ROOM = {"type": "room", "id": "g1"}  # published by the cloud bridge
_ONE_SLOT = {"mon": [{"start": "08:30", "end": "17:30"}]}


@pytest.fixture
async def house(bridges: Bridges) -> Bridges:
    """``room-1`` (heads a and b), ``g1`` (head c) and the head d in no room."""
    await bridges.online(Z2M, CLOUD)
    await bridges.push(
        f"{Z2M}/bridge/devices", [announced(dev_id, prefix=Z2M) for dev_id in ("a", "b")]
    )
    await bridges.push(
        f"{CLOUD}/bridge/devices", [announced("c", home_id="h1"), announced("d", home_id="h1")]
    )
    await bridges.push(
        f"{CLOUD}/bridge/rooms",
        [
            {
                "group_id": "g1",
                "name": "Room 2",
                "home_id": "h1",
                "pid": "03wvrwpv",
                "members": ["c"],
            }
        ],
    )
    bridges.store["room_manager"].add_virtual_room(
        CompanionRoomConfig(room_id="room-1", name="Room 1", head_ids=["a", "b"])
    )
    return bridges


@pytest.fixture
def no_timer(monkeypatch: pytest.MonkeyPatch) -> None:
    """Leave out the deferred verification (a five-minute timer)."""
    monkeypatch.setattr(ops, "_defer_verification", lambda *_a: None)


def _statuses(job: dict[str, Any]) -> dict[str, str]:
    return {h["device_id"]: h["status"] for h in job["heads"]}


# --- Reading ------------------------------------------------------------------------------------


async def test_room_payload_carries_the_room_and_its_heads(house: Bridges) -> None:
    await house.push(
        f"{CLOUD}/c",
        {
            "local_temperature": 20.4,
            "occupied_heating_setpoint": 21.0,
            "running_state": "heat",
            "battery": 90,
            "pi_heating_demand": 30,
            "window_open": False,
            "window_open_feature": True,
            "keypad_lockout": "unlock",
            "heat_required": True,
            "programming_operation_mode": "setpoint",
            "danfoss": {"mode": "at_home", "setpoints": {"comfort": 21.0, "setback": 14.0}},
        },
    )
    room = next(r for r in ops.rooms_payload(house.store)["rooms"] if r["id"] == "g1")
    assert room["name"] == "Room 2" and room["product_id"] == "03wvrwpv"
    assert room["comfort"] == 21.0 and room["setback"] == 14.0
    assert room["temperature"] == 20.4 and room["setpoint"] == 21.0
    assert room["mode"] == "at_home"
    assert room["heating"] is True and room["online"] is True
    assert room["writable"] is True  # a product verified on real hardware
    assert house.hass.states.get(room["climate_entity_id"]) is not None

    (head,) = room["heads"]
    assert head["device_id"] == "c" and head["room_id"] == "g1"
    assert head["battery"] == 90.0 and head["valve_opening"] == 30
    assert head["window_open"] is False and head["window_detection"] is True
    assert head["child_lock"] is False and head["heat_request"] is True
    assert head["faults"] == []
    # Said to follow its schedule while the head itself says it does not.
    assert head["inconsistent"] is True


async def test_get_room_gives_the_room_and_what_was_written_to_it(
    house: Bridges, no_timer: None
) -> None:
    empty = await ops.get_room(house.store, _ROOM)
    assert empty["room"]["id"] == "room-1" and not any(empty["schedule"]["days"].values())

    await ops.set_schedule(house.hass, house.store, _ROOM, _ONE_SLOT)
    got = await ops.get_room(house.store, _ROOM)
    assert {h["device_id"] for h in got["room"]["heads"]} == {"a", "b"}
    assert got["schedule"]["days"]["mon"] == _ONE_SLOT["mon"]
    assert got["schedule"]["name"] == "Room 1" and got["schedule"]["source"] == "companion"


async def test_schedule_written_with_full_day_names_is_read_with_the_short_ones(
    house: Bridges,
) -> None:
    await house.store["room_manager"].async_set_room_schedule(
        "room-1", {"Monday": _ONE_SLOT["mon"]}
    )
    schedule = await ops.get_schedule(house.store, _ROOM)
    assert schedule["days"]["mon"] == _ONE_SLOT["mon"] and "Monday" not in schedule["days"]


@pytest.mark.parametrize("target", [{"type": "device", "id": "a"}, {"type": "room", "id": "nope"}])
async def test_reading_what_is_not_a_room_is_refused(house: Bridges, target: dict) -> None:
    for read in (ops.get_room, ops.get_schedule):
        with pytest.raises(ops.OperationError) as err:
            await read(house.store, target)
        assert err.value.code == "unknown_room"


def test_validate_payload() -> None:
    good = ops.validate_payload(_ONE_SLOT)
    assert good["valid"] is True and good["errors"] == []
    assert good["transitions"]["mon"] == 2
    out = ops.validate_payload({"mon": [{"start": "17:30", "end": "08:30"}]})
    assert out["valid"] is False and out["errors"][0]["code"] == "empty_or_reversed"


# --- Schedule writes ----------------------------------------------------------------------------


async def test_set_schedule_sends_to_each_head_and_creates_a_job(
    house: Bridges, no_timer: None
) -> None:
    job = await ops.set_schedule(house.hass, house.store, _ROOM, _ONE_SLOT)
    assert job["kind"] == "set_schedule" and job["status"] == "sent"
    assert _statuses(job) == {"a": "pending", "b": "pending"}
    assert [topic for topic, _ in house.sent()] == [f"{Z2M}/a/set", f"{Z2M}/b/set"]
    week = house.sent()[0][1]["weekly_schedule"]
    assert week["dayofweek"] == ["monday"]
    assert [t["transition_time"] for t in week["transitions"]] == [0, 8 * 60 + 30, 17 * 60 + 30]


@pytest.mark.parametrize(
    ("target", "days", "code"),
    [
        (_ROOM, {"mon": [{"start": "17:30", "end": "08:30"}]}, "empty_or_reversed"),
        ({"type": "device", "id": "a"}, _ONE_SLOT, "grouped_device"),
        ({"type": "device", "id": "d"}, _ONE_SLOT, "unknown_room"),
        ({"type": "room", "id": "nope"}, _ONE_SLOT, "unknown_room"),
    ],
)
async def test_refused_schedule_sends_nothing(
    house: Bridges, target: dict, days: dict, code: str
) -> None:
    with pytest.raises(ops.OperationError) as err:
        await ops.set_schedule(house.hass, house.store, target, days)
    assert err.value.code == code
    assert house.sent() == [] and house.store[DATA_JOBS].recent() == []


async def test_invalid_day_is_named_in_the_error(house: Bridges) -> None:
    days = {**_ONE_SLOT, "tue": [{"start": "10:00", "end": "09:00"}]}
    with pytest.raises(ops.OperationError) as err:
        await ops.set_schedule(house.hass, house.store, _ROOM, days)
    assert err.value.day == "tue" and [e["day"] for e in err.value.errors or []] == ["tue"]


async def test_room_with_a_head_that_takes_no_schedule_is_refused_whole(house: Bridges) -> None:
    """A cloud-bridge head ignores ``weekly_schedule``: the other head is not written either."""
    house.store["room_manager"].add_virtual_room(
        CompanionRoomConfig(room_id="mixed", name="Mixed", head_ids=["a", "d"])
    )
    with pytest.raises(ops.OperationError) as err:
        await ops.set_schedule(house.hass, house.store, {"type": "room", "id": "mixed"}, _ONE_SLOT)
    assert err.value.code == "schedule_companion_unsupported"
    assert house.sent() == []


async def test_restore_sends_the_recorded_schedule_again(house: Bridges, no_timer: None) -> None:
    await ops.set_schedule(house.hass, house.store, _ROOM, _ONE_SLOT)
    written = house.sent()
    house.published.reset_mock()
    job = await ops.restore_schedule(house.hass, house.store, _ROOM)
    assert job["kind"] == "restore" and _statuses(job) == {"a": "pending", "b": "pending"}
    assert house.sent() == written


@pytest.mark.parametrize(
    ("target", "code"),
    [
        ({"type": "device", "id": "d"}, "isolated_restore_unproven"),
        ({"type": "device", "id": "a"}, "grouped_device"),
        (_ROOM, "no_schedule_recorded"),
    ],
)
async def test_refused_restore_sends_nothing(house: Bridges, target: dict, code: str) -> None:
    with pytest.raises(ops.OperationError) as err:
        await ops.restore_schedule(house.hass, house.store, target)
    assert err.value.code == code
    assert house.sent() == []


async def test_cloud_room_behind_a_stopped_bridge_is_refused(house: Bridges) -> None:
    await house.push(f"{CLOUD}/bridge/state", "offline")
    for write in (
        ops.set_schedule(house.hass, house.store, _CLOUD_ROOM, _ONE_SLOT),
        ops.restore_schedule(house.hass, house.store, _CLOUD_ROOM),
    ):
        with pytest.raises(ops.OperationError) as err:
            await write
        assert err.value.code == "bridge_offline"
    assert house.sent() == []


# --- Deferred verification ----------------------------------------------------------------------


async def test_restore_is_verified_on_what_each_head_reports(house: Bridges) -> None:
    """``applied`` needs the head's own schedule bit; a silent or gone head is unreachable."""
    await house.push(f"{Z2M}/a", {"programming_operation_mode": "schedule"})
    await house.push(f"{Z2M}/b", {"programming_operation_mode": "setpoint"})
    await house.push(f"{CLOUD}/c", {"programming_operation_mode": "schedule"})
    await house.push(f"{CLOUD}/c/availability", "offline")
    jobs = house.store[DATA_JOBS]
    job = jobs.create("restore", _ROOM, ["a", "b", "c", "gone"])
    await ops.verify_job(house.store, job)
    assert _statuses(job.to_dict()) == {
        "a": "applied",
        "b": "mismatch",
        "c": "unreachable",
        "gone": "unreachable",
    }
    assert job.status == "partial"


async def test_written_schedule_is_never_claimed_applied(house: Bridges) -> None:
    """Five minutes after the write, by the timer: no bridge reads a head's week back."""
    job = await ops.set_schedule(house.hass, house.store, _ROOM, _ONE_SLOT)
    async_fire_time_changed(
        house.hass, dt_util.utcnow() + timedelta(seconds=ops.VERIFY_DELAY + 1), fire_all=True
    )
    await house.hass.async_block_till_done()
    verified = house.store[DATA_JOBS].get(job["job_id"]).to_dict()
    assert verified["status"] == "unverified"
    assert _statuses(verified) == {"a": "unverified", "b": "unverified"}
    assert verified["heads"][0]["detail"]


async def test_failing_verification_stays_silent(house: Bridges) -> None:
    await ops.set_schedule(house.hass, house.store, _ROOM, _ONE_SLOT)
    with patch.object(ops, "verify_job", AsyncMock(side_effect=RuntimeError("boom"))) as verify:
        async_fire_time_changed(
            house.hass, dt_util.utcnow() + timedelta(seconds=ops.VERIFY_DELAY + 1), fire_all=True
        )
        await house.hass.async_block_till_done()  # a raised error would fail the test
    verify.assert_awaited_once()


# --- Administrators -----------------------------------------------------------------------------


async def test_ensure_admin(hass: HomeAssistant, hass_admin_user, hass_read_only_user) -> None:
    await ops.ensure_admin(hass, hass_admin_user.id)
    await ops.ensure_admin(hass, None)  # an automation
    for user_id in (hass_read_only_user.id, "unknown-user"):
        with pytest.raises(ops.OperationError) as err:
            await ops.ensure_admin(hass, user_id)
        assert err.value.code == "not_admin"
