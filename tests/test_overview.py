"""Fleet overview (contract §3.6): aggregation of what the bridges published."""

from __future__ import annotations

from typing import Any

import pytest

from custom_components.danfoss_ally_cloud import companion_relays, ops_views
from custom_components.danfoss_ally_cloud import operations as ops
from custom_components.danfoss_ally_cloud.companion_rooms import CompanionRoomConfig

from .common import CLOUD, ROOMS, Z2M, Bridges, announced

T0 = 1_700_000_000.0
IDLE = {
    "local_temperature": 20.0,
    "occupied_heating_setpoint": 19.0,
    "running_state": "idle",
    "pi_heating_demand": 0,
    "battery": 90,
}


def _device(dev_id: str, name: str, **kw: Any) -> dict[str, Any]:
    return {**announced(dev_id, **kw), "friendly_name": name}


def _relay(dev_id: str, name: str, **danfoss: Any) -> dict[str, Any]:
    return _device(
        dev_id, name, model="014G2479", category="relay", product_id="ypieax1h", **danfoss
    )


def _sensor(dev_id: str, name: str, **danfoss: Any) -> dict[str, Any]:
    return _device(
        dev_id, name, model="014G2480", category="sensor", product_id="mxzo5rhf", **danfoss
    )


def _link(room_id: int, name: str, linked: bool = True) -> dict[str, Any]:
    return {"room_id": room_id, "name": name, "linked": linked}


DEVICES = [
    # Home h1: one group (a, b) and two heads without a group.
    _device("a", "Salle 1 #1", home_id="h1"),
    _device("b", "Salle 1 #2", home_id="h1"),
    _device("s1", "A-1 Office", home_id="h1", room_id="402"),
    _device("s2", "A-1 Sas", home_id="h1"),
    # Home h2: one group (x, y) and two heads without a group.
    _device("x", "B-0 Hall #1", home_id="h2"),
    _device("y", "B-0 Hall #2", home_id="h2"),
    _device("s3", "C-1 Lab", home_id="h2"),
    _device("s4", "C-0 Store", home_id="h2"),
    _relay("r1", "Relay 1", home_id="h1"),
    _relay("r2", "Relay 2", home_id="h2"),
]
# The relay -> room link carries the app's room ids, unknown to the schedule groups.
RELAYS = {
    "r1": [_link(401, "Salle 1"), _link(402, "Bureau")],
    "r2": [
        _link(501, "b-0 hall"),
        _link(502, "Unknown room"),
        _link(503, "Annexe"),
        _link(401, "Salle 1", False),
    ],
}


async def _fleet(
    bridges: Bridges,
    devices: list[dict[str, Any]] | None = None,
    relays: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Two homes, each with a group, two heads without a group and a boiler relay."""
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", DEVICES if devices is None else devices)
    await bridges.push(
        f"{CLOUD}/bridge/rooms",
        [
            {"group_id": "g1", "name": "Salle 1", "home_id": "h1", "members": ["a", "b"]},
            {"group_id": "g2", "name": "B-0 Hall", "home_id": "h2", "members": ["x", "y"]},
        ],
    )
    await bridges.push(
        f"{CLOUD}/bridge/holidays",
        {"h1": {"name": "School", "active": True}, "h2": {"name": "Building 2", "active": False}},
    )
    await bridges.push(f"{CLOUD}/bridge/relays", RELAYS if relays is None else relays)
    low = [{"code": "E02", "bit": 1, "label": "valve fault"}]
    states = {
        "Salle 1 #1": {**IDLE, "running_state": "heat", "window_open": True},
        "Salle 1 #2": IDLE,
        "A-1 Office": {**IDLE, "local_temperature": 19.5, "occupied_heating_setpoint": 20.0},
        "A-1 Sas": {**IDLE, "heat_required": True},
        "B-0 Hall #1": IDLE,
        "B-0 Hall #2": {**IDLE, "danfoss": {"faults": [{"code": "E14", "label": "low battery"}]}},
        "C-1 Lab": {**IDLE, "battery": 8},
        "C-0 Store": {**IDLE, "danfoss": {"faults": low}},
        "Relay 1": {"state": "ON"},
        "Relay 2": {"state": "ON"},
    }
    for name, state in states.items():
        await bridges.push(f"{CLOUD}/{name}", state)
    for name in ("Salle 1 #2", "C-0 Store", "Relay 2"):
        await bridges.push(f"{CLOUD}/{name}/availability", "offline")
    return ops.overview_payload(bridges.store)


def _by_home(data: dict[str, Any], kind: str, key: str = "device_id") -> dict[str, list[str]]:
    return {h["gid"]: [d[key] for d in h[kind]] for h in data["homes"]}


def _rooms(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {r["id"]: r for h in data["homes"] for r in h["rooms"]}


def test_low_battery_head() -> None:
    assert ops_views._low_battery_head({"faults": [{"code": "E14"}]}) is True
    assert ops_views._low_battery_head({"faults": [{"code": "E15"}]}) is True
    assert ops_views._low_battery_head({"battery": 10}) is True
    assert ops_views._low_battery_head({"battery": 11, "faults": []}) is False
    assert ops_views._low_battery_head({"battery": None, "faults": []}) is False


async def test_nothing_announced_yet(bridges: Bridges) -> None:
    data = ops.overview_payload(bridges.store)
    assert data["homes"] == data["offline"] == []
    assert set(data["totals"].values()) == {0}


async def test_homes_and_their_rooms(bridges: Bridges) -> None:
    data = await _fleet(bridges)
    assert [(h["gid"], h["name"], h["holiday_active"]) for h in data["homes"]] == [
        ("h1", "School", True),
        ("h2", "Building 2", False),
    ]
    # Sorted by name within each home, groups and heads without a group together.
    assert _by_home(data, "rooms", "id") == {"h1": ["s1", "s2", "g1"], "h2": ["g2", "s4", "s3"]}


async def test_group_health_counts(bridges: Bridges) -> None:
    rooms = _rooms(await _fleet(bridges))
    g1, g2 = rooms["g1"], rooms["g2"]
    assert g1["kind"] == "group" and g1["head_count"] == 2
    assert (g1["offline"], g1["low_battery"], g1["faults"]) == (1, 0, 0)
    assert g1["heating"] is True and g1["window_open"] is True and g1["online"] is True
    assert (g2["offline"], g2["low_battery"], g2["faults"]) == (0, 1, 1)
    assert g2["heating"] is False and g2["window_open"] is False


async def test_single_head_room_fields(bridges: Bridges) -> None:
    rooms = _rooms(await _fleet(bridges))
    s1, s2 = rooms["s1"], rooms["s2"]
    assert s1["kind"] == "single_head" and s1["head_count"] == 1
    assert s1["head_id"] == "s1" and s1["head_name"] == s1["name"] == "A-1 Office"
    # Under the head's own name; the room of the app comes along when a bridge names it.
    assert s1["name_source"] == "head" and s1["room_id"] is None
    assert (s1["app_room_name"], s2["app_room_name"]) == ("Bureau", None)
    assert s1["online"] is True and s1["offline"] == 0
    assert s1["temperature"] == 19.5 and s1["setpoint"] == 20.0
    assert s1["heating"] is False and s2["heating"] is True  # its heat request alone
    assert set(s1) >= set(rooms["g1"])


async def test_single_head_low_battery_fault_and_offline(bridges: Bridges) -> None:
    rooms = _rooms(await _fleet(bridges))
    assert rooms["s3"]["low_battery"] == 1 and rooms["s3"]["faults"] == 0
    s4 = rooms["s4"]
    assert s4["faults"] == 1 and s4["offline"] == 1 and s4["online"] is False
    assert s4["temperature"] is None  # the last one known is stale
    assert s4["setpoint"] == 19.0 and s4["heating"] is False


async def test_totals_cover_the_whole_fleet(bridges: Bridges) -> None:
    assert (await _fleet(bridges))["totals"] == {
        "homes": 2,
        "gateways": 0,
        "rooms": 6,
        "heads": 8,
        "offline": 2,  # b and s4: heads only
        "low_battery": 2,  # y (fault) and s3 (level)
        "heating": 2,  # g1 and s2
        "faults": 2,  # y and s4
        "relays_on": 1,  # r2 is offline: its "on" is stale
        "sensors": 0,
    }


async def test_home_known_only_from_its_heads(bridges: Bridges) -> None:
    await bridges.online(CLOUD)
    await bridges.push(
        f"{CLOUD}/bridge/devices", [_device("s1", "Office", home_id="h9"), _device("s2", "Lab")]
    )
    data = ops.overview_payload(bridges.store)
    assert _by_home(data, "rooms", "id")["h9"] == ["s1"]
    assert next(h for h in data["homes"] if h["gid"] == "h9")["name"] == "Home h9"
    # A head whose bridge gives no home stays visible and counted.
    assert set(_rooms(data)) == {"s1", "s2"} and data["totals"]["heads"] == 2


# --- Boiler relays --------------------------------------------------------------------------------


async def test_relays_in_their_own_home_with_their_rooms(bridges: Bridges) -> None:
    data = await _fleet(bridges)
    assert _by_home(data, "relays") == {"h1": ["r1"], "h2": ["r2"]}
    (r1,), (r2,) = (h["relays"] for h in data["homes"])
    assert r1["on"] is True and r1["online"] is True and r1["linked_rooms"] == 2
    assert r2["online"] is False and r2["linked_rooms"] == 3
    # Linked rooms only, sorted without case; the other one is only listed as eligible.
    assert r2["linked_room_names"] == ["Annexe", "b-0 hall", "Unknown room"]
    assert [(r["room_id"], r["linked"]) for r in r2["rooms"]] == [
        ("503", True),
        ("501", True),
        ("401", False),
        ("502", True),
    ]


@pytest.mark.parametrize(
    ("listed", "home"),
    [
        # Names match whatever the case, spaces and dashes; an unlinked room has no vote.
        ([_link(1, "B0 HALL"), _link(2, "Salle 1", False)], "h2"),
        ([_link(1, "B-0 Hall"), _link(2, "B0 Hall"), _link(3, "Salle 1")], "h2"),
        ([_link(1, "B-0 Hall"), _link(2, "Salle 1")], "h1"),  # tie: the earlier home
        ([_link(1, "B-0 Hall", False)], "h2"),  # none linked: the listed rooms vote
        ([_link(1, "Elsewhere")], "h1"),  # nothing known: the first home
        ([], "h1"),
    ],
)
async def test_relay_of_unknown_home_follows_its_rooms(
    bridges: Bridges, listed: list[dict[str, Any]], home: str
) -> None:
    devices = [*DEVICES[:-1], _relay("r2", "Relay 2")]
    data = await _fleet(bridges, devices, {"r2": listed})
    assert [gid for gid, ids in _by_home(data, "relays").items() if "r2" in ids] == [home]


async def test_the_own_home_of_a_relay_wins_over_its_rooms(bridges: Bridges) -> None:
    data = await _fleet(bridges, relays={"r2": [_link(1, "Salle 1")]})
    assert _by_home(data, "relays")["h2"] == ["r2"]


async def test_a_room_name_of_two_homes_does_not_vote(bridges: Bridges) -> None:
    devices = [*DEVICES[:-1], _relay("r2", "Relay 2")]
    await _fleet(bridges, devices, {"r2": [_link(1, "Shared"), _link(2, "B-0 Hall")]})
    await bridges.push(
        f"{CLOUD}/bridge/rooms",
        [
            {"group_id": "g1", "name": "Shared", "home_id": "h1", "members": ["a"]},
            {"group_id": "g3", "name": "shared", "home_id": "h2", "members": ["b"]},
            {"group_id": "g2", "name": "B-0 Hall", "home_id": "h2", "members": ["x", "y"]},
        ],
    )
    # With a vote of "Shared" for h1, the tie would go to h1.
    assert _by_home(ops.overview_payload(bridges.store), "relays")["h2"] == ["r2"]


async def test_the_relay_of_a_single_home_belongs_to_it(bridges: Bridges) -> None:
    await bridges.push(
        f"{CLOUD}/bridge/devices", [_device("s1", "Office", home_id="h1"), _relay("r", "Relay")]
    )
    assert _by_home(ops.overview_payload(bridges.store), "relays") == {"h1": ["r"]}


# --- Room sensors ---------------------------------------------------------------------------------


async def test_sensors_listed_with_their_room_and_home(bridges: Bridges) -> None:
    await _fleet(
        bridges,
        [
            *DEVICES,
            _sensor("c1", "Capteur 1", home_id="h1"),
            _sensor("c2", "Capteur 2"),  # its home is known only through its room
            _sensor("c3", "Salle 1", home_id="h2"),  # the name of a room proves nothing
            _sensor("c4", "Capteur 4"),
        ],
    )
    await bridges.push(
        f"{CLOUD}/bridge/rooms",
        [
            {
                "group_id": "g1",
                "name": "Salle 1",
                "home_id": "h1",
                "members": ["a"],
                "sensor": "c1",
            },
            {"group_id": "g2", "name": "Hall", "home_id": "h2", "members": ["x"], "sensor": "c2"},
        ],
    )
    for name in ("Capteur 1", "Capteur 2"):
        await bridges.push(
            f"{CLOUD}/{name}", {"temperature": 19.5, "humidity": 48.0, "battery": 80}
        )
    await bridges.push(f"{CLOUD}/Capteur 2/availability", "offline")

    data = ops.overview_payload(bridges.store)
    # c4, of unknown home and room, stays visible under the first home.
    assert _by_home(data, "sensors") == {"h1": ["c1", "c4"], "h2": ["c2", "c3"]}
    sensors = {s["device_id"]: s for h in data["homes"] for s in h["sensors"]}
    assert sensors["c1"] == {
        "device_id": "c1",
        "name": "Capteur 1",
        "online": True,
        "room_id": "g1",
        "temperature": 19.5,
        "humidity": 48.0,
        "battery": 80.0,
    }
    # Offline: the last temperature and humidity are stale; the battery is kept.
    c2 = sensors["c2"]
    assert c2["online"] is False and c2["temperature"] is None and c2["humidity"] is None
    assert c2["battery"] == 80.0 and c2["room_id"] == "g2"
    assert sensors["c3"]["room_id"] is None and sensors["c4"]["room_id"] is None
    assert data["totals"]["sensors"] == 4


async def test_sensors_of_native_and_virtual_rooms(bridges: Bridges) -> None:
    await bridges.push(
        f"{Z2M}/bridge/devices",
        [
            _device("0xA1", "Tete 1", prefix=Z2M),
            _device("0xA2", "Tete 2", prefix=Z2M),
            _device("0x51", "Capteur 1", prefix=Z2M, model="014G2480"),
            _device("0x52", "Capteur 2", prefix=Z2M, model="014G2480"),
        ],
    )
    await bridges.push(
        f"{ROOMS}/bridge/rooms",
        [
            {"group_id": "n1", "name": "Salle 1", "members": ["0xA1"], "sensor": "0x51"},
            {"group_id": "n2", "name": "Salle 2", "members": ["0xA1"], "sensor": "gone"},
            {"group_id": "n3", "name": "Salle 3", "members": ["0xA1"]},
        ],
    )
    bridges.store["room_manager"].virtual_rooms.update(
        {
            "v1": CompanionRoomConfig("v1", "Salle 4", ["0xA2"], sensor_id="0x52"),
            "v2": CompanionRoomConfig("v2", "Salle 5", ["0xA2"], sensor_id="0x51"),  # taken by n1
            "v3": CompanionRoomConfig("v3", "Salle 6", ["0xA2"]),
        }
    )
    assert bridges.view.sensor_rooms() == {"0x51": "n1", "0x52": "v1"}
    # Who must know that a sensor is linked at all also gets the absent and the shared ones.
    assert bridges.view.declared_sensors() == {
        "n1": "0x51",
        "n2": "gone",
        "v1": "0x52",
        "v2": "0x51",
    }


# --- Offline devices ------------------------------------------------------------------------------


async def test_offline_lists_every_kind_with_its_time(
    bridges: Bridges, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = T0
    monkeypatch.setattr(companion_relays, "_wall_now", lambda: clock)
    await _fleet(bridges, [*DEVICES, _sensor("c1", "Capteur Hall", home_id="h2")])
    clock = T0 + 3600
    await bridges.push(f"{CLOUD}/Capteur Hall/availability", "offline")

    data = ops.overview_payload(bridges.store)
    assert [(d["kind"], d["device_id"]) for d in data["offline"]] == [
        ("relay", "r2"),
        ("head", "s4"),
        ("head", "b"),
        ("sensor", "c1"),
    ]
    relay, single, grouped, sensor = data["offline"]
    assert relay["home"] == "Building 2" and relay["room"] is None
    assert single["room"] == "C-0 Store"
    assert (grouped["name"], grouped["home"], grouped["room"]) == (
        "Salle 1 #2",
        "School",
        "Salle 1",
    )
    # Offline from the first reading: at least since then. Seen online before: exactly since then.
    assert (relay["since"], relay["since_exact"]) == ("2023-11-14T22:13:20+00:00", False)
    assert (sensor["since"], sensor["since_exact"]) == ("2023-11-14T23:13:20+00:00", True)


async def test_offline_time_is_unknown_while_the_bridge_is_silent(bridges: Bridges) -> None:
    await bridges.push(f"{CLOUD}/bridge/devices", [_device("s1", "Office", home_id="h1")])
    await bridges.push(f"{CLOUD}/Office/availability", "offline")
    (entry,) = ops.overview_payload(bridges.store)["offline"]
    assert (entry["device_id"], entry["since"], entry["since_exact"]) == ("s1", None, False)


# --- Rooms, holidays and relays as read -----------------------------------------------------------


async def test_relays_payload(bridges: Bridges) -> None:
    await _fleet(bridges)
    first, second = ops_views.relays_payload(bridges.store)["relays"]
    assert first == {
        "device_id": "r1",
        "name": "Relay 1",
        "on": True,
        "online": True,
        "rooms": [
            {"room_id": "401", "name": "Salle 1", "linked": True},
            {"room_id": "402", "name": "Bureau", "linked": True},
        ],
    }
    assert second["online"] is False
