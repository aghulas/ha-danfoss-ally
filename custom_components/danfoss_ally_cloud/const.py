"""Constants of the Danfoss Ally Companion integration.

The device and protocol constants (DP codes, setpoint bounds, verified products) live in the
``pydanfoss_cloud`` library; the ones used here are re-exported. This file keeps what is specific to
Home Assistant (domain, platforms, data keys, options).
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from pydanfoss_cloud.const import (  # noqa: F401 - re-export
    DP_LOWER_TEMP,
    DP_UPPER_TEMP,
    SETPOINT_MAX,
    SETPOINT_MIN,
    SETPOINT_STEP,
    WRITE_VERIFIED_PRODUCTS,
)

if TYPE_CHECKING:
    from homeassistant.config_entries import ConfigEntry

# The domain keeps its historical name: changing it would lose every entity, name and history.
DOMAIN = "danfoss_ally_cloud"

PLATFORMS = ["climate", "sensor", "binary_sensor", "switch", "number", "select"]

# Keys of hass.data[DOMAIN][entry_id].
DATA_COORDINATOR = "coordinator"
DATA_JOBS = "jobs"  # in-memory queue of write jobs (WriteJob)
DATA_OFFLINE = "offline_tracker"  # since when each device is offline (offline_tracker)
DATA_SCHEDULES = "schedules"  # per-target schedule cache (read on demand)
DATA_HEATING_VOLUMES = "heating_volumes"  # HeatingVolumes, absent if its file is unreadable
DATA_HEATING_PROBES = "heating_probes"
DATA_HEATING_JOURNAL = "heating_journal"  # HeatingJournal, absent if its file is unreadable

# The one connection mode (docs/architecture/companion-contract.md). An entry without it, or with
# another value, is one of the Direct Cloud mode removed in 2027.1.4.
CONF_CONNECTION_MODE = "connection_mode"
CONNECTION_MODE_MQTT_COMPANION = "mqtt_companion"
CONF_MQTT_PREFIXES = "mqtt_prefixes"
DEFAULT_MQTT_PREFIXES = "zigbee2mqtt,danfoss2mqtt"
# Tick of the Companion's virtual-room feeds (companion_rooms.async_sync_telemetry). 6 min: longer
# than the 5-min per-head floor of the external-sensor feed (so consecutive ticks always clear it),
# and short enough that the 20-min keep-alive lands at 24-26 min, under the head's 30-min deadline.
COMPANION_TELEMETRY_INTERVAL = 360  # seconds
# The two periodic feeds to Zigbee2MQTT heads of a virtual room, each behind its own option
# (pydanfoss-cloud docs/z2m-parity.md). Closed by default; see __init__.async_setup_entry
# for the one-time carry-over of an install that was already feeding its heads from a room sensor.
CONF_COMPANION_FEED_EXTERNAL_SENSOR = "companion_feed_external_sensor"
DEFAULT_COMPANION_FEED_EXTERNAL_SENSOR = False
CONF_COMPANION_FEED_LOAD_MEAN = "companion_feed_load_mean"
# Supervised trial: the ONE Icon room (``icon_<ieee>_<n>``) whose setpoint may be written. Empty by
# default: nothing is then ever sent to an Icon (companion_icon_write).
CONF_COMPANION_ICON_TRIAL_ROOM = "companion_icon_trial_room"
DEFAULT_COMPANION_FEED_LOAD_MEAN = False


def is_companion_entry(entry: ConfigEntry) -> bool:
    """False for an entry of the former Direct Cloud mode, which is no longer set up."""
    return entry.data.get(CONF_CONNECTION_MODE) == CONNECTION_MODE_MQTT_COMPANION


def parse_mqtt_prefixes(raw: object) -> list[str]:
    """Normalize a companion prefixes input (list or comma string) to a de-duplicated list."""
    if isinstance(raw, list):
        prefixes = [str(p).strip().rstrip("/") for p in raw if str(p).strip().rstrip("/")]
    else:
        prefixes = [p.strip().rstrip("/") for p in str(raw).split(",") if p.strip().rstrip("/")]
    return list(dict.fromkeys(prefixes))
