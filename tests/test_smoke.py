"""Smoke tests: the constants hold."""

import pytest

from custom_components.danfoss_ally_cloud import const


def test_domain():
    # Changing it would lose every entity, name and history.
    assert const.DOMAIN == "danfoss_ally_cloud"


def test_bound_dps():
    # Pitfalls from the official schema: do not swap them, and neither is the setpoint.
    assert const.DP_UPPER_TEMP == 18
    assert const.DP_LOWER_TEMP == 27


@pytest.mark.parametrize(
    ("raw", "prefixes"),
    [
        ("zigbee2mqtt, danfoss2mqtt/", ["zigbee2mqtt", "danfoss2mqtt"]),
        (["zigbee2mqtt/", " ", "zigbee2mqtt"], ["zigbee2mqtt"]),
        (" , ", []),
    ],
)
def test_mqtt_prefixes_are_normalized(raw, prefixes):
    assert const.parse_mqtt_prefixes(raw) == prefixes
