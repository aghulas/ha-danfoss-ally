"""Diagnostics: no secret and no hardware identifier, whatever the entry holds."""

from __future__ import annotations

import json
from unittest.mock import AsyncMock

from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud.const import (
    CONF_COMPANION_FEED_LOAD_MEAN,
    CONF_COMPANION_ICON_TRIAL_ROOM,
    DOMAIN,
)
from custom_components.danfoss_ally_cloud.diagnostics import async_get_config_entry_diagnostics

from .common import CLOUD, COMPANION_DATA, DIRECT_CLOUD_DATA, Bridges, announced

REDACTED = "**REDACTED**"


async def test_companion_diagnostics_keep_the_readings_and_hide_the_ids(bridges: Bridges) -> None:
    hass, entry = bridges.hass, bridges.entry
    hass.config_entries.async_update_entry(
        entry,
        options={CONF_COMPANION_ICON_TRIAL_ROOM: "icon_a1_1", CONF_COMPANION_FEED_LOAD_MEAN: True},
    )
    await hass.async_block_till_done()
    device = announced("tuya-dev-1", mesh_id="gw-1")
    device |= {"friendly_name": "Salon", "ieee_address": "0x00000000000a0001"}
    await bridges.push(f"{CLOUD}/bridge/devices", [device])
    await bridges.push(
        f"{CLOUD}/Salon", {"local_temperature": 20.5, "occupied_heating_setpoint": 21.0}
    )
    await bridges.push(
        f"{CLOUD}/bridge/cloud",
        {"read": {"state": "ok", "failures": 0, "account": "compte@exemple.fr"}},
    )

    diag = await async_get_config_entry_diagnostics(hass, entry)
    assert diag["entry"] == COMPANION_DATA
    assert diag["options"][CONF_COMPANION_ICON_TRIAL_ROOM] == REDACTED
    assert diag["options"][CONF_COMPANION_FEED_LOAD_MEAN] is True
    assert diag["device_count"] == 1
    shown = diag["devices"][0]
    assert [shown[k] for k in ("id", "node_id", "mesh_id", "dps")] == [REDACTED] * 4
    assert (shown["temperature"], shown["setpoint"]) == (20.5, 21.0)
    assert diag["cloud_bridges"][CLOUD]["read"]["state"] == "ok"
    assert "icon" not in diag  # no floor heating announced
    text = json.dumps(diag)
    for secret in ("tuya-dev-1", "00000000000a0001", "gw-1", "icon_a1_1", "compte@exemple.fr"):
        assert secret not in text


async def test_former_direct_cloud_entry_gives_its_redacted_data_only(
    hass: HomeAssistant, mqtt_broker: AsyncMock
) -> None:
    session = {"sid": "sess-synth", "ecode": "ecode-synth"}
    heads = {"cloud_mqtt_supervised_head": "head-synth-1", "local_supervised_head": "head-synth-2"}
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={**DIRECT_CLOUD_DATA, **session},
        options={"mqtt_mode": "off", **heads},
        unique_id="compte@exemple.fr",
    )
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()

    diag = await async_get_config_entry_diagnostics(hass, entry)
    public = {k: DIRECT_CLOUD_DATA[k] for k in ("country_code", "region")}
    hidden = (DIRECT_CLOUD_DATA.keys() | session.keys()) - public.keys()
    assert diag == {
        "entry": {**public, **dict.fromkeys(hidden, REDACTED)},
        "options": {"mqtt_mode": "off", **dict.fromkeys(heads, REDACTED)},
    }
