"""Home Assistant Repairs issues: offline gateways and boiler relays, head faults, head <-> cloud
divergence, alarms of a boiler relay driven by a room coordinator, ``danfoss2mqtt`` bridge
stopped or without the cloud.

Issues are non-fixable warnings that are created automatically when a problem is observed in the
coordinator fleet state and deleted automatically as soon as the device recovers (or the entry is
unloaded). No secret is ever included in issue placeholders.
"""

from __future__ import annotations

import hashlib
from collections.abc import Callable, Mapping
from datetime import UTC, datetime
from typing import Any

from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import issue_registry as ir
from homeassistant.util import dt as dt_util
from pydanfoss_cloud import DanfossDevice
from pydanfoss_cloud.decode import holiday_temperature
from pydanfoss_cloud.head_schedule import (
    VERDICT_DIFFERS,
    VERDICT_HOLIDAY_NOT_APPLIED,
    VERDICT_UNKNOWN,
    compare_entry,
    holiday_end,
    summarize_days,
)

from . import companion_relays
from .companion_relays import (
    RELAY_CRITICAL_ALARMS,
    RELAY_REPAIR_ALARMS,
    relay_slug,
    status_is_fresh,
)
from .const import CONF_CONNECTION_MODE, CONNECTION_MODE_MQTT_COMPANION, DOMAIN
from .offline_tracker import OfflineTracker

# Tracks issue_ids currently raised per config entry so cleared/removed devices are deleted cleanly.
_ACTIVE_ISSUES: dict[str, set[str]] = {}

# Provider-conflict issues are tracked apart from the fleet issues above: they are keyed on the
# Companion entry, not on a device, and are recomputed from the set of loaded config entries rather
# than from the coordinator fleet, so ``sync_repairs`` (fleet) and ``sync_provider_conflict`` never
# clobber each other's ``_ACTIVE_*`` accounting.
_ACTIVE_PROVIDER_ISSUES: dict[str, set[str]] = {}

# Head <-> cloud divergence issues (``bridge/head_schedules``), tracked apart again: they are
# recomputed from the audit entries, not from the fleet.
_ACTIVE_DRIFT_ISSUES: dict[str, set[str]] = {}
# Per entry, per home: whether its holiday was last seen running, and when it was seen ending.
# The cloud may drop the holiday record at the exit, so this is the end time of last resort.
_HOLIDAY_SEEN: dict[str, dict[str, dict[str, Any]]] = {}
# Coordinator boiler relay issues (``<prefix>/bridge/relays``), tracked apart: recomputed from the
# coordinators' relay status, not from the fleet.
_ACTIVE_RELAY_ISSUES: dict[str, set[str]] = {}
# Per entry, per "status lost" issue id: since when that armed relay's status is not fresh. The
# issue waits RELAY_STATUS_LOST_GRACE_S, so a coordinator restart (offline for a few seconds) or the
# retained topics arriving out of order at Home Assistant start raise nothing.
_RELAY_STALE_SINCE: dict[str, dict[str, float]] = {}
RELAY_STATUS_LOST_GRACE_S = 120.0
# Boiler relays that stay offline, tracked apart: they depend on the clock.
_ACTIVE_RELAY_OFFLINE: dict[str, set[str]] = {}
# A relay that drops out for a few minutes and comes back raises nothing.
RELAY_OFFLINE_GRACE_S = 1800.0
# ``danfoss2mqtt`` bridges, tracked apart: stopped, or no longer answered by the Danfoss cloud.
_ACTIVE_BRIDGE_ISSUES: dict[str, set[str]] = {}
# Per entry, per issue id above: since when its cause lasts.
_BRIDGE_SINCE: dict[str, dict[str, float]] = {}
# Long enough for an add-on update, or for the bridge to start along with Home Assistant.
BRIDGE_STOPPED_GRACE_S = 300.0
# A bridge that starts again says ``online`` just before it replaces the ``stale`` of its last run.
CLOUD_STALE_GRACE_S = 60.0
# A bridge waiting for its first read sends ``bridge/cloud`` at every poll. It is still running for
# this long after the last one, or for its own ``stale_after_s`` (three polls at least) if longer.
CLOUD_HEARD_S = 1200.0
_CLOUD_ISSUE_KEYS = {
    "login_refused": "danfoss_cloud_login_refused",
    "network": "danfoss_cloud_network",
}


def _opaque(entry_id: str, dev_id: str) -> str:
    """Stable stand-in for a device id: Home Assistant copies every issue id into the diagnostics
    file. Kept short on purpose, so that an IEEE address cannot be found back by trying them all."""
    return hashlib.sha256(f"{entry_id}\0{dev_id}".encode()).hexdigest()[:8]


def _gateway_issue_id(entry_id: str, dev_id: str) -> str:
    return f"gateway_offline_{entry_id}_{_opaque(entry_id, dev_id)}"


def _fault_issue_id(entry_id: str, dev_id: str) -> str:
    return f"head_fault_{entry_id}_{_opaque(entry_id, dev_id)}"


def _format_faults(faults: list[dict[str, object]]) -> str:
    parts: list[str] = []
    for f in faults:
        code = str(f.get("code") or "?")
        label = str(f.get("label") or "").strip()
        parts.append(f"{code} ({label})" if label else code)
    return ", ".join(parts)


@callback
def sync_repairs(
    hass: HomeAssistant,
    entry_id: str,
    devices: Mapping[str, DanfossDevice],
) -> None:
    """Create/update Repairs issues for current anomalies and delete resolved ones."""
    current: set[str] = set()

    for dev in devices.values():
        label = dev.name or dev.id
        if dev.category == "gateway" and dev.online is False:
            issue_id = _gateway_issue_id(entry_id, dev.id)
            current.add(issue_id)
            ir.async_create_issue(
                hass,
                DOMAIN,
                issue_id,
                is_fixable=False,
                severity=ir.IssueSeverity.WARNING,
                translation_key="gateway_offline",
                translation_placeholders={"name": label},
            )
        if dev.is_head and dev.faults:
            issue_id = _fault_issue_id(entry_id, dev.id)
            current.add(issue_id)
            ir.async_create_issue(
                hass,
                DOMAIN,
                issue_id,
                is_fixable=False,
                severity=ir.IssueSeverity.WARNING,
                translation_key="head_fault",
                translation_placeholders={
                    "name": label,
                    "faults": _format_faults(dev.faults),
                },
            )
        elif dev.is_head and dev.online is True:
            # Head read online with no active fault: delete its fault issue directly rather than
            # relying only on the ``previous - current`` diff below. ``_ACTIVE_ISSUES`` is in
            # memory, so after a Home Assistant restart an issue persisted in the issue registry is
            # not in ``previous`` and the diff would never clear it; this explicit delete reaps such
            # stale fault issues on the next cycle the head reports ``fault == 0``. Deleting an
            # absent issue is a no-op. A head that is offline (fault unknown) is left untouched so a
            # genuine fault is not falsely resolved while we cannot read it.
            ir.async_delete_issue(hass, DOMAIN, _fault_issue_id(entry_id, dev.id))

    previous = _ACTIVE_ISSUES.get(entry_id, set())
    for stale_id in previous - current:
        ir.async_delete_issue(hass, DOMAIN, stale_id)

    if current:
        _ACTIVE_ISSUES[entry_id] = current
    else:
        _ACTIVE_ISSUES.pop(entry_id, None)


def _duplicate_provider_issue_id(entry_id: str) -> str:
    return f"duplicate_cloud_provider_{entry_id}"


@callback
def sync_provider_conflict(hass: HomeAssistant, companion_entry: ConfigEntry) -> None:
    """Raise a Repairs issue while a v1.x direct-cloud entry runs alongside this Companion entry.

    In v2 the Companion (``zigbee2mqtt`` + ``danfoss2mqtt``) is meant to be the SOLE provider of the
    Danfoss head entities. A left-over v1.x direct-cloud ``danfoss_ally_cloud`` entry provides every
    head a second time, so each head ends up with duplicate entities (the ``_2`` / ``_3`` entity-id
    suffixes). This raises a non-fixable warning pointing at ``docs/archive/v2-cutover.md`` so the
    user disables or removes the old entry; it clears automatically once the old entry is gone.

    The old entry's title is the account e-mail, so it is NEVER put in a placeholder (contract:
    no personal data in issues/diagnostics/logs); only a count is shown. Called both at Companion
    setup and on every Companion update, so removing the old entry clears the issue within seconds.
    """
    others = [
        entry
        for entry in hass.config_entries.async_entries(DOMAIN)
        if entry.entry_id != companion_entry.entry_id
        and entry.data.get(CONF_CONNECTION_MODE) != CONNECTION_MODE_MQTT_COMPANION
        and entry.state is ConfigEntryState.LOADED
    ]
    issue_id = _duplicate_provider_issue_id(companion_entry.entry_id)
    current: set[str] = set()
    if others:
        current.add(issue_id)
        ir.async_create_issue(
            hass,
            DOMAIN,
            issue_id,
            is_fixable=False,
            severity=ir.IssueSeverity.WARNING,
            translation_key="duplicate_cloud_provider",
            translation_placeholders={"count": str(len(others))},
        )

    previous = _ACTIVE_PROVIDER_ISSUES.get(companion_entry.entry_id, set())
    for stale_id in previous - current:
        ir.async_delete_issue(hass, DOMAIN, stale_id)
    if current:
        _ACTIVE_PROVIDER_ISSUES[companion_entry.entry_id] = current
    else:
        _ACTIVE_PROVIDER_ISSUES.pop(companion_entry.entry_id, None)


def _drift_issue_ids(entry_id: str, dev_id: str) -> dict[str, str]:
    return {
        "schedule": f"head_schedule_drift_{entry_id}_{_opaque(entry_id, dev_id)}",
        "holiday": f"head_holiday_not_applied_{entry_id}_{_opaque(entry_id, dev_id)}",
        "preheat": f"head_preheat_drift_{entry_id}_{_opaque(entry_id, dev_id)}",
    }


def _track_holidays(
    entry_id: str, holidays: Mapping[str, Any], now: datetime
) -> dict[str, datetime | None]:
    """Seen end of each home's holiday: when it went from running to not running, else None."""
    seen = _HOLIDAY_SEEN.setdefault(entry_id, {})
    for gid, record in holidays.items():
        if not isinstance(record, dict):
            continue
        state = seen.setdefault(str(gid), {"running": False, "ended_at": None})
        active = record.get("active")
        if active is True:
            state.update(running=True, ended_at=None)
        elif active is False and state["running"]:
            state.update(running=False, ended_at=now)
    return {gid: state["ended_at"] for gid, state in seen.items()}


def _home_holiday(
    dev_id: str,
    holidays: Mapping[str, Any],
    device_home: Mapping[str, str],
    seen_end: Mapping[str, datetime | None],
    now: datetime,
) -> dict[str, Any] | None:
    gid = device_home.get(dev_id)
    record = holidays.get(gid) if gid is not None else None
    if not isinstance(record, dict):
        return None
    detail = record.get("detail")
    end = holiday_end(detail)
    if end is None or end > now:
        # No usable end in the record (or one still ahead: a holiday ended early): the moment
        # the Companion saw it end, if it did.
        end = seen_end.get(str(gid)) or end
    return {
        "active": record.get("active"),
        "temperature": holiday_temperature(detail),
        "end": end,
        "record": bool(detail),
    }


@callback
def sync_head_schedule_drift(
    hass: HomeAssistant,
    entry_id: str,
    entries: Mapping[str, Any],
    devices: Mapping[str, DanfossDevice],
    holidays: Mapping[str, Any] | None = None,
    device_home: Mapping[str, str] | None = None,
) -> None:
    """Raise / clear the head <-> cloud divergence issues from ``bridge/head_schedules``.

    Three issues per head, each raised on its own verdict (``api/head_schedule.compare_entry``):
    the weekly schedule differs from the cloud's, a holiday the cloud shows is not applied in the
    head, the preheat bit differs. A verdict that cannot be reached (head not read this time,
    incomplete data) neither raises nor clears: the issue from the last real read stands, so a
    divergence is never falsely resolved while the head cannot be read. A real read that matches
    deletes the issue explicitly (also reaping an issue kept across a restart). Placeholders carry
    the head's name, days and setpoints only, never an id.
    """
    holidays = holidays or {}
    device_home = device_home or {}
    now = datetime.now(UTC)
    seen_end = _track_holidays(entry_id, holidays, now)
    previous = _ACTIVE_DRIFT_ISSUES.get(entry_id, set())
    current: set[str] = set()

    for dev_id, entry in entries.items():
        ids = _drift_issue_ids(entry_id, dev_id)
        verdict = compare_entry(
            entry, _home_holiday(dev_id, holidays, device_home, seen_end, now), now
        )
        dev = devices.get(dev_id)
        name = (dev.name if dev is not None else None) or str(entry.get("name") or "?")
        read_at = str(entry.get("read_at") or "?")

        if verdict.status == VERDICT_UNKNOWN:
            current.update(i for i in (ids["schedule"], ids["holiday"]) if i in previous)
        elif verdict.status == VERDICT_DIFFERS:
            current.add(ids["schedule"])
            ir.async_create_issue(
                hass,
                DOMAIN,
                ids["schedule"],
                is_fixable=False,
                severity=ir.IssueSeverity.WARNING,
                translation_key="head_schedule_drift",
                translation_placeholders={
                    "name": name,
                    "reason": verdict.reason,
                    "days": ", ".join(verdict.days) or "-",
                    "read_at": read_at,
                    "head": summarize_days(verdict.head),
                    "cloud": summarize_days(verdict.cloud),
                },
            )
            ir.async_delete_issue(hass, DOMAIN, ids["holiday"])
        elif verdict.status == VERDICT_HOLIDAY_NOT_APPLIED:
            current.add(ids["holiday"])
            ir.async_create_issue(
                hass,
                DOMAIN,
                ids["holiday"],
                is_fixable=False,
                severity=ir.IssueSeverity.WARNING,
                translation_key="head_holiday_not_applied",
                translation_placeholders={
                    "name": name,
                    "holiday": verdict.reason,
                    "read_at": read_at,
                    "head": summarize_days(verdict.head),
                },
            )
            ir.async_delete_issue(hass, DOMAIN, ids["schedule"])
        else:  # match, holiday kept, skipped: nothing to report on the schedule
            ir.async_delete_issue(hass, DOMAIN, ids["schedule"])
            ir.async_delete_issue(hass, DOMAIN, ids["holiday"])

        if verdict.preheat_differs is True:
            current.add(ids["preheat"])
            ir.async_create_issue(
                hass,
                DOMAIN,
                ids["preheat"],
                is_fixable=False,
                severity=ir.IssueSeverity.WARNING,
                translation_key="head_preheat_drift",
                translation_placeholders={
                    "name": name,
                    "head": "on" if verdict.head_preheat else "off",
                    "cloud": "on" if verdict.cloud_preheat else "off",
                    "read_at": read_at,
                },
            )
        elif verdict.preheat_differs is False:
            ir.async_delete_issue(hass, DOMAIN, ids["preheat"])
        elif ids["preheat"] in previous:
            current.add(ids["preheat"])

    for stale_id in previous - current:
        ir.async_delete_issue(hass, DOMAIN, stale_id)
    if current:
        _ACTIVE_DRIFT_ISSUES[entry_id] = current
    else:
        _ACTIVE_DRIFT_ISSUES.pop(entry_id, None)


def _relay_issue_ids(entry_id: str, prefix: str, key: str) -> tuple[str, str]:
    slug = relay_slug(prefix, key)
    return (
        f"coordinator_relay_alarm_{entry_id}_{slug}",
        f"coordinator_relay_status_lost_{entry_id}_{slug}",
    )


@callback
def sync_coordinator_relays(
    hass: HomeAssistant, entry_id: str, companion: Any, now: float | None = None
) -> None:
    """Raise / clear the Repairs of the boiler relays a room coordinator drives (read only).

    - **Alarms** (``coordinator_relay_alarm``): only while the relay is ARMED, for the alarms in
      ``RELAY_REPAIR_ALARMS``. In shadow mode nothing is raised (``off_with_demand`` is then
      expected: the relay is not driven). Cleared by a fresh status without them.
    - **Status lost** (``coordinator_relay_status_lost``): the last status known says ARMED but it
      has not been fresh for ``RELAY_STATUS_LOST_GRACE_S`` (coordinator offline, or silent beyond
      ``valid_for_s``): the boiler relay is commanded by something Home Assistant cannot see any
      more. The grace keeps a coordinator restart from raising it.

    A status that is not fresh neither raises nor clears an alarm issue: the one from the last
    fresh status stands. Placeholders carry the relay's friendly name, never its device key.
    """
    previous = _ACTIVE_RELAY_ISSUES.get(entry_id, set())
    current: set[str] = set()
    clock = companion_relays._wall_now() if now is None else now
    stale_since = _RELAY_STALE_SINCE.setdefault(entry_id, {})
    still_stale: set[str] = set()
    for prefix, status in companion.relay_status_by_prefix.items():
        fresh = status_is_fresh(companion, prefix, clock)
        for key, relay in (status.get("relays") or {}).items():
            alarm_id, lost_id = _relay_issue_ids(entry_id, prefix, key)
            name = relay.get("name") or "Boiler relay"
            if not fresh:
                if alarm_id in previous:
                    current.add(alarm_id)
                if not relay.get("armed"):
                    continue
                still_stale.add(lost_id)
                since = stale_since.setdefault(lost_id, clock)
                if lost_id in previous or clock - since >= RELAY_STATUS_LOST_GRACE_S:
                    current.add(lost_id)
                    ir.async_create_issue(
                        hass,
                        DOMAIN,
                        lost_id,
                        is_fixable=False,
                        severity=ir.IssueSeverity.ERROR,
                        translation_key="coordinator_relay_status_lost",
                        translation_placeholders={"name": name, "prefix": prefix},
                    )
                continue
            ir.async_delete_issue(hass, DOMAIN, lost_id)
            grave = (
                sorted(set(relay.get("alarms") or ()) & RELAY_REPAIR_ALARMS)
                if relay.get("armed")
                else []
            )
            if not grave:
                ir.async_delete_issue(hass, DOMAIN, alarm_id)
                continue
            current.add(alarm_id)
            ir.async_create_issue(
                hass,
                DOMAIN,
                alarm_id,
                is_fixable=False,
                severity=(
                    ir.IssueSeverity.ERROR
                    if RELAY_CRITICAL_ALARMS.intersection(grave)
                    else ir.IssueSeverity.WARNING
                ),
                translation_key="coordinator_relay_alarm",
                translation_placeholders={
                    "name": name,
                    "alarms": ", ".join(grave),
                    "reported": str(relay.get("reported") or "unknown"),
                    "target": str(relay.get("target") or "unknown"),
                    "reason": str(relay.get("reason") or "unknown"),
                },
            )
    for lost_id in set(stale_since) - still_stale:
        stale_since.pop(lost_id, None)
    if not stale_since:
        _RELAY_STALE_SINCE.pop(entry_id, None)
    for stale_id in previous - current:
        ir.async_delete_issue(hass, DOMAIN, stale_id)
    if current:
        _ACTIVE_RELAY_ISSUES[entry_id] = current
    else:
        _ACTIVE_RELAY_ISSUES.pop(entry_id, None)


@callback
def sync_relay_offline(
    hass: HomeAssistant,
    entry_id: str,
    devices: Mapping[str, DanfossDevice],
    tracker: OfflineTracker,
    is_current: Callable[[str], bool],
    now: float | None = None,
) -> None:
    """Raise / clear ``relay_offline``: a boiler relay offline for ``RELAY_OFFLINE_GRACE_S``.

    ``tracker`` is brought up to date here. ``is_current(device id)``: does its source answer
    right now (bridge online, last cloud poll succeeded): when it does not, the relay's state is
    unknown, so nothing is raised and an issue already open stands. That time does not count towards
    the grace: a bridge without the cloud shows its relays offline, and they may come back a little
    after it. The issue goes away as soon as the relay is back or leaves the fleet. Its id is
    stable: never two for one relay.
    """
    clock = companion_relays._wall_now() if now is None else now
    tracker.update(devices.values(), clock, is_current)
    previous = _ACTIVE_RELAY_OFFLINE.get(entry_id, set())
    current: set[str] = set()
    for dev in devices.values():
        since = tracker.since(dev.id) if dev.is_relay else None
        if since is None:
            continue
        issue_id = f"relay_offline_{entry_id}_{_opaque(entry_id, dev.id)}"
        if not is_current(dev.id):
            if issue_id in previous:
                current.add(issue_id)
            continue
        if tracker.seen_offline_s(dev.id, clock) < RELAY_OFFLINE_GRACE_S:
            continue
        current.add(issue_id)
        ir.async_create_issue(
            hass,
            DOMAIN,
            issue_id,
            is_fixable=False,
            severity=ir.IssueSeverity.ERROR,
            translation_key="relay_offline",
            translation_placeholders={
                "name": dev.name or "Boiler relay",
                "since": dt_util.as_local(dt_util.utc_from_timestamp(since.at)).strftime(
                    "%Y-%m-%d %H:%M"
                ),
            },
        )
    for stale_id in previous - current:
        ir.async_delete_issue(hass, DOMAIN, stale_id)
    if current:
        _ACTIVE_RELAY_OFFLINE[entry_id] = current
    else:
        _ACTIVE_RELAY_OFFLINE.pop(entry_id, None)


def _waits_for_first_read(companion: Any, prefix: str, clock: float) -> bool:
    """True for a bridge that runs but stays ``offline``, having read nothing since it started."""
    read = companion.cloud_documents.get(prefix, {}).get("read", {})
    limit = read.get("stale_after_s")
    limit = max(CLOUD_HEARD_S, limit) if isinstance(limit, (int, float)) else CLOUD_HEARD_S
    return bool(
        read.get("last_success") is None
        and read.get("failures")
        and clock - companion.cloud_heard_at[prefix] < limit
    )


@callback
def sync_cloud_bridges(
    hass: HomeAssistant, entry_id: str, companion: Any, now: float | None = None
) -> None:
    """Raise / clear the two notices of a ``danfoss2mqtt`` bridge, never both at once.

    - ``cloud_bridge_stopped``: it has been offline for ``BRIDGE_STOPPED_GRACE_S``, counted from
      when Home Assistant first saw it so. Only a bridge known by its devices or its
      ``bridge/cloud``: a prefix nothing ever used raises nothing.
    - ``danfoss_cloud_*``: it runs, but its reads of the cloud are ``stale``. The text follows the
      bridge's ``reason``; without one (older bridge) it is the general one. An open notice stands
      while the bridge starts again, until a read works.
    """
    clock = companion_relays._wall_now() if now is None else now
    previous = _ACTIVE_BRIDGE_ISSUES.get(entry_id, set())
    started = _BRIDGE_SINCE.get(entry_id, {})
    since: dict[str, float] = {}
    current: set[str] = set()

    def _lasts(issue_id: str, grace: float) -> bool:
        since[issue_id] = started.get(issue_id, clock)
        return clock - since[issue_id] >= grace

    def _raise(issue_id: str, key: str, prefix: str) -> None:
        current.add(issue_id)
        ir.async_create_issue(
            hass,
            DOMAIN,
            issue_id,
            is_fixable=False,
            severity=ir.IssueSeverity.WARNING,
            translation_key=key,
            translation_placeholders={"prefix": prefix},
        )

    for prefix in companion.cloud_bridges():
        stopped_id = f"cloud_bridge_stopped_{entry_id}_{prefix}"
        cloud_id = f"danfoss_cloud_{entry_id}_{prefix}"
        status = companion.cloud_status.get(prefix, {})
        if companion.bridge_online.get(prefix, False) or _waits_for_first_read(
            companion, prefix, clock
        ):
            if status.get("cloud_read") == "stale":
                if _lasts(cloud_id, CLOUD_STALE_GRACE_S) or cloud_id in previous:
                    key = _CLOUD_ISSUE_KEYS.get(status.get("cloud_reason"), "danfoss_cloud_silent")
                    _raise(cloud_id, key, prefix)
            elif status.get("cloud_read") == "starting" and cloud_id in previous:
                current.add(cloud_id)
        elif _lasts(stopped_id, BRIDGE_STOPPED_GRACE_S):
            _raise(stopped_id, "cloud_bridge_stopped", prefix)
        elif cloud_id in previous:
            current.add(cloud_id)
    for stale_id in previous - current:
        ir.async_delete_issue(hass, DOMAIN, stale_id)
    _ACTIVE_BRIDGE_ISSUES[entry_id] = current
    _BRIDGE_SINCE[entry_id] = since


@callback
def clear_repairs(hass: HomeAssistant, entry_id: str) -> None:
    """Remove all Repairs issues owned by ``entry_id`` (called on unload)."""
    for issue_id in _ACTIVE_ISSUES.pop(entry_id, ()):
        ir.async_delete_issue(hass, DOMAIN, issue_id)
    for issue_id in _ACTIVE_PROVIDER_ISSUES.pop(entry_id, ()):
        ir.async_delete_issue(hass, DOMAIN, issue_id)
    for issue_id in _ACTIVE_DRIFT_ISSUES.pop(entry_id, ()):
        ir.async_delete_issue(hass, DOMAIN, issue_id)
    for issue_id in _ACTIVE_RELAY_ISSUES.pop(entry_id, ()):
        ir.async_delete_issue(hass, DOMAIN, issue_id)
    for issue_id in _ACTIVE_RELAY_OFFLINE.pop(entry_id, ()):
        ir.async_delete_issue(hass, DOMAIN, issue_id)
    for issue_id in _ACTIVE_BRIDGE_ISSUES.pop(entry_id, ()):
        ir.async_delete_issue(hass, DOMAIN, issue_id)
    _BRIDGE_SINCE.pop(entry_id, None)
    _RELAY_STALE_SINCE.pop(entry_id, None)
    _HOLIDAY_SEEN.pop(entry_id, None)
