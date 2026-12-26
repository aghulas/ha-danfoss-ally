"""Journal of the heating adjustments made by hand (contract §3.8).

The user turns a lockshield valve or changes a heating curve on site, then notes it here. The
journal only remembers: nothing is ever sent to a head, a relay or a boiler.

Kept in Home Assistant's own storage, one file per config entry. With each adjustment goes a
summary of the days before it, taken when it is noted: the detailed history is purged after about
10 days, so a comparison made later would find nothing but hourly means on that side.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import date, datetime, timedelta
from typing import Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import heating_compare as hc
from . import heating_history as heating
from . import heating_volumes
from .const import DATA_HEATING_JOURNAL, DOMAIN
from .heating_pairs import divide, is_read
from .heating_storage import async_save
from .ops_common import OperationError

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
# 1.2 adds ``comparison`` to an adjustment, and to its summary what that comparison needs. A minor
# version: 2.12.0 still reads the file.
STORAGE_MINOR_VERSION = 2
KINDS = (hc.KIND_RADIATOR, hc.KIND_CURVE)
MAX_VALUE_LENGTH = 60
MAX_NOTE_LENGTH = 2000
MAX_PLACE_LENGTH = 200
_CLOCK_SKEW = timedelta(minutes=5)
_OLDEST_YEAR = 2000  # an older date is a typing mistake
# After a start or a reload, the time for the recorder and the bridges' devices to be there.
CATCH_UP_DELAY_S = 60
# What an adjustment was made on.
_SCOPE = ("kind", "circuit", "targets", "head_id")
_INTERNAL = ("scope_heads", "before")
# Kept in a summary for the computation only.
_UNTOLD = ("judged", "periods", "compared")

Change = dict[str, Any]


class _JournalStore(Store[dict[str, Any]]):
    async def _async_migrate_func(
        self, old_major_version: int, old_minor_version: int, old_data: dict[str, Any]
    ) -> dict[str, Any]:
        if old_major_version != STORAGE_VERSION:
            raise NotImplementedError
        return {
            **old_data,
            "changes": [{"comparison": None, **change} for change in old_data["changes"]],
        }


def _storage(hass: HomeAssistant, entry_id: str) -> Store[dict[str, Any]]:
    return _JournalStore(
        hass,
        STORAGE_VERSION,
        f"{DOMAIN}.{entry_id}.heating_journal",
        atomic_writes=True,
        minor_version=STORAGE_MINOR_VERSION,
    )


async def async_remove(hass: HomeAssistant, entry_id: str) -> None:
    """Delete the journal of a removed config entry."""
    await _storage(hass, entry_id).async_remove()


async def async_setup(hass: HomeAssistant, store: dict, entry_id: str) -> None:
    """Load the journal of an entry into its store. Never prevents the entry from starting."""
    journal = HeatingJournal(hass, store, entry_id)
    try:
        await journal.async_load()
    except Exception:
        # Written by a newer version, or a read error. Without the journal in the store every
        # command is refused, so the file is never overwritten with an empty one. (Invalid JSON does
        # not come here: Home Assistant sets the file aside, opens a repair and starts empty.)
        _LOGGER.exception("The heating journal could not be read; it is left as it is")
        return
    store[DATA_HEATING_JOURNAL] = journal
    entry = hass.config_entries.async_get_entry(entry_id)
    if entry is not None:
        entry.async_on_unload(journal.stop)
        entry.async_on_unload(async_at_started(hass, journal.catch_up_later))


def of(store: dict) -> HeatingJournal:
    journal: HeatingJournal | None = store.get(DATA_HEATING_JOURNAL)
    if journal is None:
        raise OperationError("journal_unavailable", "the heating journal could not be read")
    return journal


def _day(change: Change) -> date:
    return dt_util.as_local(datetime.fromisoformat(change["at"])).date()


def _instant(value: str) -> str:
    try:
        at = dt_util.parse_datetime(value)
        at = None if at is None else dt_util.as_utc(at)
    except (ValueError, OverflowError):  # well formed, but no such day
        at = None
    if at is None or at.year < _OLDEST_YEAR:
        raise OperationError("invalid_date", "at must be an ISO date and time, from 2000 on")
    if at > dt_util.utcnow() + _CLOCK_SKEW:
        raise OperationError("invalid_date", "an adjustment cannot be in the future")
    return at.isoformat()


def _tells_more(one: dict[str, Any], two: dict[str, Any]) -> bool:
    """The comparison that led to the adjustment is read further in ``one`` than in ``two``."""

    def read(answer: dict[str, Any]) -> tuple[bool, int]:
        same = answer["comparison"]
        if same is None:
            return False, 0
        return same["status"] != hc.UNKNOWN, sum(same[k] is not None for k in ("before", "after"))

    return read(one) > read(two)


def _related(one: Change, two: Change) -> bool:
    """Same circuit: an adjustment of one can show on the other."""
    if one["circuit"] is not None and one["circuit"] == two["circuit"]:
        return True
    return not set(one["scope_heads"]).isdisjoint(two["scope_heads"])


def _compared_heads(comparison: dict[str, Any] | None) -> list[str]:
    return [
        h["head_id"] for place in (comparison or {"places": []})["places"] for h in place["heads"]
    ]


def _public(change: Change) -> Change:
    return {key: value for key, value in change.items() if key not in _INTERNAL}


class HeatingJournal:
    """Adjustments of one config entry, newest first when listed."""

    def __init__(self, hass: HomeAssistant, store: dict, entry_id: str) -> None:
        self._hass = hass
        self._store = store
        self._entry_id = entry_id
        self._lock = asyncio.Lock()
        self._task: asyncio.Task[None] | None = None
        self._to_check = False
        self._cancel_delay: CALLBACK_TYPE | None = None
        self.changes: dict[str, Change] = {}

    async def async_load(self) -> None:
        data = await _storage(self._hass, self._entry_id).async_load()
        self.changes = {change["id"]: change for change in (data or {}).get("changes", [])}

    async def _save(self, changes: dict[str, Change]) -> None:
        data = {"changes": list(changes.values())}
        if not await async_save(self._hass, lambda: _storage(self._hass, self._entry_id), data):
            raise OperationError("journal_not_saved", "the heating journal was not written")
        self.changes = changes

    def _get(self, change_id: str) -> Change:
        change = self.changes.get(change_id)
        if change is None:
            raise OperationError("unknown_change", f"adjustment not found: {change_id}")
        return change

    def payload(self) -> dict[str, Any]:
        newest = sorted(
            self.changes.values(), key=lambda c: datetime.fromisoformat(c["at"]), reverse=True
        )
        return {"changes": [_public(change) for change in newest]}

    # --- Writes to the journal, and to nothing else ----------------------------------------------

    def _comparison(
        self,
        fields: dict[str, Any],
        scope: dict[str, Any],
        scope_heads: list[str],
        old: Change | None,
    ) -> dict[str, Any] | None:
        """The comparison that led to the adjustment: its radiators as they were divided that day.

        Left out of an update, the one noted stays, as long as the adjustment is still about one of
        its radiators in the same circuit.
        """
        head = scope["head_id"]
        given = fields.get("comparison")
        if given is None:
            if old is None or "comparison" in fields:
                return None
            kept: dict[str, Any] | None = old["comparison"]
            same = all(old[key] == scope[key] for key in ("kind", "circuit", "targets"))
            return kept if same and head in _compared_heads(kept) else None
        places = [
            {"name": str(place["name"]).strip(), "heads": list(dict.fromkeys(place["heads"]))}
            for place in given["places"]
        ]
        heads = [h for place in places for h in place["heads"]]
        pair = given.get("pair")
        if (
            head not in heads
            or len(heads) != len(set(heads))
            or len(heads) < 2
            or not all(place["name"] for place in places)
            or (pair and (len(places) == 2 or pair[0] == pair[1] or not set(pair) <= set(heads)))
        ):
            raise OperationError("invalid_comparison", "two radiators or places, and the one set")
        if not set(heads) <= set(scope_heads):
            raise OperationError("unknown_target", "radiators compared not found in this circuit")
        names = {h["head_id"]: h["name"] for p in self._places(old) for h in p["heads"]}
        names |= heating.head_names(self._store, heads)
        return {
            "places": [
                {
                    "name": place["name"],
                    "heads": [{"head_id": h, "name": names.get(h, h)} for h in place["heads"]],
                }
                for place in places
            ],
            "pair": pair or None,
        }

    @staticmethod
    def _places(change: Change | None) -> list[dict[str, Any]]:
        comparison = change["comparison"] if change else None
        return comparison["places"] if comparison else []

    def _build(self, fields: dict[str, Any], old: Change | None) -> Change:
        value = str(fields["value_after"]).strip()
        if not value:
            raise OperationError("missing_value", "the new value is needed")
        scope = {
            "kind": fields["kind"],
            "circuit": fields.get("circuit"),
            "targets": fields.get("targets"),
            "head_id": fields.get("head") if fields["kind"] == hc.KIND_RADIATOR else None,
        }
        if old is not None and all(old[key] == scope[key] for key in _SCOPE):
            # Unchanged: a note can still be corrected once the radiator or the relay is gone.
            about = {k: old[k] for k in ("circuit_name", "head_name", "scope_heads")}
        else:
            about = heating.describe_scope(
                self._store, scope["circuit"], scope["targets"], scope["head_id"]
            )
            if scope["kind"] == hc.KIND_RADIATOR and about["head_name"] is None:
                raise OperationError("unknown_target", "radiator not found in this circuit")
        return {
            "id": old["id"] if old else uuid.uuid4().hex,
            "at": _instant(fields["at"]),
            **scope,
            **about,
            "value_before": str(fields.get("value_before") or "").strip(),
            "value_after": value,
            "note": str(fields.get("note") or "").strip(),
            "exclude_days": sorted({d.isoformat() for d in fields.get("exclude_days") or ()}),
            "comparison": self._comparison(fields, scope, about["scope_heads"], old),
            "before": old["before"] if old else None,
        }

    async def async_add(self, fields: dict[str, Any]) -> dict[str, Any]:
        return await self._put(fields, None)

    async def async_update(self, change_id: str, fields: dict[str, Any]) -> dict[str, Any]:
        return await self._put(fields, change_id)

    async def _put(self, fields: dict[str, Any], change_id: str | None) -> dict[str, Any]:
        async with self._lock:
            old = None if change_id is None else self._get(change_id)
            change = self._build(fields, old)
            await self._save({**self.changes, change["id"]: change})
        self._keep_summaries()
        return {"change": _public(change)}

    async def async_delete(self, change_id: str) -> dict[str, Any]:
        async with self._lock:
            self._get(change_id)
            await self._save({k: v for k, v in self.changes.items() if k != change_id})
        self._keep_summaries()
        return {"id": change_id}

    # --- Summary of the days before --------------------------------------------------------------

    def _others(self, change: Change) -> list[Change]:
        return [c for c in self.changes.values() if c["id"] != change["id"] and _related(change, c)]

    def _windows(self, change: Change) -> hc.Windows:
        others = {_day(c) for c in self._others(change)}
        return hc.windows(_day(change), others, dt_util.now().date())

    def _kept_from(self) -> date:
        """First day the recorder surely still holds in detail, from midnight."""
        return dt_util.now().date() - timedelta(days=heating.keep_days(self._hass) - 1)

    @staticmethod
    def _kept_before(change: Change, days: hc.Days) -> dict[str, Any] | None:
        """The stored summary, if it still answers: same object, days and exclusions."""
        last = change["before"]
        for kept in (last, (last or {}).get("earlier")):
            if kept and kept["scope"] == [change[key] for key in _SCOPE]:
                summary = HeatingJournal._answering(kept, change, days)
                if summary is not None:
                    return summary
        return None

    @staticmethod
    def _answering(kept: dict[str, Any], change: Change, days: hc.Days) -> dict[str, Any] | None:
        """This record's summary, if it is of these days with these exclusions."""
        summary: dict[str, Any] = kept["summary"]
        first, last = summary["first_day"], summary["last_day"]
        excluded = [d for d in change["exclude_days"] if first <= d <= last]
        if (
            first < days[0].isoformat()
            or last != (days[1] - timedelta(days=1)).isoformat()
            or excluded != kept["exclude_days"]
        ):
            return None
        return summary

    @staticmethod
    def _readable(change: Change, summary: dict[str, Any] | None) -> set[str]:
        """The radiators compared whose figures are really in this summary."""
        facts = (summary or {}).get("compared", {})
        return {h for h in _compared_heads(change["comparison"]) if is_read(facts.get(h))}

    def _earlier(self, change: Change, summary: dict[str, Any]) -> dict[str, Any] | None:
        """The record to keep beside a new summary that has lost a radiator compared.

        Facts of different days are never merged: the whole earlier record stays, and serves again
        when it answers.
        """
        last = change["before"]
        records = [r for r in (last, (last or {}).get("earlier")) if r is not None]
        new = self._readable(change, summary)
        lost = [r for r in records if self._readable(change, r["summary"]) - new]
        best = max(lost, key=lambda r: len(self._readable(change, r["summary"])), default=None)
        return best and {k: best[k] for k in ("scope", "exclude_days", "summary")}

    def _comparison_before(
        self, change: Change, days: hc.Days, before: dict[str, Any]
    ) -> dict[str, Any]:
        """The days before for the comparison: the earlier record if it knows more radiators."""
        earlier = (change["before"] or {}).get("earlier")
        kept = earlier and self._answering(earlier, change, days)
        if (
            kept
            and (kept["start_hour"], kept["end_hour"]) == (before["start_hour"], before["end_hour"])
            and self._readable(change, kept) > self._readable(change, before)
        ):
            return dict(kept)
        return before

    async def _read(
        self,
        change: Change,
        days: hc.Days,
        step: str,
        hours: tuple[int | None, int | None] = (None, None),
    ) -> dict[str, Any]:
        analysis = await heating.analysis(
            self._hass,
            self._store,
            circuit_id=change["circuit"],
            targets=change["targets"],
            step=step,
            window=days,
            exclude_days=[date.fromisoformat(d) for d in change["exclude_days"]],
            start_hour=hours[0],
            end_hour=hours[1],
            facts_of=_compared_heads(change["comparison"]),
        )
        return hc.summary(analysis, change["head_id"])

    @callback
    def catch_up_later(self, _hass: HomeAssistant) -> None:
        """Take the summaries that a restart, a reload or a recorder error left out."""

        @callback
        def _now(_at: datetime) -> None:
            self._cancel_delay = None
            self._keep_summaries()

        self._cancel_delay = async_call_later(self._hass, CATCH_UP_DELAY_S, _now)

    @callback
    def stop(self) -> None:
        if self._cancel_delay is not None:
            self._cancel_delay()
            self._cancel_delay = None
        if self._task is not None:
            self._task.cancel()

    @callback
    def _keep_summaries(self) -> None:
        """In the background: slow (the recorder is read), and allowed to fail.

        Every adjustment is checked, as each one can change the days read for the others; those
        whose summary still answers, or whose detail is gone, cost nothing.
        """
        self._to_check = True
        if self._task is None or self._task.done():
            self._task = self._hass.async_create_background_task(
                self._keep_all(), name=f"{DOMAIN} heating journal summaries"
            )

    async def _keep_all(self) -> None:
        while self._to_check:
            self._to_check = False
            for change_id in list(self.changes):
                await self._keep_before(change_id)

    async def _keep_before(self, change_id: str) -> None:
        """Take the summary now if the detail is still there; else keep whatever was stored."""
        change = self.changes.get(change_id)
        if change is None:
            return
        try:
            days = self._windows(change).before
            near = hc.detailed(days, self._kept_from())
            if near is None:
                return
            stored = self._kept_before(change, days)
            # A shorter one still answers, but is taken again while more days can be read: the
            # adjustment that had cut it may have been deleted or moved.
            whole = stored is not None and stored["first_day"] <= near[0].isoformat()
            held = self._readable(change, stored)
            missing = set(_compared_heads(change["comparison"])) - held
            if whole and (not missing or missing.isdisjoint(self._circuit_heads(change))):
                return
            summary = await self._read(change, near, "15min")
            if change["head_id"] is not None and summary["head"] is None:
                return  # radiator not known yet, just after a start: left for another pass
            if whole and not self._readable(change, summary) - held:
                return  # fewer days, for no radiator more
        except OperationError as err:
            _LOGGER.debug("No summary of the days before an adjustment: %s", err.code)
            return
        except Exception:
            _LOGGER.exception("The days before an adjustment could not be summed up")
            return
        first, last = summary["first_day"], summary["last_day"]
        kept = {
            "scope": [change[key] for key in _SCOPE],
            "exclude_days": [d for d in change["exclude_days"] if first <= d <= last],
            "summary": summary,
            "earlier": self._earlier(change, summary),
        }
        async with self._lock:
            # Corrected or deleted meanwhile, or the entry was unloaded: not ours to write any more.
            if self.changes.get(change["id"]) is not change:
                return
            if self._hass.data.get(DOMAIN, {}).get(self._entry_id) is not self._store:
                return
            try:
                await self._save({**self.changes, change["id"]: {**change, "before": kept}})
            except OperationError as err:
                _LOGGER.warning("Summary of the days before not kept: %s", err.code)

    # --- Comparison ------------------------------------------------------------------------------

    def _circuit_heads(self, change: Change) -> set[str]:
        rooms = heating.circuit_rooms(self._store, change["circuit"], change["targets"])
        return {h for room in rooms for h in room["head_ids"]}

    def _division(self, change: Change) -> str | None:
        """Whether the radiators compared are still divided as they were (§3.10)."""
        book = heating_volumes.find(self._store)
        if book is None:
            return "volumes_unavailable"
        try:
            rooms = heating.circuit_rooms(self._store, change["circuit"], change["targets"])
        except OperationError:  # circuit gone: nothing to say of its division
            return None
        now = [set(place["head_ids"]) for place in divide(rooms, book.volumes.values())]
        # A radiator gone, or not back yet after a start, is not a division that changed.
        places = [[h["head_id"] for h in place["heads"]] for place in self._places(change)]
        then = [known for ids in places if (known := set(heating.head_names(self._store, ids)))]
        return None if all(place in now for place in then) else "volumes_changed"

    async def compare(self, change_id: str) -> dict[str, Any]:
        """Days before against days after, same hours and same step. Writes nothing."""
        change = self._get(change_id)
        windows = self._windows(change)
        kept_from = self._kept_from()
        kept = self._kept_before(change, windows.before)
        near_before = hc.detailed(windows.before, kept_from)
        near_after = hc.detailed(windows.after, kept_from) if windows.after else None

        async def attempt(
            step: str, before_days: hc.Days, after_days: hc.Days | None, known: dict | None
        ) -> dict[str, Any]:
            before = known or await self._read(change, before_days, step)
            hours = (before["start_hour"], before["end_hour"])
            after = await self._read(change, after_days, step, hours) if after_days else None
            first = date.fromisoformat(before["first_day"])
            end = after_days[1] if after_days else _day(change) + timedelta(days=1)
            others = [c["id"] for c in self._others(change) if first <= _day(c) < end]
            comparison = change["comparison"]
            told = hc.compare(
                change["kind"],
                before,
                after,
                others=bool(others),
                more_to_come=windows.more_until is not None,
            )
            public = [
                side and {k: v for k, v in side.items() if k not in _UNTOLD}
                for side in (before, after)
            ]
            same = None
            if comparison is not None:
                same = hc.same_comparison(
                    comparison,
                    self._comparison_before(change, windows.before, before)
                    if step == "15min"
                    else before,
                    after,
                    others=bool(others),
                    more_to_come=windows.more_until is not None,
                    division=self._division(change),
                )
            return {
                "change_id": change["id"],
                "step": step,
                **told,
                "before": public[0],
                "after": public[1],
                "comparison": same and {"step": step, **same},
                "other_changes": others,
                "cut": windows.cut,
                "more_until": windows.more_until.isoformat() if windows.more_until else None,
                "recorder_keep_days": heating.keep_days(self._hass),
            }

        # Shares read on 15-minute and on hourly means cannot be compared: one step for both sides.
        detail = near_before if kept is None else windows.before
        fine = None
        if detail is not None and (windows.after is None or near_after is not None):
            fine = await attempt("15min", detail, near_after, kept)
            # Hourly means go further back: of use only if days are missing in detail.
            all_after = near_after == windows.after

            def settled(told: dict[str, Any] | None) -> bool:
                return (
                    told is None
                    or told["status"] != hc.UNKNOWN
                    or (all_after and "before_unknown" not in told["confidence"]["reasons"])
                )

            if settled(fine) and settled(fine["comparison"]):
                return fine
        hourly = await attempt("hour", windows.before, windows.after, None)
        if fine is None:
            return hourly
        told, other = fine, hourly
        if not settled(fine) and hourly["status"] != hc.UNKNOWN:
            told, other = hourly, fine
        # The comparison needs a day more than the radiator: it may be readable at the other step
        # only, which it then says. Not with other adjustments than those told.
        if told["other_changes"] == other["other_changes"] and _tells_more(other, told):
            return {**told, "comparison": other["comparison"]}
        return told
