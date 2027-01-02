"""HACS / quality scale: the manifest, and the Repairs notices about a head's faults."""

from __future__ import annotations

import json
from pathlib import Path

from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir
from pydanfoss_cloud import DanfossDevice

from custom_components.danfoss_ally_cloud.repairs import _ACTIVE_ISSUES, clear_repairs, sync_repairs

from .common import CLOUD, DOMAIN, Bridges, announced

_ROOT = Path(__file__).resolve().parent.parent
_FAULT = {"code": "E12", "label": "radio communication error"}


def test_manifest() -> None:
    manifest = json.loads(
        (_ROOT / "custom_components" / DOMAIN / "manifest.json").read_text(encoding="utf-8")
    )
    assert manifest["domain"] == DOMAIN
    assert manifest["config_flow"] is True
    assert manifest["iot_class"] == "local_push"
    assert "mqtt" in manifest["after_dependencies"]
    assert f"custom_components.{DOMAIN}" in manifest["loggers"]
    # One requirement, as a range: an exact version would conflict with other integrations.
    (requirement,) = manifest["requirements"]
    assert requirement.startswith("pydanfoss-cloud>=") and ",<" in requirement


def test_hacs_name_is_the_integration_name() -> None:
    hacs = json.loads((_ROOT / "hacs.json").read_text(encoding="utf-8"))
    manifest = json.loads(
        (_ROOT / "custom_components" / DOMAIN / "manifest.json").read_text(encoding="utf-8")
    )
    assert hacs["name"] == manifest["name"]


def _notices(hass: HomeAssistant) -> list[ir.IssueEntry]:
    return [i for i in ir.async_get(hass).issues.values() if i.domain == DOMAIN]


async def _faulty_head(bridges: Bridges) -> None:
    await bridges.online(CLOUD)
    await bridges.push(f"{CLOUD}/bridge/devices", [announced("h1")])
    await bridges.push(f"{CLOUD}/h1/availability", "online")
    await _faults(bridges, _FAULT)


async def _faults(bridges: Bridges, *faults: dict[str, str]) -> None:
    await bridges.push(
        f"{CLOUD}/h1", {"local_temperature": 20.0, "danfoss": {"faults": list(faults)}}
    )


async def test_head_fault_is_raised_then_cleared(hass: HomeAssistant, bridges: Bridges) -> None:
    await _faulty_head(bridges)
    (notice,) = _notices(hass)
    assert notice.translation_key == "head_fault"
    assert notice.severity is ir.IssueSeverity.WARNING
    assert notice.translation_placeholders == {
        "name": "h1",
        "faults": "E12 (radio communication error)",
    }
    await _faults(bridges)
    assert _notices(hass) == []


async def test_notices_go_with_the_entry(hass: HomeAssistant, bridges: Bridges) -> None:
    await _faulty_head(bridges)
    assert len(_notices(hass)) == 1
    assert await hass.config_entries.async_unload(bridges.entry.entry_id)
    await hass.async_block_till_done()
    assert _notices(hass) == []


async def test_fault_kept_by_home_assistant_over_a_restart(
    hass: HomeAssistant, bridges: Bridges
) -> None:
    """The integration no longer knows the notice: it still goes at the first read without fault,
    and not before (an offline head says nothing of its faults)."""
    await _faulty_head(bridges)
    await bridges.push(f"{CLOUD}/h1/availability", "offline")
    _ACTIVE_ISSUES.pop(bridges.entry.entry_id)
    await _faults(bridges)
    assert len(_notices(hass)) == 1

    await bridges.push(f"{CLOUD}/h1/availability", "online")
    assert _notices(hass) == []


def test_offline_gateway_notice(hass: HomeAssistant) -> None:
    def gateway(online: bool) -> dict[str, DanfossDevice]:
        return {"gw": DanfossDevice(id="gw", name="Gateway", category="gateway", online=online)}

    sync_repairs(hass, "entry", gateway(False))
    assert [n.translation_key for n in _notices(hass)] == ["gateway_offline"]
    sync_repairs(hass, "entry", gateway(True))
    assert _notices(hass) == []
    clear_repairs(hass, "entry")
