"""Danfoss Ally Companion integration.

Entry point: subscribes to the MQTT bridges (``zigbee2mqtt``, ``danfoss2mqtt``) through Home
Assistant's own MQTT integration and builds the rooms, entities and heating indicators on top of
them (see docs/architecture/overview.md). An entry of the former Direct Cloud mode is no longer set
up: a Repairs notice says how to move to the bridges.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import timedelta
from types import ModuleType
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.helpers.typing import ConfigType

from . import companion_rooms, heating_journal, heating_probes, heating_volumes
from .companion_adapter import CompanionCoordinatorView, build_companion_store
from .companion_icon import icon_device_keys
from .companion_relays import RELAY_STATUS_RECHECK_S
from .companion_rooms import CompanionRoomManager
from .const import (
    COMPANION_TELEMETRY_INTERVAL,
    CONF_COMPANION_FEED_EXTERNAL_SENSOR,
    CONF_COMPANION_FEED_LOAD_MEAN,
    CONF_COMPANION_ICON_TRIAL_ROOM,
    CONF_MQTT_PREFIXES,
    DATA_COORDINATOR,
    DATA_JOBS,
    DATA_OFFLINE,
    DATA_SCHEDULES,
    DEFAULT_COMPANION_FEED_EXTERNAL_SENSOR,
    DEFAULT_COMPANION_FEED_LOAD_MEAN,
    DOMAIN,
    PLATFORMS,
    is_companion_entry,
    parse_mqtt_prefixes,
)
from .frontend import async_register_frontend, async_unregister_frontend
from .moving import HEATING, async_carry_over
from .mqtt_companion import DEFAULT_COMPANION_PREFIXES, MqttCompanionCoordinator
from .offline_tracker import OfflineTracker
from .repairs import (
    clear_direct_cloud_removed,
    clear_repairs,
    raise_direct_cloud_removed,
    sync_cloud_bridges,
    sync_coordinator_relays,
    sync_head_schedule_drift,
    sync_relay_offline,
    sync_repairs,
)
from .services import async_register_services
from .websocket_api import async_register as async_register_ws
from .writejob import JobManager

_LOGGER = logging.getLogger(__name__)


@dataclass(slots=True)
class DanfossRuntimeData:
    """Typed runtime container stored on ``entry.runtime_data``."""

    coordinator: CompanionCoordinatorView
    jobs: JobManager
    schedules: dict[str, Any] = field(default_factory=dict)


DanfossConfigEntry = ConfigEntry[DanfossRuntimeData]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Integration-wide setup (once per instance).

    Registers the actions and WebSocket commands, serves the embedded frontend and declares its
    Lovelace resource here - never in `async_setup_entry` (contract §6). Best-effort: does not
    prevent startup.
    """
    async_register_services(hass)
    async_register_ws(hass)
    await async_register_frontend(hass)
    return True


def _apply_companion_feed_options(room_manager: Any, entry: ConfigEntry) -> None:
    """Open or close the Companion's two virtual-room feeds from the entry's options."""
    room_manager.feed_external_sensor = bool(
        entry.options.get(
            CONF_COMPANION_FEED_EXTERNAL_SENSOR, DEFAULT_COMPANION_FEED_EXTERNAL_SENSOR
        )
    )
    room_manager.feed_load_mean = bool(
        entry.options.get(CONF_COMPANION_FEED_LOAD_MEAN, DEFAULT_COMPANION_FEED_LOAD_MEAN)
    )


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up an entry: subscribe to zigbee2mqtt and/or danfoss2mqtt, or refuse a former mode."""
    if not is_companion_entry(entry):
        # Direct Cloud, removed in 2027.1.4. Nothing is read, nothing is sent: the account stored
        # in the entry is not used any more. The notice says what to do.
        raise_direct_cloud_removed(hass, entry.entry_id)
        return True

    # Prefer prefixes edited through the options flow (companion options), falling back to the
    # ones chosen at config time, then the default pair.
    raw_prefixes = (
        entry.options.get(CONF_MQTT_PREFIXES)
        or entry.data.get(CONF_MQTT_PREFIXES)
        or list(DEFAULT_COMPANION_PREFIXES)
    )
    prefixes = tuple(parse_mqtt_prefixes(raw_prefixes))
    companion = MqttCompanionCoordinator(hass, prefixes=prefixes or DEFAULT_COMPANION_PREFIXES)
    room_manager = CompanionRoomManager(companion)
    companion.async_set_icon_trial_room(entry.options.get(CONF_COMPANION_ICON_TRIAL_ROOM) or None)
    await room_manager.async_load(hass, entry.entry_id)

    # The two feeds are closed unless their option is on. One-time carry-over: an entry that has
    # never stored the sensor option and already holds a virtual room with a room sensor was being
    # fed before the option existed; cutting that silently on upgrade would drop its heads back to
    # their own sensor. Store the decision either way, so a room created later starts closed.
    if CONF_COMPANION_FEED_EXTERNAL_SENSOR not in entry.options:
        carried = any(cfg.sensor_id for cfg in room_manager.virtual_rooms.values())
        hass.config_entries.async_update_entry(
            entry, options={**entry.options, CONF_COMPANION_FEED_EXTERNAL_SENSOR: carried}
        )
        if carried:
            _LOGGER.warning(
                "Companion: the room-sensor feed to Zigbee2MQTT heads was already in use on this "
                "entry and stays enabled; it is now an option of the integration"
            )
    _apply_companion_feed_options(room_manager, entry)
    await companion.async_start()

    store = build_companion_store(companion, room_manager)
    view = store[DATA_COORDINATOR]
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = store
    await heating_volumes.async_setup(hass, store, entry.entry_id)
    await heating_probes.async_setup(hass, store, entry.entry_id)
    await heating_journal.async_setup(hass, store, entry.entry_id)
    entry.runtime_data = DanfossRuntimeData(
        coordinator=view,
        jobs=store[DATA_JOBS],
        schedules=store[DATA_SCHEDULES],
    )

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    offline = OfflineTracker()
    store[DATA_OFFLINE] = offline

    def _source_answers(dev_id: str) -> bool:
        route = companion.device_route.get(dev_id)
        if route is None or not companion.bridge_online.get(route[0], False):
            return False
        # The bridge runs but the cloud does not answer it: it then publishes its devices offline.
        return companion.cloud_status.get(route[0], {}).get("cloud_read") != "stale"

    @callback
    def _sync_offline() -> None:
        sync_relay_offline(hass, entry.entry_id, companion.data, offline, _source_answers)

    _sync_offline()

    @callback
    def _on_companion_update() -> None:
        sync_repairs(hass, entry.entry_id, companion.data)
        sync_head_schedule_drift(
            hass,
            entry.entry_id,
            companion.head_schedules,
            companion.data,
            companion.holidays,
            companion.device_home,
        )
        sync_coordinator_relays(hass, entry.entry_id, companion)
        sync_cloud_bridges(hass, entry.entry_id, companion)
        _sync_offline()

    @callback
    def _recheck_relays(_now: object = None) -> None:
        # A coordinator that falls silent sends nothing: its relay status ages on the clock.
        # So do a relay that stays offline and a bridge that has stopped.
        sync_coordinator_relays(hass, entry.entry_id, companion)
        sync_cloud_bridges(hass, entry.entry_id, companion)
        _sync_offline()

    async def _periodic_telemetry(_now: object = None) -> None:
        await room_manager.async_sync_telemetry()

    async def _on_options_update(_hass: HomeAssistant, updated: ConfigEntry) -> None:
        # Editing the subscribed bridge prefixes needs a reload (subscriptions are set at start);
        # a feed-only change applies live, no reload (the feeds read their flag at every tick).
        new_raw = updated.options.get(CONF_MQTT_PREFIXES) or updated.data.get(CONF_MQTT_PREFIXES)
        if new_raw is not None:
            new_prefixes = tuple(parse_mqtt_prefixes(new_raw))
            if new_prefixes and new_prefixes != prefixes:
                await hass.config_entries.async_reload(updated.entry_id)
                return
        _apply_companion_feed_options(room_manager, updated)
        companion.async_set_icon_trial_room(
            updated.options.get(CONF_COMPANION_ICON_TRIAL_ROOM) or None
        )

    entry.async_on_unload(entry.add_update_listener(_on_options_update))
    entry.async_on_unload(companion.async_add_listener(_on_companion_update))
    entry.async_on_unload(
        async_track_time_interval(
            hass, _periodic_telemetry, timedelta(seconds=COMPANION_TELEMETRY_INTERVAL)
        )
    )
    entry.async_on_unload(
        async_track_time_interval(hass, _recheck_relays, timedelta(seconds=RELAY_STATUS_RECHECK_S))
    )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload an entry: its platforms, its notices, its MQTT subscriptions."""
    if not is_companion_entry(entry):
        clear_direct_cloud_removed(hass, entry.entry_id)
        return True
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        clear_repairs(hass, entry.entry_id)
        data = hass.data[DOMAIN].pop(entry.entry_id, None)
        if data:
            await data["companion"].async_stop()
    return unloaded


def _live_device_keys(coordinator: CompanionCoordinatorView) -> set[str]:
    """Identifier values of the devices this entry provides now: heads/relays/sensors the bridges
    declare, rooms (``group_<id>``), homes (``home_<gid>``) and Icon controllers."""
    keys = set(coordinator.data)
    keys |= {f"group_{group_id}" for group_id in coordinator.rooms}
    keys |= {f"home_{gid}" for gid in coordinator.holidays}
    return keys | icon_device_keys(coordinator.companion)


async def async_remove_config_entry_device(
    hass: HomeAssistant, entry: ConfigEntry, device_entry: dr.DeviceEntry
) -> bool:
    """Let the user delete a device from the UI when this entry no longer provides it (a room that
    was dissolved, a head that left the account). A device that is still provided cannot be
    deleted: it would come back at the next reload."""
    if not is_companion_entry(entry):
        return True  # a former Direct Cloud entry provides nothing any more
    data = hass.data.get(DOMAIN, {}).get(entry.entry_id)
    if not data:
        return False
    live = _live_device_keys(data[DATA_COORDINATOR])
    return not any(value in live for domain, value in device_entry.identifiers if domain == DOMAIN)


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Drop what this entry stored; on removal of the LAST entry, also clean up the Lovelace
    resource (contract §6).

    We do not clean up on a simple unload/reload (which only calls `async_unload_entry`), but only
    when no entry remains.
    """
    kept: set[ModuleType] = set()
    if not is_companion_entry(entry):
        clear_direct_cloud_removed(hass, entry.entry_id)
        kept = await async_carry_over(hass, entry)
    # Left by the former Direct Cloud mode: its known homes, and how far its messages were read.
    for left_over in ("homes", "messages"):
        await Store(hass, 1, f"{DOMAIN}.{entry.entry_id}.{left_over}").async_remove()
    await companion_rooms.async_remove(hass, entry.entry_id)
    for kind in HEATING:
        if kind not in kept:
            await kind.async_remove(hass, entry.entry_id)
    # Home Assistant 2025 still lists the entry being removed at this point.
    if all(e.entry_id == entry.entry_id for e in hass.config_entries.async_entries(DOMAIN)):
        await async_unregister_frontend(hass)
