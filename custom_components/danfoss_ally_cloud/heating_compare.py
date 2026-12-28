"""Before / after comparison of a heating adjustment made by hand (contract §3.8).

Pure: no Home Assistant import, no I/O. The figures are those of ``heating_indicators``, computed
once for the days before the adjustment and once for the days after; here they are only trimmed,
put side by side, and given a status with its reasons. Codes and figures, never sentences.

There is no verdict such as "better": the outdoor temperature is not known, so a milder week can
give the same figures as a good adjustment.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from .heating_indicators import HEAD_NOT_HEATED
from .heating_pairs import compare_places, is_read

KIND_RADIATOR = "radiator"  # lockshield valve of one radiator
KIND_CURVE = "curve"  # heating curve of the circuit

WINDOW_DAYS = 14  # calendar days read on each side, at most
CUT_MIN_DAYS = 5  # a side stops at another adjustment of the circuit if this many days are left
DETAIL_MIN_DAYS = 7  # part of a side whose detail is still kept: enough to stand for that side
SETPOINT_CHANGED_C = 0.5
HEADS_CHANGED_SHARE = 0.10

COMPARABLE = "comparable"
NOT_ATTRIBUTABLE = "not_attributable"
UNKNOWN = "unknown"
NOT_HEATED = "not_heated"

Days = tuple[date, date]  # first day, day after the last one

_DAY = timedelta(days=1)


@dataclass(frozen=True, slots=True)
class Windows:
    """Days to read around an adjustment; its own day, half before and half after, is on no side."""

    before: Days
    after: Days | None  # None: no whole day has passed since
    cut: bool  # a side was shortened to leave out another adjustment
    more_until: date | None  # last day that can still be added to ``after``


def windows(day: date, others: Iterable[date], today: date) -> Windows:
    """``others``: days of the other adjustments of the same circuit.

    A side stops at the nearest of them when enough days are left: the effect of that one is then
    either on both sides or on none. Otherwise the side keeps its whole length, and the caller
    reports the adjustments that fall in it.
    """
    others = set(others)
    first, end = day - WINDOW_DAYS * _DAY, day + (WINDOW_DAYS + 1) * _DAY
    cut = False
    previous = max((o for o in others if first <= o < day), default=None)
    if previous is not None and (day - previous).days > CUT_MIN_DAYS:
        first, cut = previous + _DAY, True
    following = min((o for o in others if day < o < end), default=None)
    if following is not None and (following - day).days > CUT_MIN_DAYS:
        end, cut = following, True
    start, stop = day + _DAY, min(end, today)
    return Windows(
        before=(first, day),
        after=(start, stop) if start < stop else None,
        cut=cut,
        more_until=end - _DAY if today < end else None,
    )


def detailed(days: Days, kept_from: date) -> Days | None:
    """Part of ``days`` the recorder still holds in detail, or None if it is too small a part."""
    first, end = max(days[0], kept_from), days[1]
    if first == days[0] or (end - first).days >= DETAIL_MIN_DAYS:
        return first, end
    return None


_CIRCUIT_KEYS = (
    "reading",
    "confidence",
    "judged_heads",
    "nearly_closed_share",
    "regulating_share",
    "full_open_share",
    "valve_median",
    "cold_share",
    "suspect_days",
)
_HEAD_KEYS = (
    "reading",
    "confidence",
    "days",
    "temperature_source",
    "setpoint",
    "temperature",
    "gap",
    "valve_mean",
    "full_open_share",
    "short_share",
)


def summary(analysis: dict[str, Any], head_id: str | None) -> dict[str, Any]:
    """What a comparison needs of a ``heating/analysis`` result: small enough to be stored."""
    indicators = analysis["indicators"]
    excluded = {e["head_id"] for e in indicators["excluded"]}
    judged = [h for h in analysis["heads"] if h["head_id"] not in excluded]
    setpoints = [h["setpoint"] for h in judged if h["setpoint"] is not None]
    head = next((h for h in analysis["heads"] if h["head_id"] == head_id), None)
    return {
        "first_day": analysis["window"]["first_day"],
        "last_day": analysis["window"]["last_day"],
        "days": analysis["occupancy"]["days"],
        "start_hour": analysis["occupancy"]["start_hour"],
        "end_hour": analysis["occupancy"]["end_hour"],
        "left_out_days": [d["day"] for d in indicators["left_out_days"]],
        "circuit": {
            **{key: indicators[key] for key in _CIRCUIT_KEYS},
            # The late ones too: they were counted so when the first adjustments were noted.
            "short_heads": len(indicators["short_heads"]) + len(indicators["late_heads"]),
            "setpoint": round(sum(setpoints) / len(setpoints), 1) if setpoints else None,
        },
        "head": None
        if head is None
        else {**{key: head[key] for key in _HEAD_KEYS}, "rise": head["rise"]["c_per_h"]},
        "judged": sorted(h["head_id"] for h in judged),
        # Only for an adjustment that a comparison of §3.9 led to: both of its sides.
        **(
            {"periods": analysis["comparisons"]["periods"], "compared": analysis["compared"]}
            if "compared" in analysis
            else {}
        ),
    }


def _subject(side: dict[str, Any] | None, kind: str) -> dict[str, Any] | None:
    return None if side is None else side["head" if kind == KIND_RADIATOR else "circuit"]


def _differences(
    before: dict[str, Any], after: dict[str, Any], own: tuple[dict, dict], kind: str
) -> list[str]:
    """What changed besides the adjustment, as far as the data tell."""
    out = []
    setpoints = [side["setpoint"] for side in own]
    if None not in setpoints and abs(setpoints[0] - setpoints[1]) >= SETPOINT_CHANGED_C:
        out.append("setpoint_changed")
    if kind == KIND_RADIATOR:
        if own[0]["temperature_source"] != own[1]["temperature_source"]:
            out.append("sensor_changed")
    else:
        one, two = set(before["judged"]), set(after["judged"])
        if len(one ^ two) > HEADS_CHANGED_SHARE * len(one | two):
            out.append("heads_changed")
    return out


def compare(
    kind: str,
    before: dict[str, Any],
    after: dict[str, Any] | None,
    *,
    others: bool,
    more_to_come: bool,
) -> dict[str, Any]:
    """Status, confidence and reasons for two summaries of the same hours and the same step.

    ``others``: another adjustment of the circuit falls in the days compared, or on the same day.
    """
    own = (_subject(before, kind), _subject(after, kind))
    if any(side is not None and side["reading"] == NOT_HEATED for side in own):
        # A valve kept closed says nothing of a lockshield valve.
        return {"status": UNKNOWN, "confidence": {"level": "none", "reasons": [NOT_HEATED]}}
    unread = [side is None or side["reading"] == UNKNOWN for side in own]
    if any(unread):
        reasons = ["before_unknown"] if unread[0] else []
        if unread[1]:
            reasons.append("too_early" if more_to_come else "after_unknown")
        return {"status": UNKNOWN, "confidence": {"level": "none", "reasons": reasons}}

    assert after is not None and own[0] is not None and own[1] is not None
    changed = _differences(before, after, (own[0], own[1]), kind)
    if len(after["left_out_days"]) > len(before["left_out_days"]):
        # Boiler off, or an adjustment that leaves every room cold: the figures are the same.
        changed.append("days_left_out")
    told = dict.fromkeys(r for side in own if side for r in side["confidence"]["reasons"])
    reasons = ["weather_not_corrected", *changed, *told]
    if others:
        reasons = ["other_change", *reasons]
        return {"status": NOT_ATTRIBUTABLE, "confidence": {"level": "none", "reasons": reasons}}
    # The weather moves every valve of a circuit, exactly as its heating curve does. For one
    # radiator, the rest of the circuit over the same days shows what the weather did.
    low = kind == KIND_CURVE or changed or any(s["confidence"]["level"] == "low" for s in own if s)
    return {
        "status": COMPARABLE,
        "confidence": {"level": "low" if low else "medium", "reasons": reasons},
    }


# --- The comparison that led to the adjustment ----------------------------------------------------


def _pair_of(comparison: dict[str, Any]) -> list[str | int] | None:
    """The two put side by side, the same before and after; None: more than two, none designated."""
    places = comparison["places"]
    if len(places) == 2:
        return [0, 1]
    if comparison["pair"]:
        return list(comparison["pair"])
    ids = [h["head_id"] for h in places[0]["heads"]]
    return [*ids] if len(ids) == 2 else None


def _complete(comparison: dict[str, Any], heads: set[str]) -> bool:
    """These radiators are enough to make the comparison."""
    places = [heads.intersection(h["head_id"] for h in p["heads"]) for p in comparison["places"]]
    if len(places) == 2:
        return all(places)
    return len(places[0]) >= 2 and heads.issuperset(comparison["pair"] or ())


def _side(comparison: dict[str, Any], summary: dict[str, Any], heads: set[str]) -> dict[str, Any]:
    """The verdict and the figures of the days of ``summary``, over exactly these radiators."""
    told = compare_places(
        [
            [h["head_id"] for h in place["heads"] if h["head_id"] in heads]
            for place in comparison["places"]
        ],
        summary["compared"],
    )
    pair, by_key = _pair_of(comparison), {item["key"]: item for item in told["items"]}
    return {
        **told,
        "periods": summary["periods"],
        "difference": None
        if pair is None
        else {
            key: _minus(by_key[pair[0]][key], by_key[pair[1]][key])
            for key in ("valve_mean", "gap", "head_temperature")
        },
    }


def _minus(one: float | None, two: float | None) -> float | None:
    return None if one is None or two is None else round(one - two, 2)


def same_comparison(
    comparison: dict[str, Any],
    before: dict[str, Any],
    after: dict[str, Any] | None,
    *,
    others: bool,
    more_to_come: bool,
    division: str | None,
) -> dict[str, Any]:
    """The comparison that led to an adjustment, made again before and after it (contract §3.8).

    The radiators are those it had when the adjustment was noted, whatever became of the volumes
    since, and on both sides only those read on both: two different sets are never put side by side.
    ``division``: ``volumes_changed`` when these radiators are no longer divided that way.
    """
    ids = {h["head_id"] for place in comparison["places"] for h in place["heads"]}
    facts = [side.get("compared", {}) if side else {} for side in (before, after)]
    read = [{h for h in ids if is_read(own.get(h))} for own in facts]
    enough = [_complete(comparison, own) for own in read]
    both = read[0] & read[1]
    sides: list[dict[str, Any] | None] = [None, None]
    used = [both, both] if all(enough) else read
    for i, summary in enumerate((before, after)):
        if summary is not None and enough[i] and _complete(comparison, used[i]):
            sides[i] = _side(comparison, summary, used[i])
    result = {
        "places": comparison["places"],
        "pair": _pair_of(comparison),
        "before": sides[0],
        "after": sides[1],
        "left_out": sorted(ids - both) if all(enough) else [],
    }

    def unknown(reasons: list[str]) -> dict[str, Any]:
        told = [*reasons, *([division] if division else [])]
        return {
            **result,
            "status": UNKNOWN,
            "confidence": {"level": "none", "reasons": told},
        }

    unread = [side is None or side["reading"] == UNKNOWN for side in sides]
    if any(unread):
        if all(enough) and not _complete(comparison, both):
            return unknown(["heads_left_out"])
        if any(
            unread[i] and any((own.get(h) or {}).get("reading") == HEAD_NOT_HEATED for h in ids)
            for i, own in enumerate(facts)
        ):
            return unknown([NOT_HEATED])
        reasons = ["before_unknown"] if unread[0] else []
        if unread[1]:
            reasons.append("too_early" if more_to_come else "after_unknown")
        return unknown(reasons)

    one, two = sides
    assert one is not None and two is not None and after is not None
    if one["by_head"] != two["by_head"]:
        # Told apart by their openings on one side, by what the heads read on the other.
        one["difference"] = two["difference"] = None
        return unknown(["sensor_changed"])
    changed = []
    if any(
        (a["setpoint"] is None) != (b["setpoint"] is None)
        or (a["setpoint"] is not None and abs(a["setpoint"] - b["setpoint"]) >= SETPOINT_CHANGED_C)
        for a, b in zip(one["items"], two["items"], strict=True)
    ):
        changed.append("setpoint_changed")
    if any(facts[0][h]["by_sensor"] != facts[1][h]["by_sensor"] for h in both):
        changed.append("sensor_changed")
    if read[0] != read[1]:
        changed.append("heads_left_out")
    if division:
        changed.append(division)
    if len(after["left_out_days"]) > len(before["left_out_days"]):
        changed.append("days_left_out")
    own = [side[h]["confidence"] for side in facts for h in sorted(both)]
    reasons = ["weather_not_corrected", *changed]
    reasons += dict.fromkeys(reason for c in own for reason in c["reasons"])
    if others:
        reasons = ["other_change", *reasons]
        return {
            **result,
            "status": NOT_ATTRIBUTABLE,
            "confidence": {"level": "none", "reasons": reasons},
        }
    low = bool(changed) or any(c["level"] == "low" for c in own)
    return {
        **result,
        "status": COMPARABLE,
        "confidence": {"level": "low" if low else "medium", "reasons": reasons},
    }
