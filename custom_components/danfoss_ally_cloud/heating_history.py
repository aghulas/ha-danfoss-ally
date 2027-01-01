"""Circuits and recorder history behind the heating indicators (contract §3.7). Read only.

The computation is in ``heating_indicators`` (pure). Here: which heads share a boiler relay, which
entities hold their history, and reading it from the recorder off the event loop.

- **Valve and temperature**: statistics. The 15-minute step averages the recorder's 5-minute
  statistics, which it purges like the states (10 days by default); the hourly step reads the
  long-term ones, kept for good.
- **Setpoint**: statistics of the thermostat's "active setpoint" sensor. A step they do not cover
  (before that sensor existed, or while it was disabled) is read in the recorded states of the
  thermostat, hence within the recorder's retention.
"""

from __future__ import annotations

from collections.abc import Collection, Iterable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import TYPE_CHECKING, Any

from homeassistant.const import UnitOfTemperature
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from homeassistant.util.unit_conversion import TemperatureConverter

from . import heating_indicators as hi
from .companion_relays import relay_slug
from .const import DATA_COORDINATOR, DOMAIN
from .heating_bottleneck import bottlenecks
from .heating_pairs import compare_heads, divide
from .heating_regulation import regulation
from .heating_weather import add_weather
from .ops_common import OperationError
from .ops_views import _sensor_rooms
from .sensor import ACTIVE_SETPOINT

if TYPE_CHECKING:
    from homeassistant.components.recorder import Recorder
    from pydanfoss_cloud import DanfossDevice

    from .coordinator import DanfossCoordinator

# step -> (seconds, recorder period, values needed to make a step)
STEPS: dict[str, tuple[float, str, int]] = {
    "15min": (900.0, "5minute", 2),
    "hour": (hi.HOUR_S, "hour", 1),
}
DEFAULT_PERIOD_DAYS = 14
MAX_PERIOD_DAYS = 35
# Statistics read per query: a whole circuit at once would hold every 5-minute row in memory.
_IDS_PER_QUERY = 10
# A room sensor's temperature replaces the head's own only if its history is about as complete.
_SENSOR_MIN_SHARE = 0.8


# --- Circuits -----------------------------------------------------------------------------------


def _heads_of(coordinator: DanfossCoordinator, group_id: str) -> list[str]:
    return [
        head_id
        for head_id in coordinator.room_members(group_id)
        if (dev := coordinator.data.get(head_id)) is not None and dev.is_head
    ]


def _room(coordinator: DanfossCoordinator, target_id: str, head_ids: list[str]) -> dict[str, Any]:
    """A room of a circuit: a schedule group, or an isolated head standing for its room."""
    if target_id in coordinator.rooms:
        return {
            "target": {"type": "room", "id": target_id},
            "name": coordinator.rooms[target_id].name,
            "head_ids": head_ids,
        }
    return {
        "target": {"type": "device", "id": target_id},
        "name": coordinator.data[target_id].name,
        "head_ids": head_ids,
    }


def _cloud_rooms(
    coordinator: DanfossCoordinator, listed: Iterable[dict[str, Any]]
) -> tuple[list[dict], list[dict]]:
    """Rooms linked to a relay in the Danfoss account -> (resolved rooms, unresolved ones).

    The link carries Tuya *room* ids, not schedule groups. The exact way from one to the other is
    the room id ``danfoss2mqtt`` publishes for each head (``danfoss.room_id``). Names are not used:
    they differ too often, and a wrong room would distort the whole circuit. Without that id
    (direct cloud, older bridge) the room is returned as unresolved.
    """
    companion = getattr(coordinator, "companion", None)
    head_room: dict[str, str] = companion.head_cloud_room if companion is not None else {}
    by_target: dict[str, list[str]] = {}
    unresolved = []
    for room in listed:
        if not room.get("linked"):
            continue
        room_id = str(room.get("room_id"))
        heads = [
            head_id
            for head_id, own in head_room.items()
            if own == room_id and (dev := coordinator.data.get(head_id)) is not None and dev.is_head
        ]
        if not heads:
            unresolved.append({"room_id": room_id, "name": room.get("name")})
        for head_id in heads:
            by_target.setdefault(coordinator.group_of(head_id) or head_id, []).append(head_id)
    return [_room(coordinator, t, heads) for t, heads in by_target.items()], unresolved


def _coordinator_rooms(
    coordinator: DanfossCoordinator, listed: Iterable[dict[str, Any]]
) -> tuple[list[dict], list[dict]]:
    """Rooms a room coordinator attaches to a relay: already schedule-group ids."""
    resolved, unresolved = [], []
    for room in listed:
        room_id = str(room.get("room_id"))
        heads = _heads_of(coordinator, room_id) if room_id in coordinator.rooms else []
        if heads:
            resolved.append(_room(coordinator, room_id, heads))
        else:
            unresolved.append({"room_id": room_id, "name": room.get("name")})
    return resolved, unresolved


@dataclass(slots=True)
class _Circuit:
    payload: dict[str, Any]
    # Unique ids of the entity that records the relay's on/off, in order of preference.
    relay_unique_ids: tuple[str, ...] = ()


def _circuits(store: dict, entry_id: str | None = None) -> list[_Circuit]:
    coordinator: DanfossCoordinator = store[DATA_COORDINATOR]
    companion = getattr(coordinator, "companion", None)
    statuses = companion.relay_status_by_prefix if companion is not None else {}
    attached: dict[str, tuple[str, dict[str, Any]]] = {
        key: (prefix, entry)
        for prefix, status in statuses.items()
        for key, entry in (status.get("relays") or {}).items()
    }

    def build(
        circuit_id: str, name: str | None, source: str, rooms: tuple[list, list], *uids: str
    ) -> _Circuit:
        payload = {
            "id": circuit_id,
            "kind": "relay",
            "source": source,
            "name": name,
            "rooms": sorted(rooms[0], key=lambda r: str(r["name"]).casefold()),
            "unresolved_rooms": rooms[1],
        }
        return _Circuit(payload, uids)

    def reported(prefix: str, key: str) -> str:
        return f"{entry_id}_coordinator_relay_{relay_slug(prefix, key)}_reported"

    out = []
    for dev in coordinator.data.values():
        if not dev.is_relay:
            continue
        own = f"{dev.id}_boiler_relay"
        # The room coordinator names a relay by its Zigbee2MQTT name or its address.
        key = next((k for k in (dev.id, dev.name) if k in attached), None)
        linked = coordinator.relay_rooms.get(dev.id)
        if key is not None and not linked:
            prefix, entry = attached.pop(key)
            rooms = _coordinator_rooms(coordinator, entry.get("rooms") or [])
            uids = (reported(prefix, key), own)
            out.append(build(f"relay:{dev.id}", dev.name, "coordinator", rooms, *uids))
        else:
            rooms = _cloud_rooms(coordinator, linked or [])
            out.append(build(f"relay:{dev.id}", dev.name, "cloud", rooms, own))
    for key, (prefix, entry) in attached.items():
        rooms = _coordinator_rooms(coordinator, entry.get("rooms") or [])
        circuit_id = f"coordinator:{relay_slug(prefix, key)}"
        name = entry.get("name") or key
        out.append(build(circuit_id, name, "coordinator", rooms, reported(prefix, key)))
    return sorted(out, key=lambda c: str(c.payload["name"]).casefold())


def has_circuit(store: dict, circuit_id: str) -> bool:
    return any(c.payload["id"] == circuit_id for c in _circuits(store))


def circuits_payload(store: dict) -> dict[str, Any]:
    """Heating circuits known from the boiler relays (contract §3.7)."""
    return {"circuits": [c.payload for c in _circuits(store)]}


def _chosen_circuit(store: dict, targets: Iterable[dict[str, Any]]) -> _Circuit:
    """A circuit made of the rooms the user picked: no relay needed."""
    coordinator: DanfossCoordinator = store[DATA_COORDINATOR]
    rooms: dict[str, dict[str, Any]] = {}
    for target in targets:
        target_id = str(target.get("id") or "")
        dev = coordinator.data.get(target_id)
        if target.get("type") == "room" and target_id in coordinator.rooms:
            rooms[target_id] = _room(coordinator, target_id, _heads_of(coordinator, target_id))
        elif target.get("type") == "device" and dev is not None and dev.is_head:
            if coordinator.group_of(target_id) is not None:
                raise OperationError("grouped_device", "this head belongs to a room: target it")
            rooms[target_id] = _room(coordinator, target_id, [target_id])
        else:
            raise OperationError("unknown_target", f"room or head not found: {target_id}")
    if not rooms:
        raise OperationError("unknown_target", "no room given")
    payload = {
        "id": None,
        "kind": "rooms",
        "source": "request",
        "name": None,
        "rooms": list(rooms.values()),
        "unresolved_rooms": [],
    }
    return _Circuit(payload)


def _find_circuit(
    store: dict,
    circuit_id: str | None,
    targets: Iterable[dict[str, Any]] | None,
    entry_id: str | None = None,
) -> _Circuit:
    """The circuit asked for: that of a relay, or the rooms the user picked."""
    if (circuit_id is None) == (targets is None):
        raise OperationError("unknown_target", "give either a circuit or targets")
    if targets is not None:
        return _chosen_circuit(store, targets)
    found = [c for c in _circuits(store, entry_id) if c.payload["id"] == circuit_id]
    if not found:
        raise OperationError("unknown_target", f"circuit not found: {circuit_id}")
    return found[0]


def circuit_rooms(
    store: dict, circuit_id: str | None, targets: Iterable[dict[str, Any]] | None
) -> list[dict[str, Any]]:
    """Rooms of a circuit as they are now."""
    rooms: list[dict[str, Any]] = _find_circuit(store, circuit_id, targets).payload["rooms"]
    return rooms


def head_names(store: dict, head_ids: Iterable[str]) -> dict[str, str]:
    """Names of the heads that are still known."""
    data = store[DATA_COORDINATOR].data
    return {head_id: data[head_id].name for head_id in head_ids if head_id in data}


def describe_scope(
    store: dict,
    circuit_id: str | None,
    targets: Iterable[dict[str, Any]] | None,
    head_id: str | None,
) -> dict[str, Any]:
    """Names and heads of a circuit, for the journal; ``head_name`` is None if not in it."""
    payload = _find_circuit(store, circuit_id, targets).payload
    heads = [head for room in payload["rooms"] for head in room["head_ids"]]
    data = store[DATA_COORDINATOR].data
    return {
        "circuit_name": payload["name"],
        "head_name": data[head_id].name if head_id in heads else None,
        "scope_heads": heads,
    }


# --- Entities that hold the history ---------------------------------------------------------------


@dataclass(slots=True)
class _Head:
    dev: DanfossDevice
    room: dict[str, Any]
    valve: str | None
    temperature: str | None
    sensor_temperature: str | None
    setpoint: str | None
    climate: str | None
    calibration: str | None = None
    # For ``regulation`` only. The sensor declared for the room, even one absent from the fleet.
    sensor_linked: bool = False
    linked_temperature: str | None = None
    room_heads: tuple[str, ...] = ()  # those outside the circuit or the fleet included


def _reading_id(
    registry: er.EntityRegistry, coordinator: DanfossCoordinator, dev_id: str, *props: str
) -> str | None:
    """Temperature entity of a device: this integration's, else Zigbee2MQTT's.

    By unique id, never by entity id: those get renamed.
    """
    own = registry.async_get_entity_id("sensor", DOMAIN, f"{dev_id}_temperature")
    companion = getattr(coordinator, "companion", None)
    route = companion.device_route.get(dev_id) if companion is not None else None
    if own is not None or route is None:
        return own
    found = (
        registry.async_get_entity_id("sensor", "mqtt", f"{dev_id}_{prop}_{route[0]}")
        for prop in props
    )
    return next((entity_id for entity_id in found if entity_id is not None), None)


def _room_heads(coordinator: DanfossCoordinator, target_id: str, head_id: str) -> tuple[str, ...]:
    """Every head of a head's room: its schedule group and its Danfoss room, where known.

    A member absent from the fleet is kept: without it the room is incomplete.
    """
    companion = getattr(coordinator, "companion", None)
    cloud_room: dict[str, str] = companion.head_cloud_room if companion is not None else {}
    own = cloud_room.get(head_id)
    same_room = [i for i, room in cloud_room.items() if own is not None and room == own]
    return tuple(
        dict.fromkeys(
            i
            for i in (head_id, *coordinator.room_members(target_id), *same_room)
            if (dev := coordinator.data.get(i)) is None or dev.is_head
        )
    )


@callback
def _resolve_heads(hass: HomeAssistant, store: dict, circuit: _Circuit) -> list[_Head]:
    coordinator: DanfossCoordinator = store[DATA_COORDINATOR]
    registry = er.async_get(hass)
    companion = getattr(coordinator, "companion", None)
    calibration = companion.valve_calibration if companion is not None else {}
    sensor_of = {room: sensor for sensor, room in _sensor_rooms(coordinator).items()}
    # The direct-cloud coordinator knows no link.
    declared: dict[str, str] = getattr(coordinator, "declared_sensors", dict)()
    heads = []
    for room in circuit.payload["rooms"]:
        target_id = room["target"]["id"]
        sensor = sensor_of.get(target_id)
        setpoint = registry.async_get_entity_id(
            "sensor", DOMAIN, f"{target_id}_{ACTIVE_SETPOINT.key}"
        )
        climate = registry.async_get_entity_id("climate", DOMAIN, target_id)
        sensor_temperature = (
            _reading_id(registry, coordinator, sensor, "temperature") if sensor else None
        )
        linked = declared.get(target_id)
        linked_temperature = (
            _reading_id(registry, coordinator, linked, "temperature") if linked else None
        )
        heads += [
            _Head(
                dev=coordinator.data[head_id],
                room=room,
                valve=registry.async_get_entity_id("sensor", DOMAIN, f"{head_id}_valve_opening"),
                temperature=_reading_id(registry, coordinator, head_id, "local_temperature"),
                sensor_temperature=sensor_temperature,
                setpoint=setpoint,
                climate=climate,
                calibration=calibration.get(head_id),
                sensor_linked=linked is not None,
                linked_temperature=linked_temperature,
                room_heads=_room_heads(coordinator, target_id, head_id),
            )
            for head_id in room["head_ids"]
        ]
    return heads


# --- Reading the recorder (in its executor) -------------------------------------------------------


@dataclass(slots=True)
class _History:
    statistics: dict[str, dict[float, float]]
    thermostats: dict[str, dict[float, float]]  # setpoints in the recorded thermostat states
    relay_on: dict[float, float] | None


def _read_statistics(
    hass: HomeAssistant, ids: list[str], start: datetime, end: datetime, step: str
) -> dict[str, dict[float, float]]:
    from homeassistant.components.recorder.statistics import statistics_during_period

    step_s, period, needed = STEPS[step]
    out: dict[str, dict[float, float]] = {}
    for i in range(0, len(ids), _IDS_PER_QUERY):
        rows_by_id = statistics_during_period(
            hass,
            start,
            end,
            set(ids[i : i + _IDS_PER_QUERY]),
            period,  # type: ignore[arg-type]
            {"temperature": UnitOfTemperature.CELSIUS},
            {"mean"},
        )
        for statistic_id, rows in rows_by_id.items():
            samples = ((r["start"], mean) for r in rows if (mean := r.get("mean")) is not None)
            out[statistic_id] = hi.resample(samples, step_s, needed)
    return out


def _read_history(
    hass: HomeAssistant,
    statistic_ids: list[str],
    climates: list[str],
    relay: str | None,
    start: datetime,
    end: datetime,
    step: str,
) -> _History:
    from homeassistant.components.recorder import history

    unit = hass.config.units.temperature_unit

    def setpoint(state: Any) -> float | None:
        value = state.attributes.get("temperature")
        if state.state == "off" or not isinstance(value, int | float):
            return None
        return TemperatureConverter.convert(float(value), unit, UnitOfTemperature.CELSIUS)

    def on(state: Any) -> float | None:
        return {"on": 1.0, "off": 0.0}.get(state.state)

    entity_ids = [*climates, *([relay] if relay else [])]
    # Every recorded state: a setpoint change alone leaves the thermostat's state unchanged.
    recorded: dict[str, list[Any]] = (
        history.get_significant_states(
            hass, start, end, entity_ids, significant_changes_only=False, no_attributes=False
        )
        if entity_ids
        else {}
    )
    step_s = STEPS[step][0]

    def means(entity_id: str, value: Any) -> dict[float, float]:
        changes = [(s.last_updated.timestamp(), value(s)) for s in recorded.get(entity_id, [])]
        return hi.step_means(changes, start.timestamp(), end.timestamp(), step_s)

    return _History(
        statistics=_read_statistics(hass, statistic_ids, start, end, step),
        thermostats={entity_id: means(entity_id, setpoint) for entity_id in climates},
        relay_on=means(relay, on) if relay else None,
    )


# --- Analysis -----------------------------------------------------------------------------------


def _window(period_days: int, days: list[date] | None) -> tuple[date, date]:
    """First day read and the day after the last one: whole days only, so never today."""
    today = dt_util.now().date()
    if days is None:
        return today - timedelta(days=period_days), today
    if not days or min(days) < today - timedelta(days=MAX_PERIOD_DAYS) or max(days) >= today:
        raise OperationError(
            "invalid_period", f"days must be past days, at most {MAX_PERIOD_DAYS} days ago"
        )
    return min(days), max(days) + timedelta(days=1)


def _setpoint(head: _Head, history: _History) -> dict[float, float]:
    """Setpoint of a head's thermostat, step by step: the statistics first."""
    return {
        **history.thermostats.get(head.climate or "", {}),
        **history.statistics.get(head.setpoint or "", {}),
    }


def _head_series(head: _Head, history: _History) -> hi.HeadSeries:
    own = history.statistics.get(head.temperature or "", {})
    sensor = history.statistics.get(head.sensor_temperature or "", {})
    use_sensor = bool(sensor) and len(sensor) >= _SENSOR_MIN_SHARE * len(own)
    return hi.HeadSeries(
        head_id=head.dev.id,
        valve=history.statistics.get(head.valve or "", {}),
        temperature=sensor if use_sensor else own,
        setpoint=_setpoint(head, history),
        room_sensor=use_sensor,
        sensor=head.sensor_temperature if use_sensor else None,
        own=own,
        calibration=head.calibration,
        linked=(
            history.statistics.get(head.linked_temperature or "", {})
            if head.sensor_linked
            else None
        ),
        linked_sensor=head.linked_temperature,
        covered=head.dev.radiator_covered is True,
        room=head.room_heads,
    )


def _recorder(hass: HomeAssistant) -> Recorder:
    if "recorder" not in hass.config.components:
        raise OperationError("recorder_unavailable", "the recorder integration is not loaded")
    from homeassistant.components.recorder import get_instance

    return get_instance(hass)


def keep_days(hass: HomeAssistant) -> int:
    """Days the recorder keeps in detail."""
    return _recorder(hass).keep_days


async def analysis(
    hass: HomeAssistant,
    store: dict,
    *,
    circuit_id: str | None = None,
    targets: list[dict[str, Any]] | None = None,
    step: str = "15min",
    period_days: int = DEFAULT_PERIOD_DAYS,
    days: list[date] | None = None,
    exclude_days: Iterable[date] = (),
    start_hour: int | None = None,
    end_hour: int | None = None,
    ready_at: time | None = None,
    window: tuple[date, date] | None = None,
    volumes: Collection[dict[str, Any]] | None = None,
    facts_of: Collection[str] = (),
    probes: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Indicators of a circuit and of its radiators over past days (contract §3.7).

    ``window`` (first day, day after the last one) replaces ``period_days`` for the journal of
    §3.8, which reads days further back; the days are still found in the setpoints. ``facts_of``:
    heads whose ``head_facts`` are added under ``compared``, for the same journal. ``volumes``:
    those the user defined (§3.10), for the comparisons to follow them; None: they follow the rooms.
    ``probes``: the water and outdoor sensors chosen (§3.11); None: the answer has nothing of them.
    """
    if (start_hour is None) != (end_hour is None) or (
        start_hour is not None and end_hour is not None and start_hour >= end_hour
    ):
        raise OperationError("invalid_period", "start_hour and end_hour go together, in order")
    first, after = window or _window(period_days, days)
    entry_id = next((k for k, v in hass.data.get(DOMAIN, {}).items() if v is store), None)
    circuit = _find_circuit(store, circuit_id, targets, entry_id)
    recorder = _recorder(hass)
    known = set(store[DATA_COORDINATOR].data)
    volumes = None if volumes is None else list(volumes)
    divided = None if volumes is None else divide(circuit.payload["rooms"], volumes, known)

    registry = er.async_get(hass)
    heads = _resolve_heads(hass, store, circuit)
    statistic_ids = {
        i
        for h in heads
        for i in (h.valve, h.temperature, h.sensor_temperature, h.linked_temperature, h.setpoint)
        if i
    }
    probe_ids = {kind: (own or {}).get("entity_id") for kind, own in (probes or {}).items()}
    statistic_ids.update(i for i in probe_ids.values() if i)
    climates = {h.climate for h in heads if h.climate}
    relay_ids = (
        registry.async_get_entity_id("binary_sensor", DOMAIN, uid)
        for uid in circuit.relay_unique_ids
    )
    history = await recorder.async_add_executor_job(
        _read_history,
        hass,
        sorted(statistic_ids),
        sorted(climates),
        next((i for i in relay_ids if i is not None), None),
        dt_util.start_of_local_day(first),
        dt_util.start_of_local_day(after),
        step,
    )

    tz = dt_util.get_default_time_zone()
    step_s = STEPS[step][0]

    def compute() -> dict[str, Any]:
        by_room = {head.room["target"]["id"]: head for head in heads}
        occupancy = hi.infer_occupancy(
            [_setpoint(head, history) for head in by_room.values()],
            tz,
            step_s=step_s,
            days=days,
            exclude_days=exclude_days,
            start_hour=start_hour,
            end_hour=end_hour,
        )
        series = [_head_series(head, history) for head in heads]
        result = hi.analyse_circuit(
            series,
            occupancy,
            tz,
            step_s=step_s,
            relay_on=history.relay_on,
            ready_at=ready_at,
        )
        if probes is not None:
            # A sensor chosen then deleted is one without a measurement, not "none chosen".
            water, outdoor = (
                None if probes[kind] is None else history.statistics.get(probe_ids[kind] or "", {})
                for kind in ("water", "outdoor")
            )
            add_weather(
                result["circuit"],
                result["occupancy"],
                tz,
                step_s=step_s,
                water=water,
                outdoor=outdoor,
                relay_on=history.relay_on,
            )
        compared = compare_heads(
            circuit.payload["rooms"],
            result["heads"],
            result["samples"],
            {own.head_id: own.room_sensor for own in series},
            result["occupancy"].days,
            step_s=step_s,
            volumes=divided,
        )
        head_parts, facts = compared.pop("head_parts"), compared.pop("facts")
        compared["bottlenecks"] = bottlenecks(
            series,
            [p["head_ids"] for p in (circuit.payload["rooms"] if divided is None else divided)],
            result["occupancy"],
            tz,
            step_s=step_s,
            relay_on=history.relay_on,
        )
        regulates = regulation(series, result["occupancy"], tz, step_s=step_s)
        if volumes is not None:
            compared["lost_volumes"] = [
                {"volume": v["id"], "name": v["name"], "heads": [h["name"] for h in v["heads"]]}
                for v in volumes
                if known.isdisjoint(h["head_id"] for h in v["heads"])
            ]
        return {
            "circuit": circuit.payload,
            "window": {
                "first_day": first.isoformat(),
                "last_day": (after - timedelta(days=1)).isoformat(),
                "step": step,
                # The 15-minute step, and setpoints read in the states, go back no further.
                "recorder_keep_days": recorder.keep_days,
            },
            "occupancy": result["occupancy"].to_dict(),
            "indicators": result["circuit"],
            "heads": [
                {
                    "head_id": head.dev.id,
                    "name": head.dev.name,
                    "target": head.room["target"],
                    "temperature_source": "room_sensor" if own.room_sensor else "head",
                    **result["heads"][head.dev.id],
                    "regulation": regulates[head.dev.id],
                    "parts": head_parts[head.dev.id],
                }
                for head, own in zip(heads, series, strict=True)
            ],
            "comparisons": compared,
            **({} if probes is None else {"probes": probes}),
            **({"compared": {h: facts[h] for h in facts_of if h in facts}} if facts_of else {}),
        }

    return await hass.async_add_executor_job(compute)
