"""Embedded frontend tests: bundle serving and Lovelace resource (contract §6).

On construit directement une `ResourceStorageCollection` (sans mettre en place le
composant `frontend`/`lovelace` complet, trop lourd pour le harnais) : on teste
so our registration / update / cleanup logic against a real
collection de ressources.
"""

import hashlib
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from homeassistant.components.lovelace.resources import ResourceStorageCollection
from homeassistant.core import HomeAssistant

import custom_components.danfoss_ally_cloud.frontend as frontend
from custom_components.danfoss_ally_cloud.frontend import (
    FRONTEND_URL_BASE,
    JS_FILENAME,
    _async_register_resource,
    _async_resource_url,
    _resources_collection,
    async_register_frontend,
    async_unregister_frontend,
)

RES_BASE = f"{FRONTEND_URL_BASE}/{JS_FILENAME}"
# Version attendue = celle du manifest (le code l'injecte pour le cache-busting) : lue ici pour que
# the test does not break on every version bump.
VERSION = json.loads((Path(frontend.__file__).parent / "manifest.json").read_text())["version"]
DIGEST = hashlib.sha256((frontend.FRONTEND_DIR / JS_FILENAME).read_bytes()).hexdigest()[:8]


class _FakeLovelaceConfig:
    """Config Lovelace minimale : une collection de ressources vide en mode stockage."""

    mode = "storage"

    async def async_load(self, force):  # noqa: ARG002 - signature attendue par HA
        return {}


async def _install_fake_lovelace(hass: HomeAssistant) -> ResourceStorageCollection:
    coll = ResourceStorageCollection(hass, _FakeLovelaceConfig())
    hass.data["lovelace"] = SimpleNamespace(resources=coll)
    return coll


def _module_urls(resources: ResourceStorageCollection) -> list[str]:
    return [
        str(item["url"])
        for item in resources.async_items()
        if str(item["url"]).split("?")[0] == RES_BASE
    ]


async def test_resource_url_contient_la_version(hass: HomeAssistant):
    url = await _async_resource_url(hass)
    assert url.startswith(f"{RES_BASE}?v=")
    # Manifest version plus the bundle's hash (cache-busting, contract §6): two pre-releases of
    # the same version get different URLs as soon as their bundles differ.
    assert url.endswith(f"?v={VERSION}-{DIGEST}")


async def test_resource_url_changes_with_the_bundle(hass: HomeAssistant, tmp_path, monkeypatch):
    (tmp_path / JS_FILENAME).write_text("console.log('rc1');")
    monkeypatch.setattr(frontend, "FRONTEND_DIR", tmp_path)
    first = await _async_resource_url(hass)
    (tmp_path / JS_FILENAME).write_text("console.log('rc2');")
    second = await _async_resource_url(hass)
    assert first != second
    assert first.split("?")[0] == second.split("?")[0] == RES_BASE


async def test_resource_url_without_a_readable_bundle(hass: HomeAssistant, tmp_path, monkeypatch):
    monkeypatch.setattr(frontend, "FRONTEND_DIR", tmp_path)  # no bundle there
    assert (await _async_resource_url(hass)).endswith(f"?v={VERSION}")


async def test_register_updates_a_resource_left_by_a_previous_rc(hass: HomeAssistant):
    """An install upgraded from an rc of the same version gets the new URL, not a duplicate."""
    resources = await _install_fake_lovelace(hass)
    await resources.async_load()
    resources.loaded = True
    await resources.async_create_item({"res_type": "module", "url": f"{RES_BASE}?v={VERSION}"})

    await async_register_frontend(hass)
    assert _module_urls(resources) == [f"{RES_BASE}?v={VERSION}-{DIGEST}"]


async def test_collection_absent_without_lovelace(hass: HomeAssistant):
    # Lovelace not loaded: no collection -> manual add (documented YAML mode).
    assert _resources_collection(hass) is None
    # Does not raise: best-effort folder serving, resource skipped cleanly.
    await async_register_frontend(hass)
    await async_unregister_frontend(hass)


async def test_import_lovelace_indisponible(hass: HomeAssistant, monkeypatch):
    # HA minimal sans lovelace : le garde-fou renvoie None.
    monkeypatch.setattr(frontend, "_ResourcesCls", None)
    await _install_fake_lovelace(hass)  # present, but class unavailable
    assert _resources_collection(hass) is None


async def test_registration_idempotent_and_update(hass: HomeAssistant):
    resources = await _install_fake_lovelace(hass)

    # A pre-existing stale resource (old version) must be updated.
    await _async_register_resource(hass, f"{RES_BASE}?v=0.0.1")
    assert _module_urls(resources) == [f"{RES_BASE}?v=0.0.1"]

    await async_register_frontend(hass)
    assert _module_urls(resources) == [f"{RES_BASE}?v={VERSION}-{DIGEST}"]  # one, up to date

    # Idempotent : un second enregistrement ne duplique pas.
    await async_register_frontend(hass)
    assert _module_urls(resources) == [f"{RES_BASE}?v={VERSION}-{DIGEST}"]

    # Cleanup: the resource disappears.
    await async_unregister_frontend(hass)
    assert _module_urls(resources) == []
    # Cleanup of an already-absent resource: no effect.
    await async_unregister_frontend(hass)
    assert _module_urls(resources) == []


async def test_register_conserve_les_autres_ressources(hass: HomeAssistant):
    resources = await _install_fake_lovelace(hass)
    await resources.async_load()
    resources.loaded = True
    autre = await resources.async_create_item({"res_type": "module", "url": "/autre/carte.js"})

    await async_register_frontend(hass)
    urls = [str(i["url"]) for i in resources.async_items()]
    assert "/autre/carte.js" in urls  # ressource tierce intacte
    assert any(u.startswith(f"{RES_BASE}?v=") for u in urls)

    await async_unregister_frontend(hass)
    urls_apres = [str(i["url"]) for i in resources.async_items()]
    assert urls_apres == ["/autre/carte.js"]  # we removed ONLY ours
    assert autre["id"]  # (sanity) l'item tiers existait bien


# --- D4: side panel registration (contract §8.2) ----------------------------------------------


class _FakePanelCustom:
    def __init__(self):
        self.calls: list[dict] = []

    async def async_register_panel(self, hass, **kwargs):  # noqa: ARG002 - signature HA
        self.calls.append(kwargs)


async def test_panel_registration_idempotent(hass: HomeAssistant, monkeypatch):
    fake = _FakePanelCustom()
    monkeypatch.setattr(frontend, "panel_custom", fake)

    await frontend._async_register_panel(hass, f"{RES_BASE}?v={VERSION}")
    assert len(fake.calls) == 1
    call = fake.calls[0]
    assert call["frontend_url_path"] == frontend.PANEL_URL_PATH
    assert call["webcomponent_name"] == frontend.PANEL_COMPONENT
    assert call["module_url"] == f"{RES_BASE}?v={VERSION}"
    assert call["require_admin"] is False
    assert hass.data[frontend._DATA_PANEL_REGISTERED] is True

    # A second registration does not duplicate the panel.
    await frontend._async_register_panel(hass, f"{RES_BASE}?v={VERSION}")
    assert len(fake.calls) == 1


async def test_panel_registration_absent_panel_custom(hass: HomeAssistant, monkeypatch):
    # panel_custom unavailable (minimal HA): degrade cleanly, no flag, no raise.
    monkeypatch.setattr(frontend, "panel_custom", None)
    await frontend._async_register_panel(hass, f"{RES_BASE}?v={VERSION}")
    assert hass.data.get(frontend._DATA_PANEL_REGISTERED) is None


async def test_panel_registration_error_is_swallowed(hass: HomeAssistant, monkeypatch):
    class _Boom:
        async def async_register_panel(self, hass, **kwargs):  # noqa: ARG002
            raise ValueError("already registered")

    monkeypatch.setattr(frontend, "panel_custom", _Boom())
    # Best-effort: must not block setup.
    await frontend._async_register_panel(hass, f"{RES_BASE}?v={VERSION}")
    assert hass.data.get(frontend._DATA_PANEL_REGISTERED) is None


async def test_panel_removal(hass: HomeAssistant, monkeypatch):
    import homeassistant.components.frontend as ha_frontend

    removed: list[str] = []
    monkeypatch.setattr(ha_frontend, "async_remove_panel", lambda hass, path: removed.append(path))

    hass.data[frontend._DATA_PANEL_REGISTERED] = True
    frontend._async_remove_panel(hass)
    assert removed == [frontend.PANEL_URL_PATH]
    assert hass.data[frontend._DATA_PANEL_REGISTERED] is False

    # Removing when not registered is a no-op.
    frontend._async_remove_panel(hass)
    assert removed == [frontend.PANEL_URL_PATH]


async def test_resource_url_without_a_readable_version(hass: HomeAssistant):
    with patch.object(frontend, "async_get_integration", side_effect=RuntimeError("boom")):
        assert await _async_resource_url(hass) == f"{RES_BASE}?v=0-{DIGEST}"


async def test_static_path_is_served_once(hass: HomeAssistant):
    hass.http = SimpleNamespace(async_register_static_paths=AsyncMock())
    await frontend._async_register_static_path(hass)
    await frontend._async_register_static_path(hass)
    hass.http.async_register_static_paths.assert_awaited_once()


async def test_panel_already_gone_is_no_error(hass: HomeAssistant):
    hass.data[frontend._DATA_PANEL_REGISTERED] = True
    with patch(
        "homeassistant.components.frontend.async_remove_panel", side_effect=RuntimeError("gone")
    ):
        frontend._async_remove_panel(hass)
    assert hass.data[frontend._DATA_PANEL_REGISTERED] is False


class _StoredResources:
    """Resources not loaded yet, whose storage may be unreadable."""

    loaded = False

    def __init__(self, url: str, error: Exception | None = None) -> None:
        self.items = {"res1": url}
        self.error = error

    async def async_load(self) -> None:
        if self.error is not None:
            raise self.error
        self.loaded = True

    def async_items(self) -> list[dict]:
        return [{"id": key, "url": url} for key, url in self.items.items()]

    async def async_delete_item(self, item_id: str) -> None:
        del self.items[item_id]


async def test_resource_removal_loads_the_collection_first(hass: HomeAssistant):
    stored = _StoredResources(RES_BASE)
    with patch.object(frontend, "_resources_collection", return_value=stored):
        await frontend._async_remove_resource(hass, RES_BASE)
    assert stored.loaded is True and stored.items == {}


async def test_unreadable_resource_storage_is_left_alone(hass: HomeAssistant):
    stored = _StoredResources(RES_BASE, RuntimeError("storage read failed"))
    with patch.object(frontend, "_resources_collection", return_value=stored):
        await frontend._async_register_resource(hass, RES_BASE)
        await frontend._async_remove_resource(hass, RES_BASE)
    assert stored.items == {"res1": RES_BASE}
