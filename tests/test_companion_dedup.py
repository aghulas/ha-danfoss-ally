"""An inbound MQTT payload identical to the last one on the same topic is dropped.

A bridge may republish its retained topics many times a minute with the same content (the room
coordinator did ~95 times a minute on 2026-12-21). Each one used to be decoded and to refresh every
Companion entity on the event loop. Now only a payload that differs from the last one seen on its
topic is processed; the first one after a subscription always is. Synthetic data only.
"""

from __future__ import annotations

import inspect
import json
import re
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.core import HomeAssistant
from pydanfoss_cloud import DanfossDevice, encode_z2m_descriptor

from custom_components.danfoss_ally_cloud.binary_sensor import DanfossBridgeConnectivity
from custom_components.danfoss_ally_cloud.mqtt_companion import MqttCompanionCoordinator

PREFIX = "danfoss_rooms"
ROOMS = json.dumps([{"group_id": "g-1", "name": "Room One", "setpoint": 20.0}])


def _sensor(dev_id: str, name: str) -> DanfossDevice:
    return DanfossDevice(
        id=dev_id, name=name, category="sensor", product_id="mxzo5rhf", online=True
    )


def _devices(*devs: DanfossDevice) -> str:
    return json.dumps([encode_z2m_descriptor(d) for d in devs])


def _counted(comp: MqttCompanionCoordinator) -> list[int]:
    calls = [0]

    def _listener() -> None:
        calls[0] += 1

    comp.async_add_listener(_listener)
    return calls


async def test_identical_bridge_payload_is_dropped(hass: HomeAssistant) -> None:
    comp = MqttCompanionCoordinator(hass, (PREFIX,))
    calls = _counted(comp)
    topics = {
        "bridge/rooms": ROOMS,
        "bridge/holidays": json.dumps({"g-1": {"start": 1, "end": 2}}),
        "bridge/heat_demand": json.dumps({"rooms": {"g-1": True}}),
        "bridge/state": "online",
    }
    for suffix, payload in topics.items():
        for _ in range(5):
            comp.process_mqtt_message(f"{PREFIX}/{suffix}", payload)
    assert calls[0] == len(topics)
    assert "g-1" in comp.native_rooms
    assert comp.bridge_online[PREFIX] is True

    # A change is processed, and going back to an earlier payload is a change too.
    other = json.dumps([{"group_id": "g-2", "name": "Room Two"}])
    comp.process_mqtt_message(f"{PREFIX}/bridge/rooms", other)
    assert set(comp.native_rooms) == {"g-2"}
    comp.process_mqtt_message(f"{PREFIX}/bridge/rooms", ROOMS)
    assert set(comp.native_rooms) == {"g-1"}
    assert calls[0] == len(topics) + 2


async def test_same_payload_on_other_topic_or_prefix_is_processed(hass: HomeAssistant) -> None:
    comp = MqttCompanionCoordinator(hass, (PREFIX, "danfoss2mqtt"))
    comp.process_mqtt_message(f"{PREFIX}/bridge/rooms", ROOMS)
    comp.process_mqtt_message("danfoss2mqtt/bridge/rooms", ROOMS)
    assert set(comp.native_rooms_by_prefix) == {PREFIX, "danfoss2mqtt"}


async def test_device_state_and_availability_stay_right(hass: HomeAssistant) -> None:
    comp = MqttCompanionCoordinator(hass, ("danfoss2mqtt",))
    comp.process_mqtt_message("danfoss2mqtt/bridge/devices", _devices(_sensor("s-1", "X-0 S")))
    calls = _counted(comp)

    state = json.dumps({"temperature": 16.5})
    for _ in range(3):
        comp.process_mqtt_message("danfoss2mqtt/X-0 S", state)
    assert comp.data["s-1"].temperature == 16.5
    assert calls[0] == 1

    for payload in ("offline", "offline", "online", "online", "offline"):
        comp.process_mqtt_message("danfoss2mqtt/X-0 S/availability", payload)
    assert comp.data["s-1"].online is False
    assert calls[0] == 1 + 3


async def test_recreated_device_gets_its_repeated_state(hass: HomeAssistant) -> None:
    """A device dropped then declared again starts from its descriptor: replay its state."""
    comp = MqttCompanionCoordinator(hass, ("danfoss2mqtt",))
    declared = _devices(_sensor("s-1", "X-0 S"))
    state = json.dumps({"temperature": 18.0})
    comp.process_mqtt_message("danfoss2mqtt/bridge/devices", declared)
    comp.process_mqtt_message("danfoss2mqtt/X-0 S", state)
    comp.process_mqtt_message("danfoss2mqtt/X-0 S/availability", "offline")

    comp.process_mqtt_message("danfoss2mqtt/bridge/devices", "[]")
    assert "s-1" not in comp.data
    comp.process_mqtt_message("danfoss2mqtt/bridge/devices", declared)
    assert comp.data["s-1"].temperature is None
    assert comp.data["s-1"].online is True

    comp.process_mqtt_message("danfoss2mqtt/X-0 S", state)
    comp.process_mqtt_message("danfoss2mqtt/X-0 S/availability", "offline")
    assert comp.data["s-1"].temperature == 18.0
    assert comp.data["s-1"].online is False


async def test_identical_device_list_does_not_refresh(hass: HomeAssistant) -> None:
    comp = MqttCompanionCoordinator(hass, ("danfoss2mqtt",))
    calls = _counted(comp)
    declared = _devices(_sensor("s-1", "X-0 S"))
    comp.process_mqtt_message("danfoss2mqtt/bridge/devices", declared)
    comp.process_mqtt_message("danfoss2mqtt/X-0 S", json.dumps({"temperature": 18.0}))
    comp.process_mqtt_message("danfoss2mqtt/bridge/devices", declared)
    assert calls[0] == 2
    # The unchanged list kept the device's per-topic memory: its repeated state is still dropped.
    comp.process_mqtt_message("danfoss2mqtt/X-0 S", json.dumps({"temperature": 18.0}))
    assert calls[0] == 2


async def test_bridge_responses_are_never_dropped(hass: HomeAssistant) -> None:
    comp = MqttCompanionCoordinator(hass, (PREFIX,))
    loop = hass.loop
    resp = json.dumps({"transaction": "tx-1", "status": "ok"})
    first: Any = loop.create_future()
    comp._pending_requests["tx-1"] = first
    comp.process_mqtt_message(f"{PREFIX}/bridge/response/room/set", resp)
    assert first.result()["status"] == "ok"

    second: Any = loop.create_future()
    comp._pending_requests["tx-1"] = second
    comp.process_mqtt_message(f"{PREFIX}/bridge/response/room/set", resp)
    assert second.done()


async def test_resubscription_processes_the_first_message_again(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(mqtt_mod, "async_wait_for_mqtt_client", AsyncMock(return_value=True))
    monkeypatch.setattr(mqtt_mod, "async_subscribe", AsyncMock(return_value=lambda: None))
    comp = MqttCompanionCoordinator(hass, ("danfoss2mqtt",))
    state = json.dumps({"temperature": 18.0})

    await comp.async_start()
    comp.process_mqtt_message("danfoss2mqtt/bridge/devices", _devices(_sensor("s-1", "X-0 S")))
    comp.process_mqtt_message("danfoss2mqtt/X-0 S", state)
    assert comp.data["s-1"].temperature == 18.0

    # Stand-in for whatever the retained replay of a new subscription must re-establish.
    comp.data["s-1"].temperature = None
    comp.process_mqtt_message("danfoss2mqtt/X-0 S", state)
    assert comp.data["s-1"].temperature is None  # same subscription: dropped

    await comp.async_stop()
    await comp.async_start()
    comp.process_mqtt_message("danfoss2mqtt/X-0 S", state)
    assert comp.data["s-1"].temperature == 18.0

    # A fresh start without a stop first (e.g. an entry reload) also forgets.
    comp.data["s-1"].temperature = None
    await comp.async_start()
    comp.process_mqtt_message("danfoss2mqtt/X-0 S", state)
    assert comp.data["s-1"].temperature == 18.0


async def test_state_change_outside_kept_fields_does_not_refresh(hass: HomeAssistant) -> None:
    comp = MqttCompanionCoordinator(hass, ("danfoss2mqtt",))
    comp.process_mqtt_message("danfoss2mqtt/bridge/devices", _devices(_sensor("s-1", "X-0 S")))
    calls = _counted(comp)
    comp.process_mqtt_message("danfoss2mqtt/X-0 S", json.dumps({"temperature": 19.0, "lq": 80}))
    comp.process_mqtt_message("danfoss2mqtt/X-0 S", json.dumps({"temperature": 19.0, "lq": 75}))
    assert calls[0] == 1
    comp.process_mqtt_message("danfoss2mqtt/X-0 S", json.dumps({"temperature": 19.5, "lq": 75}))
    assert comp.data["s-1"].temperature == 19.5
    assert calls[0] == 2


async def test_bridge_state_refreshes_only_on_change(hass: HomeAssistant) -> None:
    comp = MqttCompanionCoordinator(hass, (PREFIX,))
    calls = _counted(comp)
    comp.process_mqtt_message(f"{PREFIX}/bridge/state", "offline")  # already offline at start
    assert calls[0] == 0
    comp.process_mqtt_message(f"{PREFIX}/bridge/state", json.dumps({"state": "online"}))
    comp.process_mqtt_message(f"{PREFIX}/bridge/state", "online")  # other payload, same meaning
    assert comp.bridge_online[PREFIX] is True
    assert calls[0] == 1


async def test_same_content_in_other_spelling_does_not_refresh(hass: HomeAssistant) -> None:
    comp = MqttCompanionCoordinator(hass, (PREFIX,))
    calls = _counted(comp)
    rooms = [{"group_id": "g-1", "name": "Room One", "setpoint": 20.0}]
    comp.process_mqtt_message(f"{PREFIX}/bridge/rooms", json.dumps(rooms))
    comp.process_mqtt_message(f"{PREFIX}/bridge/rooms", json.dumps(rooms, indent=2))
    comp.process_mqtt_message(
        f"{PREFIX}/bridge/rooms", json.dumps([dict(reversed(list(rooms[0].items())))])
    )
    for suffix, view in (
        ("bridge/holidays", {"g-1": {"start": "a", "end": "b"}}),
        ("bridge/relays", {"r-1": [{"room_id": "g-1", "name": "One", "linked": True}]}),
        ("bridge/sensor_rooms", {"s-1": {"home_id": "h", "room_id": "g-1", "rooms": []}}),
        ("bridge/head_schedules", {"h-1": {"status": "match"}}),
    ):
        comp.process_mqtt_message(f"{PREFIX}/{suffix}", json.dumps(view))
        comp.process_mqtt_message(f"{PREFIX}/{suffix}", json.dumps(view, indent=1))
    assert calls[0] == 5

    comp.process_mqtt_message(
        f"{PREFIX}/bridge/rooms", json.dumps([{**rooms[0], "setpoint": 21.0}])
    )
    assert comp.native_rooms["g-1"]["setpoint"] == 21.0
    assert calls[0] == 6


def _heat(ts: int, *, calling: bool = False) -> str:
    return json.dumps(
        {
            "calling": calling,
            "rooms_calling": [],
            "max_valve": 40.0 if calling else 0.0,
            "ts": ts,
            "valid_for_s": 900,
        }
    )


async def test_heat_demand_timestamp_alone_refreshes_at_most_every_minute(
    hass: HomeAssistant,
) -> None:
    comp = MqttCompanionCoordinator(hass, (PREFIX,))
    calls = _counted(comp)
    # The coordinator republishes ~95 times a minute, each stamped with the current second.
    for t in range(1000, 1060):
        comp.process_mqtt_message(f"{PREFIX}/bridge/heat_demand", _heat(t))
    assert calls[0] == 1
    # The stored message is always the latest one.
    assert comp.heat_demand_by_prefix[PREFIX]["ts"] == 1059

    comp.process_mqtt_message(f"{PREFIX}/bridge/heat_demand", _heat(1060))
    assert calls[0] == 2

    # A change of content is shown at once.
    comp.process_mqtt_message(f"{PREFIX}/bridge/heat_demand", _heat(1061, calling=True))
    assert comp.heat_demand_by_prefix[PREFIX]["calling"] is True
    assert calls[0] == 3

    # A timestamp going back (bridge clock reset) refreshes too.
    comp.process_mqtt_message(f"{PREFIX}/bridge/heat_demand", _heat(500, calling=True))
    assert calls[0] == 4


async def test_cloud_health_refreshes_on_states_not_on_times(hass: HomeAssistant) -> None:
    comp = MqttCompanionCoordinator(hass, (PREFIX,))
    calls = _counted(comp)

    def _send(read: Any, push: Any = None) -> None:
        document = {"schema": 1, "read": read, "push": push}
        comp.process_mqtt_message(f"{PREFIX}/bridge/cloud", json.dumps(document))

    ok = {"state": "ok", "last_success": 100, "failures": 0, "devices_kept": 0}
    _send(ok, {"state": "connected", "last_message": 90})
    _send({**ok, "last_success": 280}, {"state": "connected", "last_message": 270})
    assert calls[0] == 1
    assert comp.cloud_documents[PREFIX]["read"]["last_success"] == 280
    _send({**ok, "state": "stale", "secret": "x"}, {"state": "refused"})
    assert calls[0] == 2
    assert comp.cloud_status[PREFIX] == {
        "cloud_read": "stale",
        "cloud_reason": None,
        "cloud_push": "refused",
        "devices_kept": 0,
    }
    assert "secret" not in json.dumps(comp.cloud_documents)
    for payload in ("not json", "[]"):
        comp.process_mqtt_message(f"{PREFIX}/bridge/cloud", payload)
    assert calls[0] == 2
    _send("bad", 3)
    assert comp.cloud_status[PREFIX]["cloud_read"] is None

    sensor = DanfossBridgeConnectivity("entry", comp, PREFIX)
    assert "cloud_read" not in sensor.extra_state_attributes
    _send(ok, {"state": "connected"})
    assert sensor.extra_state_attributes["cloud_read"] == "ok"


async def test_every_bridge_topic_read_is_subscribed(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A topic the companion can read but never asks the broker for stays empty (2.21.0)."""
    retained = {
        f"{PREFIX}/bridge/state": "online",
        f"{PREFIX}/bridge/cloud": json.dumps(
            {"schema": 1, "read": {"state": "ok"}, "push": {"state": "connected"}}
        ),
    }
    patterns: list[str] = []

    async def _subscribe(_hass: HomeAssistant, pattern: str, handler: Any) -> Any:
        patterns.append(pattern)
        if pattern in retained:
            handler(SimpleNamespace(topic=pattern, payload=retained[pattern]))
        return lambda: None

    monkeypatch.setattr(mqtt_mod, "async_wait_for_mqtt_client", AsyncMock(return_value=True))
    monkeypatch.setattr(mqtt_mod, "async_subscribe", _subscribe)
    comp = MqttCompanionCoordinator(hass, (PREFIX,))
    await comp.async_start()

    sensor = DanfossBridgeConnectivity("entry", comp, PREFIX)
    assert sensor.extra_state_attributes["cloud_read"] == "ok"
    assert sensor.extra_state_attributes["cloud_push"] == "connected"
    source = inspect.getsource(MqttCompanionCoordinator.process_mqtt_message)
    read = set(re.findall(r'suffix == "(bridge/\w+)"', source))
    assert "bridge/cloud" in read
    assert {f"{PREFIX}/{suffix}" for suffix in read} <= set(patterns)
    await comp.async_stop()
