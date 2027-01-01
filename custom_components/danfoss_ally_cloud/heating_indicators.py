"""Balancing and heating-curve indicators from time series (contract §3.7).

Pure computation: no Home Assistant import, no I/O. The series come from ``heating_history``; the
results are codes and figures, never sentences (the frontend translates).

What it says, and what it does not: the heads tell which radiators lack heat and what the valves of
a circuit do. They do not give the cause, the flow or the water temperature, so a reading is never
more than a place to look at. Confidence stops at ``medium``: only a check on site can raise it.

Series are ``{start of the step (unix seconds): mean over the step}``. The step matters: a share of
the time above a threshold needs steps of 15 minutes or less. Hourly means hide the shorter spells
fully open, so they underestimate the lack of heat, and they blur the warm-up speed; they are
accepted, with the reason ``hourly_means`` and a low confidence.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field, replace
from datetime import date, datetime, time, tzinfo
from statistics import fmean, median
from typing import Any

Series = Mapping[float, float]

HOUR_S = 3600.0

# --- Thresholds of the heating study ------------------------------------------------------------
FULL_OPEN_PCT = 90.0  # valve "fully open" from here
SHORT_BELOW_SETPOINT_C = 0.5  # "below the setpoint" for one radiator
SHORT_NET_SHARE = 0.50  # share of the time fully open and below the setpoint: clear lack of heat
SHORT_SOMETIMES_SHARE = 0.20  # ... lack of heat at times
WELL_SERVED_VALVE_PCT = 25.0  # mean opening under this, at the setpoint: amply served
RISE_VALVE_PCT = 70.0  # the warm-up speed is only read with the valve more open than this
TOO_HOT_MAX_FULL_SHARE = 0.15
TOO_HOT_MAX_MEDIAN_PCT = 45.0
TOO_COLD_MIN_FULL_SHARE = 0.30
TOO_COLD_MIN_COLD_SHARE = 0.15
NEARLY_CLOSED_PCT = 10.0
COLD_BELOW_SETPOINT_C = 1.0  # a "cold reading" of a circuit

# --- Choices made here, where the study gives words and no figure ---------------------------------
TOO_HOT_MAX_COLD_SHARE = TOO_COLD_MIN_COLD_SHARE  # "few cold readings"
EVERYWHERE_SHARE = 0.50  # "everywhere": at least this share of the radiators has cold readings
IMBALANCE_MIN_SHORT_SHARE = 0.10  # share of the radiators that lack heat ...
IMBALANCE_MIN_CLOSED_SHARE = 0.10  # ... while this share of the readings is nearly closed
ALWAYS_OPEN_SHARE = 0.75  # fully open for this share of the time without lacking heat
CLOSED_SHARE = 0.95  # setpoint not read: nearly closed for this share of the time
HEATED_MIN_SETPOINT_C = 15.0  # comfort setpoint under this: room kept from freezing, not heated
SUSPECT_TEMPERATURE_C = 30.0  # head covered or badly placed
SUSPECT_DAY_SHARE = 0.90  # all valves fully open and all rooms cold: boiler probably off that day

# --- Catching up, or not heating ------------------------------------------------------------------
RISING_LOOK_BACK_S = HOUR_S
RISING_C = 0.2  # gained over that hour: the room is catching up. Less is a sensor step or two
NO_RISE_WINDOW_S = 2 * HOUR_S
NO_RISE_C = 0.3  # a room that gains less over the window did not warm up
NO_RISE_PEER_VALVE_PCT = 50.0  # radiators open at least this much tell whether heat was there
NO_RISE_MIN_PEERS = 3  # so many of them warmed up ...
NO_RISE_PEERS_SHARE = 0.50  # ... and at least this share: the circuit was heating
NO_RISE_MIN_DAYS = 3  # one day may be an open window or door
NO_RISE_DAYS_SHARE = 0.75  # of the days that tell: a radiator without heat fails nearly all

# --- Occupancy, read from the setpoints -----------------------------------------------------------
COMFORT_MIN_HOURS = 3.0  # a setpoint held for less is not a comfort setpoint
SETBACK_MIN_SWING_C = 2.0  # comfort - lowest setpoint: under this, the room has no setback
AT_COMFORT_TOLERANCE_C = 1.0
OCCUPIED_MIN_ROOMS_SHARE = 0.50
OCCUPIED_MIN_HOURS = 3.0  # a day with fewer hours at comfort is not an occupied day

# --- Enough data? ---------------------------------------------------------------------------------
MIN_DAYS = 3
MIN_HOURS = 12.0
GOOD_DAYS = 5
GOOD_COVERAGE = 0.80
MIN_JUDGED_HEADS = 3
RISE_WINDOW_HOURS = 3  # before the first occupied hour
RISE_MIN_SPAN_S = HOUR_S
RISE_MIN_MORNINGS = 3

# --- The morning ----------------------------------------------------------------------------------
READY_WINDOW_MIN = 30  # minutes read from the time the rooms must be ready
MORNING_MIN_DAYS = 3
# "Tight": the valves are not back to what "water too hot" asks of them during the day.
TIGHT_MORNINGS_SHARE = 0.50  # this share of the mornings: the circuit has no margin then

# Valve travel, as the head reports it (Zigbee2MQTT's ``adaptation_run_status``)
NOT_CALIBRATED = frozenset({"none", "lost"})

# Readings of a radiator
HEAD_SHORT_NET = "short_net"
HEAD_SHORT_SOMETIMES = "short_sometimes"
HEAD_CATCHING_UP = "catching_up"
HEAD_WELL_SERVED = "well_served"
HEAD_NORMAL = "normal"
HEAD_ALWAYS_OPEN = "always_open"
HEAD_CLOSED = "closed_setpoint_unknown"
HEAD_NOT_HEATED = "not_heated"
# Readings of a circuit
CIRCUIT_TOO_HOT = "water_too_hot"
CIRCUIT_TOO_HOT_BY_DAY = "water_too_hot_by_day"
CIRCUIT_TOO_COLD = "water_too_cold"
CIRCUIT_IMBALANCE = "imbalance"
CIRCUIT_NO_SIGN = "no_clear_sign"
UNKNOWN = "unknown"

SHORT_READINGS = frozenset({HEAD_SHORT_NET, HEAD_SHORT_SOMETIMES})

# Reasons that lower the confidence to ``low``; the others only inform.
_LOWERING = frozenset(
    {
        "few_days",
        "gaps",
        "setpoint_not_read",
        "suspect_temperature",
        "temperature_near_radiator",
        "many_heads_excluded",
        "hourly_means",
        "suspect_days",
        "valve_not_calibrated",
    }
)


@dataclass(frozen=True, slots=True)
class HeadSeries:
    """One radiator. ``setpoint`` is its room's; ``room_sensor``: a room sensor is linked to it.

    ``own`` is what the head itself reads when ``temperature`` comes from the room sensor.
    ``calibration``: whether the head knows its valve's travel, as it reports it **now**; None when
    it does not tell. ``sensor``: which room sensor; the radiators that share one give one reading
    of the room, not several.

    For ``heating_regulation`` only: ``linked``, all the history of the room sensor linked to the
    room, however little there is (empty: none; None: no sensor linked); ``linked_sensor``, which
    one; ``covered``, the head is in covered-radiator mode **now**; ``room``, every head of its
    room, itself included, even one that is not among the heads read.
    """

    head_id: str
    valve: Series = field(default_factory=dict)
    temperature: Series = field(default_factory=dict)
    setpoint: Series = field(default_factory=dict)
    room_sensor: bool = False
    own: Series = field(default_factory=dict)
    calibration: str | None = None
    sensor: str | None = None
    linked: Series | None = None
    linked_sensor: str | None = None
    covered: bool = False
    room: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class Occupancy:
    """Days and hours the indicators are read on; ``None`` hours: not known."""

    days: tuple[date, ...] = ()
    start_hour: int | None = None
    end_hour: int | None = None  # exclusive
    days_source: str = UNKNOWN  # "request" | "setpoints" | "unknown"
    hours_source: str = UNKNOWN

    @property
    def known(self) -> bool:
        return bool(self.days) and self.start_hour is not None and self.end_hour is not None

    def to_dict(self) -> dict[str, Any]:
        return {
            "days": [day.isoformat() for day in self.days],
            "start_hour": self.start_hour,
            "end_hour": self.end_hour,
            "days_source": self.days_source,
            "hours_source": self.hours_source,
        }


def resample(
    samples: Iterable[tuple[float, float]], step_s: float, needed: int
) -> dict[float, float]:
    """Mean per step of finer means; a step with fewer than ``needed`` values is a gap."""
    steps: dict[float, list[float]] = {}
    for ts, value in samples:
        steps.setdefault(ts // step_s * step_s, []).append(value)
    return {ts: fmean(values) for ts, values in steps.items() if len(values) >= needed}


def step_means(
    changes: Iterable[tuple[float, float | None]], start: float, end: float, step_s: float
) -> dict[float, float]:
    """Time-weighted mean per step of a value recorded on change (setpoint, relay on/off).

    A value holds until the next one; ``None`` is unknown. A step known for less than half of its
    length is a gap.
    """
    ordered = sorted(changes, key=lambda change: change[0])
    sums: dict[float, float] = {}
    known: dict[float, float] = {}
    for i, (since, value) in enumerate(ordered):
        until = min(end, ordered[i + 1][0] if i + 1 < len(ordered) else end)
        ts = max(since, start)
        while value is not None and ts < until:
            step = ts // step_s * step_s
            stop = min(until, step + step_s)
            sums[step] = sums.get(step, 0.0) + value * (stop - ts)
            known[step] = known.get(step, 0.0) + stop - ts
            ts = stop
    return {step: sums[step] / s for step, s in sorted(known.items()) if s >= step_s / 2}


class _Clock:
    """Local day and hour of a timestamp, computed once each."""

    def __init__(self, tz: tzinfo) -> None:
        self._tz = tz
        self._seen: dict[float, tuple[date, int]] = {}

    def __call__(self, ts: float) -> tuple[date, int]:
        found = self._seen.get(ts)
        if found is None:
            local = datetime.fromtimestamp(ts, self._tz)
            found = self._seen[ts] = (local.date(), local.hour)
        return found


def comfort_setpoint(setpoint: Series, step_s: float = HOUR_S) -> float | None:
    """Highest setpoint held for ``COMFORT_MIN_HOURS`` in all: a brief override does not count."""
    needed = COMFORT_MIN_HOURS * HOUR_S / step_s
    if len(setpoint) < needed:
        return None
    return sorted(setpoint.values(), reverse=True)[max(1, round(needed)) - 1]


def _has_setback(setpoint: Series, comfort: float) -> bool:
    return comfort - min(setpoint.values()) >= SETBACK_MIN_SWING_C


def infer_occupancy(
    setpoints: Iterable[Series],
    tz: tzinfo,
    *,
    step_s: float = HOUR_S,
    days: Iterable[date] | None = None,
    exclude_days: Iterable[date] = (),
    start_hour: int | None = None,
    end_hour: int | None = None,
) -> Occupancy:
    """Occupied days and hours: those asked for, else those the setpoints show.

    An hour is occupied when at least half of the rooms that have a setback were at their comfort
    setpoint. A weekend or a holiday drops out only if the setpoints were really kept low; else the
    caller has to exclude it. This reads what was asked of the rooms, unlike today's weekly
    schedule, which says nothing of the past.
    Rooms with a constant setpoint do not vote; if they all are, nothing is inferred.
    """
    clock = _Clock(tz)
    votes: dict[float, list[bool]] = {}
    for series in setpoints:
        comfort = comfort_setpoint(series, step_s)
        if comfort is None or comfort < HEATED_MIN_SETPOINT_C or not _has_setback(series, comfort):
            continue
        for ts, value in series.items():
            votes.setdefault(ts, []).append(value >= comfort - AT_COMFORT_TOLERANCE_C)

    by_day: dict[date, dict[int, float]] = {}
    for ts, rooms in votes.items():
        if sum(rooms) / len(rooms) >= OCCUPIED_MIN_ROOMS_SHARE:
            day, hour = clock(ts)
            hours = by_day.setdefault(day, {})
            hours[hour] = hours.get(hour, 0.0) + step_s
    occupied = {d: h for d, h in by_day.items() if sum(h.values()) >= OCCUPIED_MIN_HOURS * HOUR_S}

    excluded = set(exclude_days)
    asked = days is not None
    kept = tuple(sorted(set(days if days is not None else occupied) - excluded))
    # Hours occupied on at least half of the occupied days; a partial hour (setpoint changing at
    # half past) does not count.
    whole = [
        hour
        for hour in range(24)
        if occupied
        and 2 * sum(h.get(hour, 0.0) >= HOUR_S for h in occupied.values()) >= len(occupied)
    ]
    hours_asked = start_hour is not None and end_hour is not None
    if not hours_asked:
        start_hour, end_hour = (whole[0], whole[-1] + 1) if whole else (None, None)
    return Occupancy(
        days=kept,
        start_hour=start_hour,
        end_hour=end_hour,
        days_source="request" if asked else ("setpoints" if kept else UNKNOWN),
        hours_source="request" if hours_asked else ("setpoints" if whole else UNKNOWN),
    )


def _confidence(reasons: list[str]) -> dict[str, Any]:
    level = "low" if _LOWERING & set(reasons) else "medium"
    return {"level": level, "reasons": [*reasons, "not_verified_on_site"]}


def _no_confidence(reasons: list[str]) -> dict[str, Any]:
    return {"level": "none", "reasons": reasons}


def _round(value: float | None, digits: int = 2) -> float | None:
    return None if value is None else round(value, digits)


@dataclass(slots=True)
class HeadSamples:
    """Readings of one radiator over the occupied hours."""

    valve: list[float] = field(default_factory=list)
    # (day, valve, temperature, setpoint), where the three are known and the setpoint at comfort
    full: list[tuple[date, float, float, float]] = field(default_factory=list)
    rising: list[bool] = field(default_factory=list)  # for each of ``full``
    valve_days: set[date] = field(default_factory=set)
    temperature: list[float] = field(default_factory=list)
    own: list[tuple[date, float]] = field(default_factory=list)  # read by the head itself
    off_comfort: int = 0
    setpoints: int = 0


def _collect(
    head: HeadSeries, occupancy: Occupancy, clock: _Clock, comfort: float | None
) -> HeadSamples:
    out = HeadSamples()
    if not occupancy.known:
        return out
    assert occupancy.start_hour is not None and occupancy.end_hour is not None
    days = set(occupancy.days)
    for ts, valve in head.valve.items():
        day, hour = clock(ts)
        if day not in days or not occupancy.start_hour <= hour < occupancy.end_hour:
            continue
        setpoint = head.setpoint.get(ts)
        if setpoint is not None:
            out.setpoints += 1
            # The room's own programme may be shorter than the circuit's hours: at setback, a closed
            # valve and a cool room say nothing.
            if comfort is not None and setpoint < comfort - AT_COMFORT_TOLERANCE_C:
                out.off_comfort += 1
                continue
        out.valve.append(valve)
        out.valve_days.add(day)
        own = (head.own if head.room_sensor else head.temperature).get(ts)
        if own is not None:
            out.own.append((day, own))
        temperature = head.temperature.get(ts)
        if temperature is None:
            continue
        out.temperature.append(temperature)
        if setpoint is not None:
            out.full.append((day, valve, temperature, setpoint))
            before = head.temperature.get(ts - RISING_LOOK_BACK_S)
            # Not known: not called rising, so that a lack of heat is never hidden by a gap.
            out.rising.append(before is not None and round(temperature - before, 2) >= RISING_C)
    return out


def _lacks(valve: float, temperature: float, setpoint: float) -> bool:
    return valve >= FULL_OPEN_PCT and temperature < setpoint - SHORT_BELOW_SETPOINT_C


def _gain(series: Series, window: list[float]) -> float | None:
    """Largest rise from any earlier step of the window; None when a step is missing."""
    lowest = None
    best = 0.0
    for ts in window:
        value = series.get(ts)
        if value is None:
            return None
        lowest = value if lowest is None else min(lowest, value)
        best = max(best, value - lowest)
    return round(best, 2)


def no_rise(
    heads: Iterable[HeadSeries],
    occupancy: Occupancy,
    tz: tzinfo,
    *,
    step_s: float = HOUR_S,
    relay_on: Series | None = None,
) -> dict[str, dict[str, Any]]:
    """Radiators whose room does not warm up while the circuit heats the others.

    From ``RISE_WINDOW_HOURS`` before the occupied hours to their end, a window of two hours tests a
    radiator when its valve is fully open and its room below the setpoint all along, while most of
    the other widely open radiators warm up: without the water temperature, they are what tells that
    heat was there. Radiators that read the same room sensor are one witness.

    ``failed_days``: the days with such a window and no rise, neither in the room nor at the head. A
    day when the radiator, fully open, warmed its room at another time is not one of them: it heats,
    late or not enough. ``days``: the days that tell something, failed or not; a day when it warmed
    its room, or when the room was at its setpoint, is one.
    """
    heads = list(heads)
    out: dict[str, dict[str, Any]] = {
        head.head_id: {"days": 0, "failed_days": [], "not_heating": False} for head in heads
    }
    if not occupancy.known:
        return out
    assert occupancy.start_hour is not None and occupancy.end_hour is not None
    clock = _Clock(tz)
    days = set(occupancy.days)
    first = max(0, occupancy.start_hour - RISE_WINDOW_HOURS)
    comfort = {h.head_id: comfort_setpoint(h.setpoint, step_s) for h in heads}
    places: dict[float, date] = {}
    for ts in sorted({ts for head in heads for ts in head.valve}):
        day, hour = clock(ts)
        if day in days and first <= hour < occupancy.end_hour:
            places[ts] = day

    def asks(head: HeadSeries, ts: float) -> bool:
        wanted = comfort[head.head_id]
        setpoint, temperature = head.setpoint.get(ts), head.temperature.get(ts)
        if wanted is None or wanted < HEATED_MIN_SETPOINT_C or None in (setpoint, temperature):
            return False
        assert setpoint is not None and temperature is not None
        return setpoint >= wanted - AT_COMFORT_TOLERANCE_C and _lacks(
            head.valve.get(ts, 0.0), temperature, setpoint
        )

    def at_comfort(head: HeadSeries, ts: float) -> bool:
        wanted, setpoint = comfort[head.head_id], head.setpoint.get(ts)
        return (
            wanted is not None
            and wanted >= HEATED_MIN_SETPOINT_C
            and setpoint is not None
            and setpoint >= wanted - AT_COMFORT_TOLERANCE_C
        )

    def heats(head: HeadSeries, window: list[float]) -> bool:
        # Whatever the setpoint: a head that preheats opens before its setpoint is at comfort.
        if not all(head.valve.get(t, 0.0) >= FULL_OPEN_PCT for t in window):
            return False
        gains = [_gain(head.temperature, window)]
        if head.room_sensor:
            gains.append(_gain(head.own, window))
        return any(gain is not None and gain >= NO_RISE_C for gain in gains)

    told: dict[str, set[date]] = {head.head_id: set() for head in heads}
    failed: dict[str, set[date]] = {head.head_id: set() for head in heads}
    heated: dict[str, set[date]] = {head.head_id: set() for head in heads}
    witness = {head.head_id: head.sensor or head.head_id for head in heads}
    steps = round(NO_RISE_WINDOW_S / step_s)
    hour_steps = max(1, round(HOUR_S / step_s))
    for ts, day in places.items():
        for head in heads:
            temperature = head.temperature.get(ts)
            if (
                temperature is not None
                and at_comfort(head, ts)
                and temperature >= head.setpoint[ts] - SHORT_BELOW_SETPOINT_C
            ):
                told[head.head_id].add(day)
        window = [ts + i * step_s for i in range(steps + 1)]
        # One hour is enough to see a radiator heat: once the room is warm its valve closes.
        for length in (hour_steps, steps):
            part = window[: length + 1]
            if any(places.get(t) != day for t in part):
                continue
            for head in heads:
                if day not in heated[head.head_id] and heats(head, part):
                    heated[head.head_id].add(day)
        if any(places.get(t) != day for t in window):
            continue
        if relay_on is not None and any(relay_on.get(t, 1.0) < 0.5 for t in window):
            continue
        asking = [head for head in heads if all(asks(head, t) for t in window)]
        if not asking:
            continue
        warmed = {
            head.head_id: gain >= NO_RISE_C
            for head in heads
            if all(head.valve.get(t, 0.0) >= NO_RISE_PEER_VALVE_PCT for t in window)
            and (gain := _gain(head.temperature, window)) is not None
        }
        for head in asking:
            others = {
                witness[head_id]: up
                for head_id, up in warmed.items()
                if witness[head_id] != witness[head.head_id]
            }
            if sum(others.values()) < max(NO_RISE_MIN_PEERS, NO_RISE_PEERS_SHARE * len(others)):
                continue
            failing = not warmed[head.head_id]
            if failing and head.room_sensor:
                own = _gain(head.own, window)
                if own is None:
                    continue  # a gap proves nothing
                failing = own < NO_RISE_C
            told[head.head_id].add(day)
            if failing:
                failed[head.head_id].add(day)
    for head_id, result in out.items():
        bad = sorted(failed[head_id] - heated[head_id])
        result["days"] = len(told[head_id] | heated[head_id])
        result["failed_days"] = [day.isoformat() for day in bad]
        result["not_heating"] = (
            len(bad) >= NO_RISE_MIN_DAYS and len(bad) >= NO_RISE_DAYS_SHARE * result["days"]
        )
    return out


def rise_speed(
    head: HeadSeries,
    occupancy: Occupancy,
    tz: tzinfo,
    *,
    step_s: float = HOUR_S,
    relay_on: Series | None = None,
) -> dict[str, Any]:
    """Warm-up speed (°C/h) before the first occupied hour, valve widely open; median of mornings.

    ``relay_on`` is the share of each step the boiler relay was on. A step where it was mostly off
    is left out; where it is not known the step is kept and ``relay_checked`` is false.
    """
    result: dict[str, Any] = {"c_per_h": None, "mornings": 0, "relay_checked": False}
    if not occupancy.known:
        return result
    assert occupancy.start_hour is not None
    clock = _Clock(tz)
    first = occupancy.start_hour - RISE_WINDOW_HOURS
    days = set(occupancy.days)
    mornings: dict[date, list[float]] = {}
    checked = True
    for ts in sorted(head.valve):
        day, hour = clock(ts)
        if day not in days or not first <= hour < occupancy.start_hour:
            continue
        if head.valve[ts] <= RISE_VALVE_PCT or ts not in head.temperature:
            continue
        on = relay_on.get(ts) if relay_on is not None else None
        if on is not None and on < 0.5:
            continue
        checked = checked and on is not None
        mornings.setdefault(day, []).append(ts)
    speeds = []
    for steps in mornings.values():
        best = run = [steps[0]]
        for ts in steps[1:]:
            run = [*run, ts] if ts - run[-1] == step_s else [ts]
            best = max(best, run, key=len)
        span = best[-1] - best[0]
        if span >= RISE_MIN_SPAN_S:
            gain = head.temperature[best[-1]] - head.temperature[best[0]]
            speeds.append(gain * HOUR_S / span)
    if speeds:
        result["mornings"] = len(speeds)
        result["relay_checked"] = checked
        if len(speeds) >= RISE_MIN_MORNINGS:
            result["c_per_h"] = _round(median(speeds))
    return result


def head_indicators(
    head: HeadSeries,
    occupancy: Occupancy,
    tz: tzinfo,
    *,
    step_s: float = HOUR_S,
    relay_on: Series | None = None,
) -> dict[str, Any]:
    """Indicators and reading of one radiator over the occupied hours."""
    return _head_result(head, occupancy, tz, step_s, relay_on)[0]


def _head_result(
    head: HeadSeries,
    occupancy: Occupancy,
    tz: tzinfo,
    step_s: float,
    relay_on: Series | None,
) -> tuple[dict[str, Any], HeadSamples]:
    comfort = comfort_setpoint(head.setpoint, step_s) if head.setpoint else None
    samples = _collect(head, occupancy, _Clock(tz), comfort)
    full = samples.full
    judged = bool(full)
    stalled = [
        _lacks(v, t, sp) and not rising
        for (_, v, t, sp), rising in zip(full, samples.rising, strict=True)
    ]
    result: dict[str, Any] = {
        "reading": UNKNOWN,
        "confidence": _no_confidence([]),
        "days": len({s[0] for s in full} if judged else samples.valve_days),
        "coverage": None,
        "setpoint": _round(fmean(s[3] for s in full) if judged else None, 1),
        "temperature": _round(fmean(samples.temperature) if samples.temperature else None, 1),
        "gap": _round(fmean(s[2] - s[3] for s in full) if judged else None),
        "head_temperature": _round(fmean(t for _, t in samples.own) if samples.own else None, 1),
        "valve_mean": _round(fmean(samples.valve) if samples.valve else None, 1),
        "full_open_share": _share(v >= FULL_OPEN_PCT for v in samples.valve),
        "nearly_closed_share": _share(v <= NEARLY_CLOSED_PCT for v in samples.valve),
        "short_share": _share(_lacks(v, t, sp) for _, v, t, sp in full),
        # The part of it where the room was not warming up either.
        "stalled_share": _share(stalled),
        "rise": rise_speed(head, occupancy, tz, step_s=step_s, relay_on=relay_on),
        "no_rise": None,
        "throttle_candidate": False,
        "calibration": head.calibration,
    }

    missing = []
    if not occupancy.known:
        missing.append("occupancy_unknown")
    if not head.valve:
        missing.append("no_valve_history")
    if not head.temperature:
        missing.append("no_temperature_history")
    if missing:
        result["confidence"] = _no_confidence(missing)
        return result, samples

    assert occupancy.start_hour is not None and occupancy.end_hour is not None
    hours_per_day = occupancy.end_hour - occupancy.start_hour
    expected = len(occupancy.days) * hours_per_day * HOUR_S / step_s - samples.off_comfort
    used = len(full) if judged else len(samples.valve)
    result["coverage"] = _round(min(1.0, used / expected)) if expected > 0 else None

    if comfort is not None and comfort < HEATED_MIN_SETPOINT_C:
        result["reading"] = HEAD_NOT_HEATED
        result["confidence"] = _confidence([])
        return result, samples

    if result["days"] < MIN_DAYS or used * step_s < MIN_HOURS * HOUR_S:
        reasons = ["not_enough_data"]
        if not samples.setpoints:
            reasons.append("setpoint_not_read")
        result["confidence"] = _no_confidence(reasons)
        return result, samples

    reasons = ["hourly_means"] if step_s >= HOUR_S else []
    if result["days"] < GOOD_DAYS:
        reasons.append("few_days")
    if (result["coverage"] or 0.0) < GOOD_COVERAGE:
        reasons.append("gaps")
    if max(samples.temperature, default=0.0) >= SUSPECT_TEMPERATURE_C:
        reasons.append("suspect_temperature")
    if head.calibration in NOT_CALIBRATED:
        # The opening it reports is then not surely the real one.
        reasons.append("valve_not_calibrated")

    if not judged:
        # Without a setpoint nothing says whether the room is warm enough: only the two extremes of
        # the valve are worth a look.
        reasons.append("setpoint_not_read")
        if result["full_open_share"] >= ALWAYS_OPEN_SHARE:
            result["reading"] = HEAD_ALWAYS_OPEN
        elif result["nearly_closed_share"] >= CLOSED_SHARE:
            result["reading"] = HEAD_CLOSED
        else:
            result["confidence"] = _no_confidence(reasons)
            return result, samples
        result["confidence"] = _confidence(reasons)
        return result, samples

    if not head.room_sensor:
        reasons.append("no_room_sensor")
    if result["stalled_share"] >= SHORT_NET_SHARE:
        result["reading"] = HEAD_SHORT_NET
    elif result["stalled_share"] >= SHORT_SOMETIMES_SHARE or (
        # Cold just often enough, and not warming up for half of that time.
        result["short_share"] >= SHORT_SOMETIMES_SHARE
        and 2 * sum(stalled) >= sum(_lacks(v, t, sp) for _, v, t, sp in full)
    ):
        result["reading"] = HEAD_SHORT_SOMETIMES
    elif result["short_share"] >= SHORT_SOMETIMES_SHARE:
        # Cold with the valve fully open, but warming up: late rather than short of heat.
        result["reading"] = HEAD_CATCHING_UP
    elif result["full_open_share"] >= ALWAYS_OPEN_SHARE:
        # Fully open and yet warm enough: head covered or wrongly set, wrong setpoint...
        result["reading"] = HEAD_ALWAYS_OPEN
    elif (
        fmean(s[1] for s in full) < WELL_SERVED_VALVE_PCT
        and fmean(s[2] - s[3] for s in full) >= -SHORT_BELOW_SETPOINT_C
    ):
        result["reading"] = HEAD_WELL_SERVED
        if not head.room_sensor:
            # "At the setpoint" is then read next to the radiator, warmer than the room.
            reasons.append("temperature_near_radiator")
    else:
        result["reading"] = HEAD_NORMAL
    result["confidence"] = _confidence(reasons)
    return result, samples


def _share(flags: Iterable[bool]) -> float | None:
    values = list(flags)
    return round(sum(values) / len(values), 4) if values else None


_Reading = tuple[date, float, float, float]


def _circuit_figures(readings: list[_Reading]) -> dict[str, Any]:
    nearly_closed = _share(r[1] <= NEARLY_CLOSED_PCT for r in readings)
    full_open = _share(r[1] >= FULL_OPEN_PCT for r in readings)
    regulating = _share(NEARLY_CLOSED_PCT < r[1] < FULL_OPEN_PCT for r in readings)
    return {
        "readings": len(readings),
        "nearly_closed_share": nearly_closed,
        "regulating_share": regulating,
        "full_open_share": full_open,
        "valve_median": _round(median(r[1] for r in readings), 1) if readings else None,
        "cold_share": _share(_is_cold(r) for r in readings),
    }


def _mornings(
    heads: list[HeadSeries], occupancy: Occupancy, ready_at: time, tz: tzinfo, step_s: float
) -> dict[str, Any]:
    """What the valves do from the time the rooms must be ready, for ``READY_WINDOW_MIN`` minutes.

    Rooms not asked to be at comfort at that time are left out. A morning is tight when too many
    valves are still fully open, or too many rooms still cold, for the water to be "too hot".
    """
    ready = ready_at.hour * 60 + ready_at.minute
    days = set(occupancy.days)
    readings: dict[date, list[_Reading]] = {}
    read: dict[date, set[str]] = {}
    for head in heads:
        comfort = comfort_setpoint(head.setpoint, step_s)
        if comfort is None:
            continue
        for ts, valve in head.valve.items():
            local = datetime.fromtimestamp(ts, tz)
            start = local.hour * 60 + local.minute
            if not (ready - step_s / 60 < start < ready + READY_WINDOW_MIN):
                continue
            day, temperature, setpoint = (
                local.date(),
                head.temperature.get(ts),
                head.setpoint.get(ts),
            )
            if day not in days or temperature is None or setpoint is None:
                continue
            if setpoint < comfort - AT_COMFORT_TOLERANCE_C:
                continue
            readings.setdefault(day, []).append((day, valve, temperature, setpoint))
            read.setdefault(day, set()).add(head.head_id)
    kept = [day for day in sorted(readings) if len(read[day]) >= MIN_JUDGED_HEADS]
    out = []
    for day in kept:
        full = _share(r[1] >= FULL_OPEN_PCT for r in readings[day]) or 0.0
        cold = _share(_is_cold(r) for r in readings[day]) or 0.0
        tight = full >= TOO_HOT_MAX_FULL_SHARE or cold > TOO_HOT_MAX_COLD_SHARE
        out.append(
            {"day": day.isoformat(), "full_open_share": full, "cold_share": cold, "tight": tight}
        )
    every = [r for day in kept for r in readings[day]]
    tight_mornings = sum(bool(own["tight"]) for own in out)
    return {
        "ready_at": ready_at.strftime("%H:%M"),
        "mornings": len(out),
        "tight_mornings": tight_mornings,
        "tight": tight_mornings >= TIGHT_MORNINGS_SHARE * len(out)
        if len(out) >= MORNING_MIN_DAYS
        else None,
        "full_open_share": _share(r[1] >= FULL_OPEN_PCT for r in every),
        "cold_share": _share(_is_cold(r) for r in every),
        "days": out,
    }


def _exclusion(result: dict[str, Any]) -> str | None:
    """Why a radiator does not count for its circuit, or None."""
    if result["reading"] == HEAD_NOT_HEATED:
        return "not_heated"
    reasons = result["confidence"]["reasons"]
    if "setpoint_not_read" in reasons:
        return "setpoint_not_read"
    return str(reasons[0]) if result["reading"] == UNKNOWN else None


def _is_cold(reading: _Reading) -> bool:
    return reading[2] < reading[3] - COLD_BELOW_SETPOINT_C


def analyse_circuit(
    heads: Iterable[HeadSeries],
    occupancy: Occupancy,
    tz: tzinfo,
    *,
    step_s: float = HOUR_S,
    relay_on: Series | None = None,
    ready_at: time | None = None,
) -> dict[str, Any]:
    """Every radiator's indicators, then the circuit's valves day by day and its reading.

    Only the radiators whose setpoint is read and whose room is heated count for the circuit; the
    others are listed in ``excluded``. Order of the readings: cold everywhere, then imbalance (to be
    corrected before the heating curve), then too hot.

    ``ready_at``: local time the rooms must be warm. Water that is too hot by day can still be just
    enough for the warm-up, so with it the mornings are read too, and "too hot" is only told when
    they have some margin. Without it nothing is assumed: ``morning`` is None, and the reasons say
    that the morning was not checked.

    A day the boiler was probably off is left out and listed in ``left_out_days`` with its figures;
    ``occupancy`` is the one really used. It is kept, and reported in ``suspect_days``, when the
    caller asked for that very day, or when such days are not a minority: a circuit that never heats
    enough looks the same, and that must not be hidden.
    """
    heads = list(heads)
    result = _analyse(heads, occupancy, tz, step_s, relay_on, ready_at)
    result["circuit"]["left_out_days"] = []
    result["occupancy"] = occupancy
    suspect = set(result["circuit"]["suspect_days"])
    if (
        not suspect
        or occupancy.days_source == "request"
        or 2 * len(suspect) >= len(result["circuit"]["days"])
    ):
        return result
    left_out = [own for own in result["circuit"]["days"] if own["day"] in suspect]
    occupancy = replace(
        occupancy, days=tuple(d for d in occupancy.days if d.isoformat() not in suspect)
    )
    result = _analyse(heads, occupancy, tz, step_s, relay_on, ready_at)
    result["circuit"]["left_out_days"] = left_out
    result["occupancy"] = occupancy
    return result


def _analyse(
    heads: list[HeadSeries],
    occupancy: Occupancy,
    tz: tzinfo,
    step_s: float,
    relay_on: Series | None,
    ready_at: time | None,
) -> dict[str, Any]:
    """``analyse_circuit`` over exactly the days of ``occupancy``."""
    results: dict[str, dict[str, Any]] = {}
    readings: list[_Reading] = []
    head_readings: dict[str, list[_Reading]] = {}
    excluded: list[dict[str, str]] = []
    with_sensor = 0
    head_days: dict[str, set[date]] = {}
    head_samples: dict[str, HeadSamples] = {}
    for head in heads:
        result, samples = _head_result(head, occupancy, tz, step_s, relay_on)
        results[head.head_id] = result
        head_days[head.head_id] = samples.valve_days
        head_samples[head.head_id] = samples
        if (reason := _exclusion(result)) is not None:
            excluded.append({"head_id": head.head_id, "reason": reason})
            continue
        head_readings[head.head_id] = samples.full
        readings.extend(samples.full)
        with_sensor += head.room_sensor

    # Only between radiators that are read and heated: they are one another's witnesses.
    for head_id, risen in no_rise(
        [h for h in heads if h.head_id in head_readings],
        occupancy,
        tz,
        step_s=step_s,
        relay_on=relay_on,
    ).items():
        results[head_id]["no_rise"] = risen

    judged = len(head_readings)
    short = [h for h, r in results.items() if r["reading"] in SHORT_READINGS]
    late = [h for h, r in results.items() if r["reading"] == HEAD_CATCHING_UP]
    # More flow would also bring a late room to its setpoint sooner: it counts for the balance.
    if short or late:
        for result in results.values():
            result["throttle_candidate"] = result["reading"] == HEAD_WELL_SERVED
    by_day: dict[date, list[_Reading]] = {}
    for entry in readings:
        by_day.setdefault(entry[0], []).append(entry)

    figures = _circuit_figures(readings)
    daily = {day: _circuit_figures(by_day[day]) for day in sorted(by_day)}
    suspect_days = [
        day
        for day, own in daily.items()
        if own["full_open_share"] >= SUSPECT_DAY_SHARE and own["cold_share"] >= SUSPECT_DAY_SHARE
    ]
    # Such a day can make a radiator look short of heat: its own confidence must say so too.
    for head_id, result in results.items():
        if result["reading"] in (UNKNOWN, HEAD_NOT_HEATED):
            continue
        if head_days[head_id].intersection(suspect_days):
            told = [r for r in result["confidence"]["reasons"] if r != "not_verified_on_site"]
            result["confidence"] = _confidence([*told, "suspect_days"])
    circuit: dict[str, Any] = {
        "reading": UNKNOWN,
        "confidence": _no_confidence([]),
        "judged_heads": judged,
        "excluded": excluded,
        "short_heads": short,
        "late_heads": late,
        **figures,
        "days": [{"day": day.isoformat(), **own} for day, own in daily.items()],
        "suspect_days": [day.isoformat() for day in suspect_days],
        "morning": None
        if ready_at is None or not occupancy.known
        else _mornings(
            [h for h in heads if h.head_id in head_readings], occupancy, ready_at, tz, step_s
        ),
    }
    if not occupancy.known:
        circuit["confidence"] = _no_confidence(["occupancy_unknown"])
        return {"heads": results, "circuit": circuit, "samples": head_samples}
    if judged < MIN_JUDGED_HEADS or len(by_day) < MIN_DAYS:
        # With too few days no head can be judged either: the days are then what is missing.
        enough_days = len(occupancy.days) >= MIN_DAYS
        reason = "too_few_heads" if judged < MIN_JUDGED_HEADS and enough_days else "not_enough_data"
        circuit["confidence"] = _no_confidence([reason])
        return {"heads": results, "circuit": circuit, "samples": head_samples}

    reasons = ["outdoor_and_water_temperature_unknown"]
    if step_s >= HOUR_S:
        reasons.append("hourly_means")
    if suspect_days:
        reasons.append("suspect_days")
    if len(by_day) < GOOD_DAYS:
        reasons.append("few_days")
    if fmean(results[h]["coverage"] or 0.0 for h in head_readings) < GOOD_COVERAGE:
        reasons.append("gaps")
    if 2 * sum(e["reason"] != "not_heated" for e in excluded) > judged:
        reasons.append("many_heads_excluded")
    if (
        2 * sum(h.calibration in NOT_CALIBRATED for h in heads if h.head_id in head_readings)
        > judged
    ):
        reasons.append("valve_not_calibrated")

    cold_heads = sum(
        (_share(_is_cold(r) for r in own) or 0.0) > TOO_COLD_MIN_COLD_SHARE
        for own in head_readings.values()
    )
    lacks_heat = (
        figures["full_open_share"] > TOO_COLD_MIN_FULL_SHARE
        and figures["cold_share"] > TOO_COLD_MIN_COLD_SHARE
    )
    if lacks_heat and cold_heads >= EVERYWHERE_SHARE * judged:
        circuit["reading"] = CIRCUIT_TOO_COLD
    elif (
        (short or late)
        and len(short) + len(late) >= IMBALANCE_MIN_SHORT_SHARE * judged
        and figures["nearly_closed_share"] >= IMBALANCE_MIN_CLOSED_SHARE
    ):
        circuit["reading"] = CIRCUIT_IMBALANCE
    elif (
        figures["full_open_share"] < TOO_HOT_MAX_FULL_SHARE
        and figures["valve_median"] < TOO_HOT_MAX_MEDIAN_PCT
        and figures["cold_share"] <= TOO_HOT_MAX_COLD_SHARE
    ):
        tight = circuit["morning"]["tight"] if circuit["morning"] else None
        circuit["reading"] = CIRCUIT_TOO_HOT_BY_DAY if tight else CIRCUIT_TOO_HOT
        if tight is None:
            reasons.append("morning_not_checked")
        if 2 * with_sensor < judged:
            reasons.append("temperature_near_radiator")
    else:
        circuit["reading"] = CIRCUIT_NO_SIGN
    circuit["confidence"] = _confidence(reasons)
    return {"heads": results, "circuit": circuit, "samples": head_samples}
