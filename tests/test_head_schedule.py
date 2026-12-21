"""Head <-> cloud weekly-schedule divergence (roadmap §2.2): verdict, reader, Companion, repairs.

Synthetic data only: device ids ``head-*``, gateway ``gw-1``, no real key or name.
"""

from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir

from custom_components.danfoss_ally_cloud.api import bridge_daemon
from custom_components.danfoss_ally_cloud.api import head_schedule as hs
from custom_components.danfoss_ally_cloud.api.bridge_daemon import (
    BridgeConfig,
    StandaloneDanfoss2MqttDaemon,
    _run_head_schedule_audit,
    async_run_bridge,
    build_arg_parser,
    load_bridge_config,
)
from custom_components.danfoss_ally_cloud.api.decode import DanfossDevice
from custom_components.danfoss_ally_cloud.api.keys import GatewayKey
from custom_components.danfoss_ally_cloud.const import DOMAIN
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator
from custom_components.danfoss_ally_cloud.repairs import clear_repairs, sync_head_schedule_drift

WEEKDAY = [{"start": "08:00", "end": "18:00"}]
CLOUD_DAYS = {d: (WEEKDAY if d not in ("sat", "sun") else []) for d in hs.DAYS}


def _tr(*pairs: tuple[str, float]) -> list[dict[str, Any]]:
    return [{"h": h, "c": c} for h, c in pairs]


def _head_week(comfort: float = 20.0, setback: float = 17.0) -> dict[str, list[dict[str, Any]]]:
    work = _tr(("00:00", setback), ("08:00", comfort), ("18:00", setback))
    return {d: (work if d not in ("sat", "sun") else _tr(("00:00", setback))) for d in hs.DAYS}


def _flat(c: float) -> dict[str, list[dict[str, Any]]]:
    return {d: _tr(("00:00", c)) for d in hs.DAYS}


def _entry(
    days: dict[str, Any] | None = None,
    *,
    mode: str = "at_home",
    holiday: float | None = 5.0,
    head_preheat: bool | None = False,
    cloud_preheat: bool | None = False,
    source: int = 0,
    current: float = 17.0,
) -> dict[str, Any]:
    return {
        "status": "ok",
        "name": "Head A",
        "read_at": "2026-12-21T10:00:00+01:00",
        "head": {
            "days": days if days is not None else _head_week(),
            "programming_mode": 1,
            "preheat": head_preheat,
            "setpoint_source": source,
            "current_setpoint": current,
        },
        "cloud": {
            "target": {"type": "room", "id": "room-1"},
            "days": CLOUD_DAYS,
            "comfort": 20.0,
            "setback": 17.0,
            "holiday_setpoint": holiday,
            "mode": mode,
            "preheat": False,
            "preheat_setting": cloud_preheat,
        },
    }


# --- pure normalisation --------------------------------------------------------------------------


def test_head_week_carries_previous_day_and_merges() -> None:
    days = {d: [] for d in hs.DAYS}
    days["sun"] = _tr(("22:00", 16.0))
    days["mon"] = _tr(("08:00", 20.0), ("08:00", 21.0), ("18:00", 16.0), ("20:00", 16.0))
    week = hs.head_week_segments(days)
    assert week is not None
    # Monday starts on Sunday's last setpoint (the week wraps); same-minute overwrite + merge.
    assert week["mon"] == [(0, 16.0), (480, 21.0), (1080, 16.0)]
    assert week["tue"] == [(0, 16.0)]  # empty day: carried from Monday
    days["wed"] = _tr(("00:00", 17.0), ("08:00", 20.0), ("08:00", 17.0))
    assert hs.head_week_segments(days)["wed"] == [(0, 17.0)]  # type: ignore[index]
    assert hs.head_week_segments({d: [] for d in hs.DAYS}) is None
    assert hs.head_week_segments({"mon": []}) is None


def test_cloud_day_segments_and_describe() -> None:
    segs = hs.cloud_day_segments(
        [{"start": "17:00", "end": "24:00"}, {"start": "00:00", "end": "06:00"}], 20.0, 16.0
    )
    assert segs == [(0, 20.0), (360, 16.0), (1020, 20.0)]
    assert hs.describe(segs) == "00:00 20 · 06:00 16 · 17:00 20"
    assert hs.segments_equal([(0, 20.0)], [(0, 20.1)])
    assert not hs.segments_equal([(0, 20.0)], [(0, 20.5)])
    assert not hs.segments_equal([(0, 20.0)], [(0, 20.0), (60, 17.0)])
    assert hs.summarize_days({"mon": "a", "tue": "a", "sat": "b"}) == "mon, tue: a; sat: b"


# --- verdicts ------------------------------------------------------------------------------------


def test_match_and_preheat_same() -> None:
    v = hs.compare_entry(_entry())
    assert v.status == hs.VERDICT_MATCH and v.days == [] and v.preheat_differs is False


def test_flat_21_week_differs_even_without_slots() -> None:
    v = hs.compare_entry(_entry(_flat(21.0)))
    assert v.status == hs.VERDICT_DIFFERS
    assert v.days == list(hs.DAYS)  # weekend 17 flat in the cloud, 21 in the head
    assert v.head["mon"] == "00:00 21"
    assert v.cloud["mon"] == "00:00 17 · 08:00 20 · 18:00 17"


def test_flat_5_week_outside_holiday_differs() -> None:
    assert hs.compare_entry(_entry(_flat(5.0))).status == hs.VERDICT_DIFFERS


def test_holiday_mode_kept_by_flat_week_or_override() -> None:
    assert hs.compare_entry(_entry(_flat(5.0), mode="holiday")).status == hs.VERDICT_HOLIDAY
    v = hs.compare_entry(_entry(mode="holiday_sat", source=hs.SOURCE_EXTERNAL, current=5.0))
    assert v.status == hs.VERDICT_HOLIDAY


def test_holiday_mode_not_applied() -> None:
    v = hs.compare_entry(_entry(mode="holiday"))
    assert v.status == hs.VERDICT_HOLIDAY_NOT_APPLIED
    assert v.reason == "holiday at 5 °C" and "08:00 20" in v.head["mon"]
    # An override at another temperature does not count as the holiday.
    v = hs.compare_entry(_entry(mode="holiday", source=hs.SOURCE_EXTERNAL, current=20.0))
    assert v.status == hs.VERDICT_HOLIDAY_NOT_APPLIED


def test_holiday_mode_without_setpoint_is_unknown_unless_home_gives_it() -> None:
    entry = _entry(_flat(5.0), mode="holiday", holiday=None)
    assert hs.compare_entry(entry).status == hs.VERDICT_UNKNOWN
    v = hs.compare_entry(entry, {"active": True, "temperature": 5.0})
    assert v.status == hs.VERDICT_HOLIDAY


def test_home_holiday_kept_or_room_outside_it() -> None:
    home = {"active": True, "temperature": 5.0}
    # Cloud mode still at_home, head flat at the holiday: kept, no alarm.
    assert hs.compare_entry(_entry(_flat(5.0)), home).status == hs.VERDICT_HOLIDAY
    # A room the home holiday may not cover runs its week: compared with it as usual.
    assert hs.compare_entry(_entry(), home).status == hs.VERDICT_MATCH
    assert hs.compare_entry(_entry(), {"active": False}).status == hs.VERDICT_MATCH


def test_skipped_and_unknown() -> None:
    assert hs.compare_entry(_entry(mode="manual")).status == hs.VERDICT_SKIPPED
    assert hs.compare_entry({"status": "unreadable"}).status == hs.VERDICT_UNKNOWN
    assert hs.compare_entry("junk").status == hs.VERDICT_UNKNOWN
    missing = _entry()
    del missing["head"]["days"]["sun"]
    assert hs.compare_entry(missing).status == hs.VERDICT_UNKNOWN
    bad = _entry()
    bad["head"]["days"]["mon"] = [{"h": "xx"}]
    assert hs.compare_entry(bad).status == hs.VERDICT_UNKNOWN
    no_cloud = _entry()
    no_cloud["cloud"]["comfort"] = None
    assert hs.compare_entry(no_cloud).status == hs.VERDICT_UNKNOWN
    no_days = _entry()
    no_days["cloud"]["days"] = None
    assert hs.compare_entry(no_days).status == hs.VERDICT_UNKNOWN
    odd = _entry()
    odd["cloud"]["comfort"] = "x"
    odd["cloud"]["setback"] = True
    assert hs.compare_entry(odd).status == hs.VERDICT_UNKNOWN


def test_head_not_running_a_schedule_never_matches() -> None:
    entry = _entry()
    entry["head"]["programming_mode"] = 0
    v = hs.compare_entry(entry)
    assert v.status == hs.VERDICT_DIFFERS and v.days == [] and "not running" in v.reason
    entry["head"]["programming_mode"] = 3
    assert hs.compare_entry(entry).status == hs.VERDICT_MATCH


def test_preheat_compared_alongside() -> None:
    v = hs.compare_entry(_entry(head_preheat=True, cloud_preheat=False))
    assert v.status == hs.VERDICT_MATCH and v.preheat_differs is True
    v = hs.compare_entry(_entry(head_preheat=None))
    assert v.preheat_differs is None


# --- reader --------------------------------------------------------------------------------------


def test_read_head_week(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    def read_standard(link: Any, dev_id: str, node_id: str) -> dict[str, Any] | None:
        return {
            "programming_mode": 3,
            "preheat": True,
            "setpoint_source": 0,
            "current_setpoint": 17,
        }

    def read_day(link: Any, dev_id: str, node_id: str, day: str) -> list[dict[str, Any]]:
        calls.append(day)
        return _tr(("00:00", 17.0))

    monkeypatch.setattr(hs.tunnel, "read_standard", read_standard)
    monkeypatch.setattr(hs.tunnel, "read_day", read_day)
    out = hs.read_head_week(object(), "head-1", "n1")
    assert out is not None and out["preheat"] is True and set(out["days"]) == set(hs.DAYS)
    assert calls == list(hs.tunnel.WEEKDAYS)

    monkeypatch.setattr(hs.tunnel, "read_day", lambda *a: None)
    assert hs.read_head_week(object(), "head-1", "n1") is None
    monkeypatch.setattr(hs.tunnel, "read_standard", lambda *a: None)
    assert hs.read_head_week(object(), "head-1", "n1") is None


def _dev(dev_id: str, *, gw: str | None = "gw-1", node: str | None = "n") -> DanfossDevice:
    return DanfossDevice(
        id=dev_id,
        name=f"Head {dev_id}",
        category="head",
        node_id=node,
        mesh_id=gw,
        mode="at_home",
        preheat=False,
        setpoints={"comfort": 20.0, "setback": 17.0, "holiday": 5.0},
        dps={"1": "true"} if dev_id == "head-2" else {"1": False},
    )


class _Link:
    def __init__(self) -> None:
        self.closed = False

    def close(self) -> None:
        self.closed = True


def _client(group: tuple[str, str | None] | None = ("room-1", "pid")) -> SimpleNamespace:
    return SimpleNamespace(
        async_resolve_group=AsyncMock(return_value=group),
        async_get_schedule=AsyncMock(return_value={"days": CLOUD_DAYS}),
    )


async def test_audit_round_robin_and_entries(monkeypatch: pytest.MonkeyPatch) -> None:
    links: list[_Link] = []

    def open_link(gw: Any) -> _Link:
        links.append(_Link())
        return links[-1]

    week = {"days": _head_week(), "preheat": False, "setpoint_source": 0}
    monkeypatch.setattr(hs, "read_head_week", lambda link, d, n: dict(week))
    audit = hs.HeadScheduleAudit({"gw-1": object()}, open_link=open_link, clock=lambda: "T")
    devices = [_dev("head-2"), _dev("head-1"), _dev("head-x", gw="gw-9"), _dev("head-y", node=None)]
    devices.append(DanfossDevice(id="sensor-1", name="S", category="sensor"))
    assert [d.id for d in audit.candidates(devices)] == ["head-1", "head-2"]

    client = _client()
    e1 = await audit.step(client, devices)
    assert e1 is not None and e1["status"] == "ok" and e1["read_at"] == "T"
    assert e1["cloud"]["target"] == {"type": "room", "id": "room-1"}
    assert e1["cloud"]["comfort"] == 20.0 and e1["cloud"]["holiday_setpoint"] == 5.0
    assert e1["cloud"]["preheat_setting"] is False
    assert hs.compare_entry(e1).status == hs.VERDICT_MATCH
    await audit.step(_client(group=None), devices)
    assert set(audit.entries) == {"head-1", "head-2"}
    assert audit.entries["head-2"]["cloud"]["target"] == {"type": "device", "id": "head-2"}
    assert audit.entries["head-2"]["cloud"]["preheat_setting"] is True
    assert hs._bool_dp(1) is None
    assert all(link.closed for link in links)  # one link per read, closed after it
    assert await audit.step(client, []) is None


async def test_audit_failures_are_unreadable(monkeypatch: pytest.MonkeyPatch) -> None:
    def boom(gw: Any) -> Any:
        raise OSError("gateway down")

    audit = hs.HeadScheduleAudit({"gw-1": object()}, open_link=boom)
    entry = await audit.step(_client(), [_dev("head-1")])
    assert entry is not None and entry["status"] == "unreadable" and entry["error"] == "OSError"

    monkeypatch.setattr(hs, "read_head_week", lambda *a: None)
    audit = hs.HeadScheduleAudit({"gw-1": object()}, open_link=lambda gw: _Link())
    entry = await audit.step(_client(), [_dev("head-1")])
    assert entry is not None and entry["status"] == "unreadable" and entry["error"] == "no answer"

    monkeypatch.setattr(hs, "read_head_week", lambda *a: {"days": _head_week()})
    client = _client()
    client.async_get_schedule.side_effect = RuntimeError("cloud")
    entry = await audit.step(client, [_dev("head-1")])
    assert entry is not None and entry["status"] == "unreadable"
    assert entry["error"] == "cloud: RuntimeError" and "head" not in entry


# --- bridge daemon -------------------------------------------------------------------------------


class _MemTransport:
    def __init__(self) -> None:
        self.published: list[tuple[str, str, bool]] = []

    def publish(self, topic: str, payload: str, *, retain: bool = False) -> None:
        self.published.append((topic, payload, retain))

    def subscribe(self, topic: str, callback: Any) -> None:
        return None


async def test_daemon_audit_publishes_retained(monkeypatch: pytest.MonkeyPatch) -> None:
    transport = _MemTransport()
    daemon = StandaloneDanfoss2MqttDaemon(transport)
    monkeypatch.setattr(bridge_daemon, "MIN_AUDIT_INTERVAL", 0)
    monkeypatch.setattr(
        bridge_daemon,
        "async_fetch_gateway_keys",
        AsyncMock(return_value={"gw-1": GatewayKey("gw-1", None, "k", "192.0.2.1")}),
    )
    monkeypatch.setattr(hs, "read_head_week", lambda *a: {"days": _head_week()})
    stop = asyncio.Event()
    cfg = BridgeConfig(head_schedule_audit=True, head_schedule_interval=0)
    task = asyncio.create_task(
        _run_head_schedule_audit(
            cfg, _client(), daemon, [_dev("head-1")], stop, open_link=lambda gw: _Link()
        )
    )
    for _ in range(50):
        await asyncio.sleep(0.01)
        if transport.published:
            break
    stop.set()
    await task
    topic, payload, retain = transport.published[0]
    assert topic == "danfoss2mqtt/bridge/head_schedules" and retain is True
    assert json.loads(payload)["head-1"]["status"] == "ok"


async def test_daemon_audit_disabled_without_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    daemon = StandaloneDanfoss2MqttDaemon(_MemTransport())
    cfg = BridgeConfig(head_schedule_audit=True)
    monkeypatch.setattr(bridge_daemon, "async_fetch_gateway_keys", AsyncMock(return_value={}))
    await _run_head_schedule_audit(cfg, _client(), daemon, [], asyncio.Event())
    monkeypatch.setattr(
        bridge_daemon, "async_fetch_gateway_keys", AsyncMock(side_effect=RuntimeError("x"))
    )
    await _run_head_schedule_audit(cfg, _client(), daemon, [], asyncio.Event())


async def test_daemon_audit_step_failure_and_stop(monkeypatch: pytest.MonkeyPatch) -> None:
    daemon = StandaloneDanfoss2MqttDaemon(_MemTransport())
    monkeypatch.setattr(bridge_daemon, "MIN_AUDIT_INTERVAL", 0)
    monkeypatch.setattr(
        bridge_daemon,
        "async_fetch_gateway_keys",
        AsyncMock(return_value={"gw-1": GatewayKey("gw-1", None, "k")}),
    )
    steps = 0

    async def failing_step(self: Any, client: Any, devices: Any) -> None:
        nonlocal steps
        steps += 1
        raise RuntimeError("step")

    monkeypatch.setattr(hs.HeadScheduleAudit, "step", failing_step)
    stop = asyncio.Event()
    cfg = BridgeConfig(head_schedule_audit=True, head_schedule_interval=0)
    task = asyncio.create_task(_run_head_schedule_audit(cfg, _client(), daemon, [], stop))
    for _ in range(50):
        await asyncio.sleep(0.01)
        if steps:
            break
    stop.set()
    await task
    assert steps >= 1


async def test_run_bridge_starts_and_cancels_audit(monkeypatch: pytest.MonkeyPatch) -> None:
    started = asyncio.Event()

    async def fake_audit(*args: Any, **kwargs: Any) -> None:
        started.set()
        await asyncio.Event().wait()

    monkeypatch.setattr(bridge_daemon, "_run_head_schedule_audit", fake_audit)
    client = SimpleNamespace(async_list_devices=AsyncMock(return_value=[]), async_close=AsyncMock())
    stop = asyncio.Event()
    task = asyncio.create_task(
        async_run_bridge(
            BridgeConfig(head_schedule_audit=True),
            transport=_MemTransport(),
            client=client,  # type: ignore[arg-type]
            stop_event=stop,
        )
    )
    await asyncio.wait_for(started.wait(), 1)
    stop.set()
    await task


def test_load_bridge_config_head_schedule_options(monkeypatch: pytest.MonkeyPatch) -> None:
    assert load_bridge_config(build_arg_parser().parse_args([])).head_schedule_audit is False
    cfg = load_bridge_config(
        build_arg_parser().parse_args(["--head-schedule-audit", "--head-schedule-interval", "1200"])
    )
    assert cfg.head_schedule_audit is True and cfg.head_schedule_interval == 1200
    monkeypatch.setenv("DANFOSS_HEAD_SCHEDULE_AUDIT", "true")
    assert load_bridge_config(build_arg_parser().parse_args([])).head_schedule_audit is True
    monkeypatch.setenv("DANFOSS_HEAD_SCHEDULE_AUDIT", "no")
    assert load_bridge_config(build_arg_parser().parse_args([])).head_schedule_audit is False


# --- Companion + repairs -------------------------------------------------------------------------


async def test_companion_ingests_head_schedules(hass: HomeAssistant) -> None:
    comp = MqttCompanionCoordinator(hass, ("danfoss2mqtt",))
    comp.process_mqtt_message(
        "danfoss2mqtt/bridge/head_schedules", json.dumps({"head-1": _entry(), "head-2": 3})
    )
    assert set(comp.head_schedules) == {"head-1"}
    comp.process_mqtt_message("danfoss2mqtt/bridge/head_schedules", b"[1]")
    comp.process_mqtt_message("danfoss2mqtt/bridge/head_schedules", b"{bad")
    assert set(comp.head_schedules) == {"head-1"}


def _issues(hass: HomeAssistant) -> set[str]:
    return {i for (d, i) in ir.async_get(hass).issues if d == DOMAIN}


async def test_repairs_raise_keep_and_clear(hass: HomeAssistant) -> None:
    devices = {"head-1": _dev("head-1")}
    drift = "head_schedule_drift_e1_head-1"
    holiday = "head_holiday_not_applied_e1_head-1"
    preheat = "head_preheat_drift_e1_head-1"

    sync_head_schedule_drift(
        hass, "e1", {"head-1": _entry(_flat(21.0), head_preheat=True)}, devices
    )
    assert _issues(hass) == {drift, preheat}
    issue = ir.async_get(hass).async_get_issue(DOMAIN, drift)
    assert issue is not None and issue.translation_placeholders is not None
    ph = issue.translation_placeholders
    assert ph["name"] == "Head head-1" and ph["days"].startswith("mon, tue")
    assert "00:00 21" in ph["head"] and "head-1" not in ph["head"] + ph["cloud"]

    # Not read this time: nothing raised, nothing cleared.
    sync_head_schedule_drift(hass, "e1", {"head-1": {"status": "unreadable"}}, devices)
    assert _issues(hass) == {drift, preheat}

    # Holiday shown in the cloud, head heating by its week.
    sync_head_schedule_drift(hass, "e1", {"head-1": _entry(mode="holiday")}, devices)
    assert _issues(hass) == {holiday}
    ph = ir.async_get(hass).async_get_issue(DOMAIN, holiday).translation_placeholders  # type: ignore[union-attr]
    assert ph is not None and ph["holiday"] == "holiday at 5 °C"

    # Home holiday kept by a flat week (cloud still at_home): nothing to report.
    homes = {"home-1": {"active": True, "detail": {"temperature": 50}}}
    sync_head_schedule_drift(
        hass, "e1", {"head-1": _entry(_flat(5.0))}, devices, homes, {"head-1": "home-1"}
    )
    assert _issues(hass) == set()

    # Head gone from the payload: its issues are reaped; unload clears the rest.
    sync_head_schedule_drift(hass, "e1", {"head-1": _entry(_flat(21.0))}, {})
    assert _issues(hass) == {drift}
    sync_head_schedule_drift(hass, "e1", {}, {})
    assert _issues(hass) == set()
    sync_head_schedule_drift(hass, "e1", {"head-1": _entry(_flat(21.0))}, devices)
    clear_repairs(hass, "e1")
    assert _issues(hass) == set()


async def test_repairs_unknown_preheat_keeps_issue(hass: HomeAssistant) -> None:
    devices = {"head-1": _dev("head-1")}
    sync_head_schedule_drift(hass, "e2", {"head-1": _entry(head_preheat=True)}, devices)
    assert _issues(hass) == {"head_preheat_drift_e2_head-1"}
    sync_head_schedule_drift(hass, "e2", {"head-1": _entry(head_preheat=None)}, devices)
    assert _issues(hass) == {"head_preheat_drift_e2_head-1"}
    sync_head_schedule_drift(hass, "e2", {"head-1": _entry()}, devices)
    assert _issues(hass) == set()
    # Name falls back to the entry's own name when the device is unknown to the Companion.
    sync_head_schedule_drift(hass, "e2", {"head-9": _entry(_flat(21.0))}, {}, {"x": 1}, {})
    issue = ir.async_get(hass).async_get_issue(DOMAIN, "head_schedule_drift_e2_head-9")
    assert issue is not None and issue.translation_placeholders["name"] == "Head A"  # type: ignore[index]
    clear_repairs(hass, "e2")
