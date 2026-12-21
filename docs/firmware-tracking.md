# Firmware tracking — what happened on 2026-12-16, why nobody saw it, what to build

**Status: proposal.** Step 2 (bridge, B1–B6) implemented in aghulas/pydanfoss-cloud#38 (`pydanfoss-cloud` 0.13.0), topics in
[`companion-contract.md`](companion-contract.md) §2.1 and §3; the other steps are tracked on their own. Written 2026-12-21 after the owner
noticed in the Danfoss Ally app that the gateways had been updated on 16–17 December 2026, while none
of our tools had seen it. Every read behind this note was **read-only**, through the cloud (path 1a).
There were no local-tunnel reads and no writes. Device identifiers are left out: gateways are numbered
by update order (GW-01 … GW-10).

## 1. What changed

### 1.1 The update wave (gateways, Main Module)

The only source that recorded the wave is the app's **message center** (`smartlife.m.msg.list` v2.0,
[`message-center.md`](message-center.md)). It holds ten "home" messages (`msgType` -1, `msgCode`
`MSG_CENTER_UPGRADE_INFO_INFORM_CLIENT_V3_3`), one per gateway, all reading
*"Your "<gateway>" Main Module update is completed."*:

| Gateway | Update completed (UTC, `time`) | Local (Paris) | Sub-devices | Cloud `update_time` of the gateway on 21/12 |
|---|---|---|---|---|
| GW-01 | 16/12 14:25:45 | 16/12 15:25 | 1 (relay) | 16/12 15:25 (= completion) |
| GW-02 | 16/12 15:12:52 | 16/12 16:12 | 14 | 16/12 16:12 (=) |
| GW-03 | 16/12 15:15:52 | 16/12 16:15 | 9 | 16/12 16:15 (=) |
| GW-04 | 16/12 19:00:42 | 16/12 20:00 | 26 | 16/12 20:00 (=) |
| GW-05 | 16/12 21:11:54 | 16/12 22:11 | 15 | 16/12 22:11 (=) |
| GW-06 | 16/12 21:11:59 | 16/12 22:11 | 16 | 16/12 22:11 (=) |
| GW-07 | 16/12 21:25:47 | 16/12 22:25 | 2 | 18/12 00:53 (later event) |
| GW-08 | 16/12 22:46:00 | 16/12 23:46 | 5 | 16/12 23:45 (=) |
| GW-09 | 16/12 22:58:32 | 16/12 23:58 | 16 | 16/12 23:58 (=) |
| GW-10 | 16/12 23:24:04 | **17/12 00:24** | 1 | 21/12 13:27 (later event) |

- The wave ran from 16/12 15:25 to 17/12 00:24 (Paris time), which explains "16 and 17 December".
- For 8 gateways, the cloud's `update_time` equals the completion time to the minute. It is the
  re-registration that follows the reboot. For the other two, a later event has already overwritten
  it. **`update_time` is event-driven (as documented in `CLAUDE.md`). It cannot date a firmware
  change, and it hides one as soon as anything else happens.**
- The sub-devices' records were touched at the same moment. The three room sensors on GW-04 and GW-05
  have `update_time` = 16/12 20:00 and 22:11, the minute their gateway came back. A head whose
  record has not moved since 16/12 is therefore not proof of a stuck head.

### 1.2 Versions before and after

| Module | Before (best evidence) | After (read 21/12) |
|---|---|---|
| Gateway Main Module | **5.28.7**: one gateway (GW-01) on 2026-11-15 | **5.28.10** on all 10 |
| Gateway ZigBee Module | 1.0.9 (GW-01, 2026-11-15) | 1.0.9 on all 10: unchanged |
| Radiator heads (99) | 0.2.2 (one head read on 2026-11-18) | ZigBee 0.2.2 on all 99: unchanged |
| Room sensors (4) | not recorded | ZigBee 1.0.6 |
| Boiler relays (2) | not recorded | ZigBee 1.0.4 (both relays offline, boiler room stopped: the cloud's cached value) |

- **The "before" value is weak.** No raw response was kept. 5.28.7 comes from the test fixture of
  the MCP connector's `firmware` tool. It was written on 2026-11-15 in the commit that says the tool
  was "validated on real hardware", and until it was anonymised on 2026-11-29 it carried GW-01's
  real devId. That is very probably GW-01's real reading. It says nothing about the other nine
  gateways, which are only *assumed* to have been on 5.28.7 as well.
- **No update pending anywhere.** `m.thing.firmware.upgrade.info.get` gives `upgradeStatus` 0 on
  every module, and `m.thing.device.product.check.for.updates` is empty on the gateways, sensors and
  relays.
- **Heads: "Product Version 1.0.0" is not an update.** On a head, `check.for.updates` always returns
  `{"typeDesc": "Product Version", "currentVersion": "1.0.0", "upgradeStatus": 0}`, identical on
  2026-11-18 and 2026-12-21. It is the product's current version. The MCP connector listed it under
  "updates available" (fixed in aghulas/danfoss-ally-mcp#30).
- **RSSI is not measured.** `tuya.m.device.upgrade.rssi.info.query` returns
  `{"supported": false, "value": -75}` for every device. The -75 is a placeholder, which the
  connector used to show as a measurement (same fix).

Method of the inventory: one `smartlife.m.device.sub.list` per gateway (its `moduleMap.zigbee.verSw`
gives every sub-device's ZigBee version), so 10 requests for 105 sub-devices. One
`firmware.upgrade.info.get` per gateway gives the Main/ZigBee modules, plus a spot check on one head,
one sensor and one relay. The message center itself: one `msg.list` read through the MCP connector's
library and session. Nothing was marked read or deleted.

### 1.3 What the update changed: unknown

- No public release notes were found: Danfoss document search, web search, and the Home Assistant
  community forum (no thread in the last 60 days). Danfoss only states that the gateway software
  updates itself from the internet.
- No change in behaviour can be pinned on it so far. These are **hypotheses only**:
  - *Ruled out:* the isolated head that went to a flat 14 °C week did so on 16/12 at 04:35, **before**
    the wave (its gateway, GW-09, updated at 23:58). The firmware did not cause it. The flat weeks seen
    since 21/12 are the normal holiday mechanism (gateway pushes a flat week at the holiday setpoint).
  - *Open:* that head's cloud record has been frozen since 16/12. This may simply be the reboot
    re-registration (see §1.1), not a fault.
  - *Not re-proven:* the local tunnel (DP 198 → 199) still answered reads on 5.28.10 (21/12). The cloud
    MQTT frames, the preheat attribute 0x0025 and every supervised write have **not** been exercised
    since the update.

## 2. Why we did not see it

1. **Nothing reads firmware versions on a schedule.** The MCP connector reads them on demand only
   (`danfoss_tuya_firmware`, `danfoss_tuya_sous_appareils`). `danfoss2mqtt` never reads them. The
   Companion has no `sw_version` on any device (`bridge/devices` carries none), and gateways are not
   Home Assistant devices in 2.x.
2. **Nothing keeps a history.** No tool stores the version it last saw, so a change cannot be
   detected even by hand. The only "before" value is a test fixture.
3. **The one source that recorded the event is filtered out or unread.** The message center logged
   all ten updates. The 1.4.x coordinator reads it but deliberately drops `msgType` -1 (home messages:
   device added/removed, firmware update) as noise. In 2.x nothing reads the message center at all.
4. **That source forgets.** The message list spans about 30 days (oldest message on 21/12: 22/11).
   An earlier "Zigbee module update completed" message, seen on 21/11 when the route was studied,
   has already gone. The ten messages above will disappear around mid-January 2027. This document is
   their only durable record.
5. **`update_time` looks like a clue but is not one** (§1.1).

## 3. What to build

### 3.1 Principles

- **Read-only, cheap, slow.** Firmware changes a few times a year, so poll it once or twice a day:
  per gateway, one `sub.list` plus one `firmware.upgrade.info.get` (and `check.for.updates` on the
  gateway). That is about 30 requests a day for this site, **never one request per head**. Use the
  message center (already polled every 30 min in 1.4.x) as the event source with the exact
  completion time.
- **Remember what was seen.** Detecting a change needs a stored previous value that survives
  restarts.
- **A firmware change matters to this project beyond curiosity.** Every route here is "proven on real
  hardware", and the hardware includes the gateway firmware. A Main Module change can invalidate a
  proven route (tunnel DP 198/199, preheat 0x0025, cloud-MQTT frames, R4/R5 behaviour). Tracking
  firmware is how we know when a proof is out of date.
- **Show what is installed, never claim an update is available unless the cloud says one is pending**
  (`upgradeStatus` ≠ 0 or a target version in `check.for.updates`). "Product Version" entries are
  current-version information.

### 3.2 MCP connector (`danfoss-ally-mcp`)

| # | Function | Notes |
|---|---|---|
| M1 | **Done in PR #30**: `rssi_dbm` = None unless `supported`, "Product Version" moved to `versions_produit` | Merge after review |
| M2 | `danfoss_firmware_inventaire()`: all gateways (Main + ZigBee + pending) and all sub-devices (ZigBee `verSw`) in one call, ~20 requests | Grouped by version: "99 heads 0.2.2, 4 sensors 1.0.6…" |
| M3 | Local snapshot + diff: each inventory is written to the connector's state folder, the result lists what changed since the previous snapshot (device, module, old → new, dates of both snapshots) | Outside any repository, no devIds in the summary |
| M4 | `danfoss_messages(categorie=…)`: read-only view of the message center, filterable on `home`/`alert`/`system`, with `time` as the timestamp | Never `read.*` / `remove`. Lets an operator see a firmware wave on the day it happens |
| M5 | Skill `pilotage-tetes-danfoss`: "firmware" section (how to read, what the placeholder fields mean) | |

### 3.3 Cloud bridge (`danfoss2mqtt`, `pydanfoss-cloud`)

| # | Function | Notes |
|---|---|---|
| B1 | Firmware poll task (option `firmware_interval`, default 12 h; 0 = off) | Same session, same rate limiting as the other reads |
| B2 | `bridge/devices`: fill Zigbee2MQTT's own fields, `software_build_id` (ZigBee `verSw`) and `date_code` (empty) | Same field names as Z2M, so the `z2m_contract` codec stays symmetric and HA fills `sw_version` the same way for both sources |
| B3 | New retained topic `bridge/gateways`: per gateway, name, online, Main and ZigBee versions, `update_pending` (bool), `last_change` | Gateways are not in `bridge/devices` today |
| B4 | Persist the last seen versions in the add-on's `/data`; on a change, publish a non-retained `bridge/event` `{"type": "firmware_changed", "device", "module", "from", "to", "at"}` | `at` from the message center when it has the matching message, else the poll time |
| B5 | Message-center reader limited to firmware messages (`msgType` -1, `MSG_CENTER_UPGRADE_INFO_*`): one `msg.list` per 30 min, high-water mark as in 1.4.x | Feeds B4 the exact time; no other message type in 2.x for now |
| B6 | Tests with synthetic payloads (including the RSSI and Product Version placeholders) | |

### 3.4 Companion (`ha-danfoss-ally`)

| # | Function | Notes |
|---|---|---|
| C1 | `sw_version` on every head, sensor and relay device from `software_build_id`, **for both Z2M and danfoss2mqtt devices** | Z2M already publishes it: free for Z2M heads |
| C2 | One HA device per gateway (from B3), model 014G2400, `sw_version` = Main Module, `hw_version` = ZigBee Module | Linked to its sub-devices through the existing device-link mechanism |
| C3 | Read-only `update` entity per gateway: `installed_version` = Main Module, `latest_version` = installed unless `update_pending`, **no `UpdateEntityFeature.INSTALL`**, release summary "installed over the air by Danfoss" | Shows in Settings → Updates only when the cloud reports something pending |
| C4 | Event `danfoss_ally_cloud_firmware_changed` + logbook entry on each change (from B4, or from an `sw_version` change on a Z2M device) | History of versions lives in the recorder; automations can notify |
| C5 | Repairs issue (warning, dismissible): "Firmware of <gateway> changed from X to Y on <date>: routes proven on the old version are not re-proven" with a link to `first-write-procedure.md` | Informational only: it does not disable anything |
| C6 | Diagnostics: firmware versions per model and gateway (no ids) | |
| C7 | Validation records (`docs/validation/`) and the first-write procedure: record the gateway Main/ZigBee and head versions of each trial | Process change, no code |

### 3.5 What we must NOT do

- **Never trigger a firmware update remotely.** There is no route proven on real hardware (the
  upgrade "confirm"/"trigger" calls of the app were never captured or tried), a gateway reboots
  during an update (its heads lose the cloud for minutes), and a failed update on a school's heating
  in winter has no rollback we control. No `UpdateEntityFeature.INSTALL`, no service, no MCP
  `…_preparer` for it.
- **Never change the account's or a device's auto-update setting** (if the cloud exposes one): Danfoss
  owns the update policy.
- **No `read.*` or `remove` on the message center**: we read it, the app's user owns it.
- **No polling per head** for firmware: `sub.list` per gateway gives every sub-device's version.
- **Do not present placeholders as facts**: RSSI with `supported: false`, "Product Version" as an
  update, `update_time` as an update date.
- **Do not disable routes automatically on a firmware change.** Taking writes away from a running
  heating install because a version string moved would be worse than the risk. The Repairs issue (C5)
  tells the owner to re-run the supervised trials. Whether a later version should gate writes is an
  open decision (§5).

## 4. Steps and estimate

| Step | Repository | Content | Estimate |
|---|---|---|---|
| 0 | both | This document, connector fix #30 | done |
| 1 | `danfoss-ally-mcp` | M2–M5 (inventory, snapshot/diff, messages view, skill) | 0.5–1 day |
| 2 | `pydanfoss-cloud` | B1–B6, release, `danfoss2mqtt` add-on bump with the new option | 1.5–2 days |
| 3 | `ha-danfoss-ally` | C1–C6 (en/fr translations, tests, coverage), release | 2–3 days |
| 4 | `ha-danfoss-ally` docs | C7 (validation template, first-write procedure) | 0.25 day |
| **Total** | | | **about 4.5–6.5 days** |

Order: step 1 can start now and gives immediate value (one-call inventory, history). Steps 2 and 3
go together (B2/B3 are the contract C1–C3 read). C1 for Z2M devices alone can ship first, since it
needs nothing from the bridge.

Before steps 2 and 3, re-run the cheapest proofs on 5.28.10 when the school reopens: one tunnel read
per gateway (done 21/12 on three gateways, reads only), one supervised cloud-MQTT write, and one
preheat read-back. Record the versions in each validation file (C7).

## 5. Open questions

- What `upgradeStatus` values mean (only 0 seen), and what a pending update looks like in
  `check.for.updates` (never seen): the code must keep unknown shapes as "pending" rather than drop
  them.
- Whether the cloud exposes an auto-update setting per gateway (not looked for; must never be written).
- Whether a firmware change should, at some later version, gate writes (§3.5).
- What 5.28.10 changed: ask Danfoss support for release notes.
