"""v2.x Unified MQTT Companion Coordinator (``docs/architecture/companion-contract.md`` §2 & §3).

Subscribes on Home Assistant's Mosquitto broker to one or more Zigbee2MQTT-compatible bridge
prefixes (default: ``("zigbee2mqtt", "danfoss2mqtt")``) and merges all discovered Danfoss devices
into a single fleet:

- ``014G2461`` / ``03wvrwpv`` thermostats -> ``DanfossDevice(category="head")``
- Ally heads sold by Popp (``701721``) and Hive (``UK7004240``) -> the same, but READ ONLY: no write
  was verified on that hardware (``DanfossDevice.read_only``), so nothing is ever sent to them
- ``014G2480`` / ``mxzo5rhf`` room sensors -> ``DanfossDevice(category="sensor")``
- ``014G2479`` (alias ``014G2400``) / ``ypieax1h`` boiler relays
  -> ``DanfossDevice(category="relay")``

Danfoss Icon / Icon2 floor heating is read too, but kept out of that fleet (``icons``): no room, no
heat demand and no command ever sees it.

Non-Danfoss devices on ``zigbee2mqtt`` (Sonoff routers, Aqara contacts, lights, etc.) are ignored.
Commands to any discovered device are published via ``async_send_device_set`` to the device's own
bridge prefix (``<prefix>/<friendly_name>/set``).
"""

from __future__ import annotations

import asyncio
import copy
import json
import logging
import uuid
from collections.abc import Callable
from typing import Any

from homeassistant.components import mqtt
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from pydanfoss_cloud import (
    DanfossDevice,
    IconDevice,
    decode_z2m_descriptor,
    decode_z2m_state,
    encode_z2m_set_command,
)

from . import companion_relays
from .companion_icon import IconFleet
from .companion_relays import (
    RELAY_STATUS_TS_REFRESH_S,
    is_relay_status_payload,
    normalize_relay_status,
    without_ts,
)

_LOGGER = logging.getLogger(__name__)

DEFAULT_COMPANION_PREFIXES: tuple[str, ...] = ("zigbee2mqtt", "danfoss2mqtt")

# Zigbee2MQTT ``/set`` keys proven on the cloud-only ``danfoss2mqtt`` bridge
# (see ``api/bridge_daemon.py`` ``_CLOUD_UNSUPPORTED_SET_KEYS``): every other key is ignored by the
# bridge, so the Companion must mark those controls unavailable / refuse them rather than drop them.
CLOUD_BRIDGE_SUPPORTED_SET_KEYS: frozenset[str] = frozenset({"occupied_heating_setpoint"})

# Generous timeout for bridge RPCs: coordinator write fan-outs (`room/set-setpoint`,
# `set_schedule`, `restore_schedule`) write sleeping Zigbee TRVs sequentially with
# `setpoint_timeout_s = 30.0` + retries and exceeded 15s on a 4-head room in live trials.
BRIDGE_REQUEST_TIMEOUT = 60.0  # seconds


class CompanionBridgeError(RuntimeError):
    """Raised when a ``<prefix>/bridge/request/<action>`` RPC fails or times out."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        errors: list[dict[str, Any]] | None = None,
        day: str | None = None,
    ) -> None:
        self.code = code
        self.errors = errors
        self.day = day
        super().__init__(message)


class ReadOnlyHeadError(CompanionBridgeError):
    """A write was asked on a head sold under another brand, where none was ever verified."""

    def __init__(self, dev_id: str, vendor: str) -> None:
        super().__init__(
            "head_read_only",
            f"read-only: writes are not verified on {vendor} heads ({dev_id}); nothing was sent",
        )


# Keys of ``bridge/cloud`` kept for the diagnostics (states, counts and times: no identifier).
_CLOUD_READ_KEYS = ("state", "last_success", "failures", "devices_kept", "stale_after_s")
_CLOUD_PUSH_KEYS = ("state", "last_message")
# Why its last read failed, at the top of the document; any other word is dropped.
_CLOUD_REASONS = ("cloud", "network", "login_refused")


def _parse_online_payload(raw: str | bytes) -> bool | None:
    text = (raw.decode("utf-8") if isinstance(raw, bytes) else raw).strip()
    if not text:
        return None
    low = text.lower()
    if low in ("online", "true", "1"):
        return True
    if low in ("offline", "false", "0"):
        return False
    try:
        obj = json.loads(text)
        if isinstance(obj, dict) and "state" in obj:
            return str(obj["state"]).strip().lower() == "online"
    except ValueError:
        pass
    return None


# ``bridge/heat_demand`` carries a ``ts`` stamped at each publication: with the content unchanged,
# the entities are refreshed for it at most this often (s). Well under the 900 s validity the
# coordinator publishes, so the heat-demand sensor's availability stays right.
HEAT_DEMAND_TS_REFRESH_S = 60


def _calibration(value: Any) -> str | None:
    """``adaptation_run_status``: Zigbee2MQTT's word, or the attribute's bits (0x404D)."""
    if isinstance(value, str):
        word = value.strip().lower()
        return word if word in ("none", "in_progress", "found", "lost") else None
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= 7:
        return None
    if value & 4:
        return "lost"
    if value & 2:
        return "found"
    return "in_progress" if value & 1 else "none"


def _without_ts(heat_demand: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in heat_demand.items() if k != "ts"}


class MqttCompanionCoordinator:
    """Unified MQTT Companion state across ``zigbee2mqtt`` and ``danfoss2mqtt``."""

    def __init__(
        self,
        hass: HomeAssistant,
        prefixes: tuple[str, ...] | list[str] = DEFAULT_COMPANION_PREFIXES,
    ) -> None:
        self.hass = hass
        self.prefixes: tuple[str, ...] = tuple(
            dict.fromkeys(p.strip().rstrip("/") for p in prefixes if p.strip().rstrip("/"))
        )
        # dev_id -> DanfossDevice
        self.data: dict[str, DanfossDevice] = {}
        # Icon / Icon2 floor heating, read only: never in ``data`` nor in ``device_route``.
        self.icons = IconFleet()
        # dev_id -> (prefix, friendly_name)
        self.device_route: dict[str, tuple[str, str]] = {}
        # (prefix, friendly_name) -> dev_id
        self._by_topic_key: dict[tuple[str, str], str] = {}
        # prefix -> bridge online bool
        self.bridge_online: dict[str, bool] = {p: False for p in self.prefixes}
        # How the cloud bridge's reads are going (``bridge/cloud``), per prefix: states and counts
        # in ``cloud_status`` (refreshed on change), the whole document for the diagnostics.
        self.cloud_status: dict[str, dict[str, Any]] = {}
        self.cloud_documents: dict[str, dict[str, Any]] = {}
        # When the last document arrived (wall clock): a bridge sends one at every poll.
        self.cloud_heard_at: dict[str, float] = {}
        # Rooms/holidays are indexed BY PREFIX: each bridge (danfoss2mqtt, the standalone room
        # coordinator, …) publishes its own ``bridge/rooms`` / ``bridge/holidays`` and must not
        # overwrite another's. The flat ``native_rooms`` / ``holidays`` properties merge them for
        # the existing consumers, ``native_rooms_by_prefix`` keeps the source for write routing.
        self._rooms_by_prefix: dict[str, dict[str, dict[str, Any]]] = {}
        self._holidays_by_prefix: dict[str, dict[str, Any]] = {}
        self._heat_demand_by_prefix: dict[str, dict[str, Any]] = {}
        # ``ts`` of the heat demand the entities were last refreshed with, per prefix.
        self._heat_demand_shown_ts: dict[str, float] = {}
        # Head <-> cloud weekly-schedule audit (``bridge/head_schedules``): head id -> last entry
        # (head week read through the tunnel + the cloud's week for the same target). Read-only.
        self._head_schedules_by_prefix: dict[str, dict[str, dict[str, Any]]] = {}
        # Boiler relays' room linkage (``bridge/relays``): relay id -> [{room_id, name, linked}].
        self._relays_by_prefix: dict[str, dict[str, list[dict[str, Any]]]] = {}
        # Boiler relays a room coordinator shadows / drives (its own ``bridge/relays`` shape,
        # ``companion_relays.normalize_relay_status``): prefix -> decoded status. Read only.
        self._relay_status_by_prefix: dict[str, dict[str, Any]] = {}
        # ``ts`` of the relay status the entities were last refreshed with, per prefix.
        self._relay_status_shown_ts: dict[str, float] = {}
        # Cloud room sensors' Tuya room (``bridge/sensor_rooms``): sensor id ->
        # {home_id, room_id (None = in no room), rooms: [{room_id, name}]}.
        self._sensor_rooms_by_prefix: dict[str, dict[str, dict[str, Any]]] = {}
        # Optional home_id per device published under danfoss.home_id in bridge/devices
        self.device_home: dict[str, str] = {}
        # Devices served by a cloud-only bridge (danfoss2mqtt) whose /set surface is restricted
        self._cloud_bridge_devices: set[str] = set()
        # /set keys a cloud-only bridge advertises for a device (``danfoss.set_keys`` in
        # ``bridge/devices``): what it can write right now. Absent for an older bridge.
        self._advertised_set_keys: dict[str, frozenset[str]] = {}
        # Room sensor a cloud-only bridge names for an ISOLATED head (``danfoss.room_sensor`` in
        # ``bridge/devices``): the sensor of the head's Tuya room, which has no schedule group.
        self.head_room_sensor: dict[str, str] = {}
        # Tuya room of a head on a cloud-only bridge (``danfoss.room_id`` in ``bridge/devices``):
        # the id space of the relay linkage (``relay_rooms``). Absent when the bridge gives none.
        self.head_cloud_room: dict[str, str] = {}
        # Whether a head knows its valve's travel, as its bridge last said it: "none",
        # "in_progress", "found" or "lost". Absent when the bridge does not tell.
        self.valve_calibration: dict[str, str] = {}
        # Retained state / availability that arrived before ``bridge/devices`` declared the device
        # (the broker does not order retained messages across topics). Kept by topic, last one
        # wins, and applied as soon as the device is declared: a bridge republishes a reading only
        # when it changes, so a dropped one would leave the entity unknown until the next change.
        self._early_states: dict[tuple[str, str], str | bytes] = {}
        self._early_availability: dict[tuple[str, str], bool] = {}
        # Last payload processed per topic. A bridge (the room coordinator above all) may
        # republish a retained topic many times a minute with the same content; each one used to
        # be decoded and to refresh every Companion entity on the event loop, enough to make the
        # HA MQTT client miss its keepalive (2026-12-21). An identical payload on the same topic
        # is dropped before any decoding. Emptied on (un)subscribe so the first message after a
        # subscription is always processed.
        self._last_payloads: dict[str, str | bytes] = {}

        self._unsubs: list[CALLBACK_TYPE] = []
        self._listeners: list[Callable[[], None]] = []
        # In-flight bridge/request/<action> RPC futures keyed by transaction id
        self._pending_requests: dict[str, asyncio.Future[dict[str, Any]]] = {}

    @property
    def native_rooms(self) -> dict[str, dict[str, Any]]:
        """All bridges' rooms merged ``group_id -> room`` (read-only view).

        Rooms are stored per prefix so a second bridge publishing ``bridge/rooms`` never overwrites
        the first; the group ids are distinct across bridges in practice.
        """
        merged: dict[str, dict[str, Any]] = {}
        for rooms in self._rooms_by_prefix.values():
            merged.update(rooms)
        return merged

    @property
    def relay_rooms(self) -> dict[str, list[dict[str, Any]]]:
        """All bridges' relay -> rooms linkage merged (read-only view, ``bridge/relays``).

        Empty for a relay until its bridge has published it: a linkage is never assumed.
        """
        merged: dict[str, list[dict[str, Any]]] = {}
        for relays in self._relays_by_prefix.values():
            merged.update(relays)
        return merged

    @property
    def relay_status_by_prefix(self) -> dict[str, dict[str, Any]]:
        """Room coordinators' boiler relay status per prefix (``bridge/relays``, read only).

        Empty for a prefix until its coordinator has published one; ``companion_relays`` decides
        whether it is still fresh.
        """
        return self._relay_status_by_prefix

    @property
    def sensor_cloud_rooms(self) -> dict[str, dict[str, Any]]:
        """All bridges' room sensor -> Tuya room merged (read-only view, ``bridge/sensor_rooms``).

        Empty for a sensor until its bridge has published it: a sensor's room is never assumed.
        """
        merged: dict[str, dict[str, Any]] = {}
        for sensors in self._sensor_rooms_by_prefix.values():
            merged.update(sensors)
        return merged

    @property
    def native_rooms_by_prefix(self) -> dict[str, dict[str, dict[str, Any]]]:
        """Rooms kept per source prefix (so a room write can be routed to its owning bridge)."""
        return {p: dict(rooms) for p, rooms in self._rooms_by_prefix.items()}

    @property
    def holidays(self) -> dict[str, dict[str, Any]]:
        """All bridges' holidays merged (read-only view), indexed per prefix underneath."""
        merged: dict[str, dict[str, Any]] = {}
        for holidays in self._holidays_by_prefix.values():
            merged.update(holidays)
        return merged

    @property
    def head_schedules(self) -> dict[str, dict[str, Any]]:
        """All bridges' head-schedule audit entries merged (``bridge/head_schedules``).

        Empty until a bridge publishes the topic (an older bridge never does): no verdict then.
        """
        merged: dict[str, dict[str, Any]] = {}
        for entries in self._head_schedules_by_prefix.values():
            merged.update(entries)
        return merged

    @property
    def heat_demand_by_prefix(self) -> dict[str, dict[str, Any]]:
        """Latest ``bridge/heat_demand`` payload per bridge prefix."""
        return {p: dict(hd) for p, hd in self._heat_demand_by_prefix.items()}

    def prefix_of_room(self, group_id: str) -> str | None:
        """Return the source bridge prefix that owns ``group_id`` (for write routing)."""
        for prefix, rooms in self._rooms_by_prefix.items():
            if group_id in rooms:
                return prefix
        return None

    def is_coordinator_room(self, group_id: str) -> bool:
        """Return True when ``group_id`` is owned by a standalone Z2M room coordinator bridge."""
        prefix = self.prefix_of_room(group_id)
        if prefix is None or prefix == "danfoss2mqtt":
            return False
        raw = self._rooms_by_prefix.get(prefix, {}).get(group_id) or {}
        members = raw.get("members") or ()
        return not any(self.is_cloud_bridge_device(str(m)) for m in members)

    def cloud_bridges(self) -> set[str]:
        """Prefixes a ``danfoss2mqtt`` bridge was seen on, whatever its base topic."""
        routes = self.device_route
        return set(self.cloud_documents) | {
            routes[dev_id][0] for dev_id in self._cloud_bridge_devices if dev_id in routes
        }

    def is_cloud_bridge_device(self, dev_id: str) -> bool:
        """Return True if ``dev_id`` is served by a cloud-only bridge (e.g. ``danfoss2mqtt``)."""
        return dev_id in self._cloud_bridge_devices

    def is_read_only(self, dev_id: str) -> bool:
        """True for a head no write was verified on (white-label Ally: Popp, Hive)."""
        dev = self.data.get(dev_id)
        return dev is not None and dev.read_only

    def _check_writable(self, dev_id: str) -> None:
        """Last guard of every ``/set``: refuse a read-only head, whatever the caller checked."""
        if self.is_read_only(dev_id):
            raise ReadOnlyHeadError(dev_id, self.data[dev_id].vendor)

    def supports_device_set(self, dev_id: str, z2m_key: str) -> bool:
        """Return True if publishing ``z2m_key`` to ``dev_id``'s ``/set`` topic is supported.

        Zigbee2MQTT devices accept the full Z2M ``/set`` surface. A cloud-only ``danfoss2mqtt``
        device accepts the keys its bridge advertises for it (``danfoss.set_keys``: the head
        settings it can write on a proven channel right now, e.g. only on the trial head while
        that supervised write is open); a bridge that advertises nothing only has the room
        setpoint (``occupied_heating_setpoint``).
        """
        if dev_id not in self.device_route or self.is_read_only(dev_id):
            return False
        if dev_id in self._cloud_bridge_devices:
            advertised = self._advertised_set_keys.get(dev_id)
            if advertised is not None:
                return z2m_key in advertised
            return z2m_key in CLOUD_BRIDGE_SUPPORTED_SET_KEYS
        return True

    def lacks_lower_bound_route(self, dev_id: str) -> bool:
        """True when the bridge advertises a head's upper setpoint bound without the lower one.

        That is how ``danfoss2mqtt`` announces a head grouped in a room: no proven route writes the
        lower bound of a room. Neither key says something else (writes closed, or an isolated head
        whose cloud-MQTT link is down for now), so it proves nothing.
        """
        keys = self._advertised_set_keys.get(dev_id, frozenset())
        return "max_heat_setpoint_limit" in keys and "min_heat_setpoint_limit" not in keys

    @callback
    def async_add_listener(
        self, update_callback: Callable[[], None], context: Any = None
    ) -> CALLBACK_TYPE:
        """Register a listener notified whenever the fleet or room state changes."""
        self._listeners.append(update_callback)

        @callback
        def _remove() -> None:
            if update_callback in self._listeners:
                self._listeners.remove(update_callback)

        return _remove

    @callback
    def _notify_listeners(self) -> None:
        for listener in list(self._listeners):
            listener()

    @callback
    def async_set_icon_trial_room(self, room: str | None) -> None:
        """Open the Icon setpoint trial on one room, or close it (None, the default)."""
        if room != self.icons.trial_room:
            self.icons.trial_room = room
            self._notify_listeners()

    async def async_start(self) -> None:
        """Subscribe to all configured bridge prefixes on Mosquitto."""
        if not await mqtt.async_wait_for_mqtt_client(self.hass):
            _LOGGER.warning("Danfoss MQTT Companion: MQTT broker not available.")
            return

        for prefix in self.prefixes:
            # Drop what a previous subscription saw, before the broker replays the retained
            # messages of this one.
            self._forget_payloads(prefix)
            for pattern in (
                f"{prefix}/bridge/state",
                f"{prefix}/bridge/devices",
                f"{prefix}/bridge/rooms",
                f"{prefix}/bridge/holidays",
                f"{prefix}/bridge/relays",
                f"{prefix}/bridge/sensor_rooms",
                f"{prefix}/bridge/heat_demand",
                f"{prefix}/bridge/head_schedules",
                f"{prefix}/bridge/cloud",
                f"{prefix}/bridge/response/#",
                f"{prefix}/+",
                f"{prefix}/+/availability",
            ):
                unsub = await mqtt.async_subscribe(self.hass, pattern, self._handle_message)
                self._unsubs.append(unsub)

    async def async_stop(self) -> None:
        """Unsubscribe all MQTT topics and cancel any in-flight bridge RPCs."""
        while self._unsubs:
            unsub = self._unsubs.pop()
            unsub()
        self._last_payloads.clear()
        for fut in list(self._pending_requests.values()):
            if not fut.done():
                fut.set_exception(
                    CompanionBridgeError("bridge_stopped", "Companion stopped before bridge reply")
                )
        self._pending_requests.clear()

    @callback
    def _handle_message(self, msg: Any) -> None:
        self.process_mqtt_message(msg.topic, msg.payload)

    @callback
    def process_mqtt_message(self, topic: str, raw_payload: str | bytes) -> None:
        """Process a single inbound MQTT message (synchronous, callable directly in tests)."""
        matched_prefix: str | None = None
        for p in self.prefixes:
            if topic.startswith(f"{p}/"):
                matched_prefix = p
                break
        if matched_prefix is None:
            return

        suffix = topic[len(matched_prefix) + 1 :]
        self.icons.observe(matched_prefix, suffix, raw_payload)
        if self._is_repeat(topic, suffix, raw_payload):
            return
        if suffix == "bridge/state":
            online = _parse_online_payload(raw_payload)
            if online is not None and self.bridge_online.get(matched_prefix) != online:
                self.bridge_online[matched_prefix] = online
                self._notify_listeners()
            return

        if suffix == "bridge/devices":
            self._ingest_bridge_devices(matched_prefix, raw_payload)
            return

        if suffix == "bridge/rooms":
            self._ingest_bridge_rooms(matched_prefix, raw_payload)
            return

        if suffix == "bridge/holidays":
            self._ingest_bridge_holidays(matched_prefix, raw_payload)
            return

        if suffix == "bridge/relays":
            self._ingest_bridge_relays(matched_prefix, raw_payload)
            return

        if suffix == "bridge/sensor_rooms":
            self._ingest_bridge_sensor_rooms(matched_prefix, raw_payload)
            return

        if suffix == "bridge/heat_demand":
            self._ingest_bridge_heat_demand(matched_prefix, raw_payload)
            return

        if suffix == "bridge/head_schedules":
            self._ingest_bridge_head_schedules(matched_prefix, raw_payload)
            return

        if suffix == "bridge/cloud":
            self._ingest_bridge_cloud(matched_prefix, raw_payload)
            return

        if suffix.startswith("bridge/response/"):
            self._ingest_bridge_response(raw_payload)
            return

        if suffix.startswith("bridge/") or suffix.endswith("/set"):
            return

        if suffix.endswith("/availability"):
            friendly = suffix[: -len("/availability")]
            if "/" in friendly:
                return
            dev_id = self._by_topic_key.get((matched_prefix, friendly))
            online = _parse_online_payload(raw_payload)
            if online is None:
                return
            dev: DanfossDevice | IconDevice | None = self.icons.get(matched_prefix, friendly)
            if dev is None and dev_id is not None:
                dev = self.data.get(dev_id)
            if dev is not None:
                if dev.online != online:
                    dev.online = online
                    self._notify_listeners()
            else:
                self._early_availability[(matched_prefix, friendly)] = online
            return

        if "/" not in suffix:
            self._ingest_device_state(matched_prefix, suffix, raw_payload)

    def _is_repeat(self, topic: str, suffix: str, raw_payload: str | bytes) -> bool:
        """True when ``raw_payload`` is the one last processed on ``topic`` (and record it).

        RPC responses are never filtered: each one settles its own transaction.
        """
        if suffix.startswith("bridge/response/"):
            return False
        if self._last_payloads.get(topic) == raw_payload:
            return True
        self._last_payloads[topic] = raw_payload
        return False

    def _forget_payloads(self, prefix: str, *, devices_only: bool = False) -> None:
        """Forget the last payloads seen under ``prefix`` (only per-device topics if asked)."""
        start = f"{prefix}/"
        bridge = f"{prefix}/bridge/"
        for topic in [t for t in self._last_payloads if t.startswith(start)]:
            if devices_only and topic.startswith(bridge):
                continue
            del self._last_payloads[topic]

    def _store_bridge_view(self, table: dict[str, Any], prefix: str, value: Any) -> None:
        """Store a bridge view for ``prefix``; refresh the entities only if it changed.

        A republish that decodes to the same content (other key order or spacing, …) refreshes
        nothing. The first view seen for a prefix always does.
        """
        if prefix in table and table[prefix] == value:
            return
        table[prefix] = value
        self._notify_listeners()

    def _ingest_bridge_devices(self, prefix: str, raw_payload: str | bytes) -> None:
        try:
            text = raw_payload.decode("utf-8") if isinstance(raw_payload, bytes) else raw_payload
            entries = json.loads(text)
            if not isinstance(entries, list):
                return
        except (ValueError, UnicodeDecodeError):
            return

        seen_for_prefix: set[str] = set()
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            dev = decode_z2m_descriptor(entry)
            if dev is None:
                continue
            friendly = str(entry.get("friendly_name") or dev.name)
            existing = self.data.get(dev.id)
            if existing is not None:
                existing.name = dev.name
                existing.product_id = dev.product_id or existing.product_id
                existing.node_id = dev.node_id or existing.node_id
                existing.mesh_id = dev.mesh_id or existing.mesh_id
            else:
                self.data[dev.id] = dev
            self.device_route[dev.id] = (prefix, friendly)
            self._by_topic_key[(prefix, friendly)] = dev.id
            ext = entry.get("danfoss")
            if isinstance(ext, dict) and ext.get("home_id"):
                self.device_home[dev.id] = str(ext["home_id"])
            if prefix == "danfoss2mqtt" or isinstance(ext, dict):
                self._cloud_bridge_devices.add(dev.id)
            else:
                self._cloud_bridge_devices.discard(dev.id)
            keys = ext.get("set_keys") if isinstance(ext, dict) else None
            if isinstance(keys, list):
                self._advertised_set_keys[dev.id] = frozenset(str(k) for k in keys)
            else:
                self._advertised_set_keys.pop(dev.id, None)
            room_sensor = ext.get("room_sensor") if isinstance(ext, dict) else None
            if room_sensor and isinstance(room_sensor, str | int):
                self.head_room_sensor[dev.id] = str(room_sensor)
            else:
                self.head_room_sensor.pop(dev.id, None)
            cloud_room = ext.get("room_id") if isinstance(ext, dict) else None
            if cloud_room and isinstance(cloud_room, str | int):
                self.head_cloud_room[dev.id] = str(cloud_room)
            else:
                self.head_cloud_room.pop(dev.id, None)
            seen_for_prefix.add(dev.id)

        # Remove stale devices that belonged to this prefix and disappeared from bridge/devices
        stale_ids = [
            dev_id
            for dev_id, (p, _f) in list(self.device_route.items())
            if p == prefix and dev_id not in seen_for_prefix
        ]
        for dev_id in stale_ids:
            p, f = self.device_route.pop(dev_id)
            self._by_topic_key.pop((p, f), None)
            self.device_home.pop(dev_id, None)
            self._cloud_bridge_devices.discard(dev_id)
            self._advertised_set_keys.pop(dev_id, None)
            self.head_room_sensor.pop(dev_id, None)
            self.head_cloud_room.pop(dev_id, None)
            self.valve_calibration.pop(dev_id, None)
            self.data.pop(dev_id, None)

        self.icons.declare(prefix, entries)

        # A device list that changed may have dropped or (re)created devices: a re-created one
        # starts from its descriptor, so its next state / availability must be applied even if it
        # repeats the last one seen on its topic.
        self._forget_payloads(prefix, devices_only=True)
        self._apply_early_messages(prefix)
        self._notify_listeners()

    def _apply_early_messages(self, prefix: str) -> None:
        """Apply the state / availability kept for devices ``bridge/devices`` now declares."""
        for key in [k for k in self._early_states if k[0] == prefix]:
            if (icon := self.icons.get(*key)) is not None:
                self._apply_icon_state(icon, self._early_states.pop(key))
                continue
            dev_id = self._by_topic_key.get(key)
            if dev_id is not None and dev_id in self.data:
                self._decode_state(dev_id, self._early_states.pop(key))
        for key in [k for k in self._early_availability if k[0] == prefix]:
            if (icon := self.icons.get(*key)) is not None:
                icon.online = self._early_availability.pop(key)
                continue
            dev_id = self._by_topic_key.get(key)
            if dev_id is not None and dev_id in self.data:
                self.data[dev_id].online = self._early_availability.pop(key)

    def _apply_icon_state(self, icon: IconDevice, raw_payload: str | bytes) -> bool:
        """Apply a state JSON onto an Icon device; True when it changed what is shown."""
        try:
            payload = json.loads(raw_payload)
        except (ValueError, UnicodeDecodeError):
            return False
        return isinstance(payload, dict) and self.icons.apply_state(icon, payload)

    def _ingest_device_state(self, prefix: str, friendly: str, raw_payload: str | bytes) -> None:
        if (icon := self.icons.get(prefix, friendly)) is not None:
            if self._apply_icon_state(icon, raw_payload):
                self._notify_listeners()
            return
        dev_id = self._by_topic_key.get((prefix, friendly))
        if dev_id is None or dev_id not in self.data:
            self._early_states[(prefix, friendly)] = raw_payload
            return
        # Refresh the entities only when the reading changed what they show: a bridge state also
        # carries fields the Companion does not keep (linkquality, last_seen, …).
        before = copy.deepcopy(self.data[dev_id])
        if self._decode_state(dev_id, raw_payload) and self.data[dev_id] != before:
            self._notify_listeners()

    def _decode_state(self, dev_id: str, raw_payload: str | bytes) -> bool:
        """Apply a device state JSON onto ``self.data[dev_id]``; False unless a JSON object."""
        try:
            text = raw_payload.decode("utf-8") if isinstance(raw_payload, bytes) else raw_payload
            payload = json.loads(text)
            if not isinstance(payload, dict):
                return False
        except (ValueError, UnicodeDecodeError):
            return False

        dev = self.data[dev_id]
        decode_z2m_state(dev, payload)
        window = payload.get("window_open_internal")
        if isinstance(window, str):
            # The library drops it when ``window_open`` is there too (``danfoss2mqtt``), and only
            # this word tells an opening commanded from outside from one the head detected.
            dev.window_open_internal = window.strip().lower()
        calibration = _calibration(payload.get("adaptation_run_status"))
        if calibration is not None:
            self.valve_calibration[dev_id] = calibration
        return True

    def _ingest_bridge_rooms(self, prefix: str, raw_payload: str | bytes) -> None:
        try:
            text = raw_payload.decode("utf-8") if isinstance(raw_payload, bytes) else raw_payload
            rooms = json.loads(text)
            if not isinstance(rooms, list):
                return
        except (ValueError, UnicodeDecodeError):
            return

        # Replace THIS prefix's rooms only; other bridges' rooms are untouched.
        self._store_bridge_view(
            self._rooms_by_prefix,
            prefix,
            {
                str(r["group_id"]): r
                for r in rooms
                if isinstance(r, dict) and r.get("group_id") is not None
            },
        )

    def _ingest_bridge_holidays(self, prefix: str, raw_payload: str | bytes) -> None:
        try:
            text = raw_payload.decode("utf-8") if isinstance(raw_payload, bytes) else raw_payload
            holidays = json.loads(text)
            if not isinstance(holidays, dict):
                return
        except (ValueError, UnicodeDecodeError):
            return
        self._store_bridge_view(self._holidays_by_prefix, prefix, holidays)

    def _ingest_bridge_cloud(self, prefix: str, raw_payload: str | bytes) -> None:
        """Ingest ``bridge/cloud``. Its times move at every poll: only the states refresh."""
        try:
            text = raw_payload.decode("utf-8") if isinstance(raw_payload, bytes) else raw_payload
            document = json.loads(text)
        except (ValueError, UnicodeDecodeError):
            return
        if not isinstance(document, dict):
            return
        read, push = document.get("read"), document.get("push")
        read = read if isinstance(read, dict) else {}
        push = push if isinstance(push, dict) else {}
        reason = document.get("reason")
        reason = reason if reason in _CLOUD_REASONS else None
        self.cloud_heard_at[prefix] = companion_relays._wall_now()
        self.cloud_documents[prefix] = {
            "reason": reason,
            "read": {k: read.get(k) for k in _CLOUD_READ_KEYS},
            "push": {k: push.get(k) for k in _CLOUD_PUSH_KEYS},
        }
        self._store_bridge_view(
            self.cloud_status,
            prefix,
            {
                "cloud_read": read.get("state"),
                "cloud_reason": reason,
                "cloud_push": push.get("state"),
                "devices_kept": read.get("devices_kept"),
            },
        )

    def _ingest_bridge_relays(self, prefix: str, raw_payload: str | bytes) -> None:
        """Ingest ``bridge/relays``, whose shape depends on the bridge.

        - ``danfoss2mqtt``: the room linkage ``{relay_id: [{"room_id", "name", "linked"}]}``;
        - a room coordinator (``pydanfoss-cloud`` >= 0.14.0): the status of the relays it shadows
          or drives on Zigbee2MQTT (``mode``, ``ts``, ``relays: {device: {reported, drive, …}}``),
          kept apart so it never touches the linkage.

        A malformed payload is ignored (the previous view stands); malformed rooms are dropped.
        """
        try:
            text = raw_payload.decode("utf-8") if isinstance(raw_payload, bytes) else raw_payload
            relays = json.loads(text)
            if not isinstance(relays, dict):
                return
        except (ValueError, UnicodeDecodeError):
            return
        if is_relay_status_payload(relays):
            self._ingest_relay_status(prefix, relays)
            return
        clean: dict[str, list[dict[str, Any]]] = {}
        for relay_id, rooms in relays.items():
            if not isinstance(rooms, list):
                continue
            clean[str(relay_id)] = [
                {
                    "room_id": str(r["room_id"]),
                    "name": r.get("name"),
                    "linked": bool(r.get("linked")),
                }
                for r in rooms
                if isinstance(r, dict) and r.get("room_id") is not None
            ]
        self._store_bridge_view(self._relays_by_prefix, prefix, clean)

    def _ingest_relay_status(self, prefix: str, payload: dict[str, Any]) -> None:
        """Store a coordinator's relay status; refresh the entities only when what they show
        changed, or for ``ts`` alone at most every ``RELAY_STATUS_TS_REFRESH_S``."""
        status = normalize_relay_status(payload)
        previous = self._relay_status_by_prefix.get(prefix)
        self._relay_status_by_prefix[prefix] = status
        new_ts = status.get("ts")
        shown_ts = self._relay_status_shown_ts.get(prefix)
        if (
            previous is not None
            and without_ts(previous) == without_ts(status)
            and new_ts is not None
            and shown_ts is not None
            and 0 <= new_ts - shown_ts < RELAY_STATUS_TS_REFRESH_S
        ):
            return
        if new_ts is not None:
            self._relay_status_shown_ts[prefix] = new_ts
        self._notify_listeners()

    def _ingest_bridge_sensor_rooms(self, prefix: str, raw_payload: str | bytes) -> None:
        """Ingest ``bridge/sensor_rooms``: ``{sensor_id: {"home_id", "room_id", "rooms"}}``.

        A malformed payload is ignored (the previous one stands); a malformed entry or room is
        dropped. ``room_id`` None (or missing) means the sensor is in no room.
        """
        try:
            text = raw_payload.decode("utf-8") if isinstance(raw_payload, bytes) else raw_payload
            sensors = json.loads(text)
            if not isinstance(sensors, dict):
                return
        except (ValueError, UnicodeDecodeError):
            return
        clean: dict[str, dict[str, Any]] = {}
        for sensor_id, entry in sensors.items():
            if not isinstance(entry, dict) or not isinstance(entry.get("rooms"), list):
                continue
            room_id = entry.get("room_id")
            clean[str(sensor_id)] = {
                "home_id": None if entry.get("home_id") is None else str(entry["home_id"]),
                "room_id": None if room_id in (None, "") else str(room_id),
                "rooms": [
                    {"room_id": str(r["room_id"]), "name": r.get("name")}
                    for r in entry["rooms"]
                    if isinstance(r, dict) and r.get("room_id") is not None
                ],
            }
        self._store_bridge_view(self._sensor_rooms_by_prefix, prefix, clean)

    def _ingest_bridge_heat_demand(self, prefix: str, raw_payload: str | bytes) -> None:
        try:
            text = raw_payload.decode("utf-8") if isinstance(raw_payload, bytes) else raw_payload
            hd = json.loads(text)
            if not isinstance(hd, dict):
                return
        except (ValueError, UnicodeDecodeError):
            return
        previous = self._heat_demand_by_prefix.get(prefix)
        self._heat_demand_by_prefix[prefix] = hd
        # ``ts`` moves with every publication (the coordinator stamps it to the second): refresh
        # on a change of content, and for ``ts`` alone only every HEAT_DEMAND_TS_REFRESH_S, so the
        # freshness the sensor shows (attribute ``ts``, availability) never lags far.
        new_ts = hd.get("ts")
        shown_ts = self._heat_demand_shown_ts.get(prefix)
        if (
            previous is not None
            and _without_ts(previous) == _without_ts(hd)
            and isinstance(new_ts, int | float)
            and shown_ts is not None
            and 0 <= new_ts - shown_ts < HEAT_DEMAND_TS_REFRESH_S
        ):
            return
        if isinstance(new_ts, int | float):
            self._heat_demand_shown_ts[prefix] = float(new_ts)
        self._notify_listeners()

    def _ingest_bridge_head_schedules(self, prefix: str, raw_payload: str | bytes) -> None:
        """Ingest ``bridge/head_schedules``: ``{head_id: {status, read_at, head, cloud}}``.

        A malformed payload is ignored (the previous one stands); a non-object entry is dropped.
        """
        try:
            text = raw_payload.decode("utf-8") if isinstance(raw_payload, bytes) else raw_payload
            entries = json.loads(text)
            if not isinstance(entries, dict):
                return
        except (ValueError, UnicodeDecodeError):
            return
        self._store_bridge_view(
            self._head_schedules_by_prefix,
            prefix,
            {str(dev_id): entry for dev_id, entry in entries.items() if isinstance(entry, dict)},
        )

    async def async_send_device_set(self, dev_id: str, **kwargs: Any) -> dict[str, Any]:
        """Publish a normalized command to ``<prefix>/<friendly_name>/set`` for ``dev_id``."""
        route = self.device_route.get(dev_id)
        if route is None:
            raise KeyError(f"Unknown device id: {dev_id}")
        self._check_writable(dev_id)
        prefix, friendly = route
        cmd = encode_z2m_set_command(**kwargs)
        await mqtt.async_publish(
            self.hass, f"{prefix}/{friendly}/set", json.dumps(cmd), qos=0, retain=False
        )
        return cmd

    async def async_send_raw_device_set(self, dev_id: str, payload: dict[str, Any]) -> None:
        """Publish a raw JSON payload (e.g. ``weekly_schedule``) to ``<prefix>/<friendly>/set``."""
        route = self.device_route.get(dev_id)
        if route is None:
            raise KeyError(f"Unknown device id: {dev_id}")
        self._check_writable(dev_id)
        prefix, friendly = route
        await mqtt.async_publish(
            self.hass, f"{prefix}/{friendly}/set", json.dumps(payload), qos=0, retain=False
        )

    def _ingest_bridge_response(self, raw_payload: str | bytes) -> None:
        try:
            text = raw_payload.decode("utf-8") if isinstance(raw_payload, bytes) else raw_payload
            resp = json.loads(text)
            if not isinstance(resp, dict):
                return
        except (ValueError, UnicodeDecodeError):
            return
        tx = resp.get("transaction")
        if not isinstance(tx, str):
            return
        fut = self._pending_requests.get(tx)
        if fut is not None and not fut.done():
            fut.set_result(resp)

    async def async_bridge_request(
        self,
        prefix: str,
        action: str,
        payload: dict[str, Any] | None = None,
        *,
        timeout_s: float = BRIDGE_REQUEST_TIMEOUT,
    ) -> dict[str, Any]:
        """Send an RPC on ``<prefix>/bridge/request/<action>`` and await the correlated response."""
        if prefix not in self.prefixes:
            raise CompanionBridgeError("bridge_unknown", f"unknown bridge prefix: {prefix}")
        if not self.bridge_online.get(prefix, False):
            raise CompanionBridgeError("bridge_offline", f"bridge {prefix} is offline")
        tx = uuid.uuid4().hex
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[dict[str, Any]] = loop.create_future()
        self._pending_requests[tx] = fut
        body = {**(payload or {}), "transaction": tx}
        try:
            await mqtt.async_publish(
                self.hass,
                f"{prefix}/bridge/request/{action}",
                json.dumps(body),
                qos=1,
                retain=False,
            )
            async with asyncio.timeout(timeout_s):
                resp = await fut
        except TimeoutError as err:
            raise CompanionBridgeError(
                "bridge_timeout",
                f"bridge {prefix} did not reply to {action} within {timeout_s:.0f}s",
            ) from err
        finally:
            self._pending_requests.pop(tx, None)

        if resp.get("status") != "ok":
            err_code = resp.get("code") or (
                resp.get("status") if resp.get("status") not in (None, "error") else None
            )
            raise CompanionBridgeError(
                str(err_code or "bridge_error"),
                str(resp.get("error") or f"bridge {prefix} refused {action}"),
                errors=resp.get("errors") if isinstance(resp.get("errors"), list) else None,
                day=str(resp["day"]) if resp.get("day") is not None else None,
            )
        data = resp.get("data")
        if isinstance(data, dict):
            return data
        return {k: v for k, v in resp.items() if k not in ("status", "transaction")}
