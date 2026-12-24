"""``reading_entities`` of a room's heads (contract §3.3). Synthetic data only."""

from __future__ import annotations

import json
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er

from custom_components.danfoss_ally_cloud import operations as ops
from custom_components.danfoss_ally_cloud.companion_adapter import build_companion_store
from custom_components.danfoss_ally_cloud.companion_rooms import CompanionRoomManager
from custom_components.danfoss_ally_cloud.const import DOMAIN
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator


def _heads(hass: HomeAssistant) -> dict[str, dict]:
    comp = MqttCompanionCoordinator(hass, ("zigbee2mqtt", "danfoss2mqtt", "danfoss_rooms"))

    def push(topic: str, payload: Any) -> None:
        comp.process_mqtt_message(topic, json.dumps(payload))

    for prefix, address, name in (
        ("zigbee2mqtt", "0xAA", "Salle 1 #1"),
        ("danfoss2mqtt", "devB", "Salle 2 #1"),
    ):
        definition = {"vendor": "Danfoss", "model": "014G2461"}
        device: dict[str, Any] = {
            "ieee_address": address,
            "friendly_name": name,
            "definition": definition,
        }
        if prefix == "danfoss2mqtt":
            device["danfoss"] = {"set_keys": []}
        push(f"{prefix}/bridge/devices", [device])
        push(f"{prefix}/{name}", {"local_temperature": 19.0, "pi_heating_demand": 12})
    push(
        "danfoss2mqtt/bridge/rooms",
        [{"group_id": "g2", "name": "Salle 2", "members": ["devB"]}],
    )
    push(
        "danfoss_rooms/bridge/rooms",
        [{"group_id": "salle_1", "name": "Salle 1", "members": ["0xAA"]}],
    )
    store = build_companion_store(comp, CompanionRoomManager(comp))
    return {h["device_id"]: h for r in ops.rooms_payload(store)["rooms"] for h in r["heads"]}


async def test_z2m_readings_are_found_whatever_their_entity_id(hass: HomeAssistant) -> None:
    registry = er.async_get(hass)
    for domain, unique_id, object_id in (
        ("sensor", "0xAA_local_temperature_zigbee2mqtt", "salle_1_1_temperature_2"),
        ("sensor", "0xAA_pi_heating_demand_zigbee2mqtt", "vanne_renommee"),
        ("sensor", "0xAA_battery_low_zigbee2mqtt", "salle_1_1_battery"),  # another property
        ("binary_sensor", "0xAA_heat_required_zigbee2mqtt", "salle_1_1_heat_required_2"),
        ("sensor", "devB_pi_heating_demand_danfoss2mqtt", "salle_2_1_valve"),
    ):
        registry.async_get_or_create(domain, "mqtt", unique_id, suggested_object_id=object_id)
    heads = _heads(hass)
    assert heads["0xAA"]["reading_entities"] == {
        "temperature": "sensor.salle_1_1_temperature_2",
        "valve_opening": "sensor.vanne_renommee",
        "heat_required": "binary_sensor.salle_1_1_heat_required_2",
    }
    assert "reading_entities" not in heads["devB"]  # it has this integration's own sensors


async def test_own_valve_sensor_replaces_the_zigbee2mqtt_one(hass: HomeAssistant) -> None:
    registry = er.async_get(hass)
    registry.async_get_or_create("sensor", "mqtt", "0xAA_pi_heating_demand_zigbee2mqtt")
    registry.async_get_or_create("sensor", "mqtt", "0xAA_battery_zigbee2mqtt")
    own = registry.async_get_or_create("sensor", DOMAIN, "0xAA_valve_opening")
    assert set(_heads(hass)["0xAA"]["reading_entities"]) == {"battery"}
    # Disabled by the user: Zigbee2MQTT's is given again.
    registry.async_update_entity(own.entity_id, disabled_by=er.RegistryEntryDisabler.USER)
    assert set(_heads(hass)["0xAA"]["reading_entities"]) == {"battery", "valve_opening"}


async def test_no_field_without_registered_reading(hass: HomeAssistant) -> None:
    assert "reading_entities" not in _heads(hass)["0xAA"]
