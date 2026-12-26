"""Radiators and rooms compared with one another (contract §3.9), on synthetic series."""

from __future__ import annotations

import json
from datetime import UTC, date, datetime, timedelta

import pytest

from custom_components.danfoss_ally_cloud import heating_indicators as hi
from custom_components.danfoss_ally_cloud import heating_pairs as hp

STEP = 900.0
DAYS = [date(2026, 1, 5) + timedelta(days=i) for i in (0, 1, 2, 3, 7, 8, 9, 10)]
OCCUPANCY = hi.Occupancy(tuple(DAYS), 9, 16, "request", "request")


def _series(old, new=None, days=DAYS):
    """``old`` over the first four days, ``new`` over the others."""
    out = {}
    for day in days:
        value = old if new is None or day <= DAYS[3] else new
        midnight = datetime(day.year, day.month, day.day, tzinfo=UTC).timestamp()
        for i in range(96):
            out[midnight + i * STEP] = float(value)
    return out


def _head(valve, temperature, setpoint=20.0, *, own=None, days=DAYS):
    """``valve`` and ``temperature``: a constant, or (older days, newer days)."""

    def series(value):
        return _series(*(value if isinstance(value, tuple) else (value,)), days=days)

    return {
        "valve": series(valve),
        "temperature": series(temperature),
        "setpoint": _series(setpoint),
        "room_sensor": own is not None,
        "own": series(own) if own is not None else {},
    }


def _compare(occupancy=OCCUPANCY, volumes=None, **rooms):
    """``rooms``: heads by room name, "_" standing for a space."""
    heads, circuit = [], []
    for room, specs in rooms.items():
        ids = [f"{room}#{i}" for i in range(len(specs))]
        heads += [hi.HeadSeries(i, **spec) for i, spec in zip(ids, specs, strict=True)]
        target = {"type": "room", "id": room}
        circuit.append({"target": target, "name": room.replace("_", " "), "head_ids": ids})
    result = hi.analyse_circuit(heads, occupancy, UTC, step_s=STEP)
    out = hp.compare_heads(
        circuit,
        result["heads"],
        result["samples"],
        {h.head_id: h.room_sensor for h in heads},
        result["occupancy"].days,
        step_s=STEP,
        volumes=None if volumes is None else hp.divide(circuit, volumes),
    )
    json.dumps(out)
    del out["facts"]
    return out


SHORT = (95, 19.0)
AMPLE = (30, 20.0)


@pytest.mark.parametrize(
    ("a", "b", "reading"),
    [
        (AMPLE, SHORT, hp.UNEVEN),
        # Better served, but itself widely open: nothing to give.
        ((78, 20.0), (95, 19.0), hp.NO_SPARE),
        # Almost closed: it takes next to nothing already.
        ((3, 20.5), SHORT, hp.NO_SPARE),
        ((20, 20.0), (45, 20.0), hp.HARMLESS),
        # Cold with a valve half open: the head's setting, not the flow.
        ((30, 20.0), (50, 19.0), hp.HARMLESS),
        ((30, 20.0), (38, 20.1), hp.EVEN),
        ((96, 19.9), (99, 19.9), hp.ALL_OPEN),
        # Seen in one of the two periods only.
        (((20, 60), 20.0), (60, 20.0), hp.NOT_CONFIRMED),
        # The difference holds, the lack of heat does not.
        (AMPLE, ((95, 60), (19.0, 20.0)), hp.NOT_CONFIRMED),
        # Both short of heat: nothing to settle between them, and it is not all clear.
        ((75, 18.5), (78, 18.5), hp.SHORT_ALIKE),
        ((96, 18.5), (99, 18.5), hp.SHORT_ALIKE),
    ],
)
def test_two_radiators_then_two_rooms(a, b, reading):
    out = _compare(One=[_head(*a), _head(*b)])
    room = out["rooms"][0]
    assert room["reading"] == reading
    told = reading in (hp.UNEVEN, hp.NO_SPARE, hp.HARMLESS)
    assert (room["favoured"], room["short"]) == (("One#0", "One#1") if told else (None, None))

    # The same two in two rooms, whatever their order.
    for rooms, favoured in (({"A": a, "B": b}, 0), ({"B": b, "A": a}, 1)):
        (pair,) = _compare(**{name: [_head(*spec)] for name, spec in rooms.items()})["pairs"]
        assert pair["reading"] == reading and pair["rooms"] == [0, 1]
        assert pair["favoured"] == (favoured if told else None)
        assert pair["short"] == (1 - favoured if told else None)


def test_heads_on_a_room_sensor_are_told_apart_by_their_own_temperature():
    # Same room temperature for all: the hotter head stands on the radiator that gives off more.
    out = _compare(
        One=[_head(65, 19.5, own=28), _head(90, 19.5, own=26.5), _head(96, 19.5, own=22)]
    )
    room = out["rooms"][0]
    assert (room["reading"], room["favoured"], room["short"]) == (hp.UNEVEN, "One#0", "One#2")
    assert out["head_parts"]["One#0"][0] == {
        "valve_mean": 65.0,
        "gap": -0.5,
        "head_temperature": 28.0,
    }
    # The openings alone say nothing there.
    out = _compare(One=[_head(65, 19.5, own=23), _head(96, 19.5, own=22)])
    assert out["rooms"][0]["reading"] == hp.SHORT_ALIKE
    # The coldest against the hottest, not the least open one.
    room = _compare(
        One=[_head(60, 19.5, own=26), _head(66, 19.5, own=30.5), _head(96, 19.5, own=20)]
    )
    room = room["rooms"][0]
    assert (room["favoured"], room["short"]) == ("One#1", "One#2")
    # The room sensor reads 19.5 °C; the head itself is covered, or badly placed.
    assert room["doubts"] == ["suspect_temperature"]


def test_the_hotter_head_may_be_the_one_whose_valve_is_wide_open():
    out = _compare(One=[_head(74, 19.5, own=26), _head(69, 19.5, own=22)])
    assert out["rooms"][0]["reading"] == hp.SHORT_ALIKE


def test_a_widely_open_radiator_is_never_the_one_to_throttle():
    rooms = {"One": [_head(95, 18.5, own=26), _head(96, 18.5, own=22)], "Two": [_head(*AMPLE)]}
    out = _compare(**rooms)
    assert out["rooms"][0]["reading"] == hp.NO_SPARE
    assert out["to_look_at"] == [[1, 0]]


def test_a_room_with_and_without_sensor():
    # One head judged on the sensor, the other on itself: both read 20 °C, nothing tells them apart.
    mixed = [_head(55, 20.0), _head(95, 19.5, own=20)]
    out = _compare(One=mixed)
    assert out["rooms"][0]["reading"] == hp.SHORT_ALIKE
    # Between rooms: the better served is read next to its radiator, and may be cooler.
    out = _compare(A=[_head(*AMPLE)], B=[_head(95, 19.0, own=22)])
    assert out["pairs"][0]["reading"] == hp.UNEVEN
    assert out["pairs"][0]["doubts"] == ["mixed_sources"]
    out = _compare(A=[_head(30, 20.0, own=23)], B=[_head(*SHORT)])
    assert out["pairs"][0]["doubts"] == []


@pytest.mark.parametrize(("valve", "room"), [(60, 20.0), (96, 19.5)])
def test_a_head_temperature_never_read_settles_nothing(valve, room):
    silent = _head(30, room, own=22)
    silent["own"] = {}
    out = _compare(One=[silent, _head(valve, room, own=22)])
    assert out["rooms"][0]["reading"] == hi.UNKNOWN
    # The lack of heat is still named, without a comparison that cannot be made.
    assert (out["to_look_at"], out["short_alone"]) == ([], [0] if valve == 96 else [])


def _mornings(head, warm=None):
    """Widely open until 13:00, little open later (and at ``warm``)."""
    for ts in head["valve"]:
        late = datetime.fromtimestamp(ts, UTC).hour >= 13
        head["valve"][ts] = 11.0 if late else 95.0
        if late and warm is not None:
            head["temperature"][ts] = warm
    return head


def test_a_radiator_short_of_heat_half_of_the_time_has_nothing_to_give():
    # On a room sensor, then on its own reading with a mean gap that looks fine.
    for a, b in (
        (_mornings(_head(0, 19.2, own=26)), _head(96, 19.2, own=22)),
        (_mornings(_head(0, 19.3), warm=20.5), _head(96, 19.0)),
    ):
        assert _compare(One=[a, b])["rooms"][0]["reading"] == hp.NO_SPARE


def test_a_room_holding_a_cold_radiator_gives_nothing():
    out = _compare(A=[_head(20, 20.3), _head(90, 19.3)], B=[_head(95, 18.8)])
    assert out["pairs"][0]["reading"] == hp.NO_SPARE
    assert out["to_look_at"] == [[0]] and out["short_alone"] == [1]


def test_a_lack_of_heat_is_never_covered_by_two_other_radiators():
    out = _compare(One=[_head(62, 19.75), _head(78, 19.9), _head(72, 19.65)])
    assert out["rooms"][0]["reading"] == hp.SHORT_ALIKE


def test_short_of_heat_half_of_the_time_is_a_lack_of_heat():
    # Fully open and cold every morning: the mean opening alone (62 %) would hide it.
    slow = _mornings(_head(0, 19.2))
    out = _compare(A=[slow], B=[_head(*AMPLE)])
    assert out["pairs"][0]["reading"] == hp.UNEVEN and out["to_look_at"] == [[1, 0]]


def test_other_setpoints_do_not_compare():
    out = _compare(A=[_head(5, 18.5, 18.0)], B=[_head(*SHORT)])
    assert out["pairs"][0]["reading"] == hp.SETPOINTS_DIFFER
    assert out["to_look_at"] == [] and out["short_alone"] == [1]


def test_nothing_is_said_without_two_periods():
    few = hi.Occupancy(tuple(DAYS[:3]), 9, 16, "request", "request")
    out = _compare(few, One=[_head(*AMPLE), _head(*SHORT)], Two=[_head(*AMPLE)])
    assert [r["reading"] for r in out["rooms"]] == [hi.UNKNOWN] * 2
    assert out["pairs"] == [] and out["to_look_at"] == [] and out["short_alone"] == []
    assert out["rooms"][0]["parts"] == [None, None] and out["rooms"][0]["setpoint"] is None
    # A head silent over one period is not compared; its known period is still given.
    out = _compare(One=[_head(*AMPLE), _head(*SHORT, days=DAYS[4:])])
    assert out["rooms"][0]["reading"] == hi.UNKNOWN
    assert out["rooms"][0]["judged_heads"] == ["One#0"]
    parts = out["head_parts"]["One#1"]
    assert parts[0] is None and parts[1]["valve_mean"] == 95.0
    out = _compare(hi.Occupancy(), One=[_head(*AMPLE), _head(*SHORT)])
    assert out["periods"] == [[], []] and out["rooms"][0]["reading"] == hi.UNKNOWN


def test_periods_are_the_older_and_the_newer_days():
    out = _compare(One=[_head(*AMPLE)])
    assert out["periods"] == [[d.isoformat() for d in part] for part in (DAYS[:4], DAYS[4:])]


def test_what_is_worth_a_look_comes_by_missing_degrees():
    out = _compare(
        N_hall=[_head(95, 19.5)],
        N_desk=[_head(40, 20.0)],
        N_shop=[_head(20, 20.0)],
        S_uneven=[_head(*AMPLE), _head(95, 19.2)],
        S_open=[_head(95, 18.8), _head(96, 18.8)],
        W_single=[_head(95, 19.0)],
        W_other=[_head(90, 19.4)],
    )
    # N hall: against the least open of the rooms near it. S open: no room near it can give, so the
    # room itself. The W rooms both lack heat, and the others are elsewhere.
    assert out["to_look_at"] == [[4], [3], [2, 0]]
    assert out["short_alone"] == [5, 6]


def test_names_that_say_no_place_leave_every_room_a_candidate():
    out = _compare(Kitchen=[_head(*SHORT)], Lounge=[_head(*AMPLE)], Office=[_head(20, 20.0)])
    assert out["to_look_at"] == [[2, 0]]


@pytest.mark.parametrize("first_word", ["X0", "X-0", "x-0", "X.0"])
def test_a_place_is_the_same_however_its_name_is_punctuated(first_word):
    # The least open room is elsewhere: only the one of the same place is proposed.
    rooms = {
        f"{first_word} Hall": [_head(*SHORT)],
        "X-0 Desk": [_head(*AMPLE)],
        "Y-2 Shop": [_head(20, 20.0)],
    }
    assert _compare(**rooms)["to_look_at"] == [[1, 0]]


def test_a_first_word_of_signs_only_is_kept_as_written():
    # "-" and "*" are two places.
    rooms = {"- Hall": [_head(*SHORT)], "- Desk": [_head(*AMPLE)], "* Shop": [_head(20, 20.0)]}
    assert _compare(**rooms)["to_look_at"] == [[1, 0]]


def test_doubts():
    for valve, reading in ((95, hp.UNEVEN), (60, hp.HARMLESS)):
        out = _compare(One=[_head(*AMPLE), _head(valve, (19.0, 17.5))])
        assert (out["rooms"][0]["reading"], out["rooms"][0]["doubts"]) == (reading, ["very_cold"])
    # 30 °C read: head covered or badly placed.
    out = _compare(One=[_head(30, 31.0), _head(*SHORT)])
    assert out["rooms"][0]["doubts"] == ["suspect_temperature"]
    assert _compare(One=[_head(*AMPLE), _head(*SHORT)])["rooms"][0]["doubts"] == []


# --- Volumes defined by the user (contract §3.10) ------------------------------------------------


def _volume(name, *heads, room="?"):
    return {
        "id": f"id-{name}",
        "name": name,
        "heads": [{"head_id": h, "name": h, "room": room} for h in heads],
    }


def _divided(volumes, **rooms):
    return _compare(volumes=volumes, **rooms)


def test_without_any_volume_nothing_changes_but_the_names_of_the_places():
    rooms = {
        "E-0_Hall": [_head(*AMPLE), _head(*SHORT)],
        "E-0_Desk": [_head(*SHORT)],
        "F-1_Desk": [_head(30, 20.0, own=26), _head(90, 19.0, own=22)],
    }
    plain, asked = _compare(**rooms), _divided([], **rooms)
    for place, room in zip(asked["rooms"], rooms, strict=True):
        assert place.pop("name") == room.replace("_", " ")
        assert place.pop("head_ids") == [f"{room}#{i}" for i in range(len(rooms[room]))]
        assert (place.pop("volume"), place.pop("absent"), place.pop("moved")) == (None, [], [])
        for part in place["parts"]:
            part["head_temperature"] = None
    for pair in asked["pairs"]:
        assert pair.pop("by_head") is False
    assert asked == plain


def test_a_room_split_in_two_compares_like_two_rooms():
    rooms = {"E-0_WC": [_head(*AMPLE), _head(*SHORT)], "E-0_Hall": [_head(50, 20.0)]}
    out = _divided([_volume("Boys", "E-0_WC#1")], **rooms)
    # What is left keeps the name of the room; the volumes come after.
    assert [(p["name"], p["head_ids"]) for p in out["rooms"]] == [
        ("E-0 WC", ["E-0_WC#0"]),
        ("E-0 Hall", ["E-0_Hall#0"]),
        ("Boys", ["E-0_WC#1"]),
    ]
    assert out["rooms"][2]["target"] is None and out["rooms"][2]["volume"] == "id-Boys"
    # "Boys" says no place, but its radiator is in "E-0".
    assert out["to_look_at"] == [[0, 2]]
    pair = next(p for p in out["pairs"] if p["rooms"] == [0, 2])
    assert (pair["reading"], pair["favoured"], pair["short"]) == (hp.UNEVEN, 0, 2)


def test_a_volume_never_borrows_a_place_from_its_own_name():
    rooms = {
        "E-0_WC": [_head(*SHORT)],
        "E-0_Hall": [_head(50, 20.0)],
        "F-1_Desk": [_head(20, 20.0)],
    }
    out = _divided([_volume("F-1 look-alike", "E-0_WC#0")], **rooms)
    assert out["rooms"][2]["name"] == "F-1 look-alike"
    assert out["to_look_at"] == [[0, 2]]  # "E-0 Hall", not "F-1 Desk"


def test_the_two_halves_of_a_split_room_are_near_each_other():
    """Even when no other room of the circuit starts with the same word."""
    rooms = {"G_nave": [_head(40, 20.0), _head(*SHORT)], "H_far": [_head(20, 20.0)]}
    assert _divided([_volume("choir", "G_nave#1")], **rooms)["to_look_at"] == [[0, 2]]
    # Rooms of one building put together: nothing else is there, so any place may give.
    rooms = {"G_a": [_head(*SHORT)], "G_b": [_head(*SHORT)], "H_far": [_head(20, 20.0)]}
    assert _divided([_volume("G", "G_a#0", "G_b#0")], **rooms)["to_look_at"] == [[0, 1]]


def test_rooms_put_together_compare_their_radiators():
    rooms = {"A": [_head(*AMPLE)], "B": [_head(*SHORT)]}
    (place,) = _divided([_volume("Stairs", "A#0", "B#0")], **rooms)["rooms"]
    assert (place["reading"], place["favoured"], place["short"]) == (hp.UNEVEN, "A#0", "B#0")
    assert place["setpoint"] == 20.0


def test_other_setpoints_in_a_volume_are_said_and_never_averaged():
    rooms = {
        "A": [_head(40, 19.0, 19.0)],
        "B": [_head(40, 21.0, 21.0)],
        "C": [_head(40, 20.0)],
        "D": [_head(95, 18.0)],
    }
    out = _divided([_volume("V", "A#0", "B#0")], **rooms)
    place = out["rooms"][2]
    assert place["reading"] == hp.SETPOINTS_DIFFER and place["setpoint"] is None
    # Their mean, 20 °C, would have passed for the setpoint of C and D.
    assert {tuple(p["rooms"]): p["reading"] for p in out["pairs"]} == {
        (0, 1): hp.UNEVEN,
        (0, 2): hp.SETPOINTS_DIFFER,
        (1, 2): hp.SETPOINTS_DIFFER,
    }
    # Short of heat, with radiators that do not compare: named, not proposed.
    rooms["B"] = [_head(95, 19.0, 21.0)]
    out = _divided([_volume("V", "A#0", "B#0")], **rooms)
    assert out["short_alone"] == [2]


def test_a_confirmed_difference_is_not_hidden_by_a_third_setpoint():
    rooms = {"A": [_head(*AMPLE), _head(*SHORT)], "B": [_head(40, 23.0, 23.0)]}
    (place,) = _divided([_volume("V", "A#0", "A#1", "B#0")], **rooms)["rooms"]
    assert (place["reading"], place["favoured"]) == (hp.UNEVEN, "A#0")


def test_harmless_never_speaks_for_a_radiator_that_was_not_compared():
    rooms = {"A": [_head(20, 20.0), _head(45, 20.0)], "B": [_head(40, 23.0, 23.0)]}
    (place,) = _divided([_volume("V", "A#0", "A#1", "B#0")], **rooms)["rooms"]
    assert (place["reading"], place["favoured"]) == (hp.SETPOINTS_DIFFER, None)
    assert _compare(**rooms)["rooms"][0]["reading"] == hp.HARMLESS


def test_a_split_room_with_a_sensor_is_still_told_apart_by_the_heads():
    """Both volumes carry the temperature of the one sensor: their gap says nothing."""
    rooms = {"A": [_head(60, 19.5, own=28), _head(95, 19.5, own=22)], "B": [_head(50, 20.0)]}
    out = _divided([_volume("Far", "A#1")], **rooms)
    pairs = {tuple(p["rooms"]): p for p in out["pairs"]}
    assert pairs[0, 2]["by_head"] and pairs[0, 2]["reading"] == hp.UNEVEN
    assert not pairs[0, 1]["by_head"]
    assert [p["head_temperature"] for p in out["rooms"][2]["parts"]] == [22.0, 22.0]
    rooms["A"] = [_head(60, 19.5, own=23), _head(95, 19.5, own=22)]
    out = _divided([_volume("Far", "A#1")], **rooms)
    pairs = {tuple(p["rooms"]): p for p in out["pairs"]}
    assert pairs[0, 2]["reading"] == hp.SHORT_ALIKE


def test_absent_and_moved_radiators_are_told_and_the_others_still_compared():
    rooms = [{"target": {"type": "room", "id": "r1"}, "name": "One", "head_ids": ["a", "b"]}]
    volume = {
        "id": "v",
        "name": "V",
        "heads": [
            {"head_id": "a", "name": "A", "room": "r1"},
            {"head_id": "b", "name": "B", "room": "r0"},
            {"head_id": "c", "name": "C", "room": "r1"},
            {"head_id": "d", "name": "D", "room": "r1"},
        ],
    }
    (place,) = hp.divide(rooms, [volume], known={"a", "b", "c"})
    assert place["head_ids"] == ["a", "b"] and place["moved"] == ["B"]
    assert [(h["name"], h["known"]) for h in place["absent"]] == [("C", True), ("D", False)]
    # None of its radiators here: the rooms are whole again.
    lost = {**volume, "heads": volume["heads"][2:]}
    (place,) = hp.divide(rooms, [lost])
    assert (place["name"], place["volume"]) == ("One", None)


def test_a_room_without_any_radiator_stays_a_place():
    rooms = [{"target": {"type": "room", "id": "r1"}, "name": "One", "head_ids": []}]
    assert len(hp.divide(rooms, [])) == 1


def test_a_room_without_any_radiator_still_says_its_building_has_another_one():
    """As in 2.12.0: "E-0 Hall" looks for heat in "E-0" only, though nobody can give there."""
    rooms = {"E-0_Hall": [_head(*SHORT)], "E-0_Attic": [], "F-1_Desk": [_head(20, 20.0)]}
    for volumes in (None, []):
        out = _compare(volumes=volumes, **rooms)
        assert (out["to_look_at"], out["short_alone"]) == ([], [0])
