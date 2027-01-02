"""Operations shared between the actions (services) and the WebSocket commands.

One implementation per operation (contract §5.3): rooms (with head states), schedule read / write,
back to schedule, room links. Split into domain sub-modules (``ops_common``, ``ops_views``,
``ops_rooms``) and re-exported here. Writes create a `WriteJob` tracked by `jobs/subscribe` and
verified in a deferred way (never blocking). Errors = stable contract codes (§5.4).

The room setpoint is NOT here: it is carried by the room thermostat (``climate.py``).
"""

from __future__ import annotations

import logging
import time
from datetime import datetime
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.event import async_call_later
from pydanfoss_cloud import schedule as sch

from .companion_adapter import CompanionCoordinatorView
from .companion_rooms import (
    CompanionRoomManager,
    UnsupportedCompanionWriteError,
    build_z2m_day_transitions,
    normalize_day,
)
from .const import DATA_COORDINATOR, DATA_JOBS, DATA_SCHEDULES
from .mqtt_companion import CompanionBridgeError, MqttCompanionCoordinator
from .ops_common import OperationError, _room_target, ensure_admin
from .ops_rooms import link_relay_room, set_sensor_room
from .ops_views import (
    _room_entry,
    holidays_payload,
    overview_payload,
    relays_payload,
    rooms_payload,
)
from .writejob import (
    HEAD_APPLIED,
    HEAD_MISMATCH,
    HEAD_UNREACHABLE,
    HEAD_UNVERIFIED,
    JobManager,
    WriteJob,
)

__all__ = [
    "OperationError",
    "check_schedule_target",
    "copy_schedule",
    "ensure_admin",
    "get_room",
    "get_schedule",
    "holidays_payload",
    "link_relay_room",
    "overview_payload",
    "relays_payload",
    "restore_schedule",
    "rooms_payload",
    "set_schedule",
    "set_sensor_room",
    "validate_payload",
    "verify_job",
]

_LOGGER = logging.getLogger(__name__)

VERIFY_DELAY = 300  # deferred verification 5 min later (R7); never blocks
SCHEDULE_TTL = 3600  # per-target schedule cache (read on demand)


async def get_room(store: dict, target: dict) -> dict:
    """One room's detail + its weekly schedule (contract §5.2 ``get_room``). Read-only."""
    if target.get("type") != "room":
        raise OperationError("unknown_room", "get_room targets a room")
    coordinator: CompanionCoordinatorView = store[DATA_COORDINATOR]
    group_id = str(target.get("id"))
    if group_id not in coordinator.rooms:
        raise OperationError("unknown_room", f"room not found: {group_id}")
    schedule = await get_schedule(store, target)
    return {"room": _room_entry(coordinator, group_id), "schedule": schedule}


# --- Weekly schedule read / validate / write / job verification ----------------------------------


def validate_payload(days: dict) -> dict:
    errors = sch.validate_days(days)
    return {
        "valid": not errors,
        "errors": errors,
        "transitions": sch.transitions_per_day(days),
    }


def _key(target: dict) -> str:
    return f"{target.get('type')}:{target.get('id')}"


def _recorded_schedule(coordinator: CompanionCoordinatorView, group_id: str) -> dict[str, Any]:
    """The weekly schedule of a room held here: what the integration last fanned out to its heads.

    There is no schedule read-back from the heads, so this returns the manager's recorded schedule
    (``get_room_schedule``), with the day keys and the shape a cloud bridge answers with.
    """
    if group_id not in coordinator.rooms:
        raise OperationError("unknown_room", f"room not found: {group_id}")
    days = coordinator.room_manager.get_room_schedule(group_id)
    room = coordinator.rooms.get(group_id)
    return sch.Schedule(
        target={"type": "room", "id": group_id},
        name=getattr(room, "name", None),
        days=days,
        source="companion",
        read_at=datetime.now().astimezone().isoformat(timespec="seconds"),
    ).to_dict()


def _schedule_bridge(
    coordinator: CompanionCoordinatorView, group_id: str
) -> tuple[MqttCompanionCoordinator, str] | None:
    """``(companion, prefix)`` when the room's bridge answers the schedule requests, else None."""
    companion = coordinator.companion
    prefix = companion.prefix_of_room(group_id)
    if prefix is None:
        return None
    if (
        prefix == "danfoss2mqtt"
        or companion.is_coordinator_room(group_id)
        or any(companion.is_cloud_bridge_device(m) for m in coordinator.room_members(group_id))
    ):
        return companion, prefix
    return None


async def _run_bridge_rpc(companion: Any, prefix: str, action: str, payload: dict) -> dict:
    """Invoke ``<prefix>/bridge/request/<action>`` and map bridge errors to ``OperationError``."""
    try:
        return await companion.async_bridge_request(prefix, action, payload)
    except CompanionBridgeError as err:
        raise OperationError(err.code, str(err), err.errors, err.day) from err


async def get_schedule(store: dict, target: dict, refresh: bool = False) -> dict:
    """A room's schedule.

    A bridge that answers the schedule requests (``danfoss2mqtt``, room coordinator) is asked for
    it, and its answer kept at most one hour (``refresh`` asks again); the other rooms show what was
    last written from here.
    """
    coordinator: CompanionCoordinatorView = store[DATA_COORDINATOR]
    group_id = _room_target(target)
    bridge = _schedule_bridge(coordinator, group_id)
    if bridge is None:
        return _recorded_schedule(coordinator, group_id)
    companion, prefix = bridge
    cache: dict = store[DATA_SCHEDULES]
    key = _key(target)
    cached = cache.get(key)
    if not refresh and cached is not None and (time.monotonic() - cached[1]) < SCHEDULE_TTL:
        return cached[0]
    schedule = await _run_bridge_rpc(
        companion, prefix, "get_schedule", {"target": {"type": "room", "id": group_id}}
    )
    cache[key] = (schedule, time.monotonic())
    return schedule


def check_schedule_target(store: dict, target: dict) -> None:
    """A schedule write targets a room: a head is refused, before anything is sent (§5.4)."""
    coordinator: CompanionCoordinatorView = store[DATA_COORDINATOR]
    if target.get("type") == "device" and coordinator.group_of(str(target.get("id"))) is not None:
        raise OperationError("grouped_device", "grouped head: target its room")
    _room_target(target)


async def _fan_out_schedule(room_manager: CompanionRoomManager, group_id: str, days: dict) -> None:
    """Send a weekly schedule to each head of a room, mapping errors to contract codes."""
    try:
        await room_manager.async_set_room_schedule(group_id, days)
    except UnsupportedCompanionWriteError as err:
        raise OperationError("schedule_companion_unsupported", str(err)) from err
    except KeyError as err:
        raise OperationError("unknown_room", f"room not found: {group_id}") from err
    except ValueError as err:
        raise OperationError("schedule_invalid", str(err)) from err


def _check_written_transitions(days: dict[str, Any]) -> None:
    """A day written to the heads over Zigbee always starts with an entry at 00:00, which counts
    in the limit; a day sent to the Danfoss cloud does not."""
    for day, ranges in days.items():
        count = len(build_z2m_day_transitions(ranges, 21.0, 17.0))
        if count > sch.MAX_TRANSITIONS_PER_DAY:
            raise OperationError(
                "too_many_transitions",
                f"{count} transitions on {day}, {sch.MAX_TRANSITIONS_PER_DAY} at most",
                day=day,
            )


async def _checked_days(
    store: dict, target: dict, days: dict, *, known_week: bool = False
) -> dict[str, Any]:
    """The days to send to ``target`` (``mon``…``sun``), once everything that can be is checked.

    A room coordinator stores and writes a whole week, where a missing day means setback all day:
    the days not given are those it has now. ``known_week``: refuse if it has no schedule.
    """
    coordinator: CompanionCoordinatorView = store[DATA_COORDINATOR]
    check_schedule_target(store, target)
    named: dict[str, Any] = {}
    for name, ranges in days.items():
        day = normalize_day(name)
        if day is None:
            raise OperationError("invalid_day", f"unknown day: {name}", day=name)
        named[day] = ranges
    errors = sch.validate_days(named)
    if errors:
        raise OperationError(errors[0]["code"], errors[0]["message"], errors, errors[0].get("day"))
    group_id = _room_target(target)
    companion = coordinator.companion
    bridge = _schedule_bridge(coordinator, group_id)
    if bridge is None:
        if group_id not in coordinator.rooms:
            raise OperationError("unknown_room", f"room not found: {group_id}")
        for head_id in coordinator.room_members(group_id):
            if not companion.supports_device_set(head_id, "weekly_schedule"):
                raise OperationError(
                    "schedule_companion_unsupported", f"{head_id} takes no weekly schedule"
                )
        _check_written_transitions(named)
        return named
    if not companion.bridge_online.get(bridge[1], False):
        raise OperationError("bridge_offline", f"bridge {bridge[1]} is offline")
    if not companion.is_coordinator_room(group_id):
        return named
    _check_written_transitions(named)
    if len(named) < 7:
        week = (await get_schedule(store, target, refresh=True))["days"]
        if known_week and not any(week.values()):
            raise OperationError(
                "no_schedule_recorded", f"the schedule of room {group_id} is not known"
            )
        return {**week, **named}
    return named


async def set_schedule(hass: HomeAssistant, store: dict, target: dict, days: dict) -> dict:
    """Write the given days of a room's schedule."""
    coordinator: CompanionCoordinatorView = store[DATA_COORDINATOR]
    days = await _checked_days(store, target, days)
    group_id = _room_target(target)
    bridge = _schedule_bridge(coordinator, group_id)
    if bridge is not None:
        companion, prefix = bridge
        payload = {"target": {"type": "room", "id": group_id}, "days": days}
        try:
            await _run_bridge_rpc(companion, prefix, "set_schedule", payload)
        finally:  # a bridge that does not answer in time may have written it all the same
            store[DATA_SCHEDULES].pop(_key(target), None)
    else:
        await _fan_out_schedule(coordinator.room_manager, group_id, days)
    return _written(hass, store, "set_schedule", target)


async def restore_schedule(hass: HomeAssistant, store: dict, target: dict) -> dict:
    """Back to schedule (R4) for a ROOM. Refused on an isolated head: no proven route there."""
    coordinator: CompanionCoordinatorView = store[DATA_COORDINATOR]
    if target.get("type") == "device" and coordinator.group_of(str(target.get("id"))) is None:
        raise OperationError(
            "isolated_restore_unproven",
            "back to schedule has no proven route for an isolated head; use the Danfoss app",
        )
    check_schedule_target(store, target)
    group_id = _room_target(target)
    bridge = _schedule_bridge(coordinator, group_id)
    if bridge is not None:
        companion, prefix = bridge
        payload = {"target": {"type": "room", "id": group_id}}
        try:
            await _run_bridge_rpc(companion, prefix, "restore_schedule", payload)
        finally:
            store[DATA_SCHEDULES].pop(_key(target), None)
    else:
        # A room held here: no bridge to ask; the recorded schedule is sent again.
        if group_id not in coordinator.rooms:
            raise OperationError("unknown_room", f"room not found: {group_id}")
        days = coordinator.room_manager.get_room_schedule(group_id)
        if not days:
            raise OperationError(
                "no_schedule_recorded",
                "no schedule has been set on this Companion room yet; set one before restoring",
            )
        await _fan_out_schedule(coordinator.room_manager, group_id, days)
    return _written(hass, store, "restore", target)


async def copy_schedule(
    hass: HomeAssistant,
    store: dict,
    source: dict,
    targets: list[dict],
    only: list[str] | None = None,
) -> dict:
    """Copy a room's week, or some days of it, to other rooms.

    Everything is checked before the first write, and a day that is not known is never copied: it
    would put the targets at the setback setpoint all day. Of a room held here, only the days
    written from here are known. A bridge answers seven empty days for a room without a schedule:
    such a week is refused.
    """
    wanted: set[str] = set()
    for name in only or ():
        day = normalize_day(name)
        if day is None:
            raise OperationError("invalid_day", f"unknown day: {name}", day=name)
        wanted.add(day)
    if only is not None and not wanted:
        raise OperationError("invalid_day", "no day to copy")
    coordinator: CompanionCoordinatorView = store[DATA_COORDINATOR]
    week = (await get_schedule(store, source, refresh=True))["days"]
    group_id = _room_target(source)
    if _schedule_bridge(coordinator, group_id) is None:
        known = coordinator.room_manager.get_room_schedule(group_id)
    else:
        known = week if any(week.values()) else {}
    days = {day: ranges for day, ranges in known.items() if not wanted or day in wanted}
    if not days or wanted - days.keys():
        raise OperationError(
            "no_schedule_recorded", f"the schedule of room {group_id} is not known; nothing sent"
        )
    for target in targets:
        await _checked_days(store, target, days, known_week=True)
    # The days asked, not the week just read: each room is read again right before its write.
    return {"jobs": [await set_schedule(hass, store, target, days) for target in targets]}


def _written(hass: HomeAssistant, store: dict, kind: str, target: dict) -> dict:
    """The job of a schedule write that was sent: its heads are verified later."""
    jobs: JobManager = store[DATA_JOBS]
    coordinator: CompanionCoordinatorView = store[DATA_COORDINATOR]
    store[DATA_SCHEDULES].pop(_key(target), None)
    heads = coordinator.room_members(str(target["id"]))
    job = jobs.create(kind, target, [h for h in heads if h in coordinator.data])
    _defer_verification(hass, store, job)
    return job.to_dict()


def _defer_verification(hass: HomeAssistant, store: dict, job: WriteJob) -> None:
    """Schedule the verification 5 min later (R7). Never blocks the call."""

    async def _run(_now) -> None:
        try:
            await verify_job(store, job)
        except Exception as err:  # noqa: BLE001 - verification must never propagate
            _LOGGER.debug("verification of job %s: %s", job.job_id, err)

    async_call_later(hass, VERIFY_DELAY, _run)


async def verify_job(store: dict, job: WriteJob) -> None:
    """Verify a job: the head's own schedule bit for the mode (R6); schedule = `unverified`.

    No bridge reads a head's week back after a write: `applied` is never claimed without having
    been observed.
    """
    coordinator: CompanionCoordinatorView = store[DATA_COORDINATOR]
    jobs: JobManager = store[DATA_JOBS]
    devices = coordinator.data
    for head in job.heads:
        dev = devices.get(head.device_id)
        if dev is None or not dev.online:
            jobs.set_head(job, head.device_id, HEAD_UNREACHABLE)
        elif job.kind == "restore":
            ok = dev.schedule_active is True
            jobs.set_head(job, head.device_id, HEAD_APPLIED if ok else HEAD_MISMATCH)
        else:
            jobs.set_head(
                job, head.device_id, HEAD_UNVERIFIED, "schedule not read back from the head"
            )
