"""Heating indicators (contract §3.7): pure computation on synthetic series."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, date, datetime, time, timedelta

import pytest

from custom_components.danfoss_ally_cloud import heating_indicators as hi

STEP = 900.0
MONDAY = date(2026, 1, 5)
WEEK = [MONDAY + timedelta(days=i) for i in range(5)]
OCCUPANCY = hi.Occupancy(tuple(WEEK), 9, 16, "request", "request")


def _series(value, days=WEEK, hours=range(24), step=STEP):
    """``value``: a constant, or a function of (day, hour as a float)."""
    out = {}
    for day in days:
        midnight = datetime(day.year, day.month, day.day, tzinfo=UTC).timestamp()
        for i in range(int(86400 / step)):
            hour = i * step / 3600
            if int(hour) in hours:
                v = value(day, hour) if callable(value) else value
                if v is not None:
                    out[midnight + i * step] = float(v)
    return out


def _programme(day, hour):
    return 20.0 if day.weekday() < 5 and 8.5 <= hour < 17.5 else 15.0


def _head(head_id="h", valve=50, temperature=20.0, setpoint=_programme, room_sensor=False):
    return hi.HeadSeries(
        head_id,
        _series(valve),
        _series(temperature),
        _series(setpoint) if setpoint is not None else {},
        room_sensor,
    )


def _read(head, occupancy=OCCUPANCY, **kwargs):
    return hi.head_indicators(head, occupancy, UTC, **{"step_s": STEP, **kwargs})


def _circuit(heads, occupancy=OCCUPANCY, **kwargs):
    return hi.analyse_circuit(heads, occupancy, UTC, **{"step_s": STEP, **kwargs})


# --- One radiator ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("valve", "temperature", "reading"),
    [
        (100, 18.0, hi.HEAD_SHORT_NET),
        # Short of heat two hours out of seven.
        (
            lambda _d, h: 100 if h < 11 else 60,
            lambda _d, h: 18 if h < 11 else 20,
            "short_sometimes",
        ),
        (15, 20.0, hi.HEAD_WELL_SERVED),
        (15, 18.0, hi.HEAD_NORMAL),  # little open but cold: not amply served
        (50, 20.0, hi.HEAD_NORMAL),
        (100, 20.0, hi.HEAD_ALWAYS_OPEN),
    ],
)
def test_head_reading(valve, temperature, reading):
    result = _read(_head(valve=valve, temperature=temperature))
    assert result["reading"] == reading
    assert result["confidence"]["level"] in ("low", "medium")
    assert "not_verified_on_site" in result["confidence"]["reasons"]
    assert result["days"] == 5 and result["coverage"] == 1.0


def test_well_served_is_surer_with_a_room_sensor():
    near = _read(_head(valve=15))["confidence"]
    assert near["level"] == "low" and "temperature_near_radiator" in near["reasons"]
    room = _read(_head(valve=15, room_sensor=True))["confidence"]
    assert room == {"level": "medium", "reasons": ["not_verified_on_site"]}


@pytest.mark.parametrize(
    ("valve", "reading", "level"),
    [
        (100, hi.HEAD_ALWAYS_OPEN, "low"),
        (0, hi.HEAD_CLOSED, "low"),
        (50, hi.UNKNOWN, "none"),
    ],
)
def test_setpoint_not_read(valve, reading, level):
    result = _read(_head(valve=valve, setpoint=None))
    assert result["reading"] == reading
    assert result["confidence"]["level"] == level
    assert "setpoint_not_read" in result["confidence"]["reasons"]
    assert result["short_share"] is None and result["setpoint"] is None


def test_room_kept_from_freezing_is_not_heated():
    assert _read(_head(setpoint=8.0, temperature=9.0))["reading"] == hi.HEAD_NOT_HEATED


def test_too_few_days_gives_no_reading():
    head = _head(valve=100, temperature=17.0)
    two = hi.Occupancy(tuple(WEEK[:2]), 9, 16, "request", "request")
    result = _read(head, two)
    assert result["reading"] == hi.UNKNOWN
    assert result["confidence"] == {"level": "none", "reasons": ["not_enough_data"]}
    three = _read(head, hi.Occupancy(tuple(WEEK[:3]), 9, 16, "request", "request"))
    assert three["reading"] == hi.HEAD_SHORT_NET
    assert three["confidence"]["level"] == "low" and "few_days" in three["confidence"]["reasons"]


def test_gaps_lower_the_confidence():
    result = _read(_head(valve=lambda _d, h: 100 if h < 13 else None, temperature=17.0))
    assert result["reading"] == hi.HEAD_SHORT_NET
    assert result["coverage"] == pytest.approx(4 / 7, abs=0.01)
    assert result["confidence"]["level"] == "low" and "gaps" in result["confidence"]["reasons"]


def test_no_history_or_no_occupancy():
    assert _read(hi.HeadSeries("h"))["confidence"]["reasons"] == [
        "no_valve_history",
        "no_temperature_history",
    ]
    assert _read(_head(), hi.Occupancy())["confidence"]["reasons"] == ["occupancy_unknown"]


def test_suspect_temperature_is_told():
    reasons = _read(_head(temperature=31.0))["confidence"]["reasons"]
    assert "suspect_temperature" in reasons


def test_hours_at_setback_are_left_out():
    """A room whose own day ends at noon: its closed afternoons are not "amply served"."""

    def morning(_day, hour):
        return 20.0 if 8 <= hour < 12 else 15.0

    result = _read(
        _head(valve=lambda _d, h: 100 if h < 12 else 0, temperature=17, setpoint=morning)
    )
    assert result["reading"] == hi.HEAD_SHORT_NET
    assert result["coverage"] == 1.0  # not a gap


def test_hourly_means_hide_short_spells():
    """Fully open 45 minutes out of every hour: seen at 15 minutes, lost in hourly means."""

    def valve(_day, hour):
        return 100 if hour % 1 < 0.75 else 40

    fine = _head(valve=valve, temperature=18.0)
    assert _read(fine)["reading"] == hi.HEAD_SHORT_NET
    hourly = hi.HeadSeries(
        "h",
        *(hi.resample(s.items(), 3600.0, 1) for s in (fine.valve, fine.temperature, fine.setpoint)),
    )
    result = _read(hourly, step_s=3600.0)
    assert result["reading"] == hi.HEAD_NORMAL
    assert result["confidence"]["level"] == "low"
    assert "hourly_means" in result["confidence"]["reasons"]


# --- Warm-up speed --------------------------------------------------------------------------------


def _warming(_day, hour):
    return 15.0 + max(0.0, min(hour, 9.0) - 6.0) * 1.5


def test_rise_speed():
    head = _head(valve=100, temperature=_warming)
    rise = _read(head)["rise"]
    assert rise == {"c_per_h": 1.5, "mornings": 5, "relay_checked": False}
    checked = _read(head, relay_on=_series(1.0))["rise"]
    assert checked == {"c_per_h": 1.5, "mornings": 5, "relay_checked": True}


def test_rise_needs_an_open_valve_the_boiler_and_enough_mornings():
    nothing = {"c_per_h": None, "mornings": 0, "relay_checked": False}
    assert _read(_head(valve=60, temperature=_warming))["rise"] == nothing
    head = _head(valve=100, temperature=_warming)
    assert _read(head, relay_on=_series(0.0))["rise"] == nothing
    two = _head(valve=lambda d, _h: 100 if d in WEEK[:2] else 0, temperature=_warming)
    assert _read(two)["rise"] == {**nothing, "mornings": 2}


def test_rise_keeps_the_longest_run_of_a_morning():
    def valve(_day, hour):
        return 0 if hour == 6.5 else 100

    assert _read(_head(valve=valve, temperature=_warming))["rise"]["c_per_h"] == 1.5


# --- Occupancy ------------------------------------------------------------------------------------


def test_occupancy_from_setpoints_skips_weekend_and_holidays():
    fortnight = [MONDAY + timedelta(days=i) for i in range(14)]
    holiday = WEEK[2]

    def setpoint(day, hour):
        return 15.0 if day == holiday else _programme(day, hour)

    rooms = [_series(setpoint, fortnight), _series(setpoint, fortnight), _series(20, fortnight)]
    found = hi.infer_occupancy(rooms, UTC, step_s=STEP)
    assert holiday not in found.days and len(found.days) == 9
    assert all(day.weekday() < 5 for day in found.days)
    # 8:30-17:30: only whole hours are kept.
    assert (found.start_hour, found.end_hour) == (9, 17)
    assert (found.days_source, found.hours_source) == ("setpoints", "setpoints")


def test_occupancy_request_wins():
    found = hi.infer_occupancy(
        [_series(_programme)],
        UTC,
        step_s=STEP,
        days=WEEK[:3],
        exclude_days=[WEEK[0]],
        start_hour=10,
        end_hour=12,
    )
    assert found.to_dict() == {
        "days": ["2026-01-06", "2026-01-07"],
        "start_hour": 10,
        "end_hour": 12,
        "days_source": "request",
        "hours_source": "request",
    }


@pytest.mark.parametrize("setpoint", [None, 20.0, 8.0])
def test_occupancy_unknown_without_a_programme(setpoint):
    series = [_series(setpoint)] if setpoint is not None else [{}]
    found = hi.infer_occupancy(series, UTC, step_s=STEP)
    assert not found.known
    assert (found.days_source, found.hours_source) == ("unknown", "unknown")


# --- Circuit --------------------------------------------------------------------------------------


def _heads(*specs):
    return [_head(f"h{i}", valve=v, temperature=t) for i, (v, t) in enumerate(specs)]


@pytest.mark.parametrize(
    ("specs", "reading"),
    [
        ([(30, 20.0)] * 4, hi.CIRCUIT_TOO_HOT),
        ([(100, 18.0)] * 4, hi.CIRCUIT_TOO_COLD),
        ([(100, 18.0), (5, 20.0), (50, 20.0), (50, 20.0)], hi.CIRCUIT_IMBALANCE),
        ([(60, 20.0)] * 4, hi.CIRCUIT_NO_SIGN),
        # Cold although the valves are little open: neither too hot nor too cold.
        ([(30, 18.0)] * 4, hi.CIRCUIT_NO_SIGN),
    ],
)
def test_circuit_reading(specs, reading):
    circuit = _circuit(_heads(*specs))["circuit"]
    assert circuit["reading"] == reading
    assert circuit["confidence"]["level"] in ("low", "medium")
    assert circuit["judged_heads"] == 4 and len(circuit["days"]) == 5
    day = circuit["days"][0]
    shares = [day[k] for k in ("nearly_closed_share", "regulating_share", "full_open_share")]
    assert day["day"] == "2026-01-05" and sum(shares) == pytest.approx(1.0)


def test_throttle_candidates_only_when_another_radiator_is_short():
    heads = _circuit(_heads((100, 18.0), (5, 20.0), (50, 20.0)))["heads"]
    assert [h["throttle_candidate"] for h in heads.values()] == [False, True, False]
    heads = _circuit(_heads((50, 20.0), (5, 20.0), (50, 20.0)))["heads"]
    assert not any(h["throttle_candidate"] for h in heads.values())


def test_circuit_excludes_what_it_cannot_judge():
    heads = [
        *_heads(*[(30, 20.0)] * 3),
        _head("no_setpoint", setpoint=None),
        _head("open", valve=100, setpoint=None),
        _head("frost", setpoint=8.0),
        hi.HeadSeries("empty"),
    ]
    circuit = _circuit(heads)["circuit"]
    assert circuit["judged_heads"] == 3
    assert {e["head_id"]: e["reason"] for e in circuit["excluded"]} == {
        "no_setpoint": "setpoint_not_read",
        "open": "setpoint_not_read",
        "frost": "not_heated",
        "empty": "no_valve_history",
    }
    assert circuit["reading"] == hi.CIRCUIT_TOO_HOT
    assert "many_heads_excluded" in circuit["confidence"]["reasons"]


def test_circuit_unknown():
    circuit = _circuit(_heads((30, 20.0)))["circuit"]
    assert circuit["reading"] == hi.UNKNOWN
    assert circuit["confidence"] == {"level": "none", "reasons": ["too_few_heads"]}
    circuit = _circuit(_heads(*[(30, 20.0)] * 4), hi.Occupancy())["circuit"]
    assert circuit["confidence"] == {"level": "none", "reasons": ["occupancy_unknown"]}
    assert circuit["days"] == [] and circuit["valve_median"] is None


FOUND = hi.Occupancy(tuple(WEEK), 9, 16, "setpoints", "setpoints")


def _heads_with_boiler_off(*off):
    """Four radiators, amply heated except on the days ``off``."""
    return [
        _head(
            f"h{i}",
            valve=lambda d, _h: 100 if d in off else 30,
            temperature=lambda d, _h: 12 if d in off else 20,
        )
        for i in range(4)
    ]


def test_circuit_leaves_out_a_day_the_boiler_was_probably_off():
    off = WEEK[4]
    # An iterator: the series are read twice.
    result = _circuit(iter(_heads_with_boiler_off(off)), FOUND)
    circuit = result["circuit"]
    assert circuit["reading"] == hi.CIRCUIT_TOO_HOT
    assert circuit["cold_share"] == 0
    assert circuit["suspect_days"] == []
    assert [d["day"] for d in circuit["days"]] == [d.isoformat() for d in WEEK[:4]]
    [left_out] = circuit["left_out_days"]
    assert left_out["day"] == off.isoformat()
    assert left_out["full_open_share"] == 1 and left_out["cold_share"] == 1
    assert result["occupancy"].days == tuple(WEEK[:4])
    assert result["occupancy"].days_source == "setpoints"
    assert "suspect_days" not in circuit["confidence"]["reasons"]
    for head in result["heads"].values():
        assert head["days"] == 4 and head["coverage"] == 1
        assert head["reading"] == hi.HEAD_NORMAL
        assert "suspect_days" not in head["confidence"]["reasons"]


def test_circuit_with_too_few_days_left_is_unknown():
    days = hi.Occupancy(tuple(WEEK[:3]), 9, 16, "setpoints", "setpoints")
    circuit = _circuit(_heads_with_boiler_off(WEEK[0]), days)["circuit"]
    assert circuit["reading"] == hi.UNKNOWN
    assert circuit["confidence"] == {"level": "none", "reasons": ["not_enough_data"]}
    assert len(circuit["left_out_days"]) == 1


def test_circuit_never_hides_a_lasting_lack_of_heat():
    # Three days out of five, then every day: no longer an odd day, the reading must say it.
    for off in (WEEK[:3], WEEK):
        result = _circuit(_heads_with_boiler_off(*off), FOUND)
        circuit = result["circuit"]
        assert circuit["reading"] == hi.CIRCUIT_TOO_COLD
        assert circuit["suspect_days"] == [d.isoformat() for d in off]
        assert circuit["left_out_days"] == []
        assert result["occupancy"] == FOUND


def test_circuit_counts_a_suspect_day_the_user_asked_for():
    off = WEEK[4]
    heads = _heads_with_boiler_off(off)
    heads.append(_head("idle", valve=lambda d, _h: None if d == off else 30))
    result = _circuit(heads)
    circuit = result["circuit"]
    for head_id, head in result["heads"].items():
        told = "suspect_days" in head["confidence"]["reasons"]
        assert told is (head_id != "idle")  # that one has no reading on that day
        assert head["confidence"]["level"] == "low"  # "idle": only four days
        assert ("few_days" in head["confidence"]["reasons"]) is not told
        assert head["confidence"]["reasons"][-1] == "not_verified_on_site"
    assert circuit["suspect_days"] == [off.isoformat()]
    assert circuit["left_out_days"] == []
    assert result["occupancy"] == OCCUPANCY
    assert circuit["confidence"]["level"] == "low"
    assert "suspect_days" in circuit["confidence"]["reasons"]


def test_circuit_few_days_gaps_and_hourly_means():
    days = hi.Occupancy(tuple(WEEK[:3]), 9, 16, "request", "request")
    heads = [_head(f"h{i}", valve=lambda _d, h: 30 if h < 13 else None) for i in range(3)]
    reasons = _circuit(heads, days)["circuit"]["confidence"]["reasons"]
    assert {"few_days", "gaps"} <= set(reasons) and "hourly_means" not in reasons
    hourly = [
        hi.HeadSeries(f"h{i}", *(_series(v, step=3600.0) for v in (30, 20, _programme)))
        for i in range(3)
    ]
    reasons = _circuit(hourly, step_s=3600.0)["circuit"]["confidence"]["reasons"]
    assert "hourly_means" in reasons


# --- Series helpers -------------------------------------------------------------------------------


def test_step_means():
    changes = [(450.0, 20.0), (0.0, 10.0), (900.0, None), (2300.0, 16.0)]
    # Second step unknown; third known for 400 s of 900: a gap; fourth known.
    assert hi.step_means(changes, 0.0, 3600.0, 900.0) == {0.0: 15.0, 2700.0: 16.0}
    assert hi.step_means([], 0.0, 3600.0, 900.0) == {}
    # A value older than the window counts from its start.
    assert hi.step_means([(-5000.0, 7.0)], 0.0, 900.0, 900.0) == {0.0: 7.0}


def test_resample_needs_enough_values():
    samples = [(0.0, 10.0), (300.0, 20.0), (900.0, 5.0)]
    assert hi.resample(samples, 900.0, 2) == {0.0: 15.0}


# --- The morning, and the valves' calibration -----------------------------------------------------

READY = time(8, 30)


def _slow(day, hour):
    """Fully open until 09:00, little open by day."""
    return 100 if hour < 9 else 30


def _by_day(valve, **kwargs):
    heads = [_head(f"h{i}", valve=valve) for i in range(4)]
    return _circuit(heads, **kwargs)["circuit"]


def test_too_hot_is_not_told_when_the_mornings_have_no_margin():
    circuit = _by_day(_slow, ready_at=READY)
    assert circuit["reading"] == hi.CIRCUIT_TOO_HOT_BY_DAY
    morning = circuit["morning"]
    assert (morning["ready_at"], morning["mornings"], morning["tight_mornings"]) == ("08:30", 5, 5)
    assert morning["tight"] is True and morning["full_open_share"] == 1.0
    assert "morning_not_checked" not in circuit["confidence"]["reasons"]

    easy = _by_day(30, ready_at=READY)
    assert easy["reading"] == hi.CIRCUIT_TOO_HOT and easy["morning"]["tight"] is False


def test_morning_is_never_assumed():
    circuit = _by_day(_slow)
    assert circuit["morning"] is None and circuit["reading"] == hi.CIRCUIT_TOO_HOT
    assert "morning_not_checked" in circuit["confidence"]["reasons"]
    # The rooms are not at comfort yet at that time: nothing is read, so nothing is told.
    early = _by_day(_slow, ready_at=time(6, 0))
    assert early["morning"]["mornings"] == 0 and early["morning"]["tight"] is None
    assert early["morning"]["full_open_share"] is None
    assert "morning_not_checked" in early["confidence"]["reasons"]


def test_morning_is_tight_from_half_of_the_mornings():
    def on(days):
        return _by_day(lambda d, h: 100 if h < 9 and d in WEEK[:days] else 30, ready_at=READY)

    assert on(2)["morning"]["tight"] is False
    three = on(3)["morning"]
    assert (
        three["tight"] is True and [d["tight"] for d in three["days"]] == [True] * 3 + [False] * 2
    )


def test_morning_reads_the_cold_rooms_and_only_the_half_hour():
    def temperature(_day, hour):
        return 18.0 if hour < 9 else 20.0

    heads = [_head(f"h{i}", valve=30, temperature=temperature) for i in range(4)]
    assert _circuit(heads, ready_at=READY)["circuit"]["morning"]["cold_share"] == 1.0
    assert _circuit(heads, ready_at=time(9, 0))["circuit"]["morning"]["cold_share"] == 0.0


def test_morning_with_hourly_means():
    occupancy = hi.Occupancy(tuple(WEEK), 9, 16, "request", "request")
    heads = [
        hi.HeadSeries(f"h{i}", *(_series(v, step=3600.0) for v in (_slow, 20.0, 20.0)))
        for i in range(3)
    ]
    circuit = hi.analyse_circuit(heads, occupancy, UTC, step_s=3600.0, ready_at=READY)["circuit"]
    assert circuit["morning"]["mornings"] == 5 and circuit["morning"]["full_open_share"] == 1.0


@pytest.mark.parametrize(
    ("calibration", "doubt"),
    [("none", True), ("lost", True), ("found", False), ("in_progress", False), (None, False)],
)
def test_valve_not_calibrated_lowers_the_confidence(calibration, doubt):
    heads = [replace(_head(f"h{i}", room_sensor=True), calibration=calibration) for i in range(3)]
    result = _circuit(heads)
    head = result["heads"]["h0"]
    assert head["calibration"] == calibration and head["reading"] == hi.HEAD_NORMAL
    for confidence in (head["confidence"], result["circuit"]["confidence"]):
        assert ("valve_not_calibrated" in confidence["reasons"]) is doubt
        assert confidence["level"] == ("low" if doubt else "medium")


def test_one_valve_not_calibrated_does_not_weigh_on_the_circuit():
    heads = [_head(f"h{i}") for i in range(3)]
    heads[0] = replace(heads[0], calibration="none")
    assert "valve_not_calibrated" not in _circuit(heads)["circuit"]["confidence"]["reasons"]


# --- Catching up, not heating ---------------------------------------------------------------------


def _warming_all_day(_day, hour):
    """Cold at 6:00, 0.5 °C more every hour, up to 19.4 °C."""
    return min(19.4, 15.0 + 0.5 * (hour - 6))


def test_a_cold_room_that_warms_up_is_late_not_short():
    result = _read(_head(valve=100, temperature=_warming_all_day))
    assert result["short_share"] == 1.0 and result["stalled_share"] < 0.2
    assert result["reading"] == hi.HEAD_CATCHING_UP


def test_a_slow_drift_is_still_a_lack_of_heat():
    result = _read(_head(valve=100, temperature=lambda _d, h: 17.0 + 0.1 * (h - 6)))
    assert result["reading"] == hi.HEAD_SHORT_NET


def test_a_gap_in_the_history_never_hides_a_lack_of_heat():
    # One reading every two hours: an hour before is never known.
    head = _head(valve=100, temperature=lambda d, h: _warming_all_day(d, h) if int(h) % 2 else None)
    result = _read(head)
    assert result["stalled_share"] == result["short_share"] == 1.0


def test_late_radiators_count_for_the_balance_and_are_told_apart():
    heads = [_head("late", valve=100, temperature=_warming_all_day)]
    heads += [_head(f"h{i}", valve=5) for i in range(3)]
    result = _circuit(heads)
    circuit = result["circuit"]
    assert circuit["short_heads"] == [] and circuit["late_heads"] == ["late"]
    assert circuit["reading"] == hi.CIRCUIT_IMBALANCE
    assert result["heads"]["h0"]["throttle_candidate"] is True


def _dead(**kwargs):
    return _head("dead", **{"valve": 100, "temperature": 17.0, "setpoint": 20.0, **kwargs})


def _others(n=3, **kwargs):
    given = {"valve": 100, "temperature": _warming_all_day, "setpoint": 20.0, **kwargs}
    return [_head(f"h{i}", **given) for i in range(n)]


def test_a_radiator_that_never_warms_its_room_is_told():
    result = _circuit([_dead(), *_others()])["heads"]
    told = result["dead"]["no_rise"]
    assert told["not_heating"] is True and told["days"] == len(told["failed_days"]) == 5
    assert result["h0"]["no_rise"]["not_heating"] is False


@pytest.mark.parametrize(
    ("dead", "others"),
    [
        ({}, {"temperature": 17.0}),  # nobody warms up: no heat in the circuit
        ({}, {"n": 2}),  # too few witnesses
        ({}, {"valve": 40}),  # witnesses not open enough to tell
        ({"valve": 60}, {}),  # it does not ask for all the heat
        ({"temperature": 19.8}, {}),  # warm enough
        ({"setpoint": 10.0, "temperature": 8.0}, {}),  # kept from freezing
    ],
)
def test_not_heating_is_not_told_when_nothing_proves_it(dead, others):
    result = _circuit([_dead(**dead), *_others(**others)])["heads"]
    assert not (result["dead"]["no_rise"] or {}).get("not_heating")


def test_not_heating_needs_most_of_the_days():
    # Two days without a rise out of five: a door left open looks the same.
    first = sorted(OCCUPANCY.days)[:2]
    dead = _dead(temperature=lambda d, h: 17.0 if d in first else _warming_all_day(d, h))
    told = _circuit([dead, *_others()])["heads"]["dead"]["no_rise"]
    assert told["not_heating"] is False and len(told["failed_days"]) == 2


def test_not_heating_is_not_read_while_the_boiler_relay_is_off():
    heads = [_dead(), *_others()]
    off = _circuit(heads, relay_on=_series(0.0))["heads"]["dead"]["no_rise"]
    assert off == {"days": 0, "failed_days": [], "not_heating": False}
    on = _circuit(heads, relay_on=_series(1.0))["heads"]["dead"]["no_rise"]
    assert on["not_heating"] is True


def test_a_head_that_warms_up_heats_even_if_the_room_sensor_does_not():
    dead = replace(_dead(room_sensor=True), own=_series(_warming_all_day))
    assert _circuit([dead, *_others()])["heads"]["dead"]["no_rise"]["failed_days"] == []


def _told(dead, *others):
    return _circuit([dead, *(others or _others())])["heads"]["dead"]["no_rise"]


@pytest.mark.parametrize(
    "temperature",
    [
        # Warm late: nothing until 8:15, then 1.2 °C an hour.
        lambda _d, h: min(20.0, 16.0 + max(0.0, 1.2 * (h - 8.25))),
        # Warm early, then level a little under the setpoint while slower rooms still climb.
        lambda _d, h: min(19.4, 15.0 + max(0.0, h - 6)),
    ],
)
def test_a_radiator_that_warms_its_room_at_another_time_heats(temperature):
    told = _told(_dead(temperature=temperature))
    assert told == {"days": 5, "failed_days": [], "not_heating": False}


def test_a_room_preheated_before_its_setpoint_rises_heats():
    # Up from 16 to 19.3 °C before 8:00 with the setpoint still at setback, then level.
    told = _told(
        _dead(
            temperature=lambda _d, h: min(19.3, 16.0 + max(0.0, 1.8 * (h - 6))),
            setpoint=lambda _d, h: 20.0 if 8 <= h < 17 else 16.0,
        )
    )
    assert told["failed_days"] == [] and told["not_heating"] is False


def test_days_when_the_room_is_warm_enough_count_against_not_heating():
    # Three days of a door left open; the others, at the setpoint with a valve that regulates.
    bad = sorted(OCCUPANCY.days)[:3]
    told = _told(
        _dead(
            valve=lambda d, _h: 100 if d in bad else 40,
            temperature=lambda d, _h: 17.0 if d in bad else 20.0,
        )
    )
    assert told["days"] == 5 and len(told["failed_days"]) == 3 and told["not_heating"] is False


def test_radiators_on_one_room_sensor_are_one_witness():
    hall = [replace(h, room_sensor=True, sensor="hall") for h in _others()]
    assert _told(_dead(), *hall)["not_heating"] is False
    apart = [replace(h, sensor=f"s{i}") for i, h in enumerate(hall)]
    assert _told(_dead(), *apart)["not_heating"] is True
    # The other way round: a flat hall with many radiators does not hide a dead one.
    flat = [
        replace(_head(f"f{i}", valve=100, temperature=17.0), room_sensor=True, sensor="hall")
        for i in range(8)
    ]
    assert _told(_dead(), *_others(), *flat)["not_heating"] is True


def test_a_gap_at_the_head_does_not_prove_that_it_does_not_heat():
    own = _series(lambda d, h: None if h == 10 else 19.0)
    told = _told(replace(_dead(room_sensor=True), own={}))
    assert told["days"] == 0 and told["not_heating"] is False
    # The windows without the gap still tell.
    assert _told(replace(_dead(room_sensor=True), own=own))["not_heating"] is True


def test_a_room_mostly_level_while_cold_is_short_not_late():
    # Up to 8:15 it warms, then stays 1 °C under the setpoint until 10:30.
    head = _head(
        valve=lambda _d, h: 100 if h < 10.5 else 50,
        temperature=lambda _d, h: 18.7 if h < 8.25 else 19.0 if h < 10.5 else 20.0,
        setpoint=20.0,
    )
    result = _read(head)
    assert result["stalled_share"] < 0.2 <= result["short_share"]
    assert result["reading"] == hi.HEAD_SHORT_SOMETIMES


def test_no_rise_says_nothing_without_the_occupied_hours():
    out = hi.no_rise([_dead()], replace(OCCUPANCY, start_hour=None, end_hour=None), UTC)
    assert out["dead"]["not_heating"] is False
