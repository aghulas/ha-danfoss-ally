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
