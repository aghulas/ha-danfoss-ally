"""Device actions (``device_action.py``), icons and their translations. Synthetic data only."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
import voluptuous as vol
import yaml
from homeassistant.components.device_automation import InvalidDeviceAutomationConfig
from homeassistant.const import (
    ATTR_ENTITY_ID,
    ATTR_TEMPERATURE,
    CONF_DEVICE_ID,
    CONF_DOMAIN,
    CONF_ENTITY_ID,
    CONF_TYPE,
)
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud import device_action
from custom_components.danfoss_ally_cloud.const import DOMAIN

from .common import CLOUD, ROOMS, Z2M, Bridges, announced, device_of

_COMP_DIR = Path(__file__).resolve().parent.parent / "custom_components" / "danfoss_ally_cloud"


def test_icons_json_covers_all_entities_and_services() -> None:
    """Every entity translation key and every service has an entry in icons.json."""
    icons = json.loads((_COMP_DIR / "icons.json").read_text(encoding="utf-8"))
    strings = json.loads((_COMP_DIR / "strings.json").read_text(encoding="utf-8"))
    services = yaml.safe_load((_COMP_DIR / "services.yaml").read_text(encoding="utf-8"))

    for platform, keys in strings["entity"].items():
        assert platform in icons["entity"], f"Missing platform {platform} in icons.json"
        for key in keys:
            assert key in icons["entity"][platform], (
                f"Missing icon for {platform}.{key} in icons.json"
            )

    for service_name in services:
        assert service_name in icons["services"], (
            f"Missing icon for service {service_name} in icons.json"
        )


def test_device_automation_translations_in_sync() -> None:
    """Device action translation keys exist in strings.json, en.json and fr.json."""
    for rel in ("strings.json", "translations/en.json", "translations/fr.json"):
        data = json.loads((_COMP_DIR / rel).read_text(encoding="utf-8"))
        action_types = data["device_automation"]["action_type"]
        assert device_action.ACTION_SET_TEMPERATURE in action_types
        assert device_action.ACTION_RESTORE_SCHEDULE in action_types


async def test_device_actions_room_and_isolated_head(hass: HomeAssistant) -> None:
    """Rooms expose set_temperature + restore_schedule; isolated heads only set_temperature."""
    entry = MockConfigEntry(domain=DOMAIN, data={})
    entry.add_to_hass(hass)

    dev_reg = dr.async_get(hass)
    ent_reg = er.async_get(hass)

    room_dev = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, "group_12345")},
        name="Living room",
    )
    room_ent = ent_reg.async_get_or_create(
        "climate", DOMAIN, "12345", config_entry=entry, device_id=room_dev.id
    )

    head_dev = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, "head_abc")},
        name="Isolated head",
    )
    head_ent = ent_reg.async_get_or_create(
        "climate", DOMAIN, "head_abc", config_entry=entry, device_id=head_dev.id
    )

    room_actions = await device_action.async_get_actions(hass, room_dev.id)
    assert [a[CONF_TYPE] for a in room_actions] == [
        device_action.ACTION_SET_TEMPERATURE,
        device_action.ACTION_RESTORE_SCHEDULE,
    ]
    # The climate is referenced by its REGISTRY id (survives a rename), as HA's own actions.
    assert room_actions[0][CONF_ENTITY_ID] == room_ent.id

    head_actions = await device_action.async_get_actions(hass, head_dev.id)
    assert [a[CONF_TYPE] for a in head_actions] == [device_action.ACTION_SET_TEMPERATURE]
    assert head_actions[0][CONF_ENTITY_ID] == head_ent.id

    # Capabilities
    cap_temp = await device_action.async_get_action_capabilities(hass, room_actions[0])
    assert "extra_fields" in cap_temp
    cap_restore = await device_action.async_get_action_capabilities(hass, room_actions[1])
    assert cap_restore == {}

    # Schema validation
    validated = device_action.ACTION_SCHEMA({**room_actions[0], ATTR_TEMPERATURE: 20.5})
    assert validated[ATTR_TEMPERATURE] == 20.5
    with pytest.raises(vol.Invalid):
        device_action.ACTION_SCHEMA({**room_actions[0], ATTR_TEMPERATURE: 50.0})

    # Execution
    temp_calls: list[dict] = []
    restore_calls: list[dict] = []
    hass.services.async_register(
        "climate", "set_temperature", lambda call: temp_calls.append(dict(call.data))
    )
    hass.services.async_register(
        DOMAIN, "restore_schedule", lambda call: restore_calls.append(dict(call.data))
    )

    await device_action.async_call_action_from_config(
        hass, {**room_actions[0], ATTR_TEMPERATURE: 21.0}, {}, None
    )
    await device_action.async_call_action_from_config(hass, room_actions[1], {}, None)
    # A device that is not a room: refused, never a silent no-op.
    with pytest.raises(InvalidDeviceAutomationConfig):
        await device_action.async_call_action_from_config(
            hass,
            {
                CONF_DEVICE_ID: head_dev.id,
                CONF_DOMAIN: DOMAIN,
                CONF_TYPE: device_action.ACTION_RESTORE_SCHEDULE,
            },
            {},
            None,
        )

    assert temp_calls == [{ATTR_ENTITY_ID: room_ent.entity_id, ATTR_TEMPERATURE: 21.0}]
    assert restore_calls == [{"target": {"type": "room", "id": "12345"}}]


async def test_actions_of_the_devices_the_integration_creates(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    """A real room offers both actions, its heads and an isolated head what applies to them, and
    the setpoint action reaches the bridge."""
    await bridges.online()
    await bridges.push(
        f"{Z2M}/bridge/devices", [announced("grouped", prefix=Z2M), announced("solo", prefix=Z2M)]
    )
    await bridges.push(
        f"{ROOMS}/bridge/rooms", [{"group_id": "r1", "name": "Room 1", "members": ["grouped"]}]
    )

    async def _actions(identifier: str) -> dict[str, dict]:
        device = device_of(hass, bridges.entry.entry_id, identifier)
        assert device is not None, identifier
        return {a[CONF_TYPE]: a for a in await device_action.async_get_actions(hass, device.id)}

    assert set(await _actions("group_r1")) == device_action.ACTION_TYPES
    assert await _actions("grouped") == {}  # set through its room
    solo = await _actions("solo")
    assert set(solo) == {device_action.ACTION_SET_TEMPERATURE}

    config = await device_action.async_validate_action_config(
        hass, {**solo[device_action.ACTION_SET_TEMPERATURE], ATTR_TEMPERATURE: 19.5}
    )
    await device_action.async_call_action_from_config(hass, config, {}, None)
    assert bridges.sent() == [(f"{Z2M}/solo/set", {"occupied_heating_setpoint": 19.5})]


async def test_set_temperature_action_keeps_the_refusal_of_the_thermostat(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced("solo")])
    device = device_of(hass, bridges.entry.entry_id, "solo")
    assert device is not None
    (action,) = await device_action.async_get_actions(hass, device.id)
    with pytest.raises(HomeAssistantError, match="Read-only"):
        await device_action.async_call_action_from_config(
            hass, {**action, ATTR_TEMPERATURE: 19.5}, {}, None
        )
    assert bridges.sent() == []


async def test_no_room_action_on_an_unknown_device(hass: HomeAssistant) -> None:
    assert await device_action.async_get_actions(hass, "no-such-device") == []


async def test_device_action_config_resolves_the_registry_id_and_survives_a_rename(
    hass: HomeAssistant,
) -> None:
    """Validation turns the registry id into the entity id of the moment; a plain entity id is
    still accepted. After a rename the same stored action targets the renamed entity."""
    entry = MockConfigEntry(domain=DOMAIN, data={})
    entry.add_to_hass(hass)
    dev = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id, identifiers={(DOMAIN, "group_7")}, name="Room"
    )
    ent_reg = er.async_get(hass)
    ent = ent_reg.async_get_or_create("climate", DOMAIN, "7", config_entry=entry, device_id=dev.id)
    stored = {**(await device_action.async_get_actions(hass, dev.id))[0], ATTR_TEMPERATURE: 19.0}
    assert stored[CONF_ENTITY_ID] == ent.id

    validated = await device_action.async_validate_action_config(hass, dict(stored))
    assert validated[CONF_ENTITY_ID] == ent.entity_id
    legacy = await device_action.async_validate_action_config(
        hass, {**stored, CONF_ENTITY_ID: ent.entity_id}
    )
    assert legacy[CONF_ENTITY_ID] == ent.entity_id

    ent_reg.async_update_entity(ent.entity_id, new_entity_id="climate.renamed_room")
    calls: list[dict] = []
    hass.services.async_register(
        "climate", "set_temperature", lambda call: calls.append(dict(call.data))
    )
    await device_action.async_call_action_from_config(hass, dict(stored), {}, None)
    assert calls == [{ATTR_ENTITY_ID: "climate.renamed_room", ATTR_TEMPERATURE: 19.0}]


async def test_device_actions_ignore_a_climate_of_another_integration(
    hass: HomeAssistant,
) -> None:
    """A device can carry entities of other integrations: only our climate is offered."""
    entry = MockConfigEntry(domain=DOMAIN, data={})
    entry.add_to_hass(hass)
    dev = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id, identifiers={(DOMAIN, "head_x")}, name="Head"
    )
    ent_reg = er.async_get(hass)
    ours = ent_reg.async_get_or_create(
        "climate", DOMAIN, "head_x", config_entry=entry, device_id=dev.id
    )
    ent_reg.async_get_or_create("climate", "other_integration", "foreign", device_id=dev.id)

    actions = await device_action.async_get_actions(hass, dev.id)
    assert [a[CONF_ENTITY_ID] for a in actions] == [ours.id]


def test_no_hard_coded_icon_shadows_icons_json() -> None:
    """An icon set in the entity code wins over icons.json, so a state icon declared there would
    never show. Every translated entity must leave its icon to icons.json."""
    icons = json.loads((_COMP_DIR / "icons.json").read_text(encoding="utf-8"))
    declared = {key for keys in icons["entity"].values() for key in keys}
    assert declared, "icons.json declares no entity icon"
    offenders = [
        f"{path.name}:{n}"
        for path in sorted(_COMP_DIR.glob("*.py"))
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
        if "_attr_icon" in line or line.strip().startswith('icon="mdi:')
    ]
    assert offenders == []
