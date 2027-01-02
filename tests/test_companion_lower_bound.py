"""No lower setpoint bound entity for a head whose bridge has no route to write it (§4.2).

``danfoss2mqtt`` advertises the upper bound alone for a grouped head. Synthetic data only.
"""

from __future__ import annotations

import json
from unittest.mock import AsyncMock

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud.const import (
    CONF_CONNECTION_MODE,
    CONF_MQTT_PREFIXES,
    CONNECTION_MODE_MQTT_COMPANION,
    DOMAIN,
)

Z2M, CLOUD = "zigbee2mqtt", "danfoss2mqtt"
HEAD = "dev-1"
SETPOINT = "occupied_heating_setpoint"
UPPER, LOWER = "max_heat_setpoint_limit", "min_heat_setpoint_limit"
GROUPED = [SETPOINT, UPPER]
ISOLATED = [SETPOINT, UPPER, LOWER]


class Companion:
    """A Companion entry whose bridges are played by the test."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.entry = MockConfigEntry(
            domain=DOMAIN,
            data={
                CONF_CONNECTION_MODE: CONNECTION_MODE_MQTT_COMPANION,
                CONF_MQTT_PREFIXES: [Z2M, CLOUD],
            },
            unique_id="mqtt_companion:test",
        )
        self.entry.add_to_hass(hass)

    def register(self, bound: str = "lower") -> str:
        """An entity left in the registry by an earlier version."""
        return (
            er.async_get(self.hass)
            .async_get_or_create("number", DOMAIN, f"{HEAD}_{bound}_bound", config_entry=self.entry)
            .entity_id
        )

    async def setup(self) -> None:
        assert await self.hass.config_entries.async_setup(self.entry.entry_id)
        await self.hass.async_block_till_done()

    async def bridge(self, state: str, prefix: str = CLOUD) -> None:
        comp = self.hass.data[DOMAIN][self.entry.entry_id]["companion"]
        comp.process_mqtt_message(f"{prefix}/bridge/state", state)
        await self.hass.async_block_till_done()

    async def announce(self, keys: list[str] | None, head: str = HEAD, prefix: str = CLOUD) -> None:
        device: dict = {
            "ieee_address": f"0x{head}",
            "friendly_name": head,
            "definition": {"vendor": "Danfoss", "model": "014G2461"},
        }
        if prefix == CLOUD:
            device["danfoss"] = {"dev_id": head, "product_id": "03wvrwpv", "category": "head"}
            if keys is not None:
                device["danfoss"]["set_keys"] = keys
        comp = self.hass.data[DOMAIN][self.entry.entry_id]["companion"]
        comp.process_mqtt_message(f"{prefix}/bridge/devices", json.dumps([device]))
        comp.process_mqtt_message(
            f"{prefix}/{head}", json.dumps({LOWER: 5.0, UPPER: 21.0, "local_temperature": 18.0})
        )
        await self.hass.async_block_till_done()

    def registered(self, bound: str = "lower", head: str = HEAD) -> str | None:
        return er.async_get(self.hass).async_get_entity_id(
            "number", DOMAIN, f"{head}_{bound}_bound"
        )

    def state(self, bound: str = "lower", head: str = HEAD) -> str | None:
        entity_id = self.registered(bound, head)
        state = self.hass.states.get(entity_id) if entity_id else None
        return state.state if state else None


@pytest.fixture
async def companion(hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch) -> Companion:
    monkeypatch.setattr(mqtt_mod, "async_wait_for_mqtt_client", AsyncMock(return_value=True))
    monkeypatch.setattr(mqtt_mod, "async_subscribe", AsyncMock(return_value=lambda: None))
    monkeypatch.setattr(mqtt_mod, "async_publish", AsyncMock())
    monkeypatch.setattr("custom_components.danfoss_ally_cloud.async_register_frontend", AsyncMock())
    return Companion(hass)


async def test_registered_entity_goes_once_the_connected_bridge_has_spoken(
    companion: Companion,
) -> None:
    companion.register()
    await companion.setup()
    assert companion.registered() is not None  # nothing announced yet

    await companion.announce(GROUPED)  # retained by the broker, the bridge itself is offline
    assert companion.registered() is not None
    assert companion.registered("upper") is not None

    await companion.bridge("online")
    assert companion.registered() is None
    assert companion.state("upper") == "21.0"


async def test_offline_bridge_creates_nothing_new_without_a_route(companion: Companion) -> None:
    await companion.setup()
    await companion.announce(GROUPED)
    assert companion.registered() is None
    assert companion.registered("upper") is not None


@pytest.mark.parametrize("keys", [[SETPOINT], [], None])
async def test_bridge_that_does_not_settle_it_removes_nothing(
    companion: Companion, keys: list[str] | None
) -> None:
    """Writes closed, isolated head whose cloud-MQTT link is down, or an older bridge."""
    companion.register()
    await companion.setup()
    await companion.bridge("online")
    await companion.announce(keys)
    assert companion.registered() is not None
    assert companion.state() == "unavailable"


async def test_entity_follows_the_head_out_of_its_room_and_back(companion: Companion) -> None:
    companion.register()
    await companion.setup()
    await companion.bridge("online")
    await companion.announce(GROUPED)
    assert companion.registered() is None

    await companion.announce(ISOLATED)
    assert companion.state() == "5.0"

    # Its link drops for a while, then the bridge goes away: the entity only becomes unavailable.
    await companion.announce([SETPOINT])
    assert companion.state() == "unavailable"
    await companion.bridge("offline")
    await companion.announce(GROUPED)
    assert companion.registered() is not None

    await companion.bridge("online")
    assert companion.registered() is None and companion.state("upper") == "21.0"
    await companion.announce(ISOLATED)
    assert companion.state() == "5.0"


async def test_zigbee2mqtt_head_keeps_both_bounds(companion: Companion) -> None:
    await companion.setup()
    await companion.bridge("online")
    await companion.bridge("online", prefix=Z2M)
    await companion.announce(None, head="z1", prefix=Z2M)
    assert companion.state("lower", "0xz1") == "5.0"
    assert companion.state("upper", "0xz1") == "21.0"
