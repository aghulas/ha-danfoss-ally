# Interface contract — schedules, modes and rooms

This document fixes what the backend (Python, `custom_components/danfoss_ally_cloud/`) provides and
what the frontend (`frontend/`) consumes. **It is the only file shared between the two efforts**: any
change on one side that changes a shape described here goes first through a change to this contract.

It is based on real trials of 2026-11-16 (the app's API, re-read in the heads via the local tunnel).
The rules in section 2 are not preferences: each corresponds to an observed behaviour.

## 1. Vocabulary and identifiers

| Term | Cloud side | Identifier | In Home Assistant |
|---|---|---|---|
| Home | account "home" | `gid` (integer) | logical grouping, no device |
| Gateway | device, `category` `wg2` | `devId` | device (hub) |
| Room | schedule-group (type 5) | `group_id` (integer); product `pid` | **"room" device** (to create), identifier `(DOMAIN, "room_<group_id>")` |
| Head | device, `category` `wk` | `devId`; `meshId` = gateway; `nodeId` = Zigbee address | existing device, `via_device` = gateway |
| Isolated head | head with no schedule-group (alone in its app room, or in none) | `devId` | same; schedules itself (`resType` 1); a **single-head room** in the fleet overview (§3.6) |

A **grouped** head is scheduled and set only through its room. A room has at least two heads.

Head-to-room membership: `m.life.my.group.device.relation.list` v3.2, body `{gid}` → key `"5"`:
list of groups `{id, children: {"6": [{id: devId}, …]}}`. Room list:
`m.life.my.group.device.group.list` v4.3, body `{gid}` → `[{id, name, deviceNum, productId}]`.

## 2. Rules established on real hardware (to apply server-side, not only on screen)

**R1 — At most six transitions per day in a head.** Count of the transitions a day needs:
- each slot counts its start, unless it is `00:00`;
- each slot counts its end, unless another slot starts at that time (touching slots);
- if no slot starts at `00:00`, the head adds a "setback" transition at `00:00` **if it has room
  left** (at 6, it drops it and keeps, until the first slot, the previous evening's setpoint).

A day is **valid if this count is ≤ 6** (at most three separate slots). Beyond that, **the cloud
accepts and displays the schedule, but the head loses all the day's transitions**. The backend
refuses before any send.

> **Same hardware limit on both sides.** "R1 at the cloud level: ≤ 6 transitions/day, edge rule at
> `00:00`" (this document) and the local-tunnel wording of the MCP connector ("1 to 6 transitions,
> the 1st at `00:00`") describe **the same head constraint** (the Danfoss firmware keeps only six
> transitions per day, the first placed at midnight), seen respectively through the cloud API and
> through the schedule re-read in the head via the tunnel. They must stay consistent: a fix on one
> side (count, edge rule, maximum) must be carried to the other, not treated as a divergence to
> arbitrate.

**R2 — Writing one day pushes the whole week** to the heads, with the comfort / setback setpoints of
the moment.

**R3 — The schedule carries its own setpoints.** After any change to a room's comfort or setback
setpoint, the backend rewrites the schedule (one day is enough, R2). Without it the current setpoint
changes, but the transitions keep the old value and the head reverts to it at the next schedule
change.
This is a rule for **rooms**. An **isolated** head written over Tuya cloud MQTT (DP 118 + 16,
DP 119) updates the transitions of its own schedule by itself, with no rewrite (established on real
hardware on 2026-11-19/20, §4.2).

**R4 — Manual mode erases the head's schedule.** The return to schedule consists of rewriting the
room's schedule (that is what acts on the head), then publishing mode `at_home` (so the cloud no
longer shows "manual"). Publishing `at_home` alone only changes the display.

**R5 — `at_home`, `leaving_home` and `holiday` published via DP 2 are only labels on the cloud
side.** The head keeps its schedule's setpoint. No "comfort / setback now" or "holiday" preset must
be wired on this call. The app's real call for these functions is not yet known.

**R6 — A head's real state is read from DP 172** (`operation_mode`, mirror of Zigbee attribute
0x0025): bit 0 = schedule active, bit 1 = preheat; 0 = manual. DP 2 (displayed mode) can say
"comfort" on a head left in manual.

**R7 — Delays.** Schedule, manual mode and room setpoint reach the heads in under 5 minutes
(measured on a lightly loaded gateway); room settings in 5 to 10 minutes. A write is therefore
"sent" immediately and "applied" later, or never (head offline).

## 3. Data models

All times are `HH:MM` strings over 24 h, from `00:00` to `23:59`. Days are named `mon`, `tue`,
`wed`, `thu`, `fri`, `sat`, `sun`. Temperatures are in °C, 0.5 step.

### 3.1 Target

```json
{ "type": "room", "id": "13000000" }
```
`type`: `room` (`id` = `group_id` as a string) or `device` (isolated head, `id` = `devId`).

### 3.2 Schedule (`Schedule`)

```json
{
  "target": { "type": "room", "id": "13000000" },
  "name": "Room 1",
  "comfort": 21.0,
  "setback": 14.0,
  "days": {
    "mon": [{ "start": "08:30", "end": "17:30" }],
    "tue": [{ "start": "08:30", "end": "17:30" }],
    "wed": [],
    "thu": [{ "start": "08:30", "end": "17:30" }],
    "fri": [{ "start": "08:30", "end": "17:30" }],
    "sat": [],
    "sun": []
  },
  "max_transitions_per_day": 6,
  "source": "cloud",
  "read_at": "2026-11-16T15:36:00+01:00"
}
```
- `days` always contains all seven days; an empty list = a day entirely in setback.
- Slots sorted, non-overlapping, `start < end`. Two slots may touch.
- `comfort` / `setback`: the room's setpoints (DP 118 and DP 119), read-only here; they are written
  via the `number` entities (section 5).
- `source`: `cloud` today; `local` and `zigbee` are reserved.

### 3.3 Head state (`HeadState`)

```json
{
  "device_id": "<devId>",
  "name": "Room 1 #2",
  "room_id": "13000000",
  "online": true,
  "mode_displayed": "at_home",
  "schedule_active": true,
  "preheat": false,
  "mounting": false,
  "inconsistent": false,
  "battery": 90,
  "valve_opening": 40,
  "heat_request": true,
  "window_open": false,
  "window_detection": true,
  "radiator_covered": false,
  "child_lock": false,
  "faults": [{ "code": "E14", "bit": 13, "label": "low battery", "action": "…" }]
}
```
- `schedule_active`, `preheat`: decoded from DP 172 (R6); `null` if the DP is absent.
- `inconsistent`: `mode_displayed` is `at_home` or `leaving_home` while `schedule_active` is `false`
  (head left in manual without the app knowing).
- `mounting`: DP 149 (head in mounting mode, not regulating).
- Status fields (all **read only**, decoded from the device DPs, `null` when the DP is absent):
  `battery` (%, DP 34), `valve_opening` (%, DP 170 `pi_heating_demand`), `heat_request` (DP 162),
  `window_open` (DP 25), `window_detection` (DP 116), `child_lock` (DP 30). `faults` is the decoded
  fault list (DP 45 / DP 184, same table as ZHA/Z2M); `E14`/`E15` mark low / critical battery. These
  were surfaced on `HeadState` in 0.6.0 (axis D) so the UI can show per-head battery / valve / window
  / fault; they add **no** cloud call (all come from `tuya.m.my.group.device.list`, §4.3).
- `radiator_covered`: covered-radiator mode (attribute `0x4016`), used with a room sensor; `null` when
  not reported (with `danfoss2mqtt`, always known from `pydanfoss-cloud` 0.24.0). Danfoss turns the head's own
  open-window detection off in that mode ([D] of `z2m-cloud-parity.md` §5.7), so a `window_open` of `false`
  proves nothing there: the UI says "No open-window detection" instead of "Window closed". It says the same of a
  head whose detection is switched off.
- `window_open` is `null` when the head cannot tell: detection switched off (`window_detection` `false`; an opening
  commanded from outside, `window_open_internal` `external_open`, still counts as open), or covered-radiator mode
  while it does not say "open". The `window` binary sensor is then unknown.
- `mode_displayed` is the head's own mode: `null` for a Zigbee2MQTT head, which has none. The UI then
  shows the mode of its room.
- `valve_exercise` (2.11.0): this head's `heat_request` is proven to be a valve exercise, not a
  need for heat (§3.6). `heat_request` stays what the head reports.
- `reading_entities` (optional, Companion): for a Zigbee2MQTT head, the entity ids of the readings
  **Zigbee2MQTT** creates, among `temperature`, `valve_opening` (its `pi_heating_demand`), `window`
  (its `window_open_internal`), `battery` and `heat_required`. This integration creates none for
  such a head but its own valve opening sensor (long-term statistics, which Zigbee2MQTT's lacks);
  `valve_opening` is left out while that sensor is in use. Resolved from the entity registry by unique id, so a renamed entity is still found;
  an entity that is not registered is left out, and the field is absent for any other head.
- A Zigbee2MQTT head is held at a fixed setpoint while its room is on holiday, so `schedule_active`
  is then `false` by design: the UI neither flags it nor offers "back to schedule", which would take
  the room out of its holiday.

### 3.4 Room (`Room`)

```json
{
  "id": "13000000",
  "name": "Room 1",
  "home": "Home",
  "product_id": "03wvrwpv",
  "heads": [ /* HeadState */ ],
  "comfort": 21.0,
  "setback": 14.0,
  "temperature": 20.4,
  "setpoint": 21.0,
  "mode": "at_home",
  "heating": true,
  "online": true,
  "writable": true,
  "climate_entity_id": "climate.room_1"
}
```
- `temperature`, `setpoint`, `mode`, `heating`, `online`: the aggregated room state (same values the
  room `climate` entity exposes). Added in 0.6.0 (axis D) so the room card shows the live climate
  without a second round-trip; read only.
- `valve_exercise` (2.11.0): the room's heads open their valve for an exercise only (§3.6);
  `heating` is then `false`, while the thermostat's `hvac_action` still follows the valves. The
  thermostat of a room coordinator's room has the same `valve_exercise` attribute, which the
  recorder keeps for §8.4.
- The thermostat's `hvac_action` is `preheating` instead of `heating` when one online head both heats and preheats
  (Companion mode, heads on `danfoss2mqtt` only); `heating` is `true` all the same.
- `writable`: the room's product is in `WRITE_VERIFIED_PRODUCTS` (setpoint write allowed on the
  room `climate`). `climate_entity_id`: the room thermostat's entity id (resolved from the entity
  registry, `unique_id = group_id`), or `null` if not registered yet. The room card uses it to call
  the **existing, already-validated** `climate.set_temperature`; it introduces no new write path.

### 3.4b Holiday (`Holiday`, read only)

```json
{
  "home": "Home",
  "gid": "13000000",
  "active": true,
  "scheduled": false,
  "detail": { "startDate": "…", "endDate": "…", "temperature": 150, "isRunning": true }
}
```
- `active`: a holiday is **in progress** — the record's `isRunning` flag. `vacation.detail` also
  returns a **planned** holiday (real hardware 2026-11-19), so a non-empty record is **not** enough.
  `null` if a record lacks a readable `isRunning` (unknown rather than guessed).
- `scheduled`: a holiday is on record but not started yet (`detail` non-empty, `isRunning` false).
- `detail`: the cloud's holiday record, passed through unmodified (fields vary; may be `null`).

### 3.4c Boiler relay (`Relay`)

```json
{
  "device_id": "<devId>",
  "name": "Boiler relay",
  "home": "Home",
  "on": true,
  "online": true,
  "rooms": [{ "room_id": "13000000", "name": "Room 1", "linked": true }]
}
```
- `on`: DP `1`, read only in contract (§4.6).
- `rooms`: every eligible room with whether it currently drives the relay (`linked`). Writing
  `linked` goes through `set_relay_room` (§5.2), gated on real-hardware validation.

### 3.5 Write tracking (`WriteJob`)

```json
{
  "job_id": "…",
  "kind": "set_schedule",
  "target": { "type": "room", "id": "13000000" },
  "status": "sent",
  "created_at": "…",
  "heads": [
    { "device_id": "<devId>", "status": "pending", "detail": null }
  ]
}
```
- Job `status`: `sent` (the cloud accepted) → `applied` (all heads verified) | `partial` |
  `unverified` (no verification possible) | `failed` (the cloud refused).
- Per-head `status`: `pending` → `applied` | `mismatch` | `unreachable` | `unverified`.
- Verification: for the mode, DP 172 on the next refresh; for the schedule, reading from the head
  via the local tunnel **if the local fallback is enabled**, otherwise `unverified`.
- Jobs are kept in memory (the last 50), not persisted.

### 3.6 Fleet overview (`FleetOverview`, read only)

Building / fleet snapshot for the side panel (§8). Aggregated **entirely from the coordinator's
cached state** — no extra cloud call (added in 0.6.0, axis D).

```json
{
  "homes": [
    {
      "gid": "13000000",
      "name": "Home",
      "holiday_active": false,
      "holiday_rooms": null,
      "holiday_end": null,
      "gateways": [
        { "device_id": "<devId>", "name": "Gateway", "online": true, "head_count": 3, "relay_count": 1 }
      ],
      "rooms": [
        {
          "id": "13000000",
          "name": "Room 1",
          "kind": "group",
          "head_count": 3,
          "online": true,
          "offline": 0,
          "low_battery": 1,
          "heating": true,
          "window_open": false,
          "window_blind": 0,
          "inconsistent": 0,
          "faults": 1,
          "temperature": 20.4,
          "setpoint": 21.0
        },
        {
          "id": "<devId>",
          "name": "Room 2",
          "kind": "single_head",
          "name_source": "room",
          "room_id": "140000000",
          "head_id": "<devId>",
          "head_name": "Room 2",
          "head_count": 1,
          "online": true,
          "offline": 0,
          "low_battery": 0,
          "heating": false,
          "window_open": false,
          "window_blind": 0,
          "inconsistent": 0,
          "faults": 0,
          "temperature": 19.5,
          "setpoint": 19.0
        }
      ],
      "relays": [
        { "device_id": "<devId>", "name": "Boiler relay", "on": true, "online": true, "linked_rooms": 2,
          "linked_room_names": ["Room 1", "Room 2"] }
      ],
      "sensors": [
        { "device_id": "<devId>", "name": "Room sensor", "online": true, "room_id": "13000000",
          "temperature": 19.5, "humidity": 48.0, "battery": 80.0 }
      ]
    }
  ],
  "totals": {
    "homes": 1, "gateways": 1, "rooms": 2, "heads": 4,
    "offline": 0, "low_battery": 1, "heating": 1, "faults": 1, "relays_on": 1, "sensors": 1
  },
  "offline": []
}
```
- **Heads that do not detect an open window** (`window_blind`): how many heads of the room are in
  covered-radiator mode or have their detection switched off (`radiator_covered`, `window_detection` of §3.3). The room page says it; it is a property of the
  setup, not a fault, so the room stays "OK". 0 when not reported.
- **Relay rooms** (`linked_room_names`, 2.0.13): the names of the rooms that drive the relay
  (those counted by `linked_rooms`), sorted. They are Tuya *room* names, a different id space from
  the `rooms` of this payload: display text only, never a navigation or write target. The relay
  page of the side panel lists them.
- **Room sensors** (`sensors`): every room sensor of the fleet, under its home (its
  own home from the per-home device list, else its room's, else the first home: kept visible).
  `room_id` is the `id` of the room it measures **when the coordinator knows the link**: the v2
  Companion does (a native room names its sensor in `bridge/rooms`, a Companion-managed room in
  its configuration); the direct-cloud coordinator reads no such link, so `room_id` is `null`
  there. It is never guessed from a name. Offline, `temperature` and `humidity` are `null` (the
  cloud keeps the last reading, which is stale); `battery` is kept. Read only.
- **Two kinds of room** (`kind`). `group`: a schedule-group (type 5, `id` = `group_id`), the rooms
  of two heads or more. `single_head` (added after 1.2.0): a head that belongs to **no** schedule-group
  (`id` = `head_id` = its `devId`). A room of the app with a single head has no schedule-group, so
  without this kind it was missing from the panel and from every total (99-head fleet shown as 66).
  A single-head room is **not** a room write target: no group publish, no room schedule; its writes
  are those of an isolated head (§4.2, §5.2, `target.type = device`).
- **Name of a home**: the account's (read with the holidays), else the `home_name` a room
  coordinator records with its rooms (Companion), else `Home <gid>`.
- **Holiday of a home**: the account's when it is in progress (`holiday_rooms` is then `null`: the
  whole home), else the holidays a room coordinator applies to its rooms (Companion).
  `holiday_rooms` counts the rooms it holds on holiday, and `holiday_active` is true from the first
  one. A room that has left the holiday on its own is not counted. `holiday_end` (ISO 8601) is given
  only when these rooms all end at the same time.
- **Home of a gateway**: the home of the sub-devices it carries (a sub-device's `meshId` is its
  gateway, and its home is exact). Heads, relays and sensors all vote, a tie going to the earlier
  home: a gateway may carry a boiler relay and no head (seen on real hardware, 2026-11-20: a
  gateway named after a building of one home carries only the relay of the other, and belongs
  there). A gateway carrying nothing of a known home is listed under its own home in the per-home
  device lists, else under the first home. Every gateway is listed once, so `totals.gateways` is
  the gateway count. `head_count` / `relay_count` say what the gateway carries (after 1.2.0, as
  the vote of relays and sensors: in 1.2.0 only heads vote). (Until 1.2.0-rc4 every gateway was
  listed under the first home.)
- **Home of a single head**: exact, from the per-home device list (`tuya.m.my.group.device.list`
  with `gid`). A head of unknown home goes to the first home (kept visible and counted).
- **Name of a single-head room**: the app room (type 4) of a head **cannot be read**. Observed on
  real hardware (2026-11-19, two homes, 64 rooms, 33 single heads): `m.life.group.room.map.get`
  returns `{rooms: [{id, name, displayOrder, background}], roomGroupMap: {}}` with no member;
  `m.life.my.group.device.relation.list` v3.2 lists the rooms under key `"2"` → `children."4"` with
  **empty** `children` (no head) for every room; `thing.m.room.list` returns `[{id, name}]` for the
  whole account, no member; the device list carries no room field. So the room is matched **by
  name**, inside the head's home: a room whose normalised name (case-folded, alphanumerics only)
  equals the head's, not already named by a schedule-group of that home (with or without the
  `" Group"` label, §4.7), and claimed by no other single head. Then `name` = the room's name,
  `name_source` = `"room"`, `room_id` = its type-4 id. Otherwise `name` = the head's name,
  `name_source` = `"head"`, `room_id` = `null` (fallback, flagged). On that fleet 28 of the 33 single
  heads matched; the 5 others differ from their room by a typo, a missing word or another floor prefix, and a fuzzy match is
  refused on purpose (it would pick the room of another floor).
- `app_room_name` (Companion mode only, 2.10.1): on a single-head room, the name of the head's app
  room, found **by id** (the `room_id` the bridge gives for the head, looked up in the rooms of
  `bridge/relays` and `bridge/sensor_rooms`), never by name. `null` when the bridge gives no room or
  the room is in neither list. In this mode `name_source` is always `"head"`: no app room is looked up by name.
  In direct cloud mode the field is absent.
- `online`, `temperature`, `setpoint`: for a group, the aggregated room state (§3.4); for a single
  head, the head's own (its `temperature` is `null` while offline: a stale value is not shown).
- Rooms are listed per home **by name** (case-folded), groups and single heads together.
- Per room: `offline` / `low_battery` / `inconsistent` / `faults` are counts over the member heads;
  `low_battery` counts heads with an `E14`/`E15` fault **or** `battery` ≤ 10 %; `heating` is true if
  any member head requests heat (`heat_request`) or the aggregated room is heating; `window_open` is
  true if any member head reports an open window.
- **`valve_exercise`** (per room, 2.11.0): true when every heat demand of the room is **proven**
  to be a valve exercise (the head's adaptation run: it opens its valve to learn its travel,
  whatever the room needs). `heating` is then `false`, so `totals.heating` leaves the room out. The
  only proof is the room coordinator's (`pydanfoss-cloud` >= 0.16.0) on `<prefix>/bridge/heat_demand`:
  the room is in `rooms_discounted` with `reason: "adaptation_run"` and **not** in `rooms_calling`.
  The coordinator must be connected and the message fresh (`ts`, `valid_for_s`), the heads and their
  bridge online, and no more heads may be asking for heat than it discounted. Anything else (a real
  demand too, a missing or stale message, an older coordinator) leaves the demand shown. An exercise
  that turns into a real demand shows as one at the coordinator's next message (about 15 s). A head's own
  `adaptation_run_status` is not enough: it does not say that the room needs no heat. So the field is always
  `false` for a room or a head on `danfoss2mqtt`, for a head in no coordinator room, and in direct
  cloud mode. The weekly valve exercise (`0x4010` / `0x4011`) has no published state: not recognised.
- Per relay: `linked_rooms` is the number of rooms **linked** to the relay (that drive it), not the
  number calling for heat; `null` for a relay on Zigbee2MQTT, which has no linkage in the account. A relay is listed under the home that holds the majority of its linked
  rooms; the relay → room link carries Tuya *room* ids (type 4), so rooms are matched to homes by
  normalised name (case-folded, alphanumerics only). With a single home every relay belongs to it.
- `totals` sums the per-home figures over **every** room, single-head rooms included, so `heads`
  is the whole fleet's head count (building-wide health at a glance); `relays_on` counts relays
  that are on **and online** (an offline relay's state is stale). `totals.offline` counts **heads** only.
  Everything is **read only**.
- **`offline`** (list, 2.10.0): every device offline, relays first, then gateways, heads and room
  sensors. Each entry: `kind` (`relay` / `gateway` / `head` / `sensor`), `device_id`, `name`, `home`,
  `room` (name or `null`), `since` (ISO 8601 or `null`) and `since_exact`. No source gives the time of a
  loss, so `since` is when Home Assistant saw it; `since_exact` is false when the device was already
  offline at the first reading, or when its bridge or the cloud answered again (offline **at least**
  since then). It is kept in memory: a restart starts again.

### 3.7 Heating indicators (`HeatingAnalysis`, read only)

Figures and codes to help balance the radiators and choose the heating curve, from the heads, the
room sensors and the boiler relays only. They say where to look; they command nothing, and give no
sentence (the frontend translates the codes). Computation: `heating_indicators.py` (pure); circuits
and history: `heating_history.py`; `regulation` of a head: `heating_regulation.py` (pure).

**What the heads cannot tell**: the water temperature and the outdoor one (unless the user chose
sensors for them, §3.11), the flow in a radiator, the cause of a lack of heat. Hence no confidence above `medium`: only a check on site
can raise it.

**Circuit** (`heating/circuits`):

```json
{
  "id": "relay:<device id>",
  "kind": "relay",
  "source": "cloud",
  "name": "Boiler relay",
  "rooms": [{"target": {"type": "room", "id": "…"}, "name": "Room 1", "head_ids": ["…"]}],
  "unresolved_rooms": [{"room_id": "…", "name": "Room 2"}]
}
```

- `source` `"cloud"`: the rooms **linked** to the relay in the Danfoss account. That link carries
  Tuya room ids (type 4); the heads are found by the room id `danfoss2mqtt` publishes for each head
  (`danfoss.room_id`, `pydanfoss-cloud` ≥ 0.12.0), never by name.
- `source` `"coordinator"`: the rooms a room coordinator attaches to the relay on `bridge/relays`,
  already schedule-group ids. A relay only it knows has the id `coordinator:<opaque id>`.
- `unresolved_rooms`: linked rooms in which no head was found. In direct-cloud mode (1.x) no head
  carries its Tuya room, so all of them are: pass `targets` instead.
- Without a relay, `heating/analysis` takes `targets` (rooms and isolated heads); the circuit it
  returns then has `kind` `"rooms"`, `source` `"request"` and a null `id`.

**Request** (`heating/analysis`): exactly one of `circuit` (an id above) or `targets`, and:

| Field | Default | Meaning |
|---|---|---|
| `step` | `"15min"` | `"15min"` or `"hour"` (see below) |
| `period_days` | 14 | days read, 1 to 35, today excluded |
| `days` | — | `YYYY-MM-DD` days to keep instead of the occupied days found, all past and at most 35 days old; replaces `period_days` |
| `exclude_days` | `[]` | days to leave out (holidays, boiler off) |
| `start_hour`, `end_hour` | — | occupied hours (local, end excluded) instead of those found; both or neither |
| `ready_at` | the time kept (§3.11) | `HH:MM`, local time the rooms must be warm; `null`, or none kept: the mornings are not checked (see below) |
| `volumes` | `false` | `true`: `comparisons` follow the volumes the user defined (§3.10) |

**Response** (`HeatingAnalysis`):

```json
{
  "circuit": {"…": "Circuit"},
  "window": {"first_day": "2026-01-05", "last_day": "2026-01-18", "step": "15min", "recorder_keep_days": 10},
  "occupancy": {"days": ["2026-01-05"], "start_hour": 9, "end_hour": 17, "days_source": "setpoints", "hours_source": "setpoints"},
  "indicators": {
    "reading": "imbalance",
    "confidence": {"level": "medium", "reasons": ["outdoor_and_water_temperature_unknown", "not_verified_on_site"]},
    "judged_heads": 12,
    "excluded": [{"head_id": "…", "reason": "setpoint_not_read"}],
    "short_heads": ["…"], "late_heads": [],
    "readings": 3360,
    "nearly_closed_share": 0.14, "regulating_share": 0.55, "full_open_share": 0.31,
    "valve_median": 52.0, "cold_share": 0.09,
    "days": [{"day": "2026-01-05", "readings": 336, "nearly_closed_share": 0.12, "regulating_share": 0.58, "full_open_share": 0.3, "valve_median": 50.0, "cold_share": 0.1}],
    "suspect_days": [],
    "left_out_days": [],
    "morning": {
      "ready_at": "08:30", "mornings": 8, "tight_mornings": 7, "tight": true, "full_open_share": 0.24, "cold_share": 0.12,
      "days": [{"day": "2026-01-05", "full_open_share": 0.31, "cold_share": 0.11, "tight": true}]
    }
  },
  "heads": [{
    "head_id": "…", "name": "Room 1 #1", "target": {"type": "room", "id": "…"},
    "temperature_source": "head",
    "reading": "short_net", "confidence": {"level": "medium", "reasons": ["no_room_sensor", "not_verified_on_site"]},
    "days": 9, "coverage": 0.98,
    "setpoint": 21.0, "temperature": 19.6, "gap": -1.4, "valve_mean": 93.0,
    "full_open_share": 0.8, "nearly_closed_share": 0.0, "short_share": 0.65, "stalled_share": 0.58,
    "no_rise": {"days": 6, "failed_days": ["2026-01-06"], "not_heating": false},
    "regulation": {"code": null, "days": 8, "flagged_days": [], "reasons": ["no_room_sensor"]},
    "rise": {"c_per_h": 1.1, "mornings": 8, "relay_checked": true},
    "throttle_candidate": false, "calibration": "found",
    "head_temperature": 19.6,
    "parts": [{"valve_mean": 94.0, "gap": -1.5, "head_temperature": 19.5}, {"valve_mean": 92.0, "gap": -1.3, "head_temperature": 19.7}]
  }],
  "comparisons": {"…": "§3.9"}
}
```

`head_temperature` (2.12.0) is what the head itself reads, even when a room sensor replaces it in
`temperature`. `parts` and `comparisons` (2.12.0): §3.9.
`probes`, `slope` of `indicators`, `water` and `outdoor` of a day (2.15.0): §3.11.

Shares are 0–1, temperatures °C, speeds °C/h; a figure that cannot be computed is null.

**Occupied days and hours.** Unless given, they are read in the setpoints: an hour is occupied when
at least half of the rooms that have a setback were at their comfort setpoint, a day when it has 3
such hours, and the hours kept are those occupied on at least half of the occupied days (a partial
hour is dropped). A weekend or a holiday drops out only if the setpoints were really kept low;
otherwise the day is kept, unless the boiler was probably off (below): pass it in `exclude_days`. The
weekly programme is not used: it gives today's week, not that of the past days. `*_source` is `"request"`,
`"setpoints"` or `"unknown"`; when unknown, no reading is made.

**Days the boiler was probably off** (≥ 90 % of the readings both fully open and cold) are left out:
they are no longer in `occupancy.days` nor in any figure, and `left_out_days` lists them with their
own figures, in the form of `days`. Two cases keep them, and report them in `suspect_days`: the
request names its `days` (that is how to count such a day), or they are at least half of the days
read. A circuit that never heats enough looks the same, and must not be hidden.

**Readings of a head**, over the occupied hours at its comfort setpoint:

| `reading` | Rule |
|---|---|
| `short_net` | valve ≥ 90 %, more than 0.5 °C under the setpoint and **not warming up**, for ≥ 50 % of the time (`stalled_share`) |
| `short_sometimes` | the same for ≥ 20 % of the time; or cold with the valve ≥ 90 % for ≥ 20 % of the time (`short_share`), at least half of it without warming up |
| `catching_up` | valve ≥ 90 % and more than 0.5 °C under the setpoint for ≥ 20 % of the time (`short_share`), but the room was warming up for more than half of it: late rather than short of heat |
| `always_open` | valve ≥ 90 % for ≥ 75 % of the time without lacking heat, or with the setpoint not read (see `setpoint_not_read`) |
| `well_served` | mean opening < 25 %, at the setpoint (within 0.5 °C) |
| `normal` | none of these |
| `closed_setpoint_unknown` | setpoint not read, valve ≤ 10 % for ≥ 95 % of the time |
| `not_heated` | comfort setpoint under 15 °C |
| `unknown` | not enough data: the reasons say what is missing |

**Warming up**: the room gained 0.2 °C or more over the last hour. When the temperature of an hour before is
not known, the room is not called warming up, so that a gap in the history never hides a lack of heat.
`short_share` does not look at it, and keeps its meaning; nor do the comparisons (§3.9), where a late
radiator still counts as lacking heat beside a better served one.

**Not heating** (`no_rise`): does the room warm up when the others do? From 3 hours before the occupied
hours to their end, a radiator is tested over two hours when, all along, its setpoint is at comfort, its
valve ≥ 90 %, its room more than 0.5 °C under the setpoint, and the boiler relay not known to be off. Heat was there if at least 3
other radiators of the circuit open ≥ 50 %, and half of them, gained 0.3 °C over the same two hours: they
replace the water temperature. Radiators that read the same room sensor count as one. The test fails when the room gained less than 0.3 °C, and the head too when
a room sensor is linked (nothing is told when its own temperature is missing). `failed_days`: the days with a failure, except those when the radiator, fully open,
whatever its setpoint, gained 0.3 °C over one or two hours at another time of the same span: it heats, early, late or not enough. A warm-up finished more
than 3 hours before the occupied hours is not seen. `days`: the days that tell something: tested, warmed up so, or room
within 0.5 °C of the setpoint at some time. `not_heating`: at least 3 failed days, and 75 % of `days`. It points to air, a stuck valve or a
closed lockshield valve, but a door often open or a radiator far too small look the same. It does not
change `reading`. In a room with several radiators the others can hide it, and so can people, the sun, or the rebound after airing the room. `null` when the radiator does not
count for the circuit.

**Seems not to regulate** (`regulation`, a field apart: it changes neither `reading`, the reading of the
circuit, the comparisons of §3.9 nor the journal of §3.8). It commands nothing. Finding no head is the normal
result.

| `code` | Seen, at the same step |
|---|---|
| `open_while_warm` | valve ≥ 50 %, 1 °C or more above the setpoint, and the room 0.5 °C or more above it |
| `closed_while_cold` | valve ≤ 10 %, 1 °C or more under the setpoint, and the room 0.5 °C or more under it |
| `null` | nothing found if `days` is above 0; **not judged** if `days` is 0, and `reasons` says why |

- **Steps read**: 15 minutes, occupied days and hours, setpoint at comfort (15 °C at least), known and
  within 0.3 °C over the last 90 minutes.
- **Temperature**: the room sensor's when one is linked, else the head's own. The link is the one the bridge
  or the room's configuration declares, even to a sensor absent from the fleet. A step the sensor does not
  cover is skipped: unlike for `reading` (80 % rule below), the head's own never replaces it. So
  `temperature_source` can be `"head"` while this field kept to the sensor.
- **The room**: with several heads and no linked sensor, the mean of what **all** its heads read; else the
  same temperature. Its heads: those of the schedule group, and those the bridge puts in the same Danfoss
  room (`danfoss.room_id`), grouped or not; the volumes of §3.10 are not followed. A step where one of them
  has no usable value is skipped: none, covered, 30 °C or more, stuck, not in the circuit read, or listed
  in the room but absent from the fleet.
- **Days**: the steps of a day add up, in a row or not. 90 minutes flag the day. A head is named from 3
  flagged days and one third of `days`, the days judged. `flagged_days` is filled for a head named only.
  Both signs: the one with more flagged days is named, `closed_while_cold` when they are equal, and the
  other code is added to `reasons`.
- **Minimum**: 3 days and 12 hours judged.
- **Stuck temperature**: the same value (to 0.01 °C) for 6 hours or more while the valve moves by 5 % or more.
  The days whose occupied hours it touches are dropped. For a room sensor, the valve of any head read that
  shares it counts, and the day is dropped for all of them.

`reasons` of a head judged: `no_room_sensor` (confidence `low`; without it, `medium`), and the other code if seen
too. Of a head not judged: `hourly_means`, `no_valve_history`, `setpoint_not_read`, `setpoint_not_steady`,
`covered_without_sensor` (covered-radiator mode, as it is today, and no linked sensor), `sensor_history_missing`,
`no_temperature_history`, `suspect_temperature` (the head itself reads 30 °C or more), `temperature_frozen`,
`room_incomplete`, `not_enough_data`. Only the most frequent cause is given, after `not_enough_data` when part of
the steps could be judged. The whole field is null when there is nothing to judge: room not heated, or occupancy
unknown.

What to check first. `open_while_warm`: head covered or badly placed, heat from elsewhere, valve stuck open,
setpoint. `closed_while_cold`: **window or door open, or wrongly detected by the head** (open windows are not left
out), stuck valve pin, head badly mounted.

Limits:

- The thresholds come from one site over eight days, with faults added by calculation: they are not proven elsewhere.
  The 5 % of a stuck temperature is a choice.
- A valve that leaks while it reports closed is not seen.
- Without a room sensor the temperature is read beside the radiator.
- Heads outside a schedule group whose bridge gives no `danfoss.room_id` are each judged as if alone.
- A linked sensor is trusted as it is, even one that the heads do not follow. The room thermostat cannot tell: it
  shows that very sensor, and nothing read here says which temperature a head regulates on. The link is today's too.
- A covered-radiator mode that the bridge does not report counts as not covered, and the direct-cloud mode does not
  know which sensor is linked: the head is then judged on its own reading.

**"Heating" does not mean the same thing on the two bridges** (checked on records), which is why it is not used here.
On a Danfoss gateway it means roughly that the room is below its setpoint: a valve may be open while it says idle,
for example when preheating. On Zigbee2MQTT it means that the valve is open. Do not compare the two, nor add up
heating hours across bridges.

`throttle_candidate`: `well_served` in a circuit where another radiator is short of heat or late. `rise` is
the median over the mornings (3 at least) of the warm-up speed in the 3 hours before occupancy, valve
above 70 %, steps with the boiler relay off left out; `relay_checked` says whether the relay's
history was available.

**Readings of a circuit**, over all the readings of the heads judged, in this order:

| `reading` | Rule |
|---|---|
| `water_too_cold` | > 30 % of the readings fully open and > 15 % cold (more than 1 °C under the setpoint), on at least half of the radiators |
| `imbalance` | ≥ 10 % of the radiators short of heat or late (`short_heads`, `late_heads`) while ≥ 10 % of the readings are nearly closed (≤ 10 %); to be corrected before the heating curve |
| `water_too_hot_by_day` | the rule of `water_too_hot`, but the mornings are tight (below): do not lower the slope yet |
| `water_too_hot` | < 15 % fully open, median opening < 45 %, ≤ 15 % cold |
| `no_clear_sign` | none of these |
| `unknown` | fewer than 3 heads judged, fewer than 3 days, or occupancy unknown |

**The morning** (`morning`, with a time `ready_at` only, given or kept). Water that is too hot by day can be just enough
for the warm-up. So the readings of the first 30 minutes from `ready_at` are looked at too, for the
radiators judged and whose setpoint is then at comfort. A morning is **tight** when ≥ 15 % of them are
fully open or > 15 % are cold, that is when the water would not be "too hot" by the daytime rule. A
morning counts with 3 radiators read. `tight` is true from half of the mornings, and null under 3
mornings. Without that time nothing is assumed (the start of the setpoints' comfort is not the time
the rooms must be warm): `morning` is null. `water_too_hot` then carries the reason
`morning_not_checked`, as it does when `tight` is null. The journal (§3.8) does not check the mornings, even with a time kept.

**Calibration** (`calibration` of a head): whether it knows the travel of its valve, as its bridge last
published it (`adaptation_run_status`: `none`, `in_progress`, `found`, `lost`); null when it does
not tell (direct cloud, older bridge). It is today's state, not that of the days read. `none` and
`lost` give the reason `valve_not_calibrated`, on the head, and on the circuit when more than half of the
radiators judged are so.

The 90 / 0.5 / 50 / 20 / 25 / 70 % and 15 / 45 / 30 / 15 % thresholds come from the heating study of
the reference install. The others (half of the radiators, 10 % and 10 % for the imbalance, 75 %, 95 %,
15 °C, the rise of 0.2 °C in an hour, the whole of `no_rise`, the 30 minutes and the half of the mornings, and the minimum data) are choices of this integration, made with that single install's
figures in view: they are not proven elsewhere.

**Confidence.** `level` is `none` (reading `unknown`), `low` or `medium`. Reasons that lower it to
`low`: `few_days` (< 5), `gaps` (< 80 % of the expected readings), `setpoint_not_read`,
`suspect_temperature` (≥ 30 °C: head covered or badly placed), `temperature_near_radiator` (amply
served or too hot, judged without room sensors), `many_heads_excluded`, `hourly_means`,
`suspect_days` (a day the boiler was probably off is counted, see above; the reason is given on the
circuit and on every head read on such a day), `valve_not_calibrated`. For information:
`no_room_sensor`, `morning_not_checked`, `outdoor_and_water_temperature_unknown` (or
`water_temperature_unknown`, `outdoor_temperature_unknown` when only one is, §3.11), `not_verified_on_site`. With `none`:
`occupancy_unknown`, `no_valve_history`, `no_temperature_history`, `not_enough_data`,
`too_few_heads`.

**Where the history comes from.**

- Valve and temperature: the recorder's statistics. `"15min"` averages the 5-minute ones, which the
  recorder purges with the states (`recorder_keep_days`, 10 by default); `"hour"` reads the long-term
  ones, kept for good.
- Hourly means are not enough for every indicator. A valve open 45 minutes out of 60 is never "fully
  open" in an hourly mean, so the lack of heat is underestimated, and the warm-up speed is blurred.
  Mean opening, median and temperatures are reliable. Hence the default step and the `hourly_means`
  reason.
- Setpoint: the statistics of the thermostat's "active setpoint" sensor (§5.1), at the same step. A
  step they do not cover (before that sensor existed, or while it was disabled) is read in the
  recorded states of the thermostat, so no further back than `recorder_keep_days`. Without either,
  the reason is `setpoint_not_read`. The heads of a room share its setpoint.
- With a room sensor linked to the room, its temperature replaces the head's when its history is
  about as complete (`temperature_source`). The link is today's: a sensor moved during the period is
  not detected.

### 3.8 Journal of the adjustments made by hand (`Change`, 2.9.0)

The user turns a lockshield valve or changes a heating curve on site, then notes it. The journal
remembers, and compares the figures of §3.7 before and after. **Writing it writes nothing else**: no
head, relay or boiler is ever sent anything. Storage: `heating_journal.py`; comparison:
`heating_compare.py` (pure).

**Change** (`heating/journal`, newest first):

| Field | Meaning |
|---|---|
| `id`, `at` | identifier; instant of the adjustment, UTC ISO |
| `kind` | `radiator` (lockshield valve) or `curve` (heating curve of the circuit) |
| `circuit` or `targets` | the circuit, as in §3.7; the other one is `null` |
| `head_id` | the radiator; `null` for a `curve` |
| `circuit_name`, `head_name` | names on the day it was noted: still readable once the device is gone |
| `value_before`, `value_after` | free text, 60 characters at most (turns, a slope…). `value_before` may be empty |
| `note` | free text, 2000 characters at most |
| `exclude_days` | days left out of the comparison by the user (holidays) |
| `comparison` | the comparison of §3.9 that led to a `radiator` adjustment, or `null` (see below) |

**Comparison that led to it** (`comparison`): `{"places": [{"name": "Room 1", "heads":
[{"head_id": "…", "name": "Room 1 #1"}]}], "pair": ["<head id>", "<head id>"]}`. One place: its
radiators, and in `pair` the two the verdict designated (better served, then the other), or `null`.
Two places: in that same order, and no `pair`. In a request `heads` are ids only.

- It names radiators, not a room or a volume: **the grouping of that day is frozen**, whatever is
  divided otherwise since.
- The radiator adjusted is one of them, and all are in the circuit, or `invalid_comparison` /
  `unknown_target`.
- `update` without `comparison` keeps it while the kind and the circuit are the same and the radiator is one
  of them, and drops it otherwise; an explicit `null` removes it.

**Storage.** Home Assistant's `Store`, one versioned file per config entry
(`danfoss_ally_cloud.<entry_id>.heating_journal`), kept over restarts and updates, included in Home
Assistant's backups, deleted with the config entry. It is not in the diagnostics.

- Every write is read back: when the disk refuses it, the command answers `journal_not_saved` and the
  journal in memory stays as it was. (While Home Assistant is stopping, it writes at the very end and
  this check is not possible.)
- A file written by a newer version, or that cannot be read, is left untouched and the commands answer
  `journal_unavailable`. A file with invalid JSON is handled by Home Assistant itself: it is renamed
  `….corrupt.<timestamp>`, a repair is opened, and the journal starts again empty.
- The file is at version **1.2**. Version 1.1 (2.9.0 to 2.12.0) had no `comparison`: it is read without a
  loss, `comparison` is `null` and the summaries already taken still answer. Only the minor version
  changed, so an older integration still reads the file after a downgrade; it leaves the comparisons
  there, except that of an adjustment it corrects.

**Summary of the days before.** The recorder purges the detail after about 10 days, so three days
after an adjustment too little is left of the 14 days before it. The 15-minute figures of the days before (not the history
itself) are therefore stored with the change when it is noted, in the background; a failure does not
lose the change. The summary is used only while it still answers: same object, same days, same
`exclude_days` among them. A summary that is missing or no longer answers is taken again, as long as the detail is still
there: after every write to the journal, for all the changes (noting an older one can shorten the
days of another), and one minute after Home Assistant has started or the entry was reloaded.
For a change with a `comparison`, the summary also has the two periods and, for each radiator compared,
what §3.9 needs of it (setpoint, figures of each period, where its temperature is read): enough to make the comparison again without
the history. It is taken again when one of these radiators has no figures in it and is in the circuit,
and replaced only if that adds a radiator. When a new summary (other days, other `exclude_days`) has lost
a radiator gone since, the earlier one is kept beside it, never merged, and serves this comparison again as soon as its
days are those asked for.
No such summary is kept of the days after. With the default 10 days of recorder and no `cut`, the
detailed comparison therefore works until the 17th day; later both sides are read on hourly means.

**Days compared** (`heating/journal/compare`):

- up to 14 calendar days on each side. The day of the adjustment is on neither; "after" stops at
  yesterday. `more_until` is the last day that can still be added, or `null`.
- A side stops at the nearest other adjustment of the same circuit when at least 5 days are left
  (`cut`). Same circuit: the same `circuit`, or a head in common.
- The occupied hours found before are used after. Days the boiler was probably off are left out on
  each side (`left_out_days`, §3.7).
- The same `step` on both sides: shares read on 15-minute and on hourly means cannot be compared.
  `"15min"` when the summary above or enough detail exists (the whole side, or 7 days of it), else
  `"hour"`. When the detail gives no reading, `"hour"` is tried only if it can bring more days, and
  kept only if it gives one.

**Response**: `change_id`, `step`, `status`, `confidence` (`level`, `reasons`), `before`, `after`
(`null` when no whole day has passed), `other_changes` (ids), `cut`, `more_until`,
`recorder_keep_days`. A side: `first_day`, `last_day`, `days`, `start_hour`, `end_hour`,
`left_out_days` (dates), `circuit` (figures of §3.7; `short_heads` is a number that counts `late_heads` too, `setpoint` a mean)
and `head` (the radiator's figures, `rise` in °C/h; `null` for a `curve`). And `comparison`, below.

| `status` | Case |
|---|---|
| `comparable` | both sides are read |
| `not_attributable` | another adjustment of the circuit falls in the days compared or on the same day: confidence `none`, the figures are still given |
| `unknown` | a side has no reading: `before_unknown`, `too_early` (days can still be added) or `after_unknown`. Or the radiator is not heated on one side: `not_heated` alone |

There is **no "better" or "worse"**: the outdoor temperature is not known and **the weather is not
corrected**. `weather_not_corrected` is always among the reasons of a comparison. A milder week closes the
valves of a circuit exactly as a lower curve does, so a `curve` is never above `low`. For a radiator,
`medium` at most: the rest of the circuit over the same days shows what the weather did. Reasons that lower it
to `low`: `setpoint_changed` (≥ 0.5 °C), `sensor_changed` (head on one side, room sensor on the
other), `heads_changed` (curve: more than 10 % of the radiators counted differ), `days_left_out` (more days left out after than before: boiler off, or an
adjustment that leaves every room cold, the figures being the same), and those of §3.7. The
14, 5 and 7 days, 0.5 °C and 10 % are choices of this integration, not proven on site.

**The same comparison before and after** (`comparison` of the response; `null` when the change has
none): that of §3.9 made again on the days of each side, themselves cut in two periods, with the same rules.

```json
{
  "places": [{"name": "Room 1", "heads": [{"head_id": "a", "name": "Room 1 #1"}, {"head_id": "b", "name": "Room 1 #2"}]}],
  "pair": ["a", "b"],
  "step": "15min",
  "before": {
    "reading": "uneven", "favoured": "a", "short": "b", "doubts": [], "by_head": false,
    "items": [{"key": "a", "setpoint": 21.0, "valve_mean": 35.0, "gap": 0.1, "head_temperature": 24.0}, {"key": "b", "…": "…"}],
    "periods": [["2026-01-05", "2026-01-06"], ["2026-01-07", "2026-01-08"]],
    "difference": {"valve_mean": -55.0, "gap": 1.4, "head_temperature": 1.0}
  },
  "after": null,
  "left_out": [],
  "status": "unknown",
  "confidence": {"level": "none", "reasons": ["too_early"]}
}
```

- `pair`: the two put side by side, the same on both sides even when the verdict designates others after.
  Head ids for one place, `[0, 1]` for two, `null` with more than two radiators and none designated. `items` uses the same
  keys. `difference` is the first of `pair` minus the second. `by_head`: told apart by what their own heads read (§3.9).
- **The same radiators on both sides**: only those read on both, the others are in `left_out`
  (reason `heads_left_out` when they were read on one side only). When what is left no longer makes the
  comparison, neither side is given.
- It needs 4 occupied days on each side, 2 per period: it can be `too_early` when the change itself is
  already `comparable`. A side alone is still given. `step` is its own: when only the hourly means go far
  back enough for it, it is read on them, on both sides, and the radiator's figures keep the detail.
- `status`, `not_attributable` and the absence of "better" or "worse" are those above, and so is the confidence
  (`medium` at most). `low` with `setpoint_changed`, `sensor_changed`, `heads_left_out`,
  `days_left_out`, or a radiator whose own confidence is low.
- Compared by the openings on one side and by the heads on the other (a room sensor came or went):
  `unknown` with `sensor_changed`, and no `difference`.
- `volumes_changed`: these radiators are no longer grouped that way (§3.10; another name does not
  count). The figures do not change, since the grouping is frozen; the confidence is `low`, as the
  comparison is not the one the "Balancing" tab shows now. A radiator gone is not a change. `volumes_unavailable`: this cannot be known.

### 3.9 Radiators compared (`comparisons` of `HeatingAnalysis`, read only, 2.12.0)

A lockshield valve is set relatively: this radiator gives off more than that one. `comparisons` puts
two radiators of a room, or two rooms of the circuit, side by side; it ranks nothing over the whole
circuit. Computation: `heating_pairs.py` (pure).

```json
{
  "periods": [["2026-01-05", "2026-01-06"], ["2026-01-12", "2026-01-13"]],
  "rooms": [{
    "target": {"type": "room", "id": "…"}, "judged_heads": ["…", "…"], "setpoint": 21.0,
    "parts": [{"valve_mean": 62.0, "gap": -0.4, "head_temperature": null}, null],
    "reading": "uneven", "favoured": "<head id>", "short": "<head id>", "doubts": []
  }],
  "pairs": [{"rooms": [0, 3], "reading": "uneven", "favoured": 0, "short": 3, "doubts": ["very_cold"]}],
  "to_look_at": [[0, 3], [2]],
  "short_alone": [5],
  "bottlenecks": {"compared": 12, "places": [{"place": 5, "reading": "sometimes", "share": 0.35, "hours": 54.5, "days": 8, "held_days": 8}]}
}
```

- `rooms` has the order of `circuit.rooms`, and a room is designated everywhere by its position there.
  With `volumes: true` in the request, `rooms` are the **volumes** of §3.10 and a position is one in
  `comparisons.rooms`; everything said below of a room is then said of a volume.
  The reading of a room compares its radiators with one another; `pairs` compares two rooms, each as
  the mean of its radiators. A pair that cannot be judged (`unknown`) is left out of `pairs`.
- **Two periods**: the occupied days used are cut in two, the older ones and the newer ones. A
  difference, a lack of heat or a margin counts only when it shows **in both**. A radiator needs, in
  each, 2 occupied days and 6 hours of readings with the setpoint, or its part is null and it is not
  compared; nor is a radiator whose §3.7 reading is `unknown` or `not_heated`.
- **Better served**: not more open than the other (within 5 points), and either 0.5 °C or more
  closer to its setpoint, or 15 points or more less open and as warm (within 0.3 °C).
- **Heads that follow a room sensor**: gap and opening do not tell them apart. As soon as one radiator
  of a room follows a sensor, those of this room are compared by what their own head reads: the better
  served is 2 °C or more above the other, without being more open (within 5 points). A head whose own
  temperature is missing in a period makes the comparison `unknown`.
- **Lacks heat**: mean opening ≥ 70 % and at least 0.3 °C under the setpoint, or fully open and below
  the setpoint for half of the time (the clear lack of §3.7). Cold with a valve half
  open is a matter for the head, not for the flow.
- **Has some to give**: at the setpoint (within 0.3 °C), with a mean opening above 10 % (below, it
  takes next to nothing already) and up to 60 %, and not fully open and cold for half of a period. For radiators
  compared by their own head, only the opening counts: above 10 % and under 70 %. A room with a radiator
  that lacks heat has nothing to give.

| `reading` | Rule |
|---|---|
| `uneven` | `short` lacks heat, `favoured` is better served and has some to give |
| `no_spare` | the same, but `favoured` has nothing to give |
| `short_alike` | heat is lacking in both periods, and no confirmed difference explains it |
| `harmless` | `favoured` is better served; `short` never lacks heat |
| `not_confirmed` | a difference, or its lack of heat, in one period only |
| `all_open` | no clear difference, all at 80 % or more |
| `even` | no clear difference |
| `setpoints_differ` | setpoints more than 0.5 °C apart: two rooms, or radiators of several rooms in one volume (those of a room share one) |
| `unknown` | fewer than two radiators, or rooms, can be compared |

A room takes the reading of its most telling pair, `uneven` first, then `no_spare`: the radiator that
lacks the most heat, against the least open one; by their own head, the coldest against the hottest.
Then come `unknown`, when a head's own temperature is missing, and `short_alike`, as soon as one
radiator lacks heat. `favoured` and `short` are null for the other
readings, except `harmless`.

`doubts`, on `uneven`, `no_spare` and `harmless`: `very_cold` (2 °C or more under the setpoint in a
period: rather a window, an air extraction or a dead radiator), `suspect_temperature` (30 °C or more
on either side; read by the head itself when that is what is compared), `mixed_sources` (two rooms:
`favoured` is measured next to a radiator and `short` by a room sensor, so `favoured` may be cooler than
it looks).

`to_look_at`: for each room with a radiator that lacks heat, most missing degrees first, the one
comparison to open: `[room]` when it is `uneven` inside; else `[room that can give, room]`, with the
least open of those that can; else `[room]` if its radiators could be compared. When the first word
of the room's name ("E-0" in "E-0 Hall") is shared with another room (or the other half of a split room), only rooms with that same word
are proposed; its letters and digits alone count, so "E0" is "E-0". `short_alone`: the rooms left,
which lack heat with nothing to be compared with.

**Bottlenecks** (`bottlenecks`, 2.18.0): rooms (or volumes) that lack heat **at the very time** most of the
others have margin, so that hotter water for all would only make up for them. Where a pair compares means over
a period, this is told step by step over the occupied hours, and against the whole circuit. Computation:
`heating_bottleneck.py` (pure).

- **A step says nothing of a room**, and is left out, when a value of one of its radiators is missing or at 30 °C or
  more, the room is not heated or not at its comfort setpoint, the setpoint moved or was not known in the last
  90 minutes, or the boiler relay was off. These exclusions are only made here: the figures of §3.7 do not change.
- **Lacks heat**: every radiator ≥ 90 % open, more than 0.5 °C under the setpoint, and not up by 0.2 °C or more
  over the last hour (a late room is not a bottleneck as long as it warms up). **Has margin**: every radiator under 60 % and
  within 0.5 °C of the setpoint, or above.
- A step counts for a room when at least 2 others say something at that time; it counts as held when the room lacks
  heat and at least half of these others have margin. `compared`: the rooms with 3 days and 12 hours that count.
- `reading`: `clear` from 50 % of the time (`share`), `sometimes` from 20 %, on at least 3 days (`held_days`); below, the
  room is not listed. The most often first; `place` is its position in `rooms`.
- **Not known**: an open window or door, and a silent sensor, whose last value is recorded as if it were read. The
  thresholds were tried on 8 mild days of December on one install only.

**Not known**: which radiators share a riser, and whether the radiators of a Danfoss room share the
same air (toilets, floors of a staircase): the user can say it, §3.10. On an Ally gateway, load balancing may also bring the
openings of a room's heads closer to one another. The thresholds are choices of this integration, made
on one install: over two weeks of December there, the clear differences between rooms were found again
the second week 273 times out of 300, those between radiators of a room, by the opening alone, 9 times
out of 16. Hence the two periods.

### 3.10 Volumes (`Volume`): the radiators that share the same air

By default a Danfoss room is a volume. The user can split the radiators of a room, or put together
those of several rooms of a circuit. **It serves the comparisons of §3.9 only**: no Danfoss or
Zigbee2MQTT room, no schedule is changed, and nothing is sent to a device. Storage: `heating_volumes.py`;
division: `heating_pairs.divide` (pure).

**Volume** (`heating/volumes`): `{"id": "…", "name": "…", "heads": [{"head_id": "…", "name": "…",
"room": "<room id>"}]}`. `name` (60 characters at most) and `room` of a radiator are those of the day it was saved.

- **Only the volumes the user defined are stored.** A radiator in none of them stays with the rest of
  its room, under the name of the room. So nothing defined is exactly one room, one volume; and
  deleting a volume gives its radiators back to their rooms.
- **A radiator is in one volume only**: saving one takes its radiators out of the others, in the same
  write, and a volume left empty is dropped.
- `heating/volumes/save` replaces the name and all the radiators. They belong to the circuit given;
  one that has left it may only stay in a volume it was already in. A name is used once among the
  volumes and rooms of the circuit (`name_taken`), a room wholly taken by volumes included: it is back as soon as one
  of them is undone.

**Storage.** As for the journal (§3.8): a versioned `Store` per config entry
(`danfoss_ally_cloud.<entry_id>.heating_volumes`), every write read back (`volumes_not_saved`), a file that
cannot be read left as it is (`volumes_unavailable`), deletion with the entry, nothing in the diagnostics.
The file is never trimmed by itself: a head can be missing for a moment, after a start.

**In the analysis** (`volumes: true`), `comparisons.rooms` has first what is left of each room, in the
order of `circuit.rooms`, then the user's volumes by name. Each entry also has:

| Field | Meaning |
|---|---|
| `volume` | id of the user's volume; `null` for a room, or the rest of one |
| `name`, `head_ids` | its name and radiators. `target` is `null` for a user's volume |
| `absent` | `[{"head_id", "name", "known"}]`: its radiators this circuit does not have; `known`: the head is still there, on another circuit |
| `moved` | names of its radiators whose Danfoss room has changed since; they stay in it |

`parts` then have a `head_temperature`; each pair has `by_head`; and `comparisons` has
`lost_volumes` (`[{"volume", "name", "heads": [names]}]`: no radiator is known any more) and
`volumes_unavailable` (the file cannot be read: the rooms are used). Without `volumes: true`, the
answer is that of 2.12.0, so an older page still open is not misled by positions it does not know.

**What a volume made by hand changes in §3.9**

- A head **replaced** is a new head: it falls in the rest of its room, and the old one is `absent`.
- Radiators of several rooms may have **different setpoints**. Two more than 0.5 °C apart are not compared; `uneven` or `no_spare` between two others is
  still given. Otherwise the volume is `setpoints_differ`, even when two others are `harmless`: that would say that nobody
  lacks heat, of radiators that were not all compared. Such a volume
  has no mean (`setpoint` `null`) and does not compare with another.
- **A room sensor** serves a room, not a volume. As soon as one radiator of a volume follows one, all are
  compared by their own head. Two volumes that share a room served by a sensor would carry the same
  temperature: they are compared by their own heads too (`by_head`).
- **Near places** (`to_look_at`) come from the names of the radiators' Danfoss rooms, never from the name the user
  gave.

### 3.11 Water and outdoor temperature (`probes`, 2.15.0)

Two temperature sensors of Home Assistant, chosen by an administrator, read beside the valves: one
for the outdoor air, for every circuit; one for the water of each circuit that has a relay. **They
are only read**, nothing is sent to a device, and they change neither the reading of the circuit nor
that of a radiator. Storage: `heating_probes.py`; figures: `heating_weather.py` (pure).

**Choosing them** (`heating/probes/save`): `outdoor` and `water` are entity ids, or `null` for none; a
field not given is left as it is. `water` needs a `circuit`; `targets` only tell which account is meant.
A sensor must exist (`unknown_sensor`) and have a temperature unit and the state class `measurement`
(`not_a_temperature`): without it Home Assistant keeps no statistics. It is remembered by its registry
id when it has one, so renaming it changes nothing.

**The time the rooms must be ready** (`ready_at`, 2.17.0) is chosen by the same command and kept in the same
file: `HH:MM`, or `null` for none; one time for every circuit of the config entry. An analysis that does not give
`ready_at` uses it. The answer of `heating/analysis` has the time kept in `ready_at`, whatever the request gave
(the one used is in `morning`), `null` when none is kept or the file cannot be read.

**Storage.** As for the volumes (§3.10): a versioned `Store` per config entry
(`danfoss_ally_cloud.<entry_id>.heating_probes`), every write read back (`probes_not_saved`), a file that
cannot be read left as it is (`probes_unavailable`), deletion with the entry, nothing in the diagnostics.

**In the analysis**

- `probes`: `{"outdoor": Probe, "water": Probe}`, those that serve this circuit. `Probe` is `null` when
  none is chosen, else `{"entity_id", "name"}`, both `null` when the sensor was deleted since. `probes` is
  itself `null` when the file cannot be read; the fields below are then absent.
- Each day of `indicators.days` and `left_out_days` has `outdoor` and `water`: °C, means of the occupied
  hours, from the same statistics and step as the valves; `null` without a measurement. `outdoor` needs
  half of the steps of the day. `water` leaves out the steps with the boiler relay off; a step the relay's
  history does not cover is kept.
- The reason `outdoor_and_water_temperature_unknown` becomes `water_temperature_unknown` or
  `outdoor_temperature_unknown` when only one is missing, and goes away when both are known. The
  confidence level does not change.
- `indicators.slope`: `null` without an outdoor sensor, else:

```json
{
  "reading": "even", "reasons": ["few_days"],
  "colder": {"days": ["2026-01-05", "2026-01-06"], "outdoor": 1.9, "water": 66.8, "valve_median": 37.5, "full_open_share": 0.05, "cold_share": 0.12},
  "milder": {"days": ["2026-01-07", "2026-01-08", "2026-01-09"], "outdoor": 10.1, "water": 52.6, "valve_median": 33.2, "full_open_share": 0.09, "cold_share": 0.06}
}
```

**`slope`: do the valves work alike whatever the weather?** The days are split halfway between the coldest
and the mildest one, suspect days left out, and those with fewer than half of the usual valve readings; each day counts once.

| `reading` | Rule |
|---|---|
| `even` | median openings less than 10 points apart: the slope seems to follow the weather |
| `too_flat` | valves at least 10 points more open on the colder days: the water may not rise enough |
| `too_steep` | valves at least 10 points less open on the colder days: the water may rise too much |
| `unknown` | see `reasons`: `circuit_unknown`; `outdoor_not_read`; `weather_alike` (fewer than 2 days on a side, or less than 5 °C between the two means); `suspect_days` (the boiler was probably off on all of them); `valves_at_their_limit` (more than half of the readings fully open, or a median of 10 % or less, on both sides); `against_circuit` (the circuit is `water_too_hot` or `water_too_hot_by_day` while the valves say `too_flat`, or `water_too_cold` or `water_too_hot_by_day` while they say `too_steep`: two opposite directions are never given) |

`few_days`: fewer than 3 days on one side. It is a **direction, never a value**: sun, wind and people
count too, and balancing comes first (§3.7). These thresholds are choices of this integration, checked
against a single install: they are not proven elsewhere. The journal (§3.8) does not use the sensors, and
does not correct for the weather.

## 4. Cloud calls (`api/` layer)

All go through `CloudClient._request(api, version, body)`. Shapes observed on the app and replayed
on real hardware.

### 4.1 Weekly schedule

Common body: `{"devId": R, "gwId": G, "pid": <product id>, "resId": R, "resType": T}`.

| Target | `R` (= `devId`/`resId`) | `G` (= `gwId`) | `T` (= `resType`) |
|---|---|---|---|
| Room | `group_id` (string) | `group_id` (= `R`) | 2 |
| Isolated head | `devId` | `meshId` (the head's gateway `devId`) | 1 |

For an isolated head, `gwId` is the **`meshId`** (the gateway), **not** the head's `devId`: this is
the shape observed on the app and **replayed on real hardware**, implemented by `_resolve_target` in
`api/client.py` (`gw_id = dev.mesh_id or devId`, falling back to the `devId` if the `meshId` is
missing). The code remains the reference; this table was aligned on it on 2026-11-17 (an earlier
version of the contract said `gwId = devId` for an isolated head). **Confirmed on real hardware on
2026-11-17** (C0b trial, an ungrouped test head): a schedule write targeting the head
with `gwId = meshId` was accepted by the backend **and reached the hardware** (the Monday comfort
slot appeared in the head's schedule, re-read through the tunnel). `gwId = devId` for a schedule
write is **not** proven and must not be reintroduced blindly.

That proof holds for an isolated head **following its schedule**. On an isolated head the cloud
shows in `manual` (the cloud-side state of a head parked on a flat setpoint), three accepted calls
of 2026-11-19 — a slot written, `restore_schedule`, the slot cleared — had no effect for thirteen
minutes, then left the head in manual mode at the cloud's comfort value, asking for heat, with no
schedule. Which call did it is not known (`docs/isolated-head-schedule-writes.md`). Hence two
refusals before any send (§5.2): a schedule write to an isolated head that is not following a
schedule, and `restore_schedule` on any isolated head.

| Operation | API | Version | Body (in addition to the common body) |
|---|---|---|---|
| Read | `tuya.m.custom.wkf.week.timer.list` | 1.0 | — |
| Clear a day | `tuya.m.custom.wkf.week.timer.delete` | 1.0 | `loops` |
| Create a day | `tuya.m.custom.wkf.week.timer.create` | 1.0 | `loops`, `periods` |

- `loops`: 7-character mask, **Sunday first**: `1000000` = Sunday, `0100000` = Monday, …
  `0000001` = Saturday. One day per call.
- `periods`: a **JSON string** of a list `[{"startTime": "08:30", "endTime": "17:30"}]`.
- Read response: a list (sometimes under the `data` key) of
  `{"loops": "0100000", "loopData": [{"startTime": 510, "endTime": 1050, "mode": "at_home"}]}` — times
  in **minutes since midnight**, `mode` `at_home` = comfort slot. A day absent from the response is
  empty.
- Writing a day = `delete` then, if slots remain, `create`. An empty day = `delete` only.

### 4.2 Room DPs

`s.m.dev.group.dp.publish` v1.0, body `{"dps": "<JSON string>", "groupId": <integer>}`.

| Use | `dps` | Real effect |
|---|---|---|
| Comfort setpoint | `{"118": 210}` (tenths of °C) | applied; then R3 |
| Setback setpoint | `{"109": 140, "119": 140}` (both together, like the app) | accepted; then R3. ⚠ also applies `v` **at once** as the current setpoint, see below |
| Manual mode | `{"2": "manual"}` | applied, **erases the schedule** (R4) |
| End of return to schedule | `{"2": "at_home"}` | display only (R4, R5) |
| Room settings | `{"1": bool}` preheat, `{"30": bool}` lock, `{"116": bool}` window, `{"18": 210}` upper bound | applied in 5 to 10 min |

**Setback publish side effect (real hardware, 2026-11-19, a two-head test room, setback 14 → 13.5).**
Publishing `{"109": v, "119": v}` makes the heads apply `v` **immediately** as their current setpoint
(`OccupiedSetpoint` = `v`, `SetpointChangeSource` = `Externally`), **even in a comfort slot**. The
schedule rewrite that follows (R3) brings the slot's setpoint back 1 to 3 min later (`Schedule`
source). No thermal effect was observed over that window, but a setback edit in a comfort slot
does dip the setpoint briefly. Working hypothesis: DP 109 = the "now" setpoint, DP 119 = the setback
setting proper (to confirm before publishing DP 119 alone).

Head settings (DP 30 child lock, DP 116 window detection) — **real-hardware result W-3
(2026-11-19)**:

- **Grouped head**: set through its **room** with the group publish above (`{"30": bool}` /
  `{"116": bool}`), the proven path. ⚠ The setting applies to **every head of the room**; the
  integration's switch says so (`write_path: room`, `write_scope: room`, `room_head_count`).
  Measured 2026-11-19 (DP 30, a two-head room): applied on **both** heads in the cloud at
  T0 + ~15 s, well under the 5–10 min of R7.
- **Isolated head**: `tuya.m.custom.wkf.settings.change` (resType 1) is **accepted but never
  applied** for DP 30 / DP 116: the test head stayed locked more than 10 min, with `gwId = meshId` (the
  integration) and with `gwId = devId` (the MCP connector) alike — **addressing is not the cause**.
  Consistent with the connector's 2026-11-15 survey (DP 116 applied on 0 of 7 isolated heads).
  An app capture (emulator + frida, 2026-11-19) explains it: the app uses `settings.change` only for
  its "Settings" block `{"1", "118", "119", "121"}` (sent whole, `gwId = devId`), and toggles
  DP 30 on an isolated head with a **DP publish over Tuya cloud MQTT** (`publishDps`, topic
  `smart/mb/out/<gateway devId>`, protocol 2.3 frame) — no HTTP call. That MQTT path is **not
  implemented** (follow-up).

  Second capture, same day, going through **every** settings screen of an isolated head: **every**
  head setting goes through `publishDps` on Tuya cloud MQTT (topic `smart/mb/out/<gateway devId>`),
  none through an HTTP write route:

  | Setting (app) | `publishDps` |
  |---|---|
  | Preheat | `{"1": bool}` |
  | Child lock | `{"30": bool}` |
  | Open-window detection | `{"116": bool}` |
  | Mounting (vertical / horizontal) | `{"133": "Vertical" \| "Horizontal"}` |
  | Viewing direction | `{"101": bool}` |
  | Upper bound | `{"18": 210}` |
  | Lower bound | `{"27": 50}` (with `{"120": …}` when the pause setpoint must follow) |
  | Comfort setpoint | `{"118": 205, "16": 205}` |
  | Setback setpoint | `{"119": 145}` |
  | Pause setpoint | `{"120": 50}` |

  For preheat and the setpoints (`1`, `118`, `119`, `121`) the app **also** sends
  `settings.change` with the whole block (cloud-side store of the workflow), in addition to the
  MQTT publish: that HTTP call alone is not the write to the head.
- Hence, on an isolated head: window detection is written through the **local tunnel** (§4.4,
  W-4 ✅) when it is active and the head answers locally; otherwise through cloud MQTT when that
  channel is enabled and connected (below), and failing both the switch is **unavailable**.
  Measured 2026-11-19 (DP 116): the tunnel write is **immediate** (read back from the head at
  T0 + ~20 s), and the head reports it to the cloud in under a minute (per-device route); the
  integration marks the head for the post-command per-device read (R-3) so HA follows one poll later.
  The child lock has no tunnel path (the local read does not expose it).
- **Isolated head via Tuya cloud MQTT (`enable_cloud_mqtt`, OFF by default — 1.2.0).** The app's own
  path (`publishDps`) is reproduced: a protocol-2.3 frame `{"data":{"cid":<node>,"dps":{…}},
  "protocol":5}` encrypted (AES-GCM) with the gateway's localKey, published on
  `smart/mb/out/<gateway devId>`, over one MQTT connection opened from the integration's **own
  session** (distinct deviceId — coexists with the app, proven 2026-11-19). The write is **confirmed**
  by the gateway's inbound protocol-4 `{cid,dps}` echo on `smart/mb/in/<gw>` (or a cloud re-read),
  with a timeout and a clear error — never optimistic. **Validated on real hardware 2026-11-19: DP 30
  (child lock) on an isolated test head, confirmed in the cloud, the app and on the head; then
  DP 116, 18, 27 and 120, then DP 118 + 16 and DP 119 (2026-11-19/20), each by its own supervised
  write (table below).** When the
  echo does not come, the write is confirmed by one read of the head through the per-device route,
  else it fails. (Protocol details: docs/cloud-mqtt-channel.md.)

  Status of each DP on this path (`api/writes.py`):

  | DP | Setting | Status | Value check before sending |
  |---|---|---|---|
  | 30 | Child lock | **Proven** (`MQTT_WRITE_DPS`) | boolean |
  | 116 | Open-window detection | **Proven** (2026-11-19, read back through the local tunnel and in the app). The fallback of the tunnel route, see the routing below | boolean |
  | 18 | Upper setpoint bound | **Proven** (2026-11-19, tunnel and app) | tenths of °C, 20–35 °C, 0.5 step; not under the lower bound; must not exclude the comfort or setback setpoint |
  | 27 | Lower setpoint bound | **Proven** (2026-11-19, tunnel and app), alone and in one frame with DP 120 | tenths of °C, 5–20 °C, 0.5 step; not above the upper bound; must not exclude the comfort or setback setpoint |
  | 120 | Pause setpoint | **Proven** (2026-11-19, read back in the app and the cloud only: no tunnel read exists) | tenths of °C, 5–35 °C, 0.5 step. Also sent with DP 27, in the same frame, when the new lower bound is above the pause setpoint |

  | 118 + 16 | Comfort setpoint | **Proven** (2026-11-19/20, read back through the local tunnel — current setpoint and weekly schedule — and in the app), on a head following its schedule | tenths of °C within the head's own bounds, 0.5 step; refused unless the head's mode is `at_home` or `leaving_home`. `{"118": v, "16": v}` in one frame; only DP 118's confirmation is required |
  | 119 | Setback setpoint | **Proven** (2026-11-19, tunnel and app), on a head following its schedule | same check. `{"119": v}` alone (no DP 109) |
  | 1 | Preheat | **Candidate**, supervised write **not passed** (2026-11-20: the publish changed the cloud's DP 1, not the head, while the app's own toggle did reach it). Confirmed by the local tunnel only (attribute `0x0025`, bit 1): the gateway's echo and the cloud read are not accepted | boolean; the head must answer through the tunnel before anything is sent |
  | 120 | Pause setpoint | **Proven** (see above) | same check. `{"120": v}` |
  | 133 | Orientation (mounting vertical / horizontal) | **Candidate**, not tried. Confirmed by the local tunnel only (Danfoss attribute `0x4014`, the flag read back); the echo and the cloud's DP 133 are not accepted | exactly `"Vertical"` or `"Horizontal"`; the head must give its flag through the tunnel, and the flag and the cloud's DP 133 must agree under false = horizontal (Zigbee2MQTT's reading, not established) before anything is sent |
  | 101 | Viewing direction | **Candidate**, not tried. Confirmed by the per-device cloud route only (the echo is not accepted; the tunnel does not read the user-interface cluster); the proof that the head applied it is its display | boolean; the per-device route must give DP 101 before anything is sent |

  Observed during the 2026-11-19 writes, on an isolated head: raising the lower bound above the
  head's current setpoint does **not** move that setpoint (the head kept 5 °C under a 6 °C bound);
  lowering the bound again does **not** lower the pause setpoint that followed it up — it has to
  be written back on its own. The `{"27", "120"}` frame was applied (the bound moved and the pause
  setpoint followed); whether the app itself sends DP 120 in that situation was not observed, so
  the rule stays this project's reading of the capture.

  Comfort and setback belong to the app's settings block: after the MQTT publish is confirmed, the
  integration posts the **whole** block `{"1", "118", "119", "121"}` through
  `tuya.m.custom.wkf.settings.change` (`gwId` = the head's devId), built from the head's current
  values, as the app does. If a value of the block is unknown, nothing is sent at all. A block
  refused after a confirmed publish raises an error that says the head has the new value and the
  cloud store may not.

  **What an isolated head does with these writes** (supervised trial of 2026-11-19/20, one head
  following its weekly schedule, each point read through the local tunnel; detail in
  docs/first-write-procedure.md):

  - **No schedule rewrite is needed.** The head carries the new comfort or setback value into the
    matching transitions of its own weekly schedule, about a minute after the write (not yet 15 s
    after it). At the next comfort slot the head applied the new comfort value by itself. R3
    (rewrite the schedule after a setpoint change) stays a rule for **rooms** only.
  - **DP 16 sets the head's current setpoint at once**, with the setpoint source "external"; within
    five minutes the head is back on its schedule (source "schedule"). Outside a comfort slot the
    current setpoint therefore rises to the comfort value for a few minutes, with heat demand, then
    falls back to the setback value. Inside a comfort slot it stays at the new comfort value.
  - **DP 119 alone does not set the current setpoint at once** (unlike DP 109 for a room, above).
    During a setback period the head aligns its current setpoint by itself one to five minutes
    later, source "schedule".
  - The real preheat (attribute `0x0025`) and the schedule mode did not change, although the
    settings block carries DP 1.
  - **Not established**: the same writes on a head in manual mode or without a schedule. DP 16 is
    the head's effective setpoint; nothing observed says such a head would return to its previous
    setpoint. The integration therefore **refuses the comfort write** (the one that carries DP 16) unless the
    cloud reports the head in a schedule mode (`at_home` or `leaving_home`); the setback and
    pause writes, which carry no DP 16, are not restricted.

  The setpoints are `number` entities of an **isolated** head ("comfort setpoint", "setback
  setpoint", "pause setpoint"), present for every isolated head on a verified model while `enable_cloud_mqtt` is on. They are
  removed from the registry when their DPs close, like the bounds below.

  The **thermostat (`climate`) of an isolated head** is a second entry point to the same comfort
  and setback writes (§5.1): with `enable_cloud_mqtt` on and the link connected, a setpoint change
  writes the setting of the mode the cloud reports — comfort (DP 118 + 16) in `at_home`, setback
  (DP 119) in `leaving_home` — then the settings block, after checking the value against the
  head's own bounds. Other modes are refused. Everything above applies unchanged, in particular
  the effect of DP 16 outside a comfort slot.

  The bounds are `number` entities of an **isolated** head ("upper setpoint bound", "lower setpoint
  bound"), present for every isolated head on a verified model while `enable_cloud_mqtt` is on.
  When a number's DP is closed (`enable_cloud_mqtt` off, head grouped, or for a candidate: trial
  disarmed or moved to another head), the entity is no longer provided **and its
  registry entry is removed**, so nothing lingers as restored and unavailable. If the link merely
  failed to start, the entry is kept. A grouped head has no bound entity (no proven path here).
  With the v2 Companion (2.11.0), a `danfoss2mqtt` head has no "lower setpoint bound" when its
  bridge advertises the upper bound without the lower one (`danfoss.set_keys`): that is a grouped
  head, and no proven route writes a room's lower bound. An entity registered earlier is removed only
  while that bridge is connected; it comes back when the bound is advertised (head taken out of its
  room). A bridge that advertises neither bound proves nothing: the entity stays, unavailable.

  A candidate is implemented but not proven; it opens only for a supervised trial
  (docs/first-write-procedure.md), **on the one head designated in `cloud_mqtt_supervised_head`**,
  and that head's entity then carries `write_trial: true`. Every other head keeps its normal
  routing; with no head designated nothing is open.

  Routing of an isolated head's setting: a DP under supervised trial → cloud MQTT; else the local
  tunnel when it has a proven write for the setting and the head answers locally (window
  detection); else cloud MQTT for a proven DP (child lock, window detection); else unavailable. So
  window detection keeps the tunnel as its first route, and cloud MQTT is its fallback when the
  tunnel is not enabled or the head does not answer locally.
- `async_write_setting` remains only for the back-to-schedule `at_home` label of an isolated head
  (display only, R5).

### 4.3 State

`tuya.m.my.group.device.list` v1.0 (parameter `gid`) gives, per device, `dps["2"]` (displayed mode),
`dps["172"]`, `dps["149"]`, `dps["118"]`, `dps["119"]`. No extra call is needed for `HeadState`.

### 4.4 Local tunnel (Zigbee) — DP scales

Operations the cloud misses (one-off setpoint override, valve descaling, window-detection write,
multi-gateway survey) go through the **local Zigbee tunnel** (DP 198 → 199), implemented in
`api/local/tunnel.py`. The scales below are the ones observed on real hardware; they are the
reference, over the published product schema.

| DP / attribute | Meaning | Scale (over the tunnel) |
|---|---|---|
| DP 171 (`OccupiedSetpoint`) | one-off setpoint override ("now", outside the schedule) | **hundredths of °C (×100)**: `7.0 °C` → raw `700` |

> **DP 171 scale — hundredths, not `10⁰`.** The official product schema
> (`dp_schema_officiel.md`, see `docs/reuse.md`) announces a `10⁰` scale for DP 171; this is
> **wrong**. The integration and `pydanfoss_cloud.local.tunnel` (`setpoint_value` / `DP_SETPOINT`)
> encode the override in **hundredths of °C**, confirmed on real hardware on 2026-11-17 (C0 trial,
> a test head: an override to `7.0 °C` was published as raw `700` and read back by the
> head as `7`, idle — whereas a `10⁰` reading of `700` would have clamped to the upper bound and
> requested heat). Do not "correct" the code to the schema.

**Head settings written as Zigbee attributes (supervised trial, not proven).** Danfoss
manufacturer attributes of the thermostat cluster (`0x0201`, code `0x1246`), written with one
manufacturer-specific Write Attributes frame, as Zigbee2MQTT does, then read back through the
tunnel (`api/local/tunnel.py` `TUNNEL_SETTINGS`, `local_write.py`). Closed by default, on one
designated head only (§5.1, `docs/first-write-procedure.md`).

| Attribute | Meaning | ZCL type | Value over the tunnel |
|---|---|---|---|
| `0x4016` | radiator covered | boolean (`0x10`) | 0 / 1 |
| `0x4020` | regulation speed (Zigbee2MQTT `algorithm_scale_factor`) | uint8 (`0x20`) | 1 to 10 |
| `0x404B` | setpoint offset | int8 (`0x28`) | **tenths of °C**, −25 to 25 (−2.5 to 2.5 °C) — Zigbee2MQTT's scale, **not confirmed on real hardware** |
| `0x4010` / `0x4011` | valve exercise day / time | enum8 (`0x30`) / uint16 (`0x21`) | 0 Sunday … 6 Saturday (7 undefined) / minutes after midnight; written together (the `set_descaling` service's frame) |
| `0x4015` | external measured room sensor (Zigbee2MQTT `external_measured_room_sensor`) | int16 (`0x29`) | **hundredths of °C**, −8000 to 3500 (−80 to 35 °C); −8000 disables it; must be refreshed periodically on a real head |
| `0x4003` | external window open (Zigbee2MQTT `window_open_external`) | boolean (`0x10`) | 0 / 1 |
| `0x4032` | load balancing (Zigbee2MQTT `load_balancing_enable`) | boolean (`0x10`) | 0 / 1; gateway/room-managed on an Ally gateway |

**Multi-gateway survey (`get_local_survey` service, `danfoss_ally_cloud/local_survey` WebSocket
command).** Read-only, one thread per gateway, the heads of a gateway read one after the other
(~8 s for a head that answers, about 48 s for one that does not). Response:

```json
{
  "surveyed_at": "2026-11-20T10:00:00+01:00",
  "gateways": ["<gateway devId>"],
  "heads_total": 4,
  "attempted": 3,
  "reachable": 1,
  "not_read": 1,
  "not_addressable": { "<devId>": "no_node_id" },
  "heads": {
    "<devId>": { "comfort": 21.0, "setback": 17.0, "slots": {}, "…": "decoded attributes" },
    "<devId>": { "unreachable": true },
    "<devId>": { "unreachable": true, "not_read": true }
  }
}
```

- Every head of the account is accounted for: `heads_total` = `attempted` + the heads of
  `not_addressable`; it is the number of heads the cloud lists for the account.
- `attempted`: the heads the tunnel can address (a Zigbee node id and a gateway whose local key
  was fetched); the same heads have a preheat switch. Each one has an entry in `heads`.
- `not_addressable`: the others, with the reason — `no_node_id` (the cloud gives no node id for
  the head) or `no_gateway_key` (its gateway is unknown, or its key was not fetched).
- `reachable`: attempted heads that answered. `unreachable: true` alone = asked, no answer.
- `not_read`: attempted heads the survey did not get to before its time limit (60 s + 60 s per
  head of the busiest gateway); flagged `not_read: true`, they were not asked at all. Until
  1.2.0-rc4 the limit was a flat 60 s per gateway and those heads were **absent** from the response
  (91 heads returned for a 99-head fleet, 2026-11-19).

### 4.5 Holiday (read + gated write)

The holiday **read** and the holiday **set / exit** routes both run through the app's runtime
mini-program (`miniAppId=tygzekxso4ca8h1e0q`); the plaintext bodies were captured on 2026-11-18 and
replay on the bare path-1a channel (the MiniApp envelope fields — `channelType`, `miniAppId`,
`miniAppVersion` — are unsigned extras, confirmed for the reads and **to confirm on real hardware for
the writes**). R5 still holds: `holiday` published via DP 2 is only a **label**; these
`solution.wkf.vacation.*` routes are the real lever.

Read routes (replayed read-only by the MCP connector `vacances`):

| Operation | API | Version | Body | Returns |
|---|---|---|---|---|
| Holiday on record for a home (in progress **or planned**) | `tuya.m.solution.wkf.vacation.detail` | 1.0 | `{"homeId": "<gid>"}` | detail dict, `{}` if none |
| Rooms covered by the holiday | `tuya.m.solution.wkf.vacation.rooms.list` | 1.0 | `{"homeId": "<gid>"}` | list of rooms (optional) |

A non-empty `vacation.detail` means a holiday is **on record**, in progress **or planned**: measured
2026-11-19, a holiday planned two weeks ahead came back as `{startDate, startTime, endDate, endTime,
temperature: 145, roomList, isRunning: false, vacationType: 3}`. **`isRunning`** tells them apart
(§3.4b `active` / `scheduled`). The fields are otherwise passed through as read by the cloud (no
re-interpretation). DP 121 (`holiday_setting`) is the per-head
holiday setpoint, decoded already (§4.3, `setpoints.holiday`).

Write routes (captured 2026-11-18; **GATED** — see §5.2, `enable_vacation_write`, off by default).
Two modes (DP 2 `holiday` vs `holiday_sat`). Real-hardware status (2026-11-19):

- `plan.leave` ✅ and `cancel` ✅ — a holiday planned on **one room** (`roomIds` = that room only),
  `vacationType` 3, shown at once in `vacation.detail` (and in the app, dates and temperature as
  sent); `cancel` cleared it for the whole **home** (it takes no room list).
- `plan.athome` and `leave.now` — **not validated** on real hardware yet.

| Operation | API | Version | Body |
|---|---|---|---|
| Away (fixed temp) | `tuya.m.solution.wkf.vacation.plan.leave` | 1.0 | `{"startDate":"YYYYMMDD","startTime":"HH:MM","endDate":"YYYYMMDD","endTime":"HH:MM","temperature":"<tenths, string>","homeId":"<gid>","roomIds":"<csv roomId>","timeZoneId":"Europe/Paris"}` |
| At home (follows Saturday) | `tuya.m.solution.wkf.vacation.plan.athome` | 1.0 | `{"startDate","endDate","homeId","roomIds","timeZoneId"}` — no temperature/times |
| Cancel a planned holiday | `tuya.m.solution.wkf.vacation.cancel` | 1.0 | `{"homeId","timeZoneId"}` |
| End an in-progress holiday | `tuya.m.solution.wkf.vacation.leave.now` | 1.0 | `{"homeId","roomIds","temperature":<tenths, int>,"timeZoneId"}` |

- `temperature` is tenths of °C: a **string** in `plan.leave`, an **integer** in `leave.now`.
- A vacation is set per **home** (`homeId` = gid), scoped to a **`roomIds`** csv (the app sends all
  the home's rooms; the integration does the same unless given a room list).
- **Edit = re-post** `plan.leave`/`plan.athome` (idempotent per home); there is no separate edit
  route. `plan.athome` needs a Saturday program on the rooms (the app blocks it otherwise).

### 4.6 Boiler relay

A **boiler relay** is a standalone Zigbee switch (Tuya `category` `kg`, one per home), not attached to
a room/group. Its single DP `1` = on/off. The useful control is *which rooms drive it* (the relay
follows the heat demand of the rooms **linked** to it, a server-side Danfoss function).

| Operation | API | Version | Body | Notes |
|---|---|---|---|---|
| Relay state | `tuya.m.my.group.device.list` | 1.0 | `gid` (URL param) | filter `category == "kg"`; `dps["1"]` = on/off |
| Rooms driving the relay (read) | `m.life.solution.wkf.reference.room` | 1.0 | `{"devId": R, "gwId": R}` | `[{roomId, roomName, enable, cancel}]`; **linked** = `enable` and not `cancel` |
| Link / unlink a room (write) | `m.life.solution.wkf.reference.edit` | 1.0 | `{"devId": R, "gwId": R, "roomId", "status": "bind"\|"unbind"}` | one room per call; **real-hardware validation required** |

- `gwId == devId` of the relay (not a `meshId`) for both relay calls — observed on the app, proven on
  the read path (2026-11-15); the write (`reference.edit`) is captured and **validated on real
  hardware** (2026-11-18, unbind then rebind of a room on the relay — see §5.2).
- **There is no manual relay on/off in the app (confirmed 2026-11-18).** The relay state is
  **automatic**: the Danfoss server computes it from the heat demand of the rooms **linked** to the
  relay. The app offers no DP `1` on/off control at all; it only lets you choose which rooms drive the
  relay (`reference.edit`). So a device-level DP `1` publish is **not** merely uncaptured — it does not
  exist as an app action, and forcing it is **out of contract** (§7). Reading the DP `1` state is in
  contract; the only write lever is the room↔relay link.

### 4.7 Room management

A **room** is a Tuya room (`type` 4); grouping ≥ 2 heads of the same type into a room creates the
schedule-group (`type` 5) that §1 and §4.1 drive. Routes captured and **validated on real hardware**
by the MCP connector (`smartlife.m.*` family; the APK also exposes the `thing.m.*` twins):

| Operation | API | Version | Body | Returns |
|---|---|---|---|---|
| Room map (name ↔ roomId) | `m.life.group.room.map.get` | 1.0 | `{"gid": G}` | `{"rooms": [{id, name}]}` |
| Create a room | `smartlife.m.room.add` | 2.0 | `{"gid": G, "name": N}` | `{"id": roomId}` |
| Rename a room | `smartlife.m.room.update` | 1.0 | `{"roomId": R, "name": N}` | — |
| Delete a room | `smartlife.m.custom.wfk.room.dismiss` | 1.0 | `{"roomId": R}` | — (heads become ungrouped) |
| Set a room's heads | `smartlife.m.custom.wkf.device.relations.selected.save` | 1.0 | `{"bizs": [{"id": devId, "type": 6}], "onlyParent": true, "parentId": R, "parentType": 4}` | — |

- **Attach / detach REPLACE the whole member list**: the backend sends `current ∪ added` to attach and
  `current − removed` to detach; it snapshots the previous membership for restoration. The current
  members are read from the **schedule-group** membership (not by name), so they are correct even
  when the names below diverge. The write addresses the **room (type 4)** via `parentId`.
- **Room (type 4) vs implicit schedule-group (type 5).** Grouping ≥ 2 compatible heads creates an
  *implicit* schedule-group (`m.light.room.implicit.group.*`). When a room is created **through the
  API**, Tuya auto-labels that group `"<room name> Group"`, so the group name the integration tracks
  (from `group.device.group.list`, §4.1) can differ from the room name (from `room.map.get`). Rooms
  created **in the app** keep identical names. Observed on real hardware 2026-11-18.
- **Room ↔ schedule-group mapping is by name** (the only link the API exposes), tolerant of that
  `" Group"` suffix: the backend matches the room on the group name, then on the group name with a
  trailing `" Group"` removed.
- **`rename_room` renames the room (type 4) only.** The implicit schedule-group may keep its old
  `"<old name> Group"` label until Tuya re-derives it; the integration's room device name follows the
  group name, so it can lag a rename. No schedule-group rename API is known.
- These writes mutate the live account structure (regrouping/ungrouping heads changes shared
  schedules) → **real-hardware validation required** before use. create / rename / delete are
  validated on real hardware (2026-11-18, shipped in 0.5.0). **Attach / detach return in 0.6.1**; the
  replace-list effect on the implicit group is validated in situ on the running install (the
  room-vs-group duality above is the reason it could not be validated pre-release).

## 5. What the integration exposes

### 5.1 Devices and entities

- One **device per room**, with: a `binary_sensor` "schedule active" (true if all its heads have
  `schedule_active`), `number` comfort setpoint and setback setpoint (write = publishing the DP +
  rewriting the schedule, R3), a `sensor` "inconsistent heads" (count).
- Per head: a `binary_sensor` "schedule active" (DP 172, diagnostic category).
- Per head, read only, diagnostic category: a `binary_sensor` "heat required" (DP 162
  `heat_supply_request`) and a `binary_sensor` "mounting mode" (DP 149, on = the head is in
  mounting mode and does not regulate). Both are unknown when the cloud does not carry the DP,
  and unavailable while the head is offline. The head's `battery` sensor is in the diagnostic
  category too. These follow Zigbee2MQTT's `heat_required`, `mounted_mode_active` and `battery`
  (`docs/zigbee2mqtt-alignment.md`).
- Per head the local tunnel can address (same heads as the preheat switch), read only, diagnostic
  category: two enum `sensor` entities read from the frame of the local preheat survey, at no
  extra traffic. "Programming mode" (attribute `0x0025`: `setpoint`, `schedule`,
  `schedule_with_preheat`, `eco`) and "setpoint change source" (attribute `0x0030`: `manual`,
  `schedule`, `externally`). Attribute `raw`: the value the head gave. Unavailable until the
  tunnel has an answer from the head and while the head is offline; unknown on an unlisted raw
  value. They refresh at the survey's pace and after a preheat write. No write: setting the
  programming mode to `setpoint` is the manual switch of R4.
- For the same heads, read only, diagnostic category: the Danfoss settings attributes, read by a
  separate tunnel pass at most once every 24 hours (and once after each start), right after a
  preheat survey. `sensor` "window state" (`quarantine`, `closed`, `hold`, `open`,
  `external_open`), `sensor` "adaptation run" (`none`, `in_progress`, `found`, `lost`) and
  `binary_sensor` "radiator covered" are enabled by default; `sensor` "orientation"
  (`horizontal` / `vertical`), "regulation speed", "setpoint offset" (°C), "valve exercise day"
  and "valve exercise time" are disabled by default. Attributes `raw` and `read_at` (UTC time of
  the read that gave the value). Unavailable until read once and while the head is offline; a
  head that misses a pass keeps its last value. Value tables and their real-hardware status:
  `docs/zigbee2mqtt-alignment.md` §6.
- Only on the head designated for a supervised trial, while the trial of the DP is armed
  (`enable_cloud_mqtt` on, DP ticked, isolated head of a verified model), config category: a
  `switch` "viewing direction" (DP 101, state = the cloud's DP 101, unavailable when absent) and a
  `select` "mounting orientation" (`horizontal` / `vertical`, DP 133, also needs the local tunnel;
  state = the head's flag `0x4014` read through the tunnel, the cloud's value in `cloud_value`;
  unavailable after a write that was sent and not confirmed, until the head is read again).
  Attributes `write_path`, `write_scope`, `write_trial`, and the last attempt's `trial_result`,
  `trial_at`, `trial_error`. Removed from the registry when the trial is disarmed. Writes and
  their confirmation: §4.2; procedure: docs/first-write-procedure.md.
- Only on the head designated in `local_supervised_head`, for the settings ticked in
  `local_supervised_settings`, with `enable_local` on, a verified model and a head the tunnel can
  address (grouped or isolated), config category: `switch` "radiator covered setting"
  (`0x4016`), `number` "setpoint offset setting" (−2.5 to 2.5 °C by 0.1, `0x404B`) and
  "regulation speed setting" (1 to 10, `0x4020`), `select` "valve exercise day setting"
  (`monday` … `sunday`, `0x4010`) and `time` "valve exercise time setting" (`0x4011`). State =
  the head's value read through the tunnel (daily pass, or the read-back after a write), never
  the value written; unavailable while offline, while the tunnel cannot reach the head, and after
  a write whose read-back failed, until the head is read again. A write validates the value,
  writes the attribute (day and time together, the other half read from the head first), reads
  the head back and raises on a rejection, a disagreeing read-back or no read-back. Attributes
  `write_path: local`, `write_scope: head`, `write_trial: true`, `raw`, `read_at`, and the last
  attempt's `trial_result`, `trial_at`, `trial_error`. Removed from the registry when the trial
  is disarmed. Procedure: docs/first-write-procedure.md.
  Three further settings share this gate (batch C3, same channel, not proven): `number` "external
  room sensor setting" (−80 to 35 °C by 0.1, `0x4015`, hundredths of °C; **−80 °C disables it**;
  must be refreshed periodically on a real head), `switch` "external window open setting"
  (`0x4003`) and `switch` "load balancing setting" (`0x4032`, gateway/room-managed on an Ally
  gateway, exposed for completeness).
- **Danfoss Ally™ Room Sensor** (014G2480, Tuya category `wsdcg`): its own device, three read-only
  sensors from the cloud device list — `temperature` (DP 1), `humidity` (DP 2) and `battery` (DP 4,
  diagnostic). No write. Unavailable while offline. (`docs/zigbee2mqtt-alignment.md` §4.)
- **Thermostat (`climate`)**: no `comfort` / `setback` / `holiday` preset tied to DP 2 (R5).
  **Durable setpoint write at the room level**: in modes `comfort` (`at_home`) and `setback`
  (`leaving_home`), changing the temperature publishes the setpoint on the group then rewrites one
  schedule day (R3) — the same path as the `number` entities above (`async_set_room_setpoint`,
  proven on real hardware 2026-11-16, PR #10). Outside these modes the write fails cleanly (an error
  rather than a misleading value). The room's `number` entities offer the same setting, per room.
- **Thermostat of an isolated head**: its target temperature is the head's **active** setpoint
  (DP 171). It is **read-only** while `enable_cloud_mqtt` is off (the default): no HTTP setpoint
  write is proven for a head outside a room, and a change is refused with a clear error. With
  `enable_cloud_mqtt` on and the link connected, a change in mode `at_home` or `leaving_home` is
  written over Tuya cloud MQTT (§4.2); other modes are refused. Attributes:
  - `write_path`: `cloud_mqtt` when a setpoint change would be sent right now, `none` when it
    would be refused (option off, link down, gateway unknown to the link, unverified product, head
    in a room, mode outside `at_home` / `leaving_home`);
  - `write_setting`, present only with `write_path: cloud_mqtt`: `comfort` or `setback`, the
    setting a change would write. It follows the mode the cloud reports, which is a label (R5): it
    names the setting written, not the slot the head's schedule is in.

  A comfort write when the head is not in a comfort slot changes the comfort setting and, through
  DP 16, the current setpoint: 1 to 5 minutes of heat demand, then the head goes back to its
  schedule's value by itself (2026-11-19, §4.2). The target temperature then shows the schedule's
  value again; the value written is in `setpoints.comfort`. The head's "comfort setpoint" and
  "setback setpoint" numbers write the same settings without depending on the reported mode.
- **Active setpoint (read only)**: per thermostat (room, or isolated head), a `sensor` "active
  setpoint" with the same value as the thermostat's `temperature` attribute, unavailable when the
  thermostat is. Unique id `<group id or head id>_active_setpoint`. It carries `state_class:
  measurement`, so Home Assistant keeps the setpoint in its long-term statistics, which it does not
  do for a climate attribute. Diagnostic category: it must not be taken for a measured temperature
  (§8.3). A grouped head has none: its setpoint is its room's. Not to be confused with the `setpoint`
  sensors of the v1 MQTT publisher (platform `mqtt`, unique id `danfoss_ally_cloud_<head id>_setpoint`).
- **Entities follow the topology at runtime**, with no reload: a room that appears gets its
  thermostat, active setpoint and numbers; a head that becomes isolated gets its own thermostat and
  active setpoint (and its isolated-head numbers when `enable_cloud_mqtt` is on); a head that joins a room loses them. A
  room's entities are removed only on positive evidence that the room is gone
  (`DanfossCoordinator.room_retired`: complete device list, complete topology read, room no longer
  listed). On a partial or degraded read they stay, unavailable, so that the entity ids, names and
  areas set by the user survive it.
- **Holiday (read only)**: per home, a `binary_sensor` "holiday active" (on only while a holiday is
  **in progress**, `isRunning`; attribute `scheduled` for a planned one, `detail` the raw record)
  and a `sensor` "holiday setpoint" (the temperature of the holiday on record, in progress or
  planned, `null` if none). No holiday *write* entity (§4.5, §7).
- **Boiler relay (read only)**: per relay device (`category` `kg`), a `binary_sensor` "boiler relay"
  (DP `1`; **unavailable while the relay is offline**, the cloud then keeps its last DP `1`) and a
  `sensor` "rooms calling for heat" (count of linked rooms, an account configuration: it stays
  available while the relay is offline). No relay on/off *switch*
  (the device-level write is uncaptured, §4.6, §7); the room ↔ relay link is changed via
  `set_relay_room` (§5.2).

### 5.2 Actions (services)

Domain `danfoss_ally_cloud`. Write actions **refuse a non-administrator user** (`Unauthorized`). All
take `config_entry_id` when several accounts are configured.

| Action | Fields | Response | Effect |
|---|---|---|---|
| `get_rooms` | — | `{"rooms": [Room]}` | read |
| `get_schedule` | `target`, `refresh` (bool, default false) | `Schedule` | read (cache, or cloud if `refresh`) |
| `set_schedule` | `target`, `days` (one or more days) | `WriteJob` | validate R1, write the given days. Isolated head: only if it follows a schedule (below) |
| `copy_schedule` | `source`, `targets` (list), `days` (optional) | `{"jobs": [WriteJob]}` | copy the schedule. Every target is checked before the first is written |
| `restore_schedule` | `target` (room) | `WriteJob` | R4: rewrite the 7 days then publish `at_home`. Refused on an isolated head (`isolated_restore_unproven`) |
| `get_write_job` | `job_id` | `WriteJob` | read |
| `get_holiday` | — | `{"holidays": [Holiday]}` | read |
| `get_relays` | — | `{"relays": [Relay]}` | read |
| `get_overview` | — | `FleetOverview` (§3.6) | read |
| `get_room` | `target` (room) | `{"room": Room, "schedule": Schedule}` | read |
| `create_room` | `name`, `devices` (list of devId), `home` (optional gid) | `{"room_id": "…"}` | create a room + attach heads. The room must be created in the heads' home (else it stays empty): `home` selects it, otherwise it is inferred from the devices (a single shared home must resolve, else `ambiguous_home` → pass `home`) |
| `rename_room` | `target` (room), `name` | `{"room_id": "…"}` | rename |
| `delete_room` | `target` (room) | `{"room_id": "…"}` | delete (heads ungrouped) |
| `attach_heads` | `target` (room), `devices` | `{"room_id": "…", "heads": […]}` | add heads (replaces list) |
| `detach_heads` | `target` (room), `devices` | `{"room_id": "…", "heads": […]}` | remove heads |
| `set_relay_room` | `relay` (devId), `target` (room), `linked` (bool) | `{"relay": "…", "room_id": "…", "linked": bool}` | link/unlink a room to the boiler relay |
| `set_vacation` | `home` (gid), `start_date`/`start_time`/`end_date`/`end_time`, `temperature` (°C), `rooms` (optional), `time_zone` (optional) | `{"home", "mode": "away", …}` | **GATED** away holiday (`vacation.plan.leave`) |
| `set_vacation_at_home` | `home`, `start_date`, `end_date`, `rooms` (optional), `time_zone` (optional) | `{"home", "mode": "at_home", …}` | **GATED** at-home holiday (`vacation.plan.athome`) |
| `cancel_vacation` | `home`, `time_zone` (optional) | `{"home", "cancelled": true}` | **GATED** cancel a planned holiday (`vacation.cancel`) |
| `end_vacation` | `home`, `temperature` (°C), `rooms` (optional), `time_zone` (optional) | `{"home", "ended": true, …}` | **GATED** end a running holiday now (`vacation.leave.now`) |

**Schedule write to an isolated head** (`target.type = device`, §4.1). Refused with
`head_not_following_schedule`, before any send, unless the head is online, the cloud shows it in a
schedule mode (DP 2 `at_home` or `leaving_home`), the cloud's DP 172 does not report it without its
schedule bit, and — when the local tunnel is enabled and the head answers — bit 0 of attribute
`0x0025` is set (one short read; a head that does not answer locally is judged on the cloud alone).
A room target has no such check.

`set_schedule` touches only the given days; the others stay as they are in the cloud. The room
write actions and `set_relay_room` refuse a non-administrator (`not_admin`); they are gated on
real-hardware validation (they mutate the live account / the boiler's heat demand).

The four `*_vacation*` actions are **doubly gated**: admin-only, **and** behind the
`enable_vacation_write` option (off by default) — they raise `vacation_disabled` until it is turned
on for a supervised real-hardware validation session. Values are validated before any send
(`YYYYMMDD` / `HH:MM`, chronological period, setpoint bounds).

### 5.3 WebSocket commands (for the frontend)

| Type | Fields | Response | Rights |
|---|---|---|---|
| `danfoss_ally_cloud/info` | — | `{"version": "<integration version>", "local_enabled": bool, "is_admin": bool}` | all |
| `danfoss_ally_cloud/rooms` | `entry_id` (optional) | `{"rooms": [Room]}` | all |
| `danfoss_ally_cloud/schedule/get` | `target`, `refresh` | `Schedule` | all |
| `danfoss_ally_cloud/schedule/validate` | `days` | `{"valid": bool, "errors": [Error], "transitions": {"mon": 3, …}}` | all |
| `danfoss_ally_cloud/schedule/set` | `target`, `days` | `WriteJob` | administrator |
| `danfoss_ally_cloud/schedule/restore` | `target` | `WriteJob` | administrator |
| `danfoss_ally_cloud/jobs/subscribe` | — | `WriteJob` events on every change | all |
| `danfoss_ally_cloud/holiday` | `entry_id` (optional) | `{"holidays": [Holiday]}` | all |
| `danfoss_ally_cloud/relays` | `entry_id` (optional) | `{"relays": [Relay]}` | all |
| `danfoss_ally_cloud/overview` | `entry_id` (optional) | `FleetOverview` (§3.6) | all |
| `danfoss_ally_cloud/heating/circuits` | `entry_id` (optional) | `{"circuits": [Circuit]}` (§3.7) | all |
| `danfoss_ally_cloud/heating/analysis` | `circuit` or `targets`, `step`?, `period_days`?, `days`?, `exclude_days`?, `start_hour`?, `end_hour`?, `ready_at`?, `volumes`? | `HeatingAnalysis` (§3.7) | all |
| `danfoss_ally_cloud/heating/probes/save` | `outdoor`?, `water`? (entity id, or `null` for none), `ready_at`? (`HH:MM`, or `null`), `circuit` or `targets`? | `{"outdoor": Probe, "water": Probe, "ready_at": "08:30"}` (§3.11) | administrator |
| `danfoss_ally_cloud/heating/volumes` | `entry_id` (optional) | `{"volumes": [Volume]}` (§3.10) | all |
| `danfoss_ally_cloud/heating/volumes/save` | `name`, `heads` (ids), `circuit` or `targets`, `volume`? (id: change that one) | `{"volume": Volume}` | administrator |
| `danfoss_ally_cloud/heating/volumes/delete` | `volumes` (ids) | `{"volumes": ["…"]}`, those deleted | administrator |
| `danfoss_ally_cloud/heating/journal` | `entry_id` (optional) | `{"changes": [Change]}` (§3.8) | all |
| `danfoss_ally_cloud/heating/journal/compare` | `change` | comparison (§3.8) | all |
| `danfoss_ally_cloud/heating/journal/add` | `kind`, `at`, `circuit` or `targets`, `head` (radiator), `value_after`, `value_before`?, `note`?, `exclude_days`?, `comparison`? | `{"change": Change}` | administrator |
| `danfoss_ally_cloud/heating/journal/update` | `change`, and every field of `add` | `{"change": Change}` | administrator |
| `danfoss_ally_cloud/heating/journal/delete` | `change` | `{"id": "…"}` | administrator |
| `danfoss_ally_cloud/room/get` | `target` | `{"room": Room, "schedule": Schedule}` | all |
| `danfoss_ally_cloud/room/create` | `name`, `devices` | `{"room_id": "…"}` | administrator |
| `danfoss_ally_cloud/room/rename` | `target`, `name` | `{"room_id": "…"}` | administrator |
| `danfoss_ally_cloud/room/delete` | `target` | `{"room_id": "…"}` | administrator |
| `danfoss_ally_cloud/room/attach` | `target`, `devices` | `{"room_id": "…", "heads": […]}` | administrator |
| `danfoss_ally_cloud/room/detach` | `target`, `devices` | `{"room_id": "…", "heads": […]}` | administrator |
| `danfoss_ally_cloud/relay/set_room` | `relay`, `target`, `linked` | `{…}` | administrator |
| `danfoss_ally_cloud/vacation/set` | `home`, `start_date`/`start_time`/`end_date`/`end_time`, `temperature`, `rooms`?, `time_zone`? | `{…}` | administrator (GATED) |
| `danfoss_ally_cloud/vacation/set_at_home` | `home`, `start_date`, `end_date`, `rooms`?, `time_zone`? | `{…}` | administrator (GATED) |
| `danfoss_ally_cloud/vacation/cancel` | `home`, `time_zone`? | `{…}` | administrator (GATED) |
| `danfoss_ally_cloud/vacation/end` | `home`, `temperature`, `rooms`?, `time_zone`? | `{…}` | administrator (GATED) |

The WebSocket commands and the actions share the same implementation: one function per operation.

**Which account a command applies to.** Every command accepts an optional `entry_id`, which always
decides. With a single account it is not needed. With several accounts and no `entry_id` (the
Lovelace cards), the account is the one that owns what the command addresses: its `target` (room
or head), `targets` (all of them), `circuit`, `change`, `relay`, `devices` (all of them) or `home`. When that does not resolve:

- a **read** is answered from the first account;
- a **write** (every command reserved for administrators) is refused with `ambiguous_entry` and
  nothing is sent: a write never lands on an account chosen by default. It is also refused when
  more than one account claims the command.

### 5.4 Errors

Shape: `{"code": "…", "message": "…", "day": "mon" | null}`. The message is translated; the code is
stable.

| Code | Case |
|---|---|
| `invalid_time` | time outside `00:00`–`23:59` or malformed |
| `empty_or_reversed` | `start` ≥ `end` |
| `overlap` | two slots overlap |
| `too_many_transitions` | R1: count > 6 |
| `unknown_target` | unknown room or head |
| `grouped_device` | grouped head targeted directly: target its room |
| `head_not_following_schedule` | schedule write to an isolated head that is offline, in manual mode or without an active schedule |
| `isolated_restore_unproven` | `restore_schedule` on an isolated head: no proven route |
| `not_admin` | write by a non-administrator user |
| `ambiguous_entry` | WebSocket write with several accounts configured, no `entry_id`, and no single account owning the target (§5.3): pass `entry_id` |
| `cloud_refused` | the cloud refused the call |
| `session_expired` | session to renew (re-authentication in progress) |
| `unknown_room` | named room not found in the account |
| `unknown_relay` | relay devId not found |
| `unknown_home` | `create_room`: none of the given heads found in any home |
| `ambiguous_home` | `create_room`: the given heads span several homes |
| `unknown_head` | head devId not found when attaching/detaching |
| `invalid_period` | `heating/analysis`: days not in the past or too old, or hours incomplete or reversed |
| `recorder_unavailable` | `heating/analysis`, `heating/journal/compare`: Home Assistant's recorder is not loaded |
| `unknown_change` | `heating/journal/*`: no such adjustment in the journal |
| `invalid_date` | `heating/journal/add`, `update`: `at` malformed, impossible, before 2000 or in the future |
| `journal_not_saved` | `heating/journal/add`, `update`, `delete`: the disk refused the write, nothing is changed (§3.8) |
| `missing_value` | `heating/journal/add`, `update`: `value_after` empty |
| `journal_unavailable` | `heating/journal*`: the journal file cannot be read (§3.8) |
| `invalid_comparison` | `heating/journal/add`, `update`: a comparison without the radiator adjusted, with a radiator twice or fewer than two (§3.8) |
| `unknown_volume` | `heating/volumes/save`, `delete`: no such volume |
| `missing_name` | `heating/volumes/save`: `name` empty |
| `name_taken` | `heating/volumes/save`: another place of the circuit has this name |
| `volumes_not_saved` | `heating/volumes/save`, `delete`: the disk refused the write, nothing is changed (§3.10) |
| `volumes_unavailable` | `heating/volumes*`: the file of the volumes cannot be read (§3.10) |
| `unknown_sensor` | `heating/probes/save`: no such sensor |
| `not_a_temperature` | `heating/probes/save`: the sensor has no temperature statistics (§3.11) |
| `probes_not_saved` | `heating/probes/save`: the disk refused the write, nothing is changed (§3.11) |
| `probes_unavailable` | `heating/probes/save`: the file of the sensors cannot be read (§3.11) |
| `empty_devices` | a room create/attach was given no head |
| `no_members_left` | detaching would leave the room with no head (use `delete_room`) |

## 6. Embedded frontend

- Sources in `frontend/` at the repo root (TypeScript + Lit). The build produces **a single file**
  `custom_components/danfoss_ally_cloud/frontend/danfoss-ally-cloud.js`.
- The integration serves this folder at URL `/danfoss_ally_cloud/frontend/`
  (`async_register_static_paths`) and declares the Lovelace resource
  `…/danfoss-ally-cloud.js?v=<version>-<bundle hash>` (storage-mode dashboards; in YAML mode,
  the user adds it by hand — to document). The hash (first 8 hex characters of the bundle's
  SHA-256) changes the URL between pre-releases of the same version.
- Registration in `async_setup` (once per instance), never in `async_setup_entry`.
- On load, the frontend compares its version (injected at build) to `danfoss_ally_cloud/info`; if
  they differ, it offers to reload the page.
- Declared elements: `danfoss-ally-schedule-card` (Schedule card) and, since 0.6.0 (axis D),
  `danfoss-ally-room-card` (Room card, §8) and the `danfoss-ally-panel` side panel (§8).
- The frontend calls **only** the commands of section 5.3 and the entities; never the cloud. One
  addition: the room page (§8.4) reads Home Assistant's own history and statistics commands. It
  also reads the frontend registries (`hass.states`, `hass.entities`, `hass.devices`,
  `hass.areas`) for the area view (§8.3).
- A non-administrator user (`is_admin` false) sees the cards read-only.

## 7. Out of contract for now

Axis B (0.5.0) brought holiday **read** (§4.5), the boiler relay **read** + room↔relay **link**
(§4.6), and room management (§4.7) into the contract. Axis A (toward 1.0) brought the holiday
**write** (§4.5) in, **gated** behind `enable_vacation_write` (off by default); `plan.leave` and
`cancel` are validated on real hardware, `plan.athome` and `leave.now` not yet. What stays out:

- **Direct boiler-relay on/off (DP `1`, device level).** Confirmed 2026-11-18: the app has **no**
  manual relay on/off — the relay is server-driven from the heat demand of the linked rooms, so there
  is no such app action to mirror (not merely "uncaptured"). Only the relay *state read* and the
  room↔relay *link* (`reference.edit`, §4.6) are in contract. The integration exposes **no** relay
  on/off switch and holds **no** DP `1` forcing path.
- **Firmware management.** The subject of a later addition.

Axis D (0.6.0) brought the **UI layer** into contract: the per-room card and the side panel (§8).
1.3.0 extended both to climate entities of other integrations, grouped by Home Assistant area (§8.3).

## 8. UI layer (axis D, 0.6.0)

The axis-D UI is a **presentation layer over the existing read commands and validated writes** — it
adds **no new cloud/local write primitive**. Its only writes reuse already-validated paths:
`schedule/set`, `schedule/restore` (R4), and `climate.set_temperature` on the room thermostat
(`async_set_group_setpoint`, proven on real hardware 2026-11-16).

### 8.1 Room card (`danfoss-ally-room-card`)

One room at a glance and its day-to-day actions. Configured by `room_id` (= `group_id`), or by
`area_id` (§8.3). Reads
`room/get` (Room §3.4 + Schedule §3.2) and subscribes to `jobs/subscribe`.

- **Shows**: room name; current temperature, mode and active setpoint; comfort / setback chips; a
  compact 7-day schedule strip (reuses the Schedule card's rendering); per-head badges —
  online/offline, battery (with low-battery emphasis on `E14`/`E15` or `battery` ≤ 10 %), valve
  opening, window open, mounting, fault, schedule-active/inconsistent.
- **Actions** (administrator only, degrade to read-only otherwise): raise / lower the room setpoint
  by one step via `climate.set_temperature` on `climate_entity_id` — shown only when `writable` and
  the entity id is present, and in comfort/setback mode (the climate entity refuses other modes
  cleanly); "back to schedule" (R4) via `schedule/restore` when a head stopped following its
  schedule; and a link to open the Schedule card for full editing.
- **Requested setpoint** (2.10.1): after raise / lower, the setpoint shown stays the one last read.
  The requested value is written apart, as requested and not read back yet, and the next press starts
  from it. The room is read again when the room's climate entity shows another target temperature; the
  line goes once the room shows the requested value, or a value that was neither read nor requested
  before (someone else changed it).
- Never calls the cloud directly; unknown/missing fields degrade (dashes, hidden actions).

### 8.2 Side panel (`danfoss-ally-panel`)

A building / fleet overview, **read-first**, that drills down to a room. Registered as a `panel_custom` from the integration
(`frontend.py`, once per instance, best-effort — a registration failure never blocks setup), with a
sidebar entry; `require_admin` is false (read-only view). Reads `overview` (§3.6) and `info`.

- **Shows**, per home: a holiday badge; the gateways and their online state; a room grid with each
  room's health (heads, offline, low battery, calling for heat, open window, inconsistent, faults)
  and its temperature / active setpoint. Single-head rooms (§3.6) sit in the same grid with `1×`, a
  "single head, no group" marker, and the head's own name under the room name when it differs. When
  `app_room_name` (§3.6) is another name than the head's, the marker gives the app's name instead;
  case, accents, spaces and punctuation do not count as a difference, and `null` says nothing. In
  direct cloud mode, a room named after its head (no app room matched) says so. No room write is offered for them (they
  have none); the boiler relays (on/off, online, number of rooms calling for heat). A
  totals header gives building-wide health at a glance; its "Gateways" total is shown only when there is
  one (the Companion mode reports none).
- **Legibility** (2.10.1): text keeps a contrast of 4.5:1 or more with Home Assistant's default
  light and dark themes (disabled controls aside), and is never under 12 px outside the charts. A status colour goes to the border and the tinted
  background, never to the text, and the status is always written in words. On a phone or a touch screen,
  what is tapped on the building, room and element pages is 44 px high. Numbers follow the user's
  language (decimal separator, plurals), and the heads of a room are listed in natural order (#2 before #10).
- **To check** (2.10.0): above the totals, what is down, each line a link: the devices of `offline`
  (§3.6) with the time when known, then the rooms with a head in fault. Absent when nothing is down; beyond
  eight lines the rest is folded. The "Offline" total is the length of that list, and a room whose sensor
  is offline is not "OK". Low batteries stay in their own total.
- **Boiler relay offline** (both modes, 2.10.0): a relay offline without a break for 30 minutes
  raises the Repairs issue `relay_offline`, which says that the call for heat *may* not reach the boiler. It
  clears by itself when the relay is back. Nothing is raised while the source does not answer (bridge
  offline or its cloud reads `stale`, failed cloud poll), and an issue already open then stands. That time does
  not count towards the 30 minutes, so a relay that comes back a little after its bridge raises nothing. The delay
  restarts with Home Assistant; the issue id is stable, so a relay never has two. The bridge's own trouble has its
  own issues: stopped, or without the Danfoss cloud (`docs/companion-contract.md` §2.0).
- **Navigation** (2.0.11): the panel has one address per level under its URL prefix, read from
  the `route` Home Assistant gives a custom panel (`{ prefix, path }`): an empty path is the
  building (the overview above), `/room/<id>` is a room, `<id>` being the room's `id` in `overview`
  (the group id, or the head id for a single-head room). An unknown or malformed path falls back to
  the building. `/history/<id>`, the "Room" tab until 2.15.0, opens the same room page, so a saved link
  still works; `/history` alone is the building. Every room tile is a link to its room page, the **only
  place** where a room is shown; a breadcrumb (building › home) leads back. The breadcrumb ends with the list of every room, by
  home, and links to the previous and next one, in the building's order and in a loop. Moving pushes a history entry and fires `location-changed`, so the browser's back
  button and a copied link work. The new page opens at its top; going back returns to the position left.
- **Room page**, from top to bottom: the room's name, head count, temperature / active setpoint, mode and health flags, from
  `overview` (the mode from `rooms`); its history (§8.4); its setpoints and schedule; its heads and
  sensors; its entities, folded. For a grouped room, the setpoints and schedule are the room card of §8.1, configured
  with that `room_id`: its reads, its actions and its rules (administrator only, `writable`, write
  jobs) are exactly those of §8.1. There (`inPanel`) it does not repeat what the page shows: no room name,
  temperature, head list or "Refresh"; the setpoint appears only with its − / + buttons. The page's "Refresh"
  reads the schedule again at its source, as the card's own button does, and the history. A single-head room has no room-level setting: its page is
  read-only and says so. A room that is no longer in `overview` shows a notice and the breadcrumb.
- **Elements** (2.0.11): the panel also reads `rooms` (§3.4) for the heads of each room. A
  room page lists its heads (a single-head room: its one head, from `overview`), each a link.
  It also lists the room sensors that measure it (`sensors` of §3.6 whose `room_id` is the
  room); a sensor with no room, or whose room is not in its home, is linked from its home on the
  building view instead, so none is invisible. A sensor page shows online, temperature and
  humidity (only when not `null`) and battery, with a breadcrumb through its room when known.
  Heads, room sensors, boiler relays and gateways each have a page: `/device/<id>` (`<id>` = the device id of
  `overview` / `rooms`), or `/room/<room>/device/<id>` for a head reached from its room (same
  page; the breadcrumb always shows the head's actual room, whatever the address says). Relays
  and gateways are linked from their home on the building view.
  - **Known state**, never assumed: online; for a head (from `rooms`) displayed mode, schedule
    followed or not, inconsistent, mounting, battery, valve, heat request, window, child lock and
    decoded faults, each shown only when the field is not `null`; for a relay, on/off only while
    online (offline, the last value is stale and is not shown) and its linked-room count; for a
    gateway, what it carries when `overview` says so (`head_count`, `relay_count`).
  - **Entities**: the Home Assistant device of the element is the one whose registry
    `identifiers` hold `["danfoss_ally_cloud", <id>]` (a grouped room: `group_<room id>`, listed
    on the room page). Its entities are listed in three groups by `entity_category`: none
    (controls and readings), `config` (settings), `diagnostic`. Hidden entities and entities
    without a state (disabled) are skipped. An **unavailable entity stays listed, marked
    unavailable**: it is never hidden nor replaced by a guessed value. No matching device, or no
    entity: the page says so. A value is the entity's state as Home Assistant formats it
    (`hass.formatEntityState`), else the raw state and unit.
  - A row **writes nothing**: selecting it fires `hass-more-info` for that entity, and Home
    Assistant's own dialog shows it. A setting is changed there, through the entity, under that
    entity's rules (value validation, availability, proven channel only).
- **Tabs** (2.7.0): a row of links under the title, each with its own address: "Building" (all of
  the above), "Balancing" (§8.5), "Heating curve"
  (§8.6) and "Journal" (§8.7). A room or element page belongs to "Building". The list is `PANEL_TABS`
  (`frontend/src/nav.ts`).
- **Automatic read** (2.11.0): the panel reads `overview` and `rooms` again by itself, one read at a
  time: 2 s after a state change of this integration's entities (or of a head's `reading_entities`), at most
  every 10 s; every 2 minutes otherwise (30 s after a failure). Nothing is read while the page is
  hidden; it is read again when it comes back. Both commands answer from Home Assistant's memory; `schedule/get`, which
  reads the cloud or the bridge once its cache is an hour old, is **never** called this way. The embedded room card gets
  the same `rooms`, not its schedule. The room history and the "Balancing", "Heating curve" and "Journal" tabs keep the
  `overview` / `rooms` they opened with until the user moves or presses "Refresh": their heavy reads never start
  because of an automatic read. One exception: a tab opened before the rooms were known is completed when they arrive.
- **Reading time** (2.11.0): the building, room and element pages show when the state shown was read
  **from Home Assistant** (not from the device). A read that fails, or suddenly comes back without any room, changes
  neither the state shown nor its time, and the page says so. An `overview` that stays empty for 3 minutes, with no
  failed read in between, is taken as the real state; an empty `rooms` is one as soon as `overview` has no grouped room. The room and element pages use the older of
  the two reads.
- **Unsaved schedule** (2.11.0, also for the cards of §8.1): once a day has been changed, leaving the
  editor asks first: cancel, another room given to the card, any link (panel tabs, breadcrumb, Home Assistant's
  sidebar), the browser's back button, closing or reloading the page. Nothing is asked when nothing changed. If the
  user stays, a room change is applied when the editor closes. While the schedule is being sent, the question says
  that leaving does not stop it; the room's schedule can be edited
  again once the answer is known. The back button and the navigations Home Assistant starts by
  code can be cancelled only where the browser has the Navigation API and lets the page cancel; elsewhere, back is
  caught between pages of the panel but not when it leaves the panel.
- **No device write of its own**: the panel adds no write path to a device. Its only own writes are
  those of the journal of adjustments (§8.7), kept in Home Assistant. Otherwise it calls no command beyond `overview`
  and `rooms`, but for the read-only history commands of §8.4 and
  the read-only `heating/*` commands of §8.5; the only actions reachable from it are those of the embedded room card and of the
  entities' own Home Assistant dialogs.

### 8.3 Any climate, by Home Assistant area (1.3.0)

The room card and the panel also show `climate` entities of **other integrations** (for example
Danfoss heads paired directly to Zigbee2MQTT), so one interface covers both. Everything below is
read from the frontend registries; no WebSocket command is added.

- **Area membership**: an entity's own `area_id`, else its device's. Hidden entities are skipped.
  An entity is "of this integration" when its registry `platform` is `danfoss_ally_cloud`.
- **Room card with `area_id`**:
  - The Ally room of the area is the first room (`rooms` order) whose `climate_entity_id` sits in
    the area; `room_id`, when also given, takes precedence. That room keeps all of §8.1 (schedule
    strip, comfort / setback, back to schedule, write jobs, its own setpoint rules).
  - Every other climate of the area is a row: name, current temperature (`current_temperature`,
    else a non-diagnostic temperature sensor of the same device), target temperature,
    `hvac_action`, availability. A climate of this integration other than the room's (an isolated
    head, a second room) is a **read-only** row: no generic write ever reaches it.
  - **Per-head extras**, from the other entities of the climate's **device** (never another
    device), matched by `device_class` first, then by key (translation key, or the entity id
    equal to or ending in `_<key>`), unavailable states ignored: battery (`sensor` device class
    `battery`, or key `battery`; low at ≤ 10 % or a `binary_sensor` device class `battery` /
    `battery_low` on), valve opening (`pi_heating_demand`, `valve_opening`), window
    (`binary_sensor` device class `window`, a `sensor` `window_open_internal` or
    `open_window_detected` whose state, compared in lower case, is `open` / `external_open` /
    `external`, or a `switch` `window_open_external` / `external_window_sensor` on), heat demand
    (`heat_required`), link quality (`linkquality`).
  - **Heads paired to ZHA** (2.4.3): Home Assistant's own ZHA integration already exposes the
    Ally's manufacturer attributes; no custom quirk is needed. The keys above include its
    translation keys (`pi_heating_demand`, `heat_required`, `open_window_detected` with states
    `Open` / `External`, `external_window_sensor`, `external_temperature_sensor`), checked against
    the `zha` 2.5.2 library. Not seen on a real ZHA install.
  - **External room sensor** (1.3.1): a head whose device has a `number` (or `sensor`)
    `external_measured_room_sensor` (ZHA: `external_temperature_sensor`), else a climate attribute
    of that name, with a numeric value above −8000 and at most 3500 (hundredths of °C, Zigbee2MQTT's
    range; −8000 = no external sensor) regulates on that sensor. An entity whose unit is `°C` (ZHA)
    is read in °C instead: above −80 and at most 35 (−80 = no external sensor). Its row shows that temperature (value / 100, to 0.1 °C) as
    the reading, a "regulates on an external room sensor" badge, and the head's own
    `current_temperature` on a line labelled as the head's own reading. Without one, the row is
    unchanged.
  - **Room sensors** (1.3.1): under the title, the area's room temperature and humidity:
    `sensor` entities of device class `temperature` / `humidity`, numeric state, in the area
    (entity or device), not hidden, without entity category, not on a device that carries a
    `climate` (a head's own reading is not the room's), and not of this integration or of
    `DUPLICATE_PLATFORMS`. One sensor: its value; several: their mean (temperature to 0.1 °C,
    humidity to 1 %), captioned with their number and, when they differ, the temperature range.
    None: nothing is shown.
  - **Write**: the only one is `climate.set_temperature` on a climate **not** of this integration,
    **off by default**: offered only when the card config has `allow_foreign_writes: true`, the
    user is an administrator (`info.is_admin`, else the frontend user), the climate is not a
    Danfoss Ally head seen through another integration (registry `platform` in
    `DUPLICATE_PLATFORMS`, today `danfoss_ally`: same heads, through a channel this integration
    has not proven), and the climate is available, not `off`, supports a single target
    temperature (feature bit 1) and has one. The value moves by `target_temp_step` (default 0.5) and stays within `min_temp` /
    `max_temp`; the button is disabled at a bound. One send at a time per card, no optimistic
    state (Home Assistant pushes the new state).
- **Panel, other areas**: below the homes, one tile per area holding climates of other
  integrations (climates of this integration excluded, and those of a Zigbee2MQTT head that already
  belongs to a room of the panel, found by the device of its `reading_entities`): count, mean measured temperature, target
  (or its range), heating / offline / low-battery / open-window counts. Read only. A toggle in the
  panel header shows or hides the section; **hidden by default** (where another integration also
  drives the Ally heads, it would list them all a second time), remembered per browser
  (`localStorage`, best-effort).
- **Areas of this integration's devices**: the Ally room of an area is found through its room
  thermostat's area. An install whose Ally devices have no area shows no Ally section in an area
  card; give the devices an area first.

### 8.4 Room history (on the room page)

The past of one room, **read only**: it shows and states facts, it advises and sets nothing. It is a
section of the room page (§8.2), for grouped and single-head rooms alike. It is read when the page opens and on
"Refresh", never because the page read its state again.

- **Choices**: the period: 1, 3, 7 or 30 calendar
  days ending today, then earlier periods of the same length. It is kept from one room to the next, until the panel is left. Days are those of the browser.
- **Shown on one time axis**: temperature of each head and of the room sensor, room setpoint; valve
  opening of each head; heat demand of each head; state of the linked boiler relay. The temperature is always shown; the
  other charts can be folded, and are at first on a narrow screen. A cursor reads
  every series at one instant (mouse, touch, or arrow keys); a table gives the same in figures.
- **Entities**, found through the frontend registries, never by their name:

| Measurement | Entity |
|---|---|
| Head temperature | `reading_entities.temperature` (§3.3), else the `temperature` sensor of the head's device, else, for a single head, `current_temperature` of its thermostat |
| Valve opening | this integration's `valve_opening` sensor, else `reading_entities.valve_opening` |
| Heat demand | `reading_entities.heat_required`, else this integration's `heat_required` |
| Valve exercise (2.11.0) | `valve_exercise` attribute of the room thermostat (§3.4); none for a single head |
| Setpoint | `temperature` attribute of the room thermostat (`climate_entity_id`), or of a single head's own |
| Room sensor | `temperature` of the sensors whose `room_id` (§3.6) is the room |
| Relay | see below |

- **Linked relay**: shown only when the link is certain. Relay of the account: the room is in its
  `rooms` with `linked`, matched by Tuya room id for a single head, else by normalised name when one
  room only bears it on each side. Relay of a room coordinator: the room is in the `rooms` attribute
  of its target sensor; the state shown is the one the relay **reports**, never the target.
  Otherwise "no linked relay known".
- **Reads**, through the browser's Home Assistant connection, no cloud call and no write:
  `history/history_during_period` up to 3 days, completed before its first state by the hourly
  means of `recorder/statistics_during_period`; beyond 3 days, those means first, and the history for a
  measurement that has no statistics. Setpoint (read on the thermostat, not yet from the "active
  setpoint" sensor of §5.1), heat demand and relay have no statistics: they go back only
  as far as the recorder keeps history, and the history says so. A read that fails is retried entity by
  entity, so one unreadable series does not hide the others.
- **Valve exercise** (2.11.0): where the thermostat recorded `valve_exercise: true`, a head's
  demand is shown as "valve exercise", with its own colour, and is not counted as demand. Nothing was
  recorded before that version: an older demand stays a demand.
- **Gaps**: a state holds until the next one; `unavailable` and `unknown` are a gap, and so is a
  missing hour of statistics. A gap is never joined, filled or read as zero or off. A measurement with
  nothing to show says why: no entity, nothing recorded, or read failure.
- **Reading of the period**: time-weighted facts over the measured time only. Mean, lowest and highest
  temperature (room sensor, else the heads: mean of all, extremes read by any one; hourly
  extremes come from the statistics' own `min` / `max`); share of the time more than 0.5 °C below the
  setpoint, where both are known; mean valve opening and share of the time with at least one valve at
  90 % or more, over the instants where every measured valve is known; share of the time with the relay on. A fact with less than one hour of measurements
  is left out. Beyond 3 days the shares rest on hourly means, and the reading says so. Then what is not measured, and what is measured less than 98 % of the period.

### 8.5 Balancing (panel tab "Balancing", 2.8.0)

Which radiator of a room gives off more than another, which place has heat to spare for another, and
what to check on site before touching a lockshield valve. Since 2.12.0 the tab compares, instead of
ranking a whole circuit. **Read only**: it shows and
explains, the user decides, nothing is set. Address `/balancing`. Reads `heating/circuits` and
`heating/analysis` (§3.7), open to every user; an administrator can also write the volumes (§3.10).

- **Shared with §8.6**: both tabs show the same analysis of the same choices, kept by the panel
  (`HeatingSession`) while it is open: changing tab, or opening a room and coming back, reads nothing
  again.
- **When it reads**: the analysis is slow, so it runs only while one of the two tabs is open, when the
  request changes, on "Refresh", or on the next day. One request at a time; a choice made meanwhile is
  sent after it. A failure is never retried by itself: a button does it. The figures of a circuit are
  never shown under the name of another, nor those of a period, of days or of hours under other ones:
  they are hidden until the answer comes, with the comparison and any entry in progress kept. Reading
  the same request again ("Refresh", volumes) leaves them on screen, dimmed.
- **Choices**: the circuit (first one with a known radiator by default), or rooms picked by hand
  (`targets`: the group, or the head of a single-head room), offered when there is no relay or no
  radiator is known for it; the period, 7, 14 or 28 days. Linked rooms without a known radiator
  (`unresolved_rooms`) are named.
- **Days and hours**: the days and hours read are always stated. The user can untick a day
  (`exclude_days`), tick one that was not found (all the days are then sent, `days`), give the hours,
  or ask for the hourly step. Nothing is sent before "Apply". When the occupancy is unknown the form
  opens and says that both days and hours are needed.
- **Days the boiler was probably off** are named at the top: left out (`left_out_days`), with a button
  that counts them (all the days are then sent, `days`), or counted (`suspect_days`), with a button
  that leaves them out.
- **Worth a look** (2.12.0): the comparisons of `to_look_at` (§3.9), five at first and the others behind
  a button; the first one is open. When there is none, the tab says so of the radiators
  compared only, and how many could not be; it points to the table when a radiator is short of heat there.
  The rooms of `short_alone` are named.
- **Own choice** (2.12.0): any room, with its own radiators side by side or with any other room. The
  choice stays through a new analysis of the same rooms.
- **A comparison** (2.12.0): the verdict in one sentence; a line per radiator, or per room, from the
  better served to the other, with the figures of both periods as bars and in writing (mean opening,
  or the head's own temperature when the heads follow a room sensor); then what to do, in order. The
  verdict is the `reading` of §3.9, never judged again by the frontend; an unknown one is shown as "nothing to
  compare". Two rooms with the same name carry the name of their home.
- **What to do** (2.12.0) is given for `uneven`, `no_spare` and `short_alike`; `harmless` shows its doubts
  only. The doubts and the checks on site
  come first; closing a lockshield valve a little comes last, for `uneven` only, on one radiator.
  For these three readings an administrator can note the adjustment in the journal, with the comparison
  (§8.7); the radiator is filled in when a single one could be throttled, and left to choose otherwise.
- **Volumes**: the tab always asks for `volumes: true`, and its list, choices and names follow them; what is left of a split
  room is shown as "(the rest)". A folded line under the comparison, "Radiators that do not share the
  same air?", explains them; there an administrator can group radiators, change or undo a group, or
  go back to the Danfoss rooms for the circuit shown, the groups of the other circuits staying (both ask for confirmation).
  - One form splits and joins: a name, and radiators to tick, by Danfoss room, those of the comparison
    first and the rest of the circuit folded. From a comparison of two places both are ticked already.
    A radiator already in another group says which. What is typed is dropped when the user opens another
    comparison or circuit, not when a new analysis changes the first one shown.
  - After saving, the analysis runs again and opens on the new group, or on that group and the rest of its room when it
    has a single radiator.
  - Absent and moved radiators, groups with no known radiator, and an unreadable file are told. A refusal is
    told next to the button used.
  - The table stays by Danfoss room.
- **Older integration**: when it refuses `volumes`, the analysis is asked again without it, and the
  volumes are not offered, nor a comparison sent with an adjustment. Without `comparisons` in the answer, the tab says to restart Home Assistant,
  and still shows the table.
- **Groups** of the table, from the `reading` of §3.7 and never judged again by the frontend:

| Group | `reading` |
|---|---|
| Clearly short of heat | `short_net` |
| Short at times | `short_sometimes` |
| Late | `catching_up` |
| To check | `always_open`, `closed_setpoint_unknown` |
| Amply served | `well_served` |
| Normal | `normal` |
| Not heated | `not_heated` |
| Not known | `unknown`, and any code this frontend does not know |

- **Order of the table** (2.11.0): radiators grouped by room (`target`; name from
  `circuit.rooms`), each room under its own heading.
  - Rooms with a radiator short of heat come first, by **missing degrees** (−`gap`), whether the lack
    is clear or at times. A room counts the largest lack among its radiators short of heat; its other
    radiators do not change it. The heading gives that figure.
  - Then the late rooms, those to check, amply served, normal and not heated: a room takes the place of its most
    pressing radiator.
  - **Without a reliable measurement**, nothing is ranked as if it were known: no `gap`, confidence
    `none` (`gap` may still be filled) or `suspect_temperature`. A radiator short of heat then comes
    after those whose missing degrees are known, and its room heading says they are not reliable; any
    other comes at the very end. A `low` confidence for another reason keeps its place.
  - Inside a room, the same order. Ties: the group, then the name (#2 before #10), then the id.
- **Table**, folded: every radiator, with its setpoint, temperature, opening, time
  fully open and warm-up speed (with the median of the circuit from 3 radiators up, for comparison
  only), what to check on site, a radiator that does not seem to heat (`no_rise.not_heating`, with its days), a head that does not seem to follow its setpoint (`regulation`, with its days, what to check first and the confidence), a valve the head says it has not calibrated, and its confidence with every reason in a plain sentence. A
  `throttle_candidate` is sent back to the comparisons. A radiator links to its room
  page when the room is in `overview`. Above the table, one line counts the heated radiators whose `regulation` could
  not be judged, from two up.
- **Errors**: each code of §5.4 this command can return has its sentence, as do a refusal of rights
  and an older integration that does not know the command.
- **Touch** (2.11.0): on a phone or a touch screen, the buttons, links and fields of this tab and
  of the room history (§8.4), "Heating curve" (§8.6) and "Journal" (§8.7) are at least 44 px high.

### 8.6 Heating curve (panel tab "Heating curve", 2.8.0)

Is the water of the circuit too hot or not hot enough, from what the valves do. **Nothing is set in the
heating**; an administrator can choose the two sensors and the time of the morning of §3.11. Address `/heating-curve`, with the choices, days, suspect days and errors of §8.5.

- **Reading** of the circuit (§3.7) with its confidence and reasons. It gives a **direction, never a
  value** for the slope, and says so, with or without the water and outdoor temperatures.
- **The morning**: the days and hours settings (§8.5) hold the time the rooms must be ready
  (`ready_at`), empty by default. "Apply" has Home Assistant keep it (§3.11) when an administrator changes it: it then
  serves every circuit and every browser. For anyone else, or when the file cannot be read, it counts for the visit. A
  time an earlier version left in the browser serves until Home Assistant keeps one. With it, the share of readings fully open
  and cold at that time and the number of mornings without margin are given. Without it, when the
  water seems too hot, the tab says that the morning is not checked and what to give.
- **Balance first** is always stated; when radiators are short of heat (`short_heads`), whatever the
  reading, their number is given with a link to "Balancing". The number of late ones (`late_heads`) is told apart, and so is the
  number of bottlenecks (§3.9), which "Balancing" names under the comparisons; that number is left out when the reading is
  `water_too_cold`, where hotter water is the point.
- **Day by day**: share of the readings nearly closed, regulating and fully open, median opening and
  share of cold readings. An occupied day without a measurement stays in the list and says so.
  When no radiator counts for the circuit there is no list: the reasons are given instead. The columns
  "Outdoors" and "Water" (§3.11) are there only when at least one day has a figure.
- **Cold and mild days** (`slope`, §3.11): with an outdoor sensor, what the valves do on each, or why
  they cannot be compared.
- **Water and outdoor sensors**: folded at the bottom. An administrator picks them among the temperature
  sensors that have statistics, this integration's own left out, then saves; the analysis is read again. Others see
  which are used. Rooms picked by hand have no water sensor. With an older integration (no `probes` in
  the answer) nothing of this is shown.
- **Radiators not counted** (`excluded`) are listed by reason.

### 8.7 Journal (panel tab "Journal", 2.9.0)

The adjustments made by hand, and what the figures say before and after. Address `/journal`. Reading
is open to every user; noting, correcting and deleting are for administrators, and **write only in the
journal** (§3.8): nothing is sent to a device.

- **Where one starts**: "Note an adjustment" in the tab, under each radiator of "Balancing", and in
  "Heating curve". From these two, the form is filled with the circuit (or the rooms picked by hand),
  the radiator, the days already left out, the time, and the last value noted as the value before; that
  value follows the radiator chosen as long as the user has not changed it.
  The buttons are not shown to other users.
- **Form**: what was adjusted, circuit, radiator, date and time (not in the future), value before, value
  after, note. Without a relay, the circuit is the rooms picked in "Balancing"; without either, the form says
  to pick them there. What is missing is said before anything is sent; a refusal keeps the form as
  it is, and is told next to the button used. The form is locked while it is being saved. It is kept while the panel is open. Deleting asks for confirmation.
- **Comparison**: read only on demand, as it is slow, one at a time. It always states the days, their
  number and the hours of each side, the days left out (boiler probably off, or by the user) and those
  counted in spite of a doubt (`suspect_days`), the confidence and its reasons, and that the
  weather is not corrected. Then the figures side by side with their change: the radiator, and the
  whole circuit over the same days. The other adjustments that fall in the days compared are named, and
  the heading then says that no effect can be attributed. Shares differ in points.
- **The comparison that led to it** (§3.8): noted from a comparison of "Balancing", an adjustment keeps
  it. The form says which, or that the radiator or the circuit chosen is not its own and that they will not be
  linked; the list names it. The comparison before / after then shows it too: the verdict of each side in neutral words,
  each of the two with its opening and gap to the setpoint (and its head's temperature when
  `by_head`), the difference between them, and the change. Its reasons and confidence are its own.
- **Days left out**: an administrator can untick days in the comparison; the choice is stored with the
  change (`exclude_days`), and in the form when it is open on that change.
