"""Diagnostics with strict redaction.

NEVER expose: password, session material (sid/ecode), signing key, chKey, real device identifiers
(devId/nodeId/meshId). A critical responsibility for a public integration. Decoded values
(temperatures, battery...) are kept, but not the ids.
"""

from __future__ import annotations

import re
from dataclasses import asdict
from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from pydanfoss_cloud import DanfossDevice

from .companion_adapter import CompanionCoordinatorView
from .const import DATA_COORDINATOR, DOMAIN

# Entry keys to redact. The account, session and installation secrets are those of an entry of the
# former Direct Cloud mode: it may still hold them.
TO_REDACT = {
    "username",  # account email (personal data)
    "password",
    "sign_key",
    "ch_key",
    "chKey",
    "device_id",
    "deviceId",
    "sid",
    "ecode",
    "token",
    "access_token",
    "session",
    "local_key",
    "localKey",
    "uid",
    "cloud_mqtt_supervised_head",  # option holding a real device id
    "local_supervised_head",  # option holding a real device id
    "companion_icon_trial_room",  # option holding a real device id
}
# Device fields that identify the real hardware (to redact).
DEVICE_REDACT = {"id", "node_id", "mesh_id", "dps"}
# A device never renamed in Zigbee2MQTT has its hardware address as its name.
_ADDRESS = re.compile(r"(0x)?[0-9a-f]{16}", re.IGNORECASE)


def _device(dev: DanfossDevice) -> dict[str, Any]:
    """A device without what identifies the hardware; the name the user gave it stays."""
    address = dev.name is not None and (dev.name == dev.id or _ADDRESS.search(dev.name))
    return async_redact_data(asdict(dev), DEVICE_REDACT | ({"name"} if address else set()))


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: ConfigEntry
) -> dict[str, Any]:
    diag: dict[str, Any] = {
        "entry": async_redact_data(dict(entry.data), TO_REDACT),
        "options": async_redact_data(dict(entry.options), TO_REDACT),
    }
    store = hass.data.get(DOMAIN, {}).get(entry.entry_id)
    if store is None:  # not running, or an entry of the former Direct Cloud mode
        return diag
    coordinator: CompanionCoordinatorView = store[DATA_COORDINATOR]
    diag["device_count"] = len(coordinator.data)
    diag["devices"] = [_device(dev) for dev in coordinator.data.values()]
    companion = coordinator.companion
    if companion.icons.devices:
        # Floor heating: no hardware here to check against, so an owner's report is what counts.
        diag["icon"] = [
            async_redact_data(
                {**asdict(dev), "declared_rooms": sorted(dev.declared_rooms or ())},
                {"id", "name"},
            )
            for dev in companion.icons.devices.values()
        ]
    if companion.cloud_documents:
        diag["cloud_bridges"] = dict(companion.cloud_documents)
    return diag
