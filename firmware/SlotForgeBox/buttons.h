// SlotForge Nano / Uno - buttons: Start/Pause and Track call on pins 2 and 3, and the optional call-button ladder: up to 8 buttons on one analog pin through
// resistors, each giving its own voltage. The ladder pin is the one with ROLE_LADDER.
// Ladder wiring (the build guide draws it): 5V -> 1k -> pin, and from the pin to GND through a button in series with 0 (button 1), 1k, 2.2k, 3.9k, 6.8k, 12k, 22k, 47k.
// The reading with no button is 1023; the table below says which button a reading belongs to (midpoints, with 40 counts of slack).
// (1.0.8) Every button is debounced by its LEVEL, as the SlotForge Mega and the RCAI sketch do: a press counts once the button has been down PRESS_MS, and the
// next press only after it has been up RELEASE_BTN_MS. Up to 1.0.7 an interrupt on the falling edge with a 150 ms lock-out was used: the bounce of releasing a
// button held longer than that was a second press (start, then pause at once), and a spike on a long button wire was a press.
#pragma once
#include "settings.h"

#define PRESS_MS 20        // a button must be down this long to count (a spike or a bounce is shorter)
#define RELEASE_BTN_MS 50  // and up this long before it can count again (the bounce of letting go)

// one button on a digital pin, LOW = pressed
struct Debounced {
  uint8_t pin; bool held = false; uint32_t since = 0; // since: when the level last changed away from the held state (0 = it has not)
  bool update(uint32_t now) { // true once per press
    bool down = digitalRead(pin) == LOW;
    if (down == held) { since = 0; return false; }
    if (!since) { since = now ? now : 1; return false; }
    if (now - since < (down ? (uint32_t)PRESS_MS : (uint32_t)RELEASE_BTN_MS)) return false;
    held = down; since = 0; return down;
  }
};

class Buttons {
public:
  Settings *S;
  int8_t ladderPin = -1;
  uint8_t ladderDown = 0;        // the button currently held (1..8), 0 = none
  uint8_t ladderSeen = 0;        // the button the last reading points at
  uint32_t ladderSeenAt = 0;     // since when the readings have pointed at it
  Debounced startBtn, callBtn;
  void (*onStart)() = nullptr;
  void (*onCall)() = nullptr;
  void (*onLane)(uint8_t lane1) = nullptr;

  void begin(Settings *s) {
    S = s;
    pinMode(PIN_START, INPUT_PULLUP); pinMode(PIN_CALL, INPUT_PULLUP);
    startBtn.pin = PIN_START; callBtn.pin = PIN_CALL;
    ladderPin = -1; for (uint8_t i = 0; i < SFB_ANALOG_PINS; i++) if (S->pins[i].role == ROLE_LADDER) ladderPin = i;
  }
  // readings (no button = 1023) for buttons 1..8 with the resistor values above, 1k on top: 0, 512, 703, 814, 892, 945, 978, 1002
  uint8_t ladderButton(uint16_t r) {
    static const uint16_t mid[8] = { 0, 512, 703, 814, 892, 945, 978, 1002 };
    if (r > 1012) return 0;
    uint8_t best = 1; uint16_t bd = 1023;
    for (uint8_t i = 0; i < 8; i++) { uint16_t d = r > mid[i] ? r - mid[i] : mid[i] - r; if (d < bd) { bd = d; best = i + 1; } }
    return bd <= 40 ? best : 0;
  }
  void poll(uint32_t now) {
    if (startBtn.update(now) && onStart) onStart();
    if (callBtn.update(now) && onCall) onCall();
    if (ladderPin >= 0 && S->ladderPresent) {
      // a button counts once every reading for PRESS_MS points at it (a reading taken while the voltage is still moving can point at another button)
      uint8_t b = ladderButton(analogRead(A0 + ladderPin));
      if (b != ladderSeen) { ladderSeen = b; ladderSeenAt = now; return; }
      if (b != ladderDown && now - ladderSeenAt >= (b ? (uint32_t)PRESS_MS : (uint32_t)RELEASE_BTN_MS)) { if (b && onLane) onLane(b); ladderDown = b; }
    }
  }
};
