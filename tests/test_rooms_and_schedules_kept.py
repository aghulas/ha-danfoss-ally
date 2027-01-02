"""What must not get lost: the entities of a room, and its schedule (fixed in 2027.1.4)."""

from __future__ import annotations

import json
from typing import Any

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import issue_registry as ir

from custom_components.danfoss_ally_cloud import async_remove_entry
from custom_components.danfoss_ally_cloud.const import DOMAIN
from custom_components.danfoss_ally_cloud.diagnostics import async_get_config_entry_diagnostics
from custom_components.danfoss_ally_cloud.services import TRANSLATED_ERRORS

from .common import CLOUD, ROOMS, Z2M, Bridges, announced

_MORNING = [{"start": "06:00", "end": "08:00"}]
_EVENING = [{"start": "17:00", "end": "21:00"}]


def _registered(bridges: Bridges) -> set[tuple[str, str]]:
    return {
        (e.domain, e.unique_id)
        for e in er.async_entries_for_config_entry(
            er.async_get(bridges.hass), bridges.entry.entry_id
        )
    }


def _state(bridges: Bridges, domain: str, unique_id: str) -> str:
    entity_id = er.async_get(bridges.hass).async_get_entity_id(domain, DOMAIN, unique_id)
    assert entity_id is not None, unique_id
    return bridges.hass.states.get(entity_id).state


async def _call(bridges: Bridges, action: str, **data: Any) -> Any:
    return await bridges.hass.services.async_call(
        DOMAIN, action, data, blocking=True, return_response=True
    )


def _room(room_id: str) -> dict[str, str]:
    return {"type": "room", "id": room_id}


@pytest.fixture(autouse=True)
def expected_lingering_timers() -> bool:
    """A schedule write leaves the timer of its deferred verification."""
    return True


@pytest.fixture
async def house(bridges: Bridges) -> Bridges:
    """Two rooms held by the integration, one Zigbee2MQTT head each."""
    await bridges.online()
    await bridges.push(
        f"{Z2M}/bridge/devices", [announced("a", prefix=Z2M), announced("b", prefix=Z2M)]
    )
    for room_id, head_id in (("room-1", "a"), ("room-2", "b")):
        await _call(
            bridges, "companion_set_room", room_id=room_id, name=room_id, head_ids=[head_id]
        )
    await bridges.hass.async_block_till_done()
    return bridges


# --- Entities -----------------------------------------------------------------------------------


async def test_an_empty_device_list_keeps_the_entities_of_a_room(bridges: Bridges) -> None:
    """A bridge that restarts may publish an empty list first."""
    await bridges.online()
    room = {"group_id": "living_room", "name": "Living", "members": ["h1"]}
    await bridges.push(f"{Z2M}/bridge/devices", [announced("h1", prefix=Z2M)])
    await bridges.push(f"{ROOMS}/bridge/rooms", [room])
    of_room = {e for e in _registered(bridges) if e[1].startswith("living_room")}
    assert {domain for domain, _ in of_room} == {"climate", "number", "select", "sensor", "switch"}
    registry = er.async_get(bridges.hass)
    climate = registry.async_get_entity_id("climate", DOMAIN, "living_room")
    registry.async_update_entity(climate, new_entity_id="climate.mine")
    await bridges.hass.async_block_till_done()

    await bridges.push(f"{Z2M}/bridge/devices", [])
    assert of_room <= _registered(bridges)
    assert bridges.hass.states.get("climate.mine").state == "unavailable"
    await bridges.push(f"{Z2M}/bridge/devices", [announced("h1", prefix=Z2M)])
    assert bridges.hass.states.get("climate.mine").state == "heat"

    # The bridge lists it without a head, then no longer at all: the room is gone.
    await bridges.push(f"{ROOMS}/bridge/rooms", [{**room, "members": []}])
    assert not of_room & _registered(bridges)


async def test_switches_of_a_room_whose_id_contains_room_are_left_alone(bridges: Bridges) -> None:
    await bridges.online()
    await bridges.push(f"{Z2M}/bridge/devices", [announced("h1", prefix=Z2M)])
    await bridges.push(
        f"{ROOMS}/bridge/rooms",
        [{"group_id": "living_room_1", "name": "Living", "members": ["h1"]}],
    )
    changes: list[Any] = []
    bridges.hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, changes.append)
    for temperature in (19.0, 19.5):
        await bridges.push(f"{Z2M}/h1", {"local_temperature": temperature})
    assert changes == []


async def test_thermostat_of_a_head_grouped_while_home_assistant_was_stopped(
    bridges: Bridges,
) -> None:
    er.async_get(bridges.hass).async_get_or_create(
        "climate", DOMAIN, "h1", config_entry=bridges.entry
    )
    await bridges.online()
    await bridges.push(
        f"{ROOMS}/bridge/rooms", [{"group_id": "r1", "name": "Room", "members": ["h1"]}]
    )
    await bridges.push(f"{Z2M}/bridge/devices", [announced("h1", prefix=Z2M)])
    climates = {uid for domain, uid in _registered(bridges) if domain == "climate"}
    assert climates == {"r1"}


@pytest.mark.parametrize("prefix", [Z2M, CLOUD])
async def test_an_isolated_head_follows_its_bridge(bridges: Bridges, prefix: str) -> None:
    await bridges.online()
    await bridges.push(f"{prefix}/bridge/devices", [announced("h1", prefix=prefix)])
    assert _state(bridges, "climate", "h1") == "heat"
    await bridges.push(f"{prefix}/bridge/state", "offline")
    assert _state(bridges, "climate", "h1") == "unavailable"
    other = CLOUD if prefix == Z2M else Z2M
    await bridges.push(f"{other}/bridge/state", "offline")
    await bridges.push(f"{prefix}/bridge/state", "online")
    assert _state(bridges, "climate", "h1") == "heat"


async def test_holiday_record_that_comes_after_the_start(bridges: Bridges) -> None:
    topic = f"{CLOUD}/bridge/holidays"
    await bridges.push(topic, {"77": {"name": "Home", "active": False, "detail": {}}})
    assert _state(bridges, "binary_sensor", "home_77_holiday") == "off"
    assert _state(bridges, "sensor", "home_77_holiday_setpoint") == "unknown"
    before = _registered(bridges)
    await bridges.push(topic, {"77": {"name": "Home", "active": True, "detail": {}}})
    assert _registered(bridges) == before


# --- Schedules ----------------------------------------------------------------------------------


async def test_copy_of_an_unknown_schedule_is_refused(house: Bridges) -> None:
    with pytest.raises(ServiceValidationError) as err:
        await _call(house, "copy_schedule", source=_room("room-1"), targets=[_room("room-2")])
    assert err.value.translation_key == "no_schedule_recorded"
    assert house.sent() == []


async def test_only_known_days_are_copied(house: Bridges) -> None:
    await _call(house, "set_schedule", target=_room("room-1"), days={"mon": _MORNING})
    house.published.reset_mock()
    asked = {"source": _room("room-1"), "targets": [_room("room-2")]}
    for days, code in (
        (["mon", "tue"], "no_schedule_recorded"),
        (["funday"], "invalid_day"),
        ([], "invalid_day"),
    ):
        with pytest.raises(ServiceValidationError) as err:
            await _call(house, "copy_schedule", **asked, days=days)
        assert err.value.translation_key == code
    assert house.sent() == []
    await _call(house, "copy_schedule", **asked)
    await _call(house, "copy_schedule", **asked, days=["Monday"])
    assert [(t, p["weekly_schedule"]["dayofweek"]) for t, p in house.sent()] == [
        (f"{Z2M}/b/set", ["monday"])
    ] * 2


@pytest.mark.parametrize("week", [{}, {"mon": _MORNING}])
async def test_copy_from_a_room_of_a_bridge(house: Bridges, week: dict[str, Any]) -> None:
    """A bridge answers seven empty days for a room without a schedule: nothing is copied."""
    await house.push(
        f"{ROOMS}/bridge/rooms", [{"group_id": "held", "name": "Held", "members": ["a"]}]
    )
    days = {d: week.get(d, []) for d in ("mon", "tue", "wed", "thu", "fri", "sat", "sun")}

    async def answer(_hass: Any, topic: str, payload: str, **_kw: Any) -> None:
        prefix, asked, action = topic.partition("/bridge/request/")
        if asked:
            reply = {"transaction": json.loads(payload)["transaction"], "status": "ok"}
            house.companion.process_mqtt_message(
                f"{prefix}/bridge/response/{action}", json.dumps({**reply, "data": {"days": days}})
            )

    house.published.side_effect = answer
    asked = {"source": _room("held"), "targets": [_room("room-2")]}
    if week:
        await _call(house, "copy_schedule", **asked)
    else:
        with pytest.raises(ServiceValidationError) as err:
            await _call(house, "copy_schedule", **asked)
        assert err.value.translation_key == "no_schedule_recorded"
    written = [p for topic, p in house.sent() if topic == f"{Z2M}/b/set"]
    assert len(written) == (7 if week else 0)


async def test_a_week_written_day_by_day_survives_a_reload(house: Bridges) -> None:
    for day, ranges in (("mon", _MORNING), ("tue", _EVENING)):
        await _call(house, "set_schedule", target=_room("room-1"), days={day: ranges})
    assert await house.hass.config_entries.async_reload(house.entry.entry_id)
    await house.hass.async_block_till_done()
    await house.online()
    await house.push(f"{Z2M}/bridge/devices", [announced("a", prefix=Z2M)])
    days = (await _call(house, "get_schedule", target=_room("room-1")))["days"]
    assert (days["mon"], days["tue"], days["wed"]) == (_MORNING, _EVENING, [])
    house.published.reset_mock()
    await _call(house, "restore_schedule", target=_room("room-1"))
    assert [p["weekly_schedule"]["dayofweek"] for _, p in house.sent()] == [["monday"], ["tuesday"]]


async def test_a_schedule_that_could_not_be_sent_is_not_recorded(house: Bridges) -> None:
    house.published.side_effect = RuntimeError("broker down")
    with pytest.raises(RuntimeError):
        await _call(house, "set_schedule", target=_room("room-1"), days={"mon": _MORNING})
    assert house.store["room_manager"].get_room_schedule("room-1") == {}


async def test_restore_of_an_unknown_room(house: Bridges) -> None:
    with pytest.raises(ServiceValidationError) as err:
        await _call(house, "restore_schedule", target=_room("nowhere"))
    assert err.value.translation_key == "unknown_room"


# --- Messages and clean-up ----------------------------------------------------------------------


async def test_every_error_has_a_text_or_keeps_its_own_message(house: Bridges) -> None:
    from homeassistant.helpers.translation import async_get_translations

    for language in ("en", "fr"):
        texts = await async_get_translations(house.hass, language, "exceptions", {DOMAIN})
        missing = {
            code
            for code in TRANSLATED_ERRORS
            if f"component.{DOMAIN}.exceptions.{code}.message" not in texts
        }
        assert missing == set()
    monday = {"mon": _MORNING}
    await house.push(
        f"{ROOMS}/bridge/rooms", [{"group_id": "held", "name": "Held", "members": ["a"]}]
    )

    async def refuse(_hass: Any, topic: str, payload: str, **_kw: Any) -> None:
        tx = json.loads(payload)["transaction"]
        reply = {"transaction": tx, "status": "error", "code": "own_code", "error": "its reason"}
        house.companion.process_mqtt_message(f"{ROOMS}/bridge/response/x", json.dumps(reply))

    house.published.side_effect = refuse
    with pytest.raises(ServiceValidationError, match="its reason") as err:
        await _call(house, "set_schedule", target=_room("held"), days=monday)
    assert err.value.translation_key is None


async def test_fault_notice_stays_while_the_head_is_offline(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced("h1")])
    fault = {"code": "E12", "label": "synthetic"}
    await bridges.push(f"{CLOUD}/h1/availability", "online")
    await bridges.push(f"{CLOUD}/h1", {"danfoss": {"faults": [fault]}})
    await bridges.push(f"{CLOUD}/h1/availability", "offline")
    await bridges.push(f"{CLOUD}/h1", {"danfoss": {"faults": []}})

    def notices() -> list[str | None]:
        return [i.translation_key for i in ir.async_get(hass).issues.values() if i.domain == DOMAIN]

    assert notices() == ["head_fault"]
    await bridges.push(f"{CLOUD}/h1/availability", "online")
    assert notices() == []


async def test_diagnostics_hide_a_name_that_is_an_address(bridges: Bridges) -> None:
    renamed = {**announced("0x00000000000a0001", prefix=Z2M), "friendly_name": "Kitchen"}
    await bridges.push(
        f"{Z2M}/bridge/devices", [renamed, announced("0x00000000000a0002", prefix=Z2M)]
    )
    diag = await async_get_config_entry_diagnostics(bridges.hass, bridges.entry)
    assert [d["name"] for d in diag["devices"]] == ["Kitchen", "**REDACTED**"]
    assert "00000000000a000" not in json.dumps(diag, default=str)


async def test_frontend_goes_with_the_last_entry(
    bridges: Bridges, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Home Assistant 2025 still lists the entry while it is being removed."""
    gone: list[bool] = []

    async def unregister(_hass: HomeAssistant) -> None:
        gone.append(True)

    monkeypatch.setattr(
        "custom_components.danfoss_ally_cloud.async_unregister_frontend", unregister
    )
    await async_remove_entry(bridges.hass, bridges.entry)
    assert gone == [True]


# --- Whole weeks, checks before writing ---------------------------------------------------------


class _Coordinator:
    """A room coordinator as it is: it answers seven days, and stores a missing day as empty."""

    def __init__(self, bridges: Bridges, week: dict[str, Any]) -> None:
        self.bridges = bridges
        self.week = {d: week.get(d, []) for d in _WEEK}
        self.answers = True
        bridges.published.side_effect = self._publish

    async def _publish(self, _hass: Any, topic: str, payload: str, **_kw: Any) -> None:
        prefix, asked, action = topic.partition("/bridge/request/")
        if not asked:
            return
        body = json.loads(payload)
        if action == "set_schedule":
            self.week = {d: body["days"].get(d, []) for d in _WEEK}
            if not self.answers:
                raise TimeoutError
        reply = {"transaction": body["transaction"], "status": "ok", "data": {"days": self.week}}
        self.bridges.companion.process_mqtt_message(
            f"{prefix}/bridge/response/{action}", json.dumps(reply)
        )


_WEEK = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
_FULL = {day: _EVENING for day in _WEEK}


async def _held(house: Bridges, week: dict[str, Any]) -> _Coordinator:
    await house.push(
        f"{ROOMS}/bridge/rooms", [{"group_id": "held", "name": "Held", "members": ["a"]}]
    )
    return _Coordinator(house, week)


@pytest.mark.parametrize("day", ["mon", "Monday"])
async def test_one_day_written_to_a_coordinator_room_keeps_the_others(
    house: Bridges, day: str
) -> None:
    """What the panel sends: the modified days only."""
    coordinator = await _held(house, _FULL)
    await _call(house, "set_schedule", target=_room("held"), days={day: _MORNING})
    assert coordinator.week == {**_FULL, "mon": _MORNING}


async def test_one_day_copied_to_a_coordinator_room_keeps_the_others(house: Bridges) -> None:
    coordinator = await _held(house, _FULL)
    await _call(house, "set_schedule", target=_room("room-2"), days={"mon": _MORNING})
    await _call(house, "copy_schedule", source=_room("room-2"), targets=[_room("held")])
    assert coordinator.week == {**_FULL, "mon": _MORNING}


async def test_part_of_a_week_is_not_copied_to_a_room_without_a_schedule(house: Bridges) -> None:
    coordinator = await _held(house, {})
    await _call(house, "set_schedule", target=_room("room-2"), days={"mon": _MORNING})
    with pytest.raises(ServiceValidationError) as err:
        await _call(house, "copy_schedule", source=_room("room-2"), targets=[_room("held")])
    assert err.value.translation_key == "no_schedule_recorded"
    assert not any(coordinator.week.values())


async def test_the_week_is_read_again_after_a_bridge_timeout(house: Bridges) -> None:
    coordinator = await _held(house, _FULL)
    await _call(house, "get_schedule", target=_room("held"))
    coordinator.answers = False
    week = {**_FULL, "mon": _MORNING}
    with pytest.raises(ServiceValidationError) as err:
        await _call(house, "set_schedule", target=_room("held"), days=week)
    assert err.value.translation_key == "bridge_timeout"
    assert (await _call(house, "get_schedule", target=_room("held")))["days"] == week


async def test_copy_checks_every_target_before_the_first_write(house: Bridges) -> None:
    await _held(house, _FULL)
    await house.push(f"{CLOUD}/bridge/devices", [announced("c")])
    room = {"room_id": "room-3", "name": "Room 3", "head_ids": ["c"]}
    await _call(house, "companion_set_room", **room)
    await _call(house, "set_schedule", target=_room("room-1"), days=_FULL)
    await house.push(f"{ROOMS}/bridge/state", "offline")
    house.published.reset_mock()
    for last, code in (
        ("nowhere", "unknown_room"),
        ("held", "bridge_offline"),
        ("room-3", "schedule_companion_unsupported"),
    ):
        targets = [_room("room-2"), _room(last)]
        with pytest.raises(ServiceValidationError) as err:
            await _call(house, "copy_schedule", source=_room("room-1"), targets=targets)
        assert err.value.translation_key == code
    assert house.sent() == []


async def _cloud_room(house: Bridges, days: dict[str, Any]) -> list[str]:
    """A room of a Danfoss gateway with ``days``; returns the requests the bridges receive."""
    await house.push(f"{CLOUD}/bridge/devices", [announced("c")])
    await house.push(
        f"{CLOUD}/bridge/rooms", [{"group_id": "g1", "name": "Cloud", "members": ["c"]}]
    )
    asked: list[str] = []

    async def answer(_hass: Any, topic: str, payload: str, **_kw: Any) -> None:
        asked.append(topic)
        prefix, request, action = topic.partition("/bridge/request/")
        if request:
            reply = {"transaction": json.loads(payload)["transaction"], "status": "ok"}
            house.companion.process_mqtt_message(
                f"{prefix}/bridge/response/{action}", json.dumps({**reply, "data": {"days": days}})
            )

    house.published.side_effect = answer
    return asked


@pytest.mark.parametrize("last", ["room-1", "held"])
async def test_a_day_too_long_for_zigbee_stops_the_copy_before_writing(
    house: Bridges, last: str
) -> None:
    """Three periods fit in the Danfoss cloud; over Zigbee the entry at 00:00 makes seven."""
    three = [
        {"start": "06:00", "end": "08:00"},
        {"start": "11:00", "end": "13:00"},
        {"start": "17:00", "end": "21:00"},
    ]
    await house.push(
        f"{ROOMS}/bridge/rooms", [{"group_id": "held", "name": "Held", "members": ["a"]}]
    )
    asked = await _cloud_room(house, {**dict.fromkeys(_WEEK, []), "mon": three})
    with pytest.raises(ServiceValidationError) as err:
        await _call(house, "copy_schedule", source=_room("g1"), targets=[_room("g1"), _room(last)])
    assert err.value.translation_key == "too_many_transitions"
    assert asked == [f"{CLOUD}/bridge/request/get_schedule"]


async def test_a_day_changed_during_a_copy_is_not_reverted(house: Bridges) -> None:
    coordinator = await _held(house, _FULL)
    await _call(house, "set_schedule", target=_room("room-1"), days={"mon": _MORNING})
    publish = house.published.side_effect

    async def meanwhile(hass: Any, topic: str, payload: str, **kw: Any) -> None:
        if topic == f"{Z2M}/b/set":
            coordinator.week["sun"] = []
        await publish(hass, topic, payload, **kw)

    house.published.side_effect = meanwhile
    targets = [_room("room-2"), _room("held")]
    await _call(house, "copy_schedule", source=_room("room-1"), targets=targets)
    assert coordinator.week == {**_FULL, "mon": _MORNING, "sun": []}


async def test_an_unknown_day_is_refused(house: Bridges) -> None:
    with pytest.raises(ServiceValidationError) as err:
        await _call(house, "set_schedule", target=_room("room-1"), days={"funday": _MORNING})
    assert err.value.translation_key == "invalid_day"


async def test_an_edited_room_keeps_its_schedule_a_deleted_one_does_not(
    house: Bridges, hass_storage: dict[str, Any]
) -> None:
    await _call(house, "set_schedule", target=_room("room-1"), days={"mon": _MORNING})
    edited = {"room_id": "room-1", "name": "New name", "head_ids": ["a"]}
    await _call(house, "companion_set_room", **edited)
    (key,) = [k for k in hass_storage if "companion_rooms" in k]
    stored = {r["room_id"]: r["schedule"] for r in hass_storage[key]["data"]["rooms"]}
    assert stored["room-1"] == {"mon": _MORNING}

    await _call(house, "companion_delete_room", room_id="room-1")
    await _call(house, "companion_set_room", **edited)
    assert house.store["room_manager"].get_room_schedule("room-1") == {}
    await house.hass.config_entries.async_remove(house.entry.entry_id)
    await house.hass.async_block_till_done()
    assert key not in hass_storage


async def test_a_room_held_here_follows_the_bridge_of_its_heads(house: Bridges) -> None:
    assert _state(house, "climate", "room-1") == "heat"
    await house.push(f"{Z2M}/bridge/state", "offline")
    assert _state(house, "climate", "room-1") == "unavailable"
