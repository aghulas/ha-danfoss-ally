"""Volumes: which radiators share the same air, when the Danfoss room does not say it (§3.10).

Only for the comparisons of ``heating_pairs``: a volume changes no Danfoss or Zigbee2MQTT room, no
programme, and nothing is ever sent to a device. Only the volumes the user defined are stored; a
radiator in none of them stays in the volume of its room, so an empty file is the default.

Kept in Home Assistant's own storage, one file per config entry, like the journal of §3.8. What the
file holds is never trimmed by itself: a head can be missing for a moment, just after a start.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from collections.abc import Iterable
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from . import heating_history as heating
from .const import DATA_HEATING_VOLUMES, DOMAIN
from .heating_pairs import divide
from .heating_storage import async_save
from .ops_common import OperationError

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
MAX_NAME_LENGTH = 60

Volume = dict[str, Any]


def _storage(hass: HomeAssistant, entry_id: str) -> Store[dict[str, Any]]:
    return Store(hass, STORAGE_VERSION, f"{DOMAIN}.{entry_id}.heating_volumes", atomic_writes=True)


async def async_remove(hass: HomeAssistant, entry_id: str) -> None:
    """Delete the volumes of a removed config entry."""
    await _storage(hass, entry_id).async_remove()


async def async_setup(hass: HomeAssistant, store: dict, entry_id: str) -> None:
    """Load the volumes of an entry into its store. Never prevents the entry from starting."""
    book = HeatingVolumes(hass, store, entry_id)
    try:
        await book.async_load()
    except Exception:
        # As for the journal: without them in the store nothing can overwrite the file.
        _LOGGER.exception("The heating volumes could not be read; they are left as they are")
        return
    store[DATA_HEATING_VOLUMES] = book


def find(store: dict) -> HeatingVolumes | None:
    """The volumes of an entry; None when their file cannot be read."""
    return store.get(DATA_HEATING_VOLUMES)


def of(store: dict) -> HeatingVolumes:
    book = find(store)
    if book is None:
        raise OperationError("volumes_unavailable", "the heating volumes could not be read")
    return book


class HeatingVolumes:
    """Volumes defined by the user for one config entry. A head is in one of them at most."""

    def __init__(self, hass: HomeAssistant, store: dict, entry_id: str) -> None:
        self._hass = hass
        self._store = store
        self._entry_id = entry_id
        self._lock = asyncio.Lock()
        self.volumes: dict[str, Volume] = {}

    async def async_load(self) -> None:
        data = await _storage(self._hass, self._entry_id).async_load()
        self.volumes = {
            volume["id"]: {
                "id": volume["id"],
                "name": volume["name"],
                "heads": [{k: h[k] for k in ("head_id", "name", "room")} for h in volume["heads"]],
            }
            for volume in (data or {}).get("volumes", [])
        }

    async def _save(self, volumes: dict[str, Volume]) -> None:
        data = {"volumes": list(volumes.values())}
        if not await async_save(self._hass, lambda: _storage(self._hass, self._entry_id), data):
            raise OperationError("volumes_not_saved", "the heating volumes were not written")
        self.volumes = volumes

    def payload(self) -> dict[str, Any]:
        return {"volumes": sorted(self.volumes.values(), key=lambda v: str(v["name"]).casefold())}

    async def async_put(self, fields: dict[str, Any]) -> dict[str, Any]:
        """Define a volume, or change the one given by ``volume``: its name and all its heads.

        Its heads leave the volume they were in, in the same write; a volume left empty is dropped.
        """
        name = " ".join(str(fields["name"]).split())
        if not name:
            raise OperationError("missing_name", "a volume needs a name")
        rooms = heating.circuit_rooms(self._store, fields.get("circuit"), fields.get("targets"))
        room_of = {h: str(room["target"]["id"]) for room in rooms for h in room["head_ids"]}
        names = heating.head_names(self._store, room_of)
        async with self._lock:
            volume_id = fields.get("volume")
            old = None if volume_id is None else self.volumes.get(volume_id)
            if volume_id is not None and old is None:
                raise OperationError("unknown_volume", f"volume not found: {volume_id}")
            # A head this circuit does not have can only stay where it was.
            kept = {h["head_id"]: h for h in (old["heads"] if old else ())}
            heads = []
            for head_id in dict.fromkeys(fields["heads"]):
                if head_id in room_of:
                    head = {"head_id": head_id, "name": names[head_id], "room": room_of[head_id]}
                elif head_id in kept:
                    head = kept[head_id]
                else:
                    raise OperationError("unknown_target", f"radiator not in circuit: {head_id}")
                heads.append(head)
            if not any(h["head_id"] in room_of for h in heads):
                raise OperationError("unknown_target", "no radiator of this circuit given")
            volume = {"id": old["id"] if old else uuid.uuid4().hex, "name": name, "heads": heads}
            taken = {h["head_id"] for h in heads}
            volumes = {}
            for own in self.volumes.values():
                rest = [h for h in own["heads"] if h["head_id"] not in taken]
                if own["id"] != volume["id"] and rest:
                    volumes[own["id"]] = {**own, "heads": rest}
            volumes[volume["id"]] = volume
            # The rooms' names too, even of a room wholly taken by volumes: its own place is back as
            # soon as one of them is undone.
            others = [
                p["name"] for p in divide(rooms, volumes.values()) if p["volume"] != volume["id"]
            ]
            others += [room["name"] for room in rooms]
            if name.casefold() in {str(other).casefold() for other in others}:
                raise OperationError("name_taken", "a room or place of the circuit has this name")
            await self._save(volumes)
        return {"volume": volume}

    async def async_delete(self, volume_ids: Iterable[str]) -> dict[str, Any]:
        """Give the radiators of these volumes back to the volume of their room."""
        async with self._lock:
            gone = [v for v in dict.fromkeys(volume_ids) if v in self.volumes]
            if not gone:
                raise OperationError("unknown_volume", "volume not found")
            await self._save({k: v for k, v in self.volumes.items() if k not in gone})
        return {"volumes": gone}
