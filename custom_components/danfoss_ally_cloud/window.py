"""What a head's open-window reading is worth (pure)."""

from __future__ import annotations

from pydanfoss_cloud import DanfossDevice


def window_blind(dev: DanfossDevice) -> bool:
    """True for a head that does not detect an open window: detection switched off, or
    covered-radiator mode, where Danfoss turns it off."""
    return dev.window_detection is False or dev.radiator_covered is True


def window_state(dev: DanfossDevice) -> bool | None:
    """Open (True), closed (False), or None when the head cannot tell.

    A head that does not detect proves no window closed. With detection switched off, an "open" is a
    leftover, unless it was commanded from outside (``external_open``).
    """
    if dev.window_detection is False:
        commanded = dev.window_open and dev.window_open_internal == "external_open"
        return True if commanded else None
    if dev.radiator_covered is True and not dev.window_open:
        return None
    return dev.window_open
