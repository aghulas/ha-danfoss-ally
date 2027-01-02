"""Devices and entities kept in the registry: never lost by a restart, deletable once gone."""

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from custom_components.danfoss_ally_cloud import async_remove_config_entry_device
from custom_components.danfoss_ally_cloud.const import DOMAIN

from .common import CLOUD, Bridges, announced


async def _fleet(bridges: Bridges) -> None:
    await bridges.online(CLOUD)
    await bridges.push(f"{CLOUD}/bridge/holidays", {"1": {"name": "Home", "active": False}})
    await bridges.push(f"{CLOUD}/bridge/devices", [announced(h) for h in ("h1", "h2", "h3")])
    await bridges.push(
        f"{CLOUD}/bridge/rooms",
        [{"group_id": "77", "name": "Room", "pid": "03wvrwpv", "members": ["h1", "h2"]}],
    )


def _registered(hass: HomeAssistant, bridges: Bridges) -> tuple[set[str], set[str]]:
    entry_id = bridges.entry.entry_id
    return (
        {e.entity_id for e in er.async_entries_for_config_entry(er.async_get(hass), entry_id)},
        {d.id for d in dr.async_entries_for_config_entry(dr.async_get(hass), entry_id)},
    )


def _device(hass: HomeAssistant, bridges: Bridges, key: str) -> dr.DeviceEntry:
    return dr.async_get(hass).async_get_or_create(
        config_entry_id=bridges.entry.entry_id, identifiers={(DOMAIN, key)}
    )


async def test_reload_removes_nothing_while_the_bridges_are_silent(
    hass: HomeAssistant, bridges: Bridges
):
    """At start nothing is known yet: an empty fleet is not a fleet that left."""
    await _fleet(bridges)
    before = _registered(hass, bridges)
    assert all(before)

    assert await hass.config_entries.async_reload(bridges.entry.entry_id)
    await hass.async_block_till_done()
    assert bridges.view.data == {}
    assert _registered(hass, bridges) == before

    await _fleet(bridges)
    assert _registered(hass, bridges) == before


async def test_user_can_delete_only_a_device_that_is_no_longer_provided(
    hass: HomeAssistant, bridges: Bridges
):
    await _fleet(bridges)

    async def deletable(key: str) -> bool:
        return await async_remove_config_entry_device(
            hass, bridges.entry, _device(hass, bridges, key)
        )

    for live in ("h1", "h3", "group_77", "home_1"):
        assert await deletable(live) is False, live
    for gone in ("h9", "group_99", "home_9"):
        assert await deletable(gone) is True, gone

    await bridges.push(f"{CLOUD}/bridge/devices", [announced("h1"), announced("h2")])
    assert await deletable("h3") is True

    # Entry not loaded: refuse rather than guess.
    assert await hass.config_entries.async_unload(bridges.entry.entry_id)
    assert await deletable("group_99") is False
