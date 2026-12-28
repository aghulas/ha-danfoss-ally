"""Rooms that lack heat while the others have margin (contract §3.9): synthetic series."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest

from custom_components.danfoss_ally_cloud import heating_bottleneck as hb
from custom_components.danfoss_ally_cloud import heating_indicators as hi

STEP = 900.0
WEEK = [date(2026, 1, 5) + timedelta(days=i) for i in range(5)]
OCCUPANCY = hi.Occupancy(tuple(WEEK), 9, 16, "request", "request")


def _series(value):
    """``value``: a constant, or a function of (day, hour as a float); None is a gap."""
    out = {}
    for day in WEEK:
        midnight = datetime(day.year, day.month, day.day, tzinfo=UTC).timestamp()
        for i in range(96):
            v = value(day, i / 4) if callable(value) else value
            if v is not None:
                out[midnight + i * STEP] = float(v)
    return out


def _programme(_day, hour):
    return 20.0 if 6 <= hour < 17.5 else 15.0


def _head(head_id, valve=30, temperature=20.0, setpoint=_programme):
    return hi.HeadSeries(head_id, _series(valve), _series(temperature), _series(setpoint))


def _cold(head_id="cold", **kwargs):
    return _head(head_id, **{"valve": 100, "temperature": 18.0, **kwargs})


def _run(heads, places=None, occupancy=OCCUPANCY, **kwargs):
    """Without ``places``, every head is one of its own."""
    places = places or [[h.head_id] for h in heads]
    return hb.bottlenecks(heads, places, occupancy, UTC, **{"step_s": STEP, **kwargs})


def _found(result):
    return [own["place"] for own in result["places"]]


OTHERS = [_head("a"), _head("b"), _head("c")]


def test_names_the_room_short_while_the_others_have_margin():
    assert _run([*OTHERS, _cold()]) == {
        "compared": 4,
        "places": [
            {
                "place": 3,
                "reading": "clear",
                "share": 1.0,
                "hours": 35.0,
                "days": 5,
                "held_days": 5,
            }
        ],
    }


@pytest.mark.parametrize("valve", [100, 75])
def test_no_bottleneck_when_the_others_have_no_margin(valve):
    # All short, or all widely open: the water, not that room.
    others = [_head(i, valve=valve, temperature=18.0 if valve == 100 else 20.0) for i in "abc"]
    assert _run([_cold(), *others]) == {"compared": 4, "places": []}


def test_a_room_warming_up_is_not_short():
    warming = _cold(temperature=lambda _d, h: 13 + 0.3 * h)
    assert _run([warming, *OTHERS]) == {"compared": 4, "places": []}


@pytest.mark.parametrize(
    ("setpoint", "hours"),
    [
        # Changed at noon: left out until 13:30, each day.
        (lambda _d, h: 20.0 if h >= 12 else 19.5, 27.5),
        # A gap at noon: that step, and all those that look back on it.
        (lambda d, h: None if h == 12 else _programme(d, h), 26.2),
    ],
)
def test_time_around_a_setpoint_change_or_a_gap_is_left_out(setpoint, hours):
    (own,) = _run([_cold(setpoint=setpoint), *OTHERS])["places"]
    assert own["hours"] == hours


@pytest.mark.parametrize(
    "says_nothing",
    [
        {"setpoint": lambda _d, h: 20.0 if h < 5 else 15.0},  # at setback
        {"setpoint": 8.0, "temperature": 6.0},  # kept from freezing
        {"setpoint": None},
        {"temperature": 31.0},  # head covered
        {"valve": lambda d, _h: 100 if d <= WEEK[1] else None},  # two days read
    ],
)
def test_a_room_that_says_nothing_is_not_compared(says_nothing):
    assert _run([_cold(**says_nothing), *OTHERS]) == {"compared": 3, "places": []}


def test_all_the_radiators_of_a_place_must_agree():
    places = [["r1", "r2"], ["a"], ["b"], ["c"]]
    assert _found(_run([_cold("r1"), _cold("r2", valve=40), *OTHERS], places)) == []
    assert _found(_run([_cold("r1"), _cold("r2"), *OTHERS], places)) == [0]


def test_two_days_short_are_not_enough():
    cold = _cold(valve=lambda d, _h: 100 if d <= WEEK[1] else 40)
    assert _run([cold, *OTHERS]) == {"compared": 4, "places": []}


@pytest.mark.parametrize(
    ("until", "reading"), [(10, []), (11, ["sometimes"]), (12, ["sometimes"]), (13, ["clear"])]
)
def test_reading_follows_the_time_spent_short(until, reading):
    cold = _cold(valve=lambda _d, h: 100 if h < until else 80)
    assert [own["reading"] for own in _run([cold, *OTHERS])["places"]] == reading


def test_the_most_often_short_comes_first():
    sometimes = _cold("sometimes", valve=lambda _d, h: 100 if h < 11 else 80)
    assert _found(_run([sometimes, _cold(), *OTHERS])) == [1, 0]


def test_relay_off_is_left_out_and_unknown_is_kept():
    heads = [_cold(), *OTHERS]
    assert _run(heads, relay_on=_series(0)) == {"compared": 0, "places": []}
    assert _found(_run(heads, relay_on={})) == [0]


def test_too_few_rooms_or_no_occupancy_says_nothing():
    empty = {"compared": 0, "places": []}
    assert _run([_cold(), _head("a")]) == empty
    assert _run([_cold(), *OTHERS], occupancy=hi.Occupancy()) == empty


def test_unknown_heads_keep_the_positions():
    places = [["gone"], ["cold", "gone"], ["a"], ["b"]]
    assert _found(_run([_cold(), *OTHERS], places)) == [1]
