# Moving heads from Danfoss gateways to Zigbee2MQTT — batch procedure

**Status: validated by the owner on 2026-12-22.** Nothing here changes code or configuration.
It replaces the "one write, one approval" routine used on 2026-12-21 with a per-room batch. Every
real write still needs the owner's explicit approval of a preview, and only one session writes at
a time.

Scope: Danfoss Ally heads (`014G2461`) and room sensors (`014G2480`) leaving a Danfoss/Tuya gateway
for Zigbee2MQTT, then driven by the room coordinator (`pydanfoss_cloud.room_coordinator`, add-on
`danfoss-room-coordinator`). Real device addresses, cloud ids and room names stay in local notes;
this document uses placeholders (`<room_id>`, `0x<ieee>`).

Related: [`companion-contract.md`](../architecture/companion-contract.md), [`z2m-cloud-parity.md`](https://github.com/aghulas/pydanfoss-cloud/blob/main/docs/z2m-parity.md),
[`zigbee2mqtt-alignment.md`](../archive/zigbee2mqtt-alignment.md), [`docs/guides/first-write.md`](first-write.md).

## 1. Post-mortem of 2026-12-21 (afternoon)

### 1.1 What was done

- 14 rooms created in the coordinator that afternoon (15 armed with one room migrated earlier),
  19 heads and 1 room sensor moved to Zigbee2MQTT, all put on holiday at 5 °C until the end of the
  school break.
- One session per room, a touring session for unpairing and pairing, a coordinating session.
  Every write went through Home Assistant's `mqtt.publish` (admin connector), previewed and
  approved one at a time: roughly 100 to 130 approvals in about five hours.

### 1.2 Timeline

| Time | Event |
|---|---|
| 16:00–16:25 | Pilot room (2 heads): one head left the network, one showed E8 (battery out/in fixed it). |
| 16:29–17:07 | Five rooms in a row, about 10 min per head. Each room changed `armed_rooms` → one coordinator restart per room. |
| 17:03 | First Home Assistant ↔ Mosquitto disconnect; then every 2–5 min. Several room sessions writing in parallel. |
| 17:18–17:21 | Two holidays created twice; one holiday setpoint lost during a disconnect (fixed by hand). |
| 17:21–17:47 | All writes paused; diagnosis. A burst of 19 direct `/set` + 10 `/get` had just gone out. |
| 17:47–18:26 | Restart under strict rules: one pairing at a time, `room/create` only, then **one grouped arming** for four rooms. |
| 18:30–19:01 | Two rooms finished. |
| 19:01–19:07 | Disconnects caused by another add-on's updates; a `set-schedule` fails with HTTP 500. |
| 19:07–20:53 | Two rooms blocked until the evening fix (coordinator add-on 0.2.5, integration 2.4.5). |
| 20:53–21:04 | Both rooms finished in 11 minutes, no incident. |

Time lost: about 26 min of general pause, 5 min of disconnects, 1 h 45 of waiting for two rooms,
plus the steady cost of single-write approvals, 30-second read-backs, and "who has the hand?"
messages between sessions.

### 1.3 Causes

1. **Amplification loop.** Coordinator 0.2.4 republished three retained topics on every head
   message (~95/min each); the Companion refreshed every entity on each of them; Home Assistant's
   MQTT client fell behind and dropped the connection on keepalive. Peaks: coordinator restart on
   each `armed_rooms` change, `zigbee2mqtt/bridge/devices` (~400 KB) on each pairing.
2. **Writes rode Home Assistant's MQTT client.** When it was down, `mqtt.publish` answered 500
   and nothing left; a QoS 1 request without PUBACK was redelivered on reconnect and, without a
   `holiday_id`, created a second holiday.
3. **Concurrent writers.** Several sessions wrote at once and edited `armed_rooms` concurrently.
4. **Settings outside the coordinator.** Exercise day/time, orientation and display direction need
   a direct `zigbee2mqtt/<head>/set` per head; the upper setpoint bound was forgotten on most rooms.
5. **Approval granularity.** One write, one preview, one "yes".

### 1.4 What worked

- A cloud survey before unpairing (schedule, comfort/setback, bounds, settings, orientation,
  sensor) caught every room-specific value (a room at 12/5 °C, a room bounded 5–22 °C, vertical
  heads, an orphan sensor).
- **The Zigbee2MQTT IEEE address equals the cloud `nodeId`** in every case seen: the expected
  address can be written in the plan before pairing, which makes pairing a check and exposes any
  stray device that joins in the same window.
- Unpair with wipe, then open pairing immediately: first-try joins in most cases; E8 or a silent
  head is fixed by taking the battery out and back in.
- `room/create` with `sensor` (one write instead of two); one `room/set-settings` for
  `child_lock` + `min_setpoint` + `max_setpoint`.
- An explicit `holiday_id` (`vacances-<room_id>`): no duplicate once it was used.
- Grouped arming, schedule before holiday, read-back of head state after each lot.

### 1.5 Settled vs open

Settled:

- Republication loop: coordinator publishes retained views on change, batched on the tick
  (pydanfoss-cloud 0.12.1, add-on 0.2.5). Companion ignores repeated payloads (integration 2.4.5).
- Idempotent requests: same `transaction` + same payload replays the earlier reply; an identical
  `holiday/set` without `holiday_id` returns the existing holiday.
- Exercise format: Zigbee2MQTT exposes `trigger_time` as **text** `"HH:MM"`; an integer is read as
  undefined and silently disables the exercise. `day_of_week` is the exercise day (factory:
  Thursday), not the head's clock.
- `mounted_mode_active` keeps its pairing-time value until a `/get`: read it before concluding.

Settled since (as of 2026-12-22):

- Duplicated holidays: resolved. `holiday/list` on 2026-12-22 shows one holiday per room, every
  room in its holiday's `saved_modes`.
- Upper bounds at the factory 35 °C: corrected on the evening of 2026-12-21 (read back at 21 °C).
- A room added to an **active** holiday now joins it on the next reconcile pass
  (pydanfoss-cloud 0.15.0).

Open (as of 2026-12-22):

- Cancelling a holiday while another covers the room: partly fixed (0.15.0). Exit writes only go to
  the rooms in the cancelled holiday's `saved_modes`, but a room applied by two holidays returns to
  schedule when one of them is cancelled.
- Boiler relay: pydanfoss-cloud 0.14.0 and the Companion relay entities (#244) are merged; pairing
  of the relay on Zigbee2MQTT is planned for 2026-12-23. Until then, migrated rooms do not drive it.
- One head has no exercise time (`trigger_time` empty); one room's child lock is off.
- 16 heads' exercise settings were read from the state published after the write, not by `/get`.
- `viewing_direction`: not retained by one head (read back `normal` by `/get` after an accepted
  write); read "OK" without `/get` on two others, so unproven. Not a general defect yet.
- Adaptation is `none` on every wiped head; it should redo itself when heating resumes.
  **Check it, do not assume it**: per Danfoss the automatic run is tried for one week at most and
  needs the heating on (`pydanfoss-cloud/docs/z2m-parity.md`), so heads migrated with the heating off may
  have stopped trying. Read `adaptation_run_status` once heating is back, before any balancing.
- The coordinator's exit from an active holiday has not been seen on real hardware yet.

## 2. Batch procedure

Five phases. Phase 0 is offline; phases 1–4 happen on site; phase 5 closes the room.
**One writing session at a time** for the whole site (the coordinating session or one session it
names). Other sessions only read.

### Phase 0 — Plan (offline, the day before)

For each room, write a plan file in the local notes (never in the repo), e.g.
`<notes>/migration-z2m/<date>/<room_id>.yaml`:

```yaml
room_id: <room_id>            # lowercase, stable; also the holiday id suffix
name: "<display name>"
heads:                        # expected IEEE = cloud nodeId, prefixed 0x
  - { z2m_name: "<Room>-1", ieee: "0x<ieee>", cloud_name: "<cloud name>", gateway: "<gw>",
      orientation: horizontal, viewing_direction: normal }
  - { z2m_name: "<Room>-2", ieee: "0x<ieee>", ... }
sensor: null                  # or { z2m_name: "<Room> Sensor", ieee: "0x<ieee>" }
schedule:                     # copied from the cloud room/head schedule, then confirmed by the owner
  days: [mon, tue, thu, fri]
  start: "08:30"
  end: "17:30"
comfort: 21
setback: 14
preheat: true
settings: { child_lock: true, window_detection: true, min_setpoint: 5, max_setpoint: 21 }
exercise: { day_of_week: saturday, trigger_time: "10:00" }   # text, not an integer
holiday: { holiday_id: "vacances-<room_id>", end: "<YYYY-MM-DD>T00:00", temperature: 5 }
cloud_survey: { at: "<timestamp>", battery: { "<Room>-1": 64 }, differences: [] }
```

How to fill it (read-only tools):

- Cloud room, members, schedule, comfort/setback, bounds: `danfoss_tuya_pieces`,
  `danfoss_tuya_programme` / `danfoss_tuya_programmes`, `danfoss_appareils`.
- Head settings (exercise, orientation, preheat, sensor feed): the local survey
  (`danfoss_local_releve_lancer` / `_etat`).
- Anything that differs from the site default (bounds 5–21, comfort 21 / setback 14, child lock,
  exercise Saturday 10:00, preheat on) goes in `differences` and is put to the owner **before the
  day**, in one list for all rooms.
- Choose the `room_id` and Zigbee2MQTT names now (`<Room>-1…N`; `#` is refused by the rename
  tool). Check the Zigbee2MQTT configuration for stale names of the same devices.

**Arming — prerequisite, once, before the first batch:** coordinator add-on 0.2.7 installed on
the Pi (not yet the case on 2026-12-22) and its option `allow_runtime_arming` (off by default)
turned on. That is one add-on update and one option change, each with its own preview, and a
single restart, outside any room lot. Check that the option is still on before each on-site day.
Rooms are then armed at runtime after their `room/create` (phase 3), without a restart; "arming
ahead" in `armed_rooms` is no longer needed.

### Phase 1 — Unpair and pair (on site, room by room)

Approval 1 per room: one preview listing every head of the room to unpair **with wipe**
(`danfoss_tuya_tete_decrocher_preparer`, today one token per head, confirmed in a row after the
single "yes").

Approval 2 per room: one pairing window (`mqtt_z2m_appairage_preparer`, up to 254 s) opened
**right after** the wipe, for all heads of the room; for 6–7 heads, two windows of 3–4 heads.
Then, in the same approval, the renames to the planned names.

Check against the plan: each joined IEEE must be in the plan; anything else is a stray to report,
not to rename. A head that does not join or shows E8: battery out and in, then a short second
window. Leave about two minutes between rooms so `bridge/devices` settles.

### Phase 2 — Preview of the room's write set (one approval)

Built from the plan and the live state just read (`danfoss_rooms/bridge/rooms`,
`danfoss_rooms/bridge/holidays`, each head's state). One table, one "yes":

| # | Target | Payload (summary) |
|---|---|---|
| 1 | `danfoss_rooms/bridge/request/room/create` | `room_id`, name, members `0x…`, sensor, `transaction` |
| 2 | `…/room/set-schedule` | days, start/end, comfort, setback, preheat |
| 3 | `…/room/set-settings` | `child_lock`, `window_detection`, `min_setpoint`, `max_setpoint` |
| 4..k | `zigbee2mqtt/<head>/set` (one per head) | `day_of_week`, `trigger_time` (text), `thermostat_orientation`, `viewing_direction` if needed |
| k+1 | `…/holiday/set` | `holiday_id: vacances-<room_id>`, start, end, 5 °C, room |
| k+2 | `zigbee2mqtt/<head>/get` (one per head) | the fields above + `mounted_mode_active` |

Rules:

- Every request carries a unique, stable `transaction` (e.g. `<room_id>-<step>-1`): a resend
  of the same transaction replays the reply instead of acting twice.
- Order matters: schedule before holiday; one holiday **per room** with a fixed id (since 0.15.0 a
  room added to an active holiday joins it, but one holiday per room keeps cancellation simple).
- Arming is **not** part of this lot: it is its own step (phase 3), with its own preview, between
  the batch's `room/create` requests and the rest of the room lots. The coordinator refuses
  `set-schedule` and `set-settings` for a room that is not armed.
- Execution: the writing session sends the steps in order, reads after each request
  (`bridge/response` or the room/holiday view), and **stops at the first failure or mismatch**.
  A 500 means nothing was sent: wait 15–30 s, read, and only then resend the same step with the
  same `transaction`. A request without reply may still have acted: read before resending.
- Several rooms can share one preview (one table per room) when the owner prefers; execution is
  still room after room.

### Phase 3 — Grouped arming

Right after the `room/create` requests of the batch: one `room/arm` request for every room of the
batch, with its own preview and approval, never inside a room's write set:

```json
{"room_ids": ["<room_id>", "<room_id>"], "transaction": "<batch>-arm"}
```

No restart. Read back `danfoss_rooms/bridge/rooms`: each room shows `armed: true` and
`armed_source: "runtime"`. The reply lists the active holidays each room joins
(`joins_active_holidays`).

Fallback: if the reply is `status: "closed"` (runtime arming off), one `armed_rooms` change for the
whole batch, read `armed_rooms` just before, one restart, then `danfoss_rooms/bridge/state` =
`online` before continuing.

### Phase 4 — Final read-back

After the last room of the batch, one `/get` per head and one read of the coordinator views,
compared with the plans:

| Room | Head | Setpoint | Mode | Lock | Bounds | Exercise | Orientation | Display | Mounted | Holiday | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `<room_id>` | `<Room>-1` | 5 | setpoint | lock | 5–21 | sat 10:00 | horizontal | normal | false | `vacances-<room_id>` active | conform |

Deviations are listed with the proposed correction and go back through phase 2 (one preview).
Also check: exactly one holiday per room, each room `armed: true` in `danfoss_rooms/bridge/rooms`
(`armed` / `armed_source`), and each room in its holiday's `applied_rooms` in
`danfoss_rooms/bridge/holidays`.

### Phase 5 — Close

Room notes updated (local, with real addresses), plan files marked done, the coordinating session
informed. Things that cannot be checked until heating resumes (adaptation, preheat, boiler relay)
go to a dated follow-up list.

### Approvals per room, before and after

| | 2026-12-21 | Validated |
|---|---|---|
| Unpair | 1 per head | 1 per room |
| Pairing + renames | 1 per window + 1 per rename | 1 per room (2 windows for 6–7 heads) |
| Coordinator writes + direct `/set` | 5–8 + 1–3 per head | 1 per room (or per batch) |
| Arming | 1 per room (1 restart each) | 1 `room/arm` per batch, no restart |
| Read-back | ad hoc | 1 table per batch |

## 3. Tooling changes

Estimates are rough working days, including tests; real-hardware validation follows
`docs/guides/first-write.md`. State as of 2026-12-22.

| Prio | Change | Repository | Effort | Gain | State |
|---|---|---|---|---|---|
| 1 | **Multi-step lot in the admin connector**: one preview, one token, N `mqtt.publish` calls in order, stop on first failure, read-back step. The lot executor already runs a list of steps. | `homeassistant-admin-mcp` | 0.5–1 d | One approval per room with no coordinator change. | Draft PR homeassistant-admin-mcp#24 |
| 2 | **Direct broker writes** in the mqtt connector: publish (batch) with a whitelist limited to `danfoss_rooms/bridge/request/#`, `zigbee2mqtt/+/set`, `zigbee2mqtt/+/get`, `zigbee2mqtt/bridge/request/permit_join`, `…/device/rename`. Removes the dependency on Home Assistant's MQTT client (all 500s came from it). | `mqtt-mcp` | 1–1.5 d | No lost writes when HA reconnects. | Draft PR mqtt-mcp#6 |
| 3 | **Room plan + read-back tool**: `z2m_piece_preparer(plan)` renders the phase 2 table from a plan file and live state; `z2m_piece_relire(plan)` does the `/get`s and returns the conform/deviation table. | `mqtt-mcp` | 1.5–2 d | Read-back in one call; same table every time. | Draft PR mqtt-mcp#7 |
| 4 | **Cloud survey to plan file**: room, members, nodeId → IEEE, schedule, comfort/setback, bounds, settings, orientation, sensor link; flags differences from the site default. | `danfoss-ally-mcp` | 1–1.5 d | Phase 0 in minutes, no transcription errors. | Draft PR danfoss-ally-mcp#32 |
| 5 | **Arming without restart**: runtime `room/arm` / `room/disarm` requests (persisted, audited), `armed_rooms` option kept as the initial set. | `pydanfoss-cloud` (+ add-on bump in `danfoss2mqtt`) | 1–2 d | No restart storm; one `room/arm` per batch, outside the room lot. | Done (pydanfoss-cloud 0.15.0, add-on 0.2.7) |
| 6 | **Idempotent `room/apply-plan`**: one request carrying members, sensor, schedule, settings and per-head extras (exercise, orientation, display); computes the diff with the current state, writes only what differs, answers per step. Needs `ROOM_SETTING_KEYS` extended (exercise day/time, orientation, display) and value validation for them. | `pydanfoss-cloud` (+ add-on in `danfoss2mqtt`) | 3–4 d | One request per room; re-runnable to fix deviations. | Postponed |
| 7 | **Site default settings template**: default bounds, lock, window detection, exercise, preheat applied by `room/create` unless overridden; the plan only lists differences. | `pydanfoss-cloud` (option in `danfoss2mqtt`) | 0.5–1 d | No forgotten upper bound. | Postponed |
| 8 | **Holiday fixes**: put a room added to an active holiday on holiday; on cancel, keep rooms covered by another active holiday. | `pydanfoss-cloud` | 1 d | Removes the two traps that made duplicates dangerous. | Partial (0.15.0: a room joins an active holiday; cancel still exits a room covered twice) |

Suggested order: 1 and 2 before the next on-site day (they alone give "one approval per room"),
then 4 and 3, then 5, 7, 8; 6 last, once the manual batch has been run a few times and the plan
format is stable.
