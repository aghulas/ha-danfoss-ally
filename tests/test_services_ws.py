"""Actions and WebSocket commands of a running entry: routing, refusals, error translation."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import pycares
import pytest
import voluptuous as vol
import yaml
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud import operations as ops
from custom_components.danfoss_ally_cloud import services
from custom_components.danfoss_ally_cloud import websocket_api as ws
from custom_components.danfoss_ally_cloud.companion_rooms import CompanionRoomConfig
from custom_components.danfoss_ally_cloud.const import DATA_COORDINATOR, DATA_JOBS, DOMAIN

from .common import CLOUD, DIRECT_CLOUD_DATA, ROOMS, Z2M, Bridges, announced

_COMPONENT = Path(services.__file__).parent
_ROOM = {"type": "room", "id": "room-1"}
_ROOM_2 = {"type": "room", "id": "room-2"}
_NOWHERE = {"type": "room", "id": "nowhere"}
_DAYS = {"mon": [{"start": "08:30", "end": "17:30"}]}
_REVERSED = {"mon": [{"start": "17:30", "end": "08:30"}]}
_HOLIDAY = {"start": "2027-02-20", "end": "2027-03-01", "temperature": 14.0}


@pytest.fixture(autouse=True)
def _no_timer(monkeypatch: pytest.MonkeyPatch) -> None:
    """Leave out the deferred verification (a five-minute timer)."""
    monkeypatch.setattr(ops, "_defer_verification", lambda *_a: None)


@pytest.fixture(scope="module")
def dns_thread() -> None:
    """The DNS library keeps one thread for good: started before the check of leaked threads."""
    pycares.Channel().close()


async def _rooms_held_here(bridges: Bridges, *rooms: tuple[str, str]) -> None:
    """Zigbee2MQTT heads, each in its own room held by the integration: (room id, head id)."""
    await bridges.online(Z2M)
    await bridges.push(
        f"{Z2M}/bridge/devices", [announced(head_id, prefix=Z2M) for _, head_id in rooms]
    )
    for room_id, head_id in rooms:
        bridges.store["room_manager"].add_virtual_room(
            CompanionRoomConfig(room_id=room_id, name=f"Name of {room_id}", head_ids=[head_id])
        )


@pytest.fixture
async def house(bridges: Bridges) -> Bridges:
    await _rooms_held_here(bridges, ("room-1", "a"), ("room-2", "b"))
    return bridges


@pytest.fixture
async def coordinated(house: Bridges) -> Bridges:
    """``house`` and a room of the room coordinator, whose requests are answered ``ok``."""
    await house.online(ROOMS)
    await house.push(
        f"{ROOMS}/bridge/rooms", [{"group_id": "held", "name": "Held", "members": ["a"]}]
    )
    _answer(house, {"status": "ok", "data": {"done": True}})
    return house


def _answer(bridges: Bridges, reply: dict[str, Any]) -> None:
    """Have the bridges answer every request with ``reply``."""

    async def _publish(_hass: Any, topic: str, payload: str, **_kw: Any) -> None:
        prefix, asked, action = topic.partition("/bridge/request/")
        if asked:
            body = {"transaction": json.loads(payload)["transaction"], **reply}
            bridges.companion.process_mqtt_message(
                f"{prefix}/bridge/response/{action}", json.dumps(body)
            )

    bridges.published.side_effect = _publish


def _requests(bridges: Bridges) -> list[tuple[str, dict[str, Any]]]:
    """Messages sent, without the transaction id of the requests."""
    return [
        (topic, {k: v for k, v in body.items() if k != "transaction"})
        for topic, body in bridges.sent()
    ]


async def _call(hass: HomeAssistant, action: str, user: Any = None, **data: Any) -> Any:
    return await hass.services.async_call(
        DOMAIN,
        action,
        data,
        blocking=True,
        return_response=True,
        context=Context(user_id=user.id) if user else None,
    )


# --- Descriptions -------------------------------------------------------------------------------


def _load(name: str) -> dict[str, Any]:
    text = (_COMPONENT / name).read_text(encoding="utf-8")
    loaded: dict[str, Any] = yaml.safe_load(text) if name.endswith("yaml") else json.loads(text)
    return loaded


async def test_registered_actions_and_their_descriptions_agree(hass: HomeAssistant) -> None:
    """Every registered action, and no other, is described, translated field by field and given
    an icon."""
    services.async_register_services(hass)
    registered = {
        action: {str(field) for field in service.schema.schema}
        for action, service in hass.services.async_services_for_domain(DOMAIN).items()
    }
    described = {
        "services.yaml": _load("services.yaml"),
        **{
            name: _load(name)["services"]
            for name in ("strings.json", "translations/en.json", "translations/fr.json")
        },
    }
    differences = {
        (name, action): "action" if action not in texts or action not in registered else "fields"
        for name, texts in described.items()
        for action in registered.keys() | texts.keys()
        if set(texts.get(action, {}).get("fields", {})) != registered.get(action)
    }
    assert differences == {}
    assert set(_load("icons.json")["services"]) == registered.keys()


async def test_fields_are_as_required_as_they_are_said_to_be(hass: HomeAssistant) -> None:
    services.async_register_services(hass)
    described = _load("services.yaml")
    for action, service in hass.services.async_services_for_domain(DOMAIN).items():
        schema = {str(k): isinstance(k, vol.Required) for k in service.schema.schema}
        fields = described[action]["fields"]
        assert {k: bool(f.get("required")) for k, f in fields.items()} == schema, action


# --- Actions ------------------------------------------------------------------------------------


async def test_reading_actions(house: Bridges) -> None:
    hass = house.hass
    await house.online(CLOUD)
    await house.push(
        f"{CLOUD}/bridge/devices",
        [announced("relay-1", model="014G2479", category="relay", product_id="ypieax1h")],
    )
    linked = [{"room_id": "71", "name": "Room 1", "linked": True}]
    await house.push(f"{CLOUD}/bridge/relays", {"relay-1": linked})
    await house.push(f"{CLOUD}/relay-1", {"state": "ON"})
    await house.push(
        f"{CLOUD}/bridge/holidays",
        {"h1": {"name": "Home", "active": True, "scheduled": False, "detail": {"temp": 150}}},
    )

    rooms = (await _call(hass, "get_rooms"))["rooms"]
    assert {r["id"]: [h["device_id"] for h in r["heads"]] for r in rooms} == {
        "room-1": ["a"],
        "room-2": ["b"],
    }
    room = await _call(hass, "get_room", target=_ROOM)
    assert room["room"]["id"] == "room-1" and room["schedule"]["target"] == _ROOM
    assert (await _call(hass, "get_schedule", target=_ROOM))["target"] == _ROOM
    assert (await _call(hass, "get_holiday"))["holidays"] == [
        {
            "home": "Home",
            "gid": "h1",
            "active": True,
            "scheduled": False,
            "detail": {"temp": 150},
        }
    ]
    (relay,) = (await _call(hass, "get_relays"))["relays"]
    assert (relay["device_id"], relay["on"], relay["rooms"]) == ("relay-1", True, linked)
    totals = (await _call(hass, "get_overview"))["totals"]
    assert (totals["rooms"], totals["heads"], totals["relays_on"]) == (2, 2, 1)


async def test_schedule_actions_give_a_job_that_can_be_followed(house: Bridges) -> None:
    hass = house.hass
    job = await _call(hass, "set_schedule", target=_ROOM, days=_DAYS)
    assert job["kind"] == "set_schedule"
    assert await _call(hass, "get_write_job", job_id=job["job_id"]) == job
    assert (await _call(hass, "restore_schedule", target=_ROOM))["kind"] == "restore"
    assert [topic for topic, _ in house.sent()] == [f"{Z2M}/a/set"] * 2
    with pytest.raises(ServiceValidationError, match="unknown job"):
        await _call(hass, "get_write_job", job_id="nope")


async def test_refused_operation_carries_its_contract_code(house: Bridges) -> None:
    with pytest.raises(ServiceValidationError) as err:
        await _call(house.hass, "set_schedule", target=_ROOM, days=_REVERSED)
    assert err.value.translation_domain == DOMAIN
    assert err.value.translation_key == "empty_or_reversed"
    with pytest.raises(ServiceValidationError) as err:
        await _call(house.hass, "get_room", target=_NOWHERE)
    assert err.value.translation_key == "unknown_room"
    assert house.sent() == []


@pytest.mark.parametrize(
    ("action", "data"),
    [
        ("set_schedule", {"target": _ROOM, "days": _DAYS}),
        ("copy_schedule", {"source": _ROOM, "targets": [_ROOM_2]}),
        ("restore_schedule", {"target": _ROOM}),
        ("companion_set_room", {"room_id": "x", "name": "X", "head_ids": ["a"]}),
        ("companion_delete_room", {"room_id": "room-1"}),
        ("companion_sync_rooms", {}),
        ("companion_set_room_comfort_setback", {"room_id": "held", "comfort": 20}),
        ("companion_set_room_settings", {"room_id": "held", "preheat": True}),
        ("companion_set_room_mode", {"room_id": "held", "mode": "pause"}),
        ("companion_set_holiday", {**_HOLIDAY, "room_ids": ["held"]}),
        ("companion_cancel_holiday", {"holiday_id": "hol-1"}),
    ],
)
async def test_writing_actions_are_for_administrators(
    coordinated: Bridges, hass_read_only_user: Any, action: str, data: dict[str, Any]
) -> None:
    rooms = dict(coordinated.store["room_manager"].virtual_rooms)
    with pytest.raises(ServiceValidationError) as err:
        await _call(coordinated.hass, action, hass_read_only_user, **data)
    assert err.value.translation_key == "not_admin"
    assert coordinated.sent() == []
    assert coordinated.store["room_manager"].virtual_rooms == rooms


async def test_copy_schedule_writes_the_days_asked_to_each_target(house: Bridges) -> None:
    week = {**_DAYS, "sat": [{"start": "10:00", "end": "12:00"}]}
    await _call(house.hass, "set_schedule", target=_ROOM, days=week)
    house.published.reset_mock()
    res = await _call(
        house.hass, "copy_schedule", source=_ROOM, targets=[_ROOM_2, _ROOM], days=["sat"]
    )
    assert [(j["kind"], j["target"]) for j in res["jobs"]] == [
        ("set_schedule", _ROOM_2),
        ("set_schedule", _ROOM),
    ]
    assert [(t, p["weekly_schedule"]["dayofweek"]) for t, p in house.sent()] == [
        (f"{Z2M}/b/set", ["saturday"]),
        (f"{Z2M}/a/set", ["saturday"]),
    ]


async def test_copy_schedule_checks_every_target_before_writing(house: Bridges) -> None:
    """A refused target (a grouped head) stops the copy before the first target is written."""
    await _call(house.hass, "set_schedule", target=_ROOM, days=_DAYS)
    house.published.reset_mock()
    with pytest.raises(ServiceValidationError) as err:
        await _call(
            house.hass,
            "copy_schedule",
            source=_ROOM,
            targets=[_ROOM_2, {"type": "device", "id": "a"}],
        )
    assert err.value.translation_key == "grouped_device"
    assert house.sent() == []


# --- Actions on the rooms held here and on a room coordinator -----------------------------------


async def test_room_held_here_is_made_kept_and_removed(
    house: Bridges, hass_storage: dict[str, Any]
) -> None:
    made = await _call(
        house.hass,
        "companion_set_room",
        room_id="new",
        name="New",
        head_ids=["a", "b"],
        home_id="h1",
        comfort_setpoint=20,
    )
    assert made == {"room_id": "new", "name": "New", "head_ids": ["a", "b"], "sensor_id": None}
    (kept,) = [v for k, v in hass_storage.items() if "companion_rooms" in k]
    room = next(r for r in kept["data"]["rooms"] if r["room_id"] == "new")
    assert (room["home_id"], room["comfort_setpoint"], room["setback_setpoint"]) == ("h1", 20, 17)
    assert await _call(house.hass, "companion_sync_rooms") == {"synced": 3}
    for removed in (True, False):  # the second time there is nothing left to remove
        assert await _call(house.hass, "companion_delete_room", room_id="new") == {
            "room_id": "new",
            "removed": removed,
        }


async def test_coordinator_actions_ask_its_bridge(coordinated: Bridges) -> None:
    hass = coordinated.hass
    calls = [
        (
            "companion_set_room_comfort_setback",
            "room/set-comfort-setback",
            {"room_id": "held", "comfort": 20.5, "setback": 14.0, "pause": 12.0},
        ),
        (
            "companion_set_room_settings",
            "room/set-settings",
            {"room_id": "held", "preheat": False, "child_lock": True, "min_setpoint": 6.0},
        ),
        (
            "companion_set_room_mode",
            "room/set-mode",
            {"room_id": "held", "mode": "manual", "setpoint": 18.0},
        ),
        (
            "companion_set_holiday",
            "holiday/set",
            {**_HOLIDAY, "room_ids": ["held"], "name": "Winter", "holiday_id": "hol-1"},
        ),
        ("companion_cancel_holiday", "holiday/cancel", {"holiday_id": "hol-1"}),
    ]
    for action, _request, data in calls:
        assert await _call(hass, action, **data) == {"done": True}
    # Only the fields given are sent: the coordinator keeps the others as they are.
    assert _requests(coordinated) == [
        (f"{ROOMS}/bridge/request/{request}", data) for _action, request, data in calls
    ]


async def test_coordinator_actions_refused(coordinated: Bridges) -> None:
    hass = coordinated.hass
    with pytest.raises(HomeAssistantError, match="not managed by a room coordinator"):
        await _call(hass, "companion_set_room_mode", room_id="room-1", mode="pause")
    assert coordinated.sent() == []

    _answer(coordinated, {"status": "closed", "error": "room is not armed"})
    with pytest.raises(HomeAssistantError, match="not armed"):
        await _call(hass, "companion_set_room_mode", room_id="held", mode="pause")

    await coordinated.push(f"{ROOMS}/bridge/state", "offline")
    with pytest.raises(HomeAssistantError, match="offline"):
        await _call(hass, "companion_cancel_holiday", holiday_id="hol-1", prefix=ROOMS)


async def test_holiday_needs_one_coordinator_or_its_prefix(house: Bridges) -> None:
    """No coordinator to be found: the prefix must be given, nothing is sent at random."""
    _answer(house, {"status": "ok"})
    for action, data in (
        ("companion_set_holiday", {**_HOLIDAY, "room_ids": ["nowhere"]}),
        ("companion_cancel_holiday", {"holiday_id": "hol-1"}),
    ):
        with pytest.raises(HomeAssistantError, match="specify prefix"):
            await _call(house.hass, action, **data)
    assert house.sent() == []

    await house.online(ROOMS)
    await _call(house.hass, "companion_cancel_holiday", holiday_id="hol-1", prefix=ROOMS)
    assert _requests(house) == [(f"{ROOMS}/bridge/request/holiday/cancel", {"holiday_id": "hol-1"})]


# --- Which entry an action goes to --------------------------------------------------------------


@pytest.fixture
async def other(house: Bridges, mqtt_broker: AsyncMock) -> Bridges:
    """A second entry, with its own room and devices."""
    second = Bridges(house.hass, mqtt_broker)
    await second.setup()
    await _rooms_held_here(second, ("room-9", "z"))
    return second


async def test_action_on_several_entries_needs_one_named(house: Bridges, other: Bridges) -> None:
    hass = house.hass
    with pytest.raises(ServiceValidationError, match="several config entries"):
        await _call(hass, "get_rooms")
    with pytest.raises(ServiceValidationError, match="unknown entry"):
        await _call(hass, "get_rooms", config_entry_id="missing")
    rooms = await _call(hass, "get_rooms", config_entry_id=other.entry.entry_id)
    assert [r["id"] for r in rooms["rooms"]] == ["room-9"]

    with pytest.raises(ServiceValidationError) as err:
        await _call(hass, "companion_sync_rooms")
    assert err.value.translation_key == "ambiguous_entry"
    with pytest.raises(ServiceValidationError) as err:
        await _call(hass, "companion_sync_rooms", config_entry_id="missing")
    assert err.value.translation_key == "entry_not_found"
    synced = await _call(hass, "companion_sync_rooms", config_entry_id=house.entry.entry_id)
    assert synced == {"synced": 2}


async def test_entry_of_the_removed_mode_answers_nothing(
    hass: HomeAssistant, mqtt_broker: AsyncMock
) -> None:
    """Such an entry has no data: actions and commands answer as if nothing was configured."""
    entry = MockConfigEntry(domain=DOMAIN, data=DIRECT_CLOUD_DATA, unique_id="account")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    with pytest.raises(ServiceValidationError, match="no danfoss_ally_cloud account"):
        await _call(hass, "get_rooms")
    with pytest.raises(ServiceValidationError) as err:
        await _call(hass, "companion_sync_rooms")
    assert err.value.translation_key == "entry_not_found"

    conn = _Connection()
    for handler in (ws.ws_rooms, ws.ws_holiday, ws.ws_relays, ws.ws_overview):
        handler(hass, conn, {"id": 1})
    for handler, body in (
        (ws.ws_room_get, {"target": _ROOM}),
        (ws.ws_schedule_get, {"target": _ROOM, "refresh": False}),
        (ws.ws_schedule_restore, {"target": _ROOM}),
    ):
        handler(hass, conn, {"id": 1, **body})
    ws.ws_jobs_subscribe(hass, conn, {"id": 1})
    await hass.async_block_till_done()
    assert conn.errors == ["unknown_target"] * 8 and conn.results == {}


# --- WebSocket commands -------------------------------------------------------------------------


class _Connection:
    """A connection of an administrator that keeps what it is sent."""

    def __init__(self) -> None:
        self.user = SimpleNamespace(is_admin=True)
        self.results: dict[int, Any] = {}
        self.errors: list[str] = []
        self.subscriptions: dict[int, Any] = {}

    def send_result(self, msg_id: int, result: Any = None) -> None:
        self.results[msg_id] = result

    def send_error(self, _msg_id: int, code: str, _message: str) -> None:
        self.errors.append(code)


async def _ask(client: Any, command: str, **fields: Any) -> dict[str, Any]:
    await client.send_json_auto_id({"type": f"{DOMAIN}/{command}", **fields})
    reply: dict[str, Any] = await client.receive_json()
    return reply


@pytest.mark.usefixtures("dns_thread")
async def test_websocket_reading(house: Bridges, hass_ws_client: Any) -> None:
    client = await hass_ws_client(house.hass)
    info = (await _ask(client, "info"))["result"]
    assert info == {"version": _load("manifest.json")["version"], "is_admin": True}
    rooms = (await _ask(client, "rooms"))["result"]["rooms"]
    assert [r["id"] for r in rooms] == ["room-1", "room-2"]
    assert (await _ask(client, "holiday"))["result"] == {"holidays": []}
    assert (await _ask(client, "relays"))["result"] == {"relays": []}
    assert (await _ask(client, "overview"))["result"]["totals"]["heads"] == 2
    assert (await _ask(client, "room/get", target=_ROOM))["result"]["room"]["id"] == "room-1"
    assert (await _ask(client, "schedule/get", target=_ROOM))["result"]["target"] == _ROOM
    assert (await _ask(client, "schedule/validate", days=_REVERSED))["result"]["valid"] is False

    for command in ("room/get", "schedule/get"):
        refused = await _ask(client, command, target={"type": "device", "id": "a"})
        assert refused["error"]["code"] == "unknown_room"


@pytest.mark.usefixtures("dns_thread")
async def test_websocket_writes_and_follows_the_jobs(house: Bridges, hass_ws_client: Any) -> None:
    client = await hass_ws_client(house.hass)
    follower = await hass_ws_client(house.hass)
    assert (await _ask(follower, "jobs/subscribe"))["success"] is True

    job = (await _ask(client, "schedule/set", target=_ROOM, days=_DAYS))["result"]
    assert job["kind"] == "set_schedule"
    assert (await follower.receive_json())["event"] == job
    jobs = house.store[DATA_JOBS]
    await ops.verify_job(house.store, jobs.get(job["job_id"]))
    assert (await follower.receive_json())["event"]["status"] == "unverified"

    assert (await _ask(client, "schedule/restore", target=_ROOM))["result"]["kind"] == "restore"
    count = len(house.sent())
    refused = await _ask(client, "schedule/set", target=_ROOM, days=_REVERSED)
    assert refused["error"]["code"] == "empty_or_reversed"
    refused = await _ask(client, "schedule/restore", target=_ROOM_2)
    assert refused["error"]["code"] == "no_schedule_recorded"
    assert len(house.sent()) == count


@pytest.mark.usefixtures("dns_thread")
async def test_websocket_writing_is_for_administrators(
    house: Bridges, hass_ws_client: Any, hass_read_only_access_token: str
) -> None:
    client = await hass_ws_client(house.hass, hass_read_only_access_token)
    assert (await _ask(client, "info"))["result"]["is_admin"] is False
    for command, fields in (
        ("schedule/set", {"target": _ROOM, "days": _DAYS}),
        ("schedule/restore", {"target": _ROOM}),
        ("relay/link_room", {"relay": "relay-1", "room_id": "71", "linked": True}),
        ("sensor/set_room", {"sensor": "sensor-1", "room_id": None}),
    ):
        assert (await _ask(client, command, **fields))["error"]["code"] == "unauthorized", command
    assert house.sent() == []


@pytest.mark.usefixtures("dns_thread")
async def test_websocket_finds_the_entry_that_owns_the_target(
    house: Bridges, other: Bridges, hass_ws_client: Any
) -> None:
    """Two entries, no ``entry_id``: a write reaches the owner or is refused, never a guess."""
    client = await hass_ws_client(house.hass)
    room_9 = {"type": "room", "id": "room-9"}
    assert (await _ask(client, "schedule/set", target=room_9, days=_DAYS))["success"] is True
    assert [topic for topic, _ in house.sent()] == [f"{Z2M}/z/set"]

    for command, fields in (
        ("schedule/set", {"target": _NOWHERE, "days": _DAYS}),
        ("schedule/restore", {"target": _NOWHERE}),
        ("relay/link_room", {"relay": "nowhere", "room_id": "71", "linked": True}),
    ):
        refused = (await _ask(client, command, **fields))["error"]
        assert refused["code"] == "ambiguous_entry" and "entry_id" in refused["message"], command
    assert len(house.sent()) == 1

    # A read without an owner is answered from the first entry; ``entry_id`` always decides.
    assert (await _ask(client, "rooms"))["result"]["rooms"][0]["id"] == "room-1"
    named = await _ask(client, "rooms", entry_id=other.entry.entry_id)
    assert [r["id"] for r in named["result"]["rooms"]] == ["room-9"]
    unknown = await _ask(client, "schedule/restore", target=_ROOM, entry_id="missing")
    assert unknown["error"]["code"] == "unknown_target"


def _two_entries(hass: HomeAssistant) -> tuple[dict[str, Any], dict[str, Any]]:
    """Two entries reduced to what tells whose a room or a device is."""
    first, second = (
        {DATA_COORDINATOR: SimpleNamespace(rooms=dict.fromkeys(r), data=dict.fromkeys(d))}
        for r, d in ((["r1"], ["d1", "relay1"]), (["r2"], ["d2", "relay2"]))
    )
    hass.data[DOMAIN] = {"e1": first, "e2": second}
    return first, second


def test_entry_resolved_by_what_the_command_addresses(hass: HomeAssistant) -> None:
    first, second = _two_entries(hass)
    room_1, room_2 = ({"type": "room", "id": r} for r in ("r1", "r2"))
    device_1, device_2 = ({"type": "device", "id": d} for d in ("d1", "d2"))
    for write in (False, True):
        assert ws._store(hass, {"target": room_2}, write=write) is second
        assert ws._store(hass, {"target": device_1}, write=write) is first
        assert ws._store(hass, {"relay": "relay2"}, write=write) is second
        assert ws._store(hass, {"targets": [room_2, device_2]}, write=write) is second
        assert ws._store(hass, {"entry_id": "e1", "target": room_2}, write=write) is first
        assert ws._store(hass, {"entry_id": "unknown"}, write=write) is None

    # Owned by nobody, spread over both, or malformed: a read takes the first, a write none.
    for msg in (
        {},
        {"target": _NOWHERE},
        {"target": "r2"},
        {"targets": [room_1, room_2]},
        {"target": room_1, "relay": "relay2"},
    ):
        assert ws._store(hass, msg) is first
        assert ws._store(hass, msg, write=True) is None


def test_single_entry_needs_no_resolution(hass: HomeAssistant) -> None:
    """Reads and writes go to it, whatever the target: the operation checks it."""
    first, _ = _two_entries(hass)
    hass.data[DOMAIN] = {"e1": first}
    assert ws._store(hass, {}, write=True) is first
    assert ws._store(hass, {"target": _NOWHERE}, write=True) is first
