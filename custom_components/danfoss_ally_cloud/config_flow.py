"""Config flow and options flow: the MQTT prefixes of the bridges to read, nothing else.

No account and no secret is asked for: the broker is the one of Home Assistant's own MQTT
integration, and the Danfoss account, when a bridge needs it, is entered in that bridge.
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.config_entries import ConfigEntry, ConfigFlow, OptionsFlow
from homeassistant.core import callback

from .companion_icon import icon_room_key
from .const import (
    CONF_COMPANION_FEED_EXTERNAL_SENSOR,
    CONF_COMPANION_FEED_LOAD_MEAN,
    CONF_COMPANION_ICON_TRIAL_ROOM,
    CONF_CONNECTION_MODE,
    CONF_MQTT_PREFIXES,
    CONNECTION_MODE_MQTT_COMPANION,
    DEFAULT_COMPANION_FEED_EXTERNAL_SENSOR,
    DEFAULT_COMPANION_FEED_LOAD_MEAN,
    DEFAULT_MQTT_PREFIXES,
    DOMAIN,
    is_companion_entry,
    parse_mqtt_prefixes,
)


def _schema(schema: vol.Schema) -> Any:
    """Voluptuous form schema handed to HA. Runtime-accepted by every supported HA (2026.x
    included); HA 2026 types `data_schema` as probatio, hence Any at this boundary."""
    return schema


class DanfossAllyCloudConfigFlow(ConfigFlow, domain=DOMAIN):
    """First-time setup: the bridges to read."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> Any:
        """There is one way to connect: through the MQTT bridges."""
        return await self.async_step_companion()

    async def async_step_companion(self, user_input: dict[str, Any] | None = None) -> Any:
        """The bridges to read, by their MQTT prefixes (zigbee2mqtt and/or danfoss2mqtt)."""
        errors: dict[str, str] = {}
        if user_input is not None:
            prefixes = parse_mqtt_prefixes(
                user_input.get(CONF_MQTT_PREFIXES, DEFAULT_MQTT_PREFIXES)
            )
            if not prefixes:
                errors["base"] = "empty_prefixes"
            else:
                await self.async_set_unique_id(f"mqtt_companion:{','.join(prefixes)}")
                self._abort_if_unique_id_configured()
                return self.async_create_entry(
                    title=f"Danfoss Ally Companion ({', '.join(prefixes)})",
                    data={
                        CONF_CONNECTION_MODE: CONNECTION_MODE_MQTT_COMPANION,
                        CONF_MQTT_PREFIXES: prefixes,
                    },
                )

        schema = vol.Schema({vol.Required(CONF_MQTT_PREFIXES, default=DEFAULT_MQTT_PREFIXES): str})
        return self.async_show_form(step_id="companion", data_schema=_schema(schema), errors=errors)

    @staticmethod
    @callback
    def async_get_options_flow(entry: ConfigEntry) -> OptionsFlow:
        return DanfossAllyCloudOptionsFlow()


class DanfossAllyCloudOptionsFlow(OptionsFlow):
    """Options: the bridges to read and what is fed to the heads of a virtual room."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> Any:
        if not is_companion_entry(self.config_entry):
            return self.async_abort(reason="direct_cloud_removed")
        return await self.async_step_companion()

    def _icon_trial_choices(self, current: str) -> dict[str, str]:
        """Icon rooms whose setpoint can be tried, by name. Empty without an Icon."""
        data = self.hass.data.get(DOMAIN, {}).get(self.config_entry.entry_id) or {}
        companion = data.get("companion")
        rooms = (
            {
                icon_room_key(dev.id, n): f"{dev.name} {n}"
                for dev in companion.icons.devices.values()
                for n, room in sorted(dev.rooms.items())
                if room.setpoint is not None
            }
            if companion is not None
            else {}
        )
        if current and current not in rooms:
            rooms[current] = "(room not available)"
        return {"": "—", **rooms} if rooms else {}

    async def async_step_companion(self, user_input: dict[str, Any] | None = None) -> Any:
        """The subscribed bridge prefixes and the two virtual-room feeds (each closed unless ticked,
        pydanfoss-cloud docs/z2m-parity.md). Other stored options are kept."""
        o = self.config_entry.options
        errors: dict[str, str] = {}
        if user_input is not None:
            prefixes = parse_mqtt_prefixes(
                user_input.get(CONF_MQTT_PREFIXES, DEFAULT_MQTT_PREFIXES)
            )
            if not prefixes:
                errors["base"] = "empty_prefixes"
            else:
                return self.async_create_entry(
                    title="", data={**o, **user_input, CONF_MQTT_PREFIXES: prefixes}
                )
        current = (
            o.get(CONF_MQTT_PREFIXES)
            or self.config_entry.data.get(CONF_MQTT_PREFIXES)
            or DEFAULT_MQTT_PREFIXES
        )
        default_prefixes = ",".join(current) if isinstance(current, list) else str(current)
        schema = vol.Schema(
            {
                vol.Required(CONF_MQTT_PREFIXES, default=default_prefixes): str,
                vol.Optional(
                    CONF_COMPANION_FEED_EXTERNAL_SENSOR,
                    default=o.get(
                        CONF_COMPANION_FEED_EXTERNAL_SENSOR,
                        DEFAULT_COMPANION_FEED_EXTERNAL_SENSOR,
                    ),
                ): bool,
                vol.Optional(
                    CONF_COMPANION_FEED_LOAD_MEAN,
                    default=o.get(CONF_COMPANION_FEED_LOAD_MEAN, DEFAULT_COMPANION_FEED_LOAD_MEAN),
                ): bool,
            }
        )
        trial_room = str(o.get(CONF_COMPANION_ICON_TRIAL_ROOM) or "")
        if choices := self._icon_trial_choices(trial_room):
            schema = schema.extend(
                {vol.Optional(CONF_COMPANION_ICON_TRIAL_ROOM, default=trial_room): vol.In(choices)}
            )
        return self.async_show_form(step_id="companion", data_schema=_schema(schema), errors=errors)
