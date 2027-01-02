"""Config flow and options flow: the MQTT prefixes of the bridges, and no account."""

from homeassistant.config_entries import SOURCE_USER
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud.const import (
    CONF_COMPANION_FEED_EXTERNAL_SENSOR,
    CONF_COMPANION_FEED_LOAD_MEAN,
    CONF_CONNECTION_MODE,
    CONF_MQTT_PREFIXES,
    CONNECTION_MODE_MQTT_COMPANION,
    DEFAULT_MQTT_PREFIXES,
    DOMAIN,
)

from .common import CLOUD, COMPANION_DATA, ROOMS, Z2M, Bridges


def _defaults(result) -> dict:
    return {str(key): key.default() for key in result["data_schema"].schema}


async def _open(hass: HomeAssistant):
    return await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})


async def test_asks_for_the_prefixes_only(hass: HomeAssistant, mqtt_broker):
    form = await _open(hass)
    assert (form["type"], form["step_id"]) == (FlowResultType.FORM, "companion")
    assert _defaults(form) == {CONF_MQTT_PREFIXES: DEFAULT_MQTT_PREFIXES}

    done = await hass.config_entries.flow.async_configure(
        form["flow_id"], {CONF_MQTT_PREFIXES: " zigbee2mqtt/, danfoss2mqtt, zigbee2mqtt"}
    )
    await hass.async_block_till_done()
    assert done["type"] is FlowResultType.CREATE_ENTRY
    assert done["title"] == "Danfoss Ally Companion (zigbee2mqtt, danfoss2mqtt)"
    assert done["data"] == {
        CONF_CONNECTION_MODE: CONNECTION_MODE_MQTT_COMPANION,
        CONF_MQTT_PREFIXES: [Z2M, CLOUD],
    }
    assert done["result"].unique_id == "mqtt_companion:zigbee2mqtt,danfoss2mqtt"


async def test_empty_prefixes_then_corrected(hass: HomeAssistant, mqtt_broker):
    form = await _open(hass)
    form = await hass.config_entries.flow.async_configure(
        form["flow_id"], {CONF_MQTT_PREFIXES: " , / "}
    )
    assert form["type"] is FlowResultType.FORM
    assert form["errors"] == {"base": "empty_prefixes"}
    done = await hass.config_entries.flow.async_configure(
        form["flow_id"], {CONF_MQTT_PREFIXES: Z2M}
    )
    await hass.async_block_till_done()
    assert done["type"] is FlowResultType.CREATE_ENTRY


async def test_same_bridges_twice_is_refused(hass: HomeAssistant):
    MockConfigEntry(
        domain=DOMAIN, data=COMPANION_DATA, unique_id="mqtt_companion:zigbee2mqtt,danfoss2mqtt"
    ).add_to_hass(hass)
    form = await _open(hass)
    done = await hass.config_entries.flow.async_configure(
        form["flow_id"], {CONF_MQTT_PREFIXES: "zigbee2mqtt,danfoss2mqtt/"}
    )
    assert (done["type"], done["reason"]) == (FlowResultType.ABORT, "already_configured")


async def test_options_show_what_is_in_force(hass: HomeAssistant, bridges: Bridges):
    options = hass.config_entries.options
    form = await options.async_init(bridges.entry.entry_id)
    assert (form["type"], form["step_id"]) == (FlowResultType.FORM, "companion")
    assert _defaults(form) == {
        CONF_MQTT_PREFIXES: f"{Z2M},{CLOUD},{ROOMS}",  # chosen when the entry was created
        CONF_COMPANION_FEED_EXTERNAL_SENSOR: False,
        CONF_COMPANION_FEED_LOAD_MEAN: False,
    }

    refused = await options.async_configure(form["flow_id"], {CONF_MQTT_PREFIXES: ""})
    assert refused["errors"] == {"base": "empty_prefixes"}

    done = await options.async_configure(
        refused["flow_id"],
        {CONF_MQTT_PREFIXES: "zigbee2mqtt, danfoss2mqtt/", CONF_COMPANION_FEED_LOAD_MEAN: True},
    )
    await hass.async_block_till_done()
    assert done["type"] is FlowResultType.CREATE_ENTRY
    assert bridges.entry.options[CONF_MQTT_PREFIXES] == [Z2M, CLOUD]
    assert bridges.companion.prefixes == (Z2M, CLOUD)

    form = await options.async_init(bridges.entry.entry_id)
    shown = _defaults(form)
    assert shown[CONF_MQTT_PREFIXES] == f"{Z2M},{CLOUD}"
    assert shown[CONF_COMPANION_FEED_LOAD_MEAN] is True


async def test_options_keep_what_the_form_does_not_show(hass: HomeAssistant, bridges: Bridges):
    hass.config_entries.async_update_entry(
        bridges.entry, options={**bridges.entry.options, "stored_elsewhere": 1}
    )
    form = await hass.config_entries.options.async_init(bridges.entry.entry_id)
    await hass.config_entries.options.async_configure(
        form["flow_id"], {CONF_MQTT_PREFIXES: f"{Z2M},{CLOUD},{ROOMS}"}
    )
    assert bridges.entry.options["stored_elsewhere"] == 1


async def test_a_feed_applies_without_a_reload(hass: HomeAssistant, bridges: Bridges):
    manager = bridges.store["room_manager"]
    assert (manager.feed_external_sensor, manager.feed_load_mean) == (False, False)
    form = await hass.config_entries.options.async_init(bridges.entry.entry_id)
    await hass.config_entries.options.async_configure(
        form["flow_id"],
        {
            CONF_MQTT_PREFIXES: f"{Z2M},{CLOUD},{ROOMS}",
            CONF_COMPANION_FEED_EXTERNAL_SENSOR: True,
            CONF_COMPANION_FEED_LOAD_MEAN: True,
        },
    )
    await hass.async_block_till_done()
    assert bridges.store["room_manager"] is manager
    assert (manager.feed_external_sensor, manager.feed_load_mean) == (True, True)
