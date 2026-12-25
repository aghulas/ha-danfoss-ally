"""Heat demands that are only a valve exercise, as the room coordinator proves them (§3.6).

A Danfoss head sometimes opens its valve to learn its travel (its "adaptation run") and reports a
heat demand meanwhile, whatever the room needs. Its own ``adaptation_run_status`` only says that a
run is in progress, not that the room needs no heat. The room coordinator (``pydanfoss-cloud`` >=
0.16.0) settles that from the head's messages and publishes its verdict on
``<prefix>/bridge/heat_demand``: ``rooms_discounted`` lists the rooms holding such heads,
``rooms_calling`` those where at least one other demand is real.

Only that verdict is used here. Without it (older coordinator, room or isolated head on
``danfoss2mqtt``, message missing or stale, bridge offline) a demand stays a demand.
"""

from __future__ import annotations

import time
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from pydanfoss_cloud import DanfossDevice

    from .mqtt_companion import MqttCompanionCoordinator

REASON_ADAPTATION = "adaptation_run"


def _demands_heat(dev: DanfossDevice) -> bool:
    """Same rule as the overview and the room coordinator, an offline head's last word included."""
    return bool(dev.heat_request or dev.heating)


def _number(value: Any) -> float | None:
    return float(value) if isinstance(value, int | float) and not isinstance(value, bool) else None


def _discounted_heads(companion: MqttCompanionCoordinator, group_id: str) -> int:
    """How many demands of the room its coordinator discounts, 0 unless all of them are proven."""
    if not companion.is_coordinator_room(group_id):
        return 0
    prefix = companion.prefix_of_room(group_id)
    if prefix is None or not companion.bridge_online.get(prefix, False):
        return 0
    demand = companion.heat_demand_by_prefix.get(prefix) or {}
    stamp, valid_for = _number(demand.get("ts")), _number(demand.get("valid_for_s"))
    if stamp is None or valid_for is None or time.time() - stamp > valid_for:
        return 0
    calling, discounted = demand.get("rooms_calling"), demand.get("rooms_discounted")
    if not isinstance(calling, list) or not isinstance(discounted, list):
        return 0
    if any(not isinstance(r, dict) or str(r.get("group_id")) == group_id for r in calling):
        return 0
    for room in discounted:
        if (
            isinstance(room, dict)
            and str(room.get("group_id")) == group_id
            and room.get("reason") == REASON_ADAPTATION
        ):
            return int(_number(room.get("heads")) or 0)
    return 0


def exercising_heads(coordinator: Any, group_id: str) -> frozenset[str]:
    """Heads of a room whose heat demand is proven to be a valve exercise; empty when in doubt.

    All the demanding heads of the room, or none: the coordinator counts the discounted heads
    without naming them, but lists the room as calling as soon as one demand is real. More demands
    here than it discounted means one started since its last message: none is hidden then. A demand
    that becomes real, or changes heads, without changing that count shows once the coordinator has
    published again (its tick, 15 s by default).
    """
    companion: MqttCompanionCoordinator | None = getattr(coordinator, "companion", None)
    if companion is None:
        return frozenset()
    count = _discounted_heads(companion, group_id)
    if count == 0:
        return frozenset()
    demanding = [
        dev
        for head_id in coordinator.room_members(group_id)
        if (dev := coordinator.data.get(head_id)) is not None and _demands_heat(dev)
    ]
    if len(demanding) > count:
        return frozenset()
    for dev in demanding:
        route = companion.device_route.get(dev.id)
        if not dev.online or route is None or not companion.bridge_online.get(route[0], False):
            return frozenset()  # its demand is an old one: nothing says what it is now
    return frozenset(dev.id for dev in demanding)
