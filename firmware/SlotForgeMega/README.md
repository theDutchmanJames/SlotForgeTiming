# SlotForge Mega sketch 1.0.1 (protocol 1)

The sketch for an Arduino Mega 2560 wired as in the *Slotcar Timing Setup Guide* (v1.39; the pins are the same as in v1.30): IR break-beam sensors at the finish line (and optionally two
sector sensors per lane), a latching central call button, a latching yellow flag button, momentary lane call buttons, Relay A (track power), Relay B (full
or reduced voltage), the start light bridge and the red and yellow flag lights.

The Mega times every crossing itself (interrupts on the fast pins, 0.001 s) and reacts to the buttons itself: a call cuts the track and shows red at once,
the yellow button lowers the voltage and shows yellow at once. Then it tells SlotForge Timing over USB (115200 baud). Timing's own flags drive the same
relays and lights. The protocol is `docs/slotforge-mega/PROTOCOL.md`.

This is not the SlotForge box (`firmware/SlotForgeBox`): another sketch, another protocol.

## Files

- `SlotForgeMega.ino`: `setup()` and `loop()`.
- `mega_core.h`: all the logic, in plain C++ (no Arduino calls). `npm run megatest` runs it on a desktop against a fake board (`tools/megahost`).
- `mega_hal.h`: the board: the 64-bit clock, the interrupts of the fast pins, the pins, the serial port and the EEPROM.

## Flashing it

1. Install the Arduino IDE 2 (arduino.cc) and, under Boards Manager, "Arduino AVR Boards".
2. Open `SlotForgeMega/SlotForgeMega.ino` (the three files must stay together in a folder named `SlotForgeMega`).
3. Tools > Board: **Arduino Mega or Mega 2560**. Tools > Port: the board.
4. Upload. No extra libraries are needed. (With Arduino AVR Boards 1.8.8 it builds without warnings to about 18 KB of flash, 7%, and 2.9 KB of RAM, 34%.)

## The layout is set from Timing

The sketch has no pins built in. In SlotForge Timing: App Settings > Timing Hardware > SlotForge Mega > find the Mega, start from the guide's layout,
test every pin, then save it to the Mega. The layout is kept in the Mega's EEPROM. A new board says "EEPROM empty" and has every pin as a plain input (no pull-up)
until a layout is saved.

## Safety

- **The central call's NC contact is a hard cut of Relay A's coil.** It stops the track with no help from the sketch, the Mega or the PC: keep it wired.
  The sketch also switches Relay A off when it sees the call, and nothing switches it on while the call is pushed in.
- **Relay A is off at rest.** At power-up and reset every output is written inactive before it becomes an output: Relay A off (no track power), Relay B off
  (reduced voltage), all lights off. After a call the track stays off until Timing resumes the race and asks for power again.
- **Safe state.** Once Timing has sent its first keep-alive, 3 s without one (option `safe`) switches Relay A off and lights the reds and the red flags,
  as a held call does.
- A pin with no role is a plain input without a pull-up, so a relay module on it is never pulled in. Only while Find a wire listens do free pins get a pull-up (never D24 and D25, the guide's relay pins). Still: change the layout with the track power off.
