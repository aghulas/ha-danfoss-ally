"""Danfoss devices we do not know: the Companion makes nothing of them. Synthetic data only."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest
from homeassistant.core import HomeAssistant

from custom_components.danfoss_ally_cloud import climate, number, sensor, switch
from custom_components.danfoss_ally_cloud.companion_adapter import build_companion_store
from custom_components.danfoss_ally_cloud.companion_rooms import CompanionRoomManager
from custom_components.danfoss_ally_cloud.const import DOMAIN
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator

ALLY = "0x00000000000a0001"
OTHER = "0x00000000000d0001"


def _entry(ieee: str, model: str, model_id: str, description: str) -> dict:
    return {
        "ieee_address": ieee,
        "friendly_name": ieee[-5:],
        "manufacturer": "Danfoss",
        "model_id": model_id,
        "definition": {"vendor": "Danfoss", "model": model, "description": description},
    }


@pytest.mark.parametrize(
    ("model", "model_id", "description"),
    [
        ("Icon", "0x0200", "Icon Main Controller with Zigbee Module, Room Thermostat"),
        ("Icon2", "0x0210", "Icon2 Main Controller, Room Thermostat or Sensor"),
        ("NEW01", "NEW01", "Automatically generated definition"),
    ],
)
async def test_unknown_danfoss_device_gets_no_entity(
    hass: HomeAssistant, model: str, model_id: str, description: str
) -> None:
    comp = MqttCompanionCoordinator(hass, ("zigbee2mqtt",))
    entries = [
        _entry(ALLY, "014G2461", "eTRV0103", "Ally thermostat"),
        _entry(OTHER, model, model_id, description),
    ]
    comp.process_mqtt_message("zigbee2mqtt/bridge/devices", json.dumps(entries))
    for ieee in (ALLY, OTHER):
        payload = {"local_temperature": 19.0, "temperature": 19.0, "battery": 80}
        comp.process_mqtt_message(f"zigbee2mqtt/{ieee[-5:]}", json.dumps(payload))
    assert set(comp.data) == {ALLY}
    assert not comp.supports_device_set(OTHER, "occupied_heating_setpoint")

    store = build_companion_store(comp, CompanionRoomManager(comp))
    hass.data.setdefault(DOMAIN, {})["entry"] = store
    entry = SimpleNamespace(entry_id="entry", options={}, async_on_unload=lambda _cb: None)
    for platform in (climate, sensor, switch, number):
        added: list = []
        await platform.async_setup_entry(hass, entry, added.extend)
        ids = {str(e.unique_id) for e in added}
        assert any(ALLY in uid for uid in ids), platform.__name__
        assert not any(OTHER in uid for uid in ids), platform.__name__
