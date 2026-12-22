"""Local-tunnel supervised-trial numbers: setpoint offset, regulation speed, external sensor."""

from __future__ import annotations

from dataclasses import dataclass

from homeassistant.components.number import NumberEntity, NumberEntityDescription, NumberMode
from homeassistant.const import UnitOfTemperature
from homeassistant.exceptions import HomeAssistantError
from pydanfoss_cloud.local import tunnel

from .coordinator import DanfossCoordinator, DanfossLocalCoordinator
from .entity import DanfossLocalTrialEntity
from .local_write import async_local_write_setting


@dataclass(frozen=True, kw_only=True)
class LocalTrialNumberDescription(NumberEntityDescription):
    """A head setting written through the local tunnel under supervised trial."""

    setting: str  # key of ``local_write.LOCAL_TRIAL_SETTINGS``
    attribute: str  # name given by ``tunnel.name_attributes``
    scale: float = 1.0  # raw value read * scale = value shown


LOCAL_TRIAL_NUMBERS: tuple[LocalTrialNumberDescription, ...] = (
    LocalTrialNumberDescription(
        key="setpoint_offset_setting",
        translation_key="setpoint_offset_setting",
        setting="setpoint_offset",
        attribute="setpoint_offset",
        scale=0.1,  # Zigbee2MQTT's tenths of °C, NOT confirmed on real hardware
        native_min_value=tunnel.SETPOINT_OFFSET_MIN,
        native_max_value=tunnel.SETPOINT_OFFSET_MAX,
        native_step=0.1,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        mode=NumberMode.BOX,
    ),
    LocalTrialNumberDescription(
        key="regulation_speed_setting",
        translation_key="regulation_speed_setting",
        setting="regulation_speed",
        attribute="control_speed",
        native_min_value=tunnel.CONTROL_SPEED_MIN,
        native_max_value=tunnel.CONTROL_SPEED_MAX,
        native_step=1,
        mode=NumberMode.BOX,
    ),
    LocalTrialNumberDescription(
        key="external_room_sensor_setting",
        translation_key="external_room_sensor_setting",
        setting="external_room_sensor",
        attribute="external_room_sensor",
        scale=0.01,  # the head carries it in hundredths of °C (Zigbee2MQTT scale)
        # -80 °C (raw -8000) is Danfoss' DISABLE sentinel; the head regulates on its own sensor.
        native_min_value=tunnel.EXTERNAL_ROOM_SENSOR_MIN,
        native_max_value=tunnel.EXTERNAL_ROOM_SENSOR_MAX,
        native_step=0.1,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        mode=NumberMode.BOX,
    ),
)


class DanfossLocalSettingNumber(DanfossLocalTrialEntity, NumberEntity):
    """Setpoint offset (0x404B) or regulation speed (0x4020), written through the local tunnel
    under supervised trial (``local_write``). Value: the head's own, read through the tunnel."""

    entity_description: LocalTrialNumberDescription

    def __init__(
        self,
        local: DanfossLocalCoordinator,
        cloud: DanfossCoordinator,
        device_id: str,
        description: LocalTrialNumberDescription,
    ) -> None:
        super().__init__(local, cloud, device_id, description.key)
        self.entity_description = description
        self._attribute = description.attribute

    @property
    def native_value(self) -> float | None:
        raw = self._value(self._attribute)
        if isinstance(raw, bool) or not isinstance(raw, int):
            return None
        return round(raw * self.entity_description.scale, 2)

    async def async_set_native_value(self, value: float) -> None:
        head = self._head
        if head is None:
            raise HomeAssistantError("the local tunnel cannot reach this head")
        desc = self.entity_description
        # HA hands a float: the regulation speed is written as the integer it stands for (a
        # fractional value is refused by the validation, never rounded silently).
        sent: float | int = int(value) if desc.native_step == 1 and value == int(value) else value
        await self._async_run_trial(
            async_local_write_setting(self.hass, self.coordinator, head, desc.setting, sent)
        )
