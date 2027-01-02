# Supervised first writes

A write that has never been seen to work on real hardware stays closed in the released build. It is opened once,
on one chosen device, with its owner present, and becomes available to everyone only after that. This page gives
the rules, then the sheet of the one trial the integration offers today.

The gates of `danfoss2mqtt` (head settings, relay links, room sensors) are options of that add-on, each with its own
"trial" filter: see [its documentation](https://github.com/aghulas/danfoss2mqtt/blob/main/danfoss2mqtt/DOCS.md).
The trials of the former Direct Cloud mode, with the proof of each setting, are kept in
[the archive](../archive/first-write-direct-cloud.md).

## Rules

- **One setting at a time.** A setting does not inherit the proof of another.
- **Nothing is sent before the owner's explicit go-ahead**, at the keyboard, with the device within reach.
- **One device.** Choose one that nobody relies on; every other device keeps its normal behaviour.
- **One person drives the install**: nobody else restarts Home Assistant, changes its options or updates it
  meanwhile.
- **Read back somewhere else**: on the device itself, or through a source that does not depend on the channel under
  trial. A value that only comes back from that channel proves nothing.

Steps:

1. Note the present value, `V0`, and check that Home Assistant and the device agree.
2. Open the trial on the chosen device only.
3. Write the trial value, once. If the call fails, read the device before trying again.
4. Read it back, on the device first.
5. Check that no other device, and no other setting of this one, has changed.
6. Put `V0` back, and read it back the same way.
7. Close the trial.
8. Write down the model, the firmware, the delays and what each source showed. Never a real device identifier or a
   room name in this repository.

Stop and put `V0` back at once if the device does not show the change, if anything else changes, or if you are not
sure you can undo it.

## Sheet — setpoint of a Danfoss Icon / Icon2 room (MQTT Companion)

For the owner of an Icon paired to Zigbee2MQTT: the project has none. These conditions come on top of the
rules above.

**Before**

- Zigbee2MQTT up to date, and the room visible and online in the integration.
- A room that nobody relies on, with its thermostat in sight. Floor heating is slow: this trial checks the
  setpoint, not the warmth.
- The system is heating, not cooling. No vacation mode on the Icon: it uses another setpoint then.
- No automation writes to that room, and no schedule change is due in the next 15 minutes.
- Write down the setpoint shown by the thermostat.

**Trial**

1. Integration options, "Supervised trial": choose the room. A "Setpoint (trial)" number appears on its device.
2. Set it 0.5 °C away from the present value.
3. **Look at the thermostat itself**: it must show the new setpoint. This is the only proof. Zigbee2MQTT
   first publishes the value asked for; the integration then has the controller read again, but a state message
   does not say why it was sent.
4. Wait 10 minutes and look again, at the thermostat and in Home Assistant: the setpoint has not moved back.
5. Check that the other rooms did not change.
6. Put the first setpoint back, and check it at the thermostat.
7. Options: set the room back to "—". The number disappears.

**Stop at once** if another room changes, if the thermostat shows a fault, or if the setpoint cannot be put
back: set it at the thermostat, then close the option.

**Expected limits.** Danfoss's document says that a running schedule goes on after such a write: its next
change replaces the setpoint.

**Report**: Icon or Icon2, its firmware, the Zigbee2MQTT version, what the thermostat showed at steps 3, 4 and 6,
and the diagnostics file of the integration. The write is opened to every room only after such a report, in a
change of its own.
