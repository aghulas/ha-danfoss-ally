"""Radiators compared with one another, in a volume and between two volumes (contract §3.9).

Pure computation: no Home Assistant import, no I/O; codes and figures, never sentences.

A lockshield valve is set *relatively*: this radiator gives off more than that one. So nothing here
ranks a circuit; two radiators, or two volumes, are put side by side. The occupied days are cut into
two periods, the older days and the newer ones, and a difference counts only if it shows in both:
one week alone names pairs that the next week does not confirm.

A volume is a set of radiators that share the same air: a room, unless the user said otherwise.

What it cannot know: the pipework (which radiators share a riser), and whether the heads of a room
really stand in one volume. A pair is a place to look at, never an order.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Container, Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date
from itertools import combinations
from statistics import fmean
from typing import Any

from .heating_indicators import (
    FULL_OPEN_PCT,
    HEAD_NOT_HEATED,
    HOUR_S,
    NEARLY_CLOSED_PCT,
    SHORT_BELOW_SETPOINT_C,
    SHORT_NET_SHARE,
    SUSPECT_TEMPERATURE_C,
    UNKNOWN,
    HeadSamples,
)

# --- Thresholds: choices made here on one install's history, not a standard -----------------------
PART_MIN_DAYS = 2
PART_MIN_HOURS = 6.0
LESS_OPEN_PCT = 15.0  # this much less open for the same warmth: better served
AS_WARM_C = 0.3
WARMER_C = 0.5  # this much warmer without being more open: better served too
AS_OPEN_PCT = 5.0
# Heads driven by a room sensor all follow the same temperature, so neither the gap nor the opening
# tells them apart; what each head reads next to its own radiator does.
HOTTER_HEAD_C = 2.0
LACK_VALVE_PCT = 70.0  # widely open ...
LACK_GAP_C = -0.3  # ... and still under the setpoint: lacks heat
SPARE_VALVE_PCT = 60.0  # less open than this, at the setpoint: has some flow to give
ALL_OPEN_PCT = 80.0
SAME_SETPOINT_C = 0.5
VERY_COLD_C = -2.0  # rather a window, an extraction or a dead radiator than the balancing

# Readings of a comparison
UNEVEN = "uneven"  # one lacks heat, the other has some to give
NO_SPARE = "no_spare"  # one lacks heat, the other is better served but has nothing to give
SHORT_ALIKE = "short_alike"  # heat is lacking, and no difference between them explains it
HARMLESS = "harmless"  # they differ, and nobody lacks heat
EVEN = "even"
ALL_OPEN = "all_open"  # all widely open: comparing them says nothing
NOT_CONFIRMED = "not_confirmed"  # seen in one period only
SETPOINTS_DIFFER = "setpoints_differ"

Figures = tuple[float, float, float | None]  # opening, gap to the setpoint, head's own temperature
# What a comparison needs of one radiator (``head_facts``): JSON, so that the journal can keep it.
Facts = dict[str, Any]


@dataclass(frozen=True, slots=True)
class _Item:
    """A radiator, or a volume as the mean of its radiators: figures of both periods."""

    key: str
    setpoint: float
    parts: tuple[Figures, Figures]
    # Fully open and cold for half of the time or more, by period: the clear lack of §3.7.
    short_net: tuple[bool, bool]
    # Told apart from the others of its room by what the head itself reads.
    by_head: bool = False
    # Where the room temperature comes from; a volume of several radiators may have both.
    near_radiator: bool = False
    by_sensor: bool = False
    suspect: bool = False
    suspect_own: bool = False  # the same, of what the head itself reads
    rooms: frozenset[str] = frozenset()  # Danfoss rooms of its radiators
    sensor_rooms: frozenset[str] = frozenset()  # those that a room sensor serves
    # Radiators of several rooms with setpoints too far apart: their mean stands for nothing.
    mixed_setpoints: bool = False

    @property
    def valve(self) -> float:
        return fmean(p[0] for p in self.parts)

    @property
    def gap(self) -> float:
        return fmean(p[1] for p in self.parts)

    def lacks(self, part: int) -> bool:
        valve, gap, _ = self.parts[part]
        return self.short_net[part] or (valve >= LACK_VALVE_PCT and gap <= LACK_GAP_C)

    @property
    def always_lacks(self) -> bool:
        return self.lacks(0) and self.lacks(1)

    @property
    def own(self) -> float:
        return fmean(p[2] or 0.0 for p in self.parts)

    @property
    def spares(self) -> bool:
        if any(self.short_net):
            return False
        # An almost closed valve already takes next to nothing: there is no flow to win there.
        if self.by_head:
            # The gap is the room's, so it lacks heat too; but a widely open valve gives nothing.
            return all(NEARLY_CLOSED_PCT < p[0] < LACK_VALVE_PCT for p in self.parts)
        return all(
            NEARLY_CLOSED_PCT < p[0] <= SPARE_VALVE_PCT and p[1] > LACK_GAP_C for p in self.parts
        )


def _better(a: _Item, b: _Item, part: int) -> bool:
    """``a`` is clearly better served than ``b`` over one period."""
    (valve_a, gap_a, own_a), (valve_b, gap_b, own_b) = a.parts[part], b.parts[part]
    if valve_a > valve_b + AS_OPEN_PCT:
        return False
    if a.by_head:
        return own_a is not None and own_b is not None and own_a - own_b >= HOTTER_HEAD_C
    return gap_a - gap_b >= WARMER_C or (
        valve_b - valve_a >= LESS_OPEN_PCT and gap_a >= gap_b - AS_WARM_C
    )


def _result(reading: str, a: _Item | None = None, b: _Item | None = None) -> dict[str, Any]:
    """``a`` is the better served, ``b`` the other one."""
    doubts = []
    if (
        b is not None
        and reading in (UNEVEN, NO_SPARE, HARMLESS)
        and min(p[1] for p in b.parts) <= VERY_COLD_C
    ):
        doubts.append("very_cold")
    if a is not None and b is not None and not a.by_head and a.near_radiator and b.by_sensor:
        # Read next to its radiator, the better served room may be cooler than it looks.
        doubts.append("mixed_sources")
    if any(item is not None and item.suspect for item in (a, b)):
        doubts.append("suspect_temperature")
    return {
        "reading": reading,
        "favoured": a.key if a else None,
        "short": b.key if b else None,
        "doubts": doubts,
    }


def _compare(a: _Item, b: _Item) -> dict[str, Any]:
    if a.mixed_setpoints or b.mixed_setpoints or abs(a.setpoint - b.setpoint) > SAME_SETPOINT_C:
        return _result(SETPOINTS_DIFFER)
    if a.by_head and any(p[2] is None for p in (*a.parts, *b.parts)):
        return _result(UNKNOWN)
    seen = 0
    for best, other in ((a, b), (b, a)):
        better = [_better(best, other, part) for part in (0, 1)]
        seen += any(better)
        if not all(better):
            continue
        if other.always_lacks:
            return _result(UNEVEN if best.spares else NO_SPARE, best, other)
        if best.always_lacks:
            break
        if other.lacks(0) or other.lacks(1):
            return _result(NOT_CONFIRMED)
        return _result(HARMLESS, best, other)
    if a.always_lacks or b.always_lacks:
        return _result(SHORT_ALIKE)
    if min(a.valve, b.valve) >= ALL_OPEN_PCT:
        return _result(ALL_OPEN)
    return _result(NOT_CONFIRMED if seen else EVEN)


def _telling(favoured: _Item, short: _Item) -> tuple[float, float]:
    if short.by_head:
        return short.own, -favoured.own
    return short.gap, favoured.valve


def _several_rooms(items: Iterable[_Item]) -> bool:
    return len(frozenset().union(*(item.rooms for item in items))) > 1


def _compare_inside(items: Sequence[_Item]) -> dict[str, Any]:
    """The comparison that matters most speaks for the volume."""
    if len(items) < 2:
        return _result(UNKNOWN)
    by_key = {item.key: item for item in items}
    results = [_compare(a, b) for a, b in combinations(items, 2)]
    for reading in (UNEVEN, NO_SPARE):
        # The one that lacks the most heat, against the one that has the most to give. On a room
        # sensor the gap is common: the coldest head against the hottest.
        found = [r for r in results if r["reading"] == reading]
        if found:
            return min(found, key=lambda r: _telling(by_key[r["favoured"]], by_key[r["short"]]))
    if any(r["reading"] == UNKNOWN for r in results):
        return _result(UNKNOWN)
    if _several_rooms(items) and any(r["reading"] == SETPOINTS_DIFFER for r in results):
        # The radiators of one room share its setpoint; those of a volume made by hand may not. A
        # radiator that lacks heat beside a better served one is worth telling anyway (above), but
        # any other reading speaks for the whole volume: "harmless" would say nobody lacks heat.
        return _result(SETPOINTS_DIFFER)
    if any(item.always_lacks for item in items):
        return _result(SHORT_ALIKE)
    if all(item.valve >= ALL_OPEN_PCT for item in items):
        return _result(ALL_OPEN)
    if any(r["reading"] == NOT_CONFIRMED for r in results):
        return _result(NOT_CONFIRMED)
    harmless = [r for r in results if r["reading"] == HARMLESS]
    if harmless:
        return max(harmless, key=lambda r: by_key[r["short"]].valve - by_key[r["favoured"]].valve)
    return _result(EVEN)


def _cut(days: Iterable[date]) -> tuple[list[date], list[date]]:
    ordered = sorted(days)
    middle = len(ordered) // 2
    return ordered[:middle], ordered[middle:]


def _figures(samples: HeadSamples, days: Iterable[date], step_s: float) -> Figures | None:
    wanted = set(days)
    full = [s for s in samples.full if s[0] in wanted]
    if len({s[0] for s in full}) < PART_MIN_DAYS or len(full) * step_s < PART_MIN_HOURS * HOUR_S:
        return None
    own = [t for day, t in samples.own if day in wanted]
    return (
        fmean(s[1] for s in full),
        fmean(s[2] - s[3] for s in full),
        fmean(own) if own else None,
    )


def _short_net(samples: HeadSamples, days: Iterable[date]) -> bool:
    wanted = set(days)
    cold = [
        v >= FULL_OPEN_PCT and t < sp - SHORT_BELOW_SETPOINT_C
        for day, v, t, sp in samples.full
        if day in wanted
    ]
    return bool(cold) and sum(cold) >= SHORT_NET_SHARE * len(cold)


def _part_dict(figures: Figures | None) -> dict[str, float | None] | None:
    if figures is None:
        return None
    valve, gap, own = figures
    return {
        "valve_mean": round(valve, 1),
        "gap": round(gap, 2),
        "head_temperature": None if own is None else round(own, 1),
    }


def _place(name: str) -> str:
    """First word of a room's name ("E-0" in "E-0 Hall"): all that tells which rooms are near.

    Compared by its letters and digits: names are typed by hand, and "E0" is the same place.
    """
    word = (name.split() or [""])[0].casefold()
    return "".join(char for char in word if char.isalnum()) or word


def divide(
    rooms: Sequence[Mapping[str, Any]],
    volumes: Iterable[Mapping[str, Any]],
    known: Container[str] = (),
) -> list[dict[str, Any]]:
    """Every radiator of a circuit in exactly one volume (contract §3.10).

    ``volumes``: those the user defined (``id``, ``name``, ``heads``). What they leave of a room
    stays a volume of its own, under the room's name: with none defined, the volumes are the rooms.
    A radiator of a volume that this circuit does not have is ``absent`` from it (``known``: there
    is still such a head, on another circuit); ``moved``: its Danfoss room is not the one it had
    when the volume was defined, which changes nothing to the volume.
    """
    room_of = {h: str(room["target"]["id"]) for room in rooms for h in room["head_ids"]}
    taken: set[str] = set()
    made = []
    for volume in sorted(volumes, key=lambda v: str(v["name"]).casefold()):
        here = [h for h in volume["heads"] if h["head_id"] in room_of]
        if not here:
            continue
        taken.update(h["head_id"] for h in here)
        made.append(
            {
                "volume": volume["id"],
                "target": None,
                "name": volume["name"],
                "head_ids": [h["head_id"] for h in here],
                "absent": [
                    {
                        "head_id": h["head_id"],
                        "name": h["name"],
                        "known": h["head_id"] in known,
                    }
                    for h in volume["heads"]
                    if h["head_id"] not in room_of
                ],
                "moved": [h["name"] for h in here if room_of[h["head_id"]] != h["room"]],
            }
        )
    left = [
        {
            "volume": None,
            "target": room["target"],
            "name": room["name"],
            "head_ids": heads,
            "absent": [],
            "moved": [],
        }
        for room in rooms
        if (heads := [h for h in room["head_ids"] if h not in taken]) or not room["head_ids"]
    ]
    return [*left, *made]


def head_facts(
    samples: HeadSamples,
    periods: Sequence[Iterable[date]],
    result: Mapping[str, Any],
    *,
    room: str,
    by_sensor: bool,
    step_s: float,
) -> Facts:
    """What a comparison needs of one radiator, over the two periods. ``result``: its §3.7 one."""
    parts = [_figures(samples, period, step_s) for period in periods]
    return {
        "reading": result["reading"],
        "confidence": result["confidence"],
        "setpoint": result["setpoint"],
        "room": room,
        "by_sensor": by_sensor,
        "parts": [None if part is None else list(part) for part in parts],
        "short_net": [_short_net(samples, period) for period in periods],
        "suspect_own": max((t for _, t in samples.own), default=0.0) >= SUSPECT_TEMPERATURE_C,
    }


def is_read(facts: Facts | None) -> bool:
    """The radiator can be compared: read in both periods, and heated."""
    return (
        facts is not None
        and None not in facts["parts"]
        and facts["reading"] not in (UNKNOWN, HEAD_NOT_HEATED)
    )


def _item(head_id: str, facts: Facts) -> _Item:
    first, second = facts["parts"]
    rooms = frozenset({facts["room"]})
    return _Item(
        head_id,
        facts["setpoint"],
        (tuple(first), tuple(second)),
        (facts["short_net"][0], facts["short_net"][1]),
        near_radiator=not facts["by_sensor"],
        by_sensor=facts["by_sensor"],
        suspect="suspect_temperature" in facts["confidence"]["reasons"],
        suspect_own=facts["suspect_own"],
        rooms=rooms,
        sensor_rooms=rooms if facts["by_sensor"] else frozenset(),
    )


def compare_heads(
    rooms: Sequence[Mapping[str, Any]],
    heads: Mapping[str, Mapping[str, Any]],
    samples: Mapping[str, HeadSamples],
    sensors: Mapping[str, bool],
    days: Iterable[date],
    *,
    step_s: float = HOUR_S,
    volumes: Sequence[Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    """Comparisons in every volume and between every two volumes, and the ones worth a look.

    ``rooms``: the circuit's (``target``, ``name``, ``head_ids``); ``heads``: the results of
    ``analyse_circuit``. ``volumes`` (from ``divide``) replaces the rooms as what shares
    the same air; each then carries its ``name``, ``head_ids`` and ``volume`` in the answer. A
    volume is designated by its position.
    """
    periods = _cut(days)
    places = rooms if volumes is None else volumes
    room_of = {h: str(room["target"]["id"]) for room in rooms for h in room["head_ids"]}
    facts = {
        head_id: head_facts(
            samples[head_id],
            periods,
            result,
            room=room_of[head_id],
            by_sensor=sensors[head_id],
            step_s=step_s,
        )
        for head_id, result in heads.items()
    }
    items = {head_id: _item(head_id, own) for head_id, own in facts.items() if is_read(own)}

    members = [[items[h] for h in place["head_ids"] if h in items] for place in places]
    means = [_mean_item(str(i), own) if own else None for i, own in enumerate(members)]
    inside = [_compare_inside(_side_by_side(own)) for own in members]
    pairs = {
        (i, j): _compare_two(i, j, members, means) for i, j in combinations(range(len(places)), 2)
    }

    names = {str(room["target"]["id"]): _place(room["name"]) for room in rooms}
    near = [frozenset(names[room_of[h]] for h in place["head_ids"]) for place in places]
    # Counted over the places compared, so the two halves of a split room are near each other. A
    # room without any radiator still says that its building has another one.
    counted = Counter(
        name
        for place, own in zip(places, near, strict=True)
        for name in (own or {names[str(place["target"]["id"])]})
    )
    shared = {name for name, count in counted.items() if count > 1}
    to_look_at, alone = _worth_a_look(near, shared, members, means, inside, pairs)
    return {
        "periods": [[day.isoformat() for day in period] for period in periods],
        "facts": facts,
        "head_parts": {
            head_id: [_part_dict(part) for part in own["parts"]] for head_id, own in facts.items()
        },
        "rooms": [
            {
                "target": place["target"],
                "judged_heads": [item.key for item in own],
                "setpoint": None
                if mean is None or mean.mixed_setpoints
                else round(mean.setpoint, 1),
                "parts": [None, None]
                if mean is None
                else [_part_dict(p if volumes is not None else (*p[:2], None)) for p in mean.parts],
                **result,
                **(
                    {}
                    if volumes is None
                    else {
                        "volume": place["volume"],
                        "name": place["name"],
                        "head_ids": list(place["head_ids"]),
                        "absent": place["absent"],
                        "moved": place["moved"],
                    }
                ),
            }
            for place, own, mean, result in zip(places, members, means, inside, strict=True)
        ],
        "pairs": [
            {
                "rooms": [i, j],
                **result,
                "favoured": None if result["favoured"] is None else int(result["favoured"]),
                "short": None if result["short"] is None else int(result["short"]),
                **({} if volumes is None else {"by_head": _same_sensor(members[i], members[j])}),
            }
            for (i, j), result in pairs.items()
            if result["reading"] != UNKNOWN
        ],
        "to_look_at": to_look_at,
        "short_alone": alone,
    }


def compare_places(places: Sequence[Sequence[str]], facts: Mapping[str, Facts]) -> dict[str, Any]:
    """One comparison alone, from the kept facts: the radiators of one place, or two places.

    Every radiator given must be readable (``is_read``). ``items`` has one entry for each radiator
    of a single place (``key``: its id), or for each of the two places (``key``: 0 or 1).
    """
    members = [[_item(h, facts[h]) for h in place] for place in places]
    if len(places) == 1:
        items = _side_by_side(members[0])
        result = _compare_inside(items)
        by_head = any(item.by_head for item in items)
        keys: list[str | int] = [item.key for item in items]
    else:
        means = [_mean_item(str(i), own) for i, own in enumerate(members)]
        result = _compare_two(0, 1, members, means)
        for role in ("favoured", "short"):
            result[role] = None if result[role] is None else int(result[role])
        by_head, items, keys = _same_sensor(*members), means, [0, 1]
    return {
        **result,
        "by_head": by_head,
        "items": [
            {
                "key": key,
                "setpoint": None if item.mixed_setpoints else round(item.setpoint, 1),
                "valve_mean": round(item.valve, 1),
                "gap": round(item.gap, 2),
                "head_temperature": None
                if any(part[2] is None for part in item.parts)
                else round(item.own, 1),
            }
            for key, item in zip(keys, items, strict=True)
        ],
    }


def _by_own_head(item: _Item) -> _Item:
    return replace(item, by_head=True, suspect=item.suspect or item.suspect_own)


def _side_by_side(own: Sequence[_Item]) -> list[_Item]:
    """The radiators of one volume. As soon as one follows a room sensor, its gap is no longer read
    like the others': all are told apart by what their own head reads."""
    if not any(item.by_sensor for item in own):
        return list(own)
    return [_by_own_head(item) for item in own]


def _same_sensor(one: Iterable[_Item], two: Iterable[_Item]) -> bool:
    """Radiators of one Danfoss room put in two volumes, while a sensor serves that room: they all
    carry its temperature, and only what each head reads itself tells the two volumes apart."""
    served = [frozenset().union(*(item.sensor_rooms for item in own)) for own in (one, two)]
    return not served[0].isdisjoint(served[1])


def _compare_two(
    i: int, j: int, members: Sequence[Sequence[_Item]], means: Sequence[_Item | None]
) -> dict[str, Any]:
    a, b = means[i], means[j]
    if a is None or b is None:
        return _result(UNKNOWN)
    if _same_sensor(members[i], members[j]):
        a, b = _by_own_head(a), _by_own_head(b)
    pair = _compare(a, b)
    if pair["reading"] == UNEVEN and any(
        item.always_lacks for item in members[int(pair["favoured"])]
    ):
        # Its mean has some to give, one of its radiators has not.
        pair["reading"] = NO_SPARE
    return pair


def _mean_item(key: str, own: Sequence[_Item]) -> _Item:
    def part(i: int) -> Figures:
        heads = [t for o in own if (t := o.parts[i][2]) is not None]
        return (
            fmean(o.parts[i][0] for o in own),
            fmean(o.parts[i][1] for o in own),
            fmean(heads) if len(heads) == len(own) else None,
        )

    setpoints = [o.setpoint for o in own]
    return _Item(
        key,
        fmean(setpoints),
        (part(0), part(1)),
        (all(o.short_net[0] for o in own), all(o.short_net[1] for o in own)),
        near_radiator=any(o.near_radiator for o in own),
        by_sensor=any(o.by_sensor for o in own),
        suspect=any(o.suspect for o in own),
        suspect_own=any(o.suspect_own for o in own),
        rooms=frozenset().union(*(o.rooms for o in own)),
        sensor_rooms=frozenset().union(*(o.sensor_rooms for o in own)),
        mixed_setpoints=_several_rooms(own) and max(setpoints) - min(setpoints) > SAME_SETPOINT_C,
    )


def _worth_a_look(
    near: Sequence[frozenset[str]],
    shared: set[str],
    members: Sequence[Sequence[_Item]],
    means: Sequence[_Item | None],
    inside: Sequence[Mapping[str, Any]],
    pairs: Mapping[tuple[int, int], Mapping[str, Any]],
) -> tuple[list[list[int]], list[int]]:
    """Comparisons to open first, by missing degrees: ``[volume]`` or ``[one that gives, volume]``.

    Then the volumes that lack heat and have nobody to be compared with. ``near``: the places of
    each volume, read in the names of its Danfoss rooms, never in the name the user gave it;
    ``shared``: the places that several of them have in common.
    """
    lacking = {
        i: min(item.gap for item in own if item.always_lacks)
        for i, own in enumerate(members)
        if any(item.always_lacks for item in own)
    }
    found: list[list[int]] = []
    alone: list[int] = []
    for i in sorted(lacking, key=lambda i: (lacking[i], i)):
        if inside[i]["reading"] == UNEVEN:
            found.append([i])
            continue
        givers = []
        for j, giver in enumerate(means):
            if giver is None or j == i or j in lacking:
                continue
            pair = pairs[min(i, j), max(i, j)]
            if pair["reading"] == UNEVEN and pair["short"] == str(i):
                givers.append((giver.valve, j))
        if near[i] & shared:
            # The names say where the rooms are: a room of another building gives nothing.
            givers = [(valve, j) for valve, j in givers if near[j] & near[i]]
        if givers:
            found.append([min(givers)[1], i])
        elif inside[i]["reading"] not in (UNKNOWN, SETPOINTS_DIFFER):
            found.append([i])
        else:
            alone.append(i)
    return found, alone
