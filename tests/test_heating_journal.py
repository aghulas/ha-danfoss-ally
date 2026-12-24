"""Journal of the heating adjustments (contract §3.8): storage, rights, comparison.

Same synthetic fleet and in-memory recorder as the heating indicators.
"""

from __future__ import annotations

import asyncio
from datetime import date, datetime, timedelta
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

import pytest
import voluptuous as vol
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util
from homeassistant.util.file import WriteError
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
)

from custom_components.danfoss_ally_cloud import async_remove_entry
from custom_components.danfoss_ally_cloud import heating_history as heating
from custom_components.danfoss_ally_cloud import heating_journal as hj
from custom_components.danfoss_ally_cloud import websocket_api as ws
from custom_components.danfoss_ally_cloud.const import (
    DATA_COORDINATOR,
    DATA_HEATING_JOURNAL,
    DOMAIN,
)
from custom_components.danfoss_ally_cloud.ops_common import OperationError

from .test_heating_history import (
    ENTRY,
    ZIGBEE_CIRCUIT,
    _Connection,
    _midnight,
    _register,
    _store,
    auto_enable_custom_integrations,  # noqa: F401 - the recorder before ``hass``
)

ROOMS = [{"type": "room", "id": "room_1"}, {"type": "room", "id": "room_2"}]
KEY = f"{DOMAIN}.{ENTRY}.heating_journal"


async def _setup(hass: HomeAssistant) -> dict[str, Any]:
    store = _store(hass)
    await hj.async_setup(hass, store, ENTRY)
    return store


async def _call(
    hass: HomeAssistant, handler: Any, *, admin: bool = True, **fields: Any
) -> _Connection:
    connection = _Connection(admin)
    message = {"id": 1, "type": handler._ws_command, **fields}
    handler(hass, connection, handler._ws_schema(message))
    await hass.async_block_till_done(wait_background_tasks=True)
    return connection


def _at(days_ago: int, hour: int = 10) -> str:
    return (_midnight(days_ago) + timedelta(hours=hour)).isoformat()


def _radiator(days_ago: int = 1, head: str = "0xA1", **fields: Any) -> dict[str, Any]:
    return {
        "kind": "radiator",
        "at": _at(days_ago),
        "circuit": ZIGBEE_CIRCUIT,
        "head": head,
        "value_before": " 3 turns ",
        "value_after": "2 turns",
        **fields,
    }


def _curve(days_ago: int = 1, **fields: Any) -> dict[str, Any]:
    values = {"circuit": ZIGBEE_CIRCUIT, "value_before": "20", "value_after": "19"}
    return {"kind": "curve", "at": _at(days_ago), **values, **fields}


async def _add(hass: HomeAssistant, fields: dict[str, Any]) -> str:
    connection = await _call(hass, ws.ws_heating_journal_add, **fields)
    assert connection.errors == {}
    return connection.results[1]["change"]["id"]


async def _compare(hass: HomeAssistant, change: str) -> dict[str, Any]:
    connection = await _call(hass, ws.ws_heating_journal_compare, admin=False, change=change)
    assert connection.errors == {}
    return connection.results[1]


class _Recorded:
    """Statistics of the fleet, in place of the recorder's: every hour for good, the 15-minute step
    for ``keep_days`` before the date the test is at.

    ``value(head, days ago)`` is (opening, temperature), counted from the real today. Comfort 20 °C
    from 08:00 to 17:00, else 16 °C. ``off``: days (ago) with the boiler stopped.
    """

    def __init__(self, hass: HomeAssistant, value: Any, off: tuple[int, ...] = ()) -> None:
        self._value, self._off = value, off
        self._today = dt_util.now().date()
        self._what = {
            _register(hass, "sensor", platform, f"{head}_{what}"): (head, i)
            for head in ("0xA1", "0xA2", "0xA3")
            for i, (platform, what) in enumerate(
                ((DOMAIN, "valve_opening"), ("mqtt", "local_temperature_zigbee2mqtt"))
            )
        } | {
            _register(hass, "sensor", DOMAIN, f"{room}_active_setpoint"): (None, 0)
            for room in ("room_1", "room_2")
        }

    def _at(self, what: tuple[str | None, int], local: datetime) -> float:
        head, i = what
        if head is None:
            return 20.0 if 8 <= local.hour < 17 else 16.0
        ago = (self._today - local.date()).days
        return float((100.0, 12.0)[i] if ago in self._off else self._value(head, ago)[i])

    def __call__(
        self, hass: HomeAssistant, ids: list[str], start: datetime, end: datetime, step: str
    ) -> dict[str, dict[float, float]]:
        if step == "15min":
            start = max(start, dt_util.now() - timedelta(days=heating.keep_days(hass)))
        step_s = heating.STEPS[step][0]
        first, last = (int(d.timestamp() // step_s) for d in (start, end))
        tz = dt_util.get_default_time_zone()
        times = [(i * step_s, datetime.fromtimestamp(i * step_s, tz)) for i in range(first, last)]
        return {
            i: {ts: self._at(self._what[i], local) for ts, local in times}
            for i in ids
            if i in self._what
        }


@pytest.fixture
def recorded(hass: HomeAssistant):
    """``recorded(value, off=…)``: what the analyses read from now on."""
    patches = []

    def use(value: Any, off: tuple[int, ...] = ()) -> None:
        patches.append(patch.object(heating, "_read_statistics", _Recorded(hass, value, off)))
        patches[-1].start()

    yield use
    for active in patches:
        active.stop()


def _on(days_ago: int) -> Any:
    """As if today were ``days_ago`` days ago."""
    return patch.object(dt_util, "now", return_value=_midnight(days_ago) + timedelta(hours=20))


async def _add_then(hass: HomeAssistant, fields: dict[str, Any], days_ago: int) -> str:
    """Noted on that very day, as it should be."""
    with _on(days_ago):
        return await _add(hass, fields)


def _improved(since: int) -> Any:
    """0xA1 is short of heat until ``since`` days ago, then normal; the others are normal."""

    def value(head: str, ago: int) -> tuple[float, float]:
        return (100.0, 18.0) if head == "0xA1" and ago > since else (50.0, 20.0)

    return value


# --- Notes --------------------------------------------------------------------------------------


async def test_add_list_update_delete(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    await _setup(hass)
    first = await _add(hass, _radiator(3, note=" noisy "))
    second = await _add(hass, _curve(1, exclude_days=[_midnight(2).date().isoformat()]))

    listed = (await _call(hass, ws.ws_heating_journal, admin=False)).results[1]["changes"]
    assert [c["id"] for c in listed] == [second, first]
    assert listed[1] == {
        "id": first,
        "at": dt_util.as_utc(_midnight(3) + timedelta(hours=10)).isoformat(),
        "kind": "radiator",
        "circuit": ZIGBEE_CIRCUIT,
        "targets": None,
        "head_id": "0xA1",
        "circuit_name": "Relais Zigbee",
        "head_name": "Tete 1",
        "value_before": "3 turns",
        "value_after": "2 turns",
        "note": "noisy",
        "exclude_days": [],
    }
    assert listed[0]["head_id"] is None and len(listed[0]["exclude_days"]) == 1

    fixed = await _call(
        hass, ws.ws_heating_journal_update, change=first, **_radiator(2, value_after="1 turn")
    )
    assert fixed.results[1]["change"]["value_after"] == "1 turn"
    assert fixed.results[1]["change"]["id"] == first
    assert len(hass_storage[KEY]["data"]["changes"]) == 2

    assert (await _call(hass, ws.ws_heating_journal_delete, change=first)).results[1] == {
        "id": first
    }
    assert [c["id"] for c in hass_storage[KEY]["data"]["changes"]] == [second]
    gone = await _call(hass, ws.ws_heating_journal_delete, change=first)
    assert gone.errors[1][0] == "unknown_change"


async def test_kept_over_a_restart_then_removed_with_the_entry(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    await _setup(hass)
    change = await _add(hass, _radiator())
    assert hass_storage[KEY]["version"] == hj.STORAGE_VERSION
    store = await _setup(hass)  # a new store, read again from the file
    assert list(hj.of(store).changes) == [change]
    await async_remove_entry(hass, MockConfigEntry(domain=DOMAIN, entry_id=ENTRY))
    assert KEY not in hass_storage


async def test_a_journal_of_a_newer_version_is_refused_and_left_alone(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    newer = {"version": 99, "minor_version": 1, "key": KEY, "data": {"changes": ["?"]}}
    hass_storage[KEY] = newer
    store = await _setup(hass)
    assert DATA_HEATING_JOURNAL not in store
    for handler, fields in ((ws.ws_heating_journal, {}), (ws.ws_heating_journal_add, _curve())):
        connection = await _call(hass, handler, **fields)
        assert connection.errors[1][0] == "journal_unavailable"
    assert hass_storage[KEY] == newer


@pytest.mark.parametrize(
    "handler",
    [ws.ws_heating_journal_add, ws.ws_heating_journal_update, ws.ws_heating_journal_delete],
)
async def test_writing_is_for_administrators(hass: HomeAssistant, handler: Any) -> None:
    store = await _setup(hass)
    fields = {} if handler is ws.ws_heating_journal_delete else _curve()
    if handler is not ws.ws_heating_journal_add:
        fields["change"] = "x"
    with pytest.raises(Unauthorized):
        await _call(hass, handler, admin=False, **fields)
    assert hj.of(store).changes == {}


@pytest.mark.parametrize(
    ("fields", "code"),
    [
        (_curve(circuit="relay:none"), "unknown_target"),
        ({**_curve(), "targets": ROOMS}, "unknown_target"),  # one or the other
        (_radiator(head="devC"), "unknown_target"),  # a radiator of another circuit
        ({k: v for k, v in _radiator().items() if k != "head"}, "unknown_target"),
        (_curve(value_after="  "), "missing_value"),
        (_curve(at="yesterday"), "invalid_date"),
        (_curve(at="2999-01-01T00:00:00+00:00"), "invalid_date"),
        (_curve(at="2026-13-45T10:00:00"), "invalid_date"),
        (_curve(at="0001-01-01T00:00:00+05:00"), "invalid_date"),
        (_curve(at="0001-01-01T00:00:00+00:00"), "invalid_date"),
        (_curve(at="0206-01-01T00:00:00+00:00"), "invalid_date"),
    ],
)
async def test_refused_notes(hass: HomeAssistant, fields: dict[str, Any], code: str) -> None:
    store = await _setup(hass)
    connection = await _call(hass, ws.ws_heating_journal_add, **fields)
    assert connection.errors[1][0] == code and hj.of(store).changes == {}


async def test_long_texts_are_refused_by_the_schema(hass: HomeAssistant) -> None:
    for extra in ({"value_after": "x" * 61}, {"note": "x" * 2001}, {"kind": "boiler"}):
        with pytest.raises(vol.Invalid):
            message = {"id": 1, "type": ws.ws_heating_journal_add._ws_command, **_curve(), **extra}
            ws.ws_heating_journal_add._ws_schema(message)


async def test_a_note_can_be_corrected_once_the_radiator_is_gone(hass: HomeAssistant) -> None:
    store = await _setup(hass)
    change = await _add(hass, _radiator())
    store[DATA_COORDINATOR] = SimpleNamespace(data={}, rooms={}, relay_rooms={})
    fixed = await _call(
        hass, ws.ws_heating_journal_update, change=change, **_radiator(note="replaced")
    )
    assert fixed.results[1]["change"]["note"] == "replaced"
    assert fixed.results[1]["change"]["head_name"] == "Tete 1"
    moved = await _call(hass, ws.ws_heating_journal_update, change=change, **_radiator(head="0xA2"))
    assert moved.errors[1][0] == "unknown_target"


async def test_the_account_is_the_one_that_holds_the_adjustment(hass: HomeAssistant) -> None:
    store = await _setup(hass)
    change = await _add(hass, _curve())
    empty = SimpleNamespace(data={}, rooms={}, relay_rooms={}, holidays={})
    entries = {"other": {DATA_COORDINATOR: empty}, ENTRY: store}
    assert ws._owners(entries, {"change": change}) == [store]
    assert ws._owners(entries, {"change": "none"}) == []


# --- Comparison ---------------------------------------------------------------------------------


async def test_before_and_after_in_detail_with_the_same_hours(
    hass: HomeAssistant, recorded: Any
) -> None:
    store = await _setup(hass)
    recorded(_improved(5))
    change = await _add_then(hass, _radiator(6), 6)
    assert hj.of(store).changes[change]["before"] is not None
    seen = []
    real = heating.analysis

    async def spy(*args: Any, **kwargs: Any) -> Any:
        seen.append(kwargs)
        return await real(*args, **kwargs)

    with patch.object(heating, "analysis", spy):
        out = await _compare(hass, change)
    assert out["status"] == "comparable" and out["step"] == "15min"
    assert out["before"]["head"]["reading"] == "short_net"
    assert out["after"]["head"]["reading"] == "normal"
    day = _midnight(6).date().isoformat()
    # Nine days were left in detail when it was noted, five have passed since.
    assert (len(out["before"]["days"]), len(out["after"]["days"])) == (9, 5)
    assert day not in out["before"]["days"] + out["after"]["days"]
    assert (out["after"]["start_hour"], out["after"]["end_hour"]) == (8, 17)
    # Only the days after were read, on the hours found before.
    (asked,) = seen
    assert (asked["start_hour"], asked["end_hour"], asked["step"]) == (8, 17, "15min")
    assert "judged" not in out["before"] and out["before"]["circuit"]["judged_heads"] == 3
    assert "weather_not_corrected" in out["confidence"]["reasons"]
    assert out["more_until"] == (_midnight(6).date() + timedelta(days=14)).isoformat()


async def test_a_stopped_boiler_is_left_out_on_both_sides(
    hass: HomeAssistant, recorded: Any
) -> None:
    await _setup(hass)
    recorded(_improved(5), off=(8, 2))
    out = await _compare(hass, await _add_then(hass, _radiator(6), 6))
    assert out["before"]["left_out_days"] == [_midnight(8).date().isoformat()]
    assert out["after"]["left_out_days"] == [_midnight(2).date().isoformat()]
    assert out["before"]["head"]["temperature"] == 18.0


async def test_the_first_days_it_is_too_early(hass: HomeAssistant, recorded: Any) -> None:
    await _setup(hass)
    recorded(_improved(0))
    out = await _compare(hass, await _add(hass, _radiator(1)))
    assert out["after"] is None and out["status"] == "unknown"
    assert out["confidence"]["reasons"] == ["too_early"]
    assert out["before"]["head"]["reading"] == "short_net"
    out = await _compare(hass, await _add_then(hass, _radiator(3), 3))
    assert out["confidence"]["reasons"] == ["too_early"] and len(out["after"]["days"]) == 2


async def test_weeks_later_both_sides_are_read_on_hourly_means(
    hass: HomeAssistant, recorded: Any
) -> None:
    """The summary kept is in detail, the days after are not any more: both are read again."""
    store = await _setup(hass)
    recorded(_improved(44))
    change = await _add_then(hass, _radiator(45), 45)
    assert hj.of(store).changes[change]["before"] is not None
    out = await _compare(hass, change)
    assert out["status"] == "comparable" and out["step"] == "hour"
    assert len(out["before"]["days"]) == len(out["after"]["days"]) == 14
    assert out["confidence"]["level"] == "low" and "hourly_means" in out["confidence"]["reasons"]
    assert out["more_until"] is None


async def test_noted_long_after_there_is_no_detail_to_keep(
    hass: HomeAssistant, recorded: Any
) -> None:
    store = await _setup(hass)
    recorded(_improved(5))
    change = await _add(hass, _radiator(6))
    assert hj.of(store).changes[change]["before"] is None
    out = await _compare(hass, change)
    assert out["step"] == "hour" and out["status"] == "comparable"


async def test_the_summary_follows_the_date_and_the_object_not_the_note(
    hass: HomeAssistant, recorded: Any
) -> None:
    store = await _setup(hass)
    recorded(_improved(0))
    change = await _add(hass, _radiator(1))
    book = hj.of(store)

    async def update(**fields: Any) -> None:
        fields = {**_radiator(fields.pop("days_ago")), **fields}
        done = await _call(hass, ws.ws_heating_journal_update, change=change, **fields)
        assert done.errors == {}

    def kept(what: str) -> Any:
        return book.changes[change]["before"]["summary"][what]

    with patch.object(heating, "analysis") as read:
        await update(days_ago=1, note="n")
    read.assert_not_called()
    assert kept("last_day") == _midnight(2).date().isoformat()
    await update(days_ago=2)
    assert kept("last_day") == _midnight(3).date().isoformat()
    excluded = _midnight(7).date().isoformat()
    await update(days_ago=2, exclude_days=[excluded])
    assert excluded not in kept("days")
    # Later the detail is gone: the summary no longer answers for that day, the hourly means do.
    later, at = dt_util.now() + timedelta(days=9), _at(2)
    with patch.object(dt_util, "now", return_value=later):
        await update(days_ago=2, at=at)
        out = await _compare(hass, change)
        assert out["step"] == "hour" and excluded in out["before"]["days"]
        # Left out again, it answers again.
        await update(days_ago=2, at=at, exclude_days=[excluded])
        out = await _compare(hass, change)
        assert out["step"] == "15min" and excluded not in out["before"]["days"]


async def test_a_recorder_failure_never_loses_the_note(hass: HomeAssistant) -> None:
    store = await _setup(hass)
    for error in (OperationError("recorder_unavailable"), RuntimeError("boom")):
        with patch.object(heating, "analysis", side_effect=error):
            change = await _add(hass, _radiator())
        assert hj.of(store).changes[change]["before"] is None


async def test_the_summary_of_a_deleted_note_is_dropped(hass: HomeAssistant, recorded: Any) -> None:
    store = await _setup(hass)
    recorded(_improved(0))
    book = hj.of(store)
    added = await _add(hass, _radiator(1))
    book.changes[added]["before"] = None
    real = heating.analysis

    async def deleted_meanwhile(*args: Any, **kwargs: Any) -> Any:
        await book.async_delete(added)
        return await real(*args, **kwargs)

    with patch.object(heating, "analysis", deleted_meanwhile):
        await book._keep_before(added)
    assert book.changes == {}


async def test_another_adjustment_of_the_circuit_is_reported(
    hass: HomeAssistant, recorded: Any
) -> None:
    await _setup(hass)
    recorded(_improved(5))
    change = await _add_then(hass, _radiator(6), 6)
    # Another circuit changes nothing here.
    await _add(hass, _curve(4, circuit="relay:devR"))
    assert (await _compare(hass, change))["other_changes"] == []

    # Rooms picked by hand that share a radiator with the relay's circuit: the same water.
    same_day = await _add(
        hass, {k: v for k, v in _curve(5).items() if k != "circuit"} | {"targets": ROOMS[:1]}
    )
    out = await _compare(hass, change)
    assert out["status"] == "not_attributable" and out["other_changes"] == [same_day]
    await _call(hass, ws.ws_heating_journal_delete, change=same_day)

    for days_ago in (3, 9):  # after, then before
        other = await _add_then(hass, _curve(days_ago), days_ago)
        out = await _compare(hass, change)
        assert out["status"] == "not_attributable" and out["other_changes"] == [other]
        await _call(hass, ws.ws_heating_journal_delete, change=other)
    assert (await _compare(hass, change))["status"] == "comparable"


async def test_a_side_stops_at_the_adjustment_of_the_week_before(
    hass: HomeAssistant, recorded: Any
) -> None:
    await _setup(hass)
    recorded(_improved(5))
    await _add_then(hass, _curve(13), 13)
    change = await _add_then(hass, _radiator(6), 6)
    out = await _compare(hass, change)
    assert out["cut"] and out["other_changes"] == [] and out["status"] == "comparable"
    assert date.fromisoformat(out["before"]["first_day"]) == _midnight(12).date()


async def test_compare_reports_what_cannot_be_read(hass: HomeAssistant) -> None:
    store = await _setup(hass)
    missing = await _call(hass, ws.ws_heating_journal_compare, change="none")
    assert missing.errors[1][0] == "unknown_change"
    change = await _add(hass, _radiator(5))
    out = await _compare(hass, change)  # nothing recorded
    assert out["status"] == "unknown" and "before_unknown" in out["confidence"]["reasons"]
    with patch.object(hass.config, "components", set()), pytest.raises(OperationError) as err:
        await hj.of(store).compare(change)
    assert err.value.code == "recorder_unavailable"


# --- Kept for good, and in time -----------------------------------------------------------------


async def test_a_write_the_disk_refuses_is_said(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    store = await _setup(hass)
    kept = await _add(hass, _radiator())
    before = dict(hj.of(store).changes)
    with patch.object(Store, "_async_write_data", side_effect=WriteError("no space left")):
        for handler, fields in (
            (ws.ws_heating_journal_add, _curve()),
            (ws.ws_heating_journal_update, {"change": kept, **_radiator(note="lost")}),
            (ws.ws_heating_journal_delete, {"change": kept}),
        ):
            connection = await _call(hass, handler, **fields)
            assert connection.errors[1][0] == "journal_not_saved"
            assert hj.of(store).changes == before
    # What is on screen is what a restart gives back.
    assert hj.of(await _setup(hass)).changes == before


async def test_a_summary_the_disk_refuses_leaves_the_note(
    hass: HomeAssistant, recorded: Any
) -> None:
    store = await _setup(hass)
    with patch.object(heating, "analysis", side_effect=OperationError("recorder_unavailable")):
        change = await _add(hass, _radiator(1))
    recorded(_improved(0))
    with patch.object(Store, "_async_write_data", side_effect=WriteError("no space left")):
        await hj.of(store)._keep_before(change)
    assert hj.of(store).changes[change]["before"] is None


async def test_a_note_dated_earlier_renews_the_summary_of_the_others(
    hass: HomeAssistant, recorded: Any
) -> None:
    store = await _setup(hass)
    recorded(_improved(11))
    change = await _add_then(hass, _radiator(12), 12)
    first = hj.of(store).changes[change]["before"]["summary"]["first_day"]
    await _add_then(hass, _curve(19), 11)
    again = hj.of(store).changes[change]["before"]["summary"]["first_day"]
    assert first < again == _midnight(18).date().isoformat()
    out = await _compare(hass, change)
    assert out["cut"] and out["step"] == "15min" and out["confidence"]["level"] == "medium"


async def test_deleting_the_note_that_cut_a_summary_gives_its_days_back(
    hass: HomeAssistant, recorded: Any
) -> None:
    store = await _setup(hass)
    recorded(_improved(11))
    book = hj.of(store)
    change = await _add_then(hass, _radiator(12), 12)
    whole = book.changes[change]["before"]["summary"]["first_day"]
    mistyped = await _add_then(hass, _curve(19), 12)
    assert book.changes[change]["before"]["summary"]["first_day"] > whole
    with _on(12):
        await book.async_delete(mistyped)
        await hass.async_block_till_done(wait_background_tasks=True)
    assert book.changes[change]["before"]["summary"]["first_day"] == whole


async def test_no_summary_is_kept_without_the_radiator(hass: HomeAssistant, recorded: Any) -> None:
    store = await _setup(hass)
    recorded(_improved(0))
    book = hj.of(store)
    change = await _add(hass, _radiator(1))
    book.changes[change]["before"] = None
    real = heating.analysis

    async def not_there_yet(*args: Any, **kwargs: Any) -> Any:
        out = await real(*args, **kwargs)
        return {**out, "heads": [h for h in out["heads"] if h["head_id"] != "0xA1"]}

    with patch.object(heating, "analysis", not_there_yet):
        await book._keep_before(change)
    assert book.changes[change]["before"] is None
    await book._keep_before(change)
    assert book.changes[change]["before"] is not None


async def test_a_missing_summary_is_taken_after_the_start(
    hass: HomeAssistant, recorded: Any
) -> None:
    entry = MockConfigEntry(domain=DOMAIN, entry_id=ENTRY)
    entry.add_to_hass(hass)
    store = await _setup(hass)
    with patch.object(heating, "analysis", side_effect=OperationError("recorder_unavailable")):
        change = await _add(hass, _radiator(1))
    recorded(_improved(0))
    delay = timedelta(seconds=hj.CATCH_UP_DELAY_S + 1)

    # Unloaded before the delay is over: nothing is read any more.
    hj.of(store).stop()
    async_fire_time_changed(hass, dt_util.utcnow() + delay)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert hj.of(store).changes[change]["before"] is None

    store = await _setup(hass)
    assert hj.of(store).changes[change]["before"] is None
    async_fire_time_changed(hass, dt_util.utcnow() + delay)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert hj.of(store).changes[change]["before"] is not None


async def test_unloading_stops_the_reading(hass: HomeAssistant) -> None:
    store = await _setup(hass)
    book = hj.of(store)
    started = asyncio.Event()

    async def endless(*_args: Any, **_kwargs: Any) -> None:
        started.set()
        await asyncio.Event().wait()

    with patch.object(heating, "analysis", endless):
        await book.async_add(_radiator())
        await started.wait()
        book.stop()
        with pytest.raises(asyncio.CancelledError):
            await book._task


async def test_too_early_keeps_the_detail_of_the_days_before(
    hass: HomeAssistant, recorded: Any
) -> None:
    await _setup(hass)
    recorded(_improved(2))
    change = await _add_then(hass, _radiator(3), 3)
    with patch.object(heating, "analysis", wraps=heating.analysis) as read:
        out = await _compare(hass, change)
    assert read.call_count == 1  # the days after only
    assert out["step"] == "15min" and out["confidence"]["reasons"] == ["too_early"]
    assert len(out["before"]["days"]) == 9
