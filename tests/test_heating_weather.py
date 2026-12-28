"""Water and outdoor temperature beside the valves (contract §3.11): figures only, no recorder."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest

from custom_components.danfoss_ally_cloud import heating_weather as hw
from custom_components.danfoss_ally_cloud.heating_indicators import Occupancy

FIRST = date(2026, 1, 5)
HOUR = 3600.0
HOURS = range(9, 16)
OUTSIDE = (1.0, 2.0, 1.5, 10.0, 9.0, 11.0)


def _day(i: int) -> date:
    return FIRST + timedelta(days=i)


def _series(values: Any, hours: range = range(24)) -> dict[float, float]:
    """``values[i]`` during the occupied hours of day ``i``, 99 °C outside of them."""
    return {
        datetime(_day(i).year, _day(i).month, _day(i).day, hour, tzinfo=UTC).timestamp(): (
            value if hour in HOURS else 99.0
        )
        for i, value in enumerate(values)
        if value is not None
        for hour in hours
    }


def _circuit(medians: Any, full: float = 0.2, **fields: Any) -> dict[str, Any]:
    return {
        "reading": "no_clear_sign",
        "confidence": {"level": "medium", "reasons": [hw.UNKNOWN_BOTH, "not_verified_on_site"]},
        "days": [
            {
                "day": _day(i).isoformat(),
                "readings": 100,
                "valve_median": median,
                "full_open_share": full,
                "cold_share": 0.1,
            }
            for i, median in enumerate(medians)
        ],
        "left_out_days": [],
        "suspect_days": [],
        **fields,
    }


def _add(circuit: dict[str, Any], water: Any = None, outdoor: Any = None, **fields: Any) -> Any:
    occupancy = Occupancy(tuple(_day(i) for i in range(6)), HOURS.start, HOURS.stop)
    values = {"step_s": HOUR, "relay_on": None, **fields}
    hw.add_weather(circuit, occupancy, UTC, water=water, outdoor=outdoor, **values)
    return circuit


@pytest.mark.parametrize(
    ("medians", "reading"),
    [
        ((50, 52, 51, 49, 50, 48), "even"),
        ((70, 72, 71, 49, 50, 48), "too_flat"),
        ((30, 32, 31, 49, 50, 48), "too_steep"),
        ((59.9, 59.9, 59.9, 50, 50, 50), "even"),
        ((60, 60, 60, 50, 50, 50), "too_flat"),
    ],
)
def test_direction_of_the_slope(medians: Any, reading: str) -> None:
    water = _series((60, 61, 62, 50, 51, 49))
    circuit = _add(_circuit(medians), water, _series(OUTSIDE))
    slope = circuit["slope"]
    assert (slope["reading"], slope["reasons"]) == (reading, [])
    assert slope["colder"]["days"] == [_day(i).isoformat() for i in range(3)]
    assert (slope["colder"]["outdoor"], slope["milder"]["outdoor"]) == (1.5, 10.0)
    assert (slope["colder"]["water"], slope["milder"]["water"]) == (61.0, 50.0)
    # Only the occupied hours are read, and the reading of the circuit is left alone.
    assert [d["outdoor"] for d in circuit["days"]] == list(OUTSIDE)
    assert circuit["reading"] == "no_clear_sign"
    assert circuit["confidence"] == {"level": "medium", "reasons": ["not_verified_on_site"]}


@pytest.mark.parametrize(
    ("circuit", "outdoor", "why"),
    [
        (_circuit([50] * 6, reading="unknown"), OUTSIDE, "circuit_unknown"),
        (_circuit([50] * 6), (None,) * 6, "outdoor_not_read"),
        (_circuit([50] * 6), (5, 6, 7, 8, 7, 6), "weather_alike"),
        (_circuit([50] * 6), (1, 11, 11, 11, 11, 11), "weather_alike"),  # one cold day only
        (_circuit([50] * 6), (None, 10, 10, 10, 10, 10), "weather_alike"),
        (_circuit([95] * 6, full=0.7), OUTSIDE, "valves_at_their_limit"),
        (_circuit((2, 2, 2, 8, 8, 8), full=0), OUTSIDE, "valves_at_their_limit"),
        (
            _circuit([95] * 6, suspect_days=[_day(i).isoformat() for i in range(6)]),
            OUTSIDE,
            "suspect_days",
        ),
        (
            _circuit((30, 30, 30, 12, 12, 12), reading="water_too_hot"),
            OUTSIDE,
            "against_circuit",
        ),
        (
            _circuit((12, 12, 12, 30, 30, 30), reading="water_too_hot_by_day"),
            OUTSIDE,
            "against_circuit",
        ),
        (
            _circuit((60, 60, 60, 90, 90, 90), reading="water_too_cold"),
            OUTSIDE,
            "against_circuit",
        ),
    ],
)
def test_nothing_is_told_without_a_real_difference(circuit: Any, outdoor: Any, why: str) -> None:
    slope = _add(circuit, None, _series(outdoor))["slope"]
    assert (slope["reading"], slope["reasons"]) == ("unknown", [why])


def test_a_day_with_hardly_any_valve_reading_does_not_decide() -> None:
    circuit = _circuit((30, 30, 80, 30, 30, 30))
    circuit["days"][2]["readings"] = 4
    slope = _add(circuit, None, _series((0, 1, 1, 10, 11, 12)))["slope"]
    assert (slope["reading"], len(slope["colder"]["days"])) == ("even", 2)


def test_few_days_and_suspect_days() -> None:
    circuit = _circuit((90, 50, 50, 50, 50, 50), suspect_days=[_day(0).isoformat()])
    slope = _add(circuit, None, _series(OUTSIDE))["slope"]
    assert (slope["reading"], slope["reasons"]) == ("even", ["few_days"])
    assert len(slope["colder"]["days"]) == 2 and slope["colder"]["water"] is None


@pytest.mark.parametrize(
    ("water", "outdoor", "reasons"),
    [
        (None, None, [hw.UNKNOWN_BOTH]),
        ({}, {}, [hw.UNKNOWN_BOTH]),
        (None, _series(OUTSIDE), ["water_temperature_unknown"]),
        (_series([50] * 6), None, ["outdoor_temperature_unknown"]),
    ],
)
def test_what_is_still_unknown(water: Any, outdoor: Any, reasons: list[str]) -> None:
    circuit = _add(_circuit([50] * 6), water, outdoor)
    assert circuit["confidence"]["reasons"] == [*reasons, "not_verified_on_site"]
    assert (circuit["slope"] is None) is (outdoor is None)


def test_water_counts_while_the_relay_is_on() -> None:
    water = _series([60] * 6)
    noon = sorted(water)[12]
    water[noon] = 20.0
    relay = {ts: 0.0 if ts == noon else 1.0 for ts in sorted(water)[:24]}
    # The other days are not in the relay's history: they are kept.
    assert [d["water"] for d in _add(_circuit([50] * 6), water, relay_on=relay)["days"]] == [60] * 6
    off = dict.fromkeys(water, 0.0)
    days = _add(_circuit([50] * 6), water, relay_on=off)["days"]
    assert all(d["water"] is None for d in days)


def test_a_day_the_outdoor_sensor_hardly_saw_has_no_mean() -> None:
    outdoor = {**_series((5,), range(9, 12)), **_series((None, 6), range(9, 13))}
    days = _add(_circuit([50] * 2), None, outdoor)["days"]
    assert [d["outdoor"] for d in days] == [None, 6.0]


def test_days_left_out_get_their_figures_too() -> None:
    left = {"day": _day(5).isoformat(), "valve_median": 100.0}
    circuit = _add(_circuit([50] * 5, left_out_days=[left]), _series([60] * 6), _series(OUTSIDE))
    assert (left["water"], left["outdoor"]) == (60.0, 11.0)
    assert _day(5).isoformat() not in circuit["slope"]["milder"]["days"]


def test_unknown_hours() -> None:
    circuit = _circuit([50] * 2)
    outdoor = _series(OUTSIDE)
    hw.add_weather(
        circuit, Occupancy(), UTC, step_s=HOUR, water=outdoor, outdoor=outdoor, relay_on=None
    )
    assert {(d["water"], d["outdoor"]) for d in circuit["days"]} == {(None, None)}
    assert circuit["slope"]["reasons"] == ["outdoor_not_read"]
