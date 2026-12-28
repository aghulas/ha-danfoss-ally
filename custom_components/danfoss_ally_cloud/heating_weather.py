"""Water and outdoor temperature beside what the valves do (contract §3.11).

Pure computation, like ``heating_indicators``: series in, codes and figures out. The two sensors are
chosen by the user (``heating_probes``). They never change the reading of the circuit: they add two
figures to each day, and say whether the valves work alike on the colder and the milder days. That
is a direction for the slope, never a value.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date, datetime, tzinfo
from statistics import fmean, median
from typing import Any

from .heating_indicators import (
    CIRCUIT_TOO_COLD,
    CIRCUIT_TOO_HOT,
    CIRCUIT_TOO_HOT_BY_DAY,
    NEARLY_CLOSED_PCT,
    UNKNOWN,
    Occupancy,
    Series,
)

# --- Choices made here, on one install: not proven elsewhere --------------------------------------
MIN_DAYS_PER_SIDE = 2
GOOD_DAYS_PER_SIDE = 3
MIN_OUTDOOR_GAP_C = 5.0  # between the mean of the colder days and that of the milder ones
CLEAR_VALVE_GAP_PCT = 10.0  # points of median opening between the two
CEILING_FULL_SHARE = 0.50  # above it the valves have no travel left to tell the days apart
RELAY_ON_SHARE = 0.50  # of a step
MIN_DAY_SHARE = 0.50  # of the occupied steps (outdoor), or of the usual valve readings

SLOPE_EVEN = "even"
SLOPE_TOO_FLAT = "too_flat"
SLOPE_TOO_STEEP = "too_steep"
# Readings of the circuit that say the opposite ("by day": do not lower the slope yet).
AGAINST = {
    SLOPE_TOO_FLAT: (CIRCUIT_TOO_HOT, CIRCUIT_TOO_HOT_BY_DAY),
    SLOPE_TOO_STEEP: (CIRCUIT_TOO_COLD, CIRCUIT_TOO_HOT_BY_DAY),
}

UNKNOWN_BOTH = "outdoor_and_water_temperature_unknown"


def _daily(
    series: Series, occupancy: Occupancy, tz: tzinfo, relay_on: Series | None
) -> dict[date, list[float]]:
    """Readings of the occupied hours by day; with ``relay_on``, only while the boiler is called."""
    out: dict[date, list[float]] = {}
    if not occupancy.known:
        return out
    assert occupancy.start_hour is not None and occupancy.end_hour is not None
    for ts, value in series.items():
        # A step the relay's history does not cover is kept: unknown is not "off".
        if relay_on is not None and relay_on.get(ts, 1.0) < RELAY_ON_SHARE:
            continue
        local = datetime.fromtimestamp(ts, tz)
        if occupancy.start_hour <= local.hour < occupancy.end_hour:
            out.setdefault(local.date(), []).append(value)
    return out


def _side(days: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """Colder or milder days together; each day counts once."""
    water = [day["water"] for day in days if day["water"] is not None]
    return {
        "days": [day["day"] for day in days],
        "outdoor": round(fmean(day["outdoor"] for day in days), 1),
        "water": round(fmean(water), 1) if water else None,
        "valve_median": round(fmean(day["valve_median"] for day in days), 1),
        "full_open_share": round(fmean(day["full_open_share"] for day in days), 4),
        "cold_share": round(fmean(day["cold_share"] for day in days), 4),
    }


def _slope(circuit: dict[str, Any]) -> dict[str, Any]:
    """Do the valves open alike whatever the weather? If so the slope follows it well.

    The days are split halfway between the coldest and the mildest one. Both sides need days enough
    and a real difference of weather, else nothing is told.
    """
    out: dict[str, Any] = {"reading": UNKNOWN, "reasons": [], "colder": None, "milder": None}
    if circuit["reading"] == UNKNOWN:
        return {**out, "reasons": ["circuit_unknown"]}
    days = [
        day
        for day in circuit["days"]
        if day["outdoor"] is not None and day["valve_median"] is not None
    ]
    if not days:
        return {**out, "reasons": ["outdoor_not_read"]}
    # A few readings must not weigh as much as a whole day.
    enough = MIN_DAY_SHARE * median(day["readings"] for day in days)
    suspect = set(circuit["suspect_days"])
    days = [day for day in days if day["day"] not in suspect and day["readings"] >= enough]
    if not days:
        return {**out, "reasons": ["suspect_days"]}
    outdoor = [day["outdoor"] for day in days]
    middle = (min(outdoor) + max(outdoor)) / 2
    colder = [day for day in days if day["outdoor"] < middle]
    milder = [day for day in days if day["outdoor"] >= middle]
    if min(len(colder), len(milder)) < MIN_DAYS_PER_SIDE:
        return {**out, "reasons": ["weather_alike"]}
    cold, mild = _side(colder), _side(milder)
    if mild["outdoor"] - cold["outdoor"] < MIN_OUTDOOR_GAP_C:
        return {**out, "reasons": ["weather_alike"]}
    out["colder"], out["milder"] = cold, mild
    if (
        min(cold["full_open_share"], mild["full_open_share"]) > CEILING_FULL_SHARE
        or max(cold["valve_median"], mild["valve_median"]) <= NEARLY_CLOSED_PCT
    ):
        return {**out, "reasons": ["valves_at_their_limit"]}
    gap = cold["valve_median"] - mild["valve_median"]
    if gap >= CLEAR_VALVE_GAP_PCT:
        reading = SLOPE_TOO_FLAT
    elif gap <= -CLEAR_VALVE_GAP_PCT:
        reading = SLOPE_TOO_STEEP
    else:
        reading = SLOPE_EVEN
    if circuit["reading"] in AGAINST.get(reading, ()):
        # Two opposite directions on one page would be worse than none.
        return {**out, "reasons": ["against_circuit"]}
    out["reading"] = reading
    if min(len(colder), len(milder)) < GOOD_DAYS_PER_SIDE:
        out["reasons"].append("few_days")
    return out


def add_weather(
    circuit: dict[str, Any],
    occupancy: Occupancy,
    tz: tzinfo,
    *,
    step_s: float,
    water: Series | None,
    outdoor: Series | None,
    relay_on: Series | None,
) -> None:
    """Add each day's ``water`` and ``outdoor``, and ``slope``, to what ``analyse_circuit`` found.

    ``None``: no such sensor chosen. The occupied hours of the days left out are read too.
    """
    waters = _daily(water or {}, occupancy, tz, relay_on)
    outdoors = _daily(outdoor or {}, occupancy, tz, None)
    expected = (
        (occupancy.end_hour - occupancy.start_hour) * 3600 / step_s
        if occupancy.start_hour is not None and occupancy.end_hour is not None
        else 0
    )
    for own in (*circuit["days"], *circuit["left_out_days"]):
        day = date.fromisoformat(own["day"])
        seen = waters.get(day, [])
        own["water"] = round(fmean(seen), 1) if seen else None
        seen = outdoors.get(day, [])
        enough = seen and len(seen) >= MIN_DAY_SHARE * expected
        own["outdoor"] = round(fmean(seen), 1) if enough else None
    circuit["slope"] = None if outdoor is None else _slope(circuit)

    no_water = all(day["water"] is None for day in circuit["days"])
    no_outdoor = all(day["outdoor"] is None for day in circuit["days"])
    reasons = circuit["confidence"]["reasons"]
    if UNKNOWN_BOTH in reasons and not (no_water and no_outdoor):
        at = reasons.index(UNKNOWN_BOTH)
        reasons[at : at + 1] = (
            ["water_temperature_unknown"]
            if no_water
            else ["outdoor_temperature_unknown"]
            if no_outdoor
            else []
        )
