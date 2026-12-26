"""Before / after comparison of an adjustment (contract §3.8): pure logic, synthetic figures."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import pytest

from custom_components.danfoss_ally_cloud import heating_compare as hc

DAY = date(2026, 1, 20)


def _d(offset: int) -> date:
    return DAY + timedelta(days=offset)


def test_windows_leave_the_day_itself_out():
    w = hc.windows(DAY, [], _d(30))
    assert w.before == (_d(-14), DAY)
    assert w.after == (_d(1), _d(15))
    assert (w.cut, w.more_until) == (False, None)


def test_the_days_after_stop_yesterday_and_can_grow():
    w = hc.windows(DAY, [], _d(6))
    assert w.after == (_d(1), _d(6)) and w.more_until == _d(14)
    for today in (0, 1):
        assert hc.windows(DAY, [], _d(today)).after is None


def test_a_side_stops_at_another_adjustment_when_enough_days_are_left():
    w = hc.windows(DAY, [_d(-7), _d(-12), _d(6), _d(9)], _d(30))
    assert w.before == (_d(-6), DAY) and w.after == (_d(1), _d(6))
    assert w.cut and w.more_until is None


def test_a_side_too_short_to_be_cut_keeps_the_other_adjustment():
    w = hc.windows(DAY, [_d(-5), _d(5), DAY], _d(30))
    assert w.before == (_d(-14), DAY) and w.after == (_d(1), _d(15))
    assert not w.cut


def test_part_still_kept_in_detail():
    days = (_d(-14), DAY)
    assert hc.detailed(days, _d(-20)) == days
    assert hc.detailed(days, _d(-9)) == (_d(-9), DAY)
    assert hc.detailed(days, _d(-6)) is None  # six days do not stand for fourteen
    assert hc.detailed((_d(-3), DAY), _d(-3)) == (_d(-3), DAY)  # ... but a short side is whole
    assert hc.detailed(days, _d(3)) is None


def _side(reading: str = "normal", level: str = "medium", **own: Any) -> dict[str, Any]:
    confidence = {"level": level, "reasons": ["not_verified_on_site"]}
    base = {"reading": reading, "confidence": confidence, "setpoint": 20.0}
    return {
        "circuit": {**base, **own},
        "head": {**base, "temperature_source": "head", **own},
        "judged": own.get("judged", ["a", "b", "c"]),
        "left_out_days": own.get("left_out_days", []),
    }


def _compare(kind: str, before: dict, after: dict | None, **kw: Any) -> dict[str, Any]:
    return hc.compare(kind, before, after, **{"others": False, "more_to_come": False, **kw})


def test_a_radiator_can_be_compared_with_a_medium_confidence():
    out = _compare("radiator", _side("short_net"), _side())
    assert out["status"] == "comparable" and out["confidence"]["level"] == "medium"
    assert out["confidence"]["reasons"] == ["weather_not_corrected", "not_verified_on_site"]


def test_a_curve_is_never_more_than_low_as_the_weather_does_the_same():
    out = _compare("curve", _side("water_too_hot"), _side("no_clear_sign"))
    assert out["status"] == "comparable" and out["confidence"]["level"] == "low"


@pytest.mark.parametrize(
    ("kind", "after", "reason"),
    [
        ("radiator", {"setpoint": 19.0}, "setpoint_changed"),
        ("curve", {"setpoint": 19.0}, "setpoint_changed"),
        ("radiator", {"temperature_source": "room_sensor"}, "sensor_changed"),
        ("curve", {"judged": ["a", "b"]}, "heads_changed"),
        ("radiator", {"level": "low"}, "weather_not_corrected"),
    ],
)
def test_what_else_changed_lowers_the_confidence(kind, after, reason):
    out = _compare(kind, _side(), _side(**after))
    assert out["confidence"]["level"] == "low" and reason in out["confidence"]["reasons"]


def test_another_adjustment_makes_the_effect_unattributable():
    out = _compare("radiator", _side(), _side(), others=True)
    assert out["status"] == "not_attributable" and out["confidence"]["level"] == "none"
    assert out["confidence"]["reasons"][0] == "other_change"


@pytest.mark.parametrize(
    ("before", "after", "more", "reasons"),
    [
        (_side(), None, True, ["too_early"]),
        (_side(), _side("unknown"), True, ["too_early"]),
        (_side(), _side("unknown"), False, ["after_unknown"]),
        (_side("unknown"), _side(), False, ["before_unknown"]),
        ({**_side(), "head": None}, {**_side(), "head": None}, False, None),
    ],
)
def test_without_enough_on_a_side_nothing_is_said(before, after, more, reasons):
    out = _compare("radiator", before, after, more_to_come=more, others=True)
    assert out["status"] == "unknown" and out["confidence"]["level"] == "none"
    assert out["confidence"]["reasons"] == (reasons or ["before_unknown", "after_unknown"])


@pytest.mark.parametrize("kind", ["radiator", "curve"])
def test_more_days_left_out_after_the_adjustment_are_told(kind):
    """An adjustment that leaves every room cold looks like a stopped boiler."""
    cold = _side(left_out_days=["2026-01-25"])
    out = _compare(kind, _side(), cold)
    assert "days_left_out" in out["confidence"]["reasons"] and out["confidence"]["level"] == "low"
    for before in (cold, _side(left_out_days=["2026-01-10", "2026-01-11"])):
        assert "days_left_out" not in _compare(kind, before, cold)["confidence"]["reasons"]


@pytest.mark.parametrize(
    ("before", "after"),
    [
        (_side("not_heated"), _side("not_heated")),
        (_side(), _side("not_heated")),
        (_side("not_heated"), None),
    ],
)
def test_nothing_is_said_of_a_radiator_that_is_not_heated(before, after):
    out = _compare("radiator", before, after, more_to_come=True)
    assert out == {"status": "unknown", "confidence": {"level": "none", "reasons": ["not_heated"]}}


# --- The comparison that led to the adjustment, made again ----------------------------------------


def _facts(
    valve: float = 50, gap: float = 0.0, own: float | None = 22.0, **more: Any
) -> dict[str, Any]:
    part = [valve, gap, own]
    return {
        "reading": "normal",
        "confidence": {"level": "medium", "reasons": ["not_verified_on_site"]},
        "setpoint": 20.0,
        "room": "r1",
        "by_sensor": False,
        "parts": [part, part],
        "short_net": [False, False],
        "suspect_own": False,
        **more,
    }


SHORT = {"valve": 95, "gap": -1.0}
AMPLE = {"valve": 30}


def _summary(left_out: tuple[str, ...] = (), **heads: dict[str, Any]) -> dict[str, Any]:
    return {"periods": [[], []], "compared": heads, "left_out_days": list(left_out)}


def _again(
    before: dict[str, Any],
    after: dict[str, Any] | None,
    *places: str,
    pair: list[str] | None = None,
    **kw: Any,
) -> dict[str, Any]:
    comparison = {
        "places": [{"name": p, "heads": [{"head_id": h, "name": h} for h in p]} for p in places],
        "pair": pair,
    }
    options = {"others": False, "more_to_come": False, "division": None, **kw}
    return hc.same_comparison(comparison, before, after, **options)


def test_the_two_are_the_same_on_both_sides_whoever_tells_most_after():
    before = _summary(a=_facts(**AMPLE), b=_facts(**SHORT), c=_facts())
    after = _summary(a=_facts(), b=_facts(), c=_facts(**SHORT))
    out = _again(before, after, "abc", pair=["a", "b"])
    assert (out["before"]["short"], out["after"]["short"]) == ("b", "c")
    assert out["before"]["difference"]["valve_mean"] == -65
    assert out["after"]["difference"]["valve_mean"] == 0  # a and b, not a and c
    # Three and none designated: figures and verdict, no difference between two.
    out = _again(before, after, "abc")
    assert out["pair"] is None and out["after"]["difference"] is None


def test_only_the_radiators_read_on_both_sides_make_the_mean_of_a_place():
    before = _summary(a=_facts(20), b=_facts(60), c=_facts(**SHORT))
    after = _summary(a=_facts(20), b=_facts(reading="unknown"), c=_facts(**SHORT))
    out = _again(before, after, "ab", "c")
    assert out["left_out"] == ["b"] and out["status"] == "comparable"
    assert [s["items"][0]["valve_mean"] for s in (out["before"], out["after"])] == [20, 20]
    assert "heads_left_out" in out["confidence"]["reasons"]
    assert out["confidence"]["level"] == "low"
    # Never read, neither before nor after: said, but the two sides are alike.
    silent = _facts(parts=[None, None])
    out = _again(
        _summary(a=_facts(20), b=silent, c=_facts()),
        _summary(a=_facts(20), b=silent, c=_facts()),
        "ab",
        "c",
    )
    assert out["left_out"] == ["b"] and out["confidence"]["level"] == "medium"


def test_two_sides_with_no_common_radiator_are_not_compared():
    gone = _facts(reading="unknown")
    out = _again(
        _summary(a=_facts(), b=gone, c=_facts()),
        _summary(a=gone, b=_facts(), c=_facts()),
        "ab",
        "c",
    )
    assert out["status"] == "unknown" and out["confidence"]["reasons"] == ["heads_left_out"]
    assert out["before"] is None and out["after"] is None


@pytest.mark.parametrize(
    ("after", "kw", "reasons"),
    [
        (None, {"more_to_come": True}, ["too_early"]),
        (_summary(a=_facts(parts=[None, None])), {"more_to_come": True}, ["too_early"]),
        (_summary(a=_facts()), {}, ["after_unknown"]),
        (_summary(a=_facts(), b=_facts(reading="not_heated")), {}, ["not_heated"]),
        (None, {"division": "volumes_changed"}, ["after_unknown", "volumes_changed"]),
    ],
)
def test_one_side_alone_is_shown_without_a_conclusion(after, kw, reasons):
    out = _again(_summary(a=_facts(**AMPLE), b=_facts(**SHORT)), after, "ab", **kw)
    assert out["status"] == "unknown" and out["confidence"]["reasons"] == reasons
    assert out["before"]["reading"] == "uneven" and out["after"] is None


def test_a_summary_that_never_had_these_radiators_answers_nothing():
    out = _again({"left_out_days": []}, _summary(a=_facts(), b=_facts()), "ab")
    assert out["confidence"]["reasons"] == ["before_unknown"]


@pytest.mark.parametrize(
    ("after", "kw", "reason"),
    [
        (_summary(a=_facts(setpoint=19.0), b=_facts(setpoint=19.0)), {}, "setpoint_changed"),
        (_summary(("2026-01-22",), a=_facts(), b=_facts()), {}, "days_left_out"),
        (_summary(a=_facts(), b=_facts()), {"division": "volumes_changed"}, "volumes_changed"),
    ],
)
def test_what_else_changed_in_the_comparison_lowers_the_confidence(after, kw, reason):
    out = _again(_summary(a=_facts(), b=_facts()), after, "ab", **kw)
    assert out["status"] == "comparable" and out["confidence"]["level"] == "low"
    assert out["confidence"]["reasons"][:2] == ["weather_not_corrected", reason]


def test_another_way_to_measure_gives_no_difference():
    before = _summary(a=_facts(), b=_facts())
    after = _summary(a=_facts(by_sensor=True), b=_facts(by_sensor=True))
    out = _again(before, after, "ab")
    assert out["status"] == "unknown" and out["confidence"]["reasons"] == ["sensor_changed"]
    assert out["before"]["difference"] is None and out["after"]["difference"] is None
    # Two places keep the same way to compare; the sensor is still told.
    after["compared"]["b"]["room"] = "r2"
    out = _again(before, after, "a", "b")
    assert out["status"] == "comparable" and "sensor_changed" in out["confidence"]["reasons"]


def test_another_adjustment_forbids_to_conclude_here_too():
    out = _again(
        _summary(a=_facts(), b=_facts()), _summary(a=_facts(), b=_facts()), "ab", others=True
    )
    assert out["status"] == "not_attributable" and out["confidence"]["level"] == "none"
    assert out["after"]["difference"] is not None


def test_a_place_of_mixed_setpoints_has_none():
    heads = {"a": _facts(setpoint=19.0), "b": _facts(setpoint=21.0, room="r2"), "c": _facts()}
    out = _again(_summary(**heads), _summary(**heads), "ab", "c")
    assert out["before"]["reading"] == "setpoints_differ"
    assert out["before"]["items"][0]["setpoint"] is None and out["status"] == "comparable"
    # The mean of one side only stands for nothing: the setpoints did change.
    after = _summary(**{**heads, "b": _facts(setpoint=19.0, room="r2")})
    out = _again(_summary(**heads), after, "ab", "c")
    assert "setpoint_changed" in out["confidence"]["reasons"]
