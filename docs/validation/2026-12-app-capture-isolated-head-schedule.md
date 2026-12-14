# App capture — editing the schedule of an isolated head — plan

**Status: planned (written 2026-12-14), not run.** Nothing below is done until Rémi gives the go-ahead at the
keyboard, one go-ahead per gesture in the app.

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
