"""Checks made on a value before it is written. Synthetic data only."""

import pytest
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import entity_registry as er
from pydanfoss_cloud import (
    CloudWriteError,
    encode_setpoint,
    write_allowed,
    writes,
)

from custom_components.danfoss_ally_cloud.const import DOMAIN

from .common import CLOUD, Bridges, announced, head


def test_write_allowed_on_verified_products_only():
    assert write_allowed(head(product_id="03wvrwpv")) is True
    assert write_allowed(head(product_id="other")) is False
    assert write_allowed(head(product_id=None)) is False


def test_encode_setpoint_rounding_and_bounds():
    assert encode_setpoint(21.0, 5.0, 35.0) == 210
    assert encode_setpoint(21.2, 5.0, 35.0) == 210  # rounded to the 0.5 step
    assert encode_setpoint(21.3, 5.0, 35.0) == 215
    with pytest.raises(CloudWriteError):
        encode_setpoint(40.0, 5.0, 35.0)
    with pytest.raises(CloudWriteError):
        encode_setpoint("warm", 5.0, 35.0)


async def test_child_lock_of_a_grouped_cloud_head_is_a_room_setting(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    """The cloud bridge writes it on the room: the scope says so. A head whose bridge does not
    advertise the key has no switch to use, and nothing is sent for it."""
    await bridges.online()
    await bridges.push(
        f"{CLOUD}/bridge/devices",
        [
            *(announced(h, set_keys=["keypad_lockout"]) for h in ("h1", "h2")),
            announced("solo", set_keys=[]),
        ],
    )
    for head_id in ("h1", "h2", "solo"):
        await bridges.push(f"{CLOUD}/{head_id}", {"keypad_lockout": "unlock"})
    await bridges.push(
        f"{CLOUD}/bridge/rooms", [{"group_id": "r1", "name": "Room 1", "members": ["h1", "h2"]}]
    )

    def _switch(head_id: str) -> State:
        entity_id = er.async_get(hass).async_get_entity_id(
            "switch", DOMAIN, f"{head_id}_child_lock"
        )
        assert entity_id is not None
        state = hass.states.get(entity_id)
        assert state is not None
        return state

    attrs = _switch("h1").attributes
    assert (attrs["write_path"], attrs["mqtt_bridge"]) == ("mqtt_companion", CLOUD)
    assert (attrs["write_scope"], attrs["room_head_count"]) == ("room", 2)
    assert _switch("solo").state == "unavailable"

    for service in ("turn_on", "turn_off"):
        for head_id in ("h1", "solo"):
            await hass.services.async_call(
                "switch", service, {"entity_id": _switch(head_id).entity_id}, blocking=True
            )
    assert bridges.sent() == [
        (f"{CLOUD}/h1/set", {"keypad_lockout": "lock"}),
        (f"{CLOUD}/h1/set", {"keypad_lockout": "unlock"}),
    ]


# --- what the cloud bridge may publish on a head (``pydanfoss_cloud.writes``) -------------------


def test_mqtt_dp_open_only_for_proven_or_supervised_candidates():
    assert writes.MQTT_WRITE_DPS.isdisjoint(writes.MQTT_CANDIDATE_DPS)
    for dp in writes.MQTT_WRITE_DPS:
        assert writes.mqtt_dp_open(dp) is True
    for dp in writes.MQTT_CANDIDATE_DPS:
        assert writes.mqtt_dp_open(dp) is False  # closed by default
        assert writes.mqtt_dp_open(dp, frozenset({dp})) is True
    # Neither proven nor candidate: never open, whatever is listed.
    assert writes.mqtt_dp_open(2, frozenset({2})) is False


def test_mqtt_write_value_messages_and_types():
    assert writes.mqtt_write_value(30, True) is True
    assert writes.mqtt_write_value(116, False) is False  # proven since 2026-11-19
    assert writes.mqtt_write_value(1, True, frozenset({1})) is True
    with pytest.raises(CloudWriteError, match="supervised first write"):
        writes.mqtt_write_value(1, True)  # a candidate, closed by default
    with pytest.raises(CloudWriteError, match="not enabled"):
        writes.mqtt_write_value(2, "manual", frozenset({2}))
    with pytest.raises(CloudWriteError, match="boolean"):
        writes.mqtt_write_value(116, "true")


def test_mqtt_proven_and_candidate_sets():
    """The sets as established on real hardware: a DP moves from candidate to proven only after
    its own supervised write (docs/guides/first-write.md)."""
    assert sorted(writes.MQTT_WRITE_DPS) == [16, 18, 27, 30, 116, 118, 119, 120]
    assert sorted(writes.MQTT_CANDIDATE_DPS) == [1, 101, 133]


def test_mqtt_write_value_tenths_range_and_step():
    # Bounds and setpoints are proven: no trial needed.
    assert writes.mqtt_write_value(18, 345) == 345
    assert writes.mqtt_write_value(27, 50) == 50
    assert writes.mqtt_write_value(120, 55) == 55
    for dp, bad in ((18, 195), (18, 355), (27, 45), (27, 205), (120, 45), (18, 301)):
        with pytest.raises(CloudWriteError, match="out of range"):
            writes.mqtt_write_value(dp, bad)
    for bad in (30.0, "300", True):
        with pytest.raises(CloudWriteError, match="integer"):
            writes.mqtt_write_value(18, bad)
    # Comfort (118 with 16) and setback (119), proven on 2026-11-19/20, follow the same rule.
    assert writes.mqtt_write_value(118, 205) == 205
    assert writes.mqtt_write_value(16, 205) == 205
    assert writes.mqtt_write_value(119, 170) == 170
    for dp in (118, 16, 119):
        with pytest.raises(CloudWriteError, match="out of range"):
            writes.mqtt_write_value(dp, 45)
        with pytest.raises(CloudWriteError, match="out of range"):
            writes.mqtt_write_value(dp, 172)
