"""Test helpers: bridges played by the test, and synthetic devices (no real data)."""

from __future__ import annotations

import json
from typing import Any
from unittest.mock import AsyncMock

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from pydanfoss_cloud import DanfossDevice
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud.const import (
    CONF_CONNECTION_MODE,
    CONF_MQTT_PREFIXES,
    CONNECTION_MODE_MQTT_COMPANION,
    DATA_COORDINATOR,
    DOMAIN,
)

Z2M, CLOUD, ROOMS = "zigbee2mqtt", "danfoss2mqtt", "danfoss_rooms"

COMPANION_DATA = {
    CONF_CONNECTION_MODE: CONNECTION_MODE_MQTT_COMPANION,
    CONF_MQTT_PREFIXES: [Z2M, CLOUD, ROOMS],
}

# What an entry of the former Direct Cloud mode (removed in 2027.1.4) still holds.
DIRECT_CLOUD_DATA = {
    "username": "compte@exemple.fr",
    "password": "motdepasse-synth",
    "country_code": "33",
    "sign_key": "com.danfoss.ally_11:22:33:44_aaaa_bbbb",
    "device_id": "devid-synth",
    "ch_key": "deadbeef",
    "region": "eu",
}


def head(dev_id="dev-1", name="Salon", **kw) -> DanfossDevice:
    base = dict(
        id=dev_id,
        name=name,
        category="head",
        product_id="03wvrwpv",
        node_id="node-1",
        mesh_id="gw-1",
        online=True,
        temperature=20.5,
        setpoint=21.0,
        battery=90.0,
        valve_opening=30,
        window_open=False,
        child_lock=False,
        window_detection=True,
    )
    base.update(kw)
    return DanfossDevice(**base)


def relay(dev_id="relay-1", name="Boiler relay", on=True, **kw) -> DanfossDevice:
    base = dict(
        id=dev_id,
        name=name,
        category="relay",
        product_id="ypieax1h",
        mesh_id="gw-1",
        online=True,
        relay_on=on,
    )
    base.update(kw)
    return DanfossDevice(**base)


def announced(
    dev_id: str, *, prefix: str = CLOUD, model: str = "014G2461", **danfoss: Any
) -> dict[str, Any]:
    """Entry of ``<prefix>/bridge/devices``. ``danfoss``: fields of the cloud bridge's own block
    (``category``, ``product_id``, ``home_id``, ``room_id``, ``set_keys``…)."""
    device: dict[str, Any] = {
        "ieee_address": dev_id,
        "friendly_name": dev_id,
        "definition": {"vendor": "Danfoss", "model": model},
    }
    if prefix == CLOUD:
        device["danfoss"] = {
            "dev_id": dev_id,
            "product_id": "03wvrwpv",
            "category": "head",
            **danfoss,
        }
    return device


class Bridges:
    """A Companion entry whose MQTT bridges are played by the test (fixture ``bridges``).

    ``published`` is the mock of ``mqtt.async_publish``: what Home Assistant sent.
    """

    def __init__(self, hass: HomeAssistant, published: AsyncMock) -> None:
        self.hass = hass
        self.published = published
        self.entry = MockConfigEntry(
            domain=DOMAIN, data=dict(COMPANION_DATA), unique_id="mqtt_companion:test"
        )
        self.entry.add_to_hass(hass)

    async def setup(self) -> None:
        assert await self.hass.config_entries.async_setup(self.entry.entry_id)
        await self.hass.async_block_till_done()

    @property
    def store(self) -> dict[str, Any]:
        return self.hass.data[DOMAIN][self.entry.entry_id]

    @property
    def companion(self) -> Any:
        return self.store["companion"]

    @property
    def view(self) -> Any:
        return self.store[DATA_COORDINATOR]

    async def push(self, topic: str, payload: Any) -> None:
        """One message of a bridge: ``payload`` as is when it is text, else as JSON."""
        text = payload if isinstance(payload, str) else json.dumps(payload)
        self.companion.process_mqtt_message(topic, text)
        await self.hass.async_block_till_done()

    async def online(self, *prefixes: str) -> None:
        for prefix in prefixes or (Z2M, CLOUD, ROOMS):
            await self.push(f"{prefix}/bridge/state", "online")

    def sent(self) -> list[tuple[str, Any]]:
        """Messages sent by Home Assistant so far: (topic, decoded payload)."""
        out = []
        for call in self.published.await_args_list:
            _hass, topic, payload = call.args[:3]
            try:
                out.append((topic, json.loads(payload)))
            except (TypeError, ValueError):
                out.append((topic, payload))
        return out


def device_of(hass: HomeAssistant, entry_id: str, identifier: str) -> dr.DeviceEntry | None:
    """The entry's device with that identifier (``async_get_device`` is deprecated in HA 2026)."""
    return next(
        (
            device
            for device in dr.async_entries_for_config_entry(dr.async_get(hass), entry_id)
            if (DOMAIN, identifier) in device.identifiers
        ),
        None,
    )
