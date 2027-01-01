"""Places that lack heat while the rest of the circuit has some to spare (contract §3.9).

Pure computation: no Home Assistant import, no I/O; codes and figures, never sentences.

One room with a throttled or undersized radiator can make the water look too cold for a whole
circuit. Such a room is to be looked at before the heating curve is touched. It is told step by
step, not from means over the period: the room lacks heat at the very time the others have margin.

Steps that say nothing are left out first: room at setback, setpoint changed shortly before, boiler
relay off, a value missing or suspect. A room that is cold but warming up does not count as lacking
heat.

What it cannot know: an open window, a silent sensor (its last value is recorded as if it were
read), and the cause. A room named here is a place to look at, never a diagnosis.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from datetime import date, datetime, tzinfo
from typing import Any

from .heating_indicators import (
    AT_COMFORT_TOLERANCE_C,
    FULL_OPEN_PCT,
    HEATED_MIN_SETPOINT_C,
    HOUR_S,
    MIN_DAYS,
    MIN_HOURS,
    RISING_C,
    RISING_LOOK_BACK_S,
    SHORT_BELOW_SETPOINT_C,
    SHORT_NET_SHARE,
    SHORT_SOMETIMES_SHARE,
    SUSPECT_TEMPERATURE_C,
    HeadSeries,
    Occupancy,
    Series,
    comfort_setpoint,
)
from .heating_pairs import SPARE_VALVE_PCT

# --- Choices made here, not proven on an installation ---------------------------------------------
SETTLED_S = 1.5 * HOUR_S  # a setpoint changed since less than this: the room cannot have followed
SAME_SETPOINT_C = 0.1
MIN_OTHER_PLACES = 2  # places to compare with, at the same time
MARGIN_SHARE = 0.50  # at least this share of them has margin
MIN_BOTTLENECK_DAYS = 3  # one day may be an open window or door

# Readings of a place, on the scale of §3.7 for one radiator
PLACE_CLEAR = "clear"
PLACE_SOMETIMES = "sometimes"

LACKS = "lacks"
MARGIN = "margin"
BETWEEN = "between"


def _settled(
    setpoint: Series, ts: float, step_s: float, tolerance: float = SAME_SETPOINT_C
) -> bool:
    """Whether the setpoint is known and has not moved for ``SETTLED_S``."""
    now = setpoint.get(ts)
    if now is None:
        return False
    for i in range(1, max(1, round(SETTLED_S / step_s)) + 1):
        before = setpoint.get(ts - i * step_s)
        if before is None or abs(before - now) > tolerance:
            return False
    return True


def _place_state(
    heads: Sequence[HeadSeries], comfort: Mapping[str, float | None], ts: float, step_s: float
) -> str | None:
    """What a place shows at a step; None when it says nothing.

    All its radiators must agree: with one of them half closed, the room has a way to more heat.
    """
    lacks = margin = True
    for head in heads:
        wanted = comfort[head.head_id]
        valve, temperature = head.valve.get(ts), head.temperature.get(ts)
        setpoint = head.setpoint.get(ts)
        if valve is None or temperature is None or setpoint is None or wanted is None:
            return None
        if wanted < HEATED_MIN_SETPOINT_C or setpoint < wanted - AT_COMFORT_TOLERANCE_C:
            return None
        if temperature >= SUSPECT_TEMPERATURE_C:
            return None  # head covered or badly placed: it would pass for a room with margin
        if not _settled(head.setpoint, ts, step_s):
            return None
        cold = temperature < setpoint - SHORT_BELOW_SETPOINT_C
        before = head.temperature.get(ts - RISING_LOOK_BACK_S)
        rising = before is not None and round(temperature - before, 2) >= RISING_C
        lacks = lacks and cold and valve >= FULL_OPEN_PCT and not rising
        margin = margin and not cold and valve < SPARE_VALVE_PCT
    if lacks:
        return LACKS
    return MARGIN if margin else BETWEEN


def bottlenecks(
    heads: Iterable[HeadSeries],
    places: Sequence[Iterable[str]],
    occupancy: Occupancy,
    tz: tzinfo,
    *,
    step_s: float = HOUR_S,
    relay_on: Series | None = None,
) -> dict[str, Any]:
    """Places that lack heat while most of the others have margin, the most often first.

    ``places``: the head ids of each room or volume; the answer designates them by their position.
    ``compared``: how many could be compared for long enough. ``share``: part of its time compared
    that a place spent so, on ``held_days`` days out of ``days``.
    """
    result: dict[str, Any] = {"compared": 0, "places": []}
    if not occupancy.known:
        return result
    assert occupancy.start_hour is not None and occupancy.end_hour is not None
    by_id = {head.head_id: head for head in heads}
    members = {
        i: own for i, ids in enumerate(places) if (own := [by_id[h] for h in ids if h in by_id])
    }
    comfort = {i: comfort_setpoint(head.setpoint, step_s) for i, head in by_id.items()}
    days = set(occupancy.days)

    compared: dict[int, int] = {}
    held: dict[int, int] = {}
    compared_days: dict[int, set[date]] = {}
    held_days: dict[int, set[date]] = {}
    for ts in sorted({ts for head in by_id.values() for ts in head.valve}):
        local = datetime.fromtimestamp(ts, tz)
        day = local.date()
        if day not in days or not occupancy.start_hour <= local.hour < occupancy.end_hour:
            continue
        # Relay state not known: the step is kept, as for the other indicators.
        if relay_on is not None and relay_on.get(ts, 1.0) < 0.5:
            continue
        states = {
            place: state
            for place, own in members.items()
            if (state := _place_state(own, comfort, ts, step_s)) is not None
        }
        others = len(states) - 1
        if others < MIN_OTHER_PLACES:
            continue
        with_margin = sum(state == MARGIN for state in states.values())
        for place, state in states.items():
            compared[place] = compared.get(place, 0) + 1
            compared_days.setdefault(place, set()).add(day)
            if state == LACKS and with_margin >= MARGIN_SHARE * others:
                held[place] = held.get(place, 0) + 1
                held_days.setdefault(place, set()).add(day)

    for place, steps in compared.items():
        hours = steps * step_s / HOUR_S
        if hours < MIN_HOURS or len(compared_days[place]) < MIN_DAYS:
            continue
        result["compared"] += 1
        share = held.get(place, 0) / steps
        spent = len(held_days.get(place, ()))
        if spent < MIN_BOTTLENECK_DAYS or share < SHORT_SOMETIMES_SHARE:
            continue
        result["places"].append(
            {
                "place": place,
                "reading": PLACE_CLEAR if share >= SHORT_NET_SHARE else PLACE_SOMETIMES,
                "share": round(share, 4),
                "hours": round(hours, 1),
                "days": len(compared_days[place]),
                "held_days": spent,
            }
        )
    result["places"].sort(key=lambda own: (-own["share"], own["place"]))
    return result
