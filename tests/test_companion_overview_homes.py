"""Homes of the panel overview when a room coordinator runs beside ``danfoss2mqtt``.

The coordinator's rooms show under their recorded home, its holidays are not homes, and its boiler
relay follows its rooms. Synthetic data only.
"""

from __future__ import annotations

import json
from typing import Any

from homeassistant.core import HomeAssistant

from custom_components.danfoss_ally_cloud import operations as ops
from custom_components.danfoss_ally_cloud.companion_adapter import build_companion_store
from custom_components.danfoss_ally_cloud.companion_rooms import CompanionRoomManager
from custom_components.danfoss_ally_cloud.const import DATA_COORDINATOR
from custom_components.danfoss_ally_cloud.entity import home_holidays
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator


def _device(address: str, name: str, model: str) -> dict[str, Any]:
    return {
        "ieee_address": address,
        "friendly_name": name,
        "definition": {"vendor": "Danfoss", "model": model},
    }


def _store(hass: HomeAssistant, home_id: str | None, home_name: str | None = None) -> dict:
    comp = MqttCompanionCoordinator(hass, ("zigbee2mqtt", "danfoss2mqtt", "danfoss_rooms"))

    def push(topic: str, payload: Any) -> None:
        comp.process_mqtt_message(topic, json.dumps(payload))

    push(
        "zigbee2mqtt/bridge/devices",
        [
            _device("0xAA", "Salle 1 #1", "014G2461"),
            _device("0xRE", "Relais Test", "014G2479"),
        ],
    )
    push("zigbee2mqtt/Salle 1 #1", {"local_temperature": 19.0, "occupied_heating_setpoint": 20})
    push("zigbee2mqtt/Relais Test", {"state": "OFF"})
    push(
        "danfoss2mqtt/bridge/holidays",
        {
            "home-1": {"gid": "home-1", "name": "Batiment 1", "active": False},
            "home-2": {"gid": "home-2", "name": "Batiment 2", "active": True},
        },
    )
    push(
        "danfoss_rooms/bridge/rooms",
        [
            {
                "group_id": "salle_1",
                "name": "Salle 1",
                "home_id": home_id,
                "home_name": home_name,
                "members": ["0xAA"],
            }
        ],
    )
    push(
        "danfoss_rooms/bridge/holidays",
        {
            "vacances-1": {
                "name": "Vacances salle 1",
                "active": True,
                "applied_rooms": ["salle_1"],
                "detail": {"rooms": ["salle_1"]},
            }
        },
    )
    push(
        "danfoss_rooms/bridge/relays",
        {
            "mode": "shadow",
            "relays": {
                "Relais Test": {
                    "name": "Relais Test",
                    "reported": "OFF",
                    "rooms": [{"room_id": "salle_1", "name": "Salle 1", "linked": True}],
                }
            },
        },
    )
    return build_companion_store(comp, CompanionRoomManager(comp))


def _homes(store: dict) -> dict[str, dict]:
    return {h["gid"]: h for h in ops.overview_payload(store)["homes"]}


async def test_coordinator_room_and_relay_show_in_their_home(hass: HomeAssistant) -> None:
    homes = _homes(_store(hass, "home-2"))
    assert set(homes) == {"home-1", "home-2"}  # neither "default" nor the holiday
    assert homes["home-2"]["name"] == "Batiment 2"
    assert [r["name"] for r in homes["home-2"]["rooms"]] == ["Salle 1"]
    assert [r["name"] for r in homes["home-2"]["relays"]] == ["Relais Test"]
    assert homes["home-1"]["rooms"] == homes["home-1"]["relays"] == []


async def test_room_without_home_stays_visible(hass: HomeAssistant) -> None:
    homes = _homes(_store(hass, None))
    assert set(homes) == {"default", "home-1", "home-2"}
    assert [r["name"] for r in homes["default"]["rooms"]] == ["Salle 1"]


async def test_coordinator_holidays_are_not_home_holidays(hass: HomeAssistant) -> None:
    store = _store(hass, "home-2")
    coordinator = store[DATA_COORDINATOR]
    assert set(home_holidays(coordinator)) == {"home-1", "home-2"}
    # Still readable by the holiday command.
    gids = {h["gid"] for h in ops.holidays_payload(store)["holidays"]}
    assert "vacances-1" in gids


async def test_home_gone_from_the_account_is_named_by_its_rooms(hass: HomeAssistant) -> None:
    assert _homes(_store(hass, "home-3", "Batiment 3"))["home-3"]["name"] == "Batiment 3"
    # An older coordinator gives no name.
    assert _homes(_store(hass, "home-3"))["home-3"]["name"] == "Home home-3"


async def test_account_name_wins_over_the_rooms(hass: HomeAssistant) -> None:
    assert _homes(_store(hass, "home-2", "Autre nom"))["home-2"]["name"] == "Batiment 2"


def _holiday_store(
    hass: HomeAssistant, modes: dict[str, str], ends: dict[str, str], active: bool = True
) -> dict:
    """Home "home-3", unknown to the account, whose rooms are held by a room coordinator."""
    comp = MqttCompanionCoordinator(hass, ("zigbee2mqtt", "danfoss_rooms"))

    def push(topic: str, payload: Any) -> None:
        comp.process_mqtt_message(topic, json.dumps(payload))

    push("zigbee2mqtt/bridge/devices", [_device(f"0x{r}", f"Tete {r}", "014G2461") for r in modes])
    for room in modes:
        push(f"zigbee2mqtt/Tete {room}", {"local_temperature": 12.0})
    push(
        "danfoss_rooms/bridge/rooms",
        [
            {
                "group_id": room,
                "name": room,
                "home_id": "home-3",
                "members": [f"0x{room}"],
                "desired": {"mode": mode},
            }
            for room, mode in modes.items()
        ],
    )
    push(
        "danfoss_rooms/bridge/holidays",
        {
            f"vacances-{room}": {
                "name": room,
                "active": active,
                "applied_rooms": [room],
                "detail": {"end": end},
            }
            for room, end in ends.items()
        },
    )
    return build_companion_store(comp, CompanionRoomManager(comp))


def _holiday(store: dict, gid: str = "home-3") -> tuple:
    home = _homes(store)[gid]
    return home["holiday_active"], home["holiday_rooms"], home["holiday_end"]


async def test_home_holiday_from_the_coordinator_rooms(hass: HomeAssistant) -> None:
    await hass.config.async_set_time_zone("Europe/Paris")
    both = {"a": "holiday", "b": "holiday"}
    # The coordinator's two ways to write the same end.
    ends = {"a": "2027-01-03T00:00:00+01:00", "b": "2027-01-03T00:00"}
    active, count, end = _holiday(_holiday_store(hass, both, ends))
    assert (active, count, end) == (True, 2, "2027-01-03T00:00:00+01:00")
    # Different ends: none is shown.
    assert _holiday(_holiday_store(hass, both, {**ends, "b": "2027-01-04T00:00"})) == (
        True,
        2,
        None,
    )
    # A room that left the holiday on its own, or whose holiday has not started, is not counted.
    left = _holiday(_holiday_store(hass, {"a": "holiday", "b": "manual"}, ends))
    assert left == (True, 1, "2027-01-03T00:00:00+01:00")
    assert _holiday(_holiday_store(hass, both, ends, active=False)) == (False, None, None)


async def test_home_holiday_with_an_unreadable_end(hass: HomeAssistant) -> None:
    assert _holiday(_holiday_store(hass, {"a": "holiday"}, {"a": "?"})) == (True, 1, None)


async def test_home_holiday_from_the_account_covers_the_home(hass: HomeAssistant) -> None:
    await hass.config.async_set_time_zone("Europe/Paris")
    store = _store(hass, "home-2")
    assert _holiday(store, "home-2") == (True, None, None)
    assert _holiday(store, "home-1") == (False, None, None)
    store["companion"].process_mqtt_message(
        "danfoss2mqtt/bridge/holidays",
        json.dumps(
            {
                "home-2": {
                    "name": "Batiment 2",
                    "active": True,
                    "detail": {"endDate": "20270103", "endTime": "00:00"},
                }
            }
        ),
    )
    assert _holiday(store, "home-2") == (True, None, "2027-01-03T00:00:00+01:00")
