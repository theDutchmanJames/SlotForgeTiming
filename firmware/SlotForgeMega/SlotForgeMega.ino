/*
  SlotForge Mega 1.0.1 (protocol 1) - an Arduino Mega 2560 wired as in the Slotcar Timing Setup Guide, driven by SlotForge Timing.

  It times every crossing of the IR beams itself (interrupts on the fast pins, 0.001 s), reacts to the buttons itself (a call cuts the track and shows red
  at once, the yellow button lowers the voltage and shows yellow at once) and tells Timing over USB at 115200 baud. Timing's own flags drive the same relays
  and lights. The protocol is docs/slotforge-mega/PROTOCOL.md; the pin layout is set from Timing and kept in the EEPROM.

  Files: mega_core.h (all the logic, plain C++, also run on a desktop by tools/megahost), mega_hal.h (the board: clock, interrupts, pins, serial, EEPROM).
  Board: Arduino Mega or Mega 2560 (Tools > Board). No libraries beyond the board package.
  Licence: MIT. (c) SlotForge Timing.
*/
#include "mega_core.h"
#include "mega_hal.h"

static sfm::Core core;

void setup() {
  Serial.begin(115200);
  core.begin(&sfmhal::hw);  // (every output is written inactive before it becomes an output: Relay A off, Relay B off, lights off; then HELLO)
}

void loop() {
  // at most one serial buffer per pass, so the inputs are read often even while Timing sends a lot
  for (uint8_t n = 0; n < 64 && Serial.available() > 0; n++) core.onByte((char)Serial.read());
  sfmhal::drainEdges(core);
  core.poll();
}
