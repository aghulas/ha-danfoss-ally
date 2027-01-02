"""Leaving the former Direct Cloud entry: what the user set on it goes to the Companion entry.

Entities follow by themselves (same unique ids). The rest is tied to the entry: its devices, with
their area and name (recent Home Assistant versions give each entry its own device), and the files
of the heating indicators. Carried over when the old entry is deleted, the last step of the move.
"""

from __future__ import annotations

import logging
from functools import partial
from types import ModuleType

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from . import heating_journal, heating_probes, heating_volumes
from .const import DOMAIN, is_companion_entry
from .heating_storage import async_save

_LOGGER = logging.getLogger(__name__)
HEATING = (heating_volumes, heating_probes, heating_journal)


async def async_carry_over(hass: HomeAssistant, old: ConfigEntry) -> set[ModuleType]:
    """Give the Companion entries what the user set on ``old``, without replacing anything.

    Returns the files that could not be written: the old ones must then be kept.
    """
    failed: set[ModuleType] = set()
    for entry in hass.config_entries.async_entries(DOMAIN):
        if not is_companion_entry(entry) or not _carry_devices(hass, old, entry):
            continue
        enabled = _enable(hass, entry)
        carried = await _carry_files(hass, old, entry, failed)
        if carried or enabled:
            hass.config_entries.async_schedule_reload(entry.entry_id)
    return failed


@callback
def _carry_devices(hass: HomeAssistant, old: ConfigEntry, entry: ConfigEntry) -> bool:
    """Area, name and labels of the devices both entries know; False if they share none."""
    registry = dr.async_get(hass)
    theirs = {
        identifier: device
        for device in dr.async_entries_for_config_entry(registry, entry.entry_id)
        for identifier in device.identifiers
    }
    shared = False
    for former in dr.async_entries_for_config_entry(registry, old.entry_id):
        device = next((theirs[i] for i in former.identifiers if i in theirs), None)
        if device is None:
            continue
        shared = True
        if device.id != former.id:
            registry.async_update_device(
                device.id,
                area_id=device.area_id or former.area_id,
                name_by_user=device.name_by_user or former.name_by_user,
                labels=device.labels | former.labels,
            )
    return shared


@callback
def _enable(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Entities and devices taken over from a disabled entry stay disabled "by the entry" on
    Home Assistant 2025, although their new entry is enabled. True if there were any."""
    if entry.disabled_by is not None:
        return False
    devices = dr.async_get(hass)
    entities = er.async_get(hass)
    found = False
    for device in dr.async_entries_for_config_entry(devices, entry.entry_id):
        if device.disabled_by is dr.DeviceEntryDisabler.CONFIG_ENTRY:
            devices.async_update_device(device.id, disabled_by=None)
            found = True
    for entity in er.async_entries_for_config_entry(entities, entry.entry_id):
        if entity.disabled_by is er.RegistryEntryDisabler.CONFIG_ENTRY:
            entities.async_update_entity(entity.entity_id, disabled_by=None)
            found = True
    return found


async def _carry_files(
    hass: HomeAssistant, old: ConfigEntry, entry: ConfigEntry, failed: set[ModuleType]
) -> bool:
    """Volumes, chosen sensors and journal of adjustments, where ``entry`` has none of its own."""
    carried = False
    for kind in HEATING:
        kept = await kind.storage(hass, old.entry_id).async_load()
        own = await kind.storage(hass, entry.entry_id).async_load() or {}
        if not kept or any(own.values()):
            continue
        if await async_save(hass, partial(kind.storage, hass, entry.entry_id), kept):
            carried = True
        else:
            _LOGGER.error("%s of the deleted entry not copied: its file is kept", kind.__name__)
            failed.add(kind)
    return carried
