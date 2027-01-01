# Danfoss Ally (Cloud & MQTT Companion) — Home Assistant integration

An **unofficial** community integration for Danfoss Ally thermostatic heads (`014G2461`), room
sensors (`014G2480`), and boiler relays (`014G2479`).

Ally heads sold as **Popp** (`701721`) and **Hive** (`UK7004240`), paired to Zigbee2MQTT, are shown
**read only**: not verified on real hardware, so nothing is sent to them. If you own one, a report is
welcome.

**Icon** and **Icon2** floor heating controllers paired to Zigbee2MQTT are also shown **read only**, one device
per room ([`docs/companion-contract.md`](docs/companion-contract.md) §2.5). Not tried on real hardware either.

It supports **two connection modes**:

1. **MQTT Companion (v2.x, recommended)** — connects solely to Home Assistant's local Mosquitto
   broker and unifies Danfoss devices coming from **Zigbee2MQTT** (heads paired to a Zigbee
   coordinator) and/or **`danfoss2mqtt`** (standalone bridge for Danfoss Ally gateways, using the
   mobile app's cloud API). Both bridges speak the same Zigbee2MQTT dialect
   ([`docs/companion-contract.md`](docs/companion-contract.md)), so heads can move between a
   Danfoss gateway and Zigbee2MQTT without reworking dashboards or automations.
2. **Direct Cloud (v1.4.x, frozen)** — connects directly from Home Assistant to the mobile app's
   cloud API (path 1a) with no developer app and no shared quota, with optional gateway local-key
   fetching, local Zigbee tunnel, Tuya cloud MQTT, and MQTT publishing. Kept for standalone
   installs; new architectural work goes into the v2 Bridge + Companion line
   ([`docs/v2-cutover.md`](docs/v2-cutover.md)).

## Disclaimer

An independent project, **not affiliated with Danfoss or Tuya**. The Danfoss name and logo
belong to Danfoss; the icon uses them only to say which products this works with. The cloud API used by
`danfoss2mqtt` and the legacy direct-cloud mode is undocumented and obtained by observing the app's
network protocol. It can change or be cut off at any time, which would break cloud-backed setups.
Use at your own risk. Passwords are never requested by Home Assistant outside the integration's
sign-in screen.

## Installation

Needs Home Assistant 2025.1 or later. This is the recommended mode, **MQTT Companion**; for the other one, skip
steps 1 and 2 and see [Mode 2](#mode-2-direct-cloud-v14x-frozen).

1. **MQTT broker.** Install one (for example the Mosquitto broker add-on) and set up Home Assistant's MQTT
   integration.
2. **The bridge your heads need**, or both:
   - heads on a **Danfoss gateway**: the `danfoss2mqtt` add-on, from
     [its own repository](https://github.com/aghulas/danfoss2mqtt) (installation steps there). It asks for the
     e-mail, password and country of your Danfoss Ally account. It also requires `sign_key` and `ch_key`
     ([what they are](docs/install-material.md)) up to add-on 0.1.19; **from the next bridge version** they become
     optional and can stay empty.
   - heads paired to **your own Zigbee coordinator**: [Zigbee2MQTT](https://www.zigbee2mqtt.io/), connected to the
     same broker.
3. **This integration.** It is not in the default catalogue yet, so add it by its address,
   `https://github.com/aghulas/ha-danfoss-ally`, category Integration:
   - Home Assistant 2026.11 or later: in the built-in **Marketplace**, with "Add from link";
   - older Home Assistant: HACS → ⋮ → Custom repositories.

   Install "Danfoss Ally (Cloud)", then restart Home Assistant.
4. **Add it**: Settings → Devices & services → Add integration → "Danfoss Ally (Cloud)", then "MQTT Companion".
   Keep the proposed prefixes unless you changed the base topic of a bridge.

### If something is missing

- **No device at all**: open the connectivity sensor of the bridge ("danfoss2mqtt bridge" or "zigbee2mqtt bridge").
  Off means that the bridge is stopped, uses another broker, or publishes on a prefix that is not in the
  integration's options. `danfoss2mqtt` also stays off until it has read the Danfoss cloud once.
- **The bridge runs, its devices are unavailable**: look at the Repairs notices in Settings, and at the sensor's
  `cloud_read` attribute. `stale` means that the Danfoss cloud has not answered for 30 minutes or more;
  `cloud_reason`, when the bridge gives it, says why.
- **`danfoss2mqtt` cannot sign in**: check the same e-mail and password in the Danfoss Ally app, and the country, then
  read the add-on's log.
- **Every head appears twice**: a direct-cloud entry still runs beside the Companion
  ([`docs/v2-cutover.md`](docs/v2-cutover.md)).
- **A window sensor is unknown**: that head does not detect an open window (detection switched off, or
  covered-radiator mode).
- Anything else: [report it](#reporting-a-problem-or-another-installation).

### Version numbers

From January 2027, versions follow the calendar, like Home Assistant: `2027.1.0` is the release of January 2027,
`2027.1.1` a fix of it. There is at most one release with new features a month. The number says when a version was
published, **not** which Home Assistant it needs: Home Assistant 2025.1 or later is enough (the oldest
one the tests run on) unless the notes say otherwise. A change that needs something from you is listed first in the release notes, under "Breaking changes".
Earlier versions keep their numbers (up to 2.x).

## Configuration

The setup wizard lets you choose between the two modes:

### Mode 1: MQTT Companion (v2.x, recommended)

Requires Home Assistant's MQTT integration (Mosquitto) and at least one bridge publishing
Zigbee2MQTT-format topics (`zigbee2mqtt` and/or `danfoss2mqtt`).

- **MQTT bridge prefixes**: comma-separated list of topic prefixes to subscribe to (default:
  `zigbee2mqtt, danfoss2mqtt`).
- **Virtual rooms & feeds**: group `zigbee2mqtt` heads with an optional `014G2480` room sensor;
  periodic external-sensor and load-balancing feeds are opt-in in the entry options
  ([`docs/z2m-cloud-parity.md`](docs/z2m-cloud-parity.md)).
- Do not keep a legacy direct-cloud entry enabled at the same time as a Companion entry for the
  same fleet — the integration raises a Repairs warning until the old entry is disabled
  ([`docs/v2-cutover.md`](docs/v2-cutover.md)).

### Mode 2: Direct Cloud (v1.4.x, frozen)

The configuration screen asks for:

- **Email / Password**: the Danfoss Ally app account.
- **Country**: the datacenter is derived from it (an advanced override stays available).

Nothing has to be captured from the app. The signing material the Tuya mobile API requires
(`sign_key`, `deviceId`, `chKey`) is derived by the integration itself — app-wide constants plus a
device id generated once for the entry — see
[`docs/install-material.md`](docs/install-material.md). An advanced checkbox, *Enter the
installation secrets manually*, keeps the former three-field entry as a fallback if a future app
version makes the built-in constants obsolete. The password and the session material
(`sid`/`ecode`) are **secrets**: they are never written to the logs or the diagnostics (see
`diagnostics.py`).

If the account later refuses the sign-in (password changed, installation secrets no longer valid),
Home Assistant shows a **Re-authenticate** prompt for the entry: enter the new password of the same
account, and the installation secrets only if they changed. The entry is updated and reloaded; there
is no need to delete and re-add it.

> **Coexistence with other path-1a clients.** The Tuya server keys a session on the `deviceId`
> request parameter, not on the account or the `chKey`. The integration therefore gives itself a
> **distinct, stable `deviceId`** of its own (same `sign_key`/`chKey`) so it
> keeps its own session and does not log out the Danfoss app or the MCP connector `danfoss-ally-mcp`
> (and vice-versa). This is on by default (option *Use a dedicated device id*); turn it off only to
> reproduce the legacy shared-session behaviour. Detail in
> [`docs/architecture.md`](docs/architecture.md) ("Tuya session and coexistence with the MCP
> connector").

## Ready-made automations (blueprints)

Nothing runs until you create an automation from one of them. Import: Settings > Automations & scenes > Blueprints >
Import blueprint, then paste the address of the file on GitHub. One automation per room.

| Blueprint | What it does | For |
|---|---|---|
| [`zigbee2mqtt_window_contact`](blueprints/automation/danfoss_ally_cloud/zigbee2mqtt_window_contact.yaml) | Tells the heads that a window or door contact is open, then closed | Heads on Zigbee2MQTT |
| [`zigbee2mqtt_room_sensor`](blueprints/automation/danfoss_ally_cloud/zigbee2mqtt_room_sensor.yaml) | Sends the heads the temperature of any Home Assistant sensor | Heads on Zigbee2MQTT |
| [`external_room_sensor_feed`](blueprints/automation/danfoss_ally_cloud/external_room_sensor_feed.yaml) | The same, through the local tunnel's trial setting ([procedure](docs/first-write-procedure.md)) | Heads on a Danfoss gateway, direct-cloud mode |

The two Zigbee2MQTT ones are tested in a simulated Home Assistant, **not on a real head yet**: start with one room and
watch the heads. Use only one sender per head: not in a room where the room coordinator already feeds a sensor or
spreads open windows. A head in covered-radiator mode is reported to ignore an open window.

## Embedded frontend (dashboard cards and side panel)

The integration **ships its own Lovelace cards and sidebar panel**:

- **`danfoss-ally-schedule-card`** — a room's weekly schedule (read and administrator edit).
- **`danfoss-ally-room-card`** — a room at a glance (live temperature, mode, `±` setpoint adjustment via `climate.set_temperature`, comfort/setback chips, 7-day schedule strip, inline schedule editing, and per-head badges). Configured by a Danfoss Ally room (`room_id`) **or by a Home Assistant area** (`area_id`): then it also lists every `climate` entity of the area, whatever its integration (for example Danfoss heads paired directly to Zigbee2MQTT), with the battery, valve opening, window and heat demand of each head's device when present.
- **`danfoss-ally-panel`** — the **"Danfoss Ally"** sidebar panel, open to every user of Home Assistant:
  - **Building**: totals, a "To check" list of what is offline, and for each home its holiday, rooms, boiler relays and gateways. Each room and device has its own page; a room's page also has its history charts. An "Other areas" toggle adds the areas holding climate entities of other integrations.
  - **Balancing** and **Heating curve**: compare radiators or rooms, and see whether the water looks too hot or too cold. They read and advise; nothing is sent to the heating.
  - **Journal**: note the adjustments made by hand, and compare before and after.
  - **For administrators only**: change a room's setpoint and schedule, write in the journal, set up the analysis (temperature sensors, places), and, if the `danfoss2mqtt` bridge allows it, change the rooms linked to a relay or the room of a sensor.

Nothing more to install: after the installation and a restart, the cards appear directly in the
**card picker** ("Add card") and the panel appears in the Home Assistant sidebar.

![Danfoss Ally Schedule card](docs/images/schedule-card.png)

In **read mode**, `danfoss-ally-schedule-card` shows for the chosen room: its name, the **comfort**
and **setback** setpoints, the **seven-day grid** (comfort slots positioned over 24 h), the **head
states** (online, schedule active, inconsistent, mounting — icons and tooltips), a **"refresh"**
button and the **last-read date**. For an **administrator**, it also offers **schedule editing**
(add, drag/resize or delete comfort slots, direct keyboard/mobile time input, live R1 transition
counter `n / 6`, copy a day to other days, save modified days only, `WriteJob` tracking via
WebSocket, and **"back to schedule"** when a head was left in manual mode). Light / dark theme via
Home Assistant variables, keyboard-usable, `en` / `fr` texts.

How it works:

- the integration serves its frontend at URL `/danfoss_ally_cloud/frontend/` and declares the
  resource `…/danfoss-ally-cloud.js?v=<version>-<bundle hash>` for **storage-mode** dashboards (the default), as
  well as the `/danfoss-ally-cloud` custom panel — no manual step needed;
- the cards check their version on load and **offer to reload** the page when a new version has been
  installed.

### YAML-mode dashboard

In YAML mode, resources are not managed by the frontend: add it once by hand.

```yaml
# configuration.yaml (or the dashboard's resource file)
lovelace:
  mode: yaml
  resources:
    - url: /danfoss_ally_cloud/frontend/danfoss-ally-cloud.js
      type: module
```

Then, in a manual card:

```yaml
type: custom:danfoss-ally-schedule-card
room_id: "13000000" # the room's group_id
```

or for the full room card:

```yaml
type: custom:danfoss-ally-room-card
room_id: "13000000" # the room's group_id
```

or for every thermostat of a Home Assistant area (any integration; a Danfoss Ally room whose
room thermostat sits in the area keeps all of the above):

```yaml
type: custom:danfoss-ally-room-card
area_id: living_room # the area's id
```

On a climate entity of another integration the card reads the climate (current and target
temperature, `hvac_action`, availability) and the other entities of the same device, matched by
`device_class` first, then by key (Zigbee2MQTT names `battery`, `pi_heating_demand`,
`window_open_internal` / `window_open_external`, `heat_required`, `linkquality`, or this
integration's). Those climates are **read only** unless the card is configured with
`allow_foreign_writes: true` (a checkbox in the card editor); the card then offers
`climate.set_temperature` to administrators, within the entity's `min_temp` / `max_temp` and at
its `target_temp_step`. A Danfoss Ally head seen through another integration (`danfoss_ally`) is
never written by the card. The Danfoss Ally room of an area is found through this integration's
room thermostat, so give this integration's devices an area for the area view to show it.

### Developing the frontend

The TypeScript + Lit sources are in `frontend/`. The bundle **is versioned** in the repo
(`custom_components/danfoss_ally_cloud/frontend/danfoss-ally-cloud.js`) so HACS works from any branch
or tag. The **exact** build command (deterministic output, checked in CI):

```bash
npm --prefix frontend ci
npm --prefix frontend run build   # regenerates the versioned bundle
```

Other commands: `npm --prefix frontend test` (Vitest), `npm --prefix frontend run typecheck`, and
`npm --prefix frontend run demo` (demo page outside Home Assistant, synthetic test data, at
http://localhost:5173/demo/).

## MQTT publishing: what is published

`mqtt_mode` publishes the integration's state to **your own broker** (nothing to do with the Tuya
cloud MQTT channel below). Read-only: no command topic.

| Device | `discovery` | `zigbee2mqtt` |
|---|---|---|
| Thermostatic head | temperature, active setpoint, battery, valve opening, window; availability | same values under z2m property names, plus `running_state`; availability; listed in `bridge/devices` |
| Boiler relay | one binary sensor (on/off); availability | not published |
| Room sensor, gateway, anything else | not published | not published |

- **Boiler relays** are published in `discovery` mode only: the `zigbee2mqtt` device list describes
  thermostats to a z2m consumer, and a relay does not fit that description.
- **Room sensors** (Danfoss Ally™ Room Sensor, 014G2480) now get Home Assistant entities —
  temperature, humidity and battery, read from the cloud device list — but are **not published**
  over this MQTT-publishing bridge yet: the `zigbee2mqtt` device list describes thermostats, and a
  standalone sensor's publishing shape is not settled. The entities are available regardless.
- Topics: `<base>/<device id>` (state, JSON) and `<base>/<device id>/availability` in `discovery`
  mode; `<base>/<name>` and `<base>/<name>/availability` in `zigbee2mqtt` mode.

## App message center (alerts)

The messages the Danfoss Ally app shows in its message center (low battery, device added or
removed, firmware update, new login on the account) are read every 30 minutes, read only:

- `sensor.danfoss_ally_account_last_device_alert` — time of the latest **device alert** (low
  battery, offline…); attributes `last_alert`, `alert_count` and the 10 most recent `alerts`, with
  no identifier: the head is named by its Home Assistant name. Login and home messages (device
  added/removed, firmware update) are left out.
- Event `danfoss_ally_cloud_message`, fired once per **new device alert** (not for the backlog
  found at the very first start; alerts arriving while HA is down fire at the next start), with
  `device_id` (the HA device, when known), `msg_type`, `big_msg_type`, `title`, `message`, `time`.
  Build notifications from it; the integration creates none.

Format and route: `docs/message-center.md`.

## Head settings (child lock, window detection)

- **Head in a room**: the switch writes the setting on the **room**, so it applies to **every head
  of that room** (attributes `write_path: room`, `room_head_count`).
- **Isolated head** (in no room): the ordinary cloud route accepts the request but does not apply it
  (real-hardware validation, 2026-11-19). Window detection then goes through the local tunnel if
  `enable_local` is on and the head answers locally; otherwise the switch is **unavailable** rather
  than showing a state it cannot set.

## Devices and entities that are no longer provided

At each start the integration removes what it can no longer provide, so nothing lingers as a
"restored, unavailable" orphan:

- the device (and all its entities) of a head, relay or sensor that has **left the account**;
- the **preheat** switches when the local tunnel option (`enable_local`) is off — they only exist
  through the tunnel. If the tunnel is enabled but could not start, they are kept;
- the "Cloud MQTT link" sensor when the cloud-MQTT option is off.

A device is only removed when the integration is sure it is gone, and never in bulk:

- the cloud's device list must be **complete** (every home answered) and **the same as at the
  previous start** (same homes, same number of devices in each). Whenever it differs — first
  start, a home that did not answer, a shorter list — nothing is removed; the next start that
  shows the same picture again does it. A device that left is therefore cleaned up one restart
  later;
- at most **3 devices per start, or 5 % of the entry's devices** if that is more. Above that,
  nothing is removed and a warning in the log says so: delete them yourself from their device page
  if they really left the account.

Room and home devices are never removed automatically (their presence depends on reads that may
fail at start-up). A room that was dissolved can be deleted by hand from its device page: the
"Delete" action is offered for any device the integration no longer provides.

### Cloud-MQTT write path for isolated heads (experimental, off by default)

The Danfoss app writes an isolated head's settings by publishing the DP over Tuya cloud MQTT. The
integration can do the same, **gated behind the `enable_cloud_mqtt` option (off by default)**.

- **What it does**: when enabled, the integration opens one Tuya cloud MQTT connection from its own
  session (its own deviceId, so it coexists with the app and does not log it out) and lets an
  **isolated** head's **child-lock** switch write via MQTT instead of being unavailable, adds its
  **setpoint bounds** and its **comfort, setback and pause setpoints** as numbers, and gives its
  **window-detection** switch a fallback when the local tunnel is not available. A
  diagnostic **"Cloud MQTT link"** sensor shows whether the connection is up. Each write is confirmed
  by the gateway's reply (or a cloud re-read) with a timeout and a clear error — it never shows a
  value it did not confirm.
- **Scope**: child lock (DP 30), window detection (DP 116), upper and lower setpoint bounds (DP 18,
  DP 27), pause setpoint (DP 120), comfort setpoint (DP 118 + 16) and setback setpoint (DP 119),
  each validated on real hardware (2026-11-19 and 2026-11-20). An isolated head carries a new
  comfort or setback value into its own schedule; setting the comfort value outside a comfort
  period makes the head heat towards it for a few minutes before it returns to its schedule; the
  comfort write is refused for a head in manual, pause or holiday mode (not validated). Window
  detection keeps going through the local tunnel when it is available; cloud MQTT is its fallback.
  Other settings are added one at a time after their own supervised validation. Until then they
  are present in the code but **closed**: the options `cloud_mqtt_supervised_dps` (empty by
  default) and `cloud_mqtt_supervised_head` (none by default) open one, on that one test head
  only, for a first write done in person. Leave both empty in normal use.
- **Head settings through the local tunnel (not validated, closed)**: radiator covered, setpoint
  offset, regulation speed and valve exercise day / time can be written as Zigbee attributes
  through the local tunnel, as Zigbee2MQTT does. The options `local_supervised_settings` (empty by
  default) and `local_supervised_head` (none by default) open them on one test head only, for a
  first write done in person (`docs/first-write-procedure.md`). Leave both empty in normal use.
- **Requirement**: the path uses `paho-mqtt` (declared in `manifest.json` as `>=1.6.1,<3`, the MQTT client Home Assistant's own MQTT integration already ships — HA pins the exact version); Home Assistant installs it automatically. No manual step.
- **Unofficial and optional.** Nothing in the integration needs this channel: with the option off
  (the default) no connection to the Tuya broker is ever opened, and an isolated head's child lock
  is simply unavailable. It reproduces what the Danfoss app does and is not a documented or
  supported API; Danfoss or Tuya can change or close it without notice.
- **Risks for your account.** The channel keeps a **long-lived connection** to the Tuya MQTT broker
  from a client that is not the app, which is more visible than the spaced HTTP polling. It rides
  the same account session as the rest of the integration. The provider could react by refusing
  the connection, invalidating the session (the integration then signs in again) or restricting
  the account; none of this has been observed, but it cannot be ruled out. Use it knowingly, on an
  account you are entitled to use this way.
- **What limits the exposure.** One connection per config entry, from the integration's own session
  (the app and other clients are not logged out). Reconnection backs off exponentially from 5 s to
  5 min. Credentials are rebuilt from the current session before each reconnection. If the broker
  refuses them five times in a row the link **stops for good** until the integration is reloaded,
  rather than retrying forever. No credential, client id or device identifier is written to the
  log or the diagnostics.
- **Kill switch.** Turn `enable_cloud_mqtt` off: the entry reloads and the connection is closed.
  The "Cloud MQTT link" sensor (attribute `state`: `connecting`, `connected`, `refused`,
  `stopped`) and the `cloud_mqtt_link` block of the diagnostics show what the link is doing.
- **First write.** Expect to validate a first write of each setting on a test head yourself (see
  `docs/first-write-procedure.md`).

### Measuring what the Tuya cloud MQTT broker pushes (listen-only, off by default)

The option `cloud_mqtt_probe` opens the same connection in **listen-only** mode (nothing is sent to
the heads) and counts, per head and per DP, the reports the broker pushes. The aggregates are in the
entry's diagnostics, with no device identifier. It exists to decide whether those pushed reports
could later replace part of the polling; it is not needed for normal use. It opens a long-lived
connection on your account (same caveat as above) and closes itself after 48 h. How to run and read
it: `docs/cloud-mqtt-channel.md`.

## Reporting a problem, or another installation

Open an [installation report](https://github.com/aghulas/ha-danfoss-ally/issues/new?template=installation-report.yml),
in English or in French. Reports from installations that work are welcome too: the integration has
been verified on a single site so far, so other models, firmware versions and gateways are what it
lacks most.

The diagnostics file helps a lot (Settings → Devices & services → Danfoss Ally (Cloud) → ⋮ →
Download diagnostics). Account data, keys and device identifiers are removed from it, but the names
of your rooms and devices are not, and a device never renamed in Zigbee2MQTT has its Zigbee address
as its name: open the file before you attach it.

## Status

**In daily use on one real site**, with about 100 heads: some on Zigbee2MQTT, the others on Danfoss gateways through
`danfoss2mqtt`. Not verified elsewhere yet. The latest version is on the
[releases page](https://github.com/aghulas/ha-danfoss-ally/releases), the history in [`CHANGELOG.md`](CHANGELOG.md).

What the **MQTT Companion** mode gives, the only one that still gets new features:

- **Rooms**: one thermostat per room, comfort and setback setpoints, weekly schedule, holidays.
- **Heads**: temperature, battery, valve opening, heat demand, open window; child lock, window detection and setpoint
  bounds. A setting is available only while its bridge can really write it.
- **Room sensors and boiler relays**: their readings and state, and the rooms they belong to. This
  integration never switches a relay itself.
- **Side panel**: the whole building, one page per room and per device, a "To check" list, and tabs to compare
  radiators, read the heating curve and note manual adjustments. Those tabs only read and advise.
- **Repairs**: a relay offline for more than 30 minutes, a head fault, a head whose schedule or holiday differs from
  the cloud, a `danfoss2mqtt` bridge that has stopped or that the Danfoss cloud no longer answers.

Rooms made of Zigbee2MQTT heads get holidays and a shared heat demand from the `danfoss-room-coordinator`
[add-on](https://github.com/aghulas/danfoss2mqtt) ([`docs/z2m-cloud-parity.md`](docs/z2m-cloud-parity.md)).

Not tried on real hardware: Popp and Hive heads, Icon and Icon2 controllers, heads paired to ZHA. The **direct-cloud**
mode still works but is frozen. What comes next: [`docs/roadmap.md`](docs/roadmap.md).
