// SlotForge Nano / Uno - the extras (1.1.0), as the SlotForge Mega has them: a latching yellow flag button, Relay B (full or reduced track voltage), a red and
// a yellow flag lamp, each on a free digital pin. The board reacts to the yellow button itself (the voltage drops and the yellow lamp lights at once), then
// tells the PC ([Y+] / [Y-]). Relay B and the lamps follow the lights state the PC sends (L: S = red, Y = yellow) as well as the button.
// The pins: D7..D13 on a Nano or Uno (the pins the plain LEDs and the lane relays use: a pin takes one job only; the board refuses a pin that is taken), D37..D44 on a Mega.
#pragma once
#include "settings.h"

#define YELLOW_PRESS_MS 30 // the yellow button's level must hold this long to count (a latching button: its LEVEL is the state, not a press)

class Extras {
public:
  Settings *S;
  bool yellowOn = false;       // the yellow button is switched on (debounced)
  bool seenLevel = false; uint32_t seenSince = 0;
  uint8_t outPins[3] = { 0, 0, 0 }; // the output pins configured now (Relay B, red lamp, yellow lamp): a pin given up is driven low and released
  int8_t lastFull = -1, lastRed = -1, lastYellow = -1;
  void (*onYellow)(bool on) = nullptr;

  void begin(Settings *s) {
    S = s;
    uint8_t want[3] = { S->fullPin, S->flagRedPin, S->flagYellowPin };
    for (uint8_t i = 0; i < 3; i++) {
      if (outPins[i] && outPins[i] != want[i]) { digitalWrite(outPins[i], LOW); pinMode(outPins[i], INPUT); }
      if (want[i]) pinMode(want[i], OUTPUT);
      outPins[i] = want[i];
    }
    if (S->yellowPin) pinMode(S->yellowPin, INPUT_PULLUP);
    lastFull = lastRed = lastYellow = -1; // (drive the outputs again at the next apply)
  }
  // the yellow button, read by its level (LOW = switched on)
  void poll(uint32_t now) {
    if (!S->yellowPin) { if (yellowOn) { yellowOn = false; if (onYellow) onYellow(false); } return; }
    bool level = digitalRead(S->yellowPin) == LOW;
    if (level != seenLevel) { seenLevel = level; seenSince = now ? now : 1; return; }
    if (level != yellowOn && seenSince && now - seenSince >= YELLOW_PRESS_MS) { yellowOn = level; if (onYellow) onYellow(level); }
  }
  // the outputs for the lights state the PC sent ('S' red, 'Y' yellow) and the button
  void apply(char state) {
    bool yellow = yellowOn || state == 'Y', red = state == 'S';
    if (S->fullPin && lastFull != (int8_t)!yellow) { lastFull = (int8_t)!yellow; digitalWrite(S->fullPin, ((!yellow) != (S->fullNC == 1)) ? HIGH : LOW); }
    if (S->flagRedPin && lastRed != (int8_t)red) { lastRed = (int8_t)red; digitalWrite(S->flagRedPin, red ? HIGH : LOW); }
    if (S->flagYellowPin && lastYellow != (int8_t)yellow) { lastYellow = (int8_t)yellow; digitalWrite(S->flagYellowPin, yellow ? HIGH : LOW); }
  }
};

// is `pin` one the extras may use: in the board's pool, not a pin of the plain LEDs or a lane relay, and not another extra's (`self` is the extra being set)
inline bool extraPinFree(const Settings &s, uint8_t pin, uint8_t self) {
  if (pin == 0) return true;
  const uint8_t pool[] = SFB_EXTRA_PINS; bool inPool = false;
  for (uint8_t i = 0; i < sizeof(pool); i++) if (pool[i] == pin) inPool = true;
  if (!inPool) return false;
  const uint8_t leds[] = SFB_PLAIN_LED_PINS, relays[] = SFB_LANE_RELAY_PINS;
  if (s.lightsKind == LIGHTS_PINS) for (uint8_t i = 0; i < sizeof(leds); i++) if (leds[i] == pin) return false;
  for (uint8_t i = 0; i < s.laneRelays && i < sizeof(relays); i++) if (relays[i] == pin) return false;
  const uint8_t others[4] = { s.yellowPin, s.fullPin, s.flagRedPin, s.flagYellowPin };
  for (uint8_t i = 0; i < 4; i++) if (i != self && others[i] == pin) return false;
  return true;
}
// does an extra sit on one of these output pins (the plain LEDs, or the first n lane relays): then those cannot be switched on
inline bool extrasOnPins(const Settings &s, const uint8_t *pins, uint8_t n) {
  const uint8_t ex[4] = { s.yellowPin, s.fullPin, s.flagRedPin, s.flagYellowPin };
  for (uint8_t i = 0; i < n; i++) for (uint8_t k = 0; k < 4; k++) if (ex[k] && pins[i] == ex[k]) return true;
  return false;
}
