# Danfoss Ally (Cloud & MQTT Companion) — Home Assistant integration

An **unofficial** community integration for Danfoss Ally thermostatic heads, room sensors, and
boiler relays.

```
Danfoss Ally Gateway ──► danfoss2mqtt ───────────┐
                                                  ├──► Mosquitto ──► Danfoss Ally (HA Companion v2)
Zigbee Coordinator   ──► Zigbee2MQTT ──┬──────────┤
                                       ▼          │
                         danfoss-room-coordinator ┘
```

## Supported devices

| Device | Model | Support |
|---|---|---|
| Danfoss Ally Radiator Thermostat | `014G2461` | Full (via `danfoss2mqtt` or Zigbee2MQTT) |
| Danfoss Ally Room Sensor | `014G2480` | Full (temperature, humidity, battery, room link) |
| Danfoss Ally Boiler Relay | `014G2479` | Read-only in HA (driven by gateway or `danfoss-room-coordinator`) |
| Popp / Hive Radiator Thermostat | `701721` / `UK7004240` | Read-only via Zigbee2MQTT (untested on hardware) |
| Danfoss Icon / Icon2 | Floor heating | Read-only via Zigbee2MQTT, 1 device/room (untested on hardware) |

## Connection modes

1. **MQTT Companion (v2.x, recommended)** — connects solely to Home Assistant's Mosquitto broker and
   unifies devices from **Zigbee2MQTT** and/or **`danfoss2mqtt`**. Both bridges speak the same
   Zigbee2MQTT dialect ([`docs/architecture/companion-contract.md`](docs/architecture/companion-contract.md)), so heads can
   move between a Danfoss gateway and Zigbee2MQTT without reworking dashboards or automations.
2. **Direct Cloud (v1.4.x, frozen)** — connects directly from Home Assistant to the mobile app's
   cloud API (path 1a), with optional local Zigbee tunnel, Tuya cloud MQTT, and MQTT publishing.
   Kept for standalone installs; all new work goes into Bridge + Companion
   ([`docs/archive/v2-cutover.md`](docs/archive/v2-cutover.md)).

## Prerequisites & Installation

Requires **Home Assistant 2025.1 or later**.

1. **MQTT broker**: install the **Mosquitto broker** add-on and set up Home Assistant's **MQTT**
   integration. *(Skip steps 1–2 if using legacy Direct Cloud mode.)*
2. **Bridge(s)** — install either or both:
   - **Danfoss gateway devices**: [`danfoss2mqtt`](https://github.com/aghulas/danfoss2mqtt) add-on
     (uses your Danfoss Ally email, password, and country; `sign_key` and `ch_key` are built in).
   - **Zigbee coordinator devices**: [Zigbee2MQTT](https://www.zigbee2mqtt.io/) on the same broker,
     optionally paired with `danfoss-room-coordinator` for virtual rooms, holidays, and boiler relays.
3. **Install this integration**:
   - **Home Assistant 2026.11+**: **Marketplace → Add from link** →
     `https://github.com/aghulas/ha-danfoss-ally`.
   - **HACS**: **HACS → ⋮ → Custom repositories** → add
     `https://github.com/aghulas/ha-danfoss-ally` (category *Integration*) → install **Danfoss Ally
     (Cloud)**.
4. **Restart Home Assistant**, then go to **Settings → Devices & services → Add integration →
   Danfoss Ally (Cloud) → MQTT Companion**. Keep the default prefixes (`zigbee2mqtt, danfoss2mqtt`)
   unless customized.

## Configuration

- **MQTT Companion**: configure comma-separated bridge prefixes (`zigbee2mqtt, danfoss2mqtt`) and
  opt-in virtual rooms / feeds ([`z2m-parity.md`](https://github.com/aghulas/pydanfoss-cloud/blob/main/docs/z2m-parity.md)). Do not
  keep a Direct Cloud entry enabled for the same fleet ([`docs/archive/v2-cutover.md`](docs/archive/v2-cutover.md)).
- **Direct Cloud (frozen)**: requires Danfoss Ally email, password, and country. Signing material
  is built in ([`cloud-protocol.md`](https://github.com/aghulas/pydanfoss-cloud/blob/main/docs/cloud-protocol.md)) and a dedicated `deviceId`
  is generated per entry so it coexists with the mobile app and `danfoss-ally-mcp`
  ([`docs/architecture/overview.md`](docs/architecture/overview.md)).

## Entities

Depending on the device and active bridge capabilities, the integration creates:

| Platform | Entities created |
|---|---|
| `climate` | One thermostat per room (target temperature; the current mode is an attribute), plus one for each head that is in no room |
| `sensor` | Room & head temperature, humidity (`014G2480`), valve opening (`%`), battery (`%`), active setpoint, bridge heat demand; Direct Cloud only: head fault, last device alert |
| `binary_sensor` | Heat required, open window, boiler relay state, bridge connectivity (attributes `cloud_read`, `cloud_reason`); Direct Cloud only: mounting mode |
| `switch` | Child lock, open-window detection, preheat (when supported by channel) |
| `number` | Room comfort and setback setpoints, head min/max setpoint bounds; Direct Cloud with the cloud-MQTT option: comfort, setback and pause setpoints of a head that is in no room |
| `select` | Room mode: schedule / manual / pause (`danfoss-room-coordinator` rooms) |

Read-only or unsupported settings are marked unavailable rather than showing optimistic state.

- For a head in a room on a Danfoss gateway, child lock, window detection and the maximum setpoint
  are written on the room: **every head of that room** changes.
- Valve exercise day and time, regulation speed, setpoint offset, mounting orientation and display
  direction exist only during a supervised trial on one chosen head, in Direct Cloud mode
  ([procedure](docs/guides/first-write.md)).

## Lovelace cards & sidebar panel

The integration bundles custom frontend cards and the **Danfoss Ally** sidebar panel (no extra
HACS frontend install needed). Cards check their version on load and prompt to reload after updates.

- **`danfoss-ally-room-card`** — room overview with live temperature, mode, `±` setpoint control,
  comfort/setback chips, 7-day schedule strip, inline schedule editing, and per-head badges.
  Supports Danfoss rooms (`room_id`) or any Home Assistant area (`area_id`, listing all `climate`
  entities in that area; foreign thermostats are read-only unless `allow_foreign_writes: true`).
- **`danfoss-ally-schedule-card`** — focused 7-day weekly schedule viewer and administrator editor
  (drag/resize slots, live R1 `n / 6` transition counter, day copy, WebSocket `WriteJob` tracking,
  and *back to schedule* recovery).
- **`danfoss-ally-panel`** — sidebar panel with **Building** (fleet overview, *"To check"* list,
  homes, holidays, rooms, relays, gateways, history charts), **Balancing**, **Heating curve**
  (read-only diagnostics), and **Journal** tabs.

| Room card (`danfoss-ally-room-card`) | Schedule card (`danfoss-ally-schedule-card`) |
| :---: | :---: |
| ![Danfoss Ally Room card](docs/images/room-card.png) | ![Danfoss Ally Schedule card](docs/images/schedule-card.png) |

| Building overview | Balancing | Heating curve |
| :---: | :---: | :---: |
| ![Danfoss Ally Panel — Building](docs/images/panel-building.png) | ![Danfoss Ally Panel — Balancing](docs/images/panel-balancing.png) | ![Danfoss Ally Panel — Heating curve](docs/images/panel-heating-curve.png) |

### YAML-mode dashboards

Add the resource once in `configuration.yaml`:

```yaml
lovelace:
  mode: yaml
  resources:
    - url: /danfoss_ally_cloud/frontend/danfoss-ally-cloud.js
      type: module
```

Card examples:

```yaml
type: custom:danfoss-ally-room-card
room_id: "13000000"   # or area_id: living_room
```

```yaml
type: custom:danfoss-ally-schedule-card
room_id: "13000000"
```

## Actions (Services)

The integration exposes `danfoss_ally_cloud.*` actions for automations and scripts:
- **Rooms & devices**: `get_rooms`, `get_room`, `get_relays`, `get_overview`; *Direct Cloud only*:
  `create_room`, `rename_room`, `delete_room`, `attach_heads`, `detach_heads`, `set_relay_room`,
  `disconnect_head` (see the warning below)
- **Schedules & overrides**: `get_schedule`, `set_schedule`, `copy_schedule`, `restore_schedule`,
  `get_write_job`; *Direct Cloud with the local tunnel enabled*: `set_override`, `clear_override`,
  `set_window_detection`, `set_descaling`
- **Vacations**: `get_holiday`; *Direct Cloud only, off by default (option "Enable vacation
  writes")*: `set_vacation`, `set_vacation_at_home`, `cancel_vacation`, `end_vacation`. In Companion
  mode, use `companion_set_holiday` / `companion_cancel_holiday` (coordinator rooms) or the Danfoss
  app.
- **Companion coordinator**: `companion_set_room`, `companion_delete_room`, `companion_sync_rooms`,
  `companion_set_room_comfort_setback`, `companion_set_room_settings`, `companion_set_room_mode`,
  `companion_set_holiday`, `companion_cancel_holiday`

> **`disconnect_head` is destructive**: the device leaves the Zigbee network and the account, and
> pairing it again needs someone on site (`wipe_data: true` also loses its identity for good). It is
> off by default (option "Enable device unbind"), needs `confirm: true` and an administrator's own
> call: an automation without a user is refused.

## Blueprints

Import via **Settings → Automations & scenes → Blueprints → Import blueprint** (one automation per
room; do not combine with `danfoss-room-coordinator` feeds in the same room):

| Blueprint | Purpose | Target |
|---|---|---|
| [`zigbee2mqtt_window_contact`](blueprints/automation/danfoss_ally_cloud/zigbee2mqtt_window_contact.yaml) | Propagates window/door contact open & close to heads | Zigbee2MQTT heads |
| [`zigbee2mqtt_room_sensor`](blueprints/automation/danfoss_ally_cloud/zigbee2mqtt_room_sensor.yaml) | Feeds an external HA temperature sensor to heads | Zigbee2MQTT heads |
| [`external_room_sensor_feed`](blueprints/automation/danfoss_ally_cloud/external_room_sensor_feed.yaml) | Same via local tunnel trial ([procedure](docs/guides/first-write.md)) | Direct Cloud gateway heads |

The two Zigbee2MQTT blueprints have **not been tried on a real head yet**: start with one room and
watch the heads. Use only one sender per head (room coordinator, this integration's room-sensor
feed, or a blueprint). A head in covered-radiator mode is reported to ignore an open window.

## Diagnostics, Repairs & Troubleshooting

- **Repairs**: Home Assistant raises Repairs issues for offline relays (> 30 min), head faults,
  schedule/holiday drift vs. cloud, or a stopped/unreachable `danfoss2mqtt` bridge.
- **No devices appear**: check the bridge connectivity sensor (`danfoss2mqtt bridge` /
  `zigbee2mqtt bridge`). Off means the bridge is stopped, on another broker, or using another prefix.
  `danfoss2mqtt` also stays off until it has read the Danfoss cloud once: check the e-mail, password
  and country, then Repairs and the add-on's log.
- **Devices unavailable while bridge runs**: check `cloud_read` / `cloud_reason` on the bridge
  sensor (`stale` = no cloud reply for ≥ 30 min).
- **Duplicate heads**: disable any legacy Direct Cloud entry running beside Companion.
- **Window sensor is `unknown`**: window detection is off or the head is in covered-radiator mode.
- **Diagnostics**: **Settings → Devices & services → Danfoss Ally (Cloud) → ⋮ → Download
  diagnostics** (credentials and IDs are redacted; review room/device names before sharing).

## Disclaimer, Versioning & Support

An independent project, **not affiliated with Danfoss or Tuya**. The cloud API used by
`danfoss2mqtt` and Direct Cloud mode is undocumented and may change or break at any time.

The optional Tuya cloud MQTT channel (off by default) keeps a long-lived connection open on your
account from a client that is not the app. The provider could refuse it, invalidate the session or
restrict the account; this has not been observed but cannot be ruled out. To close it, turn off
`enable_cloud_mqtt` (Direct Cloud), or `cloud_mqtt_listen` and `head_settings_writes`
(`danfoss2mqtt`).

From January 2027, releases use calendar versioning (`YYYY.M.PATCH`, e.g. `2027.1.2`). The version
indicates the release date, **not** the minimum Home Assistant version (HA 2025.1+ remains
supported unless noted under *Breaking changes*).

- **Frontend development**: `npm --prefix frontend ci && npm --prefix frontend run build`
  (`test`, `typecheck`, `demo` scripts also in `frontend/package.json`).
- **Status**: in daily production use on a ~100-head mixed site (`CHANGELOG.md`,
  [`docs/roadmap.md`](docs/roadmap.md)).
- **Issues**: [open an installation report](https://github.com/aghulas/ha-danfoss-ally/issues/new?template=installation-report.yml).
