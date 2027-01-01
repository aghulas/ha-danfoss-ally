"""Since when each device has been offline, as Home Assistant itself saw it (pure, in memory).

No source gives that time: the cloud's ``update_time`` is event-driven and a bridge publishes only
``online`` / ``offline``. The tracker therefore notes when a device goes offline. It is *exact* when
the device was seen online just before; otherwise (offline when Home Assistant started, or when its
source answered again) the device has been offline **at least** since then.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import dataclass

from pydanfoss_cloud import DanfossDevice

# At start the Companion holds a device as online until its retained availability arrives: a device
# "online" for less than this was never really seen online.
SETTLE_S = 120.0


@dataclass(frozen=True, slots=True)
class OfflineSince:
    """``at``: unix time. ``exact``: False when it is only a lower bound of the absence."""

    at: float
    exact: bool


class OfflineTracker:
    """Fed with the fleet at every update; read by the overview and the relay repair."""

    def __init__(self) -> None:
        self._first_online: dict[str, float] = {}
        self._since: dict[str, OfflineSince] = {}
        # Of the devices above: when their source fell silent, and for how long it did in all.
        self._silent_at: dict[str, float] = {}
        self._silent_s: dict[str, float] = {}

    def update(
        self,
        devices: Iterable[DanfossDevice],
        now: float,
        is_current: Callable[[str], bool] = lambda _dev_id: True,
    ) -> None:
        """Note the devices that went offline, came back, or left the fleet.

        While its source does not answer (``is_current`` false), a device's state is the last one
        known: nothing is concluded from it, and the time of a later loss is only a minimum.
        """
        present = set()
        for dev in devices:
            present.add(dev.id)
            if not is_current(dev.id):
                self._first_online.pop(dev.id, None)
                if dev.id in self._since:
                    self._silent_at.setdefault(dev.id, now)
            elif dev.online is not False:
                for table in (self._since, self._silent_at, self._silent_s):
                    table.pop(dev.id, None)
                self._first_online.setdefault(dev.id, now)
            elif dev.id not in self._since:
                first = self._first_online.get(dev.id)
                self._since[dev.id] = OfflineSince(
                    now, first is not None and now - first >= SETTLE_S
                )
            elif dev.id in self._silent_at:
                silence = now - self._silent_at.pop(dev.id)
                self._silent_s[dev.id] = self._silent_s.get(dev.id, 0.0) + silence
        for table in (self._first_online, self._since, self._silent_at, self._silent_s):
            for gone in table.keys() - present:
                table.pop(gone)

    def since(self, dev_id: str) -> OfflineSince | None:
        """When this device went offline, or None while it is online or unknown."""
        return self._since.get(dev_id)

    def seen_offline_s(self, dev_id: str, now: float) -> float:
        """How long it was seen offline since then, the silences of its source left out.

        For a device whose source answers now.
        """
        since = self._since.get(dev_id)
        return 0.0 if since is None else now - since.at - self._silent_s.get(dev_id, 0.0)
