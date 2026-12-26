"""Checked writes for what the user typed in: the journal and the volumes (contract §3.8, §3.10)."""

from __future__ import annotations

import logging
from collections.abc import Callable
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

_LOGGER = logging.getLogger(__name__)


async def async_save(
    hass: HomeAssistant, storage: Callable[[], Store[dict[str, Any]]], data: dict[str, Any]
) -> bool:
    """Write the file and read it back; False when the disk refused it.

    A write that fails (disk full or read-only) is only logged by ``Store``. While Home Assistant
    stops, the write is put off to its very end and cannot be checked.
    """
    await storage().async_save(data)
    if hass.is_stopping:
        return True
    try:
        return await storage().async_load() == data
    except Exception:
        _LOGGER.exception("A file just written could not be read back")
        return False
