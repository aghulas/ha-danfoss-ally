# Architecture Overview

## 1. v2.x Bridge + Companion Split

Since v2.0.0, Home Assistant talks **solely to the local Mosquitto broker** via the **MQTT
Companion** integration (`mqtt_companion.py`), unifying:
- **Zigbee2MQTT** (heads and boiler relays on a Zigbee coordinator)
- **`danfoss2mqtt`** (Danfoss Ally gateway devices via cloud + local tunnel)
- **`danfoss-room-coordinator`** (virtual rooms, schedules, holidays, and relay control for Z2M heads)

Full MQTT topic and payload specification: [Companion Contract](companion-contract.md).

> **Direct Cloud (v1.4.x, frozen):** connects directly from HA to the Tuya mobile API (path 1a),
> Tuya Cloud MQTT, and the local Zigbee tunnel. Kept for standalone installs; all new features go
> into Bridge + Companion.

## 2. Three-Channel Routing Invariants

Every Danfoss gateway device is reached through three channels; `danfoss2mqtt` (via
`pydanfoss-cloud`) and the frozen 1.x line enforce the same proven routing:

| Channel | Proven for | Known limits |
|---|---|---|
| **Cloud HTTP (path 1a)** | Fleet read, room-level writes (setpoints, settings, schedules), holidays, rooms, relay links, unbind | `settings.change` on isolated heads is ignored; bulk list lags by minutes |
| **Tuya Cloud MQTT (2.3)** | Isolated-head settings & setpoints (`DP 30, 116, 18, 27, 120, 118+16, 119`), real-time DP push overlay | One connection per session; off by default: `head_settings_writes` (writes) and `cloud_mqtt_listen` (listen only) in `danfoss2mqtt`, `enable_cloud_mqtt` in Direct Cloud |
| **Local Zigbee Tunnel (DP 198→199)** | Authoritative TRV weekly schedule, preheat (`0x0025`), window detection, setpoint override (`DP 171`), exercise | Slow (~1–9 s/head), requires LAN access to gateways; a preheat write is immediate but **not durable**: the head returns overnight to the value the cloud holds |

Detailed protocol rules (R1–R7), routes, and install material:
[`pydanfoss-cloud/docs/cloud-protocol.md`](https://github.com/aghulas/pydanfoss-cloud/blob/main/docs/cloud-protocol.md).

### Rules for adding a route

- A channel is **proven** for an operation only after a supervised write on real hardware, read back
  from a source that does not depend on that channel (the local tunnel when it exposes the value,
  otherwise the app and the head itself).
- One DP at a time: a new DP does not inherit the proof of another. It is first a **candidate**,
  closed unless listed for its supervised trial on one designated head, and becomes proven in a
  change of its own ([procedure](../guides/first-write.md)).
- The echo and the cloud read are not proof for preheat (DP 1): only attribute `0x0025`, read through
  the local tunnel, is.
- After a write, the entity shows what the channel returns, with a timeout and a clear error. No
  optimistic state.

## 3. Session Coexistence

Tuya keys cloud sessions on `deviceId` (not on the account or `chKey`). Each client (`danfoss2mqtt`,
HA Direct Cloud, `danfoss-ally-mcp`, mobile app) uses its own persistent `deviceId` so they never
log each other out.
