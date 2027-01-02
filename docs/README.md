# ha-danfoss-ally Documentation

Internal architecture, contracts, and operational guides for **Danfoss Ally Companion**.

## Architecture & Contracts

- [Architecture Overview](architecture/overview.md) — Bridge + Companion split and 3-channel routing invariants
- [Companion MQTT Contract](architecture/companion-contract.md) — Zigbee2MQTT-dialect MQTT contract between `danfoss2mqtt` / `zigbee2mqtt` / `danfoss-room-coordinator` and Home Assistant
- [Roadmap](roadmap.md) — Current status and upcoming milestones

## Guides

- [Moving from Direct Cloud](guides/from-direct-cloud.md) — For an entry that signed in to the Danfoss account itself (removed in 2027.1.4)
- [Zigbee2MQTT Migration Procedure](guides/migration-z2m.md) — Moving heads from a Danfoss Ally gateway to Zigbee2MQTT
- [Supervised First-Write Procedure](guides/first-write.md) — Rules for a write never tried on real hardware, and the Danfoss Icon sheet
- [Publishing `pydanfoss-cloud`](guides/publishing-pydanfoss.md) — Release workflow for the shared Python library

## Protocol & Daemon Docs (in `pydanfoss-cloud`)

Protocol-level and daemon specifications live in [`aghulas/pydanfoss-cloud/docs/`](https://github.com/aghulas/pydanfoss-cloud/tree/main/docs):
- `cloud-protocol.md` (rules R1–R7, path 1a, rooms, message center, firmware tracking)
- `cloud-mqtt-channel.md` (Tuya Cloud MQTT 2.3 frames & validated DPs)
- `z2m-parity.md` (`danfoss-room-coordinator` stages 1–7)
- `relay-shadow.md`, `relay-zigbee2mqtt.md`, `holiday-transitions.md`, `room-hold.md`, `schedule-watch.md`

## Archive

Historical design notes, cutover plans, and dated hardware validation logs live in [`archive/`](archive/).
