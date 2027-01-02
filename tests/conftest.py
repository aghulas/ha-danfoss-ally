"""Fixtures de test (pytest-homeassistant-custom-component)."""

from unittest.mock import AsyncMock

import pytest
from homeassistant.components import mqtt as mqtt_mod
from homeassistant.core import HomeAssistant

from .common import Bridges


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Allow loading the custom integration in the tests."""
    yield


@pytest.fixture
def mqtt_broker(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    """Home Assistant's MQTT integration without a broker; returns the mock of ``async_publish``."""
    published = AsyncMock()
    monkeypatch.setattr(mqtt_mod, "async_wait_for_mqtt_client", AsyncMock(return_value=True))
    monkeypatch.setattr(mqtt_mod, "async_subscribe", AsyncMock(return_value=lambda: None))
    monkeypatch.setattr(mqtt_mod, "async_publish", published)
    monkeypatch.setattr("custom_components.danfoss_ally_cloud.async_register_frontend", AsyncMock())
    return published


@pytest.fixture
async def bridges(hass: HomeAssistant, mqtt_broker: AsyncMock) -> Bridges:
    """A running Companion entry with nothing announced yet."""
    played = Bridges(hass, mqtt_broker)
    await played.setup()
    return played
