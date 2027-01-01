"""Repairs issue of a boiler relay that stays offline (``repairs.sync_relay_offline``)."""

from __future__ import annotations

import json
from datetime import timedelta
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed

from custom_components.danfoss_ally_cloud import companion_relays
from custom_components.danfoss_ally_cloud.const import (
    CONF_CONNECTION_MODE,
    CONF_MQTT_PREFIXES,
    CONNECTION_MODE_MQTT_COMPANION,
    DOMAIN,
)
from custom_components.danfoss_ally_cloud.offline_tracker import OfflineSince, OfflineTracker
from custom_components.danfoss_ally_cloud.repairs import (
    RELAY_OFFLINE_GRACE_S,
    _drift_issue_ids,
    clear_repairs,
    sync_relay_offline,
    sync_repairs,
)

from .common import ENTRY_DATA, FakeCloudClient, head, relay

T0 = 1_700_000_000.0


def _issues(hass: HomeAssistant) -> list[ir.IssueEntry]:
    return [
        issue
        for (domain, _), issue in ir.async_get(hass).issues.items()
        if domain == DOMAIN and issue.translation_key == "relay_offline"
    ]


def _sync(hass, fleet, tracker, now: float, current: bool = True) -> None:
    sync_relay_offline(hass, "e1", fleet, tracker, lambda _dev_id: current, now=now)


async def test_raised_after_the_grace_and_cleared_on_return(hass: HomeAssistant) -> None:
    dev = relay("r1", "Relais Test", online=False)
    fleet = {"r1": dev, "h1": head("h1", "Salle 1", online=False)}
    tracker = OfflineTracker()
    _sync(hass, fleet, tracker, T0)
    _sync(hass, fleet, tracker, T0 + RELAY_OFFLINE_GRACE_S - 1)
    assert _issues(hass) == []

    for later in (0, 600):  # one issue, whose text does not move with the clock
        _sync(hass, fleet, tracker, T0 + RELAY_OFFLINE_GRACE_S + later)
        (issue,) = _issues(hass)
        assert issue.severity == ir.IssueSeverity.ERROR
        assert issue.translation_placeholders == {
            "name": "Relais Test",
            "since": dt_util.as_local(dt_util.utc_from_timestamp(T0)).strftime("%Y-%m-%d %H:%M"),
        }

    dev.online = True
    _sync(hass, fleet, tracker, T0 + 5000)
    assert _issues(hass) == []


async def test_no_issue_id_holds_a_device_id(hass: HomeAssistant) -> None:
    """Home Assistant copies the issue ids into the diagnostics file people attach to a report."""
    ids = ("0x00000000000000aa", "devidrelay", "devidgateway")
    bad = head(ids[0], "Salle 1")
    bad.faults = [{"code": "E10", "label": ""}]
    gateway = head(ids[2], "Passerelle", online=False)
    gateway.category = "gateway"
    fleet = {ids[0]: bad, ids[1]: relay(ids[1], online=False), ids[2]: gateway}
    tracker = OfflineTracker()
    sync_repairs(hass, "e1", fleet)
    _sync(hass, fleet, tracker, T0)
    _sync(hass, fleet, tracker, T0 + RELAY_OFFLINE_GRACE_S)
    raised = [issue_id for domain, issue_id in ir.async_get(hass).issues if domain == DOMAIN]
    assert len(raised) == 3
    raised += [i for dev_id in ids for i in _drift_issue_ids("e1", dev_id).values()]
    assert not [i for i in raised if any(dev_id in i for dev_id in ids)]


async def test_short_dropouts_never_add_up(hass: HomeAssistant) -> None:
    dev = relay("r1", online=False)
    tracker = OfflineTracker()
    for i in range(6):
        dev.online = False
        _sync(hass, {"r1": dev}, tracker, T0 + i * 1200)
        dev.online = True
        _sync(hass, {"r1": dev}, tracker, T0 + i * 1200 + 900)
    assert _issues(hass) == []


async def test_unknown_state_neither_raises_nor_clears(hass: HomeAssistant) -> None:
    fleet = {"r1": relay("r1", online=False)}
    tracker = OfflineTracker()
    _sync(hass, fleet, tracker, T0)
    _sync(hass, fleet, tracker, T0 + 4000, current=False)
    assert _issues(hass) == []
    _sync(hass, fleet, tracker, T0 + 4100)
    _sync(hass, fleet, tracker, T0 + 4200, current=False)
    assert len(_issues(hass)) == 1


async def test_short_silences_of_the_source_do_not_restart_the_grace(hass: HomeAssistant) -> None:
    """One failed poll now and then must not hide a relay that is really offline."""
    fleet = {"r1": relay("r1", online=False)}
    tracker = OfflineTracker()
    for i in range(3):  # 800 s offline, then 200 s without an answer
        _sync(hass, fleet, tracker, T0 + i * 1000)
        _sync(hass, fleet, tracker, T0 + i * 1000 + 800, current=False)
        _sync(hass, fleet, tracker, T0 + i * 1000 + 900, current=False)
        assert _issues(hass) == []
    _sync(hass, fleet, tracker, T0 + 3000)
    (issue,) = _issues(hass)
    assert issue.translation_placeholders is not None
    assert issue.translation_placeholders["since"] == dt_util.as_local(
        dt_util.utc_from_timestamp(T0)
    ).strftime("%Y-%m-%d %H:%M")


async def test_a_silence_is_forgotten_once_the_relay_is_back(hass: HomeAssistant) -> None:
    dev = relay("r1", online=False)
    tracker = OfflineTracker()
    _sync(hass, {"r1": dev}, tracker, T0)
    _sync(hass, {"r1": dev}, tracker, T0 + 10, current=False)
    _sync(hass, {"r1": dev}, tracker, T0 + 5000)
    dev.online = True
    _sync(hass, {"r1": dev}, tracker, T0 + 5100)
    dev.online = False
    _sync(hass, {"r1": dev}, tracker, T0 + 6000)
    _sync(hass, {"r1": dev}, tracker, T0 + 6000 + RELAY_OFFLINE_GRACE_S - 1)
    assert _issues(hass) == []
    _sync(hass, {"r1": dev}, tracker, T0 + 6000 + RELAY_OFFLINE_GRACE_S)
    assert len(_issues(hass)) == 1


async def test_restart_leaves_a_single_issue(hass: HomeAssistant) -> None:
    fleet = {"r1": relay("r1", online=False)}
    for start in (T0, T0 + 10_000):  # a fresh tracker each time, like after a restart
        tracker = OfflineTracker()
        _sync(hass, fleet, tracker, start)
        _sync(hass, fleet, tracker, start + RELAY_OFFLINE_GRACE_S)
        assert len(_issues(hass)) == 1


async def test_cleared_when_the_relay_leaves_or_the_entry_unloads(hass: HomeAssistant) -> None:
    fleet = {"r1": relay("r1", online=False)}
    tracker = OfflineTracker()
    _sync(hass, fleet, tracker, T0)
    _sync(hass, fleet, tracker, T0 + RELAY_OFFLINE_GRACE_S)
    assert len(_issues(hass)) == 1
    _sync(hass, {}, tracker, T0 + 4000)
    assert _issues(hass) == []

    _sync(hass, fleet, tracker, T0 + 5000)
    _sync(hass, fleet, tracker, T0 + 5000 + RELAY_OFFLINE_GRACE_S)
    assert len(_issues(hass)) == 1
    clear_repairs(hass, "e1")
    assert _issues(hass) == []


def test_tracker_says_when_it_only_knows_a_minimum() -> None:
    dev = head("h1")
    tracker = OfflineTracker()
    # Held online for a moment at start, until the retained availability arrives.
    tracker.update([dev], T0)
    dev.online = False
    tracker.update([dev], T0 + 2)
    tracker.update([dev], T0 + 50)
    assert tracker.since("h1") == OfflineSince(T0 + 2, exact=False)
    dev.online = True
    tracker.update([dev], T0 + 500)
    assert tracker.since("h1") is None
    dev.online = False
    tracker.update([dev], T0 + 900)
    assert tracker.since("h1") == OfflineSince(T0 + 900, exact=True)
    tracker.update([], T0 + 901)
    assert tracker.since("h1") is None


def test_tracker_time_is_a_minimum_after_a_silent_source() -> None:
    dev = head("h1")
    tracker = OfflineTracker()
    tracker.update([dev], T0)
    tracker.update([dev], T0 + 300)
    tracker.update([dev], T0 + 600, lambda _dev_id: False)
    dev.online = False
    tracker.update([dev], T0 + 9000)
    assert tracker.since("h1") == OfflineSince(T0 + 9000, exact=False)
    # A silent source does not erase a loss already seen.
    tracker.update([dev], T0 + 9500, lambda _dev_id: False)
    assert tracker.since("h1") == OfflineSince(T0 + 9000, exact=False)


async def test_direct_cloud_entry_raises_it_at_a_poll(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = T0
    monkeypatch.setattr(companion_relays, "_wall_now", lambda: clock)
    entry = MockConfigEntry(domain=DOMAIN, data=ENTRY_DATA, unique_id="compte@exemple.fr")
    entry.add_to_hass(hass)
    dev = relay("r1", "Relais Test", online=False)
    fake = FakeCloudClient(devices=[head("a", "A"), dev])
    with patch("custom_components.danfoss_ally_cloud.CloudClient", return_value=fake):
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        coordinator = hass.data[DOMAIN][entry.entry_id]["coordinator"]
        assert _issues(hass) == []
        clock = T0 + RELAY_OFFLINE_GRACE_S
        await coordinator.async_refresh()
        await hass.async_block_till_done()
        assert len(_issues(hass)) == 1
        dev.online = True
        await coordinator.async_refresh()
        await hass.async_block_till_done()
        assert _issues(hass) == []
        assert await hass.config_entries.async_unload(entry.entry_id)


async def test_companion_entry_raises_it_on_the_clock_alone(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    """An offline relay sends nothing more: the timer alone must raise the issue."""
    monkeypatch.setattr(mqtt_mod, "async_publish", AsyncMock())
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={
            CONF_CONNECTION_MODE: CONNECTION_MODE_MQTT_COMPANION,
            CONF_MQTT_PREFIXES: ["zigbee2mqtt"],
        },
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    comp = hass.data[DOMAIN][entry.entry_id]["companion"]
    device = {
        "friendly_name": "Relais Test",
        "ieee_address": "0x00000000000000aa",
        "type": "Router",
        "supported": False,
        "manufacturer": "Danfoss",
        "model_id": "BRL01",
        "definition": {"vendor": "Danfoss", "model": "BRL01", "description": "", "exposes": []},
    }
    clock = T0
    monkeypatch.setattr(companion_relays, "_wall_now", lambda: clock)
    comp.process_mqtt_message("zigbee2mqtt/bridge/state", "online")
    comp.process_mqtt_message("zigbee2mqtt/bridge/devices", json.dumps([device]))
    comp.process_mqtt_message("zigbee2mqtt/Relais Test/availability", "offline")
    assert _issues(hass) == []

    clock = T0 + RELAY_OFFLINE_GRACE_S
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=61))
    await hass.async_block_till_done()
    assert len(_issues(hass)) == 1

    comp.process_mqtt_message("zigbee2mqtt/Relais Test/availability", "online")
    await hass.async_block_till_done()
    assert _issues(hass) == []
