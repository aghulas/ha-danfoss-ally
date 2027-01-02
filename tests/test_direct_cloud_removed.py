"""An entry left from the Direct Cloud mode: a notice, and nothing else. And the texts."""

from __future__ import annotations

import ast
import json
import re
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.config_entries import ConfigEntryDisabler, ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import issue_registry as ir
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.danfoss_ally_cloud import async_remove_config_entry_device
from custom_components.danfoss_ally_cloud.diagnostics import async_get_config_entry_diagnostics

from .common import CLOUD, DIRECT_CLOUD_DATA, DOMAIN, Bridges, announced

_ROOT = Path(__file__).resolve().parent.parent
_COMPONENT = _ROOT / "custom_components" / DOMAIN
_EMAIL = DIRECT_CLOUD_DATA["username"]
_SECRETS = [DIRECT_CLOUD_DATA[key] for key in ("password", "sign_key", "device_id", "ch_key")]


@pytest.fixture
async def old(hass: HomeAssistant, mqtt_broker: AsyncMock) -> MockConfigEntry:
    """A former entry, set up."""
    entry = MockConfigEntry(
        domain=DOMAIN, data=dict(DIRECT_CLOUD_DATA), title=_EMAIL, unique_id=_EMAIL
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


def _notice(hass: HomeAssistant, entry: MockConfigEntry) -> ir.IssueEntry | None:
    return ir.async_get(hass).async_get_issue(DOMAIN, f"direct_cloud_removed_{entry.entry_id}")


async def test_sets_up_without_doing_anything(
    hass: HomeAssistant, mqtt_broker, old, aioclient_mock
):
    assert old.state is ConfigEntryState.LOADED
    assert old.entry_id not in hass.data.get(DOMAIN, {})
    assert hass.states.async_all() == []
    assert aioclient_mock.call_count == 0  # any other network access fails the test by itself
    mqtt_mod.async_subscribe.assert_not_awaited()
    mqtt_broker.assert_not_awaited()
    assert old.data == DIRECT_CLOUD_DATA
    assert hass.config_entries.flow.async_progress() == []


@pytest.mark.parametrize("mode", ["direct_cloud", None, ""])
async def test_any_other_mode_is_a_former_entry(hass: HomeAssistant, mqtt_broker, mode):
    entry = MockConfigEntry(domain=DOMAIN, data={**DIRECT_CLOUD_DATA, "connection_mode": mode})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert _notice(hass, entry) is not None
    mqtt_mod.async_subscribe.assert_not_awaited()


async def test_notice_says_what_to_do_and_holds_nothing_private(hass: HomeAssistant, old):
    notice = _notice(hass, old)
    assert notice is not None and notice.active
    assert notice.severity is ir.IssueSeverity.ERROR
    assert notice.is_fixable is False
    assert notice.translation_key == "direct_cloud_removed"
    assert notice.learn_more_url is not None and notice.learn_more_url.startswith("https://")
    for private in (_EMAIL, *_SECRETS):
        assert private not in repr(notice)


def test_notice_link_leads_to_a_page_of_the_repository():
    from custom_components.danfoss_ally_cloud.repairs import DIRECT_CLOUD_GUIDE_URL

    base = json.loads((_COMPONENT / "manifest.json").read_text())["documentation"]
    page = DIRECT_CLOUD_GUIDE_URL.removeprefix(f"{base}/blob/main/")
    assert (_ROOT / page).is_file()


async def test_notice_goes_on_unload_and_returns_on_setup(hass: HomeAssistant, old):
    assert await hass.config_entries.async_unload(old.entry_id)
    assert _notice(hass, old) is None
    assert await hass.config_entries.async_setup(old.entry_id)
    assert _notice(hass, old) is not None


async def test_notice_goes_when_the_entry_is_disabled(hass: HomeAssistant, old):
    await hass.config_entries.async_set_disabled_by(old.entry_id, ConfigEntryDisabler.USER)
    assert _notice(hass, old) is None


async def test_notice_goes_with_the_entry(hass: HomeAssistant, old):
    await hass.config_entries.async_remove(old.entry_id)
    await hass.async_block_till_done()
    assert _notice(hass, old) is None


async def test_removal_drops_its_stored_files(hass: HomeAssistant, old, hass_storage):
    for name in ("homes", "messages"):
        key = f"{DOMAIN}.{old.entry_id}.{name}"
        hass_storage[key] = {"version": 1, "minor_version": 1, "key": key, "data": {}}
    await hass.config_entries.async_remove(old.entry_id)
    await hass.async_block_till_done()
    assert [key for key in hass_storage if old.entry_id in key] == []


async def test_it_has_no_options(hass: HomeAssistant, old):
    result = await hass.config_entries.options.async_init(old.entry_id)
    assert (result["type"], result["reason"]) == (FlowResultType.ABORT, "direct_cloud_removed")


async def test_its_devices_can_all_be_deleted(hass: HomeAssistant, old):
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=old.entry_id, identifiers={(DOMAIN, "h1")}
    )
    assert await async_remove_config_entry_device(hass, old, device) is True


async def test_its_diagnostics_hold_nothing_private(hass: HomeAssistant, old):
    text = json.dumps(await async_get_config_entry_diagnostics(hass, old))
    for private in (_EMAIL, *_SECRETS):
        assert private not in text


async def test_next_to_a_running_companion(hass: HomeAssistant, bridges: Bridges, old):
    """The Companion goes on, and its actions need no ``config_entry_id``."""

    async def rooms() -> list[str]:
        answer = await hass.services.async_call(
            DOMAIN, "get_rooms", {}, blocking=True, return_response=True
        )
        return [room["id"] for room in answer["rooms"]]

    await bridges.online(CLOUD)
    await bridges.push(f"{CLOUD}/bridge/devices", [announced("h1")])
    await bridges.push(f"{CLOUD}/bridge/rooms", [{"group_id": "77", "members": ["h1"]}])
    store = bridges.store
    assert await rooms() == ["77"]
    assert _notice(hass, bridges.entry) is None

    await hass.config_entries.async_remove(old.entry_id)
    await hass.async_block_till_done()
    assert bridges.entry.state is ConfigEntryState.LOADED
    assert bridges.store is store
    assert await rooms() == ["77"]
    await bridges.push(f"{CLOUD}/h1", {"local_temperature": 19.5})
    assert hass.states.get("climate.77").attributes["current_temperature"] == 19.5


# --- Texts ---------------------------------------------------------------------------------------

_TEXT_FILES = ("strings.json", "translations/en.json", "translations/fr.json")


def _flat(node: dict, path: str = "") -> dict[str, str]:
    out: dict[str, str] = {}
    for key, value in node.items():
        if isinstance(value, dict):
            out |= _flat(value, f"{path}{key}.")
        else:
            out[path + key] = value
    return out


def _texts(name: str) -> dict[str, str]:
    return _flat(json.loads((_COMPONENT / name).read_text(encoding="utf-8")))


def _used_keys() -> dict[str, set[str]]:
    """Translation keys written in the code: of entities by platform, and of Repairs notices.

    An entity's platform is given by the class that holds or uses the key.
    """
    platforms = {
        "BinarySensor": "binary_sensor",
        "Sensor": "sensor",
        "Switch": "switch",
        "Number": "number",
        "Select": "select",
        "RoomSetpoint": "number",
        "HeadBound": "number",
    }

    def platform_of(names: str) -> str | None:
        return next((p for word, p in platforms.items() if word in names), None)

    used: dict[str, set[str]] = {}
    for path in _COMPONENT.glob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.ClassDef):
                owner = " ".join(ast.unparse(base) for base in node.bases)
                found = [
                    statement.value
                    for statement in node.body
                    if isinstance(statement, ast.Assign)
                    and ast.unparse(statement.targets[0]) == "_attr_translation_key"
                ]
            elif isinstance(node, ast.Call):
                owner = ast.unparse(node.func)
                found = [k.value for k in node.keywords if k.arg == "translation_key"]
            else:
                continue
            for value in found:
                if not isinstance(value, ast.Constant):
                    continue
                if owner.endswith("async_create_issue"):
                    used.setdefault("issues", set()).add(value.value)
                elif not owner.endswith("Error"):
                    platform = platform_of(owner)
                    assert platform, f"{path.name}: {owner} ({value.value})"
                    used.setdefault(platform, set()).add(value.value)
    return used


def test_every_language_has_the_same_keys():
    reference = _texts("strings.json")
    for name in _TEXT_FILES:
        texts = _texts(name)
        assert texts.keys() == reference.keys(), name
        assert [key for key, text in texts.items() if not text.strip()] == [], name
    assert _texts("translations/en.json") == reference


def test_every_language_has_the_same_placeholders():
    reference, french = _texts("strings.json"), _texts("translations/fr.json")
    for key, text in reference.items():
        assert set(re.findall(r"{(\w+)}", text)) == set(re.findall(r"{(\w+)}", french[key])), key


@pytest.mark.parametrize("name", _TEXT_FILES)
def test_texts_of_a_former_entry(name):
    texts = _texts(name)
    for key in ("issues.direct_cloud_removed.title", "issues.direct_cloud_removed.description"):
        assert texts[key]
    assert texts["options.abort.direct_cloud_removed"]


@pytest.mark.parametrize("name", _TEXT_FILES)
def test_every_key_used_has_a_text_and_every_entity_text_is_used(name):
    texts, used = _texts(name), _used_keys()
    issues = used.pop("issues")
    assert {"direct_cloud_removed", "head_fault", "relay_offline"} <= issues
    for key in issues:
        assert texts.get(f"issues.{key}.title") and texts.get(f"issues.{key}.description"), key
    named = {
        (match[1], match[2])
        for key in texts
        if (match := re.fullmatch(r"entity\.(\w+)\.(\w+)\.name", key))
    }
    assert named == {(platform, key) for platform, keys in used.items() for key in keys}


def test_icons_are_those_of_named_entities():
    icons = json.loads((_COMPONENT / "icons.json").read_text(encoding="utf-8"))["entity"]
    used = _used_keys()
    for platform, keys in icons.items():
        assert keys.keys() <= used[platform], platform
