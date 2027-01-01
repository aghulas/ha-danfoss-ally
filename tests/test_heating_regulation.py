"""Heads that seem not to regulate (contract §3.7): pure computation on synthetic series."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, date, datetime, timedelta

import pytest

from custom_components.danfoss_ally_cloud import heating_indicators as hi
from custom_components.danfoss_ally_cloud import heating_regulation as hr

STEP = 900.0
MONDAY = date(2026, 1, 5)
WEEK = [MONDAY + timedelta(days=i) for i in range(5)]
OCCUPANCY = hi.Occupancy(tuple(WEEK), 9, 16, "request", "request")
OPEN, COLD = hr.OPEN_WHILE_WARM, hr.CLOSED_WHILE_COLD
SENSOR = {"room_sensor": True, "own": 25.0}


def _series(value, days=WEEK, step=STEP):
    """``value``: a constant, or a function of (day, hour as a float); None is a gap."""
    out = {}
    for day in days:
        midnight = datetime(day.year, day.month, day.day, tzinfo=UTC).timestamp()
        for i in range(int(86400 / step)):
            v = value(day, i * step / 3600) if callable(value) else value
            if v is not None:
                out[midnight + i * step] = float(v)
    return out


def _wave(base):
    """A temperature that lives: never stuck, always within 0.1 °C above ``base``."""
    return lambda _d, h: base + (0.1 if int(h) % 2 else 0.0)


def _head(head_id="h", valve=50, temperature=21.0, setpoint=20.0, step=STEP, **extra):
    series = {key: _series(extra.pop(key), step=step) for key in ("own", "linked") if key in extra}
    given = (_series(v, step=step) for v in (valve, temperature, setpoint))
    return hi.HeadSeries(head_id, *given, **series, **extra)


def _told(*heads, occupancy=OCCUPANCY, step=STEP):
    return hr.regulation(heads, occupancy, UTC, step_s=step)[heads[0].head_id]


def _code(**kwargs):
    return _told(_head(**kwargs))["code"]


def _for(hours, inside, outside):
    """``inside`` from 10:00 for ``hours`` every day, ``outside`` the rest of the time."""
    return lambda _d, h: inside if 10 <= h < 10 + hours else outside


# --- The two signs --------------------------------------------------------------------------------


def test_open_while_warm_and_closed_while_cold():
    days = [day.isoformat() for day in WEEK]
    assert _told(_head(valve=50, temperature=21.0)) == {
        "code": OPEN,
        "days": 5,
        "flagged_days": days,
        "reasons": ["no_room_sensor"],
    }
    told = _told(_head(valve=10, temperature=19.0))
    assert told["code"] == COLD and told["flagged_days"] == days


@pytest.mark.parametrize(
    ("valve", "temperature"),
    [
        (49.9, 21.0),
        (50, 20.9),
        (10.1, 19.0),
        (10, 19.1),
        # The right way round: open when cold, closed when warm.
        (100, 17.0),
        (0, 23.0),
    ],
)
def test_just_inside_the_thresholds_is_judged_and_fine(valve, temperature):
    assert _told(_head(valve=valve, temperature=temperature)) == {
        "code": None,
        "days": 5,
        "flagged_days": [],
        "reasons": ["no_room_sensor"],
    }


def test_ninety_minutes_a_day_add_up():
    assert _code(temperature=_wave(21.0), valve=_for(1.5, 60, 30)) == OPEN
    assert _code(temperature=_wave(21.0), valve=_for(1.25, 60, 30)) is None
    # Six steps, never two in a row.
    apart = [10, 10.5, 11, 12, 13, 14]
    assert _code(temperature=_wave(21.0), valve=lambda _d, h: 60 if h in apart else 30) == OPEN


def test_three_days_and_a_third_of_the_days():
    assert _code(temperature=_wave(21.0), valve=lambda d, _h: 60 if d in WEEK[:2] else 30) is None
    assert _code(temperature=_wave(21.0), valve=lambda d, _h: 60 if d in WEEK[:3] else 30) == OPEN
    for total, code in ((9, OPEN), (10, None)):
        days = [MONDAY + timedelta(days=i) for i in range(total)]
        valve = _series(lambda d, _h, days=days: 60 if d in days[:3] else 30, days)
        head = hi.HeadSeries("h", valve, _series(_wave(21.0), days), _series(20.0, days))
        told = _told(head, occupancy=replace(OCCUPANCY, days=tuple(days)))
        assert told["days"] == total and told["code"] == code


def test_only_the_occupied_hours_and_days_count():
    assert _code(temperature=_wave(21.0), valve=lambda _d, h: 30 if 9 <= h < 16 else 60) is None
    three = replace(OCCUPANCY, days=tuple(WEEK[2:]))
    told = _told(
        _head(temperature=_wave(21.0), valve=lambda d, _h: 60 if d in WEEK[:3] else 30),
        occupancy=three,
    )
    assert told["days"] == 3 and told["code"] is None


def test_the_sign_seen_on_more_days_is_named_and_the_other_kept():
    def told(warm_days):
        warm = WEEK[:warm_days]
        head = _head(
            valve=lambda d, h: 60 if d in warm and h < 12 else 5 if h >= 13 else 30,
            temperature=lambda d, h: 22.0 if d in warm and h < 12 else 18.0 if h >= 13 else 20.0,
        )
        return _told(head)

    assert told(4)["code"] == COLD and told(4)["reasons"] == ["no_room_sensor", OPEN]
    # As many days of each: closed while cold, and the other one is still told.
    equal = told(5)
    assert equal["code"] == COLD and equal["reasons"] == ["no_room_sensor", OPEN]
    more = _head(
        valve=lambda d, h: 60 if h < 12 else 5 if h >= 13 and d in WEEK[:3] else 30,
        temperature=lambda d, h: 22.0 if h < 12 else 18.0 if h >= 13 else 20.0,
    )
    assert _told(more)["code"] == OPEN and _told(more)["reasons"] == ["no_room_sensor", COLD]


# --- The setpoint ---------------------------------------------------------------------------------


def test_only_a_steady_comfort_setpoint_counts():
    # At setback half of the time: a cool room with a closed valve is then what was asked.
    low = _head(valve=5, temperature=16.0, setpoint=lambda _d, h: 20.0 if h < 9 else 17.0)
    assert _told(low)["days"] == 0
    # The setpoint of a step is its mean: 0.3 °C of change is still the same one.
    for other, steady in ((20.3, True), (20.4, False)):
        told = _told(_head(valve=30, setpoint=lambda _d, h, o=other: o if int(h) % 2 else 20.0))
        assert (told["days"] == 5) is steady
    assert told["reasons"] == ["setpoint_not_steady"]


def test_ninety_minutes_after_a_change_are_left_out():
    # Comfort from 9:00. Valve closed and room cold until 10:30, then 90 minutes more.
    def told(until):
        return _code(
            valve=lambda _d, h: 5 if h < until else 30,
            temperature=_wave(18.0),
            setpoint=lambda _d, h: 20.0 if 9 <= h < 17 else 16.0,
        )

    assert told(11.75) is None
    assert told(12.0) == COLD


def test_a_room_kept_from_freezing_is_not_judged():
    assert _told(_head(valve=0, temperature=12.0, setpoint=14.9)) is None
    assert _code(valve=0, temperature=12.0, setpoint=15.0) == COLD


# --- Several heads, room sensor -------------------------------------------------------------------


def _pair(other, **head):
    room = ("h", "other")
    return _told(_head(room=room, **head), _head("other", temperature=other, room=room))


@pytest.mark.parametrize(
    ("valve", "temperature", "other", "code"),
    [
        (60, 21.0, 20.0, OPEN),  # room 0.5 °C above
        (60, 21.0, 19.9, None),
        (5, 19.0, 20.0, COLD),
        (5, 19.0, 20.1, None),
    ],
)
def test_the_room_must_agree(valve, temperature, other, code):
    told = _pair(other, valve=valve, temperature=temperature)
    assert told["code"] == code and told["days"] == 5


def test_rounding_does_not_miss_a_gap():
    # The mean of 21.4 and 20.2 is 0.49999999999999645 above 20.3.
    room = ("h", "other")
    head = _head(valve=60, temperature=21.4, setpoint=20.3, room=room)
    assert _told(head, _head("other", temperature=20.2, room=room))["code"] == OPEN


def test_a_head_of_the_room_without_a_usable_value_is_no_proof():
    assert _pair(None, valve=60)["reasons"] == ["room_incomplete"]
    assert _pair(30.0, valve=60)["reasons"] == ["room_incomplete"]
    # Not in this circuit: its history was not read.
    assert _told(_head(valve=60, room=("h", "elsewhere")))["reasons"] == ["room_incomplete"]
    # Missing in the afternoon only: the morning is judged.
    told = _pair(lambda _d, h: 21.0 if h < 13 else None, valve=60)
    assert told["code"] == OPEN


def test_the_room_sensor_is_the_reference():
    sensor = {**SENSOR, "room": ("h", "elsewhere")}
    told = _told(_head(valve=60, temperature=21.0, linked=21.0, **sensor))
    assert told["code"] == OPEN and told["reasons"] == []
    told = _told(_head(valve=60, temperature=20.0, linked=20.0, **sensor))
    assert told["code"] is None and told["days"] == 5
    # Beside a hot radiator the head itself may read anything.
    assert _code(valve=5, temperature=19.0, linked=19.0, room_sensor=True, own=31.0) == COLD


def test_a_sensor_without_history_is_never_replaced_by_the_head():
    told = _told(_head(valve=60, temperature=22.0, linked=None))
    assert told == {
        "code": None,
        "days": 0,
        "flagged_days": [],
        "reasons": ["sensor_history_missing"],
    }
    # Three days of it: these are judged, and nothing else.
    some = _told(
        _head(valve=60, temperature=22.0, linked=lambda d, _h: 20 if d in WEEK[:3] else None)
    )
    assert some["days"] == 3 and some["code"] is None


# --- Not judged -----------------------------------------------------------------------------------


def test_a_covered_head_needs_a_room_sensor():
    assert _told(_head(valve=60, covered=True))["reasons"] == ["covered_without_sensor"]
    assert _told(_head(valve=60, covered=True))["days"] == 0
    assert _told(_head(valve=60, covered=True, linked=None))["reasons"] == [
        "sensor_history_missing"
    ]
    assert _code(valve=60, covered=True, linked=21.0) == OPEN


def test_thirty_degrees_at_the_head_are_skipped():
    assert _code(valve=60, temperature=29.9) == OPEN
    assert _told(_head(valve=60, temperature=30.0))["reasons"] == ["suspect_temperature"]
    told = _told(_head(valve=60, temperature=lambda _d, h: 30.0 if h < 15.5 else 22.0))
    assert told["reasons"] == ["not_enough_data", "suspect_temperature"]


def test_a_stuck_temperature_drops_the_day_when_the_valve_moves():
    def told(stuck_hours, moved, **extra):
        # 60 % or more, so that only the days dropped can hide the finding.
        return _told(
            _head(
                valve=lambda _d, h: 60 + moved * (int(h) % 2),
                temperature=lambda _d, h: 22.0 if 9 <= h < 9 + stuck_hours else 22.5 + h / 50,
                **extra,
            )
        )

    assert told(6, 5)["reasons"] == ["temperature_frozen"] and told(6, 5)["days"] == 0
    assert told(5.75, 5)["code"] == OPEN
    # A valve that does not move: a steady room, or the fault itself.
    assert told(6, 0)["code"] == OPEN and told(6, 4)["code"] == OPEN


def test_a_stuck_sensor_and_a_stuck_neighbour_are_not_believed():
    swinging = {"valve": lambda _d, h: 60 + 20 * (int(h) % 2)}
    assert _told(_head(**swinging, linked=22.0))["reasons"] == ["temperature_frozen"]
    room = ("h", "other")
    other = _head("other", **swinging, temperature=22.0, room=room)
    assert _told(_head(valve=60, room=room), other)["reasons"] == ["room_incomplete"]
    # One bad day out of five: the four others are judged.
    told = _told(
        _head(
            **swinging,
            temperature=lambda d, h: 22.0 if d == WEEK[0] else _wave(22.0)(d, h),
        )
    )
    assert told["days"] == 4 and told["code"] == OPEN


def test_a_stuck_sensor_is_dropped_for_every_head_that_shares_it():
    def told(valve, other_valve, other_sensor="s"):
        cold = {"temperature": 18.0, "linked": 18.0}
        head = _head(valve=valve, linked_sensor="s", **cold)
        other = _head("other", valve=other_valve, linked_sensor=other_sensor, **cold)
        return _told(head, other)

    def swinging(_d, h):
        return 20 + 80 * (int(h) % 2)

    assert told(5, swinging)["reasons"] == ["temperature_frozen"]
    assert told(5, swinging)["days"] == 0
    # Two still valves do not move, however far apart; another sensor proves nothing for this one.
    assert told(5, 60)["code"] == COLD
    assert told(5, swinging, "t")["code"] == COLD


def test_not_enough_data_is_never_a_head_that_regulates():
    two = replace(OCCUPANCY, days=tuple(WEEK[:2]))
    assert _told(_head(valve=60), occupancy=two) == {
        "code": None,
        "days": 0,
        "flagged_days": [],
        "reasons": ["not_enough_data"],
    }
    # Five days, 11 h 15 then 12 h 30 in all.
    for end, days in ((11.25, 0), (11.5, 5)):
        told = _told(_head(valve=lambda _d, h, e=end: 60 if 9 <= h < e else None))
        assert told["days"] == days
    assert _told(_head(valve=None))["reasons"] == ["no_valve_history"]
    assert _told(_head(temperature=None))["reasons"] == ["no_temperature_history"]
    assert _told(_head(setpoint=None))["reasons"] == ["setpoint_not_read"]


def test_hourly_means_judge_nothing():
    told = _told(_head(valve=60, step=3600.0), step=3600.0)
    assert told["code"] is None and told["days"] == 0 and told["reasons"] == ["hourly_means"]


def test_nothing_without_the_occupied_hours():
    assert _told(_head(valve=60), occupancy=hi.Occupancy()) is None


def test_the_reading_of_a_head_does_not_change():
    plain = _head(valve=60, temperature=21.0)
    marked = replace(plain, linked={}, covered=True, room=("h", "other"))
    read = [hi.head_indicators(h, OCCUPANCY, UTC, step_s=STEP) for h in (plain, marked)]
    assert read[0] == read[1] and read[0]["reading"] == hi.HEAD_NORMAL
