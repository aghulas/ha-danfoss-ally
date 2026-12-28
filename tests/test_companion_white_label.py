"""Ally heads sold as Popp or Hive: shown by the Companion, never written. Synthetic data only."""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from pydanfoss_cloud import DanfossDevice

from custom_components.danfoss_ally_cloud import climate, number, switch
from custom_components.danfoss_ally_cloud.climate import DanfossHeadClimate, DanfossRoomClimate
from custom_components.danfoss_ally_cloud.companion_adapter import build_companion_store
from custom_components.danfoss_ally_cloud.companion_rooms import (
    CompanionRoomConfig,
    CompanionRoomManager,
    UnsupportedCompanionWriteError,
)
from custom_components.danfoss_ally_cloud.const import DATA_COORDINATOR, DOMAIN
from custom_components.danfoss_ally_cloud.mqtt_companion import (
    MqttCompanionCoordinator,
    ReadOnlyHeadError,
)
from custom_components.danfoss_ally_cloud.services import async_register_services

ALLY = "0x00000000000a0001"
ALLY_2 = "0x00000000000a0002"
POPP = "0x00000000000b0001"
HIVE = "0x00000000000c0001"
MODELS = {
    ALLY: ("Danfoss", "014G2461", "eTRV0103"),
    ALLY_2: ("Danfoss", "014G2461", "eTRV0103"),
    POPP: ("Popp", "701721", "eT093WRO"),
    HIVE: ("Hive", "UK7004240", "TRV001"),
}


@pytest.fixture
def pub(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    mock = AsyncMock()
    monkeypatch.setattr(mqtt_mod, "async_publish", mock)
    return mock


def _store(hass: HomeAssistant) -> dict:
    comp = MqttCompanionCoordinator(hass, ("zigbee2mqtt",))
    comp.process_mqtt_message(
        "zigbee2mqtt/bridge/devices",
        json.dumps(
            [
                {
                    "ieee_address": ieee,
                    "friendly_name": ieee[-5:],
                    "model_id": model_id,
                    "definition": {"vendor": vendor, "model": model, "description": "Head"},
                }
                for ieee, (vendor, model, model_id) in MODELS.items()
            ]
        ),
    )
    for ieee in MODELS:
        comp.process_mqtt_message(f"zigbee2mqtt/{ieee[-5:]}/availability", '{"state": "online"}')
        comp.process_mqtt_message(
            f"zigbee2mqtt/{ieee[-5:]}",
            json.dumps(
                {
                    "local_temperature": 19.0,
                    "occupied_heating_setpoint": 20.0,
                    "load_balancing_enable": True,
                    "load_estimate": 500,
                }
            ),
        )
    store = build_companion_store(comp, CompanionRoomManager(comp))
    hass.data.setdefault(DOMAIN, {})["entry"] = store
    return store


def _room(store: dict, *heads: str) -> CompanionRoomManager:
    mgr = store["room_manager"]
    mgr.add_virtual_room(CompanionRoomConfig(room_id="r1", name="Room", head_ids=list(heads)))
    return mgr


@pytest.mark.parametrize(("ieee", "ceiling"), [(POPP, 35.0), (HIVE, 32.0)])
async def test_head_is_shown_and_refuses_a_setpoint(
    hass: HomeAssistant, pub: AsyncMock, ieee: str, ceiling: float
) -> None:
    head = DanfossHeadClimate(_store(hass)[DATA_COORDINATOR], ieee)
    assert (head.current_temperature, head.target_temperature) == (19.0, 20.0)
    assert head.max_temp == ceiling
    assert head.extra_state_attributes["write_path"] == "none"
    assert head.device_info["manufacturer"] == MODELS[ieee][0]
    assert head.device_info["model"] == MODELS[ieee][1]
    with pytest.raises(HomeAssistantError, match="Read-only"):
        await head.async_set_temperature(temperature=21.0)
    pub.assert_not_awaited()


async def test_danfoss_head_does_not_change(hass: HomeAssistant, pub: AsyncMock) -> None:
    head = DanfossHeadClimate(_store(hass)[DATA_COORDINATOR], ALLY)
    assert head.max_temp == 35.0
    assert head.extra_state_attributes["write_path"] == "mqtt_companion"
    assert head.device_info["manufacturer"] == "Danfoss"
    await head.async_set_temperature(temperature=21.0)
    assert pub.await_args.args[1] == f"zigbee2mqtt/{ALLY[-5:]}/set"


async def test_no_setting_entity_for_a_white_label_head(hass: HomeAssistant) -> None:
    _store(hass)
    entry = SimpleNamespace(entry_id="entry", options={}, async_on_unload=lambda _cb: None)
    made: dict[str, set[str]] = {}
    for platform in (climate, switch, number):
        added: list = []
        await platform.async_setup_entry(hass, entry, added.extend)
        made[platform.__name__.rsplit(".", 1)[1]] = {e.unique_id for e in added}
    assert made["climate"] == {ALLY, ALLY_2, POPP, HIVE}
    for name in ("switch", "number"):
        assert made[name]
        assert all(uid.startswith((ALLY, ALLY_2)) for uid in made[name])


@pytest.mark.parametrize("ieee", [POPP, HIVE])
async def test_every_set_is_refused_at_the_sender(
    hass: HomeAssistant, pub: AsyncMock, ieee: str
) -> None:
    comp = _store(hass)["companion"]
    assert not comp.supports_device_set(ieee, "occupied_heating_setpoint")
    with pytest.raises(ReadOnlyHeadError):
        await comp.async_send_device_set(ieee, setpoint=21.0)
    with pytest.raises(ReadOnlyHeadError):
        await comp.async_send_raw_device_set(ieee, {"child_lock": "LOCK"})
    pub.assert_not_awaited()


async def test_room_holding_one_sends_nothing(hass: HomeAssistant, pub: AsyncMock) -> None:
    store = _store(hass)
    mgr = _room(store, ALLY, POPP)
    with pytest.raises(HomeAssistantError, match="nothing was sent"):
        await DanfossRoomClimate(store[DATA_COORDINATOR], "r1").async_set_temperature(
            temperature=21.0
        )
    with pytest.raises(UnsupportedCompanionWriteError):
        await mgr.async_set_room_schedule("r1", {"mon": [{"start": "08:00", "end": "17:00"}]})
    pub.assert_not_awaited()


async def test_no_load_mean_in_a_room_holding_one(hass: HomeAssistant, pub: AsyncMock) -> None:
    """A mean without the read-only head's load would mislead the Danfoss heads: none is sent."""
    mgr = _room(_store(hass), ALLY, ALLY_2, POPP)
    mgr.feed_load_mean = True
    assert (await mgr.async_sync_telemetry())["load_mean_writes"] == 0
    pub.assert_not_awaited()
    mgr = _room(_store(hass), ALLY, ALLY_2)
    mgr.feed_load_mean = True
    assert (await mgr.async_sync_telemetry())["load_mean_writes"] == 2


async def test_external_sensor_feed_skips_it(hass: HomeAssistant, pub: AsyncMock) -> None:
    store = _store(hass)
    mgr = _room(store, ALLY, POPP)
    store["companion"].data["s1"] = DanfossDevice(
        "s1", "Sensor", "sensor", online=True, temperature=20.5
    )
    mgr.virtual_rooms["r1"].sensor_id = "s1"
    mgr.feed_external_sensor = True
    await mgr.async_sync_telemetry()
    assert [call.args[1] for call in pub.await_args_list] == [f"zigbee2mqtt/{ALLY[-5:]}/set"]


async def test_set_room_service_refuses_it(hass: HomeAssistant, pub: AsyncMock) -> None:
    store = _store(hass)
    async_register_services(hass)
    with pytest.raises(ServiceValidationError, match="read-only"):
        await hass.services.async_call(
            DOMAIN,
            "companion_set_room",
            {"room_id": "r2", "name": "Room", "head_ids": [ALLY, HIVE]},
            blocking=True,
            return_response=True,
        )
    assert "r2" not in store["room_manager"].virtual_rooms
    pub.assert_not_awaited()
