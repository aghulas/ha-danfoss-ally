"""What an administrator chose once for the heating curve (contract §3.11): sensors and morning.

Any temperature sensor of Home Assistant that keeps statistics: one for the outdoor air, one for the
water of each circuit. They are only read. Kept in Home Assistant's own storage, one file per config
entry, like the volumes of §3.10. A sensor is remembered by its registry id when it has one, so
renaming it changes nothing. The same file holds the time the rooms must be ready in the morning,
for every circuit: it only serves the computation.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import time
from typing import Any

from homeassistant.const import UnitOfTemperature
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.storage import Store

from . import heating_history as heating
from .const import DATA_HEATING_PROBES, DOMAIN
from .heating_storage import async_save
from .ops_common import OperationError

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
_UNITS = frozenset(unit.value for unit in UnitOfTemperature)


def _storage(hass: HomeAssistant, entry_id: str) -> Store[dict[str, Any]]:
    return Store(hass, STORAGE_VERSION, f"{DOMAIN}.{entry_id}.heating_probes", atomic_writes=True)


async def async_remove(hass: HomeAssistant, entry_id: str) -> None:
    """Delete the choice of a removed config entry."""
    await _storage(hass, entry_id).async_remove()


async def async_setup(hass: HomeAssistant, store: dict, entry_id: str) -> None:
    """Load the sensors of an entry into its store. Never prevents the entry from starting."""
    book = HeatingProbes(hass, store, entry_id)
    try:
        await book.async_load()
    except Exception:
        # As for the journal: without them in the store nothing can overwrite the file.
        _LOGGER.exception("The heating sensors could not be read; they are left as they are")
        return
    store[DATA_HEATING_PROBES] = book


def find(store: dict) -> HeatingProbes | None:
    """The sensors of an entry; None when their file cannot be read."""
    return store.get(DATA_HEATING_PROBES)


def of(store: dict) -> HeatingProbes:
    book = find(store)
    if book is None:
        raise OperationError("probes_unavailable", "the heating sensors could not be read")
    return book


@callback
def _checked(hass: HomeAssistant, entity_id: str) -> str:
    """What to remember of a sensor; refuses what has no temperature history to read."""
    state = hass.states.get(entity_id)
    if state is None or not entity_id.startswith("sensor."):
        raise OperationError("unknown_sensor", f"sensor not found: {entity_id}")
    if (
        state.attributes.get("unit_of_measurement") not in _UNITS
        or state.attributes.get("state_class") != "measurement"
    ):
        raise OperationError("not_a_temperature", f"no temperature statistics: {entity_id}")
    entry = er.async_get(hass).async_get(entity_id)
    return entry.id if entry is not None else entity_id


def _time(value: str | None) -> time | None:
    return None if value is None else time.fromisoformat(value)


def _text(value: time | None) -> str | None:
    return None if value is None else value.strftime("%H:%M")


class HeatingProbes:
    """Sensors, and time of the morning, chosen for one config entry."""

    def __init__(self, hass: HomeAssistant, store: dict, entry_id: str) -> None:
        self._hass = hass
        self._store = store
        self._entry_id = entry_id
        self._lock = asyncio.Lock()
        self.outdoor: str | None = None
        self.water: dict[str, str] = {}
        self.ready_at: time | None = None

    async def async_load(self) -> None:
        data = await _storage(self._hass, self._entry_id).async_load() or {}
        outdoor, water = data.get("outdoor"), dict(data.get("water") or {})
        if not all(isinstance(v, str) for v in (outdoor or "", *water, *water.values())):
            raise ValueError("unexpected content")
        ready_at = _time(data.get("ready_at"))  # absent from a file written before 2.17.0
        self.outdoor, self.water, self.ready_at = outdoor, water, ready_at

    @callback
    def _describe(self, remembered: str | None) -> dict[str, Any] | None:
        if remembered is None:
            return None
        entity_id = er.async_resolve_entity_id(er.async_get(self._hass), remembered)
        state = self._hass.states.get(entity_id) if entity_id else None
        return {
            # None: the sensor was deleted since.
            "entity_id": entity_id,
            "name": state.name if state is not None else entity_id,
        }

    @callback
    def payload(self, circuit_id: str | None) -> dict[str, Any]:
        """The sensors that serve a circuit; rooms picked by hand have no water sensor."""
        return {
            "outdoor": self._describe(self.outdoor),
            "water": self._describe(self.water.get(circuit_id or "")),
        }

    @property
    def ready_text(self) -> str | None:
        return _text(self.ready_at)

    async def async_put(self, fields: dict[str, Any]) -> dict[str, Any]:
        """Set (or forget, with None) the outdoor sensor, the water sensor of ``circuit``, and the
        time the rooms must be ready.

        A field that is not given is left as it is.
        """
        circuit_id = fields.get("circuit")
        async with self._lock:
            outdoor, water = self.outdoor, dict(self.water)
            if "outdoor" in fields:
                entity_id = fields["outdoor"]
                outdoor = None if entity_id is None else _checked(self._hass, entity_id)
            if "water" in fields:
                if circuit_id is None or not heating.has_circuit(self._store, circuit_id):
                    raise OperationError("unknown_target", f"circuit not found: {circuit_id}")
                entity_id = fields["water"]
                if entity_id is None:
                    water.pop(circuit_id, None)
                else:
                    water[circuit_id] = _checked(self._hass, entity_id)
            ready_at = fields.get("ready_at", self.ready_at)
            data = {"outdoor": outdoor, "water": water, "ready_at": _text(ready_at)}
            if not await async_save(self._hass, lambda: _storage(self._hass, self._entry_id), data):
                raise OperationError("probes_not_saved", "the heating sensors were not written")
            self.outdoor, self.water, self.ready_at = outdoor, water, ready_at
            return {**self.payload(circuit_id), "ready_at": self.ready_text}
