"""Boiler relays driven by a room coordinator: read-only entities from ``<prefix>/bridge/relays``.

The ``danfoss-room-coordinator`` add-on (``pydanfoss-cloud`` >= 0.14.0, its
``docs/relay-zigbee2mqtt.md``) publishes, for every boiler relay paired to Zigbee2MQTT that it
shadows or drives, the relay's own reported state, the drive's target and reason, its mode and
its alarms. This module decodes that payload and exposes it, per relay, as Home Assistant
entities and Repairs.

Rules (``docs/architecture/companion-contract.md`` §3):

- **Read only.** Nothing here publishes anything; no entity commands a relay.
- **Never a state the relay did not report.** The reported-state entity reads the relay's own
  ``reported`` only; ``target`` / ``commanded`` / ``would_command`` are shown as such, elsewhere.
  ``null`` is unknown, never off.
- **Unavailable rather than stale.** An entity is available only while the coordinator's bridge
  is online, the payload carries ``ts`` and ``valid_for_s`` and is younger than ``valid_for_s``,
  and the relay is still listed. Missing freshness fields fail closed. The entities re-check this
  on a timer, so a coordinator that stops publishing turns them unavailable without any new message.

Same-topic dedup (2.4.5) still applies upstream (``MqttCompanionCoordinator._is_repeat``); on top,
since ``ts`` and a few counters move with every publication, the Companion refreshes its entities
only when the decoded view changes, or at most every ``RELAY_STATUS_TS_REFRESH_S`` for ``ts`` alone.
"""

from __future__ import annotations

import hashlib
import time
from collections.abc import Callable, Mapping
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.core import CALLBACK_TYPE, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.event import async_track_time_interval

from .const import DOMAIN

if TYPE_CHECKING:
    from .mqtt_companion import MqttCompanionCoordinator

# Alarm names of the coordinator's drive status (``pydanfoss_cloud.relay_drive``, design §5.4).
RELAY_ALARMS: tuple[str, ...] = (
    "not_following",
    "decision_unknown",
    "external_change",
    "relay_unavailable",
    "relay_state_unknown",
    "rate_limited",
    "source_offline",
    "cannot_send",
    "off_with_demand",
    "on_without_demand",
)
# Raised as a Repair while the relay is ARMED (driven). Left out: ``rate_limited`` (the guard
# holding the relay in its state, as designed) and ``on_without_demand`` (energy, not comfort or
# safety). In shadow mode no alarm raises a Repair: ``off_with_demand`` is then expected (the
# relay is not driven) and would fire every heating period.
RELAY_REPAIR_ALARMS: frozenset[str] = frozenset(
    {
        "not_following",
        "decision_unknown",
        "external_change",
        "relay_unavailable",
        "relay_state_unknown",
        "source_offline",
        "cannot_send",
        "off_with_demand",
    }
)
# Among those, the ones that may leave rooms cold or the boiler not following: severity ERROR.
RELAY_CRITICAL_ALARMS: frozenset[str] = frozenset(
    {"not_following", "off_with_demand", "relay_unavailable", "cannot_send"}
)

RELAY_REASONS: tuple[str, ...] = (
    "demand",
    "hold_unknown",
    "waiting",
    "fail_safe",
    "anti_flap",
    "rate_limited",
)
REASON_OTHER = "other"

# ``ts`` moves with every publication: with the decoded view unchanged, the entities are refreshed
# for it at most this often (s).
RELAY_STATUS_TS_REFRESH_S = 60
# How often the entities re-check their freshness without any new message (s).
RELAY_STATUS_RECHECK_S = 30


def _wall_now() -> float:
    """Unix time (patched in tests)."""
    return time.time()


def _on_off(value: Any) -> str | None:
    """``"ON"`` / ``"OFF"`` from the payload; anything else is unknown (never guessed)."""
    if isinstance(value, str):
        up = value.strip().upper()
        if up in ("ON", "OFF"):
            return up
    return None


def _int_or_none(value: Any) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return int(value)


def is_relay_status_payload(obj: Any) -> bool:
    """True for the room coordinator's ``bridge/relays`` (not ``danfoss2mqtt``'s room linkage).

    The coordinator's payload is an object with a ``relays`` object and a ``mode``; the
    ``danfoss2mqtt`` linkage is ``{relay_id: [rooms]}`` whose values are all lists.
    """
    return isinstance(obj, dict) and isinstance(obj.get("relays"), dict) and "mode" in obj


def _clean_relay(entry: Mapping[str, Any]) -> dict[str, Any]:
    raw_drive = entry.get("drive")
    drive: dict[str, Any] = raw_drive if isinstance(raw_drive, dict) else {}
    armed = drive.get("armed") is True
    alarms_raw = drive.get("alarms")
    alarms = sorted({str(a) for a in alarms_raw}) if isinstance(alarms_raw, list) else []
    pending = drive.get("pending")
    history = drive.get("history")
    rooms = entry.get("rooms")
    name = entry.get("name")
    return {
        "name": str(name) if isinstance(name, str) and name else None,
        # The relay's OWN report, and nothing else.
        "reported": _on_off(entry.get("reported")),
        "unknown_reason": entry.get("unknown_reason"),
        "has_drive": bool(drive),
        "armed": armed,
        "writes": str(drive.get("writes") or ("relay" if armed else "none")),
        "wanted": _on_off(drive.get("wanted")),
        "target": _on_off(drive.get("target")),
        "reason": drive.get("reason") if isinstance(drive.get("reason"), str) else None,
        # What the coordinator sent (armed) or would have sent (shadow): labelled as such.
        "commanded": _on_off(drive.get("commanded")) if armed else None,
        "would_command": None if armed else _on_off(drive.get("would_command")),
        "pending": (
            {"target": _on_off(pending.get("target")), "attempts": pending.get("attempts")}
            if isinstance(pending, dict)
            else None
        ),
        "last_result": drive.get("last_result"),
        "switches_last_hour": _int_or_none(drive.get("switches_last_hour")),
        "alarms": alarms,
        "history": [h for h in history if isinstance(h, dict)][-10:]
        if isinstance(history, list)
        else [],
        "rooms": [
            {
                k: r.get(k)
                for k in (
                    "room_id",
                    "name",
                    "calling",
                    "heads",
                    "heads_calling",
                    "heads_unknown",
                    "heads_offline",
                )
            }
            for r in rooms
            if isinstance(r, dict)
        ]
        if isinstance(rooms, list)
        else [],
    }


def normalize_relay_status(obj: Mapping[str, Any]) -> dict[str, Any]:
    """The coordinator's ``bridge/relays`` reduced to what the entities show.

    Volatile counters (``stats``, ``pending.age_s``, ``unknown_for_s``) are dropped so that two
    publications with the same meaning compare equal, except for ``ts``.
    """
    relays = obj.get("relays") or {}
    ts = obj.get("ts")
    valid = obj.get("valid_for_s")
    return {
        "ts": float(ts) if isinstance(ts, int | float) and not isinstance(ts, bool) else None,
        "valid_for_s": (
            float(valid) if isinstance(valid, int | float) and not isinstance(valid, bool) else None
        ),
        "mode": obj.get("mode"),
        "writes": obj.get("writes"),
        "drive_enabled": obj.get("drive_enabled") is True,
        "source": obj.get("source"),
        "source_online": obj.get("source_online"),
        "relays": {
            str(key): _clean_relay(entry)
            for key, entry in relays.items()
            if isinstance(entry, dict)
        },
    }


def without_ts(status: Mapping[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in status.items() if k != "ts"}


def status_is_fresh(
    companion: MqttCompanionCoordinator, prefix: str, now: float | None = None
) -> bool:
    """True while ``prefix``'s relay status is usable (bridge online, payload younger than its
    validity). Fails closed: no payload, no ``ts`` or no ``valid_for_s`` is not fresh."""
    if not companion.bridge_online.get(prefix, False):
        return False
    status = companion.relay_status_by_prefix.get(prefix)
    if not status:
        return False
    ts, valid = status.get("ts"), status.get("valid_for_s")
    if ts is None or valid is None:
        return False
    age = (_wall_now() if now is None else now) - ts
    return age <= valid


def relay_view(
    companion: MqttCompanionCoordinator, prefix: str, key: str, now: float | None = None
) -> dict[str, Any] | None:
    """The relay's decoded entry while fresh and listed; ``None`` otherwise (unavailable)."""
    if not status_is_fresh(companion, prefix, now):
        return None
    status = companion.relay_status_by_prefix.get(prefix) or {}
    relay = (status.get("relays") or {}).get(key)
    return relay if isinstance(relay, dict) else None


def relay_slug(prefix: str, key: str) -> str:
    """Stable, opaque id for a relay (the device key may be an IEEE address)."""
    return hashlib.sha256(f"{prefix}\0{key}".encode()).hexdigest()[:16]


# --- entities ----------------------------------------------------------------------------------


class CompanionRelayEntity(Entity):
    """Base: one coordinator relay (``prefix``, device key), read only."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _suffix = "relay"

    def __init__(
        self,
        entry_id: str,
        companion: MqttCompanionCoordinator,
        prefix: str,
        key: str,
    ) -> None:
        self._companion = companion
        self._prefix = prefix
        self._key = key
        slug = relay_slug(prefix, key)
        self._attr_unique_id = f"{entry_id}_coordinator_relay_{slug}_{self._suffix}"
        relay = (companion.relay_status_by_prefix.get(prefix) or {}).get("relays", {}).get(key)
        name = relay.get("name") if isinstance(relay, dict) else None
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, f"coordinator_relay_{slug}")},
            name=name or "Boiler relay",
            manufacturer="Danfoss",
            model="Boiler relay (room coordinator, Zigbee2MQTT)",
            model_id="014G2479",
        )
        self._last_available: bool | None = None

    @property
    def _relay(self) -> dict[str, Any] | None:
        return relay_view(self._companion, self._prefix, self._key)

    @property
    def available(self) -> bool:
        return self._relay is not None

    async def async_added_to_hass(self) -> None:
        @callback
        def _on_update() -> None:
            self._last_available = self.available
            self.async_write_ha_state()

        @callback
        def _recheck(_now: datetime) -> None:
            # Freshness ages without any message: re-render only when availability flips.
            if self.available != self._last_available:
                _on_update()

        self.async_on_remove(self._companion.async_add_listener(_on_update))
        self.async_on_remove(
            async_track_time_interval(
                self.hass, _recheck, timedelta(seconds=RELAY_STATUS_RECHECK_S)
            )
        )
        self._last_available = self.available


class CompanionRelayReported(CompanionRelayEntity, BinarySensorEntity):
    """The relay's own reported on/off. ``None`` (unknown) when the relay reported nothing."""

    _attr_device_class = BinarySensorDeviceClass.RUNNING
    _attr_translation_key = "coordinator_relay_reported"
    _suffix = "reported"

    @property
    def is_on(self) -> bool | None:
        relay = self._relay
        if relay is None or relay["reported"] is None:
            return None
        return bool(relay["reported"] == "ON")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        relay = self._relay or {}
        return {"unknown_reason": relay.get("unknown_reason")}


class CompanionRelayProblem(CompanionRelayEntity, BinarySensorEntity):
    """On while the coordinator raises any alarm for the relay; the list is an attribute."""

    _attr_device_class = BinarySensorDeviceClass.PROBLEM
    _attr_translation_key = "coordinator_relay_problem"
    _suffix = "problem"

    @property
    def is_on(self) -> bool | None:
        relay = self._relay
        if relay is None:
            return None
        return bool(relay["alarms"])

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        relay = self._relay or {}
        alarms = list(relay.get("alarms") or [])
        attrs: dict[str, Any] = {"alarms": alarms, "armed": relay.get("armed")}
        attrs.update({name: name in alarms for name in RELAY_ALARMS})
        return attrs


class CompanionRelayTarget(CompanionRelayEntity, SensorEntity):
    """The drive's target (what it commands when armed, what it would command in shadow)."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = ["on", "off"]
    _attr_translation_key = "coordinator_relay_target"
    _suffix = "target"

    @property
    def native_value(self) -> str | None:
        relay = self._relay
        if relay is None or relay["target"] is None:
            return None
        return str(relay["target"]).lower()

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        relay = self._relay or {}
        attrs: dict[str, Any] = {
            "armed": relay.get("armed"),
            "wanted": relay.get("wanted"),
            "reason": relay.get("reason"),
            "pending": relay.get("pending"),
            "last_result": relay.get("last_result"),
            "switches_last_hour": relay.get("switches_last_hour"),
            "unknown_reason": relay.get("unknown_reason"),
            "rooms": relay.get("rooms") or [],
            "history": relay.get("history") or [],
        }
        if relay.get("armed"):
            attrs["commanded"] = relay.get("commanded")
        else:
            attrs["would_command"] = relay.get("would_command")
        return attrs


class CompanionRelayReason(CompanionRelayEntity, SensorEntity):
    """Why the drive wants its target (``demand``, ``fail_safe``, ``anti_flap``, …)."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = [*RELAY_REASONS, REASON_OTHER]
    _attr_translation_key = "coordinator_relay_reason"
    _suffix = "reason"

    @property
    def native_value(self) -> str | None:
        relay = self._relay
        if relay is None or relay["reason"] is None:
            return None
        reason = str(relay["reason"])
        return reason if reason in RELAY_REASONS else REASON_OTHER

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        relay = self._relay or {}
        return {"raw": relay.get("reason")}


class CompanionRelayMode(CompanionRelayEntity, SensorEntity):
    """``shadow`` (read only, never commanded) or ``drive`` (armed: the coordinator commands it)."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = ["shadow", "drive"]
    _attr_translation_key = "coordinator_relay_mode"
    _suffix = "mode"

    @property
    def native_value(self) -> str | None:
        relay = self._relay
        if relay is None:
            return None
        return "drive" if relay["armed"] else "shadow"

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        relay = self._relay or {}
        status = self._companion.relay_status_by_prefix.get(self._prefix) or {}
        return {
            "armed": relay.get("armed"),
            "writes": relay.get("writes"),
            "drive_enabled": status.get("drive_enabled"),
            "source": status.get("source"),
            "source_online": status.get("source_online"),
            "ts": status.get("ts"),
            "valid_for_s": status.get("valid_for_s"),
        }


BINARY_SENSOR_CLASSES: tuple[type[CompanionRelayEntity], ...] = (
    CompanionRelayReported,
    CompanionRelayProblem,
)
SENSOR_CLASSES: tuple[type[CompanionRelayEntity], ...] = (
    CompanionRelayTarget,
    CompanionRelayReason,
    CompanionRelayMode,
)


@callback
def async_track_relay_entities(
    entry_id: str,
    companion: MqttCompanionCoordinator,
    classes: tuple[type[CompanionRelayEntity], ...],
    add: Callable[[list[Any]], None],
) -> CALLBACK_TYPE:
    """Create the relay entities now and as relays appear on ``bridge/relays``; return the unsub.

    A relay that leaves the payload keeps its entities (unavailable): nothing is deleted on the
    word of one publication.
    """
    known: set[tuple[str, str]] = set()

    @callback
    def _sync() -> None:
        added: list[Any] = []
        for prefix, status in companion.relay_status_by_prefix.items():
            for key in status.get("relays") or {}:
                if (prefix, key) in known:
                    continue
                known.add((prefix, key))
                added.extend(cls(entry_id, companion, prefix, key) for cls in classes)
        if added:
            add(added)

    _sync()
    return companion.async_add_listener(_sync)
