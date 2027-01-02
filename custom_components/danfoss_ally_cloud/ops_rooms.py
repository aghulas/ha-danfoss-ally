"""Room links written through a bridge: boiler relay and room sensor (contract companion §3)."""

from __future__ import annotations

from homeassistant.core import HomeAssistant

from .const import DATA_COORDINATOR
from .ops_common import OperationError
from .ops_views import (
    RELAY_ROOM_LINK_KEY,
    SENSOR_ROOM_KEY,
    relay_room_link_writable,
    sensor_room_writable,
)


async def link_relay_room(
    hass: HomeAssistant, store: dict, relay: str, room_id: str, linked: bool
) -> dict:
    """Ask the relay's bridge to link / unlink one room (``room_link``, contract companion §3).

    ⚠ Changes the boiler's heat demand. Admin-gated by the caller. Checked here
    before anything is published: the relay is known, its bridge advertises ``room_link`` for it,
    the room is one ``bridge/relays`` lists for it, and it is not the relay's last linked room.
    The result is ``status: "sent"``: the bridge re-reads, writes, reads back and republishes
    ``bridge/relays``; the new state shows only once it does (never optimistic).
    """
    companion = store["companion"]
    coordinator = store[DATA_COORDINATOR]
    dev = coordinator.data.get(relay)
    if dev is None or not dev.is_relay:
        raise OperationError("unknown_relay", f"relay not found: {relay}")
    if not isinstance(linked, bool):
        raise OperationError("invalid_request", "linked must be a boolean")
    if not relay_room_link_writable(store, relay):
        raise OperationError(
            "relay_link_unavailable",
            "this relay's bridge does not accept room links right now "
            "(add-on option relay_links_writes, or another trial relay)",
        )
    rooms = coordinator.relay_rooms.get(relay) or []
    room = next((r for r in rooms if str(r.get("room_id")) == str(room_id)), None)
    if room is None:
        raise OperationError("unknown_room", "this room is not eligible for this relay")
    if bool(room.get("linked")) == linked:
        raise OperationError(
            "no_change", "the room is already linked" if linked else "the room is already unlinked"
        )
    if not linked and sum(1 for r in rooms if r.get("linked")) <= 1:
        raise OperationError(
            "last_linked_room",
            "refused: it is the relay's last linked room (the boiler would never ask for heat)",
        )
    payload = {RELAY_ROOM_LINK_KEY: {"room_id": str(room_id), "linked": linked}}
    try:
        await companion.async_send_raw_device_set(relay, payload)
    except Exception as err:  # noqa: BLE001 - a publish failure is a refused write, never silent
        raise OperationError("publish_failed", f"could not publish to the bridge: {err}") from err
    return {"relay": relay, "room_id": str(room_id), "linked": linked, "status": "sent"}


async def set_sensor_room(
    hass: HomeAssistant, store: dict, sensor: str, room_id: str | None
) -> dict:
    """Ask the sensor's bridge to put it in a Danfoss room, or take it out (``sensor_room``).

    ⚠ Changes what the room's heads regulate on. Admin-gated by the caller.
    Checked here before anything is published, against what the bridge last read
    (``bridge/sensor_rooms``): the sensor is known, its bridge advertises ``sensor_room`` for it,
    the room is one of its home's rooms and no other sensor is in that room. A sensor already in
    another room is MOVED: the bridge takes it out, reads it out, puts it in the asked room and
    reads that back (if the second step fails the sensor stays in no room). The result is
    ``status: "sent"``: the bridge re-reads, writes, reads back and republishes
    ``bridge/sensor_rooms``; the new room shows only once it does (never optimistic).
    """
    companion = store["companion"]
    coordinator = store[DATA_COORDINATOR]
    dev = coordinator.data.get(sensor)
    if dev is None or not dev.is_sensor:
        raise OperationError("unknown_sensor", f"room sensor not found: {sensor}")
    if not sensor_room_writable(store, sensor):
        raise OperationError(
            "sensor_room_unavailable",
            "this sensor's bridge does not accept a room change right now "
            "(add-on option sensor_rooms_writes, or another trial sensor)",
        )
    cloud = companion.sensor_cloud_rooms
    entry = cloud.get(sensor)
    if entry is None:
        raise OperationError("sensor_room_unknown", "the bridge has not read this sensor's room")
    current = entry.get("room_id")
    target = None if room_id in (None, "") else str(room_id).strip()
    if target is None:
        if current is None:
            raise OperationError("no_change", "the sensor is already in no room")
    else:
        if not any(r["room_id"] == target for r in entry["rooms"]):
            raise OperationError("unknown_room", "this room is not one of the sensor's home rooms")
        if current == target:
            raise OperationError("no_change", "the sensor is already in this room")
        if any(
            sid != sensor and e.get("room_id") == target and e.get("home_id") == entry["home_id"]
            for sid, e in cloud.items()
        ):
            raise OperationError("room_has_sensor", "that room already holds another room sensor")
    payload = {SENSOR_ROOM_KEY: {"room_id": target}}
    try:
        await companion.async_send_raw_device_set(sensor, payload)
    except Exception as err:  # noqa: BLE001 - a publish failure is a refused write, never silent
        raise OperationError("publish_failed", f"could not publish to the bridge: {err}") from err
    return {"sensor": sensor, "room_id": target, "status": "sent"}
