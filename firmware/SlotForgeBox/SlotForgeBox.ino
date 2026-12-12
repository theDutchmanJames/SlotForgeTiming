/*
  SlotForge Nano / Uno - the SlotForge sketch for an Arduino Nano or Uno: sensors and lights for analog slot car tracks, driven by SlotForge Timing (the PC is the race controller).
  Lane and pit sensors on the analog pins, a start light tree (WS2812 strip or plain LEDs), track power relays, a buzzer,
  Start/Pause and Track call buttons, and optional call buttons per lane. No race logic in here: laps are counted and timed on the PC.

  It speaks the Trackmate protocol at 9600 baud until SlotForge asks for more (see protocol.h), so it also works with the Trackmate page
  of SlotForge and with other race software that knows the Trackmate.

  Libraries: Adafruit NeoPixel (only for the strip lights; build with -DSFB_NO_STRIP to leave it out).
  Board: pick Arduino Nano or Arduino Uno in the IDE; settings.h reads the board macros. (An Arduino Mega has its own sketch, SlotForge Mega;
  this one still builds for a Mega, as it did up to 1.0.9.)
  Licence: MIT. (c) SlotForge Timing.
*/
#include <EEPROM.h>
#include <avr/wdt.h>
#include "settings.h"

// The hardware watchdog is OFF by default. On a Nano with the OLD bootloader (most clones) a watchdog reset can leave the board in an endless reset loop
// that only an ISP programmer gets it out of. Only with the Optiboot bootloader (Tools > Processor: "ATmega328P", not "Old Bootloader") is it safe:
// then you may uncomment the next line. Without it the box still works; a hung sketch is recovered by unplugging the USB cable.
// #define SFB_WATCHDOG

// Faster analog reads (an ADC conversion in about 26 us instead of about 104 us): more samples per sensor, so very short passes (a guide blade through a beam)
// are caught more surely, at the cost of a little precision (about 8 bits instead of 10: plenty for thresholds). Try it on the board: uncomment, and if the
// readings on the Arduino page look noisier than before, leave it out.
// #define SFB_FAST_ADC
#include "sensing.h"
#include "lights.h"
#include "power.h"
#include "buttons.h"
#include "protocol.h"
#include "extras.h"

Settings S;
Sensing sensing;
Lights lights;
Power power;
Buttons buttons;
Protocol proto;
Extras extras;

uint32_t lastLetterAt = 0, lastReadingAt = 0, lastFromPcAt = 0, loopNow = 0;
bool readings = false, away = false, started = false, freshSettings = false;
uint8_t readingPin = 0;
uint8_t compatLanes = MAX_LANES;   // the A<n> command of the Trackmate protocol: lanes above it are not reported
uint8_t nextPin = 0;
struct Buffered { uint8_t lane; uint32_t at; } buffered[BUFFERED_LAPS]; uint8_t bufN = 0, bufSent = 0;
// (1.0.8) Long replies go out a piece at a time, only when the serial buffer has room, so the sensors keep being read: at 9600 baud a byte takes 1 ms, and up
// to 1.0.7 the buffered laps (up to ~450 bytes), the settings list (~400) and the calibration results stopped the loop until they were sent, long enough to miss a car.
int8_t listing = -1;           // the next item of the settings list to send (-1 = none)
uint16_t calibReport = 0;      // pins whose calibration result is still to be sent
bool saveAfterCalib = false;   // the first calibration of a new box: its thresholds are saved when it ends
#define LIST_ITEMS (SFB_ANALOG_PINS + 7)
// while the buffered laps are still going out, new crossings join the end of the queue (the PC gets them in the order the cars crossed)
inline bool holding() { return away || bufSent < bufN; }

// ---- settings in EEPROM ----
void loadSettings() {
  EEPROM.get(0, S);
  freshSettings = S.magic != SETTINGS_MAGIC || S.version != SETTINGS_VERSION;
  // (1.0.8) every field is checked, as the SlotForge Mega does: settings torn by a power cut during a save, or a wrong strip length, must not reach the hardware
  if (!freshSettings) {
    bool bad = S.blackoutMs > 5000 || S.lightsKind > LIGHTS_PINS || S.pixels < 7 || S.pixels > 60 || S.lanePixels > 1 || S.relayNC > 1 || S.laneRelays > MAX_LANES ||
               S.laneRelaysNC > 1 || S.buzzer > 1 || S.safePowerOff > 1 || S.ladderPresent > 1;
    for (uint8_t i = 0; i < SFB_ANALOG_PINS && !bad; i++) {
      PinSetting &p = S.pins[i];
      bad = p.role > ROLE_SECTOR2 || p.kind > KIND_CONTACT || p.arm > 1023 || p.trig > 1023 || (isSensor(p.role) && (p.index < 1 || p.index > 8));
    }
    freshSettings = bad;
  }
  if (freshSettings) defaultSettings(S);
#if !defined(__AVR_ATmega2560__)
  // Older settings could assign the same Nano (and Uno) pins to LEDs and lane relays.
  if (S.laneRelays > 7) S.laneRelays = 7;
  if (S.laneRelays && S.lightsKind == LIGHTS_PINS) S.lightsKind = LIGHTS_NONE;
#endif
  // (1.1.0) the extras on their own: settings saved by 1.0.x end before them (the EEPROM holds 0xFF or other old bytes there), so they start as "not fitted"
  if (S.fullNC > 1 || S.callCut > 1 || !extraPinFree(S, S.yellowPin, 0) || !extraPinFree(S, S.fullPin, 1) || !extraPinFree(S, S.flagRedPin, 2) || !extraPinFree(S, S.flagYellowPin, 3))
    defaultExtras(S);
}
void saveSettings() { EEPROM.put(0, S); }

// ---- the sensors speak ----
void onCross(uint8_t pin, uint32_t now) {
  PinSetting &p = S.pins[pin];
  if (p.role == ROLE_LANE) {
    if (p.index < 1 || p.index > compatLanes) return;
    if (holding()) { if (bufN < BUFFERED_LAPS) { buffered[bufN].lane = p.index; buffered[bufN].at = now; bufN++; } return; }
    proto.letter((char)('A' + (p.index - 1)), now); lastLetterAt = now;
  } else if (p.role == ROLE_PIT) proto.pit(p.index, true, now);
  else if ((p.role == ROLE_SECTOR1 || p.role == ROLE_SECTOR2) && !holding()) proto.laneVal('R', p.index, p.role == ROLE_SECTOR1 ? 1 : 2, now); // (1.1.0) [R<lane> <sector>]
}
void onFree(uint8_t pin, uint32_t now, uint32_t dur) {
  PinSetting &p = S.pins[pin];
  if (p.role == ROLE_LANE) proto.laneVal('T', p.index, (long)dur, now);
  else if (p.role == ROLE_PIT) proto.pit(p.index, false, now);
}
void onRelearn(uint8_t pin, uint16_t base) {
  if (!proto.slotforge) return;
  Serial.print("[E pin "); Serial.print(pin); Serial.print(" re-learned: empty level "); Serial.print(base); Serial.write(']');
  Serial.print("[C"); Serial.print(pin); Serial.write(' '); Serial.print(base); Serial.write(' '); Serial.print(S.pins[pin].arm); Serial.write(' '); Serial.print(S.pins[pin].trig); Serial.write(']');
}
void onStuck(uint8_t pin) {
  PinSetting &p = S.pins[pin];
  if (p.role == ROLE_PIT) proto.pit(p.index, false, loopNow); // (the pass is over for good: tell the PC the car left, else the pit stays occupied and the next car's entry is not seen)
  if (proto.slotforge) { Serial.print("[E pin "); Serial.print(pin); Serial.print(" blocked for "); Serial.print((unsigned)((p.role == ROLE_PIT ? PIT_STUCK_MS : STUCK_MS) / 1000)); Serial.print(" s]"); }
}
void onCalibrated(uint8_t pin, uint16_t base) { (void)base; calibReport |= (uint16_t)(1u << pin); } // (sent from loop() when the serial buffer has room)
void sendCalibrated(uint8_t pin) {
  Serial.print("[C"); Serial.print(pin); Serial.write(' '); Serial.print(sensing.st[pin].base); Serial.write(' '); Serial.print(S.pins[pin].arm); Serial.write(' '); Serial.print(S.pins[pin].trig); Serial.write(']');
}
// ---- the buttons speak ----
// (loopNow, not millis(): an event stamped later than the loop's own clock would make the next tick negative)
void onStart() { proto.letter('W', loopNow); }                   // (the Trackmate has one button; Start/Pause is reported as the Track call too, the app decides what W does)
// (1.1.0) with callCut on, a call cuts the track power and shows red at once, on the board, as the SlotForge Mega does; the PC is told as before and puts the power back
void cutForCall() { if (S.callCut) { power.setMain(false); lights.set('S'); } }
void onCall() { cutForCall(); proto.letter('W', loopNow); }
void onLaneButton(uint8_t lane1) { cutForCall(); proto.lane1('K', lane1, loopNow); }
void onYellowButton(bool on) { proto.ev(on ? "Y+" : "Y-", loopNow); } // (the board has already lowered the voltage and lit the yellow lamp: extras.apply)

// ---- commands from the PC ----
long num(const char *s) { return atol(s); }
void applyPinRole(uint8_t pin, const char *spec, uint8_t kind) { // spec: L1..L8, P1..P8, K, N; (1.1.0) S<sector><lane>: S13 = the end of sector 1 of lane 3
  if (pin >= SFB_ANALOG_PINS) return;
  sensing.resetPin(pin, loopNow); // Close the old assignment before changing its role/index.
  PinSetting &p = S.pins[pin]; p.kind = kind;
  if (spec[0] == 'L') { p.role = ROLE_LANE; p.index = (uint8_t)num(spec + 1); }
  else if (spec[0] == 'P') { p.role = ROLE_PIT; p.index = (uint8_t)num(spec + 1); }
  else if (spec[0] == 'K') { p.role = ROLE_LADDER; p.index = 0; }
  else if (spec[0] == 'S' && (spec[1] == '1' || spec[1] == '2') && spec[2] >= '1' && spec[2] <= '8') { p.role = spec[1] == '1' ? ROLE_SECTOR1 : ROLE_SECTOR2; p.index = (uint8_t)(spec[2] - '0'); }
  else { p.role = ROLE_NONE; p.index = 0; }
}
// one item of the settings list (the answer to ?): the pins first, then the options
void listItem(uint8_t n) {
  if (n < SFB_ANALOG_PINS) { uint8_t i = n; Serial.print("[O pin "); Serial.print(i); Serial.write(' '); Serial.print(S.pins[i].role); Serial.write(' '); Serial.print(S.pins[i].index); Serial.write(' '); Serial.print(S.pins[i].kind); Serial.write(' '); Serial.print(S.pins[i].arm); Serial.write(' '); Serial.print(S.pins[i].trig); Serial.write(']'); return; }
  switch (n - SFB_ANALOG_PINS) {
    case 0: proto.option("blackout", S.blackoutMs); break;
    case 1: proto.option("lights", S.lightsKind, S.pixels, S.brightness, S.lanePixels); break;
    case 2: proto.option("relay", S.relayNC, S.laneRelays, S.laneRelaysNC); break;
    case 3: proto.option("buzzer", S.buzzer); break;
    case 4: proto.option("safeoff", S.safePowerOff); break;
    case 5: { // (1.1.0) [O extras yellowpin fullpin fullnc flagred flagyellow callcut]
      const uint8_t v[6] = { S.yellowPin, S.fullPin, S.fullNC, S.flagRedPin, S.flagYellowPin, S.callCut };
      Serial.print(F("[O extras")); for (uint8_t i = 0; i < 6; i++) { Serial.write(' '); Serial.print(v[i]); } Serial.write(']'); break;
    }
    default: proto.option("ladder", S.ladderPresent); break;
  }
}
void setOption(const char *key, const char *val) {
  // Validate before narrowing to uint8_t/uint16_t: typed values must not wrap.
  long lo = 0, hi = 1;
  if (!strcmp(key, "blackout")) hi = 5000;
  else if (!strcmp(key, "lights")) hi = LIGHTS_PINS;
  else if (!strcmp(key, "pixels")) { lo = 7; hi = 60; }
  else if (!strcmp(key, "bright")) hi = 255;
  else if (!strcmp(key, "lanerelays")) hi = MAX_LANES;
  else if (!strcmp(key, "yellowpin") || !strcmp(key, "fullpin") || !strcmp(key, "flagred") || !strcmp(key, "flagyellow")) hi = 69; // (a pin number: extraPinFree says which)
  else if (strcmp(key, "fullnc") && strcmp(key, "callcut") && strcmp(key, "lanepix") && strcmp(key, "relaync") && strcmp(key, "lanerelaysnc") && strcmp(key, "buzzer") && strcmp(key, "safeoff") && strcmp(key, "ladder")) { proto.msg("unknown option"); return; }
  char *end; long v = strtol(val, &end, 10);
  if (end == val || *end || v < lo || v > hi) { proto.msg("option outside supported range"); return; }
#if !defined(__AVR_ATmega2560__)
  if ((!strcmp(key, "lights") && v == LIGHTS_PINS && S.laneRelays) ||
      (!strcmp(key, "lanerelays") && v > 0 && S.lightsKind == LIGHTS_PINS)) {
    proto.msg(SFB_BOARD ": plain LEDs and lane relays share D7-D13; disable one first"); return;
  }
  if (!strcmp(key, "lanerelays") && (v < 0 || v > 7)) { proto.msg(SFB_BOARD " supports 0-7 lane relays"); return; }
  { // (1.1.0) an extra on D7..D13 keeps the plain LEDs and those lane relays off
    const uint8_t leds[] = SFB_PLAIN_LED_PINS, relays[] = SFB_LANE_RELAY_PINS;
    if ((!strcmp(key, "lights") && v == LIGHTS_PINS && extrasOnPins(S, leds, sizeof(leds))) ||
        (!strcmp(key, "lanerelays") && v > 0 && extrasOnPins(S, relays, (uint8_t)v))) { proto.msg("an extra uses those pins"); return; }
  }
#endif
  {
    int8_t self = !strcmp(key, "yellowpin") ? 0 : !strcmp(key, "fullpin") ? 1 : !strcmp(key, "flagred") ? 2 : !strcmp(key, "flagyellow") ? 3 : -1;
    if (self >= 0 && !extraPinFree(S, (uint8_t)v, (uint8_t)self)) { proto.msg("pin not free"); return; }
  }
  if (!strcmp(key, "blackout")) S.blackoutMs = (uint16_t)v; else if (!strcmp(key, "lights")) S.lightsKind = (uint8_t)v; else if (!strcmp(key, "pixels")) S.pixels = (uint8_t)v;
  else if (!strcmp(key, "bright")) S.brightness = (uint8_t)v; else if (!strcmp(key, "lanepix")) S.lanePixels = (uint8_t)v; else if (!strcmp(key, "relaync")) S.relayNC = (uint8_t)v;
  else if (!strcmp(key, "lanerelays")) S.laneRelays = (uint8_t)v; else if (!strcmp(key, "lanerelaysnc")) S.laneRelaysNC = (uint8_t)v; else if (!strcmp(key, "buzzer")) S.buzzer = (uint8_t)v;
  else if (!strcmp(key, "safeoff")) S.safePowerOff = (uint8_t)v; else if (!strcmp(key, "ladder")) S.ladderPresent = (uint8_t)v;
  else if (!strcmp(key, "yellowpin")) S.yellowPin = (uint8_t)v; else if (!strcmp(key, "fullpin")) S.fullPin = (uint8_t)v; else if (!strcmp(key, "fullnc")) S.fullNC = (uint8_t)v;
  else if (!strcmp(key, "flagred")) S.flagRedPin = (uint8_t)v; else if (!strcmp(key, "flagyellow")) S.flagYellowPin = (uint8_t)v; else if (!strcmp(key, "callcut")) S.callCut = (uint8_t)v;
  else { proto.msg("unknown option"); return; }
  if (!strcmp(key, "yellowpin") || !strcmp(key, "fullpin") || !strcmp(key, "fullnc") || !strcmp(key, "flagred") || !strcmp(key, "flagyellow")) { extras.begin(&S); return; }
  // only what changed is reconfigured, and the track power is left as it is
  if (!strcmp(key, "lights") || !strcmp(key, "pixels") || !strcmp(key, "bright") || !strcmp(key, "lanepix")) lights.begin(&S);
  else if (!strcmp(key, "relaync") || !strcmp(key, "lanerelays") || !strcmp(key, "lanerelaysnc") || !strcmp(key, "buzzer")) power.configure();
  else if (!strcmp(key, "ladder")) buttons.begin(&S);
}
void handle(char *l, uint32_t now) {
  lastFromPcAt = now;
  if (away) { away = false; proto.ev("S-", now); } // the buffered laps follow from loop(), one at a time
  char c = l[0]; char *rest = l + 1; while (*rest == ' ') rest++;
  switch (c) {
    // Trackmate commands
    case 'A': compatLanes = (uint8_t)constrain(num(rest), 1, MAX_LANES); break;
    case 'C': break;                                   // contact type: the box uses its per-pin kind instead
    case 'D': if (!proto.slotforge) S.blackoutMs = (uint16_t)(constrain(num(rest), 0, 9) * 50); break;
    case 'I': break;
    case 'S': started = true; break;
    case 'E': power.setMain(true); break;
    case 'R': power.setMain(false); break;
    // SlotForge commands
    case 'V': proto.slotforge = true; started = true; proto.version(); break;
    case 'G': proto.slotforge = false; readings = false; break;
    case '!': if (proto.slotforge) Serial.print("[!]"); break; // (the answer lets the PC see that the box is alive and still in SlotForge mode)
    case 'L': lights.set(rest[0] ? rest[0] : '0'); break;
    case 'B': power.beep((uint8_t)constrain(num(rest), 1, 3), now); break;
    case 'M': power.setMain(num(rest) == 1); break;
    case 'Q': if (strlen(rest) >= 2) power.setLane((uint8_t)(rest[0] - '0'), rest[1] == '1'); break;
    case 'N': { uint8_t lane = (uint8_t)num(rest); char *sp = strchr(rest, ' '); if (sp) lights.lane(lane, (uint32_t)strtol(sp + 1, nullptr, 16)); break; }
    case 'X': sensing.calibrate(now); proto.msg("calibrating"); break;
    case 'H': { uint8_t pin = (uint8_t)num(rest); char *a = strchr(rest, ' '); char *b = a ? strchr(a + 1, ' ') : nullptr; if (a && b && pin < SFB_ANALOG_PINS) { S.pins[pin].arm = (uint16_t)num(a + 1); S.pins[pin].trig = (uint16_t)num(b + 1); } break; }
    case 'P': { uint8_t pin = (uint8_t)num(rest); char *a = strchr(rest, ' '); char *b = a ? strchr(a + 1, ' ') : nullptr; if (a) { if (b) *b = 0; applyPinRole(pin, a + 1, b ? (uint8_t)num(b + 1) : (uint8_t)KIND_LIGHT); buttons.begin(&S); } break; }
    case 'O': { char *sp = strchr(rest, ' '); if (sp) { *sp = 0; setOption(rest, sp + 1); } break; }
    case 'W': saveSettings(); saveAfterCalib = false; proto.msg("saved"); break;
    case '?': listing = 0; break;
    case 'Z': readings = num(rest) == 1; break;
    default: break;
  }
}

void setup() {
  wdt_disable(); // (always: clears a watchdog left armed by a previous reset)
  loadSettings();
  uint32_t now = millis();
  proto.begin(now);
  sensing.begin(&S); sensing.onCross = onCross; sensing.onFree = onFree; sensing.onCalibrated = onCalibrated; sensing.onRelearn = onRelearn; sensing.onStuck = onStuck;
#if defined(SFB_FAST_ADC) && defined(__AVR__)
  ADCSRA = (ADCSRA & ~7) | 5; // ADC prescaler 32
#endif
  lights.begin(&S); power.begin(&S);
  buttons.begin(&S); buttons.onStart = onStart; buttons.onCall = onCall; buttons.onLane = onLaneButton;
  extras.begin(&S); extras.onYellow = onYellowButton;
  lights.set('S');
  // Saved thresholds are kept: the box calibrates by itself only when the EEPROM holds no settings yet (the first power-up). An Arduino resets every time
  // the port opens, and a car standing over a sensor at that moment would teach it the wrong empty level. Press Calibrate in the app for a new calibration.
  // (1.0.8) and that first calibration is saved when it ends: up to 1.0.7 nothing was saved until Save was pressed in the app, so a new box calibrated again
  // at every reset, with the risk above.
  if (freshSettings) { sensing.calibrate(now + 500); saveAfterCalib = true; }
  lastFromPcAt = now;
#ifdef SFB_WATCHDOG
  wdt_enable(WDTO_2S);
#endif
}

void loop() {
#ifdef SFB_WATCHDOG
  wdt_reset();
#endif
  uint32_t now = loopNow = millis();
  power.tick(now);
  // one sensor per pass, round-robin: ~1 kHz per sensor with 8 of them
  sensing.sample(nextPin, now); nextPin = (nextPin + 1) % SFB_ANALOG_PINS;
  buttons.poll(now);
  extras.poll(now); extras.apply(lights.state); // (Relay B and the flag lamps follow the lights state and the yellow button; only a change is written)
  if (proto.read()) handle(proto.line, now);
  // the Trackmate tick every 200 ms, and the letters of covered lanes every 50 ms
  if ((int32_t)(now - proto.lastTickAt) >= (int32_t)TICK_MS) proto.tick(now); // (a signed difference: it also works when millis() wraps after 49.7 days)
  if (now - lastLetterAt >= LETTER_MS) {
    for (uint8_t i = 0; i < SFB_ANALOG_PINS; i++) if (S.pins[i].role == ROLE_LANE && sensing.st[i].covered && S.pins[i].index >= 1 && S.pins[i].index <= compatLanes && !holding()) { Serial.write((uint8_t)('A' + (S.pins[i].index - 1))); }
    lastLetterAt = now;
  }
  // the long replies, a piece per loop and only when the serial buffer has room for it (the longest piece, a [B] with its tick, is under 30 bytes)
  if (Serial.availableForWrite() >= 32) {
    if (!away && bufSent < bufN) { // (1.0.5: how many ms AGO, counted from the tick sent right before it: right also on a board that did not reset when the port opened, whose clock the PC never saw start)
      proto.laneValU('B', buffered[bufSent].lane, now - buffered[bufSent].at, now);
      if (++bufSent >= bufN) bufSent = bufN = 0;
    } else if (calibReport) {
      uint8_t pin = 0; while (!(calibReport & (1u << pin))) pin++;
      calibReport &= (uint16_t)~(1u << pin);
      if (proto.slotforge) sendCalibrated(pin);
    } else if (listing >= 0) {
      listItem((uint8_t)listing); if (++listing >= LIST_ITEMS) listing = -1;
    }
  }
  if (saveAfterCalib && !sensing.calibrating) { saveSettings(); saveAfterCalib = false; }
  // the readings stream: one sensor pin every READING_GAP_MS, and only when the serial buffer can take it, so the sensors are never held up (a Mega has 16 pins)
  if (readings && proto.slotforge && now - lastReadingAt >= READING_GAP_MS && Serial.availableForWrite() >= 12) {
    for (uint8_t n = 0; n < SFB_ANALOG_PINS; n++) {
      uint8_t i = readingPin; readingPin = (readingPin + 1) % SFB_ANALOG_PINS;
      if (isSensor(S.pins[i].role)) { Serial.print("[Z"); Serial.print(i); Serial.write(' '); Serial.print(sensing.st[i].raw); Serial.write(']'); break; }
    }
    lastReadingAt = now;
  }
  // the PC went away (SlotForge mode only: Trackmate software sends no keep-alive)
  if (proto.slotforge && !away && now - lastFromPcAt > KEEPALIVE_TIMEOUT_MS) {
    away = true; lights.set('S'); if (S.safePowerOff) power.setMain(false); power.beep(1, now); proto.ev("S+", now);
  }
}
