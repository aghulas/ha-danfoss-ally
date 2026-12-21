# Roadmap

What is shipped, and what comes next. Release-by-release history is in `CHANGELOG.md`; this page
only keeps what still decides future work.

## Where the project stands (2026-12-14)

- **2.x — Bridge + Companion, the only line in service.** Home Assistant reads Zigbee2MQTT (heads
  on a Zigbee coordinator) and `danfoss2mqtt` (heads, room sensors and boiler relays on Danfoss
  gateways, cloud path) through the local Mosquitto broker; the integration talks to the broker
  only (`docs/companion-contract.md`). Current release: **2.4.1**. On `main` and not yet released:
  the relay's "Linked rooms" sensor rename (#229).
- **Shipped and proven on real hardware since the switch-over (2.1 → 2.4.1):**
  - head settings through the cloud bridge (child lock, window detection, setpoint bounds), gate
    open to every head;
  - linking a boiler relay's rooms from the panel (proven, gate closed again);
  - putting a room sensor in a room and moving it to another room in one gesture (proven both
    ways, gate open to every sensor; `docs/validation/2026-12-01-cloud-bridge-sensor-move.md`);
  - a heat-required binary sensor (DP 162) for cloud-bridge heads.
- **Add-ons:** `danfoss2mqtt` (the cloud bridge) and `danfoss-room-coordinator` (room functions for
  Zigbee2MQTT heads, §5).
- **1.4.x — frozen.** The direct-cloud line gets no new feature. Its routing rules live on in
  `danfoss2mqtt` (`docs/architecture.md`).
- **`pydanfoss-cloud`** — the `api/` layer as a library, released from its own repository
  (`docs/publishing-pydanfoss-cloud.md`).
- **Not done yet: public HACS inclusion** (§6).

Cross-cutting goal, unchanged: exercise the code on other installs (firmwares, product ids,
gateway models) to make the DP assumptions more reliable.

### What changed the priorities in December

- **The boiler relay rule is known** (read-only analysis of the Home Assistant history,
  2026-12-05 → 12-13, with DP 162): a relay is on as soon as **one** head of its building asks for
  heat. No hysteresis, no delay beyond the bridge's read period, one room is enough. A single head
  can keep a whole circuit running.
- **The cloud can show a schedule an isolated head never received.** One isolated head ran a flat
  21 °C day and night while the app showed a weekday schedule; it alone kept a relay on most of the
  time. Three cloud writes (setback DP 119 over cloud MQTT, the weekly schedule addressed to the
  head, then to its gateway) were accepted and never reached the head; only the local tunnel fixed
  it, and only until the next night: the local schedule was overwritten at 01:55. The audit of
  2026-12-14 found every other readable isolated head matching the cloud. The app capture of
  2026-12-15 (`docs/validation/2026-12-app-capture-isolated-head-schedule.md`) shows the app
  addresses the head itself (`gwId` = its devId, `create` only) and does reach it within 30 s, but
  the gateway's push turns its week into a flat 21 °C. The fault is local to this head or to what
  its gateway holds for it; the cause is not found.

## Next

Ordered by what blocks what. No version number is attached until the work is scoped.

### 1. Now — before the school holidays

1. **Put the flat isolated head back on its weekday schedule before the term restarts**, through
   the local tunnel, and read it back the next morning (on 2026-12-21 it read 14 °C all week). Its
   cloud copy still reads Monday 08:00–18:00 (gesture 2 of the capture was not made).
2. **Pending read-backs** of the writes of 2026-12-14 (`radiateur_couvert`, valve exercise day) and
   of the relay that the flat head kept on.
3. **Release 2.4.2** with #229, then rename the `sensor.<relay>_rooms_calling_for_heat` entity ids
   on the live install.
4. **Housekeeping — done 2026-12-21:** merged remote branches deleted; the boiler relay's code
   number is `014G2479` (Danfoss data sheet), `014G2400` being the gateway's, kept as an alias.

### 2. During the school holidays — empty buildings, a window for supervised trials

1. **Why the gateway pushes a flat week to one isolated head** (capture done on 2026-12-15, see
   above): its gateway's cached state, the mode the cloud shows for it (`leaving_home`), firmware
   0.2.2, programming mode 3. Then one supervised write with the app's shape (`gwId` = the head,
   `create` only) on an isolated head that works, read back in the head, before changing
   `_resolve_target`. Guards 3 to 5 of `docs/isolated-head-schedule-writes.md` follow from it.
2. **Head ↔ cloud divergence, read-only — built in this repository (Unreleased).** Three Home
   Assistant repairs: the schedule stored in a head does not match the cloud's
   (`head_schedule_drift`), the cloud shows a holiday the head does not keep
   (`head_holiday_not_applied`), the preheat bit differs (`head_preheat_drift`). The bridge reads
   one head per 15 min through the tunnel (option `head_schedule_audit`, off by default) and
   publishes `bridge/head_schedules`; the Companion compares (`docs/companion-contract.md` §3).
   Left to do: release the bridge side (aghulas/pydanfoss-cloud#36), add the `local` extra and
   the options to the `danfoss2mqtt` add-on, then turn it on and check the first verdicts against
   the heads already known to differ — and use it for the holiday exit on 2027-01-03.
3. **Boiler relay, stage B** (`docs/relay-zigbee.md`):
   - review the default state (§5.2) and the hysteresis (§4.3) against the owner's answers below
     (§5) and the observed rule;
   - run a **shadow mode** in the coordinator: it computes the relay decision from the linked
     heads' heat demand and compares it with the cloud relay, writing nothing. It also measures what
     a hysteresis or a "more than one room" threshold would save;
   - a real switch only after that, owner on site.
4. **Destructive or on-site trials** while the buildings are empty: a real `disconnect_head`
   through Home Assistant (§"Device lifecycle"), and `radiator_covered` on a radiator that is really
   covered (coordinator, `feed_external_sensor` suspended on the test head).

### 3. January

1. **Cloud MQTT as a read source** — staged, each stage gated (`docs/cloud-mqtt-channel.md`):

   | Stage | State |
   |---|---|
   | 1. Write path, child lock first | Shipped, validated 2026-11-19 |
   | 2. More DPs, one supervised write each | Proven: 30, 116, 18, 27, 120, 118 + 16, 119. Candidates: 133 (trial passed, to promote), 101 (to run), 1 (see preheat) |
   | 3. Measure inbound coverage | Tooling shipped (`cloud_mqtt_probe`, live listener); **the 24 h run on a real install is still to do** (§13) |
   | 4. Push as a read source | Only if stage 3 shows full coverage. First step: decode DP 199 inbound, reusing the tunnel decoder (§14) |
   | 5. Hardening | Code and docs done (§12); behaviour across a real session renewal still to observe |

   Open captures that gate later moves (§10 and §14.5): the account topic (online / offline?), the
   echo of a setting on an **isolated** head, DP 171 as a cloud-MQTT override.
2. **Preheat that lasts.** A preheat write through the tunnel alone is undone overnight by the
   value the cloud holds (`docs/preheat.md`). Run trial A1 to its morning read (the pair "DP 1
   publish + settings block" against a tunnel-only control), then A2 to A5; only then make the
   switch's write a pair, and decide what an install without cloud MQTT gets. DP 1 over cloud MQTT
   stays a closed candidate until then.
3. **Other supervised trials** (`docs/first-write-procedure.md`, one setting at a time, owner on
   site):
   - promote DP 133 (orientation, passed both ways on 2026-11-20); run DP 101 (viewing direction);
   - tunnel settings: decide the promotion of radiator covered, regulation speed and valve
     exercise; redo the setpoint offset scale on a weekday in a comfort slot; external room
     sensor, external window, load balancing, adaptation run not tried;
   - hold over time of tunnel-only settings (one setting held one night so far).
4. **Coordinator follow-up:** review `feed_load_mean` (enabled 2026-11-27, two-week follow-up now
   due), the test room's cycles and `mode_change_keeps_schedule`
   (`docs/validation/2026-11-25-coordinator-stages3-7.md`).
5. **On-site fixes:** heads reporting a gateway fault (clock invalid: take the battery out and put
   it back; radio error: Zigbee range).

### 4. After that — public release and other installs

1. **HACS inclusion pull request** (§6). Nothing blocks it; only the owner can submit it.
2. **Ready for other installs:**
   - the "Unknown Device has just logged in" notice: fixed in the bridge (session kept, device name
     sent at login); the MCP connector and the direct-cloud line still log in without a name;
   - an install guide for the 2.x stack on a fresh install (broker, Zigbee2MQTT, the two add-ons);
   - an issue template asking for firmware, product id and gateway model.
3. **Firmware tracking** (`docs/firmware-tracking.md`): the gateways moved to Main Module 5.28.10
   on 2026-12-16 unnoticed. Inventory and history in the MCP connector first, then versions in
   `bridge/devices`, read-only `update` entities and a Repairs notice in the Companion. Never
   trigger an update.
4. **Decommission the live install's LAN liveness bridge** (outside this repository): it has no
   consumer left, and its liveness signal reports removed heads as online.

### 5. Zigbee2MQTT heads: parity with the cloud's room functions

A head paired to Zigbee2MQTT loses what the gateway and the cloud did above it: the room, the
room sensor feed, load balancing, holidays, the re-imposition of settings. Inventory, state of the
Companion's first version and the proposal — a standalone room coordinator on MQTT, sibling of
`danfoss2mqtt`, in stages each gated by a supervised trial: `docs/z2m-cloud-parity.md`. Direction
approved on 2026-11-23.

The coordinator ships as the `danfoss-room-coordinator` add-on, and stages 0 to 7 are built. The
setpoint fan-out was proven in a supervised trial
(`docs/validation/2026-11-23-setpoint-fanout-stage2.md`). Stages 3 to 7 run live on one test room;
what is left is listed in §2.4 and §3.4.

The boiler relays are the last gateway devices with no local route: moving them to Zigbee2MQTT and
switching them from the linked rooms' heat demand in the coordinator, fail-safe first, in
supervised stages: `docs/relay-zigbee.md`. Stage A (read-only observation of the cloud relays) is
done: the rule is "on as soon as one linked head asks for heat" (see "What changed the priorities
in December"). Next: stage B, the shadow mode (§2.3).

Owner's answers (2026-11-29) to the installation questions of that design (§8, 1 to 4), which change its
premises: the boiler runs on its own programme and regulation, and the relay is not a heat-demand contact but
a standby switch for the circuit's regulation. Relay off = circuit in standby (pump stopped, no heat
requested); frost protection stays active in standby; a long standby is harmless; the boiler's regulation
manages its own cycle times; the programme resumes when the relay is switched on again; a manual way to put
the circuit back in service exists in the boiler room. The boiler is wired on the relay's NC terminal (4, OFF),
so a relay that loses its mains power falls back to standby. Accepted without confirmation: on a Zigbee link
loss the relay probably keeps its last state (the Danfoss quick guide says nothing; the cloud does not expose
the setting, and no direct Zigbee access to these relays exists yet); the worst case is a circuit left in
standby or running, without risk for the boiler. The design's default-state proposal (§5.2, "heats" when
something is down) and its hysteresis values (§4.3) still have to be reviewed against these answers before any
stage.

### 6. Publication

- Tagged releases are in place. Remaining: the **HACS inclusion pull request**. Only the owner can
  submit it. Its prerequisites (the cutover and the Companion write validation) are done.
- Keep the "unofficial" framing and the conservative polling defaults.

### Done: the 2.x switch-over

Kept for the record. Companion cutover on the live install on 2026-11-24 (`docs/v2-cutover.md`);
Companion writes validated per bridge on 2026-11-22
(`docs/validation/2026-11-22-companion-v2-validation.md`); head settings over `danfoss2mqtt`
shipped in 2.0.16 / 2.0.17 and proven on 2026-11-27/28
(`docs/validation/2026-11-27-cloud-bridge-head-settings.md`). Left out on purpose: lowering the
pause setpoint when the lower bound goes down (a write the app does not make).

## Standing decisions

These are settled; they are listed so they are not reopened by accident.

### Device lifecycle: unbind shipped (gated), pairing out of scope

- **Unbind ("disconnect") — shipped, gated.** Any sub-device (head, sensor, relay) can be unbound
  with the `disconnect_head` service (`smartlife.m.device.reset` v3.0 `{devId, resetFactory}`). A
  gateway is refused. Triple gate: admin with no user-less call, the `enable_head_unbind` option
  (off by default), an explicit `confirm`. `resetFactory=false` keeps the device's identity;
  `true` is a factory reset (new devId, irreversible). **A real disconnect through Home Assistant
  is still to validate** (`docs/validation/real-validation-plan.md`, §2b); the option stays off
  until then.
- **Pairing — out of scope.** Opening the gateway's permit-join travels over Tuya cloud MQTT, not
  an HTTP call, and completing a pairing needs a physical action on the head. It would need the
  gateway MQTT channel and is a separate track.

### Post-command freshness (R-3): per-device refresh after a write (gated)

The bulk device list lags for minutes after a command. With `enable_post_command_refresh` (off by
default, it adds reads on the user's account) a commanded head is read through the per-device
route for 5 minutes and its fresh DPs are overlaid on the bulk state, after a 15 s settle delay
(the cloud takes a command into account in about 15 s; an earlier read returns the pre-command
state). Never optimistic: what is shown is what the cloud returns.

Still to observe on real hardware: the overlay's own effect. The per-device route is fresh (its
DPs are under `dataPointInfo.dps`, stamped at the second of the write), but the first validation
of this mechanism was in fact the settle-delay refresh of the bulk list, the overlay having been
inactive at the time.

### Not planned

- Any write of the mode DP (DP 2): `manual` erases the schedule (R4), the other values are labels
  (R5). Contract: `docs/interface-contract.md`.
- "Everything over cloud MQTT": rejected (no discovery, no read on demand, no preheat lever;
  `docs/cloud-mqtt-channel.md` §14).
- The official Danfoss OAuth2 path in the library or the integration (`docs/reuse.md`).
