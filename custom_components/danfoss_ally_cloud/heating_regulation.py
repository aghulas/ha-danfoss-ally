"""Radiator heads that seem not to regulate (contract §3.7, ``regulation``).

Pure computation: no Home Assistant import, no I/O; codes and figures, never sentences.

Two signs, read while the setpoint is at comfort and has not moved for a while: the valve stays
open although the room is too warm, or closed although it is too cold. In a room with several heads
and no room sensor, the mean of them all must agree: a head beside a door or in the sun is no fault.

Apart from ``reading``, the comparisons and the journal: nothing here changes them. A head named
here is a place to look at, never a diagnosis; a head that could not be judged says why.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Callable, Iterable
from datetime import date, tzinfo
from statistics import fmean
from typing import Any

from .heating_bottleneck import _settled
from .heating_indicators import (
    AT_COMFORT_TOLERANCE_C,
    HEATED_MIN_SETPOINT_C,
    HOUR_S,
    MIN_DAYS,
    MIN_HOURS,
    SUSPECT_TEMPERATURE_C,
    HeadSeries,
    Occupancy,
    Series,
    _Clock,
    comfort_setpoint,
)

# --- Chosen on the recorded days of one site, with faults added to them ---------------------------
OPEN_VALVE_PCT = 50.0
CLOSED_VALVE_PCT = 10.0
GAP_C = 1.0  # reference temperature against the setpoint
ROOM_GAP_C = 0.5  # the same for the mean of the room's heads
STEADY_SETPOINT_C = 0.3  # the setpoint moved by no more for ``SETTLED_S``
FLAGGED_DAY_S = 1.5 * HOUR_S  # added up over the day, not in one go
NAMED_MIN_DAYS = 3
NAMED_DAYS_SHARE = 3  # ... and one day judged out of this many
FROZEN_S = 6 * HOUR_S
# --- Choice made here -----------------------------------------------------------------------------
FROZEN_VALVE_PCT = 5.0  # the valve "moves" from here: less is the last touch of a steady room

OPEN_WHILE_WARM = "open_while_warm"
CLOSED_WHILE_COLD = "closed_while_cold"


def _not_judged(*reasons: str) -> dict[str, Any]:
    return {"code": None, "days": 0, "flagged_days": [], "reasons": list(reasons)}


def _reference(head: HeadSeries) -> Series:
    """The linked sensor, gaps included, else what the head itself reads."""
    if head.linked is not None:
        return head.linked
    return head.own if head.room_sensor else head.temperature


def _valves_moved(head: HeadSeries, heads: Iterable[HeadSeries], run: list[float]) -> bool:
    """Whether a valve that this temperature drives moves: all those of a shared room sensor."""
    sensor = head.linked_sensor
    sharing = [head] if sensor is None else [h for h in heads if h.linked_sensor == sensor]
    for one in sharing:
        valve = [one.valve[ts] for ts in run if ts in one.valve]
        if valve and max(valve) - min(valve) >= FROZEN_VALVE_PCT:
            return True
    return False


def _frozen_days(
    head: HeadSeries,
    heads: Iterable[HeadSeries],
    occupancy: Occupancy,
    clock: _Clock,
    step_s: float,
) -> set[date]:
    """Days whose occupied hours hold a temperature stuck for ``FROZEN_S`` while a valve moves."""
    assert occupancy.start_hour is not None and occupancy.end_hour is not None
    series = _reference(head)
    runs: list[list[float]] = []
    for ts in sorted(series):
        last = runs[-1] if runs else None
        if last and ts - last[-1] <= step_s and round(series[ts] - series[last[0]], 2) == 0:
            last.append(ts)
        else:
            runs.append([ts])
    out: set[date] = set()
    for run in runs:
        if len(run) * step_s < FROZEN_S or not _valves_moved(head, heads, run):
            continue
        for day, hour in map(clock, run):
            if occupancy.start_hour <= hour < occupancy.end_hour:
                out.add(day)
    return out


def regulation(
    heads: Iterable[HeadSeries], occupancy: Occupancy, tz: tzinfo, *, step_s: float = HOUR_S
) -> dict[str, dict[str, Any] | None]:
    """What each head shows; None when there is nothing to judge (not heated, occupancy unknown).

    ``days``: the days judged, 0 for a head that could not be judged; ``reasons`` then says why. For
    a head judged, they hold ``no_room_sensor``, and the other code when both signs are there: the
    one seen on more days is named, ``closed_while_cold`` when they are equal.
    """
    by_id = {head.head_id: head for head in heads}
    out: dict[str, dict[str, Any] | None] = dict.fromkeys(by_id)
    if not occupancy.known:
        return out
    clock = _Clock(tz)
    hourly = step_s >= HOUR_S
    frozen = (
        {}
        if hourly
        else {
            i: _frozen_days(head, by_id.values(), occupancy, clock, step_s)
            for i, head in by_id.items()
        }
    )

    def read(head: HeadSeries, ts: float) -> float | str:
        """Reference temperature at a step, or why there is none."""
        value = _reference(head).get(ts)
        if head.linked is None:
            if head.covered:
                return "covered_without_sensor"
            if value is not None and value >= SUSPECT_TEMPERATURE_C:
                return "suspect_temperature"
        elif value is None:
            return "sensor_history_missing"
        if value is None:
            return "no_temperature_history"
        return "temperature_frozen" if clock(ts)[0] in frozen[head.head_id] else value

    def gaps(head: HeadSeries, ts: float, setpoint: float) -> tuple[float, float] | str:
        """Gap of the head's reference and of its room to the setpoint, or why there is none."""
        own = read(head, ts)
        if isinstance(own, str):
            return own
        room = own
        if head.linked is None and len(head.room) > 1:
            # A value not good enough to judge its own head is none for the room either.
            values = [read(by_id[i], ts) if i in by_id else None for i in head.room]
            known = [value for value in values if isinstance(value, int | float)]
            if len(known) < len(values):
                return "room_incomplete"
            room = fmean(known)
        return round(own - setpoint, 2), round(room - setpoint, 2)

    for head_id, head in by_id.items():
        comfort = comfort_setpoint(head.setpoint, step_s)
        if comfort is not None and comfort < HEATED_MIN_SETPOINT_C:
            continue
        if hourly:
            out[head_id] = _not_judged("hourly_means")
        elif not head.valve:
            out[head_id] = _not_judged("no_valve_history")
        elif comfort is None:
            out[head_id] = _not_judged("setpoint_not_read")
        else:
            out[head_id] = _judge(head, comfort, occupancy, clock, step_s, gaps)
    return out


def _judge(
    head: HeadSeries,
    comfort: float,
    occupancy: Occupancy,
    clock: _Clock,
    step_s: float,
    gaps: Callable[[HeadSeries, float, float], tuple[float, float] | str],
) -> dict[str, Any]:
    assert occupancy.start_hour is not None and occupancy.end_hour is not None
    days = set(occupancy.days)
    skipped: Counter[str] = Counter()
    judged: Counter[date] = Counter()
    seen: dict[str, Counter[date]] = {CLOSED_WHILE_COLD: Counter(), OPEN_WHILE_WARM: Counter()}
    for ts, valve in head.valve.items():
        day, hour = clock(ts)
        if day not in days or not occupancy.start_hour <= hour < occupancy.end_hour:
            continue
        setpoint = head.setpoint.get(ts)
        if setpoint is None:
            skipped["setpoint_not_read"] += 1
            continue
        if setpoint < comfort - AT_COMFORT_TOLERANCE_C:
            continue
        if not _settled(head.setpoint, ts, step_s, STEADY_SETPOINT_C + 0.001):  # 20.3 - 20.0 > 0.3
            skipped["setpoint_not_steady"] += 1
            continue
        found = gaps(head, ts, setpoint)
        if isinstance(found, str):
            skipped[found] += 1
            continue
        gap, room_gap = found
        judged[day] += 1
        if valve >= OPEN_VALVE_PCT and gap >= GAP_C and room_gap >= ROOM_GAP_C:
            seen[OPEN_WHILE_WARM][day] += 1
        elif valve <= CLOSED_VALVE_PCT and gap <= -GAP_C and room_gap <= -ROOM_GAP_C:
            seen[CLOSED_WHILE_COLD][day] += 1

    if len(judged) < MIN_DAYS or judged.total() * step_s < MIN_HOURS * HOUR_S:
        # The most frequent cause; alone when nothing at all could be read.
        main = [reason for reason, _ in skipped.most_common(1)]
        return _not_judged(*main) if main and not judged else _not_judged("not_enough_data", *main)

    flagged = {
        code: sorted(day for day, steps in own.items() if steps * step_s >= FLAGGED_DAY_S)
        for code, own in seen.items()
    }
    named = [
        code
        for code, own in flagged.items()
        if len(own) >= NAMED_MIN_DAYS and NAMED_DAYS_SHARE * len(own) >= len(judged)
    ]
    # ``max`` keeps the first of two equal ones: ``closed_while_cold``, where people are cold.
    code = max(named, key=lambda c: len(flagged[c]), default=None)
    return {
        "code": code,
        "days": len(judged),
        "flagged_days": [day.isoformat() for day in flagged[code]] if code else [],
        "reasons": [
            *(["no_room_sensor"] if head.linked is None else []),
            *(other for other in named if other != code),
        ],
    }
