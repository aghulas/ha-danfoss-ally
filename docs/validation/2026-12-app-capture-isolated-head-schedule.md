# App capture — editing the schedule of an isolated head — plan

**Status: run on 2026-12-15, stopped after gesture 1** (the stop clause fired: the head went flat). Gesture 2 was
not made. The plan below is kept as written; the record of the run is in [Result](#result-2026-12-15) at the end.

## Why

On 2026-12-14 an isolated head (a head in no Tuya room) was found running a flat 21 °C, 24 h a day, while the app
showed it a weekday schedule (comfort 08:00–18:30 Monday, Tuesday, Thursday, Friday, setback 14 °C otherwise). That
one head kept a boiler relay on most of the time (the relay is on as soon as one head of its building asks for heat:
read-only analysis of 2026-12-05 → 12-13).

Three cloud writes were accepted and **never reached the head** (each read back in the head through the local
tunnel):

| Write | Route | Addressing | Result in the head |
|---|---|---|---|
| Setback setpoint DP 119 = 14 °C | Tuya cloud MQTT publish | head's gateway | unchanged (the cloud already held 14, so nothing was pushed) |
| Weekly schedule (4 days) | `tuya.m.custom.wkf.week.timer.delete` + `.create` | `resType` 1, `gwId` = **the head** (connector default, wrong) | unchanged at +55 min |
| Same schedule | same | `resType` 1, `gwId` = **the head's gateway** (`meshId`, the shape proven on 2026-11-17) | unchanged at +17 min |

The schedule was then written **through the local tunnel** (Zigbee `SetWeeklySchedule`, plus setback 14 °C) and read
back right: that fixed the head, but a schedule written locally can be overwritten by the cloud (incident of
2026-12-01/02). We still do not know how the **app** writes the schedule of an isolated head, nor whether the app
itself reaches this head. This capture answers that.

The connector's wrong default was fixed (danfoss-ally-mcp #27: `gwId` = the head's gateway, a `gwId` equal to the
head is refused). The integration's own path (`api/client.py` `_resolve_target`) already used the gateway.

## Questions

1. **Which calls** does the app send when the schedule of an isolated head is edited: route names, versions,
   parameters (`devId`, `gwId`, `resId`, `resType`, `loops`, `periods`, anything else), order?
2. **Is there a second step** after the schedule calls: a "sync to device" call, a `settings.change`, a DP publish,
   a re-read the app needs before it pushes?
3. **Does the app's edit reach the head**, and how fast (read back through the local tunnel)?
4. Does the app send the setback / comfort setpoints with the schedule, or rely on the head's own values?

## Set-up

- Android emulator, AVD `danfoss34`, Danfoss Ally app, Frida in spawn mode, the HTTP request hook used on
  2026-11-28 (`thing.m.api.batch.invoke` sub-calls expanded, output filtered to `*.wkf.*`, `*.timer.*`,
  `*.dp.*`, `*.settings.*`, `*.device.*`). Raw capture deleted after extraction.
- **Known blind spot:** the hook sees the app's HTTP API requests only, not a DP the app might publish on the Tuya
  cloud MQTT. So, at the same time, a **listen-only** cloud-MQTT session on the head's gateway (MCP connector
  `danfoss_mqtt_cloud_ecoute_lancer`), started before the gesture and stopped after it. It publishes nothing.
- MCP connector `danfoss-ally` for the read-backs: `danfoss_local_tete` (in the head, through the tunnel),
  `danfoss_tuya_programmes` (the cloud's copy), `danfoss_appareil` (`OccupiedSetpoint`, `pi_heating_demand`).
- The connector restarted after #27 (Claude Desktop relaunched), so its own reads use the gateway.

## Preconditions

- The evening check of 2026-12-14 and the morning check of 2026-12-15 are done and recorded: whether the cloud
  rewrote the locally written schedule overnight. If it did, record it first; the capture then also tells which
  path the cloud uses to push.
- One driver of the live install: no other session writes to the heads, the add-ons or Home Assistant during the
  capture.
- Out of the comfort hours of that head (before 08:00 or after 18:30, or a Wednesday), so a wrong push costs no
  comfort; or during them if Rémi prefers, the content being identical.
- The app is logged in on the emulator, on its own session (the connector and the bridge keep theirs).

## Steps

1. **Baseline (read only).** Local read of the head (`danfoss_local_tete`): schedule, comfort, setback, setpoint
   in force. Cloud copy (`danfoss_tuya_programmes`, filter on the head's name). `danfoss_appareil`: `OccupiedSetpoint`,
   `pi_heating_demand`. Record all three.
2. **Start the listeners.** Frida hook on the app (spawn), then the listen-only cloud-MQTT session on the head's
   gateway.
3. **Gesture 1 (go-ahead "geste 1").** In the app, open the head's schedule and set **Monday** to **08:00–18:00**
   (comfort end moved 30 min earlier), save. Note the time.
4. **Read-back at +1, +5, +15 min**: local read of the head (Monday expected 14 → 21 at 08:00 → 14 at 18:00),
   cloud copy, `OccupiedSetpoint`.
5. **Gesture 2 (go-ahead "geste 2").** Put Monday back to **08:00–18:30**, save. Read back as in step 4.
6. **Stop the listeners.** Extract the HTTP calls of both gestures and any MQTT frame between them, then delete the
   raw capture.
7. **Final read-back**: the head's schedule equals the baseline (Monday 08:00–18:30). If not, restore it through
   the local tunnel (proven on 2026-12-14) and say so.

## Stop and restore at once if

- the head's local read shows another day changed, or the schedule emptied, or a setpoint other than 14 / 21;
- the head goes to a manual or flat setpoint (as recorded on 2026-11-19 for an isolated head after accepted cloud
  calls);
- the app or the emulator logs the account out, or the hook breaks the app (as on 2026-11-28: a reboot under the
  hook lost one gesture — redo the gesture, never guess).

Restore = the local tunnel write of the baseline schedule, then a local read-back.

## Outcomes and what follows

| What the capture shows | Next step |
|---|---|
| The app uses the same `week.timer` calls with the same shape, and the head **does not** change | The cloud cannot push a schedule to this head: keep the local tunnel for it, find why (gateway, firmware 0.2.2, the head's programming mode 3), and make the integration refuse a cloud schedule write it cannot verify |
| Same calls, and the head **does** change | Something in our call differs (a parameter, the order, the session): diff the two and fix `pydanfoss-cloud` / the connector, then one supervised write through our code |
| Other calls, or an extra step (HTTP or MQTT) | Add that route to `pydanfoss-cloud` and the connector, then one supervised write through our code, read back in the head |

The record of the run goes in this file (anonymised: no device ids or room names), as for the other trials.

## Result (2026-12-15)

Times are local (Europe/Paris). All read-backs are local reads of the head through the tunnel unless said
otherwise.

### Evening and night before the capture

| When | Schedule in the head | Comfort / setback in the head |
|---|---|---|
| 2026-12-14 18:31 | Mon, Tue, Thu, Fri: 00:00 → 14, 08:00 → 21, 18:30 → 14; other days 14 all day (the schedule written locally at 14:15) | 21 / 14 |
| 2026-12-15 06:32 | **21 °C all day on all 7 days**, one transition a day; setpoint 21, valve 100 % | 21 / **21** |

- Home Assistant's history dates the change: the head's setpoint went from 14 to 21 at **01:55**. It was the only
  one of the 68 thermostats Home Assistant follows whose setpoint changed between 01:30 and 02:30.
- Not the app: the hook ran all night and saw only reads. Not the MCP connector: no write since 2026-12-14 15:14.
  The gateway stayed online; no scheduled job on the Mac runs near 01:55.
- The cloud's copy of the schedule (`week.timer.list`) was **intact** (08:00–18:30), so the overwrite does not
  come from that copy as stored.
- The local write erased on 2026-12-02 was also erased around 01:53. A nightly push, cause not found.

The head was restored through the local tunnel at 08:48 (7 writes, read back right, setback back to 14) and read
again at 10:08, just before gesture 1: unchanged.

### What the app sends (question 1, 2, 4)

Gesture 1 (Monday 08:00–18:30 → 08:00–18:00), saved at 10:09:32. The app sent **one** write call:

```
tuya.m.custom.wkf.week.timer.create  v1.0
  devId   = <head>
  gwId    = <head>          # the head's own devId, NOT its gateway
  resId   = <head>
  resType = 1
  pid     = <product id>
  loops   = 0100000         # Monday only
  periods = [{"startTime":"08:00","endTime":"18:00"}]
```

- **No `delete`** before it, no `settings.change`, no setpoint (question 4: the setpoints are not sent with the
  schedule), no other write in the HTTP capture. Before the save, the app read the same route with the same
  addressing (`week.timer.list`, `holiday.timer.list`, `holidaysat.timer.list`: `gwId` = `devId` = `resId` =
  the head).
- **No second step** over HTTP (question 2). The listen-only cloud-MQTT session saw 43 frames from the head in the
  minutes after the save: the gateway did push something to it.

Two differences with our writes:

| | App | `pydanfoss-cloud` `_resolve_target` + MCP connector |
|---|---|---|
| `gwId` for an isolated head | the head's devId | the gateway's `meshId` |
| Calls per day | `create` only | `delete` then `create` |

The docstring of `_resolve_target` already noted that the contract (§4.1) says devId and the code uses meshId.

### What the head did (question 3)

| Local read | Schedule in the head | Setback in the head |
|---|---|---|
| 10:08 (before) | Mon, Tue, Thu, Fri 08:00–18:30; 14 otherwise | 14 |
| 10:10:04 | Monday emptied, the other days 21 all day | 21 |
| 10:10:17, 10:14, 10:24 | **21 °C all day on all 7 days**, one transition a day, Monday included | 21 |

The cloud's copy read **Monday 08:00–18:00**, as saved. The head's DPs on the cloud side were the usual ones
(setback 140 on DP 109 and DP 119, comfort 210 on DP 118): none of them holds 21 for the setback.

So the app's write **does reach the head within 30 s**, but what arrives is a flat 21 °C week, the same state as
the 01:55 overwrite. The hypothesis "a setback of 21 stored in the head makes a correct schedule look flat" does
not hold: the setback was 14 before the push and the push set it to 21; and Monday has a single transition while
the saved day has a comfort range.

### Reading

The outcome is none of the three rows planned above: the app's calls differ from ours **and** the head changes,
but to a wrong, flat schedule. What we know:

- `gwId` = the head's devId, `create` only, reaches this head at once. Our shape (gateway `meshId`,
  `delete` + `create`) did not reach it on 2026-12-14 (+17 min). The same head received nothing from our first
  try on 2026-12-14 either, which used `gwId` = the head but with `delete` + `create` (+55 min).
- The gateway's push to this head turns the week into a flat 21 °C. Same result at 01:55 with no app action.
- Other isolated heads take cloud schedules correctly (one on 2026-11-17, one on 2026-12-02 with the gateway
  `meshId`; the audit of 2026-12-14 found every other readable isolated head matching the cloud's copy). The
  fault looks local to this head or to what its gateway holds for it.

Leads, untested: the gateway's cached state for this head; the mode the cloud shows for it (`leaving_home`, where
a head that works shows `at_home`); its firmware (0.2.2) and programming mode (3).

### Consequences

- **Do not switch our writes to `gwId` = devId yet.** On this head it would deliver the same flat 21 °C; on the
  heads that work, the current shape is proven. Change it only after a supervised write on a head that works,
  read back in the head.
- The integration's schedule write for an isolated head stays as it is, and a cloud schedule write that cannot be
  verified in the head is still not trusted (guards 3–5 of `docs/isolated-head-schedule-writes.md`, still to
  build).
- For this head, the local tunnel is the only path that held, and only until the next push.

### Afterwards

- Gesture 2 (Monday back to 08:00–18:30) was **not made**: the cloud's copy still reads Monday 08:00–18:00.
- No local restore after gesture 1 is recorded.
- On 2026-12-21 the head read **14 °C all day on all 7 days**, comfort 14 and setback 14, no holiday active or
  planned in the cloud. What set it between 2026-12-15 and 2026-12-21 is not known.
- Still to do before the school term restarts: put the head back on its weekday schedule and read it back the next
  morning.
