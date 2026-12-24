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
from .const import DATA_HEATING_JOURNAL, DOMAIN
from .ops_common import OperationError

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
KINDS = (hc.KIND_RADIATOR, hc.KIND_CURVE)
MAX_VALUE_LENGTH = 60
MAX_NOTE_LENGTH = 2000
_CLOCK_SKEW = timedelta(minutes=5)
_OLDEST_YEAR = 2000  # an older date is a typing mistake
# After a start or a reload, the time for the recorder and the bridges' devices to be there.
CATCH_UP_DELAY_S = 60
# What an adjustment was made on.
_SCOPE = ("kind", "circuit", "targets", "head_id")
_INTERNAL = ("scope_heads", "before")

Change = dict[str, Any]


def _storage(hass: HomeAssistant, entry_id: str) -> Store[dict[str, list[Change]]]:
    return Store(hass, STORAGE_VERSION, f"{DOMAIN}.{entry_id}.heating_journal", atomic_writes=True)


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


def _related(one: Change, two: Change) -> bool:
    """Same circuit: an adjustment of one can show on the other."""
    if one["circuit"] is not None and one["circuit"] == two["circuit"]:
        return True
    return not set(one["scope_heads"]).isdisjoint(two["scope_heads"])


def _public(change: Change) -> Change:
    return {key: value for key, value in change.items() if key not in _INTERNAL}


class HeatingJournal:
    """Adjustments of one config entry, newest first when listed."""

    def __init__(self, hass: HomeAssistant, store: dict, entry_id: str) -> None:
        self._hass = hass
        self._store = store
        self._storage = _storage(hass, entry_id)
        self._entry_id = entry_id
        self._lock = asyncio.Lock()
        self._task: asyncio.Task[None] | None = None
        self._to_check = False
        self._cancel_delay: CALLBACK_TYPE | None = None
        self.changes: dict[str, Change] = {}

    async def async_load(self) -> None:
        data = await self._storage.async_load()
        self.changes = {change["id"]: change for change in (data or {}).get("changes", [])}

    async def _save(self, changes: dict[str, Change]) -> None:
        data = {"changes": list(changes.values())}
        await self._storage.async_save(data)
        # A write that fails (disk full or read-only) is only logged by ``Store``: read it back.
        # While Home Assistant stops, the write is put off to its very end and cannot be checked.
        if not self._hass.is_stopping:
            try:
                written = await _storage(self._hass, self._entry_id).async_load() == data
            except Exception:
                _LOGGER.exception("The heating journal could not be read back")
                written = False
            if not written:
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
        kept = change["before"]
        if kept is None or kept["scope"] != [change[key] for key in _SCOPE]:
            return None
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
            if stored is not None and stored["first_day"] <= near[0].isoformat():
                return
            summary = await self._read(change, near, "15min")
            if change["head_id"] is not None and summary["head"] is None:
                return  # radiator not known yet, just after a start: left for another pass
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
            told = hc.compare(
                change["kind"],
                before,
                after,
                others=bool(others),
                more_to_come=windows.more_until is not None,
            )
            public = [
                side and {k: v for k, v in side.items() if k != "judged"}
                for side in (before, after)
            ]
            return {
                "change_id": change["id"],
                "step": step,
                **told,
                "before": public[0],
                "after": public[1],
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
            if fine["status"] != hc.UNKNOWN or (
                all_after and "before_unknown" not in fine["confidence"]["reasons"]
            ):
                return fine
        hourly = await attempt("hour", windows.before, windows.after, None)
        return fine if fine is not None and hourly["status"] == hc.UNKNOWN else hourly
