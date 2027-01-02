"""Common entity base: coordinator binding and device info."""

from __future__ import annotations

from collections.abc import Awaitable, Iterable
from datetime import datetime
from typing import TYPE_CHECKING, Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import dt as dt_util
from pydanfoss_cloud import DanfossDevice, mqtt_dp_open, write_allowed
from pydanfoss_cloud.mqtt_client import CloudMqttLink
from pydanfoss_cloud.rooms import RoomState

from .const import DOMAIN
from .coordinator import DanfossCoordinator, DanfossLocalCoordinator
from .local_write import (
    LocalWriteNotConfirmed,
    LocalWriteRefused,
    LocalWriteRejected,
    tunnel_head,
)
from .mqtt_write import CONFIRMED_BY_CLOUD, CONFIRMED_BY_TUNNEL, UNCHANGED, WriteNotConfirmed

if TYPE_CHECKING:
    from .mqtt_companion import MqttCompanionCoordinator

# Write paths shown in the ``write_path`` attribute of the trial entities.
TRIAL_PATH_MQTT = "cloud_mqtt"
TRIAL_PATH_NONE = "none"


def remove_registry_entries(
    hass: HomeAssistant, entry: ConfigEntry, platform: str, unique_ids: Iterable[str]
) -> None:
    """Remove the registry entries (of this config entry only) of entities the configuration no
    longer provides, so they do not linger "restored, unavailable"."""
    unique_ids = list(unique_ids)
    if not unique_ids:
        return
    registry = er.async_get(hass)
    for unique_id in unique_ids:
        entity_id = registry.async_get_entity_id(platform, DOMAIN, unique_id)
        if entity_id is None:
            continue
        registered = registry.async_get(entity_id)
        if registered is not None and registered.config_entry_id == entry.entry_id:
            registry.async_remove(entity_id)


def is_cloud_relay(dev: DanfossDevice, companion: MqttCompanionCoordinator | None) -> bool:
    """True for a boiler relay read through the Danfoss cloud (direct, or ``danfoss2mqtt``).

    Only such a relay has a linkage in the account (``room_link``) and no entity of its own
    elsewhere. A relay paired to Zigbee2MQTT has no linkage to count, and its state is already
    shown by Zigbee2MQTT and by the room coordinator's entities (``companion_relays``).
    """
    return dev.is_relay and (companion is None or companion.is_cloud_bridge_device(dev.id))


def companion_write_attrs(coordinator: DanfossCoordinator, dev: DanfossDevice) -> dict[str, Any]:
    """Scope attributes of a head setting written through an MQTT bridge (``mqtt_companion``).

    ``write_scope`` is ``head``, except for a grouped head served by a cloud-only bridge: that
    bridge writes the setting on the room's group publish, so every head of the room takes it
    (``write_scope: room`` and ``room_head_count``). ``mqtt_bridge`` names the bridge.
    """
    attrs: dict[str, Any] = {"write_scope": "head"}
    companion = getattr(coordinator, "companion", None)
    route = companion.device_route.get(dev.id) if companion is not None else None
    if route is not None:
        attrs["mqtt_bridge"] = route[0]
    group_id = coordinator.group_of(dev.id)
    if companion is not None and companion.is_cloud_bridge_device(dev.id) and group_id:
        attrs["write_scope"] = "room"
        attrs["room_head_count"] = len(coordinator.room_members(group_id))
    return attrs


class DanfossEntity(CoordinatorEntity[DanfossCoordinator]):
    """Entity attached to a Danfoss device, driven by the coordinator."""

    _attr_has_entity_name = True
    # Measurement entities become unavailable when the head is offline (frozen values would be
    # misleading, cf. docs/architecture/overview.md). Connectivity does not.
    _require_online = True

    def __init__(self, coordinator: DanfossCoordinator, device_id: str) -> None:
        super().__init__(coordinator)
        self._device_id = device_id

    @property
    def device(self) -> DanfossDevice | None:
        return self.coordinator.data.get(self._device_id)

    @property
    def available(self) -> bool:
        dev = self.device
        if not super().available or dev is None:
            return False
        return dev.online or not self._require_online

    @property
    def device_info(self) -> DeviceInfo:
        dev = self.device
        info = DeviceInfo(
            identifiers={(DOMAIN, self._device_id)},
            name=(dev.name if dev and dev.name else self._device_id),
            manufacturer=(dev.vendor if dev else "Danfoss"),
            model=(dev.product_id if dev else None),
        )
        # The head -> room link (sub-device of the room thermostat) is set on the device
        # registry by device_links.async_link_heads_to_rooms (via_device_id).
        return info


class DanfossRoomEntity(CoordinatorEntity[DanfossCoordinator]):
    """Entity attached to a ROOM (schedule group), available when its thermostat is."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: DanfossCoordinator, group_id: str) -> None:
        super().__init__(coordinator)
        self._group_id = group_id

    @property
    def room(self) -> RoomState | None:
        return self.coordinator.rooms.get(self._group_id)

    @property
    def available(self) -> bool:
        room = self.room
        if not (super().available and room is not None and room.online):
            return False
        companion = getattr(self.coordinator, "companion", None)
        if companion is not None:
            prefix = companion.prefix_of_room(self._group_id)
            if prefix is not None and not companion.bridge_online.get(prefix, False):
                return False
        return True

    @property
    def device_info(self) -> DeviceInfo:
        room = self.room
        return DeviceInfo(
            identifiers={(DOMAIN, f"group_{self._group_id}")},
            name=(room.name if room and room.name else self._group_id),
            manufacturer="Danfoss",
            model="Danfoss Ally room (group)",
        )


class DanfossLocalEntity(CoordinatorEntity[DanfossLocalCoordinator]):
    """Read-only entity of a head whose value the head gave through the local tunnel.

    ``_daily`` False: the value comes from the frame of each preheat survey
    (``DanfossLocalCoordinator.attributes``); unavailable until the last survey has an answer from
    the head. ``_daily`` True: it comes from the settings pass (``.settings``, at most once a
    day); the last value read is kept, dated by the ``read_at`` attribute. Either way unavailable
    while the head is offline, and never a value the head did not give.
    """

    _attr_has_entity_name = True
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _daily = False
    _attribute: str

    def __init__(
        self, local: DanfossLocalCoordinator, cloud: DanfossCoordinator, device_id: str
    ) -> None:
        super().__init__(local)
        self._cloud = cloud
        self._device_id = device_id

    @property
    def _source(self) -> dict[str, Any] | None:
        store = self.coordinator.settings if self._daily else self.coordinator.attributes
        return store.get(self._device_id)

    @property
    def _raw(self) -> Any:
        source = self._source
        return None if source is None else source.get(self._attribute)

    @property
    def device_info(self) -> DeviceInfo:
        dev = self._cloud.data.get(self._device_id)
        return DeviceInfo(
            identifiers={(DOMAIN, self._device_id)},
            name=(dev.name if dev and dev.name else self._device_id),
            manufacturer="Danfoss",
            model=(dev.product_id if dev else None),
        )

    @property
    def available(self) -> bool:
        dev = self._cloud.data.get(self._device_id)
        if not super().available or dev is None or not dev.online or self._raw is None:
            return False
        # Per-survey values follow the preheat switch: the last survey must have an answer.
        return self._daily or self.coordinator.data.get(self._device_id) is not None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        attrs: dict[str, Any] = {"raw": self._raw}
        source = self._source
        if self._daily and source is not None:
            attrs["read_at"] = source.get("read_at")
        return attrs


def home_holidays(coordinator: Any) -> dict[str, dict[str, Any]]:
    """The holiday records that belong to a HOME of the account, keyed by home gid.

    A room coordinator publishes its own holidays on the same topic name, keyed by holiday id and
    targeting rooms (``applied_rooms``): those are not homes and must not be shown as such.
    """
    return {
        gid: record
        for gid, record in coordinator.holidays.items()
        if not (isinstance(record, dict) and "applied_rooms" in record)
    }


class DanfossHomeEntity(CoordinatorEntity[DanfossCoordinator]):
    """Entity attached to a HOME (account "home"), not to a device.

    Home-level reads (holiday, contract §4.5) have no device of their own: they hang off a dedicated
    "home" device so they group cleanly in the UI. Always available (connectivity is per head).
    """

    _attr_has_entity_name = True

    def __init__(self, coordinator: DanfossCoordinator, gid: str, name: str | None) -> None:
        super().__init__(coordinator)
        self._gid = gid
        self._home_name = name

    @property
    def holiday(self) -> dict | None:
        return self.coordinator.holidays.get(self._gid)

    @property
    def device_info(self) -> DeviceInfo:
        return DeviceInfo(
            identifiers={(DOMAIN, f"home_{self._gid}")},
            name=self._home_name or f"Home {self._gid}",
            manufacturer="Danfoss",
        )


class DanfossTrialEntity(DanfossEntity):
    """A head setting under SUPERVISED TRIAL on Tuya cloud MQTT (batch C: viewing direction,
    orientation). Created only while the trial of its DP is armed for this head
    (``mqtt_write.trial_dp_armed``), in the config category.

    Available only while the write could go out right now (isolated head of a verified model, DP
    open for this head, link able to publish to its gateway) AND the state is known from its read
    source; never an optimistic state. The last trial write is reported in ``trial_result``
    (``confirmed_by_tunnel``, ``confirmed_by_cloud``, ``unchanged``, ``refused``,
    ``not_confirmed``), ``trial_at`` and ``trial_error``."""

    _attr_entity_category = EntityCategory.CONFIG
    _dp: int

    def __init__(
        self,
        coordinator: DanfossCoordinator,
        device_id: str,
        link: CloudMqttLink,
        supervised_dps: frozenset[int],
    ) -> None:
        super().__init__(coordinator, device_id)
        self._link = link
        self._supervised_dps = supervised_dps
        self._trial: dict[str, Any] = {}

    def _write_path(self, dev: DanfossDevice | None) -> str:
        if dev is None or not write_allowed(dev) or not dev.node_id or not dev.mesh_id:
            return TRIAL_PATH_NONE
        if self.coordinator.group_of(dev.id) is not None:
            return TRIAL_PATH_NONE  # a grouped head is written through its room, not here
        if not mqtt_dp_open(self._dp, self._supervised_dps):
            return TRIAL_PATH_NONE
        return TRIAL_PATH_MQTT if self._link.can_publish(dev.mesh_id) else TRIAL_PATH_NONE

    @property
    def available(self) -> bool:
        return super().available and self._write_path(self.device) != TRIAL_PATH_NONE

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        path = self._write_path(self.device)
        attrs: dict[str, Any] = {"write_path": path}
        if path == TRIAL_PATH_MQTT:
            attrs["write_scope"] = "head"
            attrs["write_trial"] = True
        attrs.update(self._trial)
        return attrs

    async def _async_run_trial(self, write: Awaitable[str]) -> None:
        """Run one trial write and keep its outcome in the attributes (the error is re-raised)."""
        now = dt_util.utcnow().isoformat()
        try:
            source = await write
        except WriteNotConfirmed as err:
            self._trial = {
                "trial_result": "not_confirmed",
                "trial_at": now,
                "trial_error": str(err),
            }
            self._on_not_confirmed()
            self.async_write_ha_state()
            raise
        except HomeAssistantError as err:
            self._trial = {"trial_result": "refused", "trial_at": now, "trial_error": str(err)}
            self.async_write_ha_state()
            raise
        result = {
            UNCHANGED: "unchanged",
            CONFIRMED_BY_TUNNEL: "confirmed_by_tunnel",
            CONFIRMED_BY_CLOUD: "confirmed_by_cloud",
        }.get(source, source)
        self._trial = {"trial_result": result, "trial_at": now}
        self.async_write_ha_state()

    def _on_not_confirmed(self) -> None:
        """Hook: a frame went out and nothing confirmed it."""


class DanfossLocalTrialEntity(DanfossLocalEntity):
    """A head setting whose LOCAL-TUNNEL write is under supervised trial (radiator covered,
    setpoint offset, regulation speed, valve exercise), in the config category. Created only while
    the trial of its setting is armed for this head (``local_write.local_setting_armed``).

    State: what the head gave through the tunnel, by the daily settings pass or by the read-back
    after a write (``DanfossLocalEntity``, ``_daily``), never the value written. Unavailable while
    the head is offline, its gateway unknown to the tunnel, or no read is known; and after a write
    whose read-back failed, until the head is read again. The last trial write is reported in
    ``trial_result`` (``confirmed_by_tunnel``, ``refused``, ``rejected``, ``not_confirmed``),
    ``trial_at`` and ``trial_error``."""

    _attr_entity_category = EntityCategory.CONFIG
    _daily = True

    def __init__(
        self,
        local: DanfossLocalCoordinator,
        cloud: DanfossCoordinator,
        device_id: str,
        unique_suffix: str,
    ) -> None:
        super().__init__(local, cloud, device_id)
        self._attr_unique_id = f"{device_id}_{unique_suffix}"
        self._trial: dict[str, Any] = {}
        # Set when a frame may have reached the head without a read-back: older reads are hidden.
        self._untrusted_before: datetime | None = None

    @property
    def _source(self) -> dict[str, Any] | None:
        source = super()._source
        if source is None or self._untrusted_before is None:
            return source
        read_at = source.get("read_at")
        if not isinstance(read_at, datetime) or read_at <= self._untrusted_before:
            return None
        return source

    def _value(self, attribute: str) -> Any:
        source = self._source
        return None if source is None else source.get(attribute)

    @property
    def _head(self) -> Any:
        return tunnel_head(self.coordinator, self._cloud.data.get(self._device_id))

    @property
    def available(self) -> bool:
        return super().available and self._head is not None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        attrs = super().extra_state_attributes
        attrs.update(write_path="local", write_scope="head", write_trial=True)
        attrs.update(self._trial)
        return attrs

    async def _async_run_trial(self, write: Awaitable[dict[str, Any]]) -> None:
        """Run one trial write and keep its outcome in the attributes (the error is re-raised)."""
        now = dt_util.utcnow()
        result = "confirmed_by_tunnel"
        error: HomeAssistantError | None = None
        try:
            await write
        except LocalWriteNotConfirmed as err:
            result, error = "not_confirmed", err
            self._untrusted_before = now
        except LocalWriteRejected as err:
            result, error = "rejected", err
        except LocalWriteRefused as err:
            result, error = "refused", err
        self._trial = {"trial_result": result, "trial_at": now.isoformat()}
        if error is not None:
            self._trial["trial_error"] = str(error)
        self.async_write_ha_state()
        if error is not None:
            raise error
