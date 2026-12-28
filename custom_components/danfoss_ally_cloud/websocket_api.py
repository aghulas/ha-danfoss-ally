"""WebSocket commands for the embedded frontend (contract §5.3).

Same implementation as the actions (see `operations.py`): one function per operation. Read for all;
write reserved for administrators. The frontend calls ONLY these commands.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.loader import async_get_integration

from . import heating_history as heating
from . import heating_journal as journal
from . import heating_probes as probes
from . import heating_volumes as volumes
from . import operations as ops
from .const import (
    DATA_COORDINATOR,
    DATA_HEATING_JOURNAL,
    DATA_HEATING_VOLUMES,
    DATA_JOBS,
    DATA_LOCAL,
    DOMAIN,
)


def _command(schema: dict[Any, Any]) -> Callable[[Any], Any]:
    """`websocket_command` with a voluptuous schema. Runtime-accepted by every supported HA
    (2026.x included); HA 2026 types the schema keys as probatio markers, hence Any here."""
    return websocket_api.websocket_command(schema)


def _owners(entries: dict[str, dict], msg: dict) -> list[dict]:
    """The entries that own what the command addresses (room, head, relay, devices or home)."""

    def owns(store: dict) -> bool:
        coord = store[DATA_COORDINATOR]
        rooms = getattr(coord, "rooms", {})
        data = getattr(coord, "data", {})

        def owns_target(target: Any) -> bool:
            if not isinstance(target, dict):
                return False
            t_id = str(target.get("id") or "")
            return t_id in {"room": rooms, "device": data}.get(str(target.get("type")), {})

        if owns_target(msg.get("target")):
            return True
        targets = msg.get("targets")
        if targets and all(owns_target(t) for t in targets):
            return True
        circuit = msg.get("circuit")
        if circuit is not None and heating.has_circuit(store, str(circuit)):
            return True
        change = msg.get("change")
        book = store.get(DATA_HEATING_JOURNAL)
        if change is not None and book is not None and change in book.changes:
            return True
        defined = msg.get("volumes")
        made = store.get(DATA_HEATING_VOLUMES)
        if isinstance(defined, list) and made is not None and set(defined) & set(made.volumes):
            return True
        relay = msg.get("relay")
        if relay is not None and str(relay) in data:
            return True
        devices = msg.get("devices")
        if devices and all(str(d) in data for d in devices):
            return True
        home = msg.get("home")
        if home is not None:
            h_gid = str(home)
            if h_gid in getattr(coord, "holidays", {}) or any(
                coord.home_of(g) == h_gid for g in rooms
            ):
                return True
        return False

    return [store for store in entries.values() if owns(store)]


def _store(hass: HomeAssistant, msg: dict, *, write: bool = False) -> dict | None:
    """The config entry's store a command applies to, or None.

    An explicit ``entry_id`` always decides, and a single-account install has only one answer. With
    several accounts and no ``entry_id`` (the Lovelace cards), the entry is the one that owns the
    targeted room, head, relay, devices or home. When nothing resolves:

    - a **read** falls back to the first entry (the cards then show an account rather than an
      error);
    - a **write** (``write=True``) is refused: it must never land on an arbitrary account. It is
      also refused when more than one entry claims the target.
    """
    entries = {
        k: v
        for k, v in hass.data.get(DOMAIN, {}).items()
        if isinstance(v, dict) and DATA_COORDINATOR in v
    }
    entry_id = msg.get("entry_id")
    if entry_id is not None:
        return entries.get(entry_id)
    if len(entries) == 1:
        return next(iter(entries.values()))
    if not entries:
        return None
    owners = _owners(entries, msg)
    if write:
        return owners[0] if len(owners) == 1 else None
    return owners[0] if owners else next(iter(entries.values()))


def _read_store(hass: HomeAssistant, msg: dict) -> dict:
    """Store for a command that reads, or the error to send."""
    store = _store(hass, msg)
    if store is None:
        raise ops.OperationError("unknown_target", "no account configured")
    return store


def _account_count(hass: HomeAssistant) -> int:
    return sum(
        1
        for v in hass.data.get(DOMAIN, {}).values()
        if isinstance(v, dict) and DATA_COORDINATOR in v
    )


def _write_store(hass: HomeAssistant, connection, msg: dict) -> dict | None:
    """Store for a command that writes; sends the error and returns None when it is refused."""
    store = _store(hass, msg, write=True)
    if store is not None:
        return store
    if msg.get("entry_id") is None and _account_count(hass) > 1:
        connection.send_error(
            msg["id"],
            "ambiguous_entry",
            "several accounts are configured and none could be matched to this command: "
            "pass entry_id",
        )
    else:
        connection.send_error(msg["id"], "unknown_target", "no account configured")
    return None


def _send_op_error(connection, msg_id: int, err: ops.OperationError) -> None:
    connection.send_error(msg_id, err.code, str(err))


def async_register(hass: HomeAssistant) -> None:
    """Register the WebSocket commands once."""
    reg = websocket_api.async_register_command
    reg(hass, ws_info)
    reg(hass, ws_rooms)
    reg(hass, ws_room_get)
    reg(hass, ws_holiday)
    reg(hass, ws_relays)
    reg(hass, ws_overview)
    reg(hass, ws_local_survey)
    reg(hass, ws_heating_circuits)
    reg(hass, ws_heating_analysis)
    reg(hass, ws_heating_probes_save)
    reg(hass, ws_heating_volumes)
    reg(hass, ws_heating_volumes_save)
    reg(hass, ws_heating_volumes_delete)
    reg(hass, ws_heating_journal)
    reg(hass, ws_heating_journal_compare)
    reg(hass, ws_heating_journal_add)
    reg(hass, ws_heating_journal_update)
    reg(hass, ws_heating_journal_delete)
    reg(hass, ws_set_descaling)
    reg(hass, ws_set_override)
    reg(hass, ws_clear_override)
    reg(hass, ws_set_window_detection)
    reg(hass, ws_schedule_get)
    reg(hass, ws_schedule_validate)
    reg(hass, ws_schedule_set)
    reg(hass, ws_schedule_restore)
    reg(hass, ws_jobs_subscribe)
    reg(hass, ws_room_create)
    reg(hass, ws_room_rename)
    reg(hass, ws_room_delete)
    reg(hass, ws_room_attach)
    reg(hass, ws_room_detach)
    reg(hass, ws_relay_set_room)
    reg(hass, ws_relay_link_room)
    reg(hass, ws_sensor_set_room)
    reg(hass, ws_vacation_set)
    reg(hass, ws_vacation_set_at_home)
    reg(hass, ws_vacation_cancel)
    reg(hass, ws_vacation_end)


@_command({vol.Required("type"): "danfoss_ally_cloud/info", vol.Optional("entry_id"): str})
@websocket_api.async_response
async def ws_info(hass: HomeAssistant, connection, msg: dict) -> None:
    store = _store(hass, msg)
    integration = await async_get_integration(hass, DOMAIN)
    connection.send_result(
        msg["id"],
        {
            "version": str(integration.version),
            "local_enabled": bool(store and store.get(DATA_LOCAL) is not None),
            "is_admin": bool(connection.user.is_admin),
        },
    )


@callback
def _ws_read_sync(hass: HomeAssistant, connection, msg: dict, func: Callable[[dict], Any]) -> None:
    store = _store(hass, msg)
    if store is None:
        connection.send_error(msg["id"], "unknown_target", "no account configured")
        return
    connection.send_result(msg["id"], func(store))


async def _ws_read(
    hass: HomeAssistant, connection, msg: dict, func: Callable[..., Any], *args: Any
) -> None:
    store = _store(hass, msg)
    if store is None:
        connection.send_error(msg["id"], "unknown_target", "no account configured")
        return
    try:
        result = await func(*args) if not args or args[0] is not store else await func(*args)
    except ops.OperationError as err:
        _send_op_error(connection, msg["id"], err)
        return
    connection.send_result(msg["id"], result)


async def _ws_write(
    hass: HomeAssistant, connection, msg: dict, func: Callable[..., Any], *args: Any
) -> None:
    store = _write_store(hass, connection, msg)
    if store is None:
        return
    try:
        result = await func(hass, store, *args)
    except ops.OperationError as err:
        _send_op_error(connection, msg["id"], err)
        return
    connection.send_result(msg["id"], result)


@_command({vol.Required("type"): "danfoss_ally_cloud/rooms", vol.Optional("entry_id"): str})
@callback
def ws_rooms(hass: HomeAssistant, connection, msg: dict) -> None:
    _ws_read_sync(hass, connection, msg, ops.rooms_payload)


@_command({vol.Required("type"): "danfoss_ally_cloud/holiday", vol.Optional("entry_id"): str})
@callback
def ws_holiday(hass: HomeAssistant, connection, msg: dict) -> None:
    _ws_read_sync(hass, connection, msg, ops.holidays_payload)


@_command({vol.Required("type"): "danfoss_ally_cloud/relays", vol.Optional("entry_id"): str})
@callback
def ws_relays(hass: HomeAssistant, connection, msg: dict) -> None:
    _ws_read_sync(hass, connection, msg, ops.relays_payload)


@_command({vol.Required("type"): "danfoss_ally_cloud/overview", vol.Optional("entry_id"): str})
@callback
def ws_overview(hass: HomeAssistant, connection, msg: dict) -> None:
    _ws_read_sync(hass, connection, msg, ops.overview_payload)


@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/room/get",
        vol.Required("target"): dict,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_room_get(hass: HomeAssistant, connection, msg: dict) -> None:
    store = _store(hass, msg)
    if store is None:
        connection.send_error(msg["id"], "unknown_target", "no account configured")
        return
    await _ws_read(hass, connection, msg, ops.get_room, store, msg["target"])


@_command({vol.Required("type"): "danfoss_ally_cloud/local_survey", vol.Optional("entry_id"): str})
@websocket_api.async_response
async def ws_local_survey(hass: HomeAssistant, connection, msg: dict) -> None:
    store = _store(hass, msg)
    if store is None:
        connection.send_error(msg["id"], "unknown_target", "no account configured")
        return
    await _ws_read(hass, connection, msg, ops.local_survey, hass, store)


@_command(
    {vol.Required("type"): "danfoss_ally_cloud/heating/circuits", vol.Optional("entry_id"): str}
)
@callback
def ws_heating_circuits(hass: HomeAssistant, connection, msg: dict) -> None:
    _ws_read_sync(hass, connection, msg, heating.circuits_payload)


@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/heating/analysis",
        vol.Optional("circuit"): str,
        vol.Optional("targets"): [dict],
        vol.Optional("step", default="15min"): vol.In(list(heating.STEPS)),
        vol.Optional("period_days", default=heating.DEFAULT_PERIOD_DAYS): vol.All(
            int, vol.Range(min=1, max=heating.MAX_PERIOD_DAYS)
        ),
        vol.Optional("days"): [cv.date],
        vol.Optional("exclude_days", default=list): [cv.date],
        vol.Optional("start_hour"): vol.All(int, vol.Range(min=0, max=23)),
        vol.Optional("end_hour"): vol.All(int, vol.Range(min=1, max=24)),
        vol.Optional("ready_at"): vol.Any(None, cv.time),  # not given: the one kept (§3.11)
        vol.Optional("volumes", default=False): bool,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_heating_analysis(hass: HomeAssistant, connection, msg: dict) -> None:
    async def run() -> dict[str, Any]:
        store = _read_store(hass, msg)
        book = volumes.find(store) if msg["volumes"] else None
        sensors = probes.find(store)
        # Read once: a time saved during the analysis is not that of its figures.
        kept, kept_text = (sensors.ready_at, sensors.ready_text) if sensors else (None, None)
        result = await heating.analysis(
            hass,
            store,
            circuit_id=msg.get("circuit"),
            targets=msg.get("targets"),
            step=msg["step"],
            period_days=msg["period_days"],
            days=msg.get("days"),
            exclude_days=msg["exclude_days"],
            start_hour=msg.get("start_hour"),
            end_hour=msg.get("end_hour"),
            ready_at=msg.get("ready_at", kept),
            volumes=(book.volumes.values() if book else ()) if msg["volumes"] else None,
            probes=sensors.payload(msg.get("circuit")) if sensors else None,
        )
        # None: their file cannot be read, which is not the same as "none chosen".
        result.setdefault("probes", None)
        result["ready_at"] = kept_text
        if msg["volumes"]:
            # Compared by room for want of a readable file: to be said, not passed over.
            result["comparisons"]["volumes_unavailable"] = book is None
        return result

    await _ws_read(hass, connection, msg, run)


# --- Sensors and time of the morning (§3.11): for the computation, nothing is set by them ---------


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/heating/probes/save",
        vol.Optional("circuit"): str,
        vol.Optional("targets"): [dict],  # rooms picked by hand: they only tell which account
        vol.Optional("outdoor"): vol.Any(None, cv.entity_id),
        vol.Optional("water"): vol.Any(None, cv.entity_id),
        vol.Optional("ready_at"): vol.Any(None, cv.time),
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_heating_probes_save(hass: HomeAssistant, connection, msg: dict) -> None:
    async def run(_hass: HomeAssistant, store: dict) -> dict[str, Any]:
        return await probes.of(store).async_put(msg)

    await _ws_write(hass, connection, msg, run)


# --- Volumes (§3.10): how the comparisons group the radiators; no room is changed by it -----------


@_command(
    {vol.Required("type"): "danfoss_ally_cloud/heating/volumes", vol.Optional("entry_id"): str}
)
@websocket_api.async_response
async def ws_heating_volumes(hass: HomeAssistant, connection, msg: dict) -> None:
    async def run() -> dict[str, Any]:
        return volumes.of(_read_store(hass, msg)).payload()

    await _ws_read(hass, connection, msg, run)


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/heating/volumes/save",
        vol.Optional("volume"): str,
        vol.Required("name"): vol.All(str, vol.Length(max=volumes.MAX_NAME_LENGTH)),
        vol.Required("heads"): vol.All([str], vol.Length(min=1)),
        vol.Optional("circuit"): str,
        vol.Optional("targets"): [dict],
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_heating_volumes_save(hass: HomeAssistant, connection, msg: dict) -> None:
    async def run(_hass: HomeAssistant, store: dict) -> dict[str, Any]:
        return await volumes.of(store).async_put(msg)

    await _ws_write(hass, connection, msg, run)


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/heating/volumes/delete",
        vol.Required("volumes"): vol.All([str], vol.Length(min=1)),
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_heating_volumes_delete(hass: HomeAssistant, connection, msg: dict) -> None:
    async def run(_hass: HomeAssistant, store: dict) -> dict[str, Any]:
        return await volumes.of(store).async_delete(msg["volumes"])

    await _ws_write(hass, connection, msg, run)


# --- Journal of the adjustments made by hand (§3.8): a note book, nothing is set by it ------------


@_command(
    {vol.Required("type"): "danfoss_ally_cloud/heating/journal", vol.Optional("entry_id"): str}
)
@websocket_api.async_response
async def ws_heating_journal(hass: HomeAssistant, connection, msg: dict) -> None:
    async def run() -> dict[str, Any]:
        return journal.of(_read_store(hass, msg)).payload()

    await _ws_read(hass, connection, msg, run)


@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/heating/journal/compare",
        vol.Required("change"): str,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_heating_journal_compare(hass: HomeAssistant, connection, msg: dict) -> None:
    async def run() -> dict[str, Any]:
        return await journal.of(_read_store(hass, msg)).compare(msg["change"])

    await _ws_read(hass, connection, msg, run)


_CHANGE_FIELDS = {
    vol.Required("kind"): vol.In(journal.KINDS),
    vol.Required("at"): str,
    vol.Optional("circuit"): str,
    vol.Optional("targets"): [dict],
    vol.Optional("head"): str,
    vol.Optional("value_before", default=""): vol.All(
        str, vol.Length(max=journal.MAX_VALUE_LENGTH)
    ),
    vol.Required("value_after"): vol.All(str, vol.Length(max=journal.MAX_VALUE_LENGTH)),
    vol.Optional("note", default=""): vol.All(str, vol.Length(max=journal.MAX_NOTE_LENGTH)),
    vol.Optional("exclude_days", default=list): [cv.date],
    # The comparison of §3.9 that led to it: one place (its radiators) or two.
    vol.Optional("comparison"): vol.Any(
        None,
        {
            vol.Required("places"): vol.All(
                [
                    {
                        vol.Required("name"): vol.All(
                            str, vol.Length(max=journal.MAX_PLACE_LENGTH)
                        ),
                        vol.Required("heads"): vol.All([str], vol.Length(min=1)),
                    }
                ],
                vol.Length(min=1, max=2),
            ),
            vol.Optional("pair"): vol.Any(None, vol.All([str], vol.Length(min=2, max=2))),
        },
    ),
    vol.Optional("entry_id"): str,
}


@websocket_api.require_admin
@_command({vol.Required("type"): "danfoss_ally_cloud/heating/journal/add", **_CHANGE_FIELDS})
@websocket_api.async_response
async def ws_heating_journal_add(hass: HomeAssistant, connection, msg: dict) -> None:
    async def run(_hass: HomeAssistant, store: dict) -> dict[str, Any]:
        return await journal.of(store).async_add(msg)

    await _ws_write(hass, connection, msg, run)


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/heating/journal/update",
        vol.Required("change"): str,
        **_CHANGE_FIELDS,
    }
)
@websocket_api.async_response
async def ws_heating_journal_update(hass: HomeAssistant, connection, msg: dict) -> None:
    async def run(_hass: HomeAssistant, store: dict) -> dict[str, Any]:
        return await journal.of(store).async_update(msg["change"], msg)

    await _ws_write(hass, connection, msg, run)


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/heating/journal/delete",
        vol.Required("change"): str,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_heating_journal_delete(hass: HomeAssistant, connection, msg: dict) -> None:
    async def run(_hass: HomeAssistant, store: dict) -> dict[str, Any]:
        return await journal.of(store).async_delete(msg["change"])

    await _ws_write(hass, connection, msg, run)


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/set_descaling",
        vol.Required("target"): dict,
        vol.Required("day"): str,
        vol.Required("time"): str,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_set_descaling(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(
        hass, connection, msg, ops.set_descaling, msg["target"], msg["day"], msg["time"]
    )


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/set_override",
        vol.Required("target"): dict,
        vol.Required("temperature"): vol.Coerce(float),
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_set_override(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(hass, connection, msg, ops.set_override, msg["target"], msg["temperature"])


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/clear_override",
        vol.Required("target"): dict,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_clear_override(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(hass, connection, msg, ops.clear_override, msg["target"])


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/set_window_detection",
        vol.Required("target"): dict,
        vol.Required("enabled"): bool,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_set_window_detection(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(hass, connection, msg, ops.set_window_detection, msg["target"], msg["enabled"])


@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/schedule/get",
        vol.Required("target"): dict,
        vol.Optional("refresh", default=False): bool,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_schedule_get(hass: HomeAssistant, connection, msg: dict) -> None:
    store = _store(hass, msg)
    if store is None:
        connection.send_error(msg["id"], "unknown_target", "no account configured")
        return
    await _ws_read(hass, connection, msg, ops.get_schedule, store, msg["target"], msg["refresh"])


@_command(
    {vol.Required("type"): "danfoss_ally_cloud/schedule/validate", vol.Required("days"): dict}
)
@callback
def ws_schedule_validate(hass: HomeAssistant, connection, msg: dict) -> None:
    connection.send_result(msg["id"], ops.validate_payload(msg["days"]))


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/schedule/set",
        vol.Required("target"): dict,
        vol.Required("days"): dict,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_schedule_set(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(hass, connection, msg, ops.set_schedule, msg["target"], msg["days"])


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/schedule/restore",
        vol.Required("target"): dict,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_schedule_restore(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(hass, connection, msg, ops.restore_schedule, msg["target"])


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/room/create",
        vol.Required("name"): str,
        vol.Required("devices"): [str],
        vol.Optional("home"): str,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_room_create(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(
        hass, connection, msg, ops.create_room, msg["name"], msg["devices"], msg.get("home")
    )


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/room/rename",
        vol.Required("target"): dict,
        vol.Required("name"): str,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_room_rename(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(hass, connection, msg, ops.rename_room, msg["target"], msg["name"])


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/room/delete",
        vol.Required("target"): dict,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_room_delete(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(hass, connection, msg, ops.delete_room, msg["target"])


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/room/attach",
        vol.Required("target"): dict,
        vol.Required("devices"): [str],
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_room_attach(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(hass, connection, msg, ops.attach_heads, msg["target"], msg["devices"])


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/room/detach",
        vol.Required("target"): dict,
        vol.Required("devices"): [str],
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_room_detach(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(hass, connection, msg, ops.detach_heads, msg["target"], msg["devices"])


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/relay/set_room",
        vol.Required("relay"): str,
        vol.Required("target"): dict,
        vol.Required("linked"): bool,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_relay_set_room(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(
        hass, connection, msg, ops.set_relay_room, msg["relay"], msg["target"], msg["linked"]
    )


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/relay/link_room",
        vol.Required("relay"): str,
        vol.Required("room_id"): str,
        vol.Required("linked"): bool,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_relay_link_room(hass: HomeAssistant, connection, msg: dict) -> None:
    """Ask the relay's bridge to link / unlink one room (``room_link``). ⚠ Heat demand.

    Returns ``status: "sent"``; the panel waits for ``bridge/relays`` to show the new state.
    """
    await _ws_write(
        hass, connection, msg, ops.link_relay_room, msg["relay"], msg["room_id"], msg["linked"]
    )


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/sensor/set_room",
        vol.Required("sensor"): str,
        # A Tuya room id from the overview's ``cloud_rooms``, or null to take the sensor out.
        vol.Required("room_id"): vol.Any(None, str),
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_sensor_set_room(hass: HomeAssistant, connection, msg: dict) -> None:
    """Ask the sensor's bridge to put it in a room / take it out (``sensor_room``). ⚠ Regulation.

    Returns ``status: "sent"``; the panel waits for ``bridge/sensor_rooms`` to show the new room.
    """
    await _ws_write(hass, connection, msg, ops.set_sensor_room, msg["sensor"], msg["room_id"])


# --- Vacation (holiday) writes (GATED). Admin-only; the opt-in gate is enforced in operations. ---


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/vacation/set",
        vol.Required("home"): str,
        vol.Required("start_date"): str,
        vol.Required("start_time"): str,
        vol.Required("end_date"): str,
        vol.Required("end_time"): str,
        vol.Required("temperature"): vol.Coerce(float),
        vol.Optional("rooms"): [dict],
        vol.Optional("time_zone", default="Europe/Paris"): str,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_vacation_set(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(
        hass,
        connection,
        msg,
        ops.set_vacation,
        msg["home"],
        msg["start_date"],
        msg["start_time"],
        msg["end_date"],
        msg["end_time"],
        msg["temperature"],
        msg.get("rooms"),
        msg["time_zone"],
    )


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/vacation/set_at_home",
        vol.Required("home"): str,
        vol.Required("start_date"): str,
        vol.Required("end_date"): str,
        vol.Optional("rooms"): [dict],
        vol.Optional("time_zone", default="Europe/Paris"): str,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_vacation_set_at_home(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(
        hass,
        connection,
        msg,
        ops.set_vacation_at_home,
        msg["home"],
        msg["start_date"],
        msg["end_date"],
        msg.get("rooms"),
        msg["time_zone"],
    )


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/vacation/cancel",
        vol.Required("home"): str,
        vol.Optional("time_zone", default="Europe/Paris"): str,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_vacation_cancel(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(hass, connection, msg, ops.cancel_vacation, msg["home"], msg["time_zone"])


@websocket_api.require_admin
@_command(
    {
        vol.Required("type"): "danfoss_ally_cloud/vacation/end",
        vol.Required("home"): str,
        vol.Required("temperature"): vol.Coerce(float),
        vol.Optional("rooms"): [dict],
        vol.Optional("time_zone", default="Europe/Paris"): str,
        vol.Optional("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_vacation_end(hass: HomeAssistant, connection, msg: dict) -> None:
    await _ws_write(
        hass,
        connection,
        msg,
        ops.end_vacation,
        msg["home"],
        msg["temperature"],
        msg.get("rooms"),
        msg["time_zone"],
    )


@_command(
    {vol.Required("type"): "danfoss_ally_cloud/jobs/subscribe", vol.Optional("entry_id"): str}
)
@callback
def ws_jobs_subscribe(hass: HomeAssistant, connection, msg: dict) -> None:
    store = _store(hass, msg)
    if store is None:
        connection.send_error(msg["id"], "unknown_target", "no account configured")
        return
    jobs = store[DATA_JOBS]

    @callback
    def _forward(job: Any) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], job.to_dict()))

    connection.subscriptions[msg["id"]] = jobs.subscribe(_forward)
    connection.send_result(msg["id"])
