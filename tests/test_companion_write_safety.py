"""Settings a bridge ignores are unavailable and refused, never published.

Zigbee2MQTT takes the full ``/set`` surface of a head; the cloud bridge only takes the keys it
advertises for it (``danfoss.set_keys``), and only the setpoint when it advertises nothing.
"""

from __future__ import annotations

import pytest
from homeassistant.exceptions import HomeAssistantError

from custom_components.danfoss_ally_cloud.climate import DanfossHeadClimate
from custom_components.danfoss_ally_cloud.number import HEAD_BOUNDS, DanfossHeadBound
from custom_components.danfoss_ally_cloud.switch import SWITCHES, DanfossSwitch

from .common import CLOUD, Z2M, Bridges, announced

Z2M_HEAD = "0x00000000000a0001"
CLOUD_HEAD = "cloud-head"


async def _announce_both(bridges: Bridges) -> None:
    await bridges.online()
    await bridges.push(f"{Z2M}/bridge/devices", [announced(Z2M_HEAD, prefix=Z2M)])
    await bridges.push(f"{CLOUD}/bridge/devices", [announced(CLOUD_HEAD)])
    for topic in (f"{Z2M}/{Z2M_HEAD}", f"{CLOUD}/{CLOUD_HEAD}"):
        await bridges.push(topic, {"local_temperature": 19.0, "occupied_heating_setpoint": 20.0})


async def test_settings_the_cloud_bridge_ignores_are_unavailable_and_refused(
    bridges: Bridges,
) -> None:
    await _announce_both(bridges)
    view = bridges.view

    for switch in SWITCHES:
        native, cloud = (DanfossSwitch(view, dev, switch) for dev in (Z2M_HEAD, CLOUD_HEAD))
        assert native.available is True
        assert native.extra_state_attributes["write_path"] == "mqtt_companion"
        assert cloud.available is False
        assert cloud.extra_state_attributes["write_path"] == "none"
        await cloud.async_turn_on()

    for bound in HEAD_BOUNDS:
        native, cloud = (DanfossHeadBound(view, dev, bound) for dev in (Z2M_HEAD, CLOUD_HEAD))
        assert native.available is True
        assert native.extra_state_attributes["write_path"] == "mqtt_companion"
        assert cloud.available is False
        assert cloud.extra_state_attributes["write_path"] == "none"
        with pytest.raises(HomeAssistantError):
            await cloud.async_set_native_value(22.0)

    native, cloud = (DanfossHeadClimate(view, dev) for dev in (Z2M_HEAD, CLOUD_HEAD))
    assert native.extra_state_attributes["write_path"] == "mqtt_companion"
    assert cloud.extra_state_attributes["write_path"] == "none"
    assert cloud.extra_state_attributes["mqtt_bridge"] == CLOUD
    with pytest.raises(HomeAssistantError, match="Read-only"):
        await cloud.async_set_temperature(temperature=21.0)
    assert bridges.sent() == []


async def test_head_moved_to_zigbee2mqtt_takes_every_setting(bridges: Bridges) -> None:
    await _announce_both(bridges)
    companion = bridges.companion
    assert companion.is_cloud_bridge_device(CLOUD_HEAD) is True
    assert companion.supports_device_set(CLOUD_HEAD, "occupied_heating_setpoint") is True
    assert companion.supports_device_set(CLOUD_HEAD, "keypad_lockout") is False
    assert companion.supports_device_set("unknown", "occupied_heating_setpoint") is False

    await bridges.push(f"{Z2M}/bridge/devices", [announced(CLOUD_HEAD, prefix=Z2M)])
    assert companion.is_cloud_bridge_device(CLOUD_HEAD) is False
    assert companion.supports_device_set(CLOUD_HEAD, "keypad_lockout") is True


async def test_cloud_bridge_opens_and_closes_the_settings_it_advertises(bridges: Bridges) -> None:
    supports = bridges.companion.supports_device_set

    async def advertise(*keys: str) -> None:
        await bridges.push(f"{CLOUD}/bridge/devices", [announced(CLOUD_HEAD, set_keys=list(keys))])

    await advertise("keypad_lockout", "occupied_heating_setpoint", "window_open_feature")
    assert supports(CLOUD_HEAD, "keypad_lockout") is True
    assert supports(CLOUD_HEAD, "window_open_feature") is True
    assert supports(CLOUD_HEAD, "min_heat_setpoint_limit") is False

    # Closed again (its channel is down): refused at once.
    await advertise("occupied_heating_setpoint")
    assert supports(CLOUD_HEAD, "keypad_lockout") is False
    assert supports(CLOUD_HEAD, "occupied_heating_setpoint") is True
    # Gone from the bridge: nothing is left.
    await bridges.push(f"{CLOUD}/bridge/devices", [])
    assert supports(CLOUD_HEAD, "occupied_heating_setpoint") is False


async def test_setting_of_a_grouped_cloud_head_says_it_is_the_room_s(bridges: Bridges) -> None:
    """The cloud bridge writes it on the room: the switch and the bounds must say so."""
    await bridges.online(CLOUD)
    keys = ["keypad_lockout", "max_heat_setpoint_limit", "occupied_heating_setpoint"]
    heads = ("grouped-1", "grouped-2", "alone")
    await bridges.push(f"{CLOUD}/bridge/devices", [announced(h, set_keys=keys) for h in heads])
    await bridges.push(
        f"{CLOUD}/bridge/rooms",
        [{"group_id": "g1", "name": "Room 1", "home_id": "h1", "members": list(heads[:2])}],
    )
    upper = next(d for d in HEAD_BOUNDS if d.bound == "upper")
    lock = next(d for d in SWITCHES if d.key == "child_lock")
    for entity, description in ((DanfossHeadBound, upper), (DanfossSwitch, lock)):
        grouped = entity(bridges.view, "grouped-1", description).extra_state_attributes
        assert grouped["write_path"] == "mqtt_companion"
        assert grouped["write_scope"] == "room" and grouped["room_head_count"] == 2
        alone = entity(bridges.view, "alone", description).extra_state_attributes
        assert alone["write_scope"] == "head" and "room_head_count" not in alone
        assert alone["mqtt_bridge"] == CLOUD
