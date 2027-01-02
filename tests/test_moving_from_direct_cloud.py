"""Moving from Direct Cloud: the entities are taken over by the new entry."""

import pytest
from homeassistant.config_entries import ConfigEntryDisabler
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud import heating_volumes, moving
from custom_components.danfoss_ally_cloud.const import DOMAIN

from .common import CLOUD, DIRECT_CLOUD_DATA, announced, device_of


async def test_entities_keep_their_id_when_the_old_entry_is_deleted_last(hass, bridges):
    old = MockConfigEntry(domain=DOMAIN, title="compte@exemple.fr", data=DIRECT_CLOUD_DATA)
    old.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=old.entry_id, identifiers={(DOMAIN, "group_g1")}, name="Room 1"
    )
    registry = er.async_get(hass)
    for domain, unique_id, object_id in (
        ("climate", "g1", "my_room"),
        ("sensor", "h1_temperature", "my_head_temperature"),
    ):
        registry.async_get_or_create(
            domain,
            DOMAIN,
            unique_id,
            suggested_object_id=object_id,
            config_entry=old,
            device_id=device.id,
        )
    assert await hass.config_entries.async_setup(old.entry_id)
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced("h1")])
    await bridges.push(f"{CLOUD}/h1", {"local_temperature": 19.0, "occupied_heating_setpoint": 20})
    await bridges.push(
        f"{CLOUD}/bridge/rooms", [{"group_id": "g1", "name": "Room 1", "members": ["h1"]}]
    )
    for entity_id in ("climate.my_room", "sensor.my_head_temperature"):
        assert registry.async_get(entity_id).config_entry_id == bridges.entry.entry_id
    await hass.config_entries.async_remove(old.entry_id)
    await hass.async_block_till_done()
    assert hass.states.get("climate.my_room").state == "heat"
    assert hass.states.get("sensor.my_head_temperature").state == "19.0"


async def _old_entry(hass, disabled=False):
    """The former entry with a device the user placed, named and labelled."""
    old = MockConfigEntry(domain=DOMAIN, title="compte@exemple.fr", data=DIRECT_CLOUD_DATA)
    old.add_to_hass(hass)
    devices = dr.async_get(hass)
    device = devices.async_get_or_create(
        config_entry_id=old.entry_id, identifiers={(DOMAIN, "group_g1")}, name="Room 1"
    )
    devices.async_update_device(
        device.id, area_id="my_area", name_by_user="My room", labels={"mine"}
    )
    er.async_get(hass).async_get_or_create(
        "climate",
        DOMAIN,
        "g1",
        suggested_object_id="my_room",
        config_entry=old,
        device_id=device.id,
    )
    if disabled:
        await hass.config_entries.async_set_disabled_by(old.entry_id, ConfigEntryDisabler.USER)
    return old


async def _announce(bridges):
    await bridges.online()
    await bridges.push(f"{CLOUD}/bridge/devices", [announced("h1")])
    await bridges.push(f"{CLOUD}/h1", {"local_temperature": 19.0, "occupied_heating_setpoint": 20})
    await bridges.push(
        f"{CLOUD}/bridge/rooms", [{"group_id": "g1", "name": "Room 1", "members": ["h1"]}]
    )


@pytest.mark.parametrize("disabled", [False, True])
async def test_area_name_and_labels_of_the_devices_follow(hass, bridges, disabled):
    old = await _old_entry(hass, disabled)
    await _announce(bridges)
    await hass.config_entries.async_remove(old.entry_id)
    await hass.async_block_till_done()
    device = device_of(hass, bridges.entry.entry_id, "group_g1")
    assert (device.area_id, device.name_by_user, device.labels) == ("my_area", "My room", {"mine"})
    assert device.disabled_by is None
    assert er.async_get(hass).async_get("climate.my_room").disabled_by is None
    await _announce(bridges)  # kept by the broker: sent again after a reload
    assert hass.states.get("climate.my_room").state == "heat"


@pytest.mark.parametrize("own", [False, True])
async def test_heating_files_follow_unless_the_new_entry_has_its_own(
    hass, bridges, hass_storage, own
):
    old = await _old_entry(hass)
    await _announce(bridges)
    head = {"head_id": "h1", "name": "h1", "room": "Room 1"}
    volume = [{"id": "v1", "name": "Hall", "heads": [head]}]
    new = f"{DOMAIN}.{bridges.entry.entry_id}"

    def stored(volumes):
        return {"version": 1, "minor_version": 1, "key": "x", "data": {"volumes": volumes}}

    hass_storage[f"{DOMAIN}.{old.entry_id}.heating_volumes"] = stored(volume)
    mine = [{"id": "v2", "name": "Mine", "heads": [head]}]
    if own:
        hass_storage[f"{new}.heating_volumes"] = stored(mine)
    await hass.config_entries.async_remove(old.entry_id)
    await hass.async_block_till_done()
    assert hass_storage[f"{new}.heating_volumes"]["data"]["volumes"] == (mine if own else volume)
    if not own:  # the running entry was reloaded with them
        assert list(heating_volumes.of(bridges.store).volumes) == ["v1"]
    assert not [key for key in hass_storage if old.entry_id in key]


async def test_a_companion_of_another_installation_gets_nothing(hass, bridges, hass_storage):
    old = await _old_entry(hass)
    key = f"{DOMAIN}.{old.entry_id}.heating_volumes"
    data = {"volumes": [{"id": "v1", "name": "Hall", "heads": []}]}
    hass_storage[key] = {"version": 1, "minor_version": 1, "key": key, "data": data}
    await hass.config_entries.async_remove(old.entry_id)
    await hass.async_block_till_done()
    assert f"{DOMAIN}.{bridges.entry.entry_id}.heating_volumes" not in hass_storage


async def test_a_file_that_cannot_be_copied_is_kept(hass, bridges, hass_storage, monkeypatch):
    old = await _old_entry(hass)
    await _announce(bridges)
    names = {
        kind: f"{DOMAIN}.{old.entry_id}.heating_{kind}" for kind in ("volumes", "probes", "journal")
    }
    for kind, key in names.items():
        data = {"ready_at": "07:30"} if kind == "probes" else {kind: [{"id": "x"}]}
        minor = 2 if kind == "journal" else 1
        hass_storage[key] = {"version": 1, "minor_version": minor, "key": key, "data": data}
    checked = moving.async_save

    async def full_disk(hass, storage, data):
        return "ready_at" in data and await checked(hass, storage, data)

    monkeypatch.setattr(moving, "async_save", full_disk)
    monkeypatch.setattr(hass.config_entries, "async_schedule_reload", lambda _entry_id: None)
    await hass.config_entries.async_remove(old.entry_id)
    await hass.async_block_till_done()
    assert {kind for kind, key in names.items() if key in hass_storage} == {"volumes", "journal"}
    assert f"{DOMAIN}.{bridges.entry.entry_id}.heating_probes" in hass_storage
