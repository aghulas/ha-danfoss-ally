"""Setpoint of ONE Danfoss Icon / Icon2 room: a supervised trial, closed by default.

Everything else about Icon is read only (``companion_icon``). No write is proven on that hardware:
this one opens only on the room chosen in the options, for its owner to try it
(``docs/first-write-procedure.md``, Icon sheet).

What a write is worth. Zigbee2MQTT publishes the new setpoint once the controller has acknowledged
it, but it publishes the value ASKED for. So the setpoint is then read again from the controller,
and a different answer is an error. A state message does not say why it was sent: another one could
pass for that answer. Only the owner, at the thermostat, proves the write.
"""

from __future__ import annotations

import asyncio
import json
import logging
import math
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from homeassistant.components import mqtt
from homeassistant.components.number import NumberDeviceClass, NumberEntity, NumberMode
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory, UnitOfTemperature
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from .companion_icon import IconEntity, icon_room_key
from .entity import remove_registry_entries

if TYPE_CHECKING:
    from .mqtt_companion import MqttCompanionCoordinator

_LOGGER = logging.getLogger(__name__)

# Range and step of Zigbee2MQTT for both generations; the room's own limits narrow it.
SETPOINT_LOW = 5.0
SETPOINT_HIGH = 35.0
SETPOINT_STEP = 0.5
ANSWER_TIMEOUT_S = 15.0
# After the first message that follows the reading: a contradiction may be right behind it.
SETTLE_S = 2.0

_KEY = "setpoint_trial"


def _bounds(companion: MqttCompanionCoordinator, dev_id: str, endpoint: int) -> tuple[float, float]:
    low, high = companion.icons.limits.get((dev_id, endpoint), (None, None))
    return max(SETPOINT_LOW, low or SETPOINT_LOW), min(SETPOINT_HIGH, high or SETPOINT_HIGH)


async def async_write_icon_setpoint(
    companion: MqttCompanionCoordinator, dev_id: str, endpoint: int, value: float
) -> None:
    """Send a room's setpoint, then have it read again; raise unless the controller agrees."""
    icons = companion.icons
    if icons.trial_room != icon_room_key(dev_id, endpoint):
        raise HomeAssistantError("Icon setpoint: this room is not the one open for the trial")
    dev = icons.devices.get(dev_id)
    room = dev.rooms.get(endpoint) if dev is not None else None
    prefix = icons.prefix_of(dev_id)
    if dev is None or room is None or prefix is None:
        raise HomeAssistantError("Icon setpoint: the room is not there")
    if not (dev.online and room.reachable and companion.bridge_online.get(prefix, False)):
        raise HomeAssistantError("Icon setpoint: the room is not reachable")
    if room.setpoint is None:
        # Never seen, or not in °C (Zigbee2MQTT set to Fahrenheit for this device).
        raise HomeAssistantError("Icon setpoint: the current setpoint is not known in °C")
    if dev.cooling:
        raise HomeAssistantError("Icon setpoint: not sent while the system is cooling")
    low, high = _bounds(companion, dev_id, endpoint)
    if not math.isfinite(value) or not low <= value <= high or value * 2 != round(value * 2):
        raise HomeAssistantError(
            f"Icon setpoint: {value} refused, expected {low} to {high} °C in steps of 0.5"
        )

    heard: asyncio.Queue[float] = asyncio.Queue()
    topic = f"{prefix}/{dev.name}/{endpoint}"

    async def _publish(action: str, payload: dict[str, Any]) -> None:
        await mqtt.async_publish(
            companion.hass, f"{topic}/{action}", json.dumps(payload), qos=0, retain=False
        )

    async with icons.write_lock:
        unwatch = icons.watch(dev_id, endpoint, heard.put_nowait)
        try:
            await _publish("set", {"occupied_heating_setpoint": value})
            try:
                async with asyncio.timeout(ANSWER_TIMEOUT_S):
                    while await heard.get() != value:
                        pass
            except TimeoutError as err:
                raise HomeAssistantError(
                    "Icon setpoint: not acknowledged by the controller (see Zigbee2MQTT's log)"
                ) from err

            while not heard.empty():
                heard.get_nowait()
            await _publish("get", {"occupied_heating_setpoint": ""})
            try:
                async with asyncio.timeout(ANSWER_TIMEOUT_S):
                    answer = await heard.get()
            except TimeoutError as err:
                raise HomeAssistantError(
                    "Icon setpoint: acknowledged, but the controller did not answer the reading"
                ) from err
            await asyncio.sleep(SETTLE_S)
            while not heard.empty():
                answer = heard.get_nowait()
            if answer != value:
                raise HomeAssistantError(
                    f"Icon setpoint: the controller holds {answer} °C, not {value} °C"
                )
        finally:
            unwatch()


class IconSetpointTrial(IconEntity, NumberEntity):
    """Setpoint of the room under trial."""

    _attr_translation_key = "icon_setpoint_trial"
    _attr_device_class = NumberDeviceClass.TEMPERATURE
    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
    _attr_native_step = SETPOINT_STEP
    _attr_entity_category = EntityCategory.CONFIG
    _attr_mode = NumberMode.BOX

    def __init__(self, companion: MqttCompanionCoordinator, dev_id: str, endpoint: int) -> None:
        super().__init__(companion, dev_id, endpoint, _KEY)

    @property
    def available(self) -> bool:
        reading = self._reading
        return reading is not None and reading[1].reachable and reading[1].setpoint is not None

    @property
    def native_value(self) -> float | None:
        reading = self._reading
        return None if reading is None else reading[1].setpoint

    @property
    def native_min_value(self) -> float:
        return _bounds(self._companion, self._dev_id, self._endpoint)[0]

    @property
    def native_max_value(self) -> float:
        return _bounds(self._companion, self._dev_id, self._endpoint)[1]

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"write_path": "mqtt_companion", "write_trial": True}

    async def async_set_native_value(self, value: float) -> None:
        await async_write_icon_setpoint(self._companion, self._dev_id, self._endpoint, value)


@callback
def async_track_icon_trial(
    hass: HomeAssistant,
    entry: ConfigEntry,
    companion: MqttCompanionCoordinator,
    add: Callable[[list[Any]], None],
) -> CALLBACK_TYPE:
    """Provide the setpoint of the room under trial, and remove it from any other."""
    icons = companion.icons
    provided: str | None = None
    checked: str | None = None

    @callback
    def _sync() -> None:
        nonlocal provided, checked
        armed = icons.trial_room
        if armed != checked:
            checked = armed
            registry = er.async_get(hass)
            remove_registry_entries(
                hass,
                entry,
                "number",
                [
                    known.unique_id
                    for known in er.async_entries_for_config_entry(registry, entry.entry_id)
                    if known.domain == "number"
                    and known.unique_id.startswith("icon_")
                    and known.unique_id.endswith(f"_{_KEY}")
                    and known.unique_id != f"{armed}_{_KEY}"
                ],
            )
            provided = None
            if armed:
                _LOGGER.warning("Supervised trial open: setpoint of one Danfoss Icon room")
        if not armed or provided == armed:
            return
        for dev in icons.devices.values():
            for number, room in dev.rooms.items():
                if icon_room_key(dev.id, number) == armed and room.setpoint is not None:
                    provided = armed
                    add([IconSetpointTrial(companion, dev.id, number)])

    _sync()
    return companion.async_add_listener(_sync)
