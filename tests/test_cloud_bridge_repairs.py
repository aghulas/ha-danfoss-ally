"""Repairs notices of a ``danfoss2mqtt`` bridge: stopped, or without the cloud. Synthetic data."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import timedelta
from typing import Any
from unittest.mock import AsyncMock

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
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator
from custom_components.danfoss_ally_cloud.repairs import (
    BRIDGE_STOPPED_GRACE_S,
    CLOUD_HEARD_S,
    CLOUD_STALE_GRACE_S,
    RELAY_OFFLINE_GRACE_S,
    clear_repairs,
    sync_cloud_bridges,
)

T0 = 1_700_000_000.0
PREFIX = "my-bridge"  # the base topic is an option of the bridge
RELAY = {
    "friendly_name": "Relay",
    "ieee_address": "r1",
    "definition": {"vendor": "Danfoss", "model": "014G2479"},
    "danfoss": {"dev_id": "r1", "category": "relay", "product_id": "ypieax1h"},
}


class _Bridge:
    """A Companion and the clock, driven message by message."""

    def __init__(self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch) -> None:
        self.hass = hass
        self.now = T0
        monkeypatch.setattr(companion_relays, "_wall_now", lambda: self.now)
        self.comp = MqttCompanionCoordinator(hass, ("zigbee2mqtt", PREFIX))

    def send(self, suffix: str, payload: Any, prefix: str = PREFIX) -> None:
        raw = payload if isinstance(payload, str) else json.dumps(payload)
        self.comp.process_mqtt_message(f"{prefix}/{suffix}", raw)

    def cloud(
        self,
        state: str,
        *,
        last: int | None = 1,
        failures: int = 1,
        stale_after: Any = None,
        **top: Any,
    ) -> None:
        read = {"state": state, "last_success": last, "failures": failures}
        if stale_after is not None:
            read["stale_after_s"] = stale_after
        self.send("bridge/cloud", {"schema": 1, **top, "read": read, "push": {"state": "off"}})

    def notices(self, at: float | None = None) -> list[str]:
        if at is not None:
            self.now = T0 + at
        sync_cloud_bridges(self.hass, "e1", self.comp)
        return _notices(self.hass)


def _notices(hass: HomeAssistant) -> list[str]:
    return [
        str(issue.translation_key)
        for (domain, _), issue in ir.async_get(hass).issues.items()
        if domain == DOMAIN
    ]


@pytest.fixture
def bridge(hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch) -> Iterator[_Bridge]:
    yield _Bridge(hass, monkeypatch)
    clear_repairs(hass, "e1")  # the grace is kept in the module


async def test_stopped_bridge_after_a_grace(bridge: _Bridge) -> None:
    bridge.send("bridge/devices", [RELAY])
    bridge.send("bridge/state", "online")
    assert bridge.notices(0) == []
    bridge.send("bridge/state", "offline")
    assert bridge.notices(1000) == []
    bridge.send("bridge/state", "online")  # an add-on update
    assert bridge.notices(1100) == []
    bridge.send("bridge/state", "offline")
    assert bridge.notices(1200) == []
    assert bridge.notices(1200 + BRIDGE_STOPPED_GRACE_S - 1) == []
    assert bridge.notices(1200 + BRIDGE_STOPPED_GRACE_S) == ["cloud_bridge_stopped"]
    assert bridge.notices(9000) == ["cloud_bridge_stopped"]
    bridge.send("bridge/state", "online")
    assert bridge.notices(9001) == []


async def test_a_bridge_never_seen_raises_nothing(bridge: _Bridge) -> None:
    """Nor does Zigbee2MQTT, which Home Assistant already watches."""
    z2m = {**RELAY, "danfoss": None, "ieee_address": "r2"}
    bridge.send("bridge/devices", [z2m], "zigbee2mqtt")
    bridge.send("bridge/state", "offline", "zigbee2mqtt")
    assert bridge.notices(0) == []
    assert bridge.notices(90_000) == []


@pytest.mark.parametrize(
    ("top", "key"),
    [
        ({}, "danfoss_cloud_silent"),  # older bridge
        ({"reason": "cloud"}, "danfoss_cloud_silent"),
        ({"reason": "a word not known yet"}, "danfoss_cloud_silent"),
        ({"reason": ["cloud"]}, "danfoss_cloud_silent"),
        ({"reason": "network"}, "danfoss_cloud_network"),
        ({"reason": "login_refused"}, "danfoss_cloud_login_refused"),
    ],
)
async def test_silent_cloud_says_why(bridge: _Bridge, top: dict[str, Any], key: str) -> None:
    bridge.send("bridge/state", "online")
    bridge.cloud("degraded", **top)
    assert bridge.notices(0) == []
    bridge.cloud("stale", **top)
    assert bridge.notices(10) == []
    assert bridge.notices(10 + CLOUD_STALE_GRACE_S) == [key]
    bridge.cloud("stale", reason="login_refused", failures=9)
    assert bridge.notices(200) == ["danfoss_cloud_login_refused"]  # one notice, its text follows
    bridge.cloud("ok", failures=0, reason=None)
    assert bridge.notices(300) == []


async def test_bridge_restarted_during_an_outage_has_not_stopped(bridge: _Bridge) -> None:
    """It stays ``offline`` until its first read, but runs."""
    bridge.send("bridge/state", "online")
    bridge.cloud("stale", reason="cloud")
    bridge.notices(0)
    assert bridge.notices(60) == ["danfoss_cloud_silent"]
    bridge.send("bridge/state", "offline")
    assert bridge.notices(61) == ["danfoss_cloud_silent"]
    for poll in range(1, 60):
        state = "starting" if poll < 30 else "stale"
        bridge.now = T0 + 60 + poll * 60
        bridge.cloud(state, last=None, failures=poll, reason="login_refused")
        (key,) = bridge.notices()
        assert key == "danfoss_cloud_" + ("silent" if poll < 30 else "login_refused")
    # Then it is stopped for good: nothing is heard any more.
    heard = bridge.now - T0
    assert bridge.notices(heard + CLOUD_HEARD_S - 1) == ["danfoss_cloud_login_refused"]
    assert bridge.notices(heard + CLOUD_HEARD_S) == ["danfoss_cloud_login_refused"]
    later = heard + CLOUD_HEARD_S + BRIDGE_STOPPED_GRACE_S
    assert bridge.notices(later) == ["cloud_bridge_stopped"]


async def test_slow_polls_are_not_a_stopped_bridge(bridge: _Bridge) -> None:
    """A bridge run outside the add-on may poll every 30 minutes, or less often."""
    poll, stale_after = 1800, 5400
    bridge.send("bridge/state", "offline")
    for i in range(8):
        state = "stale" if i * poll > stale_after else "starting"
        bridge.now = T0 + i * poll
        bridge.cloud(state, last=None, failures=i + 1, stale_after=stale_after)
        for minute in range(30):
            assert "cloud_bridge_stopped" not in bridge.notices(i * poll + minute * 60)
    silent = 7 * poll + stale_after
    assert bridge.notices(silent - 1) == ["danfoss_cloud_silent"]
    bridge.notices(silent)
    assert bridge.notices(silent + BRIDGE_STOPPED_GRACE_S) == ["cloud_bridge_stopped"]


async def test_unreadable_stale_after_keeps_the_usual_limit(bridge: _Bridge) -> None:
    bridge.send("bridge/state", "offline")
    bridge.cloud("starting", last=None, stale_after="long")
    assert bridge.notices(CLOUD_HEARD_S - 1) == []
    bridge.notices(CLOUD_HEARD_S)
    assert bridge.notices(CLOUD_HEARD_S + BRIDGE_STOPPED_GRACE_S) == ["cloud_bridge_stopped"]


async def test_stopped_bridge_does_not_blame_the_cloud(bridge: _Bridge) -> None:
    """The retained ``stale`` of its last run says nothing about now."""
    bridge.send("bridge/state", "offline")
    bridge.cloud("stale", reason="cloud")
    assert bridge.notices(0) == []
    assert bridge.notices(BRIDGE_STOPPED_GRACE_S) == ["cloud_bridge_stopped"]
    # Back: ``online`` comes just before the new ``bridge/cloud``.
    bridge.send("bridge/state", "online")
    assert bridge.notices(1000) == []
    bridge.cloud("ok", failures=0)
    assert bridge.notices(1000) == []


async def test_cleared_with_the_entry(bridge: _Bridge) -> None:
    bridge.send("bridge/devices", [RELAY])
    bridge.notices(0)
    assert bridge.notices(1000) == ["cloud_bridge_stopped"]
    clear_repairs(bridge.hass, "e1")
    assert _notices(bridge.hass) == []
    assert bridge.notices(1001) == []  # the grace starts again


@pytest.mark.parametrize("relay_back_first", [True, False])
@pytest.mark.parametrize("already_open", [False, True])
async def test_relay_notice_during_a_cloud_outage(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    already_open: bool,
    relay_back_first: bool,
) -> None:
    """Through the entry, on the clock, with the messages in the order the bridge sends them."""
    monkeypatch.setattr(mqtt_mod, "async_publish", AsyncMock())
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={
            CONF_CONNECTION_MODE: CONNECTION_MODE_MQTT_COMPANION,
            CONF_MQTT_PREFIXES: [PREFIX],
        },
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    bridge = _Bridge(hass, monkeypatch)
    bridge.comp = hass.data[DOMAIN][entry.entry_id]["companion"]
    ticks = 0

    async def _at(seconds: float) -> list[str]:
        nonlocal ticks
        ticks += 1
        bridge.now = T0 + seconds
        async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=61 * ticks))
        await hass.async_block_till_done()
        return sorted(_notices(hass))

    bridge.send("bridge/state", "online")
    bridge.send("bridge/devices", [RELAY])
    bridge.send("Relay/availability", "offline" if already_open else "online")
    bridge.cloud("ok", failures=0)
    assert await _at(0) == []
    start = RELAY_OFFLINE_GRACE_S
    relay = ["relay_offline"] if already_open else []
    assert await _at(start) == relay

    bridge.send("Relay/availability", "offline")
    bridge.cloud("stale")
    assert await _at(start + 30) == relay
    for later in (RELAY_OFFLINE_GRACE_S + 60, 6 * 3600):
        assert await _at(start + later) == ["danfoss_cloud_silent", *relay]

    if relay_back_first:
        bridge.send("Relay/availability", "online")
        assert _notices(hass).count("relay_offline") == len(relay)  # not known yet
        bridge.cloud("ok", failures=0)
        assert _notices(hass) == []
        return
    # The cloud answers again before the relay does: it has the whole grace to come back.
    bridge.cloud("ok", failures=0)
    assert _notices(hass) == relay
    back = start + 6 * 3600
    assert await _at(back + RELAY_OFFLINE_GRACE_S - 1) == relay
    assert await _at(back + RELAY_OFFLINE_GRACE_S) == ["relay_offline"]
    bridge.send("Relay/availability", "online")
    assert _notices(hass) == []
