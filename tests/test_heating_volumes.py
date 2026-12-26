"""Volumes defined by the user (contract §3.10): storage, rights, and the analysis that follows."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

import pycares
import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers.storage import Store
from homeassistant.util.file import WriteError
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud import async_remove_entry
from custom_components.danfoss_ally_cloud import heating_volumes as hv
from custom_components.danfoss_ally_cloud import websocket_api as ws
from custom_components.danfoss_ally_cloud.const import (
    CONF_CONNECTION_MODE,
    CONNECTION_MODE_MQTT_COMPANION,
    DATA_COORDINATOR,
    DATA_HEATING_VOLUMES,
    DOMAIN,
)
from custom_components.danfoss_ally_cloud.ops_common import OperationError

from .common import ENTRY_DATA, FakeCloudClient, head
from .test_heating_history import (
    ENTRY,
    ZIGBEE_CIRCUIT,
    _store,
    auto_enable_custom_integrations,  # noqa: F401 - the recorder before ``hass``
)
from .test_heating_journal import _call, recorded  # noqa: F401 - fixture

KEY = f"{DOMAIN}.{ENTRY}.heating_volumes"


async def _setup(hass: HomeAssistant) -> dict[str, Any]:
    store = _store(hass)
    await hv.async_setup(hass, store, ENTRY)
    return store


async def _save(hass: HomeAssistant, name: str, *heads: str, **fields: Any) -> Any:
    fields = {"circuit": ZIGBEE_CIRCUIT, "name": name, "heads": list(heads), **fields}
    return await _call(hass, ws.ws_heating_volumes_save, **fields)


async def _saved(hass: HomeAssistant, name: str, *heads: str, **fields: Any) -> str:
    connection = await _save(hass, name, *heads, **fields)
    assert connection.errors == {}
    volume_id: str = connection.results[1]["volume"]["id"]
    return volume_id


async def _places(hass: HomeAssistant, **fields: Any) -> dict[str, Any]:
    connection = await _call(
        hass, ws.ws_heating_analysis, admin=False, circuit=ZIGBEE_CIRCUIT, **fields
    )
    assert connection.errors == {}
    out: dict[str, Any] = connection.results[1]["comparisons"]
    return out


async def test_define_change_and_delete(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    store = await _setup(hass)
    stairs = await _saved(hass, "  Stairs   north ", "0xA1", "0xA3", "0xA1")
    listed = (await _call(hass, ws.ws_heating_volumes, admin=False)).results[1]["volumes"]
    assert listed == [
        {
            "id": stairs,
            "name": "Stairs north",
            "heads": [
                {"head_id": "0xA1", "name": "Tete 1", "room": "room_1"},
                {"head_id": "0xA3", "name": "Tete 3", "room": "room_2"},
            ],
        }
    ]
    assert hass_storage[KEY]["data"] == {"volumes": listed}

    # A radiator is in one volume only: it leaves the other one in the same write.
    far = await _saved(hass, "Far", "0xA1")
    heads = {v["name"]: [h["head_id"] for h in v["heads"]] for v in hv.of(store).volumes.values()}
    assert heads == {"Stairs north": ["0xA3"], "Far": ["0xA1"]}
    # Emptied, a volume is gone.
    assert await _saved(hass, "Whole", "0xA1", "0xA3", volume=far) == far
    assert [v["name"] for v in hv.of(store).volumes.values()] == ["Whole"]

    gone = await _call(hass, ws.ws_heating_volumes_delete, volumes=[far, stairs])
    assert gone.results[1] == {"volumes": [far]}
    assert hass_storage[KEY]["data"] == {"volumes": []}
    again = await _call(hass, ws.ws_heating_volumes_delete, volumes=[far])
    assert again.errors[1][0] == "unknown_volume"


async def test_kept_over_a_restart_then_removed_with_the_entry(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    await _setup(hass)
    volume = await _saved(hass, "Far", "0xA1")
    assert list(hv.of(await _setup(hass)).volumes) == [volume]
    await async_remove_entry(hass, MockConfigEntry(domain=DOMAIN, entry_id=ENTRY))
    assert KEY not in hass_storage


@pytest.mark.parametrize(
    "content",
    [
        {"version": 99, "minor_version": 1, "data": {"volumes": ["?"]}},
        {"version": 1, "minor_version": 1, "data": {"volumes": [{"id": "v", "name": "V"}]}},
    ],
)
async def test_an_unreadable_file_is_left_alone_and_the_rooms_are_used(
    hass: HomeAssistant, hass_storage: dict[str, Any], content: dict[str, Any]
) -> None:
    hass_storage[KEY] = {**content, "key": KEY}
    store = await _setup(hass)
    assert DATA_HEATING_VOLUMES not in store
    for connection in (
        await _call(hass, ws.ws_heating_volumes),
        await _save(hass, "Far", "0xA1"),
        await _call(hass, ws.ws_heating_volumes_delete, volumes=["v"]),
    ):
        assert connection.errors[1][0] == "volumes_unavailable"
    assert hass_storage[KEY] == {**content, "key": KEY}
    out = await _places(hass, volumes=True)
    assert out["volumes_unavailable"] is True
    assert [p["name"] for p in out["rooms"]] == ["Salle 1", "Salle 2"]


@pytest.mark.parametrize("handler", [ws.ws_heating_volumes_save, ws.ws_heating_volumes_delete])
async def test_writing_is_for_administrators(hass: HomeAssistant, handler: Any) -> None:
    store = await _setup(hass)
    fields: dict[str, Any] = {"volumes": ["x"]}
    if handler is ws.ws_heating_volumes_save:
        fields = {"circuit": ZIGBEE_CIRCUIT, "name": "Far", "heads": ["0xA1"]}
    with pytest.raises(Unauthorized):
        await _call(hass, handler, admin=False, **fields)
    assert hv.of(store).volumes == {}


@pytest.mark.parametrize(
    ("fields", "code"),
    [
        ({"name": "  "}, "missing_name"),
        ({"heads": ["devC"]}, "unknown_target"),  # another circuit
        ({"circuit": "relay:none"}, "unknown_target"),
        ({"volume": "none"}, "unknown_volume"),
        ({"name": "salle 2"}, "name_taken"),
        ({"name": "Salle 1"}, "name_taken"),  # the other radiator still bears it
    ],
)
async def test_refused_volumes(hass: HomeAssistant, fields: dict[str, Any], code: str) -> None:
    store = await _setup(hass)
    message = {"circuit": ZIGBEE_CIRCUIT, "name": "Far", "heads": ["0xA1"], **fields}
    connection = await _call(hass, ws.ws_heating_volumes_save, **message)
    assert connection.errors[1][0] == code and hv.of(store).volumes == {}


async def test_the_name_of_a_room_taken_whole_stays_taken(hass: HomeAssistant) -> None:
    """Its place comes back as soon as the volume that took it is undone."""
    await _setup(hass)
    await _saved(hass, "Both", "0xA1", "0xA2")
    assert (await _save(hass, "Salle 1", "0xA3")).errors[1][0] == "name_taken"


@pytest.fixture(scope="module")
def dns_thread() -> None:
    """The DNS library keeps one thread for good: started before the check of leaked threads."""
    pycares.Channel().close()


@pytest.mark.usefixtures("dns_thread")
@pytest.mark.parametrize("companion", [False, True])
async def test_a_real_entry_answers_the_websocket_client(
    hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client: Any, companion: bool
) -> None:
    """Through the set-up of the entry and the registered commands, in both modes."""
    data = {CONF_CONNECTION_MODE: CONNECTION_MODE_MQTT_COMPANION} if companion else ENTRY_DATA
    entry = MockConfigEntry(domain=DOMAIN, data=data, unique_id="test", entry_id=ENTRY)
    entry.add_to_hass(hass)
    old = {"id": "v1", "name": "Old", "heads": [{"head_id": "gone", "name": "G", "room": "r"}]}
    hass_storage[KEY] = {"version": 1, "minor_version": 1, "key": KEY, "data": {"volumes": [old]}}
    cloud = FakeCloudClient(devices=[head("dev-1", "Head 1")])
    start = "custom_components.danfoss_ally_cloud.mqtt_companion.MqttCompanionCoordinator"
    with (
        patch("custom_components.danfoss_ally_cloud.CloudClient", return_value=cloud),
        patch(f"{start}.async_start"),
    ):
        assert await hass.config_entries.async_setup(ENTRY)
        await hass.async_block_till_done()
    client = await hass_ws_client(hass)

    async def ask(command: str, **fields: Any) -> dict[str, Any]:
        await client.send_json_auto_id({"type": f"{DOMAIN}/heating/{command}", **fields})
        reply: dict[str, Any] = await client.receive_json()
        return reply

    assert (await ask("volumes"))["result"] == {"volumes": [old]}
    targets = [{"type": "device", "id": "dev-1"}]
    saved = await ask("volumes/save", name="New", heads=["dev-1"], targets=targets)
    if companion:  # no head there: refused by the command itself
        assert saved["error"]["code"] == "unknown_target"
    else:
        assert [h["name"] for h in saved["result"]["volume"]["heads"]] == ["Head 1"]
        assert len((await ask("volumes"))["result"]["volumes"]) == 2
    assert (await ask("volumes/delete", volumes=["v1"]))["result"] == {"volumes": ["v1"]}
    assert await hass.config_entries.async_unload(ENTRY)
    await hass.async_block_till_done()


async def test_a_write_the_disk_refuses_changes_nothing(hass: HomeAssistant) -> None:
    store = await _setup(hass)
    volume = await _saved(hass, "Far", "0xA1")
    before = dict(hv.of(store).volumes)
    with patch.object(Store, "_async_write_data", side_effect=WriteError("no space left")):
        for connection in (
            await _save(hass, "Near", "0xA2"),
            await _call(hass, ws.ws_heating_volumes_delete, volumes=[volume]),
        ):
            assert connection.errors[1][0] == "volumes_not_saved"
            assert hv.of(store).volumes == before
    assert hv.of(await _setup(hass)).volumes == before


async def test_the_analysis_follows_the_volumes_only_when_asked(
    hass: HomeAssistant,
    recorded: Any,  # noqa: F811
) -> None:
    await _setup(hass)
    recorded(lambda head, _ago: (95.0, 18.0) if head == "0xA1" else (40.0, 20.0))
    plain = await _places(hass)
    assert (plain["rooms"][0]["reading"], plain["to_look_at"]) == ("uneven", [[0]])
    volume = await _saved(hass, "Far", "0xA1")
    # An older page does not ask for them: it gets what it always had.
    assert await _places(hass) == plain
    assert "name" not in plain["rooms"][0] and "lost_volumes" not in plain

    out = await _places(hass, volumes=True)
    assert [(p["name"], p["head_ids"], p["volume"]) for p in out["rooms"]] == [
        ("Salle 1", ["0xA2"], None),
        ("Salle 2", ["0xA3"], None),
        ("Far", ["0xA1"], volume),
    ]
    assert out["to_look_at"] == [[0, 2]] or out["to_look_at"] == [[1, 2]]
    assert (out["volumes_unavailable"], out["lost_volumes"]) == (False, [])


async def test_a_radiator_gone_is_told_and_its_volume_kept(hass: HomeAssistant) -> None:
    store = await _setup(hass)
    volume = await _saved(hass, "Stairs", "0xA1", "0xA3")
    data = store[DATA_COORDINATOR].data
    gone = data.pop("0xA3")
    (place,) = [p for p in (await _places(hass, volumes=True))["rooms"] if p["volume"]]
    assert place["absent"] == [{"head_id": "0xA3", "name": "Tete 3", "known": False}]
    # It may stay in the volume, or be taken out; but not enter another one.
    await _saved(hass, "Stairs", "0xA1", "0xA3", volume=volume)
    assert (await _save(hass, "Other", "0xA2", "0xA3")).errors[1][0] == "unknown_target"

    other = data.pop("0xA1")
    out = await _places(hass, volumes=True)
    assert [p["volume"] for p in out["rooms"]] == [None]
    assert out["lost_volumes"] == [
        {"volume": volume, "name": "Stairs", "heads": ["Tete 1", "Tete 3"]}
    ]
    refused = await _save(hass, "Stairs", "0xA1", volume=volume)
    assert refused.errors[1][0] == "unknown_target"
    # Back, as after a start: nothing was lost meanwhile.
    data.update({"0xA1": other, "0xA3": gone})
    out = await _places(hass, volumes=True)
    assert out["rooms"][-1]["head_ids"] == ["0xA1", "0xA3"] and out["lost_volumes"] == []


async def test_the_account_is_the_one_that_holds_the_volume(hass: HomeAssistant) -> None:
    store = await _setup(hass)
    volume = await _saved(hass, "Far", "0xA1")
    empty = SimpleNamespace(data={}, rooms={}, relay_rooms={}, holidays={})
    entries = {"other": {DATA_COORDINATOR: empty}, ENTRY: store}
    assert ws._owners(entries, {"volumes": [volume]}) == [store]
    assert ws._owners(entries, {"volumes": ["none"]}) == []
    assert ws._owners(entries, {"volumes": True}) == []


def test_without_its_file_no_volume_can_be_written() -> None:
    with pytest.raises(OperationError) as err:
        hv.of({})
    assert err.value.code == "volumes_unavailable"
