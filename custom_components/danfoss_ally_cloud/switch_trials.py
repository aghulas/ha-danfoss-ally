"""Local-tunnel and supervised-trial switches: preheat, viewing direction, local settings."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from homeassistant.components.switch import SwitchEntity, SwitchEntityDescription
from homeassistant.const import EntityCategory
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from pydanfoss_cloud import DanfossDevice, mqtt_dp_open, write_allowed
from pydanfoss_cloud.local import tunnel
from pydanfoss_cloud.local.manager import Head
from pydanfoss_cloud.mqtt_client import CloudMqttLink

from .const import DOMAIN
from .coordinator import DanfossCoordinator, DanfossLocalCoordinator
from .entity import DanfossLocalTrialEntity, DanfossTrialEntity
from .local_write import async_local_write_setting
from .mqtt_write import (
    DP_PREHEAT,
    DP_VIEWING_DIRECTION,
    async_mqtt_write_preheat,
    async_mqtt_write_viewing_direction,
)

PATH_MQTT = "cloud_mqtt"
PATH_LOCAL = "local"


@dataclass(frozen=True, kw_only=True)
class LocalTrialSwitchDescription(SwitchEntityDescription):
    """A boolean head setting written through the local tunnel under supervised trial."""

    setting: str  # key of ``local_write.LOCAL_TRIAL_SETTINGS``
    attribute: str  # name given by ``tunnel.name_attributes``


LOCAL_TRIAL_SWITCHES: tuple[LocalTrialSwitchDescription, ...] = (
    LocalTrialSwitchDescription(
        key="radiator_covered_setting",
        translation_key="radiator_covered_setting",
        setting="radiator_covered",
        attribute="radiator_covered",
    ),
    LocalTrialSwitchDescription(
        key="window_open_external_setting",
        translation_key="window_open_external_setting",
        setting="window_open_external",
        attribute="window_open_external",
    ),
    LocalTrialSwitchDescription(
        key="load_balancing_setting",
        translation_key="load_balancing_setting",
        setting="load_balancing",
        attribute="load_balancing",
    ),
    # 0x404E ``adaptation_run_settings``: enable/disable the automatic (nightly) adaptation run. A
    # boolean (Zigbee2MQTT ``m.binary``), hence a switch rather than a select. NOT the separate
    # command attribute 0x404C ``adaptation_run_control`` (enum: launch/cancel a run), out of scope.
    LocalTrialSwitchDescription(
        key="adaptation_run_settings_setting",
        translation_key="adaptation_run_settings_setting",
        setting="adaptation_run_settings",
        attribute="adaptation_setting",
    ),
)
# Kept for backwards reference (the radiator-covered unique id is unchanged).
RADIATOR_COVERED_UID = "radiator_covered_setting"


class DanfossLocalSettingSwitch(DanfossLocalTrialEntity, SwitchEntity):
    """A boolean Danfoss setting (radiator covered 0x4016, external window open 0x4003, load
    balancing 0x4032, automatic adaptation run 0x404E), written through the local tunnel under
    supervised trial (``local_write``). State: the head's own value read through the tunnel."""

    entity_description: LocalTrialSwitchDescription

    def __init__(
        self,
        local: DanfossLocalCoordinator,
        cloud: DanfossCoordinator,
        device_id: str,
        description: LocalTrialSwitchDescription,
    ) -> None:
        super().__init__(local, cloud, device_id, description.key)
        self.entity_description = description
        self._attribute = description.attribute

    @property
    def is_on(self) -> bool | None:
        value = self._value(self._attribute)
        return value if isinstance(value, bool) else None

    async def _async_write(self, state: bool) -> None:
        head = self._head
        if head is None:
            raise HomeAssistantError(
                f"{self.entity_description.setting}: the local tunnel cannot reach this head"
            )
        await self._async_run_trial(
            async_local_write_setting(
                self.hass, self.coordinator, head, self.entity_description.setting, state
            )
        )

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._async_write(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._async_write(False)


class DanfossPreheat(CoordinatorEntity[DanfossLocalCoordinator], SwitchEntity):
    """Real preheat (Zigbee attribute 0x0025) via the local tunnel.

    State and write go through the tunnel; unavailable if the head does not answer locally (rather
    than lying). Writing 0x0025 is validated on real hardware (2026-11-19). After a write the head
    itself is read back (not the whole site, which took ~13 min), never an optimistic state.

    Supervised trial of DP 1 over cloud MQTT (candidate, closed by default): on the one designated
    isolated head, with DP 1 listed and the cloud-MQTT option on, the write is published over cloud
    MQTT instead, followed by the settings block over HTTP as the app does, and confirmed by the
    tunnel read alone (``async_mqtt_write_preheat``). While the
    trial is armed the tunnel never writes this head's preheat, so a result cannot be attributed
    to the wrong channel: with the link down the write fails. The state source does not change.
    """

    _attr_has_entity_name = True
    _attr_translation_key = "preheat"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(
        self,
        local: DanfossLocalCoordinator,
        cloud: DanfossCoordinator,
        device_id: str,
        mqtt: CloudMqttLink | None = None,
        cloud_mqtt_enabled: bool = False,
        supervised_dps: frozenset[int] = frozenset(),
    ) -> None:
        super().__init__(local)
        self._cloud = cloud
        self._device_id = device_id
        self._mqtt = mqtt
        self._cloud_mqtt_enabled = cloud_mqtt_enabled
        self._supervised_dps = supervised_dps
        self._attr_unique_id = f"{device_id}_preheat"

    @property
    def _on_trial(self) -> bool:
        """DP 1 is armed for a supervised cloud-MQTT trial on this head: the option is on, the DP
        is listed for this head (the designated trial head), and the head is an isolated one on a
        verified model (the app publishes DP 1 over MQTT for an isolated head only)."""
        dev = self._dev
        return (
            self._cloud_mqtt_enabled
            and dev is not None
            and write_allowed(dev)
            and self._cloud.group_of(dev.id) is None
            and mqtt_dp_open(DP_PREHEAT, self._supervised_dps)
        )

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        if self._on_trial:
            return {"write_path": PATH_MQTT, "write_scope": "head", "write_trial": True}
        return {"write_path": PATH_LOCAL, "write_scope": "head"}

    @property
    def _dev(self) -> DanfossDevice | None:
        return self._cloud.data.get(self._device_id)

    @property
    def device_info(self) -> DeviceInfo:
        dev = self._dev
        return DeviceInfo(
            identifiers={(DOMAIN, self._device_id)},
            name=(dev.name if dev and dev.name else self._device_id),
            manufacturer="Danfoss",
            model=(dev.product_id if dev else None),
        )

    @property
    def available(self) -> bool:
        dev = self._dev
        if not super().available or dev is None or not dev.online:
            return False
        # Unavailable until the tunnel has a reliable value for this head.
        return self.coordinator.data.get(self._device_id) is not None

    @property
    def is_on(self) -> bool | None:
        return self.coordinator.data.get(self._device_id)

    async def _async_write(self, active: bool) -> None:
        dev = self._dev
        if dev is None or not dev.node_id or not dev.mesh_id:
            return
        if self._on_trial:
            # Supervised trial: cloud MQTT only, confirmed by the tunnel only. No tunnel write
            # here, whatever happens, or the trial would credit the wrong channel.
            if self._mqtt is None or not self._mqtt.can_publish(dev.mesh_id):
                raise HomeAssistantError(
                    "preheat is armed for a supervised cloud-MQTT trial on this head, and the "
                    "cloud-MQTT link cannot publish: nothing was written"
                )
            await async_mqtt_write_preheat(
                self.coordinator,
                self._cloud,
                self._mqtt,
                dev,
                active,
                supervised=self._supervised_dps,
            )
            return
        head = Head(dev.id, dev.node_id, dev.mesh_id)
        try:
            accepted = await self.hass.async_add_executor_job(
                self.coordinator.manager.write_preheat, head, active
            )
        except (tunnel.LocalUnavailable, tunnel.LocalError) as err:
            raise HomeAssistantError(f"local preheat write failed: {err}") from err
        # Read this head back (whatever the write status): the state shown is what the head says.
        await self.coordinator.async_refresh_head(head)
        if not accepted:
            raise HomeAssistantError("local preheat write rejected by the head")

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._async_write(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._async_write(False)


class DanfossViewingDirection(DanfossTrialEntity, SwitchEntity):
    """Viewing direction of an ISOLATED head (DP 101), under supervised trial on cloud MQTT.

    State: the cloud's DP 101 (the gateway's view), unavailable when the cloud does not carry it.
    Write: ``async_mqtt_write_viewing_direction``, confirmed by the per-device cloud route."""

    _attr_translation_key = "viewing_direction"
    _dp = DP_VIEWING_DIRECTION

    def __init__(
        self,
        coordinator: DanfossCoordinator,
        device_id: str,
        link: CloudMqttLink,
        supervised_dps: frozenset[int],
    ) -> None:
        super().__init__(coordinator, device_id, link, supervised_dps)
        self._attr_unique_id = f"{device_id}_viewing_direction"

    @property
    def available(self) -> bool:
        dev = self.device
        return super().available and dev is not None and dev.viewing_direction is not None

    @property
    def is_on(self) -> bool | None:
        dev = self.device
        return dev.viewing_direction if dev else None

    async def _async_write(self, on: bool) -> None:
        dev = self.device
        if dev is None or self._write_path(dev) != PATH_MQTT:
            raise HomeAssistantError("viewing direction write unavailable for this head")
        await self._async_run_trial(
            async_mqtt_write_viewing_direction(
                self.coordinator, self._link, dev, on, supervised=self._supervised_dps
            )
        )

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._async_write(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._async_write(False)
