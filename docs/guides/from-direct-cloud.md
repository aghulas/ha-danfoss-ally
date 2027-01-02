# Moving from Direct Cloud to a bridge

Until `2027.1.3`, the integration could sign in to your Danfoss account by itself: the **Direct Cloud** mode. It was
removed in `2027.1.4`. The integration now reads and writes only through MQTT bridges running next to Home Assistant.

**You are concerned** if the integration's page shows an entry named after your e-mail address, or if Repairs says that
the direct cloud connection has been removed. An entry named *Danfoss Ally Companion* needs nothing.

Until you have moved, the radiator thermostats keep heating by their own schedule and the Danfoss app works as
before. Only Home Assistant no longer sees them.

## Steps

Keep the old entry until the last step, and leave it enabled: that is what lets your entities keep their names and their
history.

1. **Make a backup** of Home Assistant.
2. **Broker**: install the **Mosquitto broker** add-on and set up the **MQTT** integration, if you do not have them.
3. **Bridge**: add `https://github.com/aghulas/danfoss2mqtt` to the add-on store, install **danfoss2mqtt** and enter the
   e-mail, password and country of your Danfoss Ally account
   ([its options](https://github.com/aghulas/danfoss2mqtt/blob/main/danfoss2mqtt/DOCS.md)). Start it and check its log: it
   must have read your devices.
4. **Integration**: **Settings → Devices & services → Add integration → Danfoss Ally Companion**. Keep the proposed
   prefixes. Your rooms and thermostats come back within a minute or so.
5. **Check** a few entities, then your automations and dashboards (see below).
6. **Delete the old entry**, the one with your e-mail address: **⋮ → Delete**. The areas, names and labels of your
   devices, the volumes, the chosen sensors and the journal of adjustments then go to the new entry, where it has none of
   its own. The notice in Repairs goes away. This also removes the account and its keys that the entry still stored.
7. **Automations built on a device** (*Device* triggers, conditions and actions): on recent Home Assistant versions the
   devices are new ones, so pick the device again. Those built on entities or areas need nothing.

If you had turned on **MQTT publishing** in the old entry, the broker still holds its last messages, and Home Assistant
would show those values for ever. Delete these retained topics with a tool such as MQTT Explorer:
`homeassistant/+/danfoss_…/config` (only with the *discovery* mode) and everything under the base topic
(`danfoss_ally_cloud/` unless you changed it).

Devices paired to your own Zigbee adapter do not need `danfoss2mqtt`: Zigbee2MQTT is their bridge. Thermostats can also
be moved from a Danfoss gateway to Zigbee2MQTT later ([procedure](migration-z2m.md)).

## What changes

| In Direct Cloud mode | Now |
|---|---|
| Child lock, window detection, setpoint limits | Option `head_settings_writes` of `danfoss2mqtt`, off by default |
| Setpoint of a thermostat that is in no room | Read only. Put it in a room in the Danfoss app, or pair it to Zigbee2MQTT |
| Comfort and setback setpoints of a room, as numbers | Read only for a room on a Danfoss gateway: use its thermostat or the Danfoss app |
| Comfort, setback and pause setpoints of a thermostat that is in no room, as numbers | Removed. In the Danfoss app |
| Schedule of a thermostat that is in no room (`get_schedule`, `set_schedule`, `copy_schedule`, `restore_schedule` with type `device`) | In the Danfoss app: these actions now take rooms only |
| "Online" sensor of each thermostat | Removed. Its entities become `unavailable`, and each bridge has a connectivity sensor |
| Preheat of one thermostat | In the Danfoss app. With Zigbee2MQTT and `danfoss-room-coordinator`: a switch for the room |
| `set_vacation`, `set_vacation_at_home`, `cancel_vacation`, `end_vacation` | In the Danfoss app. With `danfoss-room-coordinator`: `companion_set_holiday`, `companion_cancel_holiday` |
| `create_room`, `rename_room`, `delete_room`, `attach_heads`, `detach_heads`, `set_relay_room` | In the Danfoss app. Rooms of a boiler relay also from the panel, when the bridge allows it |
| `disconnect_head` | In the Danfoss app |
| `set_override`, `clear_override`, `set_window_detection`, `set_descaling`, `get_local_survey` (local tunnel) | Removed |
| Head fault, last alert, mounting mode and local-tunnel sensors, event `danfoss_ally_cloud_message` | Removed. Faults are still raised in Repairs and shown in the panel |
| Publishing the thermostats to MQTT | The bridge does it |
| Blueprint `external_room_sensor_feed` | `zigbee2mqtt_room_sensor`, for thermostats on Zigbee2MQTT |

An automation that calls a removed action fails, and one that waits for a removed entity or event never runs: look for
`danfoss_ally_cloud` and for the entities above in your automations and scripts.

## If you cannot move now

Version `2027.1.3` is the last one with the direct connection: reinstall it from HACS (**⋮ → Redownload → Need a
different version?**) and restart; your old entry works again as it was. Without HACS, copy
`custom_components/danfoss_ally_cloud` from the
[2027.1.3 release](https://github.com/aghulas/ha-danfoss-ally/releases/tag/2027.1.3) over yours, then restart. It gets no fixes, and may stop working if
Danfoss changes its service.

## If you also have an old MQTT bridge or duplicate entities

See the notes of our own switch, [v2 cutover](../archive/v2-cutover.md).
