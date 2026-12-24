"""Boiler relays a room coordinator shadows or drives (``<prefix>/bridge/relays``), read only.

The coordinator (``pydanfoss-cloud`` >= 0.14.0) publishes per relay its own reported state, the
drive's target / reason / mode and its alarms. The Companion shows them as entities and Repairs,
never commands the relay, never shows a state the relay did not report, and turns the entities
unavailable when the status is absent, stale or the coordinator offline. Synthetic data only.
"""

from __future__ import annotations

import copy
import json
import time
from datetime import timedelta
from typing import Any
from unittest.mock import AsyncMock

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.const import STATE_OFF, STATE_ON, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import issue_registry as ir
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
)

from custom_components.danfoss_ally_cloud import companion_relays
from custom_components.danfoss_ally_cloud.companion_relays import (
    is_relay_status_payload,
    relay_slug,
    relay_view,
)
from custom_components.danfoss_ally_cloud.const import (
    CONF_CONNECTION_MODE,
    CONF_MQTT_PREFIXES,
    CONNECTION_MODE_MQTT_COMPANION,
    DOMAIN,
)
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator
from custom_components.danfoss_ally_cloud.operations import overview_payload
from custom_components.danfoss_ally_cloud.repairs import (
    RELAY_STATUS_LOST_GRACE_S,
    sync_coordinator_relays,
)

COORD = "danfoss_rooms"
RELAY_KEY = "0x00000000000000aa"  # synthetic IEEE-style device key
RELAY_NAME = "Relais Test"


def _drive(**over: Any) -> dict[str, Any]:
    drive: dict[str, Any] = {
        "armed": False,
        "writes": "none",
        "wanted": "ON",
        "target": "ON",
        "reason": "demand",
        "would_command": "ON",
        "reported": "OFF",
        "pending": None,
        "last_result": None,
        "unknown_for_s": None,
        "switches_last_hour": 1,
        "alarms": ["off_with_demand"],
        "history": [{"ts": 1_700_000_000, "state": "ON", "why": "would_switch"}],
        "settings": {"fail_state": "ON"},
    }
    drive.update(over)
    return drive


def _status(
    *,
    ts: float | None = None,
    reported: str | None = "OFF",
    drive: dict[str, Any] | None = None,
    stats: dict[str, Any] | None = None,
    with_ts: bool = True,
) -> dict[str, Any]:
    armed = bool((drive or {}).get("armed"))
    payload: dict[str, Any] = {
        "mode": "drive" if armed else "shadow",
        "writes": "relay" if armed else "none",
        "drive_enabled": armed,
        "source": "zigbee2mqtt",
        "source_online": True,
        "since": 1_700_000_000,
        "valid_for_s": 900,
        "input_stale_s": 7200.0,
        "rules": {"baseline": {}, "drive": {}},
        "relays_config": {RELAY_KEY: {"device": RELAY_KEY, "rooms": ["r-1"], "drive": armed}},
        "relays": {
            RELAY_KEY: {
                "name": RELAY_NAME,
                "reported": reported,
                "wanted": {"baseline": True, "drive": True},
                "unknown_reason": None,
                "rooms": [
                    {
                        "room_id": "r-1",
                        "name": "Room One",
                        "linked": True,
                        "calling": True,
                        "resolved_by": "store",
                        "heads": 2,
                        "heads_calling": 1,
                        "heads_unknown": 0,
                        "heads_offline": 0,
                    }
                ],
                "stats": stats or {"observed_s": 10},
                "variants": {},
                "drive": drive if drive is not None else _drive(),
            }
        },
    }
    if with_ts:
        payload["ts"] = int(time.time() if ts is None else ts)
    return payload


def _comp(hass: HomeAssistant, *prefixes: str) -> MqttCompanionCoordinator:
    comp = MqttCompanionCoordinator(hass, prefixes or (COORD,))
    for p in prefixes or (COORD,):
        comp.process_mqtt_message(f"{p}/bridge/state", "online")
    return comp


def _counted(comp: MqttCompanionCoordinator) -> list[int]:
    calls = [0]

    def _listener() -> None:
        calls[0] += 1

    comp.async_add_listener(_listener)
    return calls


# --- decoding --------------------------------------------------------------------------------


async def test_coordinator_status_is_kept_apart_from_the_danfoss2mqtt_linkage(
    hass: HomeAssistant,
) -> None:
    comp = _comp(hass, COORD, "danfoss2mqtt")
    linkage = {"bf_relay_1": [{"room_id": "t-1", "name": "Room A", "linked": True}]}
    comp.process_mqtt_message("danfoss2mqtt/bridge/relays", json.dumps(linkage))
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status()))

    # The linkage is untouched (the coordinator's keys never become relays of the linkage) …
    assert comp.relay_rooms == {
        "bf_relay_1": [{"room_id": "t-1", "name": "Room A", "linked": True}]
    }
    # … and the coordinator status is stored on its own.
    assert set(comp.relay_status_by_prefix) == {COORD}
    relay = comp.relay_status_by_prefix[COORD]["relays"][RELAY_KEY]
    assert relay["reported"] == "OFF" and relay["target"] == "ON"
    assert relay["would_command"] == "ON" and relay["commanded"] is None
    assert "stats" not in relay
    assert is_relay_status_payload(_status()) and not is_relay_status_payload(linkage)


async def test_reported_null_is_unknown_never_off(hass: HomeAssistant) -> None:
    comp = _comp(hass)
    comp.process_mqtt_message(
        f"{COORD}/bridge/relays", json.dumps(_status(reported=None, drive=_drive(reported=None)))
    )
    view = relay_view(comp, COORD, RELAY_KEY)
    assert view is not None and view["reported"] is None
    # A value that is not ON / OFF is unknown too, never guessed.
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(reported="TOGGLE")))
    view = relay_view(comp, COORD, RELAY_KEY)
    assert view is not None and view["reported"] is None


async def test_armed_status_labels_commanded(hass: HomeAssistant) -> None:
    comp = _comp(hass)
    drive = _drive(armed=True, writes="relay", commanded="ON", alarms=[])
    drive.pop("would_command")
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(drive=drive)))
    view = relay_view(comp, COORD, RELAY_KEY)
    assert view is not None
    assert view["armed"] is True and view["commanded"] == "ON" and view["would_command"] is None


async def test_unavailable_when_offline_stale_unstamped_or_unlisted(hass: HomeAssistant) -> None:
    comp = _comp(hass)
    assert relay_view(comp, COORD, RELAY_KEY) is None  # nothing published yet

    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status()))
    assert relay_view(comp, COORD, RELAY_KEY) is not None
    assert relay_view(comp, COORD, "0x00000000000000bb") is None  # not listed

    # Stale: older than its own valid_for_s (a retained payload replayed after a long silence).
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(ts=time.time() - 901)))
    assert relay_view(comp, COORD, RELAY_KEY) is None

    # No ts: fails closed.
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(with_ts=False)))
    assert relay_view(comp, COORD, RELAY_KEY) is None

    # Fresh again, then the coordinator's last will.
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status()))
    assert relay_view(comp, COORD, RELAY_KEY) is not None
    comp.process_mqtt_message(f"{COORD}/bridge/state", "offline")
    assert relay_view(comp, COORD, RELAY_KEY) is None


async def test_dedup_refreshes_on_content_or_every_minute_for_ts(hass: HomeAssistant) -> None:
    comp = _comp(hass)
    calls = _counted(comp)
    t0 = time.time()
    payload = json.dumps(_status(ts=t0))
    for _ in range(5):  # same topic, same bytes: dropped before decoding (2.4.5)
        comp.process_mqtt_message(f"{COORD}/bridge/relays", payload)
    assert calls[0] == 1

    # ts and volatile counters only: kept (fresher ts) but no refresh within a minute.
    comp.process_mqtt_message(
        f"{COORD}/bridge/relays",
        json.dumps(_status(ts=t0 + 20, stats={"observed_s": 30}, drive=_drive(unknown_for_s=5))),
    )
    assert calls[0] == 1
    assert comp.relay_status_by_prefix[COORD]["ts"] == int(t0 + 20)

    # A minute later, ts alone refreshes.
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(ts=t0 + 61)))
    assert calls[0] == 2

    # A change of what is shown refreshes at once.
    comp.process_mqtt_message(
        f"{COORD}/bridge/relays", json.dumps(_status(ts=t0 + 62, reported="ON"))
    )
    assert calls[0] == 3


# --- Repairs --------------------------------------------------------------------------------


def _relay_issues(hass: HomeAssistant) -> dict[str, ir.IssueEntry]:
    reg = ir.async_get(hass)
    return {
        issue.translation_key or "": issue
        for (domain, _id), issue in reg.issues.items()
        if domain == DOMAIN and _id.startswith("coordinator_relay_")
    }


async def test_repairs_only_while_armed(hass: HomeAssistant) -> None:
    comp = _comp(hass)
    # Shadow: off_with_demand is expected, no Repair.
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status()))
    sync_coordinator_relays(hass, "e1", comp)
    assert _relay_issues(hass) == {}

    # Armed with a grave alarm: an ERROR issue naming the relay, never its device key.
    armed = _drive(armed=True, writes="relay", commanded="ON", alarms=["not_following"])
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(drive=armed)))
    sync_coordinator_relays(hass, "e1", comp)
    issues = _relay_issues(hass)
    assert set(issues) == {"coordinator_relay_alarm"}
    issue = issues["coordinator_relay_alarm"]
    assert issue.severity == ir.IssueSeverity.ERROR
    assert issue.translation_placeholders is not None
    assert issue.translation_placeholders["name"] == RELAY_NAME
    assert issue.translation_placeholders["alarms"] == "not_following"
    assert RELAY_KEY not in json.dumps(issue.translation_placeholders)
    assert RELAY_KEY not in issue.issue_id

    # Armed, only alarms that do not raise a Repair: cleared.
    calm = _drive(armed=True, writes="relay", commanded="ON", alarms=["rate_limited"])
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(drive=calm)))
    sync_coordinator_relays(hass, "e1", comp)
    assert _relay_issues(hass) == {}


async def test_stale_armed_status_raises_status_lost_and_keeps_alarm(
    hass: HomeAssistant,
) -> None:
    comp = _comp(hass)
    armed = _drive(armed=True, writes="relay", commanded="ON", alarms=["cannot_send"])
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(drive=armed)))
    sync_coordinator_relays(hass, "e1", comp)
    assert set(_relay_issues(hass)) == {"coordinator_relay_alarm"}

    # Coordinator silent: the alarm neither clears nor is re-decided; the lost status waits for
    # its grace, then is raised.
    later = time.time() + 1000
    sync_coordinator_relays(hass, "e1", comp, now=later)
    assert set(_relay_issues(hass)) == {"coordinator_relay_alarm"}
    sync_coordinator_relays(hass, "e1", comp, now=later + RELAY_STATUS_LOST_GRACE_S)
    assert set(_relay_issues(hass)) == {"coordinator_relay_alarm", "coordinator_relay_status_lost"}

    # Back with a calm, fresh status: both clear.
    now = time.time()
    calm = _drive(armed=True, writes="relay", commanded="ON", alarms=[])
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(ts=now, drive=calm)))
    sync_coordinator_relays(hass, "e1", comp, now=now)
    assert _relay_issues(hass) == {}

    # Its last will, held past the grace, has the same effect.
    comp.process_mqtt_message(f"{COORD}/bridge/state", "offline")
    sync_coordinator_relays(hass, "e1", comp, now=now)
    assert _relay_issues(hass) == {}
    sync_coordinator_relays(hass, "e1", comp, now=now + RELAY_STATUS_LOST_GRACE_S)
    assert set(_relay_issues(hass)) == {"coordinator_relay_status_lost"}


async def test_coordinator_restart_within_grace_raises_nothing(hass: HomeAssistant) -> None:
    """Arming / disarming restarts the add-on: offline for seconds, then a fresh status."""
    comp = _comp(hass)
    now = time.time()
    armed = _drive(armed=True, writes="relay", commanded="ON", alarms=[])
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(ts=now, drive=armed)))
    sync_coordinator_relays(hass, "e1", comp, now=now)
    comp.process_mqtt_message(f"{COORD}/bridge/state", "offline")
    sync_coordinator_relays(hass, "e1", comp, now=now + 10)
    comp.process_mqtt_message(f"{COORD}/bridge/state", "online")
    comp.process_mqtt_message(
        f"{COORD}/bridge/relays", json.dumps(_status(ts=now + 15, drive=armed))
    )
    sync_coordinator_relays(hass, "e1", comp, now=now + 15)
    assert _relay_issues(hass) == {}
    # The grace restarts from zero after a fresh status.
    comp.process_mqtt_message(f"{COORD}/bridge/state", "offline")
    sync_coordinator_relays(hass, "e1", comp, now=now + 100)
    sync_coordinator_relays(hass, "e1", comp, now=now + 200)
    assert _relay_issues(hass) == {}


async def test_stale_shadow_status_raises_nothing(hass: HomeAssistant) -> None:
    comp = _comp(hass)
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(ts=time.time() - 5000)))
    sync_coordinator_relays(hass, "e1", comp)
    assert _relay_issues(hass) == {}


# --- entities through a Companion entry -------------------------------------------------------


def _entry() -> MockConfigEntry:
    return MockConfigEntry(
        domain=DOMAIN,
        data={CONF_CONNECTION_MODE: CONNECTION_MODE_MQTT_COMPANION, CONF_MQTT_PREFIXES: [COORD]},
        unique_id=f"mqtt_companion:{COORD}",
    )


def _eid(hass: HomeAssistant, entry: MockConfigEntry, platform: str, suffix: str) -> str:
    unique_id = f"{entry.entry_id}_coordinator_relay_{relay_slug(COORD, RELAY_KEY)}_{suffix}"
    entity_id = er.async_get(hass).async_get_entity_id(platform, DOMAIN, unique_id)
    assert entity_id is not None, unique_id
    return entity_id


@pytest.fixture
def published(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    publish = AsyncMock()
    monkeypatch.setattr(mqtt_mod, "async_wait_for_mqtt_client", AsyncMock(return_value=True))
    monkeypatch.setattr(mqtt_mod, "async_subscribe", AsyncMock(return_value=lambda: None))
    monkeypatch.setattr(mqtt_mod, "async_publish", publish)
    monkeypatch.setattr("custom_components.danfoss_ally_cloud.async_register_frontend", AsyncMock())
    return publish


async def test_entities_show_the_status_and_never_command(
    hass: HomeAssistant, published: AsyncMock
) -> None:
    entry = _entry()
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    comp: MqttCompanionCoordinator = hass.data[DOMAIN][entry.entry_id]["companion"]

    comp.process_mqtt_message(f"{COORD}/bridge/state", "online")
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status()))
    await hass.async_block_till_done()

    reported = hass.states.get(_eid(hass, entry, "binary_sensor", "reported"))
    problem = hass.states.get(_eid(hass, entry, "binary_sensor", "problem"))
    target = hass.states.get(_eid(hass, entry, "sensor", "target"))
    reason = hass.states.get(_eid(hass, entry, "sensor", "reason"))
    mode = hass.states.get(_eid(hass, entry, "sensor", "mode"))
    assert reported is not None and reported.state == STATE_OFF
    assert problem is not None and problem.state == STATE_ON
    assert problem.attributes["alarms"] == ["off_with_demand"]
    assert problem.attributes["off_with_demand"] is True
    assert problem.attributes["not_following"] is False
    assert target is not None and target.state == "on"
    assert target.attributes["would_command"] == "ON" and "commanded" not in target.attributes
    assert reason is not None and reason.state == "demand"
    assert mode is not None and mode.state == "shadow"
    assert mode.attributes["writes"] == "none"
    # The device carries the relay's friendly name, never its device key.
    for state in (reported, problem, target, reason, mode):
        assert RELAY_KEY not in json.dumps(dict(state.attributes), default=str)
        assert RELAY_KEY not in state.entity_id

    # Unknown report: the binary sensor reads unknown, never off.
    unknown = _status(reported=None, drive=_drive(reported=None, reason="something_new"))
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(unknown))
    await hass.async_block_till_done()
    assert hass.states.get(reported.entity_id).state == STATE_UNKNOWN  # type: ignore[union-attr]
    assert hass.states.get(reason.entity_id).state == "other"  # type: ignore[union-attr]

    # Read only: nothing was ever published by the Companion for the relay.
    assert not [c for c in published.call_args_list if RELAY_NAME in str(c) or "/set" in str(c)]

    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_entities_go_unavailable_when_the_coordinator_falls_silent(
    hass: HomeAssistant, published: AsyncMock, monkeypatch: pytest.MonkeyPatch
) -> None:
    entry = _entry()
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    comp: MqttCompanionCoordinator = hass.data[DOMAIN][entry.entry_id]["companion"]

    armed = _drive(armed=True, writes="relay", commanded="ON", alarms=[])
    comp.process_mqtt_message(f"{COORD}/bridge/state", "online")
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status(drive=armed)))
    await hass.async_block_till_done()
    eids = [
        _eid(hass, entry, "binary_sensor", "reported"),
        _eid(hass, entry, "binary_sensor", "problem"),
        _eid(hass, entry, "sensor", "target"),
        _eid(hass, entry, "sensor", "mode"),
    ]
    assert all(hass.states.get(e).state != STATE_UNAVAILABLE for e in eids)  # type: ignore[union-attr]
    assert hass.states.get(eids[3]).state == "drive"  # type: ignore[union-attr]

    # No message at all, only the clock: past valid_for_s the timer turns them unavailable and
    # raises the "status lost" Repair (the relay was armed).
    real = time.time()
    monkeypatch.setattr(companion_relays, "_wall_now", lambda: real + 1000)
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=61))
    await hass.async_block_till_done()
    assert all(hass.states.get(e).state == STATE_UNAVAILABLE for e in eids)  # type: ignore[union-attr]
    assert _relay_issues(hass) == {}  # still within the grace
    monkeypatch.setattr(companion_relays, "_wall_now", lambda: real + 1200)
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=122))
    await hass.async_block_till_done()
    assert "coordinator_relay_status_lost" in _relay_issues(hass)

    # A fresh status brings them back and clears the Repair.
    fresh = copy.deepcopy(_status(ts=real + 1200, drive=armed))
    comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(fresh))
    await hass.async_block_till_done()
    assert all(hass.states.get(e).state != STATE_UNAVAILABLE for e in eids)  # type: ignore[union-attr]
    assert _relay_issues(hass) == {}

    assert await hass.config_entries.async_unload(entry.entry_id)
    assert _relay_issues(hass) == {}


# --- a relay on Zigbee2MQTT gets no cloud-relay entity -------------------------------------------

Z2M_RELAY = {
    "friendly_name": RELAY_NAME,
    "ieee_address": RELAY_KEY,
    "type": "Router",
    "supported": False,
    "manufacturer": "Danfoss",
    "model_id": "BRL01",
    "definition": {
        "vendor": "Danfoss",
        "model": "BRL01",
        "description": "Automatically generated definition",
        "source": "generated",
        "exposes": [{"type": "switch", "features": [{"property": "state"}]}],
    },
}
CLOUD_RELAY_ID = "bf_relay_test"
CLOUD_RELAY = {
    "friendly_name": "Relais Cloud",
    "ieee_address": f"0x{CLOUD_RELAY_ID}",
    "definition": {"vendor": "Danfoss", "model": "014G2479"},
    "danfoss": {"dev_id": CLOUD_RELAY_ID, "category": "relay"},
}


@pytest.mark.parametrize("reload", [False, True])
async def test_zigbee2mqtt_relay_has_only_the_coordinator_entities(
    hass: HomeAssistant, published: AsyncMock, reload: bool
) -> None:
    """No false "0 linked rooms" and no second on/off for a relay on Zigbee2MQTT; the relay read
    through ``danfoss2mqtt`` keeps both. Whether the fleet is known before the platforms or not."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={
            CONF_CONNECTION_MODE: CONNECTION_MODE_MQTT_COMPANION,
            CONF_MQTT_PREFIXES: ["zigbee2mqtt", "danfoss2mqtt", COORD],
        },
        title="t",
    )
    entry.add_to_hass(hass)

    def _feed(comp: MqttCompanionCoordinator) -> None:
        for prefix in ("zigbee2mqtt", "danfoss2mqtt", COORD):
            comp.process_mqtt_message(f"{prefix}/bridge/state", "online")
        comp.process_mqtt_message("zigbee2mqtt/bridge/devices", json.dumps([Z2M_RELAY]))
        comp.process_mqtt_message(f"zigbee2mqtt/{RELAY_NAME}", json.dumps({"state": "OFF"}))
        comp.process_mqtt_message("danfoss2mqtt/bridge/devices", json.dumps([CLOUD_RELAY]))
        homes = {"h1": {"name": "Home", "active": False}}
        comp.process_mqtt_message("danfoss2mqtt/bridge/holidays", json.dumps(homes))
        linkage = {CLOUD_RELAY_ID: [{"room_id": "t-1", "name": "Room A", "linked": True}]}
        comp.process_mqtt_message("danfoss2mqtt/bridge/relays", json.dumps(linkage))
        comp.process_mqtt_message(f"{COORD}/bridge/relays", json.dumps(_status()))

    if reload:
        # Fleet already known when the platforms are set up.
        start = MqttCompanionCoordinator.async_start

        async def _start(self: MqttCompanionCoordinator) -> None:
            await start(self)
            _feed(self)

        with pytest.MonkeyPatch.context() as mp:
            mp.setattr(MqttCompanionCoordinator, "async_start", _start)
            assert await hass.config_entries.async_setup(entry.entry_id)
    else:
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        _feed(hass.data[DOMAIN][entry.entry_id]["companion"])
    await hass.async_block_till_done()

    store = hass.data[DOMAIN][entry.entry_id]
    z2m = next(d for d in store["companion"].data.values() if d.name == RELAY_NAME)
    assert z2m.is_relay and not z2m.is_head

    registry = er.async_get(hass)
    unique_ids = {e.unique_id for e in er.async_entries_for_config_entry(registry, entry.entry_id)}
    assert not [u for u in unique_ids if u.startswith(z2m.id)]
    assert {f"{CLOUD_RELAY_ID}_boiler_relay", f"{CLOUD_RELAY_ID}_relay_rooms"} <= unique_ids
    assert _eid(hass, entry, "binary_sensor", "reported")

    relays = {r["name"]: r for h in overview_payload(store)["homes"] for r in h["relays"]}
    assert relays[RELAY_NAME]["linked_rooms"] is None
    assert relays["Relais Cloud"]["linked_rooms"] == 1

    assert await hass.config_entries.async_unload(entry.entry_id)
