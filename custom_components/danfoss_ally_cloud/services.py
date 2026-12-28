"""Actions (services) of the danfoss_ally_cloud domain (contract §5.2).

Same implementation as the WebSocket commands (see `operations.py`). Writes refuse a non-admin user
and return a `WriteJob`. Contract errors (§5.4) are raised as translated `ServiceValidationError`
(key = stable code).
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any, NoReturn

import voluptuous as vol
from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv

from . import operations as ops
from .const import DATA_COORDINATOR, DATA_JOBS, DOMAIN

_RANGE = vol.Schema({vol.Required("start"): cv.string, vol.Required("end"): cv.string})
_DAYS = vol.Schema({cv.string: [_RANGE]})
_TARGET = vol.Schema(
    {vol.Required("type"): vol.In(["room", "device"]), vol.Required("id"): cv.string}
)

_GET_ROOMS = vol.Schema({vol.Optional("config_entry_id"): cv.string})
_SET_DESCALING = vol.Schema(
    {
        vol.Required("target"): _TARGET,
        vol.Required("day"): cv.string,
        vol.Required("time"): cv.string,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_SET_OVERRIDE = vol.Schema(
    {
        vol.Required("target"): _TARGET,
        vol.Required("temperature"): vol.Coerce(float),
        vol.Optional("config_entry_id"): cv.string,
    }
)
_SET_WINDOW = vol.Schema(
    {
        vol.Required("target"): _TARGET,
        vol.Required("enabled"): cv.boolean,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_GET_SCHEDULE = vol.Schema(
    {
        vol.Required("target"): _TARGET,
        vol.Optional("refresh", default=False): cv.boolean,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_SET_SCHEDULE = vol.Schema(
    {
        vol.Required("target"): _TARGET,
        vol.Required("days"): _DAYS,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_COPY_SCHEDULE = vol.Schema(
    {
        vol.Required("source"): _TARGET,
        vol.Required("targets"): [_TARGET],
        vol.Optional("days"): [cv.string],
        vol.Optional("config_entry_id"): cv.string,
    }
)
_RESTORE = vol.Schema({vol.Required("target"): _TARGET, vol.Optional("config_entry_id"): cv.string})
_GET_JOB = vol.Schema(
    {vol.Required("job_id"): cv.string, vol.Optional("config_entry_id"): cv.string}
)
_CREATE_ROOM = vol.Schema(
    {
        vol.Required("name"): cv.string,
        vol.Required("devices"): [cv.string],
        vol.Optional("home"): cv.string,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_RENAME_ROOM = vol.Schema(
    {
        vol.Required("target"): _TARGET,
        vol.Required("name"): cv.string,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_SET_RELAY_ROOM = vol.Schema(
    {
        vol.Required("relay"): cv.string,
        vol.Required("target"): _TARGET,
        vol.Required("linked"): cv.boolean,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_ATTACH = vol.Schema(
    {
        vol.Required("target"): _TARGET,
        vol.Required("devices"): [cv.string],
        vol.Optional("config_entry_id"): cv.string,
    }
)
# Head unbind ("disconnect"): DESTRUCTIVE. Triple-gated (opt-in option + verified product +
# explicit confirm, admin by the handler). ``wipe_data`` = resetFactory (True loses the identity).
_DISCONNECT_HEAD = vol.Schema(
    {
        vol.Required("target"): _TARGET,
        vol.Optional("wipe_data", default=False): cv.boolean,
        # Required (no default): a destructive action must carry confirm explicitly, aligned with
        # services.yaml. The `confirmation_required` op guard stays as a net for confirm=false.
        vol.Required("confirm"): cv.boolean,
        vol.Optional("config_entry_id"): cv.string,
    }
)
# Vacation (holiday) writes (GATED). A vacation is set per HOME (gid), optionally scoped to a list
# of room targets (default: every room of the home).
_SET_VACATION = vol.Schema(
    {
        vol.Required("home"): cv.string,
        vol.Required("start_date"): cv.string,
        vol.Required("start_time"): cv.string,
        vol.Required("end_date"): cv.string,
        vol.Required("end_time"): cv.string,
        vol.Required("temperature"): vol.Coerce(float),
        vol.Optional("rooms"): [_TARGET],
        vol.Optional("time_zone", default="Europe/Paris"): cv.string,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_SET_VACATION_ATHOME = vol.Schema(
    {
        vol.Required("home"): cv.string,
        vol.Required("start_date"): cv.string,
        vol.Required("end_date"): cv.string,
        vol.Optional("rooms"): [_TARGET],
        vol.Optional("time_zone", default="Europe/Paris"): cv.string,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_CANCEL_VACATION = vol.Schema(
    {
        vol.Required("home"): cv.string,
        vol.Optional("time_zone", default="Europe/Paris"): cv.string,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_END_VACATION = vol.Schema(
    {
        vol.Required("home"): cv.string,
        vol.Required("temperature"): vol.Coerce(float),
        vol.Optional("rooms"): [_TARGET],
        vol.Optional("time_zone", default="Europe/Paris"): cv.string,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_COMPANION_SET_ROOM = vol.Schema(
    {
        vol.Required("room_id"): cv.string,
        vol.Required("name"): cv.string,
        vol.Required("head_ids"): [cv.string],
        vol.Optional("sensor_id"): vol.Any(None, cv.string),
        vol.Optional("home_id"): vol.Any(None, cv.string),
        vol.Optional("comfort_setpoint", default=21.0): vol.Coerce(float),
        vol.Optional("setback_setpoint", default=17.0): vol.Coerce(float),
        vol.Optional("config_entry_id"): cv.string,
    }
)
_COMPANION_DELETE_ROOM = vol.Schema(
    {
        vol.Required("room_id"): cv.string,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_COMPANION_SYNC_ROOMS = vol.Schema({vol.Optional("config_entry_id"): cv.string})
_COMPANION_SET_COMFORT_SETBACK = vol.Schema(
    {
        vol.Required("room_id"): cv.string,
        vol.Optional("comfort"): vol.Coerce(float),
        vol.Optional("setback"): vol.Coerce(float),
        vol.Optional("pause"): vol.Coerce(float),
        vol.Optional("config_entry_id"): cv.string,
    }
)
_COMPANION_SET_ROOM_SETTINGS = vol.Schema(
    {
        vol.Required("room_id"): cv.string,
        vol.Optional("preheat"): cv.boolean,
        vol.Optional("child_lock"): cv.boolean,
        vol.Optional("window_detection"): cv.boolean,
        vol.Optional("min_setpoint"): vol.Coerce(float),
        vol.Optional("max_setpoint"): vol.Coerce(float),
        vol.Optional("config_entry_id"): cv.string,
    }
)
_COMPANION_SET_ROOM_MODE = vol.Schema(
    {
        vol.Required("room_id"): cv.string,
        vol.Required("mode"): vol.In(["schedule", "manual", "pause"]),
        vol.Optional("setpoint"): vol.Coerce(float),
        vol.Optional("config_entry_id"): cv.string,
    }
)
_COMPANION_SET_HOLIDAY = vol.Schema(
    {
        vol.Required("start"): cv.string,
        vol.Required("end"): cv.string,
        vol.Required("temperature"): vol.Coerce(float),
        vol.Required("room_ids"): [cv.string],
        vol.Optional("name", default="Holiday"): cv.string,
        vol.Optional("holiday_id"): cv.string,
        vol.Optional("prefix"): cv.string,
        vol.Optional("config_entry_id"): cv.string,
    }
)
_COMPANION_CANCEL_HOLIDAY = vol.Schema(
    {
        vol.Required("holiday_id"): cv.string,
        vol.Optional("prefix"): cv.string,
        vol.Optional("config_entry_id"): cv.string,
    }
)


def _companion_store(hass: HomeAssistant, call: ServiceCall) -> tuple[str, dict]:
    """Return ``(entry_id, store)`` for the targeted MQTT Companion entry."""
    entries = {
        k: v
        for k, v in hass.data.get(DOMAIN, {}).items()
        if isinstance(v, dict) and "room_manager" in v
    }
    entry_id = call.data.get("config_entry_id")
    if entry_id:
        if entry_id not in entries:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="entry_not_found"
            )
        return entry_id, entries[entry_id]
    if len(entries) == 1:
        eid, store = next(iter(entries.items()))
        return eid, store
    raise ServiceValidationError(
        translation_domain=DOMAIN,
        translation_key="entry_not_found" if not entries else "ambiguous_entry",
    )


def _store(hass: HomeAssistant, call: ServiceCall) -> dict:
    """Store of the targeted entry (config_entry_id, or the single configured entry)."""
    entries = {
        k: v
        for k, v in hass.data.get(DOMAIN, {}).items()
        if isinstance(v, dict) and DATA_COORDINATOR in v
    }
    entry_id = call.data.get("config_entry_id")
    if entry_id is not None:
        store = entries.get(entry_id)
        if store is None:
            raise ServiceValidationError(f"unknown entry: {entry_id}")
        return store
    # One account = one config entry (several homes live under it). config_entry_id is only needed
    # to disambiguate several CONFIG ENTRIES, not several homes.
    if not entries:
        raise ServiceValidationError("no danfoss_ally_cloud account configured")
    if len(entries) > 1:
        raise ServiceValidationError("several config entries configured: specify config_entry_id")
    return next(iter(entries.values()))


def _raise(err: ops.OperationError) -> NoReturn:
    raise ServiceValidationError(
        str(err), translation_domain=DOMAIN, translation_key=err.code
    ) from err


def _wrap_op(
    hass: HomeAssistant,
    fn: Callable[[dict[str, Any], ServiceCall], Awaitable[dict[str, Any]]],
    *,
    admin: bool = False,
    allow_internal: bool = True,
) -> Callable[[ServiceCall], Awaitable[dict[str, Any]]]:
    """Wrap an operation service with store lookup, optional admin check and error translation."""

    async def _handler(call: ServiceCall) -> dict[str, Any]:
        store = _store(hass, call)
        try:
            if admin:
                await ops.ensure_admin(hass, call.context.user_id, allow_internal=allow_internal)
            return await fn(store, call)
        except ops.OperationError as err:
            _raise(err)

    return _handler


def _simple_op(
    hass: HomeAssistant,
    op_name: str,
    keys: tuple[str, ...] = (),
    *,
    admin: bool = False,
    allow_internal: bool = True,
    pass_hass: bool = True,
    optional_keys: tuple[str, ...] = (),
    is_async: bool = True,
) -> Callable[[ServiceCall], Awaitable[dict[str, Any]]]:
    """Build a service handler forwarding ``call.data`` fields to ``ops.<op_name>``."""

    async def _call(store: dict[str, Any], call: ServiceCall) -> dict[str, Any]:
        fn = getattr(ops, op_name)
        args = [call.data[k] for k in keys] + [call.data.get(k) for k in optional_keys]
        full_args = (hass, store, *args) if pass_hass else (store, *args)
        if is_async:
            return await fn(*full_args)
        return fn(*full_args)

    return _wrap_op(hass, _call, admin=admin, allow_internal=allow_internal)


def _wrap_companion(
    hass: HomeAssistant,
    fn: Callable[[str, dict[str, Any], ServiceCall], Awaitable[dict[str, Any]]],
) -> Callable[[ServiceCall], Awaitable[dict[str, Any]]]:
    """Wrap a companion service with companion store lookup and admin check."""

    async def _handler(call: ServiceCall) -> dict[str, Any]:
        entry_id, store = _companion_store(hass, call)
        try:
            await ops.ensure_admin(hass, call.context.user_id)
        except ops.OperationError as err:
            _raise(err)
        return await fn(entry_id, store, call)

    return _handler


def async_register_services(hass: HomeAssistant) -> None:
    """Register the actions once for the domain (idempotent)."""
    if hass.services.has_service(DOMAIN, "get_rooms"):
        return

    async def copy_schedule(call: ServiceCall) -> dict[str, Any]:
        store = _store(hass, call)
        try:
            await ops.ensure_admin(hass, call.context.user_id)
            src = await ops.get_schedule(store, call.data["source"])
            only = call.data.get("days")
            days = {d: r for d, r in src["days"].items() if only is None or d in only}
            targets = call.data["targets"]
            for t in targets:  # every target is checked before the first one is written
                await ops.check_schedule_target(hass, store, t)
            jobs = [await ops.set_schedule(hass, store, t, days, checked=True) for t in targets]
            return {"jobs": jobs}
        except ops.OperationError as err:
            _raise(err)

    async def get_write_job(call: ServiceCall) -> dict[str, Any]:
        job = _store(hass, call)[DATA_JOBS].get(call.data["job_id"])
        if job is None:
            raise ServiceValidationError(f"unknown job: {call.data['job_id']}")
        return job.to_dict()

    async def _companion_set_room(
        entry_id: str, store: dict[str, Any], call: ServiceCall
    ) -> dict[str, Any]:
        from .companion_rooms import CompanionRoomConfig

        mgr = store["room_manager"]
        read_only = [h for h in call.data["head_ids"] if store["companion"].is_read_only(h)]
        if read_only:
            raise ServiceValidationError(
                f"read-only head(s), a room writes to all its heads: {', '.join(read_only)}"
            )
        cfg = CompanionRoomConfig(
            room_id=call.data["room_id"],
            name=call.data["name"],
            head_ids=list(call.data["head_ids"]),
            sensor_id=call.data.get("sensor_id") or None,
            home_id=call.data.get("home_id") or None,
            comfort_setpoint=float(call.data.get("comfort_setpoint", 21.0)),
            setback_setpoint=float(call.data.get("setback_setpoint", 17.0)),
        )
        mgr.add_virtual_room(cfg)
        await mgr.async_save(hass, entry_id)
        store["companion"]._notify_listeners()
        await mgr.async_sync_telemetry()
        return {
            "room_id": cfg.room_id,
            "name": cfg.name,
            "head_ids": list(cfg.head_ids),
            "sensor_id": cfg.sensor_id,
        }

    async def _companion_delete_room(
        entry_id: str, store: dict[str, Any], call: ServiceCall
    ) -> dict[str, Any]:
        mgr = store["room_manager"]
        removed = call.data["room_id"] in mgr.virtual_rooms
        mgr.remove_virtual_room(call.data["room_id"])
        await mgr.async_save(hass, entry_id)
        store["companion"]._notify_listeners()
        return {"room_id": call.data["room_id"], "removed": removed}

    async def _companion_sync_rooms(
        _entry_id: str, store: dict[str, Any], _call: ServiceCall
    ) -> dict[str, Any]:
        mgr = store["room_manager"]
        await mgr.async_sync_telemetry()
        return {"synced": len(mgr.virtual_rooms)}

    async def _coordinator_rpc(
        store: dict[str, Any],
        action: str,
        payload: dict[str, Any],
        *,
        room_id: str | None = None,
        prefix_arg: str | None = None,
    ) -> dict[str, Any]:
        from .mqtt_companion import CompanionBridgeError

        comp = store["companion"]
        if room_id is not None:
            if not comp.is_coordinator_room(room_id):
                raise HomeAssistantError(f"room {room_id} is not managed by a room coordinator")
            prefix = comp.prefix_of_room(room_id)
        elif prefix_arg is not None:
            prefix = prefix_arg
        else:
            room_ids = payload.get("room_ids")
            candidates: list[str] = []
            if isinstance(room_ids, list) and room_ids:
                first_prefix = comp.prefix_of_room(str(room_ids[0]))
                if first_prefix is not None:
                    candidates = [first_prefix]
            if not candidates:
                candidates = sorted(
                    {
                        p
                        for p in comp.prefixes
                        if any(
                            comp.prefix_of_room(gid) == p and comp.is_coordinator_room(gid)
                            for gid in comp.native_rooms
                        )
                        or p in comp.heat_demand_by_prefix
                    }
                )
            if len(candidates) != 1:
                raise HomeAssistantError(
                    "specify prefix when zero or multiple room coordinators exist"
                )
            prefix = candidates[0]
        if prefix is None:
            raise HomeAssistantError("coordinator bridge prefix not found")
        try:
            return await comp.async_bridge_request(prefix, action, payload)
        except CompanionBridgeError as err:
            raise HomeAssistantError(str(err)) from err

    async def _companion_set_room_comfort_setback(
        _entry_id: str, store: dict[str, Any], call: ServiceCall
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"room_id": call.data["room_id"]}
        for k in ("comfort", "setback", "pause"):
            if k in call.data:
                payload[k] = float(call.data[k])
        return await _coordinator_rpc(
            store, "room/set-comfort-setback", payload, room_id=call.data["room_id"]
        )

    async def _companion_set_room_settings(
        _entry_id: str, store: dict[str, Any], call: ServiceCall
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"room_id": call.data["room_id"]}
        for k in ("preheat", "child_lock", "window_detection"):
            if k in call.data:
                payload[k] = bool(call.data[k])
        for k in ("min_setpoint", "max_setpoint"):
            if k in call.data:
                payload[k] = float(call.data[k])
        return await _coordinator_rpc(
            store, "room/set-settings", payload, room_id=call.data["room_id"]
        )

    async def _companion_set_room_mode(
        _entry_id: str, store: dict[str, Any], call: ServiceCall
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"room_id": call.data["room_id"], "mode": call.data["mode"]}
        if "setpoint" in call.data:
            payload["setpoint"] = float(call.data["setpoint"])
        return await _coordinator_rpc(store, "room/set-mode", payload, room_id=call.data["room_id"])

    async def _companion_set_holiday(
        _entry_id: str, store: dict[str, Any], call: ServiceCall
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "start": call.data["start"],
            "end": call.data["end"],
            "temperature": float(call.data["temperature"]),
            "room_ids": list(call.data["room_ids"]),
            "name": call.data.get("name", "Holiday"),
        }
        if "holiday_id" in call.data:
            payload["holiday_id"] = call.data["holiday_id"]
        return await _coordinator_rpc(
            store, "holiday/set", payload, prefix_arg=call.data.get("prefix")
        )

    async def _companion_cancel_holiday(
        _entry_id: str, store: dict[str, Any], call: ServiceCall
    ) -> dict[str, Any]:
        return await _coordinator_rpc(
            store,
            "holiday/cancel",
            {"holiday_id": call.data["holiday_id"]},
            prefix_arg=call.data.get("prefix"),
        )

    specs: list[tuple[str, Any, Any, SupportsResponse]] = [
        (
            "get_rooms",
            _simple_op(hass, "rooms_payload", pass_hass=False, is_async=False),
            _GET_ROOMS,
            SupportsResponse.ONLY,
        ),
        (
            "get_room",
            _simple_op(hass, "get_room", ("target",), pass_hass=False),
            _RESTORE,
            SupportsResponse.ONLY,
        ),
        (
            "get_holiday",
            _simple_op(hass, "holidays_payload", pass_hass=False, is_async=False),
            _GET_ROOMS,
            SupportsResponse.ONLY,
        ),
        (
            "get_relays",
            _simple_op(hass, "relays_payload", pass_hass=False, is_async=False),
            _GET_ROOMS,
            SupportsResponse.ONLY,
        ),
        (
            "get_overview",
            _simple_op(hass, "overview_payload", pass_hass=False, is_async=False),
            _GET_ROOMS,
            SupportsResponse.ONLY,
        ),
        ("get_local_survey", _simple_op(hass, "local_survey"), _GET_ROOMS, SupportsResponse.ONLY),
        (
            "set_descaling",
            _simple_op(hass, "set_descaling", ("target", "day", "time"), admin=True),
            _SET_DESCALING,
            SupportsResponse.OPTIONAL,
        ),
        (
            "set_override",
            _simple_op(hass, "set_override", ("target", "temperature"), admin=True),
            _SET_OVERRIDE,
            SupportsResponse.OPTIONAL,
        ),
        (
            "clear_override",
            _simple_op(hass, "clear_override", ("target",), admin=True),
            _RESTORE,
            SupportsResponse.OPTIONAL,
        ),
        (
            "set_window_detection",
            _simple_op(hass, "set_window_detection", ("target", "enabled"), admin=True),
            _SET_WINDOW,
            SupportsResponse.OPTIONAL,
        ),
        (
            "get_schedule",
            _simple_op(hass, "get_schedule", ("target", "refresh"), pass_hass=False),
            _GET_SCHEDULE,
            SupportsResponse.ONLY,
        ),
        (
            "set_schedule",
            _simple_op(hass, "set_schedule", ("target", "days"), admin=True),
            _SET_SCHEDULE,
            SupportsResponse.OPTIONAL,
        ),
        ("copy_schedule", copy_schedule, _COPY_SCHEDULE, SupportsResponse.OPTIONAL),
        (
            "restore_schedule",
            _simple_op(hass, "restore_schedule", ("target",), admin=True),
            _RESTORE,
            SupportsResponse.OPTIONAL,
        ),
        ("get_write_job", get_write_job, _GET_JOB, SupportsResponse.ONLY),
        (
            "create_room",
            _simple_op(
                hass, "create_room", ("name", "devices"), optional_keys=("home",), admin=True
            ),
            _CREATE_ROOM,
            SupportsResponse.OPTIONAL,
        ),
        (
            "rename_room",
            _simple_op(hass, "rename_room", ("target", "name"), admin=True),
            _RENAME_ROOM,
            SupportsResponse.OPTIONAL,
        ),
        (
            "delete_room",
            _simple_op(hass, "delete_room", ("target",), admin=True),
            _RESTORE,
            SupportsResponse.OPTIONAL,
        ),
        (
            "set_relay_room",
            _simple_op(hass, "set_relay_room", ("relay", "target", "linked"), admin=True),
            _SET_RELAY_ROOM,
            SupportsResponse.OPTIONAL,
        ),
        (
            "attach_heads",
            _simple_op(hass, "attach_heads", ("target", "devices"), admin=True),
            _ATTACH,
            SupportsResponse.OPTIONAL,
        ),
        (
            "detach_heads",
            _simple_op(hass, "detach_heads", ("target", "devices"), admin=True),
            _ATTACH,
            SupportsResponse.OPTIONAL,
        ),
        # Most destructive write: require a real administrator in context, refusing even a
        # user-less internal/automation call (allow_internal=False).
        (
            "disconnect_head",
            _simple_op(
                hass,
                "disconnect_head",
                ("target", "wipe_data", "confirm"),
                admin=True,
                allow_internal=False,
            ),
            _DISCONNECT_HEAD,
            SupportsResponse.OPTIONAL,
        ),
        (
            "set_vacation",
            _simple_op(
                hass,
                "set_vacation",
                ("home", "start_date", "start_time", "end_date", "end_time", "temperature"),
                optional_keys=("rooms", "time_zone"),
                admin=True,
            ),
            _SET_VACATION,
            SupportsResponse.OPTIONAL,
        ),
        (
            "set_vacation_at_home",
            _simple_op(
                hass,
                "set_vacation_at_home",
                ("home", "start_date", "end_date"),
                optional_keys=("rooms", "time_zone"),
                admin=True,
            ),
            _SET_VACATION_ATHOME,
            SupportsResponse.OPTIONAL,
        ),
        (
            "cancel_vacation",
            _simple_op(hass, "cancel_vacation", ("home", "time_zone"), admin=True),
            _CANCEL_VACATION,
            SupportsResponse.OPTIONAL,
        ),
        (
            "end_vacation",
            _simple_op(
                hass,
                "end_vacation",
                ("home", "temperature"),
                optional_keys=("rooms", "time_zone"),
                admin=True,
            ),
            _END_VACATION,
            SupportsResponse.OPTIONAL,
        ),
        (
            "companion_set_room",
            _wrap_companion(hass, _companion_set_room),
            _COMPANION_SET_ROOM,
            SupportsResponse.OPTIONAL,
        ),
        (
            "companion_delete_room",
            _wrap_companion(hass, _companion_delete_room),
            _COMPANION_DELETE_ROOM,
            SupportsResponse.OPTIONAL,
        ),
        (
            "companion_sync_rooms",
            _wrap_companion(hass, _companion_sync_rooms),
            _COMPANION_SYNC_ROOMS,
            SupportsResponse.OPTIONAL,
        ),
        (
            "companion_set_room_comfort_setback",
            _wrap_companion(hass, _companion_set_room_comfort_setback),
            _COMPANION_SET_COMFORT_SETBACK,
            SupportsResponse.OPTIONAL,
        ),
        (
            "companion_set_room_settings",
            _wrap_companion(hass, _companion_set_room_settings),
            _COMPANION_SET_ROOM_SETTINGS,
            SupportsResponse.OPTIONAL,
        ),
        (
            "companion_set_room_mode",
            _wrap_companion(hass, _companion_set_room_mode),
            _COMPANION_SET_ROOM_MODE,
            SupportsResponse.OPTIONAL,
        ),
        (
            "companion_set_holiday",
            _wrap_companion(hass, _companion_set_holiday),
            _COMPANION_SET_HOLIDAY,
            SupportsResponse.OPTIONAL,
        ),
        (
            "companion_cancel_holiday",
            _wrap_companion(hass, _companion_cancel_holiday),
            _COMPANION_CANCEL_HOLIDAY,
            SupportsResponse.OPTIONAL,
        ),
    ]
    for name, handler, schema, response in specs:
        # Schemas stay voluptuous (runtime-accepted by every supported HA, incl. 2026.x); HA
        # 2026 types them as probatio, so they cross into HA as Any at this single point.
        hass.services.async_register(DOMAIN, name, handler, schema, response)
