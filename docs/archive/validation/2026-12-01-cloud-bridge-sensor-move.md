# Cloud-bridge sensor move — supervised trial

**Status: run on 2026-12-01 — PASSED both ways.** A room sensor already in a room was moved to another room in
one gesture from the side panel, then moved back. Each time the bridge took it out, read it out, put it in and read
it in; the cloud's device → room map showed the new room at once, the heads of the new room took the sensor within
one or two minutes, and the heads of the old room dropped it 20 to 30 minutes later. Nothing heated during the trial.
Every write needed Rémi's explicit go-ahead, one per write, given at the keyboard.

What it covers: the `sensor_room` move of `pydanfoss-cloud` 0.11.0 (`danfoss2mqtt` 0.1.13) and the panel's
"Move to this room" (integration 2.4.0; 2.4.1 was running). Design and earlier trials:
[`../sensor-room-assign.md`](https://github.com/aghulas/pydanfoss-cloud/blob/main/docs/sensor-room-assign.md),
[`2026-11-28-cloud-bridge-sensor-room.md`](2026-11-28-cloud-bridge-sensor-room.md).

Anonymised: `Sensor S` (the trial sensor), `Room R` (its room, 4 heads `H1`–`H4`), `Room T` (the target room, 1 head
`HT`, no sensor). Times are local (CET). Every head was read on the per-device cloud route through the MCP connector
`danfoss-ally`, independent of the bridge, the broker and Home Assistant.

## Conditions

- Evening, setback period: every head in setback (14 °C), valves at 1 %, no head heating. `Room R` and `Room T`
  share the same gateway and sit side by side.
- Add-on gate open for every sensor (decision of 2026-11-29). The three other sensors were read before and after:
  unchanged.

## Baseline (19:56)

| | `ext_measured_rs` | `radiator_covered` | Measured | State |
|---|---|---|---|---|
| `HT` | -8000 (no sensor) | false | 17.9 °C | NoHeat |
| `H1`–`H4` | 1880 (`Sensor S`, 18.8 °C) | true | 17.9–18.8 °C | NoHeat |

## Move 1 — `Room R` → `Room T` (clicked about 20:20)

| Time | `HT` | `H1`–`H4` |
|---|---|---|
| ~20:22 (+2 min) | **1870** (takes the sensor), `radiator_covered` false → **true** | 1870 |
| ~20:31 (+11 min) | 1870 | 1870 (frozen) |
| ~20:41 (+21 min) | 1860 (follows the sensor) | 1870 (frozen: no longer follows the sensor) |
| ~20:51 (+31 min) | 1850 | **-8000 on all four** |

- Cloud map (`bridge/sensor_rooms`, read live): `Sensor S` in `Room T` at the first read after the click. No
  warning in the add-on log (a take-out not confirmed, or a failed put-in, logs a warning).

## Move 2 — `Room T` → `Room R` (clicked about 20:55)

| Time | `HT` | `H1`–`H4` |
|---|---|---|
| ~20:57 (+2 min) | 1850 | **1850** (`H1` read; takes the sensor back) |
| ~21:07 (+12 min) | 1850 | **-32768 on all four** (transient) |
| ~21:17 (+22 min) | **-8000** | **1840 on all four** (sensor 18.4 °C) |

- Cloud map: `Sensor S` back in `Room R` at the first read. No warning in the add-on log.
- End state = start state: `Sensor S` in `Room R`, `HT` without a sensor.

## What it shows

- **The move works in one gesture, both ways**, through the bridge's take-out → read → put-in → read. The cloud map
  follows at once.
- **The room that receives the sensor takes it fast** (1 to 2 minutes). On 2026-11-28 a put-back had also come back
  within minutes.
- **The room that loses the sensor keeps its last value frozen, then reads -8000** — here between +21 and +31 min
  (on 2026-11-28: between +10 and +19 min). The delay varies; never conclude before +30 min.
- **-32768 is a transient after a put-back**, seen again here at +12 min between two readings of the sensor, as on
  2026-11-28.
- **`radiator_covered` is set by the association**: `HT` went false → true when it received the sensor, and stayed
  true after losing it (still true at +22 min of move 2). `H1`–`H4` were true throughout. The earlier record said the
  association did not set it; this run shows it does, and that taking the sensor out does not clear it.
- No head heated and the setpoints did not move.

## Open

- ~~`radiator_covered` left true on `HT` after the sensor left.~~ **Restored** the same evening (about 21:30): written
  false through the local tunnel (Zigbee attribute `0x4016`, the route proven on 2026-11-23/24), accepted by the
  head (status 0), and read back false on the per-device cloud route right after. `HT` is back to its pre-trial
  state. Lesson: after taking a sensor out of a room, check `radiator_covered` on that room's heads.
- The move's failure paths (take-out not confirmed, put-in refused) are covered by tests only.
