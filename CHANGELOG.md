# Changelog

## 2027.1.4 — Direct Cloud removed, new name

The integration is now called **Danfoss Ally Companion** and connects in one way only: through MQTT bridges
(`danfoss2mqtt`, Zigbee2MQTT). If your entry is already named *Danfoss Ally Companion*, there is nothing to do: entities,
history, automations and dashboards do not change.

**Breaking changes**

- **Direct Cloud mode is removed**: the integration no longer signs in to the Danfoss account itself. An entry that used
  it, named after your e-mail address, stops creating entities and a notice appears in Repairs. The radiator thermostats
  keep heating by their own schedule. Follow
  [Moving from Direct Cloud](https://github.com/aghulas/ha-danfoss-ally/blob/main/docs/guides/from-direct-cloud.md), and
  delete the old entry last. If you cannot move now, stay on `2027.1.3`.
- These actions existed in that mode only and are removed: `create_room`, `rename_room`, `delete_room`, `attach_heads`,
  `detach_heads`, `set_relay_room`, `disconnect_head`, `set_vacation`, `set_vacation_at_home`, `cancel_vacation`,
  `end_vacation`, `set_override`, `clear_override`, `set_window_detection`, `set_descaling`, `get_local_survey`.
- So are its entities (preheat of one head, head fault, last alert, mounting mode, "online" sensor of each thermostat,
  setpoint numbers of a thermostat in no room, settings through the local tunnel), the event `danfoss_ally_cloud_message`,
  its MQTT publishing and the blueprint `external_room_sensor_feed`.
- `get_schedule`, `set_schedule`, `copy_schedule` and `restore_schedule` take rooms only: the schedule of a thermostat in
  no room is set in the Danfoss app.
- If that entry published to MQTT, its retained messages stay on the broker: the guide says which ones to delete.

**Changed**

- New name in Home Assistant and in HACS. The domain stays `danfoss_ally_cloud`, and so do the entity ids and the
  actions' names.
- Deleting the old entry last gives the new one the areas, names and labels of your devices, the volumes, the chosen
  sensors and the journal of adjustments.
- Adding the integration asks for the MQTT prefixes straight away.
- Three Python packages are no longer installed by the integration itself (`paho-mqtt`, `tinytuya`, `pycryptodome`).

**Fixed**

- The comfort and setback numbers of a room on a Danfoss gateway: changing one failed with an internal error. It is now
  refused with a message saying what to use instead.
- **Changing some days only of a room of `danfoss-room-coordinator`**, from the panel, a card, `set_schedule` or
  `copy_schedule`, emptied its other days: the room stayed at the setback setpoint on those days. They are now kept.
- `copy_schedule` from a room whose schedule is not known put the target rooms at the setback setpoint all week. It is now
  refused, as are an unknown day name and a day that was never written. Every target is checked before the first write.
- `set_schedule` with a full day name (`monday`) on a room of a Danfoss gateway wrote nothing and reported success.
- After a bridge that did not answer in time, the schedule shown could be the old one for an hour. It is read again.
- The schedule of a room made with `companion_set_room` is kept over a restart and when the room is edited, and writing it one day at a time no longer
  forgets the other days.
- A bridge that publishes an empty device list for a moment no longer removes the entities of its rooms, with the names and
  entity ids you gave them.
- The entities of a single thermostat, a room sensor or a relay, and the comfort and setback numbers of a room are
  unavailable while their bridge is stopped, as the thermostat of a room
  of a bridge already was. So is a room made with `companion_set_room` when no bridge of its thermostats runs.
- A thermostat put in a room while Home Assistant was stopped no longer leaves its former entity behind.
- The holiday entities of a home appear as soon as the bridge publishes its holiday, without a reload.
- The switches of a room whose id contains `_room_` or ends with `_room` are no longer recreated at every update.
- The notice of a fault stays while the thermostat is offline.
- The error messages of a bridge are shown in plain words, or as the bridge wrote them, instead of an internal code.
- The diagnostics file hides the name of a device never renamed in Zigbee2MQTT: it is its hardware address.
- Three actions had no name or description: `companion_set_room`, `companion_delete_room`, `companion_sync_rooms`.

## 2027.1.3 — Documentation rewritten

A documentation release after `2027.1.2`. No setting to change, no new requirement, nothing changes in what is written to
the heads.

**Documentation**

- The README is shorter, with new screenshots. It now says which entities and actions exist in Companion mode and which
  ones are for Direct Cloud only, and it warns about what cannot be undone (`disconnect_head`) and about what has not been
  tried on a real head yet.
- `docs/` is sorted into architecture, guides and archive. The pages about the Danfoss protocol are now in
  [`pydanfoss-cloud`](https://github.com/aghulas/pydanfoss-cloud/tree/main/docs).

**Fixed**

- The options and the "duplicate heads" repair named guides by their old path. They now give the new one.

## 2027.1.2 — Tidier code, same behaviour

A small maintenance release after `2027.1.1`. No setting to change, no new requirement, nothing changes in what is shown
or in what is written to the heads.

**Fixed**

- Setup: when the first login to the Danfoss cloud fails, the connection is now closed. It used to stay open.

**Internal**

- The setup, sign-in-again and reconfigure steps share one check of the account, the card editors and the panel share
  their common parts, and the English and French texts are in separate files. An unexpected error in any of these three
  steps now writes the same message to the log; its details still say where it comes from.

## 2027.1.1 — No more old figures while the history loads

A fix of `2027.1.0`. No setting to change, no new requirement, nothing changes in what is written to the heads.

**Fixed**

- "Balancing" and "Heating curve" tabs: after another period, other days or other hours were chosen, the previous figures
  stayed on screen until the new ones were ready, which can take more than 30 seconds. They are now hidden meanwhile,
  and the tab says that it is reading the history.

**To import if you want them (this update does not install them)**

- Two automation blueprints for heads paired to Zigbee2MQTT: one tells the heads of a room that a window or door contact
  is open, the other sends them the temperature of any Home Assistant sensor. Tested in a simulated Home Assistant, not
  on a real head yet. See "Ready-made automations" in the README.

## 2027.1.0 — Preheating, clear outages, and heads worth a look

First release with a calendar number: it comes after `2.22.0`. The number says when it was published, not which Home
Assistant it needs. See "Version numbers" in the README.

**Breaking changes**

- **New value `preheating`** of a thermostat's `hvac_action` (head and room, MQTT Companion mode): the head heats ahead
  of its next setpoint. It used to be `heating`. An automation or a template that tests `heating` must now accept both.
  Only for heads on `danfoss2mqtt`, once the integration and the bridge both use `pydanfoss-cloud` 0.26.0.
- **Window sensors may read `unknown`** where they said "closed": when the head's open-window detection is switched off,
  or in covered-radiator mode while no open window is reported. Such a head proves nothing. With detection switched
  off, an "open" left over is unknown too, unless the bridge reports an opening commanded from outside. A head that
  does not say whether its detection is on keeps its sensor as before. The direct-cloud mode follows the same rule.

**Added**

- Repairs, in English and French, which clear by themselves:
  - the `danfoss2mqtt` bridge has stopped (offline for 5 minutes, counted from when Home Assistant first sees it so);
  - the Danfoss cloud no longer answers the bridge (add-on 0.1.17 or later). With a bridge on `pydanfoss-cloud` 0.26.0, the
    text tells a refused login and a network failure from a failure of the cloud itself.
- The connectivity sensor of the bridge has a `cloud_reason` attribute while its reads fail (bridge on `pydanfoss-cloud` 0.26.0).
- Side panel and room card: "No open-window detection" also marks the heads whose detection is switched off. A zone no
  longer counts the "open" such a Zigbee2MQTT head may have kept.
- "Balancing" tab, "Radiator by radiator": names the heads that do not seem to follow their setpoint, valve open in a room
  that is too warm or closed in one that is too cold, on at least 3 days. It says on how many days and what to check first.
  Read only, and worth a look, not a diagnosis: the thresholds come from one site over eight days. A head that could not
  be judged is counted apart. New field `regulation` in the answer of `heating/analysis`.

**Changed**

- Requires `pydanfoss-cloud` 0.26.0 (was 0.20). Home Assistant installs it at the first start after the update, which
  needs Internet access.
- The areas of the side panel count a preheating thermostat as heating.
- README: installation guide from the broker to the integration, and what to check when something is missing.
- The oldest Home Assistant declared is 2025.1.0, the oldest one the tests run on (2024.12.0 before).

**Fixed**

- No "boiler relay offline" notice while the Danfoss cloud does not answer the bridge: the bridge then shows every
  device offline, which says nothing about the relay. A notice already open stays until the cloud answers again.
  The time without an answer no longer counts towards the 30 minutes either: a relay that comes back a little after
  the cloud raises nothing.
- Direct-cloud mode: a head in covered-radiator mode with no external temperature could be shown as heating with its
  valve closed. In Companion mode, the same fix comes with `danfoss2mqtt` 0.1.18.

Tested on synthetic data only. Not tried on real hardware: a head that preheats, a head whose detection is switched
off, an opening commanded from outside, and a real outage of the bridge, the cloud or the login. What is written to the
heads does not change. This version has not yet run on a live Home Assistant.

## 2.22.0 — Heads that do not detect an open window

**Added**

- Side panel and room card: a head in covered-radiator mode (used with a room sensor) is marked "No open-window
  detection", and a room page says how many of its heads are concerned. Danfoss turns the head's own detection off
  in that mode, so "Window closed" was misleading there. Zigbee2MQTT heads now; heads on `danfoss2mqtt` always once the
  bridge runs `pydanfoss-cloud` 0.24.0.

**Changed**

- Documentation: stale "unreleased" marks replaced by the version that shipped each feature; roadmap updated.

What is written to the heads does not change. This version has not yet run on a live Home Assistant.

## 2.21.1 — The state of the cloud reads is really shown

**Fixed**

- The attributes announced in 2.21.0 (`cloud_read`, `cloud_push`, `devices_kept`) never appeared: the integration
  could read the bridge's topic but did not subscribe to it. Seen on a live Home Assistant right after 2.21.0 was
  installed; nothing else was affected.

**Changed**

- New icon, with the Danfoss logo. The project remains independent from Danfoss.

## 2.21.0 — The cloud bridge says when its reads go wrong

**Added**

- MQTT Companion: the connectivity sensor of a `danfoss2mqtt` bridge shows how its reads of the Danfoss cloud
  are going, in three attributes: `cloud_read` (`starting`, `ok`, `degraded` or `stale`), `cloud_push` (the state
  of the live link) and `devices_kept` (devices kept as last read because the cloud's list was incomplete). The
  diagnostics file has the details, without any device id. The sensor itself still says that the bridge runs, not
  that the cloud answers.

Needs the `danfoss2mqtt` add-on 0.1.17 (`pydanfoss-cloud` 0.23.0) on the bridge side. With an older bridge, or with
Zigbee2MQTT, the attributes are absent and nothing else changes. From that add-on version, a device neither read nor
heard for 30 minutes becomes unavailable in Home Assistant, whatever the version of this integration. What is
written to the heads does not change. This version has not yet run on a live Home Assistant.

## 2.20.0 — Icon setpoint trial, closed by default

**Added**

- Icon and Icon2 floor heating: a supervised trial can open the setpoint of ONE room, chosen in the options.
  **Closed by default**: nothing is sent to an Icon unless its owner opens it. The new setpoint is sent through
  Zigbee2MQTT, then read again from the controller; an error is shown if it did not take it. The option only
  appears when an Icon is there.

Not tried on real hardware: we own no Icon. For an owner who wants to help, next to the thermostat:
`docs/first-write-procedure.md`. Heads, room sensors and boiler relays do not change. This version has not yet run
on a live Home Assistant.

## 2.19.0 — Icon floor heating rooms, read only

**Added**

- MQTT Companion: floor heating rooms of a Danfoss Icon or Icon2 controller paired to Zigbee2MQTT are shown,
  **read only**: temperature, setpoint, heating or not, fault, and, when the controller reports them, battery,
  floor temperature and humidity. One device per room that exists. Nothing is ever sent to them, and rooms,
  boiler relays and balancing do not count them. Zigbee2MQTT's own thermostats remain the way to set them.

Not tried on real hardware: written from messages published by owners, from Danfoss's document and from
Zigbee2MQTT's code. Requires `pydanfoss-cloud` 0.20.0. Heads, room sensors and boiler relays do not change. This
version has not yet run on a live Home Assistant. If you own an Icon, a report is welcome: the integration's
diagnostics file shows how its rooms were read, without device ids or names.

## 2.18.1 — Unknown Danfoss devices are left alone

**Fixed**

- Zigbee2MQTT: a Danfoss device this integration does not know is now ignored. Icon floor heating controllers
  and the Danfoss Zigbee repeater showed up as thermostats that could be written to, and Icon2 as a room sensor.
  Use the entities Zigbee2MQTT makes for them. Remove the old entry by hand if one is left.

Nothing changes for Ally heads, room sensors, boiler relays, or Popp and Hive heads: on the device lists of a live
site, the result is the same before and after. No Icon, Icon2 or repeater at hand: made-up data only. Requires
`pydanfoss-cloud` 0.19.2. This version has not yet run on a live Home Assistant.

## 2.18.0 — Late rooms, radiators that do not heat, places short of heat

**Added**

- Balancing: a radiator that does not seem to heat is told in the table, with the number of days. Its valve
  is fully open for two hours and its room does not warm up, while others of the circuit do, on at least 3 days
  and on most of the days when it could be told. A day when it warmed its room at another time is not held
  against it. To check: air, a stuck valve pin, a closed lockshield valve.
- Balancing: names the places that lack heat at the very time most of the others have some to spare, and how
  often. "Heating curve" gives their number: look at them before making the water hotter for everyone. The 90
  minutes after a setpoint change do not count.

**Changed**

- Balancing and heating curve: a cold room with its valve fully open is no longer always "short of heat". When
  it was mostly warming up, it is now "Late: cold, but warming up", with other things to check first. Late
  radiators still count for the reading "imbalance".

Nothing is sent to the thermostats or to the heating. Replayed on 8 days recorded in December on two circuits of
a live site: on one of them, 14 radiators out of 48 are late rather than short of heat. None was reported as not
heating, and one made up as dead was found whatever its place. Not tried on a real faulty radiator,
and this version has not yet run on a live Home Assistant.

## 2.17.0 — The time the rooms must be ready, kept by Home Assistant

**Changed**

- Heating curve: the time the rooms must be ready ("Rooms ready at") is now kept by Home Assistant, for every
  circuit and every device, when an administrator gives it. Until now each browser had its own. For anyone else it
  counts for the visit only.
- A time already given in a browser still serves there. To have Home Assistant keep it, an administrator opens the
  days and hours settings and presses "Apply" once.

This time only serves the computation; nothing is sent to the thermostats or to the heating. Checked with the test
suite and in a demo with made-up data. This version has not yet run on a live Home Assistant.

## 2.16.0 — One page per room

**Changed**

- Side panel: a room now has a single page. Click a room in the building and everything is there: its state,
  its history charts, its setpoints and schedule, its thermostats and its entities. The "Room" tab is gone;
  links to it still work.
- That page has the list of the rooms, and arrows to the previous and next one. The period of the charts is
  kept from room to room.
- Rooms with a single thermostat show their history on their page too.
- Nothing is shown twice any more: one state, one list of thermostats, one "Refresh" button, which also
  reads the schedule and the charts again. The room card on dashboards does not change.

Nothing changes in what is sent to the thermostats. Checked with the test suite and in a demo with made-up data,
on a wide screen and at phone width. This version has not yet run on a live Home Assistant.

## 2.15.0 — Water and outdoor temperature beside the valves

**Added**

- Heating curve: an administrator can choose, among the temperature sensors of Home Assistant, one for the
  outdoor air and one for the water of each boiler relay's circuit ("Water and outdoor sensors", at the bottom
  of the tab). They are only read; nothing is sent to the heating.
- With them, the day-by-day table gets two columns, "Outdoors" and "Water": means over the occupied hours, the
  water only while the boiler relay is on, when its history is known.
- With the outdoor sensor, the tab compares the colder and the milder days: do the valves work alike, open more,
  or open less when it is cold? It gives a direction for the slope, never a value. It says nothing when the days
  are too much alike, when the valves have no travel left, or when it would contradict the reading of the circuit.

Without a sensor, the figures and the advice do not change; two sentences about the weather were reworded.

The computation was replayed on recorded December data from two circuits of a live site: the water and outdoor
means match an independent study within 0.5 °C. This version has not yet run on a live Home Assistant.

## 2.14.0 — The mornings checked before a lower heating curve

**Added**

- Ally heads sold as Popp (`701721`) and Hive (`UK7004240`), paired to Zigbee2MQTT, are now recognized:
  temperature, setpoint, valve and alerts, under their own brand. They are **read only**: we own none,
  so nothing is sent to them until an owner confirms that writes work.
- Heating curve: give the time the rooms must be ready ("Rooms ready at", in the days and hours
  settings) and the mornings are checked too. Water that is too hot by day can be just enough for the
  warm-up: the tab then says so and advises not to lower the slope yet. Without that time, it says that
  the morning is not checked.
- Balancing and heating curve: a head that says it does not know the travel of its valve
  (`adaptation_run_status` `none` or `lost`, published by Zigbee2MQTT) lowers the confidence, and is
  told in the table with what to check.

**Changed**

- A Companion room (`companion_set_room`) that already lists a Popp or Hive head now refuses its
  setpoint, with a message. Until now that head was skipped silently and only the Danfoss heads
  followed. Take it out of the room to set the others. Rooms of Danfoss heads do not change.
- `pydanfoss-cloud` 0.18.0 is now required (0.17.2 before).

The morning check was replayed on recorded data from two circuits of a live site. The valve calibration, and
the Popp and Hive heads, are covered by the test suite only: neither has been tried on real heads yet.

## Older versions, in short

Versions before 2.14.0 are summarised here, newest first. Their full notes are kept in the
[changelog as it was at 2.22.0](https://github.com/aghulas/ha-danfoss-ally/blob/2.22.0/CHANGELOG.md).

### Updating from an older version

What may need something from you, by the version that introduced it:

- **2.5.0**: the first start after the update needs Internet access, to install the `pydanfoss-cloud` library. A
  manual `logger:` filter on `custom_components.danfoss_ally_cloud.api` must be moved to `pydanfoss_cloud`.
- **2.4.2**: the relay sensor "Rooms calling for heat" is now named "Linked rooms", which is what it always
  counted. Its entity id does not change.
- **2.0.4** (Companion): the two periodic feeds to Zigbee2MQTT heads are options, off by default. A room sensor
  feed already in use is kept; the load mean (`companion_feed_load_mean`) must be turned on again if wanted.
- **2.0.0**: the direct-cloud mode is frozen. To move to the Companion, follow
  [`docs/v2-cutover.md`](docs/archive/v2-cutover.md), so that each head has a single provider.
- **1.3.0**: schedule writes are refused on an isolated head that is not following a schedule, and
  `restore_schedule` on any isolated head. The battery sensor moved to the diagnostic category.
- **1.1.0**: child lock and window detection of a head in a room are written on the room, so all its heads take
  the value. In automations, replace the climate attribute `setpoints.setpoint` (deprecated) with
  `active_setpoint` or `setpoints.comfort`.
- **0.3.0**: entities are migrated on the first start; entity ids and history are kept.

### 2.5 to 2.13 — Heating analysis and side panel (22–28 December 2026)

- **Heating tuning, read only**: room history charts and an "Active setpoint" sensor (2.7.0), "Balancing" and
  "Heating curve" tabs (2.8.0), a journal of manual adjustments with a before / after comparison (2.9.0),
  balancing by comparison of radiators or rooms (2.12.0), places defined by the user (2.13.0). Days when the
  boiler was probably off are left out (2.8.1).
- **Side panel**: a "To check" list of offline devices and a repair for a boiler relay offline for 30 minutes
  (2.10.0), easier reading on phones (2.10.1), automatic refresh and a warning before an edited schedule is lost
  (2.11.0), homes and holidays of a room coordinator (2.5.2 to 2.5.5).
- **Zigbee2MQTT**: a "Valve opening" sensor with long-term statistics (2.6.0); no duplicate entities for a boiler
  relay (2.5.1).
- **Library**: the cloud, tunnel and MQTT code comes from `pydanfoss-cloud` instead of a copy (2.5.0).
- **Fixed**: false "ignores the holiday" repairs in the last week of a holiday (2.13.1).

### 2.1 to 2.4 — Rooms, sensors and relays from the panel (28 November – 22 December 2026)

- **2.1.0** marks the end of the switch-over from 1.x, validated on a real install.
- **Boiler relays**: link or unlink rooms from the panel (2.2.0), state and alarms from the room coordinator, read
  only (2.4.6). The relay's code number is `014G2479`; `014G2400` is still accepted (2.4.3).
- **Room sensors**: put one in a room or take it out (2.3.0), or move it to another room (2.4.0). This changes
  heating: the sensor becomes the reference of the room's heads.
- These relay and sensor writes need an option of the `danfoss2mqtt` add-on that is off by default.
- **Heads**: a "Heat required" sensor (2.4.1), ZHA heads in the room card (2.4.3), repairs when the schedule,
  holiday or preheat stored in a head differs from the cloud (2.4.4).
- **Fixed**: lost connection to Mosquitto when a bridge repeats its messages (2.4.5), readings lost at a restart
  (2.2.1), cards broken in a tab left open during an update (2.3.1).

### 2.0 — Bridge + Companion (22–27 November 2026)

- **New architecture (2.0.0)**: Home Assistant only talks to the local Mosquitto broker. Zigbee2MQTT serves the
  heads on a Zigbee coordinator, `danfoss2mqtt` those on Danfoss gateways, and one integration shows both. Reading
  and room setpoints were validated on real hardware with both bridges.
- **Head settings** (child lock, window detection, setpoint bounds) through the cloud bridge, only while it says
  it can write them (2.0.16, 2.0.17).
- **Room coordinator** add-on: rooms, settings, modes, holidays and heat demand (2.0.5 to 2.0.8).
- **Side panel**: a page per room and per device, room sensors, relays under their own home (2.0.11 to 2.0.13).
- **Entities** for head readings, room sensors, relays and bridge connectivity (2.0.3, 2.0.14, 2.0.15).
- **Setup** of the direct-cloud mode with email, password and country only (2.0.10).
- **Fixed**: a room load balancing value that made heads close their valves (2.0.2), late refresh of the external
  room sensor (2.0.4), weekly schedules dropped by Zigbee2MQTT (2.0.9).

### 1.x — Direct cloud, now frozen (18–21 November 2026)

- **1.4.0**: Danfoss Ally Room Sensor, the app's message center (read only), supervised trials of new head settings.
- **1.3**: thermostat of an isolated head, rooms added or removed without a reload, device actions, reconfigure
  step, repairs for offline gateways and faults, room card by Home Assistant area.
- **1.2.0**: optional Tuya cloud MQTT link to write the settings of isolated heads (`enable_cloud_mqtt`),
  re-authentication, faster start with the local tunnel, removal of stale devices.
- **1.1.0**: correct active setpoint and heating state, settings written only through routes proven on real
  hardware, optional refresh after a command, removal of a device from the account (off by default).
- **1.0**: own session beside the Danfoss app, vacation writes (off by default), stronger redaction of diagnostics.

### 0.x — First versions (16–18 November 2026)

- **0.6**: room card, side panel, heads added to or removed from a room.
- **0.5.0**: holiday and boiler relay (read), room management, room ↔ relay link.
- **0.4.0**: local tunnel services (one-off setpoint, valve descaling, window detection, survey).
- **0.3.0**: English as the base language, French kept.
- **0.1.0 and 0.2.0**: cloud reading and writing, local tunnel for preheat, room thermostats, weekly schedule card.
