"""Every module of the integration imports (no leftover reference to a missing one)."""

import importlib
from pathlib import Path

import pytest

from custom_components.danfoss_ally_cloud.const import PLATFORMS

_PACKAGE = "custom_components.danfoss_ally_cloud"
_MODULES = sorted(
    path.stem
    for path in (Path(__file__).parent.parent / _PACKAGE.replace(".", "/")).glob("*.py")
    if path.stem != "__init__"
)


@pytest.mark.parametrize("module", _MODULES)
def test_import(module):
    assert importlib.import_module(f"{_PACKAGE}.{module}") is not None


def test_every_platform_has_its_module():
    for platform in PLATFORMS:
        assert hasattr(importlib.import_module(f"{_PACKAGE}.{platform}"), "async_setup_entry")
