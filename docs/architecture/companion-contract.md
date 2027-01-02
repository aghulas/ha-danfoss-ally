# v2.x Architecture & Companion MQTT Contract

> **Baseline policy (2026-11-22):** `1.4.x` is the **frozen 1.x release line** (direct cloud HTTP +
> cloud MQTT + local Zigbee tunnel inside the Home Assistant integration). All architectural work for
> **v2.x** follows the **Bridge + Companion** split defined in this document, modeled on the
> `ebusd` ↔ Mosquitto ↔ `ha-weishaupt` architecture and unified with **Zigbee2MQTT**.

---

## 1. Architectural Vision

In v2.x, Home Assistant no longer speaks Tuya HTTP, Tuya cloud MQTT, or `tinytuya` LAN sockets
directly. Instead, two bridges publish to and listen on the local **Home Assistant Mosquitto MQTT
broker** using the **same Zigbee2MQTT device dialect**, and a single **Danfoss Companion**
integration (`ha-danfoss-ally` v2) connects solely to Mosquitto:

```
  [Heads & sensors on Sonoff PoE]           [Heads, sensors & relays on Danfoss Gateways]
               │                                                   │
               ▼                                                   ▼
        ┌──────────────┐                                   ┌───────────────┐
        │ zigbee2mqtt  │                                   │ danfoss2mqtt  │
        └──────┬───────┘                                   └───────┬───────┘
               │  zigbee2mqtt/bridge/devices                       │  danfoss2mqtt/bridge/devices
               │  zigbee2mqtt/<name> (+ /set)                      │  danfoss2mqtt/<name> (+ /set)
               │                                                   │  danfoss2mqtt/bridge/rooms
               └───────────────────────┐   ┌───────────────────────┘
                                       ▼   ▼
                           ╔═══════════════════════════╗
                           ║   Mosquitto Broker (HA)   ║
                           ╚═════════════╦═════════════╝
                                         ║
                                         ▼
                     ┌───────────────────────────────────────┐
                     │     Danfoss Companion (HA v2.x)       │
                     │  • Subscribes to configured prefixes  │
                     │    (default: zigbee2mqtt, danfoss2mqtt│
                     │  • Unified DanfossDevice model        │
                     │  • Rooms (native Danfoss or virtual)  │
                     │  • Weekly schedules & holidays        │
                     │  • Room sensor 014G2480 -> heads sync │
                     │  • Boiler demand -> relay / Weishaupt │
                     └───────────────────────────────────────┘
```

### Design Invariants Carried Over from v1.x

1. **Zero optimistic state:** `<prefix>/<friendly_name>` state topics are only updated after the
   underlying channel confirms the write (gateway echo, tunnel read-back, or verified HTTP route).
2. **Hardware-proven routing (R1–R7):** `danfoss2mqtt` enforces the exact same routing and safety
   gates (`docs/archive/interface-contract.md`, `pydanfoss-cloud/docs/cloud-mqtt-channel.md`) as `1.4.x`.
3. **Seamless migration between bridges:** moving a radiator head (`014G2461`) or room sensor
   (`014G2480`) from a Danfoss Ally gateway (`danfoss2mqtt`) to a Zigbee2MQTT coordinator
   (`zigbee2mqtt`) requires zero UI or automation rework in the Companion.

---

## 2. Per-Device MQTT Contract (Zigbee2MQTT Dialect)

Every bridge prefix `<prefix>` (e.g. `zigbee2mqtt` or `danfoss2mqtt`) exposes:

| Topic | Retain | Direction | Payload |
|---|---|---|---|
| `<prefix>/bridge/state` | yes | Bridge → Companion | `"online"` or `"offline"` (or `{"state": "online"}`) |
| `<prefix>/bridge/devices` | yes | Bridge → Companion | JSON array of device descriptors (§2.1) |
| `<prefix>/<friendly_name>/availability` | yes | Bridge → Companion | `"online"` or `"offline"` (or `{"state": "online"}`) |
| `<prefix>/<friendly_name>` | yes | Bridge → Companion | JSON state object with Z2M property names (§2.2) |
| `<prefix>/<friendly_name>/set` | no | Companion → Bridge | JSON command object with Z2M property names (§2.3) |
| `<prefix>/bridge/cloud` | yes | Bridge → Companion | `danfoss2mqtt` only, optional: how its reads of the cloud go (§2.0) |

### 2.0 When the cloud bridge reads badly (`danfoss2mqtt`, `pydanfoss-cloud` 0.23.0)

`bridge/state` says that the bridge runs, not that the cloud answers it. From 0.23.0:

- **`bridge/state` waits for the first read** before it says `online`: until then, the states retained on
  the broker are those of an earlier run. An incomplete first list is read again twice before it is used.
- **A device neither read nor heard for 30 minutes** (or three polls if that is longer) is published
  `offline` on its `availability`: its last values are no longer shown as current. A head that still
  reports on cloud MQTT stays `online`. The next good read brings everything back.
- **An incomplete device list removes nothing.** When a home gives no list, its devices stay in
  `bridge/devices` with their last values, then go `offline` after the same delay. When a home answers
  with an empty list, its devices are dropped after three such reads. No home answering counts as a
  failed read.
- **After a setpoint command**, the heads of the room are read again one by one until the cloud shows it.
  Only a value read back is published; a head that never shows it keeps the list's.
- **`bridge/rooms` follows what the heads push** (mode, active setpoint, heating), not the list alone.
- **`bridge/cloud`**, sent after each poll and when the push link changes state:

  ```json
  {"schema": 1, "reason": null,
   "read": {"state": "ok", "last_success": 1790000000, "failures": 0, "devices_kept": 0, "stale_after_s": 1800},
   "push": {"state": "connected", "last_message": 1790000000}}
  ```

  `read.state`: `starting` (nothing read yet), `ok`, `degraded` (last read failed or incomplete), `stale`
  (no good read for `stale_after_s`). `push.state`: `off`, `waiting` (no link yet, tried again),
  `connecting`, `connected`, `refused` (tried again after 15 minutes, then up to an hour), `stopped`.

  `reason` (bridge versions after `pydanfoss-cloud` 0.25.0; absent before): `null` when the reads work, else `cloud`
  (server error, flood limit, bad answer), `network` or `login_refused`. Any other word is ignored.

The Companion shows `cloud_read`, `cloud_reason`, `cloud_push` and `devices_kept` as attributes of the bridge's
connectivity sensor, and the whole document in the diagnostics. It raises two Repairs issues, never both at once for a
bridge, and both clear by themselves:

- **`cloud_bridge_stopped`**: the bridge has been `offline` for 5 minutes since Home Assistant first saw it so. Only for
  a prefix known by its `danfoss2mqtt` devices or its `bridge/cloud`. A bridge that runs but has read nothing since it
  started (`last_success` null, failures counted, heard within `stale_after_s`) is `offline` too, and is not "stopped".
- **`danfoss_cloud_silent` / `danfoss_cloud_network` / `danfoss_cloud_login_refused`** (one issue, the text follows
  `reason`): `read.state` has been `stale` for a minute while the bridge runs. It stands until a read works.

While `read.state` is `stale`, the state of a relay is unknown: no `relay_offline` issue is raised or cleared.
An older bridge publishes no `bridge/cloud`: the attributes and the cloud issue are then absent.

### 2.1 Device Descriptor (`<prefix>/bridge/devices`)

The Companion takes a device entry from `<prefix>/bridge/devices` when its `danfoss` block states a
`category` (`danfoss2mqtt`), or when its `definition.model` (`model_id` without a definition) is in
the known model table:

| Category | Zigbee2MQTT `model` / `model_id` | Tuya `product_id` (`danfoss2mqtt`) | Normalized `category` |
|---|---|---|---|
| Radiator thermostat | `014G2461` / `014G2463` | `03wvrwpv` | `"head"` |
| Radiator thermostat sold by Popp or Hive (**read only**) | `701721` / `UK7004240` | none | `"head"` |
| Room temperature & humidity sensor | `014G2480` | `mxzo5rhf` | `"sensor"` |
| Boiler relay | `014G2479` / `014G2400` (alias) / `Ally Boiler Relay` | `ypieax1h` | `"relay"` |

**Any other Danfoss model is ignored** (`pydanfoss-cloud` 0.19.2), like a device of another brand: the
vendor alone is not enough. Before, the category was guessed from the description, a head by default:
Icon floor heating controllers and the Zigbee repeater passed for writable heads, Icon2 for a room
sensor. An Ally head that Zigbee2MQTT has no definition for yet, or that a user's converter names
differently, is still known by its own Zigbee model (`eTRV0100`, `eTRV0101`, `eTRV0103`) with Danfoss
as its maker.

**White-label heads (Popp `701721`, Hive `UK7004240`).** Zigbee2MQTT drives them with the code of the
Danfoss head, and other users report the same hardware; we own none, so no write is verified on them.
They are shown with their brand and their readings, and nothing is ever sent to them: the head
thermostat refuses a setpoint (`write_path: none`), no switch or bound is created, a Companion room
cannot take them (`companion_set_room` refuses, and a room that already holds one refuses its setpoint
and its schedule, and gets no load mean), and the room coordinator leaves them out. Set them in
Zigbee2MQTT. A Hive head names Danfoss as its maker: while Zigbee2MQTT has no definition for it
(unfinished interview), its Zigbee model (`TRV001`, `TRV003`) already makes it read only. Opening
writes needs one supervised write read back by an owner.

**Floor heating (Icon, Icon2).** Ignored by this table, and read apart since `pydanfoss-cloud` 0.20.0,
read only and never in the fleet (§2.5).

When `danfoss2mqtt` publishes `bridge/devices`, it includes a `"danfoss"` metadata block on each
entry (`{"dev_id": dev.id, "product_id": dev.product_id, "mesh_id": dev.mesh_id, "category": dev.category}`)
so the Companion keeps the cloud `devId` when available, while falling back to `ieee_address` for
pure `zigbee2mqtt` devices.

Since `pydanfoss-cloud` 0.12.0, a head's `danfoss` block also carries `room_id`: the head's Tuya
room id (from the cloud's device → room map, last known value kept; absent when unknown), the same
id space as the relay rooms on `bridge/relays` (§3). It is read only, and used by the
`danfoss-room-coordinator` add-on's boiler relay shadow mode (`bridge/relay_shadow`) so that isolated heads (in no schedule group) count
for their room; the Companion uses it to tell which heads a boiler relay's linked rooms hold
(heating circuits, `docs/archive/interface-contract.md` §3.7).

**Firmware (`software_build_id`, `date_code`).** Since `pydanfoss-cloud` 0.13.0 (firmware
tracking on, its default), each head, sensor and relay entry of `danfoss2mqtt/bridge/devices`
carries Zigbee2MQTT's own top-level fields: `software_build_id` = the device's ZigBee firmware
version as the cloud lists it (`moduleMap.zigbee.verSw` of `smartlife.m.device.sub.list`, e.g.
`"0.2.2"` on a head) and `date_code` = `""` (not known on this path). Both are present only once the
bridge has read the version (absent before the first firmware pass, with tracking off, and on an
older bridge), never a placeholder. Z2M entries carry the same fields with Z2M's own values, so the
codec (`z2m_contract.decode_z2m_descriptor` → `DanfossDevice.software_build_id`) reads both sources
the same way and the Companion fills `sw_version` from it (firmware plan C1). Gateways are not
`bridge/devices` entries: they are on `bridge/gateways` (§3).

### 2.2 Per-Device State Properties (`<prefix>/<friendly_name>`)

Both bridges use the canonical Zigbee2MQTT property names established in
`docs/archive/zigbee2mqtt-alignment.md`:

#### Radiator Thermostat (`category == "head"`)

| Z2M Property | Type / Values | `DanfossDevice` field |
|---|---|---|
| `local_temperature` | `float` (°C) | `temperature` |
| `occupied_heating_setpoint` | `float` (°C, 5.0–35.0) | `setpoint` |
| `pi_heating_demand` | `float` (0–100 %) | `valve_opening` |
| `running_state` | `"heat"` \| `"idle"` | `heating` (`True` → `"heat"`, `False` → `"idle"`) |
| `preheat_status` | `bool` | `preheating`, from `danfoss2mqtt` only (after `pydanfoss-cloud` 0.25.0). Ignored on a Zigbee2MQTT head: no report is configured for it there, so an old `true` could stay |
| `system_mode` | `"heat"` | always `"heat"` |
| `battery` | `float` (0–100 %) | `battery` |
| `window_open_internal` / `window_open` | `bool` or Z2M 5-state enum | `window_open`; the text of `window_open_internal` is kept too: with detection off, only `external_open` still counts as open (`danfoss2mqtt` publishes it once the head has pushed it) |
| `window_open_feature` | `bool` | `window_detection` |
| `radiator_covered` | `bool` | `radiator_covered` (`danfoss2mqtt`: always from `pydanfoss-cloud` 0.24.0; before, only once the head had reported it) |
| `keypad_lockout` | `"lock"` \| `"unlock"` (or `bool`) | `child_lock` |
| `max_heat_setpoint_limit` | `float` (°C) | `max_setpoint` |
| `min_heat_setpoint_limit` | `float` (°C) | `min_setpoint` |
| `heat_required` | `bool` | `heat_request` |
| `mounted_mode_active` | `bool` | `mounting` |
| `programming_operation_mode` | `"setpoint"` \| `"schedule"` \| `"schedule_with_preheat"` \| `"eco"` | `schedule_active` + `preheat` |
| `viewing_direction` | `bool` | `viewing_direction` |
| `thermostat_orientation` | `bool` (`True` = vertical, `False` = horizontal) | `orientation` |

`danfoss2mqtt` also includes an optional `"danfoss"` extension object in the state JSON for
cloud-only fields that have no native Z2M equivalent (`setpoints` dict `{comfort, setback, pause}`,
`mode`, `faults`, `inconsistent`).

From `pydanfoss-cloud` 0.24.0, `danfoss2mqtt` publishes `"idle"` for a head whose cloud state says `Heat`
while everything else contradicts it: covered-radiator mode with no external temperature, no preheat, valve at
0 %, no heat demand, room at least 3 °C above its setpoint. Seen on real hardware on 2026-12-30.

#### Room Sensor (`category == "sensor"`, `014G2480`)

| Z2M Property | Type | `DanfossDevice` field |
|---|---|---|
| `temperature` | `float` (°C) | `temperature` |
| `humidity` | `float` (% RH) | `humidity` |
| `battery` | `float` (0–100 %) | `battery` |

#### Boiler Relay (`category == "relay"`)

| Z2M Property | Type | `DanfossDevice` field |
|---|---|---|
| `state` / `relay_on` | `"ON"` \| `"OFF"` (or `bool`) | `relay_on` |

### 2.3 Per-Device Command Topic (`<prefix>/<friendly_name>/set`)

The Companion issues device-level writes by publishing a JSON object to `<prefix>/<friendly_name>/set`:

| High-level Companion Action | `<prefix>/<friendly_name>/set` JSON |
|---|---|
| Target setpoint (`setpoint`) | `{"occupied_heating_setpoint": 21.0}` |
| Upper bound (`max_setpoint`) | `{"max_heat_setpoint_limit": 28.0}` |
| Lower bound (`min_setpoint`) | `{"min_heat_setpoint_limit": 16.0}` |
| Child lock (`child_lock`) | `{"keypad_lockout": "lock"}` or `{"keypad_lockout": "unlock"}` |
| Open-window detection (`window_detection`) | `{"window_open_feature": true}` |
| Preheat (`preheat`, when schedule active) | `{"programming_operation_mode": "schedule_with_preheat"}` or `"schedule"` |
| External room sensor temperature (`external_sensor_temp`) | `{"external_measured_room_sensor": 2050}` (hundredths of °C; `-8000` disables) |
| External window state (`window_open_external`) | `{"window_open_external": true}` |
| Room load mean (`load_room_mean`) | `{"load_room_mean": 35}` |
| Weekly schedule day (`weekly_schedule`) | `{"weekly_schedule": {"dayofweek": 1, "num_of_transitions": 3, "transitions": [...]}}` |
| Relay room linkage (`link_relay_room`, relay only, §3) | `{"room_link": {"room_id": "71", "linked": true}}` |
| Sensor's Danfoss room (`set_sensor_room`, cloud room sensor only, §3) | `{"sensor_room": {"room_id": "71"}}` or `{"sensor_room": {"room_id": null}}` |

### 2.4 Direct-cloud-only write paths are not part of the Companion (by design)

A Companion entry is **channel-free** (Design Invariant §1): it speaks only to the bridges over
Mosquitto and writes exclusively through the `<prefix>/<name>/set` and `<prefix>/bridge/request/*`
topics. It deliberately does **not** own the direct-cloud / local-tunnel / Tuya-cloud-MQTT
machinery of the frozen `1.4.x` line. In `__init__.py async_setup_entry`, an MQTT-companion entry
`return`s from `_async_setup_companion_entry` **before** the direct-cloud branch that installs the
local-tunnel coordinator (`_async_setup_local_and_keys`), the dedicated cloud-MQTT link
(`_async_setup_mqtt_link`) and the supervised trials (`_supervised_trial` / `_local_trial`). So a
Companion store holds **no `DATA_LOCAL`, no `DATA_MQTT_LINK`, no `DATA_CLOUD_MQTT`, and no
supervised-trial keys**.

Consequently these entities exist on **no** companion head — each platform already self-gates on the
absent store keys, so they are **absent rather than lying**:

| Not exposed on a Companion | Gate (direct-cloud only) | Why it belongs to the direct-cloud entry |
|---|---|---|
| Preheat switch (`DanfossPreheat`, Zigbee `0x0025`) | `switch.py`: `if local is not None` | Proven lever is the local tunnel; the cloud DP 1 route is a closed candidate (`pydanfoss-cloud/docs/preheat.md`) |
| Local-tunnel setting switches (radiator covered, external window, load balancing, adaptation run) | `switch.py`: `DATA_LOCAL` | Tunnel-only supervised writes |
| Valve-exercise-day select, orientation select (DP 133) | `select.py`: `DATA_LOCAL` / `DATA_MQTT_LINK` | Local-tunnel / cloud-MQTT candidates |
| Viewing-direction switch (DP 101) | `switch.py`: `trial_dp_armed` + `DATA_MQTT_LINK` | Cloud-MQTT candidate |
| Cloud-MQTT head bounds / setpoints numbers, cloud-MQTT child-lock/window writes | `number.py` / `switch.py`: `DATA_CLOUD_MQTT` + `DATA_MQTT_LINK` | Dedicated Tuya cloud-MQTT link |
| Local setpoint-offset / regulation-speed numbers | `number.py`: `DATA_LOCAL` | Tunnel-only |
| `cloud_mqtt_link` connectivity sensor, cloud-MQTT coverage/probe | `binary_sensor.py` / diagnostics: `DATA_MQTT_LINK` | Dedicated cloud-MQTT link |
| MQTT re-publishing (`mqtt_publisher`: discovery / zigbee2mqtt) | not wired in companion setup | The Companion consumes the Z2M dialect; re-publishing is the bridges' job |

The companion-routed writes **are** present (setpoint, max/min bounds, `child_lock`,
`window_detection` via `mqtt_companion`, plus rooms / schedules / holidays via
`bridge/request`). Where a head's preheat is reachable over a bridge at all it is driven by the
`programming_operation_mode` command (§2.3), handled by the bridge that owns the head; the
autonomous `danfoss2mqtt` cloud bridge declines it for an isolated head today
(`pydanfoss-cloud/docs/z2m-parity.md`). `danfoss2mqtt` heads also carry no `mesh_id`, which independently
rules out every tunnel/cloud-MQTT path.

**A supervised DP 1 / DP 101 / DP 133 trial, a local-tunnel setting trial, preheat, head-unbind or
the cloud-MQTT link can therefore only be armed from a direct-cloud (`1.4.x`-style) entry** on a
head that entry reaches through its own tunnel / dedicated cloud-MQTT link — never through the
Companion. The config-entry diagnostics carry a `preheat` block (`companion_mode`, `switch_exposed`,
`reason`) so at least the preheat absence is explicit at runtime.

Because none of the direct-cloud options (`enable_local`, `enable_cloud_mqtt`,
`cloud_mqtt_supervised_dps` / `_head`, `local_supervised_settings` / `_head`, `cloud_mqtt_probe`,
`enable_vacation_write`, `enable_head_unbind`, the `mqtt_publisher` settings) do anything on a
Companion entry, the **options flow is mode-aware**: a Companion entry's options show only its
subscribed bridge prefixes (`CONF_MQTT_PREFIXES`), not the inert direct-cloud toggles. Editing them
reloads the entry. This keeps the UI honest — an option that does nothing is not shown.

### 2.5 Danfoss Icon / Icon2 floor heating (read only, but for a closed setpoint trial)

Zigbee2MQTT publishes a whole Icon controller as ONE device: up to 15 rooms (endpoints 1 to 15) in one
state message, each property suffixed with its room. The Companion reads it with
`pydanfoss_cloud.icon` and shows one Home Assistant device per room.

| Z2M property (`n` = room) | Icon | Icon2 | Entity |
|---|---|---|---|
| `local_temperature` | `_l<n>` | `_<n>` | temperature |
| `occupied_heating_setpoint` | `_l<n>` | `_<n>` | active setpoint (diagnostic) |
| `output_status` | `_l<n>` | `_<n>` | floor heating: `heating`, `cooling`, `idle` |
| `battery` | `_l<n>` | `_<n>` | battery |
| `temperature` | none | `_<n>` | floor temperature (-327.68 = no floor sensor: no entity) |
| `humidity` | none | `_<n>` | humidity |
| `room_status_code` | `_l<n>` | `_<n>` | problem, with the code in `status` |
| `system_status_water` | `_l16` | `_232` | turns `heating` into `cooling` when cold water flows |

- **Seen by nothing else, and never written by default.** These devices live in a table of their own
  (`MqttCompanionCoordinator.icons`), not in `data` or `device_route`: the general write path cannot address
  them, and no Companion room, room coordinator, boiler relay demand, balancing figure or repair takes them
  into account.
- **No thermostat entity.** Zigbee2MQTT's own discovery already creates one per room. On an Icon2, setting a
  value for a room from Zigbee2MQTT's page (`No converter available for 'occupied_heating_setpoint_1'`) needs
  Zigbee2MQTT 2.14.3 or later.
- **Setpoint trial, closed by default** (option `companion_icon_trial_room`, one room; shown only when an Icon is
  there). It adds a "Setpoint (trial)" number to that room and nothing to the others
  (`companion_icon_write.py`): `<prefix>/<friendly_name>/<n>/set` with `{"occupied_heating_setpoint": 21.5}`,
  then the same topic with `/get`. Refused: a value outside 5 to 35 °C or the room's own limits, or not a
  multiple of 0.5; a room that is offline, lost, cooling, or whose setpoint is not known in °C. Procedure:
  `docs/guides/first-write.md`, Icon sheet.
- **No ghost rooms.** Zigbee2MQTT lists 15 rooms for any Icon2. An entity is created only for a reading heard
  at least once, in a room whose endpoint the controller declares.
- **Names.** The controller does not give the rooms' names: devices are called `<friendly_name> <n>`, to be
  renamed in Home Assistant.
- **Availability.** Unavailable when the bridge or the controller is offline, or when the room is no longer
  declared. When the controller has lost a thermostat (`missing_rt`), Zigbee2MQTT repeats the last values:
  the readings become unavailable and only the problem sensor stays.

**What is known.** We own no Icon. The suffixes, temperatures, setpoints, output, battery and the
"no floor sensor" value come from messages published by owners (one Icon, two Icon2 controllers, one Icon2
thermostat on its own). Fault codes, a lost thermostat, cooling and a real floor temperature come from
Danfoss's document and Zigbee2MQTT's code only: a report from an owner is welcome.

---

## 3. Fleet & Room Extension Topics

While `zigbee2mqtt` manages individual Zigbee devices, a Danfoss heating system is operated by
**Room**. In v2.x, rooms come from two sources that the Companion merges seamlessly:

1. **Native Danfoss rooms** published by `danfoss2mqtt` on:
   - `danfoss2mqtt/bridge/rooms` (`retain`): list of room objects (`group_id`, `name`, `home_id`,
     `members`, `temperature`, `humidity`, `setpoint`, `setpoints`, `mode`, `heating`, `schedule`,
     `sensor`, and `preheating` after `pydanfoss-cloud` 0.25.0: `true` when one online head both heats and preheats).
     A room coordinator also publishes `home_name` (or `null`): the name of the room's home, used when
     the account does not name it.
     `sensor` is the device id of the room sensor (`014G2480`) in that room, or `null`. The bridge
     sets it only from a proven link: the account's device -> Tuya room map
     (`m.life.my.group.device.sort.list` v2.1, the route the Danfoss app uses to place a device
     in a room; each device's `roomId`, `-1` = in no room; validated on real hardware
     2026-11-28). A group's Tuya room is the single `roomId` shared by all its member heads that
     carry one (heads in different rooms: no room); its `sensor` is the one sensor with that
     `roomId` (none, or two or more: `null`). Never a name match. The map is re-read at most once
     an hour (one request per home); a failed read keeps the last one. The Companion places the
     sensor in that room in the side panel (`CompanionCoordinatorView.sensor_rooms`).
     A Tuya room with no schedule group (its one head is isolated) is not on `bridge/rooms`: its
     sensor is carried on the **isolated head** instead, as `danfoss.room_sensor` in
     `bridge/devices` (below).
   - `danfoss2mqtt/bridge/holidays`, `danfoss2mqtt/bridge/relays`, `danfoss2mqtt/bridge/alerts` (`retain`).
     `bridge/relays` is a dict keyed by the boiler relay's device id, each value the rooms eligible
     to drive it: `{"<relay id>": [{"room_id": "<id>", "name": "Room 1", "linked": true}]}`
     (`room_id` is a Tuya *room* id, not a schedule-group id; the relay's own on/off stays on its
     device topic). The Companion feeds it to `overview` (`linked_rooms`, `rooms`), `get_relays`
     and the relay's linked-rooms sensor; it changes only through `room_link` (below). Until a bridge has published a relay, its linkage is
     empty, never assumed; a malformed payload leaves the previous one in place. The bridge
     re-reads the linkage from the cloud at most once an hour (one request per relay).
   - An **isolated head** (in no schedule group) in `danfoss2mqtt/bridge/devices` may carry
     `danfoss.room_sensor`: the device id of the room sensor (`014G2480`) of its Tuya room, from
     the same device -> Tuya room map as `bridge/rooms`' `sensor`. Set only when, in the head's
     `roomId`, it is the **only** isolated head, **no** head of a schedule group sits there (the
     room then belongs to that group), and **exactly one** sensor sits there. Any ambiguity (two
     sensors, two isolated heads, a grouped head in the room, a head or sensor in no room) gives
     no field. Never a name match. Absent on grouped heads, sensors and relays, and on an older
     bridge. The Companion places that sensor in the head's own pseudo-room in the side panel
     (the overview's `single_head` room, whose `id` is the head's device id).
   - Each head in `danfoss2mqtt/bridge/devices` carries `danfoss.set_keys`: the `/set` keys the
     bridge can write for it **right now**. Always `occupied_heating_setpoint`; plus, when the
     bridge's head-setting writes are open (add-on option `head_settings_writes`, off by default,
     optionally confined to one `head_settings_trial_head`), the settings it can reach on a
     proven channel: `keypad_lockout`, `window_open_feature`, `max_heat_setpoint_limit` for a
     grouped head (the room's group publish: **every head of the room** takes it), and the same
     plus `min_heat_setpoint_limit` for an isolated head while the bridge's cloud-MQTT link can
     reach its gateway (a DP publish, confirmed by the gateway's echo or a per-device read). The
     Companion opens a control only for an advertised key; without the list (older bridge) only
     the setpoint.
   - **Relay room linkage** (`room_link`). A boiler relay's descriptor in `bridge/devices` also
     carries `danfoss.set_keys`: `["room_link"]` while the bridge's relay linkage writes are open
     for it **and** its rooms are known (published on `bridge/relays`), else `[]` (the relay's own
     on/off is server-driven from the linked rooms' heat demand and is never written). ⚠ Linking
     or unlinking a room **changes the boiler's heat demand**.
     - *Payload*: `<prefix>/<relay friendly_name>/set` ←
       `{"room_link": {"room_id": "<Tuya room id from bridge/relays>", "linked": true|false}}`.
       One room per message. `room_id` is the id listed for that relay on `bridge/relays` (a
       Tuya *room*, type 4), never a schedule-group id. Any other key on a relay's `/set` is
       logged and ignored.
     - *Gate*: add-on options `relay_links_writes` (off by default) and `relay_links_trial_relay`
       (a Danfoss device id; when set, only that relay is written: the supervised first write).
       Closed, or another relay than the trial one: refused and logged, no cloud request.
     - *Validation* (bridge): `room_link` must be an object with a non-empty `room_id` and a
       boolean `linked` (no string or number coerced). The bridge then **re-reads the relay's
       rooms** (`async_relay_rooms`, one request) and refuses a room the relay does not list,
       and refuses to unlink the relay's **last linked room** (the boiler would never be asked
       for heat again: that stays a deliberate act in the app). A room already in the asked state
       sends nothing. The Companion checks the same before publishing (relay known, key
       advertised, room listed for that relay, not the last linked room), so a refused click
       never reaches the broker.
     - *Write*: one `async_relay_bind(relay, room_id, linked)` (`m.life.solution.wkf.reference.edit`),
       one relay write at a time.
     - *Read-back*: the bridge re-reads the relay's rooms (up to 3 reads, 5 s apart) until the room
       shows the asked state, then **republishes `bridge/relays` at once** (not at the hourly TTL)
       with what it read. An unconfirmed write is logged as such and `bridge/relays` carries the
       state read back, never the asked one. A refusal after the fresh read also republishes
       `bridge/relays`, so a stale linkage is corrected.
     - *Companion*: the relay's page in the side panel lists the linked and unlinked rooms; the
       add/remove controls appear only while the relay advertises `room_link` and the user is an
       administrator (WebSocket `relay/link_room`), else the list is read-only. After a click the
       room shows "awaiting the bridge" until `bridge/relays` shows the new state; nothing is
       optimistic. The page states that the change alters the boiler's heat demand and asks for a
       confirmation before each write.
   - **Sensor room** (`sensor_room`, design and risks: [`sensor-room-assign.md`](https://github.com/aghulas/pydanfoss-cloud/blob/main/docs/sensor-room-assign.md)).
     `danfoss2mqtt/bridge/sensor_rooms` (`retain`) gives each cloud room sensor (`014G2480`) its
     home, its Tuya room (`room_id`, `null` = none, from the device -> room map) and its home's
     rooms: `{"<sensor id>": {"home_id", "room_id", "rooms": [{"room_id", "name"}]}}`. The sensor's
     descriptor carries `danfoss.set_keys: ["sensor_room"]` only while the add-on gate is open for
     it (`sensor_rooms_writes`, off by default; `sensor_rooms_trial_sensor` confines it to one
     sensor) and its entry is known, else `[]`. ⚠ A sensor in a room is meant to become its heads'
     reference measurement. `/set` ← `{"sensor_room": {"room_id": "<id>" | null}}` puts it in that
     room / takes it out. The bridge re-reads the home's rooms and device -> room map, refuses a
     room not of that home and a room that holds another sensor; a sensor already in another room is
     moved (`relation.delete`, read back, `relation.save`, read back; a failed put-in leaves it in no
     room); writes `relation.save` / `relation.delete` (captured from the app,
     2026-11-28); reads the map back (3 × 5 s) and republishes `bridge/sensor_rooms` at once with
     what it read. The Companion checks the same before publishing (admin-only WebSocket
     `sensor/set_room`) and shows the new room only once the bridge has read it back.
     **Not yet written on real hardware through the bridge.**
   - **Head ↔ cloud schedule audit** (`bridge/head_schedules`, read-only, roadmap §2.2). The cloud
     can hold a schedule a head never received; only a read of the head itself shows it.
     - *Bridge*: with the option `head_schedule_audit` on (**off by default**: it adds tunnel
       traffic on the gateways and needs the library's `local` extra, tinytuya), the bridge reads
       **one head per `head_schedule_interval`** (default 900 s, never under 60 s; ~90 heads → one
       pass a day), round robin over the heads it can reach (node id + a gateway whose local key it
       fetched). Per head: one `ATTRS_STD` read (`0x0012`, `0x0025`, `0x0030`…) and the seven
       `GetWeeklySchedule` days through the local tunnel — eight frames, the Danfoss attribute
       frames are not sent; the link is opened for that head and closed right after. In the same
       step, the cloud schedule of the same target: its room for a grouped head
       (`async_resolve_group`), the head itself for an isolated one. Nothing is written anywhere.
     - *Payload* (`retain`), keyed by head device id, the last entry per head:
       `{"<head id>": {"name", "read_at", "status": "ok" | "unreadable", "error",
       "duration_s", "head": {"days": {"mon": [{"h": "00:00", "c": 17.0}, …], …},
       "programming_mode", "preheat", "setpoint_source", "current_setpoint"},
       "cloud": {"target": {"type": "room" | "device", "id"}, "days": {"mon": [{"start", "end"}],
       …}, "comfort", "setback", "holiday_setpoint", "mode", "preheat",
       "preheat_setting"}}}`. `head` days are the
       head's transitions as read (°C, hundredths), `cloud` days its comfort slots (contract
       §3.2); `comfort` / `setback` / `holiday_setpoint` are the head's DP 118 / 119 / 121, `mode`
       its DP 2, `preheat` its DP 172 bit 1 (a mirror of `0x0025`), `preheat_setting` its DP 1
       (the preheat setting the cloud holds; `null` if absent), all as the cloud holds them. Any failed read (tunnel
       or cloud) gives `status: "unreadable"` with no `head`: never a partial week.
     - *Companion* (`api/head_schedule.compare_entry`, `repairs.sync_head_schedule_drift`): the
       bridge publishes facts, the verdict is computed in Home Assistant.
       - Cloud mode `at_home` / `leaving_home`: per day, the head's setpoint steps against the
         cloud's slots at the cloud's comfort / setback, ±0.25 °C. The setpoints are compared, not
         only the slots: a flat 21 °C week has no slot and still differs. A mismatch raises the
         repair **`head_schedule_drift`** (days, head's and cloud's days). A head whose `0x0025`
         bit 0 is off (no schedule running, R6) is a divergence even if its stored week equals
         the cloud's.
       - **Holiday — decision**: the home's vacation plan (`bridge/holidays`) is the real lever.
         The device's DP 2 `holiday` is only a label (R5), and a device record can stay frozen for
         days (seen 2026-12-21). So a **known** home record wins over the label:
         - *Home holiday active, label `holiday` / `holiday_sat`*: the head is held to the
           holiday, not to its week. It keeps it if it shows an override (`0x0030` = 2,
           externally) at the holiday setpoint, or if its week never goes above it (the gateway
           replaces the week with a flat one at the holiday temperature about an hour after the
           start). Otherwise the repair **`head_holiday_not_applied`** says so explicitly.
           The head's week is a rolling one: in the last 7 days of a holiday, the days after its
           end already hold the normal week (seen 2026-12-28). So only what falls between the
           read and the end of the holiday, in local time, is judged, a partial last day included.
           With the end unknown, or a week or more away, the whole week is judged. A head read
           after the end while the record still says active is unknown.
         - *Home holiday active, any other label*: a head that keeps it is fine, and any other
           head is compared with its week. The rooms a holiday covers are not known, so a room
           left out of it is not flagged.
         - *Home holiday known ended*: the label is ignored. The head is compared with the cloud's
           week, and a head still on a holiday-like week raises `head_schedule_drift` ("holiday
           ended, head still on holiday week"). That is the exit check. With no usable cloud week
           the result is unknown, never "holiday".
         - *No home record* (older bridge): the label alone decides, as in the first case.
         - *Timing of the exit*: an entry carries the week as it was when it was read, and a full
           round takes about a day. So when a holiday has ended, a head read before its end plus
           **2 h** (the gateway's push back, about 1 h on 2026-12-21) is unknown ("read before
           the holiday ended"), not judged. The end comes from the holiday record (`endDate` /
           `endTime`, or an epoch, parsed defensively). When the record has none, or only an end
           still ahead (a holiday ended early), the end is the moment the Companion saw the
           holiday go from running to not running. That sighting is kept in memory only: after a
           restart it is gone. If a record exists but no end can be read, a holiday-like week is
           unknown, never a false alarm. With no record at all, no holiday is known and a flat
           week is an ordinary drift.
       - Other cloud modes (manual, pause, off…): skipped, the cloud holds no week to follow.
       - Preheat: `0x0025` bit 1 in the head against the cloud's **DP 1** (`preheat_setting`),
         whenever both are known: repair **`head_preheat_drift`**. DP 1 is the value a
         tunnel-only preheat write is pulled back to overnight (`pydanfoss-cloud/docs/preheat.md`); DP 172 moves
         with the head and would almost always agree.
       - **Zero optimistic state**: an `unreadable` entry, or one missing what the comparison
         needs, neither raises nor clears: the issue from the last real read stands. A real read
         that matches deletes it. A head gone from the payload loses its issues. Issue texts carry
         the head's name, the read time and the setpoints, never an id.
     - Runtime path: `danfoss2mqtt` from `pydanfoss-cloud` (`head_schedule.async_run_audit`,
       aghulas/pydanfoss-cloud#36); the add-on must install the `local` extra. The vendored
       `api/head_schedule.py` here is the same module, for the Companion's comparison. An older
       bridge never publishes the topic: no verdict, no issue.
   - **Firmware tracking** (`bridge/gateways`, `bridge/event`, read only; plan and why:
     [`firmware-tracking.md`](https://github.com/aghulas/pydanfoss-cloud/blob/main/docs/cloud-protocol.md) §3.3, B1–B6).
     - *Bridge*: option `firmware_interval` (seconds, default **43200** = 12 h, **0 = off**: no
       request, no topic, no `software_build_id`; a non-zero value under 3600 is raised to 3600).
       Per pass and per gateway, on the bridge's own session: `m.thing.firmware.upgrade.info.get`
       (Main / ZigBee modules, `upgradeStatus`), `m.thing.device.product.check.for.updates`
       (pending update) and `smartlife.m.device.sub.list` (every sub-device's ZigBee `verSw`):
       3 requests per gateway, **never one per head**; the RSSI route is not called. The message
       center (`smartlife.m.msg.list` v2.0) is read every 30 min, keeping only firmware messages
       (`msgType` -1, `msgCode` `MSG_CENTER_UPGRADE_INFO_*`) behind a high-water mark; a new one
       triggers a pass of its gateway at once and dates the change. `read.*` and `remove` are
       never called, and nothing can start an update (§3.5 of the plan). The last versions seen
       are kept in the add-on's `/data/firmware.json` (0600), so a restart neither loses them nor
       raises events.
     - *`danfoss2mqtt/bridge/gateways`* (`retain`), keyed by gateway device id, every gateway of
       the account:
       `{"<gateway id>": {"name": "Gateway 1", "online": true, "main_version": "5.28.10",
       "zigbee_version": "1.0.9", "update_pending": false, "last_change": {"module": "main",
       "from": "5.28.7", "to": "5.28.10", "at": "2026-12-16T16:12:52+01:00",
       "source": "message_center"}, "read_at": "2026-12-21T09:00:00+01:00"}}`.
       `online` comes from the device list (refreshed every poll cycle, no extra request);
       `main_version` / `zigbee_version` from the Main and ZigBee modules; `update_pending` is
       `true` only when the cloud reports something pending (`upgradeStatus` ≠ 0, or a
       `check.for.updates` entry that is not the "Product Version" current-version entry; an
       unknown shape counts as pending), `false` when it reports nothing, `null` before any
       read (a failed check keeps the last value). `last_change` is that gateway's own latest
       module change (`null` until one is seen; sub-device changes are only events). `read_at`
       is the last successful read. Every value is `null` until read, never a guess. Republished
       only when it changes (a publish that failed is retried at the next poll cycle).
     - *`danfoss2mqtt/bridge/event`* (**not** retained), one message per change:
       `{"type": "firmware_changed", "device": "<device id>", "name": "Gateway 1",
       "module": "main" | "zigbee" | "<other module slug>", "from": "5.28.7", "to": "5.28.10",
       "at": "<ISO 8601 with offset>", "source": "message_center" | "poll"}`. `device` is a
       gateway (modules `main`, `zigbee`) or a sub-device (module `zigbee`, its `verSw`). `at` is
       the `time` of the matching message-center message (same device, after the previous read,
       same module when the text names one) when there is one, else the time of the poll that saw
       the change (`source` says which). A first sighting (first start, new device) gives no event;
       a device missing from a pass keeps its version (never "removed"). Zigbee2MQTT's own
       `bridge/event` messages carry `{"type", "data"}`: the Companion tells them apart by `type`.
     - *Companion* (plan C1–C6): `sw_version` from `software_build_id`, one HA device per gateway
       from `bridge/gateways`, a read-only `update` entity (no install), the
       `danfoss_ally_cloud_firmware_changed` event and the Repairs issue from `firmware_changed`.
       An older bridge publishes none of this: no gateway device, no event.
     - Runtime path: `danfoss2mqtt` from `pydanfoss-cloud` 0.13.0 (`firmware.async_run_firmware`,
       aghulas/pydanfoss-cloud#38). A failing publish or state save is logged and the task
       carries on. Not yet run against the real account through the bridge: the
       routes are those of the MCP connector (validated 2026-11-15 and 2026-12-21). That an
       upgrade message's `msgSrcId` is the gateway's devId is assumed (checked on alerts only);
       without a match, `at` is the poll time.
   - `danfoss2mqtt/bridge/request/<action>` → `danfoss2mqtt/bridge/response/<action>` and
     `danfoss2mqtt/bridge/jobs/<job_id>` for room/schedule/vacation operations.
2. **Companion-managed rooms (for `zigbee2mqtt` heads + `014G2480` sensors)**:
   - Stored in Home Assistant storage (`danfoss_ally_companion_rooms`).
   - For a room grouping $N$ `zigbee2mqtt` heads and an optional `014G2480` sensor, the Companion:
     - aggregates room temperature (from the `014G2480` sensor if linked, else mean of head temperatures);
     - when the option `companion_feed_external_sensor` is on, pushes the `014G2480` temperature
       to each member head's `external_measured_room_sensor` on a ≥ 0.2 °C change or when that
       head's last write is 20 minutes old, at most once every 5 minutes per head;
     - when the option `companion_feed_load_mean` is on (off by default, not validated on real
       hardware), computes and pushes `load_room_mean` from the member heads' `load_estimate`,
       only if every member reports `load_balancing_enable` on;
     - fans out room setpoint and weekly schedule changes to `<prefix>/<head_name>/set`.
3. **Boiler relays of a room coordinator (`<coordinator prefix>/bridge/relays`, read only)**:
   - Published by the `danfoss-room-coordinator` add-on from `pydanfoss-cloud` 0.14.0 for the
     relays it shadows or drives on Zigbee2MQTT (`relays_z2m`; payload in
     `pydanfoss-cloud` `docs/relay-zigbee2mqtt.md`, "Payload"). Same topic name as the
     `danfoss2mqtt` linkage (item 1), another shape: an object with `mode`, `ts`, `valid_for_s`
     and `relays: {"<device>": {"name", "reported", "rooms", "drive": {...}}}`. The Companion
     tells them apart by shape (`companion_relays.is_relay_status_payload`) and keeps the status
     apart, so the linkage of `overview` / `get_relays` never changes because of it.
   - Entities, one HA device per relay (named after `name`, the Zigbee2MQTT friendly name; the
     device key, possibly an IEEE address, only in hashed unique ids): `binary_sensor` *Relay
     state (reported)* = the relay's own `reported` (`null` or anything but `ON`/`OFF` is
     **unknown**, never off); `sensor` *Relay target* = `drive.target`, with `commanded` (armed)
     or `would_command` (shadow) as an attribute, never as the relay's state; `sensor` *Relay
     target reason* = `drive.reason` (an unlisted value reads `other`, raw kept); `sensor` *Relay
     drive mode* = `drive` while the relay is armed, else `shadow`; `binary_sensor` *Relay alarms*
     (problem) = on while `drive.alarms` is not empty, the list and one boolean per alarm
     (`not_following`, `decision_unknown`, `external_change`, `relay_unavailable`,
     `relay_state_unknown`, `rate_limited`, `source_offline`, `cannot_send`, `off_with_demand`,
     `on_without_demand`) as attributes.
   - **Unavailable rather than stale**: every entity is unavailable while the coordinator's
     `bridge/state` is not `online`, the payload lacks `ts` or `valid_for_s`, is older than
     `valid_for_s` (900 s), or no longer lists the relay. The entities re-check every 30 s, so a
     coordinator that falls silent turns them unavailable without a new message. A retained
     status replayed after a Home Assistant restart starts unavailable if it is old.
   - **Repairs**: only while the relay is **armed**: `coordinator_relay_alarm` for
     `not_following`, `decision_unknown`, `external_change`, `relay_unavailable`,
     `relay_state_unknown`, `source_offline`, `cannot_send`, `off_with_demand` (severity error
     for `not_following`, `off_with_demand`, `relay_unavailable`, `cannot_send`);
     `coordinator_relay_status_lost` when the last status says armed but has not been fresh for
     120 s (a coordinator restart raises nothing). In
     shadow mode no Repair (`off_with_demand` is then expected). A status that is not fresh
     neither raises nor clears an alarm issue.
   - Dedup: the same-topic filter of 2.4.5 applies; on top, a publication that differs only by
     `ts` or volatile counters (`stats`, `pending.age_s`, `unknown_for_s`) refreshes the entities
     at most once a minute.
   - **Never a command**: nothing in the Companion publishes to a relay of this topic.
   - The coordinator's prefix (`danfoss_rooms` on the reference install) must be among the
     Companion's subscribed prefixes.

---

## 4. Implementation batches (all shipped in 2.0.0)

Each batch is a self-contained PR with ≥ 95 % test coverage and zero regression on existing suites.

| Batch | Scope | Deliverable | Status |
|---|---|---|---|
| **Batch 2.1 (Foundation)** | Freeze 1.4.x; publish `docs/architecture/companion-contract.md`; shared bidirectional Z2M ↔ `DanfossDevice` codec (`api/z2m_contract.py`) | `docs/architecture/companion-contract.md`, `api/z2m_contract.py`, `tests/test_v2_contract.py` | **Done (99 % cov)** |
| **Batch 2.2 (`danfoss2mqtt` Bridge)** | Initial in-HA bidirectional bridge prototype, superseded by Batch 2.6 standalone daemon (`api/bridge_daemon.py`) and removed | *(superseded by `api/bridge_daemon.py`)* | **Superseded** |
| **Batch 2.3 (Unified MQTT Companion Discovery)** | `MqttCompanionCoordinator` (`mqtt_companion.py`): subscribes to `("zigbee2mqtt", "danfoss2mqtt")`, decodes `bridge/devices` + `<prefix>/<name>` via `z2m_contract`, exposes unified `dict[str, DanfossDevice]` | `custom_components/danfoss_ally_cloud/mqtt_companion.py` | **Done (99 % cov)** |
| **Batch 2.4 (Companion Room & Sensor Orchestrator)** | `CompanionRoomManager` (`companion_rooms.py`): virtual rooms for `zigbee2mqtt` heads + automatic `014G2480` → `external_measured_room_sensor` & `load_room_mean` loop + weekly schedule fan-out + boiler demand aggregation | `custom_components/danfoss_ally_cloud/companion_rooms.py` | **Done (99 % cov)** |
| **Batch 2.5 (Lovelace & View Adapter)** | `CompanionCoordinatorView` & `build_companion_store` (`companion_adapter.py`): drop-in adapter feeding `ops_views.py` (`rooms_payload`, `overview_payload`) directly from the unified MQTT Companion | `custom_components/danfoss_ally_cloud/companion_adapter.py` | **Done (95 % cov)** |
| **Batch 2.6 (Standalone `danfoss2mqtt` Daemon)** | Pure-Python, zero-HA-dependency `StandaloneDanfoss2MqttDaemon` & CLI entry point `danfoss2mqtt` (`api/bridge_daemon.py` + `pyproject.toml`) | `custom_components/danfoss_ally_cloud/api/bridge_daemon.py`, `tests/test_v2_end_to_end.py` | **Done (100 % cov)** |
