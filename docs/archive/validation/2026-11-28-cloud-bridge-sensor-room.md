# Cloud-bridge sensor room — supervised trial

**Status: run twice on 2026-11-28 — routes PROVEN, effect on the heads PROVEN both ways.** Both cloud writes
(take out, put back) went through the bridge and were read back from the cloud's device → room map. Second run
(evening, with regular reads): after a take-out the heads read -8000 ("no sensor") between +10 and +19 min; after a
put-back they read the sensor again within a few minutes, through a transient -32768. The gate is closed again.
Results: [Results](#results-2026-11-28) at the end. Every live write below needed Rémi's explicit go-ahead, **one go-ahead per write**, given at the keyboard.

What it covers: putting a cloud room sensor (`014G2480`, served by `danfoss2mqtt`) that is in no Danfoss room
into the Tuya room of the heads it should serve, from the sensor's page in the integration's side panel
(`sensor_room`, contract [`../companion-contract.md`](../../architecture/companion-contract.md) §3, design
[`../sensor-room-assign.md`](https://github.com/aghulas/pydanfoss-cloud/blob/main/docs/sensor-room-assign.md)). Then taking it out and putting it back, to prove both
routes. The general rules are in [`../first-write-procedure.md`](../../guides/first-write.md).

⚠ **This changes what the room's heads regulate on.** A sensor in a room is meant to become the reference
measurement of its heads (`ext_measured_rs` stops being -8000). When the app did it on 2026-11-28, a head of that
room also showed `radiator_covered` = true (design note §1, "Observed side effect"): this trial records it at
every read, to tell whether the gateway sets it on association or the app sends a second write.

## What is written, and how it is checked

| Step | Who | What |
|---|---|---|
| Ask | Panel (admin) → WebSocket `sensor/set_room` | Checks: sensor known, `sensor_room` advertised, room of its home on `bridge/sensor_rooms`, not in another room, no other sensor in the room. Publishes `{"sensor_room": {"room_id"}}` on the sensor's `/set`. Shows "Awaiting the bridge…" |
| Validate | Bridge | Gate open for this sensor; fresh reads of the home's rooms (`m.life.group.room.map.get`) and device → room map (`m.life.my.group.device.sort.list` v2.1); same checks |
| Write | Bridge | One `smartlife.m.custom.wkf.device.relation.save` (put in) or `.delete` (take out) `{bizId, bizType: 6, parentId, parentType: 4}` |
| Read back | Bridge | Re-reads the device → room map (up to 3 reads, 5 s apart), republishes `bridge/sensor_rooms` at once with what it read; logs "confirmed" or "NOT confirmed" |
| Show | Panel | Re-reads the overview every 3 s (2 min at most) and clears "Awaiting" only when `bridge/sensor_rooms` shows the asked room |
| Independent read-back (link) | The Danfoss app | The sensor's page shows its room (the app reads the same map, but through its own session) |
| Independent read-back (effect) | MCP connector `danfoss-ally` | `danfoss_appareil` on each head of the room: `ext_measured_rs` and `radiator_covered` (raw and decoded). Does not go through the bridge, the broker or Home Assistant |

The route was captured from the app on 2026-11-28 (app name `thing.m.custom.wkf.device.relation.save` /
`.delete`, keys above). **Through this bridge it is not proven yet**, and neither is the `smartlife.m.*` wire
name the client sends (the SDK's usual rewrite of `thing.m.*`): this trial is its first write.

## Builds needed (not released yet)

- `pydanfoss-cloud` with `sensor_rooms` (branch `claude/sensor-room-assign`), in a release;
- add-on `danfoss2mqtt` with the options `sensor_rooms_writes` / `sensor_rooms_trial_sensor` and a pin on that
  release;
- the integration with the sensor page section and `sensor/set_room` (branch `claude/sensor-room-assign`).

Check what actually runs on the Pi before the trial (a HACS update can replace a hand-deployed build).

## Preconditions

- **One driver of the live install**: no other session restarts Home Assistant or the add-on, changes options
  or deploys while the gate is open.
- **Trial sensor `Sensor S`**: online, in **no** Danfoss room now (`bridge/sensor_rooms` shows `room_id: null`,
  the app agrees). If the chosen sensor is already in its room (the 2026-11-28 capture left one so), start at
  step 5 (take out), then step 3 (put back).
- **Trial room `Room R`**: the Tuya room of the heads `Sensor S` should serve, chosen by Rémi, holding **no
  other sensor**, with at least one head that the MCP connector reads (`danfoss_appareil`). `Sensor S` sits in
  `Room R` physically, away from radiators, windows and doors.
- Time of day: a slot where `Room R` is **not** in comfort heating, so a change of reference does not swing
  the room while it is occupied. Note its heads' setpoints and `pi_heating_demand`.
- The Danfoss app open on `Sensor S`'s page (to observe; check it is not logged out).
- A way back that does not depend on this code: the sensor's room setting in the app.

## Steps

1. **Baseline (read only).**
   - `bridge/sensor_rooms` (Developer tools → MQTT, or the add-on log): `Sensor S` → `room_id: null`, `Room R`
     listed in its `rooms`. Record the whole entry as `E0` (anonymised: no ids here).
   - Panel, `Sensor S`'s page: **Danfoss room** = "In no room", read-only note (the gate is still closed).
   - App: `Sensor S` in no room.
   - MCP `danfoss_appareil` on every head of `Room R`: record `ext_measured_rs` (expected -8000),
     `radiator_covered` (raw value and decoded) and the measured temperature, as `H0`. Also `danfoss_appareil` on `Sensor S`: its temperature.
   All three must agree on "no room". Stop if not.
2. **Arm** (add-on options, needs the go-ahead "arm"): `sensor_rooms_writes: true`,
   `sensor_rooms_trial_sensor: <Sensor S device id>`. Restart the add-on. Check:
   - the add-on log has one warning "sensor room writes OPEN (trial sensor … only)";
   - `bridge/devices`: `Sensor S` carries `danfoss.set_keys: ["sensor_room"]`, **every other sensor `[]`**;
   - panel: `Sensor S`'s page shows the warning, the room picker without rooms holding another sensor, and
     **Put in this room**; another sensor's page stays read-only.
3. **Write 1 — put `Sensor S` in `Room R`** (go-ahead "write 1"). Pick `Room R`, click **Put in this room**,
   accept the confirmation.
   - Panel: "Awaiting the bridge…", then **Danfoss room** = `Room R` within about 20 s.
   - Add-on log: "sensor … put in room … (confirmed by a read of the device rooms)". Record the delay.
   - App: `Sensor S` shows `Room R`.
   - `bridge/rooms`: the schedule group of `Room R` (if any) names `Sensor S` as its `sensor` on the next
     cycle (the write wakes it at once).
   - **Effect**, MCP `danfoss_appareil` on each head of `Room R`, at +2, +5 and +15 min: `ext_measured_rs`
     leaves -8000 and follows `Sensor S`'s temperature (×100); record `radiator_covered` (raw and decoded) at
     each read too. Record the delays.
   - **Stop** if, at +15 min, the heads show `ext_measured_rs` but **not** `radiator_covered` (the app's gesture
     gave both): the app likely sends a second write the bridge does not. Restore from the app, record the
     values, and do not open the gate wider; that write must be captured and designed first.
   Pass: panel, bridge and app agree on `Room R`, nothing else moved on `bridge/sensor_rooms`, and the heads
   take the sensor. Room moved but heads still -8000 after 15 min: **"applied, no effect"**, not a pass:
   record it, take the sensor out (step 5) only if Rémi asks, and stop the widening there.
   A panel or bridge `Room R` that the app does not show is the "accepted but not applied" failure:
   **stop and restore from the app**.
   "NOT confirmed" in the log: read the app and the MCP **before** anything else; never retry blindly.
4. **Watch** (read only), as long as Rémi wants, at least one heating period: `Room R`'s temperature and its
   heads' valve openings stay sensible (no runaway heating or cooling compared with the days before).
5. **Write 2 — take it out** (go-ahead "write 2"; only to prove the `delete` route, and only if Rémi wants the
   proof now). Click **Take out of this room**, accept.
   - Panel / log / app: "In no room". MCP at +2, +5 and +15 min on each head of `Room R`: `ext_measured_rs`
     back to -8000, and `radiator_covered` (raw and decoded): record whether it goes back to `H0` or stays
     true (either way, record it; a `radiator_covered` that stays true with no sensor is reported to Rémi
     before write 3).
6. **Write 3 — put it back** (go-ahead "write 3"), as step 3. Ends in the state Rémi wants to keep.
7. **Refusals (no cloud write, no go-ahead needed, one at a time).**
   - Panel: the picker never lists a room that holds another sensor; with `Sensor S` in a room, only
     **Take out** is offered.
   - From Developer tools → MQTT, publish on **another** sensor's `/set`:
     `{"sensor_room": {"room_id": "<one of its home's rooms>"}}`. Expected: add-on log "sensor room writes are
     closed", **no** change in the app or on `bridge/sensor_rooms`. Skip it if Rémi prefers not to publish by
     hand.
8. **Disarm** (go-ahead "disarm"): `sensor_rooms_writes: false`, `sensor_rooms_trial_sensor: ""`, restart the
   add-on. Check every sensor advertises `[]` and every sensor page is read-only again.
9. **Final read-back**: app and `bridge/sensor_rooms` show `Sensor S` in the room Rémi chose to keep; every
   other sensor as in `E0`; the heads of `Room R` as expected (`H0` if it was taken out, the sensor's
   temperature if it was kept in).
10. **Record** the result here (versions, delays per step, what each source showed), anonymised: no real
    device ids or room names in this repository.

## Stop and restore at once if

- the app does not show the change within about a minute while the panel or the bridge does;
- any other sensor's room, or any head outside `Room R`, changes;
- the bridge's write gives `ext_measured_rs` but not `radiator_covered` on `Room R`'s heads within 15 min (step 3);
- the bridge logs "NOT confirmed" or a write failure (record the error; it may be the `smartlife.m.*` wire name);
- `Room R`'s heads behave oddly once on the sensor (setpoint jumps, valves fully open with the room warm);
- the app is logged out, or there is any doubt about restoring.

Restore through the sensor's room setting in the app, back to the state Rémi chose, then disarm.

## After a pass

- Open the gate to every sensor only by a separate decision (`sensor_rooms_trial_sensor: ""`), recorded here.
- Update `CloudClient.async_sensor_room_save` / `_delete`'s docstrings and the contract to say the bridge route
  is proven, in a pull request of its own.

## Results (2026-11-28)

Versions on the Pi: integration 2.3.1, add-on `danfoss2mqtt` 0.1.11 (`pydanfoss-cloud` 0.9.0). Times in UTC.
Anonymised: `Sensor S` (a `014G2480` served by the bridge), `Room R` (its Tuya room, 4 grouped heads `H1`–`H4`,
reduced setback 14 °C, `pi_heating_demand` 1, valves 1 %, no comfort period during the trial).

`Sensor S` was already in `Room R` (put there from the app earlier that day), so the trial started at step 5
(take out), then step 6 (put back), as the preconditions allow.

### Baseline (E0 / H0)

- `bridge/sensor_rooms`: `Sensor S` → `Room R`; the three other sensors of the account each in their own room.
- MCP `danfoss_appareil` on `H1`–`H4`: `ext_measured_rs` **1570** (= the sensor's 15.7 °C ×100), `radiator_covered`
  **true** on all four. `Sensor S`: 15.7 °C.

### Arm (12:56)

`sensor_rooms_writes: true`, `sensor_rooms_trial_sensor: <Sensor S>`, add-on restarted. Log: one warning
"sensor room writes OPEN (trial sensor … only)"; only `Sensor S` was `room_writable` in the integration.

### Write 2 — take out (12:56:44)

- WebSocket `sensor/set_room` (`room_id: null`) → `status: sent`.
- `bridge/sensor_rooms` (re-read by the bridge from the device → room map): `Sensor S` → no room **within 8 s**.
  So `smartlife.m.custom.wkf.device.relation.delete` is accepted and applied by the cloud: the `smartlife.m.*`
  wire name works.
- Heads `H1`–`H4` at +2, +5 and +15 min: **unchanged**, `ext_measured_rs` 1570 and `radiator_covered` true.
  `heat_available` went false → true meanwhile (boiler side, not written).
- App read-back: not done (Rémi was asked; no observation recorded).
- No "NOT confirmed" and no error in the add-on log (the confirmation line is INFO, not shown there).

### Write 3 — put back (15:46:18)

- WebSocket `sensor/set_room` (`room_id: <Room R>`) → `status: sent`.
- `bridge/sensor_rooms`: `Sensor S` → `Room R`; the integration's overview showed it within 98 s (not seen yet at
  +11 s; finer timing not measured). Nothing else moved on `bridge/sensor_rooms`.
- Heads `H1`–`H4`, first read at about +2 min, then +4 and +15 min: `ext_measured_rs` **-32768** on all four,
  `radiator_covered` still **true**. The heads' own temperatures did change between reads (14.0–15.7 °C), so the
  cloud status was not frozen.

The drop from 1570 to -32768 happened **between the +15 min read after the take-out and the first read after the
put-back** (no read in those ~2 h 50). So it is not known whether the take-out caused it late, or the put-back
reset the external measurement first. Two lessons for the plan above:

- *(Corrected by the second run below.)* -32768 is **not** the "no sensor" value: that one is -8000, as the plan
  expected. -32768 (0x8000) appeared right after a put-back, as a transient;
- an effect on the heads can take longer than 15 min after a take-out: the "+15 min" stop rule is too short to judge
  a take-out.

### Disarm (16:07)

`sensor_rooms_writes: false`, `sensor_rooms_trial_sensor: ""`, add-on restarted (backup taken first). No
"sensor room writes OPEN" line any more; every sensor `room_writable: false` in the integration. `Sensor S` stays
in `Room R`.

### Verdict

- **Proven through the bridge**: both routes (`relation.delete`, `relation.save`) change the cloud's device →
  room map, read back from an independent route within seconds to about a minute; the gate confines writes to the
  trial sensor and closes cleanly.
- **Proven**: after a bridge put-back the heads take the sensor as their reference; after a take-out they drop to
  -8000 ("no sensor"). Timings in the second run below (the first run's "+15 to +55 min" was only a bound between
  two sparse reads).
- **`radiator_covered`**: true throughout, with and without a sensor in the room — not set by the association
  itself in this trial.
- Not done in this run: the refusal checks of step 7 and the app read-back (done on 2026-11-29, see below).

### Follow-up read (16:43, about 57 min after the put-back)

All four heads `H1`–`H4` read `ext_measured_rs` back on the sensor: 1560, 1550, 1550, 1550 (the sensor read
15.5–15.6 °C), `radiator_covered` still true. At +15 min (about 16:01) they were still at -32768. So a bridge put-back
does make the heads take the sensor as their reference, with a delay between 15 and about 55 min; the
"+15 min" stop rule in the plan is too short for it.

## Second run (evening, 2026-11-28, regular reads)

Same sensor `Sensor S`, same room `Room R`, same four heads, same versions. Gate armed again (19:56 local-Pi log time,
trial sensor only), disarmed afterwards. One go-ahead per write. Times in UTC; "T" = time of the write.

| Time | Event | `ext_measured_rs` on the heads |
|---|---|---|
| baseline | sensor in `Room R`, 15.5 °C | 1550 on all four |
| 19:03:39 | **take-out** sent; cloud map read back: no room at +9 s | |
| 19:04 (T+1 min) | | 1540 (heads #1, #4 read) |
| ~19:13 (T+10 min) | | 1540 (heads #1, #4) |
| 19:22 (T+19 min) | | **-8000** (heads #1, #4) |
| 19:31 (T+28 min) | | **-8000 on all four** |
| 19:38:14 | **put-back** sent; cloud map read back: `Room R` at +8 s | |
| ~19:39 (T+1 min) | | 1540 (head #1) |
| 19:42 (T+4 min) | | **-32768 on all four** |
| 19:47 (T+9 min) | | 1540 (heads #1, #4) |
| 19:50 (T+12 min) | | **1540 on all four** (sensor 15.4 °C) |

What it shows:

- **Take-out**: the heads lose the external measurement between +10 and +19 min and read **-8000**, the value the
  plan expected for "no sensor". The cloud map changed within 9 s: the heads follow with a delay of 10–19 min.
- **Put-back**: the heads read the sensor again within a few minutes, with a transient **-32768** on all four at +4 min
  between two reads at 1540. The sequence 1540 → -32768 → 1540 is not explained (a transient state of the heads, or two
  read routes updating at different times). The first run's -32768 readings (+2 to +15 min) were this same transient;
  the recovery it then showed at +57 min was only the first read after it had cleared.
- `radiator_covered` stayed **true** at every read, with and without a sensor in the room.
- Disarm: add-on restarted after a backup; no "sensor room writes OPEN" line; `Sensor S` `room_writable` false again
  (the integration showed it true for a short while after the restart, then false). `Sensor S` stays in `Room R`.

## Read-back and refusal checks (2026-11-29)

Run with the gate closed, after the second run.

- **App read-back**: Rémi read the app (his own session, independent of the bridge): `Sensor S` is assigned to
  `Room R`. `bridge/sensor_rooms` gave the same room, and the three other sensors were unchanged. Link confirmed
  from a third source.
- **Panel refusal**: with the gate closed, all four sensors read `room_writable: false` in the panel overview (the
  pages are read-only).
- **Bridge refusal**: one `{"sensor_room": {"room_id": "<another room of its home>"}}` published by hand on the
  `/set` topic of **another** sensor (a sensor in its own room, unrelated to the trial), through the Home Assistant
  `mqtt.publish` service, with Rémi's go-ahead on the preview. The add-on log answered `sensor_room refused for
  sensor …: sensor room writes are closed (add-on option sensor_rooms_writes / sensor_rooms_trial_sensor)`;
  `bridge/sensor_rooms` showed that sensor still in its room afterwards. No cloud write was sent.

- **Bridge refusal, gate open for the trial sensor only** (same day, add-on re-armed for the trial sensor, then
  disarmed): the same hand-published `sensor_room` on the same non-trial sensor's `/set`, with Rémi's go-ahead on the
  preview. Same answer in the add-on log (`sensor_room refused for sensor …: sensor room writes are closed`); that
  sensor stayed in its room on `bridge/sensor_rooms`; no cloud write. The gate therefore lets only the trial sensor
  through. Disarmed afterwards (backup, restart, no "sensor room writes OPEN" line).

All step-7 checks are done.

## Gate opened to every sensor (2026-11-29)

Decision by Rémi, taken after the trial and the step-7 checks: `sensor_rooms_writes: true` with
`sensor_rooms_trial_sensor` empty (add-on log: "sensor room writes OPEN (every sensor)"). Every sensor now
advertises `sensor_room`. The proof behind it covers **one** sensor and its four heads; the other sensors were not
exercised, and each assignment changes what the room's heads regulate on (heads follow a take-out after 10–19 min).
The bridge's own checks stay in force: a room of the sensor's home, a sensor already in another room is refused
(take it out first), a room that already holds another sensor is refused.

