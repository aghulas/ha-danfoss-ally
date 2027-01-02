"""Preheat is a setting of a room, never of one head.

The cloud only holds a copy of a head's preheat and no bridge writes it for one head, so a head gets
no preheat switch. A room of the room coordinator does. Synthetic data only.
"""

from __future__ import annotations

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er

from .common import CLOUD, ROOMS, Z2M, Bridges, announced


async def test_preheat_switch_on_a_coordinator_room_only(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await bridges.online()
    await bridges.push(f"{Z2M}/bridge/devices", [announced("0xA1", prefix=Z2M)])
    await bridges.push(f"{CLOUD}/bridge/devices", [announced("dev-1")])
    await bridges.push(
        f"{CLOUD}/bridge/rooms", [{"group_id": "g1", "name": "Salle 1", "members": ["dev-1"]}]
    )
    await bridges.push(
        f"{ROOMS}/bridge/rooms", [{"group_id": "r1", "name": "Salle 2", "members": ["0xA1"]}]
    )
    for topic in (f"{Z2M}/0xA1", f"{CLOUD}/dev-1"):  # both heads report one
        await bridges.push(topic, {"programming_operation_mode": "schedule_with_preheat"})
    assert {dev.preheat for dev in bridges.view.data.values()} == {True}

    entries = er.async_entries_for_config_entry(er.async_get(hass), bridges.entry.entry_id)
    switches = {e.unique_id for e in entries if e.domain == "switch"}
    assert {u for u in switches if "preheat" in u} == {"r1_room_preheat"}
    for head in ("0xA1", "dev-1"):  # the settings a head does have
        assert {f"{head}_child_lock", f"{head}_window_detection"} <= switches
