"""Read-only fleet and room payloads for services and WebSocket commands (contract §3.4–§3.6)."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pydanfoss_cloud import head_state

from .const import DATA_COORDINATOR, DATA_OFFLINE, DOMAIN, WRITE_VERIFIED_PRODUCTS
from .entity import home_holidays, is_cloud_relay
from .offline_tracker import OfflineTracker
from .valve_exercise import exercising_heads
from .window import window_blind, window_state

if TYPE_CHECKING:
    from pydanfoss_cloud import DanfossDevice

    from .coordinator import DanfossCoordinator


# Readings of a Zigbee2MQTT head, by contract key (§3.3 ``reading_entities``): entity domain and the
# property Zigbee2MQTT names its entity after.
_Z2M_READINGS: dict[str, tuple[str, str]] = {
    "temperature": ("sensor", "local_temperature"),
    "valve_opening": ("sensor", "pi_heating_demand"),
    "window": ("sensor", "window_open_internal"),
    "battery": ("sensor", "battery"),
    "heat_required": ("binary_sensor", "heat_required"),
}


def _z2m_reading_entities(coordinator: DanfossCoordinator, dev_id: str) -> dict[str, str]:
    """Zigbee2MQTT's own reading entities of a head, empty for a head of another source.

    This integration creates no reading for such a head (Zigbee2MQTT already does), except the valve
    opening (``sensor.Z2M_HEAD_SENSORS``): where that sensor is in use, Zigbee2MQTT's is left out,
    so the panel does not list it twice. They are found by unique id
    (``<ieee>_<property>_<base topic>``), never by entity id: those get renamed.
    """
    companion = getattr(coordinator, "companion", None)
    if companion is None or companion.is_cloud_bridge_device(dev_id):
        return {}
    route = companion.device_route.get(dev_id)
    if route is None:
        return {}
    try:
        registry = er.async_get(coordinator.hass)
    except Exception:  # noqa: BLE001 - never block a read on the registry
        return {}
    found = {
        key: registry.async_get_entity_id(domain, "mqtt", f"{dev_id}_{prop}_{route[0]}")
        for key, (domain, prop) in _Z2M_READINGS.items()
    }
    own = registry.async_get_entity_id("sensor", DOMAIN, f"{dev_id}_valve_opening")
    own_entry = registry.async_get(own) if own is not None else None
    if own_entry is not None and own_entry.disabled_by is None and own_entry.hidden_by is None:
        found["valve_opening"] = None
    return {key: entity_id for key, entity_id in found.items() if entity_id is not None}


def _head_entry(coordinator: DanfossCoordinator, dev: DanfossDevice, group_id: str) -> dict:
    head = head_state(dev, group_id)
    head["radiator_covered"] = dev.radiator_covered
    head["window_open"] = window_state(dev)
    if readings := _z2m_reading_entities(coordinator, dev.id):
        head["reading_entities"] = readings
    return head


def _heads_of_room(coordinator: DanfossCoordinator, group_id: str) -> list[dict]:
    exercising = exercising_heads(coordinator, group_id)
    return [
        # ``heat_request`` stays what the head reports; ``valve_exercise`` says what it is worth.
        {**_head_entry(coordinator, dev, group_id), "valve_exercise": dev.id in exercising}
        for dev in coordinator.data.values()
        if dev.is_head and coordinator.group_of(dev.id) == group_id
    ]


def _room_climate_entity_id(coordinator: DanfossCoordinator, group_id: str) -> str | None:
    """Entity id of the room thermostat (unique_id = group_id), or None if not registered.

    Lets the room card reuse the existing, already-validated ``climate.set_temperature`` instead of
    any new write path (contract §8.1). Best-effort: a missing registry just yields None.
    """
    try:
        registry = er.async_get(coordinator.hass)
    except Exception:  # noqa: BLE001 - never block a read on the registry
        return None
    return registry.async_get_entity_id("climate", DOMAIN, group_id)


def _room_entry(coordinator: DanfossCoordinator, group_id: str) -> dict:
    """One room payload (contract §3.4) from the aggregated RoomState + member head states."""
    rs = coordinator.rooms[group_id]
    heads = _heads_of_room(coordinator, group_id)
    exercise = any(h["valve_exercise"] for h in heads)
    companion = getattr(coordinator, "companion", None)
    writable = rs.pid in WRITE_VERIFIED_PRODUCTS or (
        companion is not None and companion.is_coordinator_room(group_id)
    )
    return {
        "id": group_id,
        "name": rs.name,
        "product_id": rs.pid,
        "comfort": rs.setpoints.get("comfort"),
        "setback": rs.setpoints.get("setback"),
        "heads": heads,
        # Live climate (same values as the room thermostat) + the write affordances, read-only
        # (contract §3.4, axis D). No extra cloud call: all from the aggregated RoomState.
        "temperature": rs.temperature,
        "setpoint": rs.setpoint,
        "mode": rs.mode,
        "heating": False if exercise else rs.heating,
        "valve_exercise": exercise,
        "online": rs.online,
        "writable": writable,
        "climate_entity_id": _room_climate_entity_id(coordinator, group_id),
    }


def rooms_payload(store: dict) -> dict:
    """Rooms (contract §3.4): RoomState from #12 + member head states (HeadState §3.3)."""
    coordinator: DanfossCoordinator = store[DATA_COORDINATOR]
    return {"rooms": [_room_entry(coordinator, gid) for gid in coordinator.rooms]}


def _low_battery_head(head: dict) -> bool:
    """A head is low on battery if a battery fault (E14/E15) is set, or battery <= 10 %."""
    codes = {str(f.get("code")) for f in head.get("faults", [])}
    if codes & {"E14", "E15"}:
        return True
    battery = head.get("battery")
    return battery is not None and battery <= 10


def _room_overview(coordinator: DanfossCoordinator, group_id: str) -> dict[str, Any]:
    """Per-room health counts for the fleet overview (contract §3.6)."""
    rs = coordinator.rooms[group_id]
    heads = _heads_of_room(coordinator, group_id)
    # All the demands of the room, or none (``exercising_heads``).
    exercise = any(h["valve_exercise"] for h in heads)
    return {
        "id": group_id,
        "name": rs.name,
        "kind": "group",
        "head_count": rs.head_count,
        "online": rs.online,
        "offline": sum(1 for h in heads if not h["online"]),
        "low_battery": sum(1 for h in heads if _low_battery_head(h)),
        "heating": not exercise and (bool(rs.heating) or any(h.get("heat_request") for h in heads)),
        "valve_exercise": exercise,
        "window_open": any(h.get("window_open") for h in heads),
        "window_blind": sum(
            1 for h in heads if h["radiator_covered"] is True or h["window_detection"] is False
        ),
        "inconsistent": sum(1 for h in heads if h["inconsistent"]),
        "faults": sum(1 for h in heads if h["faults"]),
        "temperature": rs.temperature,
        "setpoint": rs.setpoint,
    }


def _app_room_names(companion: Any) -> dict[str, str]:
    """Name of each app room the bridges publish: room id -> name (relay and sensor rooms)."""
    listed = [r for rooms in companion.relay_rooms.values() for r in rooms]
    listed += [r for entry in companion.sensor_cloud_rooms.values() for r in entry["rooms"]]
    return {str(r["room_id"]): str(r["name"]) for r in listed if r.get("room_id") and r.get("name")}


def _single_head_overview(dev: DanfossDevice, room: dict | None) -> dict[str, Any]:
    """A single-head room (a head with no schedule-group) for the fleet overview (contract §3.6).

    Same health fields as a grouped room, over its one head. ``room`` is the app room (type 4)
    matched by name, or None: the name then falls back to the head's own name
    (``name_source: "head"``).
    """
    h = head_state(dev)
    return {
        "id": dev.id,
        "name": room["name"] if room else dev.name,
        "kind": "single_head",
        "name_source": "room" if room else "head",
        "room_id": room["room_id"] if room else None,
        "head_id": dev.id,
        "head_name": dev.name,
        "head_count": 1,
        "online": bool(dev.online),
        "offline": 0 if dev.online else 1,
        "low_battery": 1 if _low_battery_head(h) else 0,
        "heating": bool(dev.online and dev.heating) or bool(h.get("heat_request")),
        # No source proves one for a head without a schedule-group: its demand stays shown.
        "valve_exercise": False,
        "window_open": bool(window_state(dev)),
        "window_blind": 1 if window_blind(dev) else 0,
        "inconsistent": 1 if h["inconsistent"] else 0,
        "faults": 1 if h["faults"] else 0,
        "temperature": dev.temperature if dev.online else None,
        "setpoint": dev.setpoint,
    }


def _single_head_rooms(
    coordinator: DanfossCoordinator, home_gids: list[str]
) -> dict[str, list[dict[str, Any]]]:
    """Single-head rooms per home gid: every head that belongs to no schedule-group.

    A room of the app with one head has no schedule-group (type 5), so it is absent from
    ``coordinator.rooms``. Its home is exact (the per-home device list). Its app room cannot be read
    from the cloud (the room membership is empty, contract §3.6), so it is matched **by name**: a
    room of the same home whose normalised name equals the head's, not already claimed by a
    schedule-group nor by another single head. Otherwise the head's name is used, flagged.
    The v2 Companion has no such room list, but ``danfoss2mqtt`` gives the room id of each head: the
    name of that room comes along (``app_room_name``), so the panel can tell a real mismatch.
    A head of unknown home goes to the first home (kept visible and counted rather than dropped).
    """
    singles = [
        dev
        for dev in coordinator.data.values()
        if dev.is_head and coordinator.group_of(dev.id) is None
    ]
    by_home: dict[str, list[DanfossDevice]] = {}
    for dev in singles:
        home = coordinator.head_home(dev.id)
        if home not in home_gids:
            home = home_gids[0] if home_gids else None
        if home is not None:
            by_home.setdefault(home, []).append(dev)

    companion = getattr(coordinator, "companion", None)
    app_names = _app_room_names(companion) if companion is not None else {}
    out: dict[str, list[dict[str, Any]]] = {}
    for home, devs in by_home.items():
        # A room already named by a schedule-group of this home (with or without the " Group"
        # label Tuya adds to an API-created room, §4.7) is not a single head's room.
        claimed = {
            key
            for group_id, rs in coordinator.rooms.items()
            if coordinator.home_of(group_id) == home
            for key in (_norm_name(rs.name), _norm_name(rs.name.removesuffix(" Group")))
        }
        candidates: dict[str, list[dict]] = {}
        for app_room in coordinator.home_rooms.get(home, []):
            key = _norm_name(app_room.get("name"))
            if key and key not in claimed:
                candidates.setdefault(key, []).append(app_room)
        wanted: dict[str, int] = {}
        for dev in devs:
            key = _norm_name(dev.name)
            wanted[key] = wanted.get(key, 0) + 1
        entries: list[dict[str, Any]] = []
        for dev in devs:
            key = _norm_name(dev.name)
            match = candidates.get(key, [])
            # Unambiguous only: one room of that name, wanted by this head alone.
            room: dict | None = None
            if len(match) == 1 and wanted[key] == 1:
                room = {"room_id": str(match[0]["room_id"]), "name": match[0]["name"]}
            entry = _single_head_overview(dev, room)
            if companion is not None:
                # The bridge gives the app room by id: its name, or None when it is not known.
                entry["app_room_name"] = app_names.get(companion.head_cloud_room.get(dev.id, ""))
            entries.append(entry)
        out[home] = entries
    return out


def _home_gids(coordinator: DanfossCoordinator) -> list[str]:
    """Home gids present, from the room topology, the holiday reads, then the heads' homes."""
    gids: list[str] = []
    for gid in coordinator.rooms:
        home = coordinator.home_of(gid)
        if home and home not in gids:
            gids.append(home)
    for gid in home_holidays(coordinator):
        if gid not in gids:
            gids.append(gid)
    for dev in coordinator.data.values():
        home = coordinator.head_home(dev.id) if dev.is_head else None
        if home and home not in gids:
            gids.append(home)
    return gids


def _holiday_end(record: dict[str, Any]) -> datetime | None:
    """End of a holiday record: a room coordinator's (``end``) or the account's (``endDate``)."""
    detail = record.get("detail")
    if not isinstance(detail, dict):
        return None
    raw = detail.get("end")
    if raw is None and detail.get("endDate"):
        day = str(detail["endDate"])
        raw = f"{day[:4]}-{day[4:6]}-{day[6:]}T{detail.get('endTime') or '00:00'}"
    end = dt_util.parse_datetime(str(raw)) if raw else None
    if end is not None and end.tzinfo is None:
        end = end.replace(tzinfo=dt_util.DEFAULT_TIME_ZONE)
    return end


def _home_holiday(coordinator: DanfossCoordinator, gid: str) -> dict[str, Any]:
    """Holiday in progress in a home: the account's, else the one its rooms are on.

    A room coordinator puts rooms on holiday, not homes: ``holiday_rooms`` counts them (``None``
    when the account holds the whole home). A room that has left the holiday on its own is not
    counted. ``holiday_end`` is given only when every counted room ends at the same time.
    """
    account = home_holidays(coordinator).get(gid) or {}
    if account.get("active"):
        records = [account]
        count = None
    else:
        records = []
        count = 0
        for group_id, room in coordinator.rooms.items():
            if coordinator.home_of(group_id) != gid or room.mode != "holiday":
                continue
            record = next(
                (
                    h
                    for h in coordinator.holidays.values()
                    if h.get("active") and group_id in (h.get("applied_rooms") or ())
                ),
                None,
            )
            if record is not None:
                records.append(record)
                count += 1
    ends = {_holiday_end(record) for record in records}
    end = ends.pop() if len(ends) == 1 else None
    return {
        "holiday_active": bool(records),
        "holiday_rooms": count if records else None,
        "holiday_end": end.isoformat() if end is not None else None,
    }


def _home_names(coordinator: DanfossCoordinator) -> dict[str, str]:
    """Name of each home that has one: the account's, else the one its rooms carry.

    A room coordinator records it with its rooms (``home_name`` of ``bridge/rooms``): the account
    stops naming a home once it has left it, when all its heads have moved to Zigbee2MQTT.
    """
    names = {
        gid: str(record["name"])
        for gid, record in home_holidays(coordinator).items()
        if record.get("name")
    }
    companion = getattr(coordinator, "companion", None)
    for room in companion.native_rooms.values() if companion is not None else ():
        if room.get("home_id") and room.get("home_name"):
            names.setdefault(str(room["home_id"]), str(room["home_name"]))
    return names


def _norm_name(name: Any) -> str:
    """Room name key for matching: case-folded, alphanumerics only ("D-0 Hall" = "D0 Hall")."""
    return "".join(ch for ch in str(name or "").casefold() if ch.isalnum())


def _home_by_room_name(coordinator: DanfossCoordinator) -> dict[str, str | None]:
    """Normalised room name -> home gid, from the schedule-group topology.

    A name found in several homes maps to None (ambiguous: it must not vote).
    """
    out: dict[str, str | None] = {}
    for group_id, room in coordinator.rooms.items():
        key = _norm_name(room.name)
        home = coordinator.home_of(group_id)
        if not key or not home:
            continue
        out[key] = home if out.get(key, home) == home else None
    return out


def _coordinator_relay_rooms(coordinator: DanfossCoordinator, relay) -> list[dict[str, Any]]:
    """Rooms a room coordinator attaches to a relay on Zigbee2MQTT (its own ``bridge/relays``).

    Keyed there by the relay's Zigbee2MQTT name or address. Empty without the v2 Companion.
    """
    companion = getattr(coordinator, "companion", None)
    if companion is None:
        return []
    for status in companion.relay_status_by_prefix.values():
        for key, entry in (status.get("relays") or {}).items():
            if key in (relay.id, relay.name):
                return list(entry.get("rooms") or [])
    return []


def _relay_home_gid(
    coordinator: DanfossCoordinator,
    relay,
    home_gids: list[str],
    home_by_name: dict[str, str | None],
) -> str | None:
    """Home of a boiler relay: its own home when known, else a vote of the rooms that drive it.

    The per-home device list (``head_home``) is exact and wins: the direct-cloud coordinator reads
    it from the account, and ``danfoss2mqtt`` publishes it per device (``danfoss.home_id``). It is
    the only source under the v2 Companion while no bridge has published ``bridge/relays`` (its
    ``relay_rooms`` is then empty): without it every relay fell back to the first home. The vote
    below is the fallback when that home is unknown.

    The relay -> room link (``relay_rooms``) carries Tuya *room* ids (type 4), a different id space
    from the schedule *groups* (type 5) that ``home_of`` knows, so rooms are matched by name (the
    same rule as group <-> room elsewhere). Names do not always match exactly ("D0" / "D-0", typos),
    hence a vote over all the linked rooms rather than the first one. Linked rooms vote; if none is
    linked, all listed rooms do. A relay on Zigbee2MQTT has no such link: the rooms its room
    coordinator attaches to it vote instead. With a single home every relay belongs to it.
    Unresolvable: first home (kept visible rather than dropped).
    """
    if len(home_gids) == 1:
        return home_gids[0]
    own = coordinator.head_home(relay.id)
    if own in home_gids:
        return own
    listed = coordinator.relay_rooms.get(relay.id) or _coordinator_relay_rooms(coordinator, relay)
    voters = [r for r in listed if r.get("linked")] or listed
    votes: dict[str, int] = {}
    for room in voters:
        home = coordinator.home_of(str(room.get("room_id"))) or home_by_name.get(
            _norm_name(room.get("name"))
        )
        if home:
            votes[home] = votes.get(home, 0) + 1
    if votes:
        # Highest vote wins; ties go to the earlier home (stable, deterministic).
        order = {gid: i for i, gid in enumerate(home_gids)}
        return min(votes, key=lambda gid: (-votes[gid], order.get(gid, len(order))))
    return home_gids[0] if home_gids else None


def _gateway_carried(coordinator: DanfossCoordinator, gateway) -> list[DanfossDevice]:
    """Sub-devices a gateway carries (``mesh_id`` = the gateway): heads, relays, sensors."""
    return [
        dev
        for dev in coordinator.data.values()
        if dev.mesh_id == gateway.id and dev.id != gateway.id
    ]


def _gateway_home_gid(coordinator: DanfossCoordinator, gateway, home_gids: list[str]) -> str | None:
    """Home of a gateway: the home of the sub-devices it carries (``mesh_id`` = the gateway).

    Each sub-device's home is exact (per-home device list); they all vote (heads, relays, sensors:
    a gateway may carry a boiler relay and no head), a tie going to the earlier home. A gateway
    carrying nothing of a known home falls back to its own entry in the per-home device lists,
    then to the first home (kept visible rather than dropped).
    """
    order = {gid: i for i, gid in enumerate(home_gids)}
    votes: dict[str, int] = {}
    for dev in _gateway_carried(coordinator, gateway):
        home = coordinator.head_home(dev.id)
        if home in order:
            votes[home] = votes.get(home, 0) + 1
    if votes:
        return min(votes, key=lambda gid: (-votes[gid], order[gid]))
    own = coordinator.head_home(gateway.id)
    if own in order:
        return own
    return home_gids[0] if home_gids else None


def _gateway_overview(coordinator: DanfossCoordinator, gateway) -> dict[str, Any]:
    carried = _gateway_carried(coordinator, gateway)
    return {
        "device_id": gateway.id,
        "name": gateway.name,
        "online": gateway.online,
        # What the gateway carries: tells why it sits under a home (e.g. no head, one relay).
        "head_count": sum(1 for d in carried if d.is_head),
        "relay_count": sum(1 for d in carried if d.is_relay),
    }


def _sensor_rooms(coordinator: DanfossCoordinator) -> dict[str, str]:
    """Room sensor id -> group id of its room, where the coordinator knows the link.

    Only the v2 Companion view does (``sensor_rooms``): the direct-cloud coordinator reads no
    sensor -> room link, so its sensors are listed with ``room_id`` None rather than guessed.
    """
    lookup = getattr(coordinator, "sensor_rooms", None)
    return dict(lookup()) if callable(lookup) else {}


def _sensor_home_gid(
    coordinator: DanfossCoordinator, sensor, room_id: str | None, home_gids: list[str]
) -> str | None:
    """Home of a room sensor: its own home, else its room's, else the first (kept visible)."""
    own = coordinator.head_home(sensor.id)
    if own in home_gids:
        return own
    # ``room_id`` is a schedule group's id, or an isolated head's id (its single-head room).
    via_room = (coordinator.home_of(room_id) or coordinator.head_home(room_id)) if room_id else None
    if via_room in home_gids:
        return via_room
    return home_gids[0] if home_gids else None


def _sensor_overview(sensor, room_id: str | None, store: dict | None = None) -> dict[str, Any]:
    """A room sensor for the fleet overview (contract §3.6). Read only.

    Offline, the cloud keeps the last readings: temperature and humidity are then None (stale, not
    shown), like a head's temperature. The battery is kept: it does not go stale within hours.

    A sensor its bridge publishes on ``bridge/sensor_rooms`` also carries its Danfoss (Tuya) room
    as the bridge read it (``cloud_room``), the rooms of its home it can be put in
    (``cloud_rooms``, each with the other sensor already in it, if any) and whether the bridge
    accepts ``sensor_room`` for it right now (``room_writable``).
    """
    out: dict[str, Any] = {
        "device_id": sensor.id,
        "name": sensor.name,
        "online": bool(sensor.online),
        "room_id": room_id,
        "temperature": sensor.temperature if sensor.online else None,
        "humidity": sensor.humidity if sensor.online else None,
        "battery": sensor.battery,
    }
    companion = (store or {}).get("companion")
    cloud = companion.sensor_cloud_rooms if companion is not None else {}
    entry = cloud.get(sensor.id)
    if entry is None:
        return out
    holder = {
        e["room_id"]: sid
        for sid, e in cloud.items()
        if sid != sensor.id and e.get("room_id") and e.get("home_id") == entry.get("home_id")
    }
    rooms = sorted(
        (
            {"room_id": r["room_id"], "name": r.get("name"), "sensor_id": holder.get(r["room_id"])}
            for r in entry["rooms"]
        ),
        key=lambda r: (str(r["name"] or "").casefold(), r["room_id"]),
    )
    current = entry.get("room_id")
    out["cloud_room"] = (
        None
        if current is None
        else {
            "room_id": current,
            "name": next((r["name"] for r in rooms if r["room_id"] == current), None),
        }
    )
    out["cloud_rooms"] = rooms
    out["room_writable"] = sensor_room_writable(store or {}, sensor.id)
    return out


# Key a bridge advertises on a room sensor (``danfoss.set_keys``) while it can put it in a room /
# take it out (contract companion §3, ``sensor_room``).
SENSOR_ROOM_KEY = "sensor_room"


def sensor_room_writable(store: dict, sensor: str) -> bool:
    """True when the sensor's bridge advertises ``sensor_room`` for it now (Companion only)."""
    companion = store.get("companion")
    return companion is not None and companion.supports_device_set(sensor, SENSOR_ROOM_KEY)


# Key a bridge advertises on a boiler relay (``danfoss.set_keys``) while it can link / unlink its
# rooms (contract companion §3, ``room_link``).
RELAY_ROOM_LINK_KEY = "room_link"


def relay_room_link_writable(store: dict, relay: str) -> bool:
    """True when the relay's bridge advertises ``room_link`` for it right now (Companion only).

    The direct-cloud (1.4.x) entry never opens it here: its ``set_relay_room`` path is frozen and
    unvalidated, and the panel's controls follow the Companion contract only.
    """
    companion = store.get("companion")
    return companion is not None and companion.supports_device_set(relay, RELAY_ROOM_LINK_KEY)


def _offline_devices(homes: list[dict[str, Any]], store: dict) -> list[dict[str, Any]]:
    """Every device offline, whatever its kind, for the panel's "To check" list (contract §3.6).

    ``since`` comes from what Home Assistant saw (``offline_tracker``), None when it saw nothing;
    ``since_exact`` is False when the device was already offline at the first reading.
    """
    coordinator: DanfossCoordinator = store[DATA_COORDINATOR]
    tracker: OfflineTracker | None = store.get(DATA_OFFLINE)
    out: list[dict[str, Any]] = []

    def add(kind: str, dev_id: str, name: str, home: dict, room: dict | None = None) -> None:
        since = tracker.since(dev_id) if tracker is not None else None
        out.append(
            {
                "kind": kind,
                "device_id": dev_id,
                "name": name,
                "home": home["name"],
                "room": room["name"] if room else None,
                "since": dt_util.utc_from_timestamp(since.at).isoformat() if since else None,
                "since_exact": bool(since and since.exact),
            }
        )

    for home in homes:
        rooms = {r["id"]: r for r in home["rooms"]}
        for relay in home["relays"]:
            if not relay["online"]:
                add("relay", relay["device_id"], relay["name"], home)
        for gateway in home["gateways"]:
            if not gateway["online"]:
                add("gateway", gateway["device_id"], gateway["name"], home)
        for dev in coordinator.data.values():
            room = rooms.get(coordinator.group_of(dev.id) or dev.id) if dev.is_head else None
            if room is not None and not dev.online:
                add("head", dev.id, dev.name, home, room)
        for sensor in home["sensors"]:
            if not sensor["online"]:
                room = rooms.get(sensor["room_id"])
                add("sensor", sensor["device_id"], sensor["name"], home, room)
    order = ("relay", "gateway", "head", "sensor")
    return sorted(out, key=lambda d: (order.index(d["kind"]), str(d["name"]).casefold()))


def overview_payload(store: dict) -> dict:
    """Building / fleet overview (contract §3.6). Read-only, from the coordinator cache only.

    No extra cloud call: homes, gateways, rooms and relays all come from the already-polled state.
    """
    coordinator: DanfossCoordinator = store[DATA_COORDINATOR]
    home_gids = _home_gids(coordinator)
    names = _home_names(coordinator)
    gateways = [d for d in coordinator.data.values() if d.category == "gateway"]
    relays = [d for d in coordinator.data.values() if d.is_relay]
    sensors = [d for d in coordinator.data.values() if d.is_sensor]
    sensor_rooms = _sensor_rooms(coordinator)
    sensor_home = {
        s.id: _sensor_home_gid(coordinator, s, sensor_rooms.get(s.id), home_gids) for s in sensors
    }

    home_by_name = _home_by_room_name(coordinator)
    gateway_home = {g.id: _gateway_home_gid(coordinator, g, home_gids) for g in gateways}
    singles = _single_head_rooms(coordinator, home_gids)
    homes: list[dict[str, Any]] = []
    for gid in home_gids:
        rooms = [
            _room_overview(coordinator, group_id)
            for group_id in coordinator.rooms
            if coordinator.home_of(group_id) == gid
        ] + singles.get(gid, [])
        rooms.sort(key=lambda r: (str(r["name"]).casefold(), r["id"]))
        home_relays = [
            {
                "device_id": d.id,
                "name": d.name,
                "on": d.relay_on,
                "online": d.online,
                # ``None`` for a relay on Zigbee2MQTT: it has no linkage in the account to count.
                "linked_rooms": sum(
                    1 for r in coordinator.relay_rooms.get(d.id, []) if r.get("linked")
                )
                if is_cloud_relay(d, store.get("companion"))
                else None,
                # Names of the rooms that drive the relay, for its page (contract §3.6). These are
                # Tuya *room* names, not schedule-group ids: shown as text, never used as targets.
                "linked_room_names": sorted(
                    (
                        str(r.get("name"))
                        for r in coordinator.relay_rooms.get(d.id, [])
                        if r.get("linked") and r.get("name")
                    ),
                    key=str.casefold,
                ),
                # Every eligible room with its link, as the bridge read it (``bridge/relays``),
                # and whether the bridge accepts ``room_link`` for this relay right now.
                "rooms": sorted(
                    (
                        {
                            "room_id": str(r.get("room_id")),
                            "name": r.get("name"),
                            "linked": bool(r.get("linked")),
                        }
                        for r in coordinator.relay_rooms.get(d.id, [])
                        if r.get("room_id") is not None
                    ),
                    key=lambda r: (str(r["name"] or "").casefold(), r["room_id"]),
                ),
                "room_link_writable": relay_room_link_writable(store, d.id),
            }
            for d in relays
            if _relay_home_gid(coordinator, d, home_gids, home_by_name) == gid
        ]
        home_gateways = [
            _gateway_overview(coordinator, g) for g in gateways if gateway_home[g.id] == gid
        ]
        homes.append(
            {
                "gid": gid,
                "name": names.get(gid, f"Home {gid}"),
                **_home_holiday(coordinator, gid),
                "gateways": home_gateways,
                "rooms": rooms,
                "relays": home_relays,
                "sensors": [
                    _sensor_overview(s, sensor_rooms.get(s.id), store)
                    for s in sensors
                    if sensor_home[s.id] == gid
                ],
            }
        )

    totals = {
        "homes": len(homes),
        "gateways": len(gateways),
        "rooms": sum(len(h["rooms"]) for h in homes),
        "heads": sum(r["head_count"] for h in homes for r in h["rooms"]),
        "offline": sum(r["offline"] for h in homes for r in h["rooms"]),
        "low_battery": sum(r["low_battery"] for h in homes for r in h["rooms"]),
        "heating": sum(1 for h in homes for r in h["rooms"] if r["heating"]),
        "faults": sum(r["faults"] for h in homes for r in h["rooms"]),
        # An offline relay's on/off is its last known (stale) state: not counted as on.
        "relays_on": sum(1 for d in relays if d.relay_on and d.online),
        "sensors": len(sensors),
    }
    return {"homes": homes, "totals": totals, "offline": _offline_devices(homes, store)}


def holidays_payload(store: dict) -> dict:
    """Per-home holiday state (contract §3.4b/§5.2 ``get_holiday``). Read-only."""
    coordinator: DanfossCoordinator = store[DATA_COORDINATOR]
    return {
        "holidays": [
            {
                "home": h.get("name"),
                "gid": gid,
                "active": h.get("active"),
                "scheduled": h.get("scheduled"),
                "detail": h.get("detail"),
            }
            for gid, h in coordinator.holidays.items()
        ]
    }


def relays_payload(store: dict) -> dict:
    """Boiler relays + their room linkage (contract §3.4c/§5.2 ``get_relays``). Read-only."""
    coordinator: DanfossCoordinator = store[DATA_COORDINATOR]
    return {
        "relays": [
            {
                "device_id": dev.id,
                "name": dev.name,
                "on": dev.relay_on,
                "online": dev.online,
                "rooms": coordinator.relay_rooms.get(dev.id, []),
            }
            for dev in coordinator.data.values()
            if dev.is_relay
        ]
    }
