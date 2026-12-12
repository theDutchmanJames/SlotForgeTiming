// Connects a running race to the SlotForge box: crossings, pit sensors, the buttons and the speed trap come in; the start lights, the track power and the
// buzzer follow the race. Pure: it is given the race screen's functions and reads the phase back, so it can be tested with fakes. race.js calls
// ArduinoRace.bind(...) once a race opens, sync() whenever the phase, the lights or a flag change (update() is enough), power(on) where it switches the Trackmate relay, and off() on leaving.
//
// bind(o):
//   o.link       ArduinoBox.link (or a test link; it must have send())
//   o.cars       () => eng.cars (each with .lane 0..7, .retired, .dq, .blockAt)
//   o.crossCar(i, at), o.blockCar(i), o.unblockCar(i), o.actions ({ call(lane), yellow(), red() }), o.trackcall()   the race screen's own functions
//   o.phase      () => live.phase ('ready' | 'countdown' | 'running' | 'paused' | 'between' | 'finished' | 'review')
//   o.lights     () => live.lights (0..5 during the countdown)
//   o.flag       () => eng.flag ('' | 'yellow' | 'red')
//   o.setup      the race setup: startPower ('on' | 'off'), trackcall (the Trackmate choices), and the box fields below
//   o.onJump(lane, at)   optional: a crossing during the countdown (a jump start); without it the crossing is ignored
//   o.onTrap(lane, ms)   optional: the speed trap figure of a lane
//   o.onSector(i, sector, at)   optional: (1.1.0) a car passed the end of sector 1 or 2 (a sector line on the board)
// (1.1.0) The yellow flag button raises the race's yellow flag (the board has lowered the voltage already); switched off, it clears a yellow it raised. With
// "a call cuts the power" on, the board cut the track and shows red at once on a call: the power comes back here once the race runs green again.
// Race setup fields (optional): boxPit 'sensor' | 'button' | 'both' (what starts a pit stop; default both), boxLanePower 'off' | 'retired' (cut a lane's power when its car
// retires or is disqualified; default retired), boxBeeps true (countdown beeps and GO; default true), boxLaneLights true (status pixels in the lane colours; default false).
const ArduinoRaceLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const B = typeof module !== 'undefined' ? require!('./arduinobox.js') : root.ArduinoBox;
  const DEFAULTS = { boxPit: 'both', boxLanePower: 'retired', boxBeeps: true, boxLaneLights: false };
  const C = B.C;

  // the lights for a phase: '0'..'5' during the countdown (the app's own countdown, random lights-out included), G running, Y yellow, S red / paused / over
  function lightsFor(phase: string, lights: number, flag: string) {
    if (phase === 'countdown') return String(Math.max(0, Math.min(5, lights | 0)));
    if (phase === 'running') return flag === 'red' ? 'S' : flag === 'yellow' ? 'Y' : 'G';
    if (phase === 'paused') return 'S';
    if (phase === 'ready' || phase === 'between') return '0';
    return 'S'; // finished, review
  }

  function bind(o: SF.ArduinoRaceOptions) {
    const L = o.link,
      setup = { ...DEFAULTS, ...(o.setup || {}) },
      pitBySensor = setup.boxPit !== 'button';
    const carOf = (lane: number) => {
      const cars = o.cars() || [];
      return cars.findIndex((c: SF.Car | null | undefined) => c && c.lane === lane);
    };
    let lastLights: string | null = null,
      lastCount = -1,
      lanePowerOff = new Set(),
      autoOff = new Set(), // (the lanes cut because their car retired or was disqualified: a car that is reinstated gets its power back)
      keep: any = null, // any: the keep-alive timer (stalled() hands it on as a truth value)
      yellowByButton = false, // (1.1.0) the race's yellow flag was raised by the board's button: switching it off clears it; a flag the Race Director raised stays
      cutByCall = false; // (1.1.0) the board cut the track power itself on a call (callcut): given back when the race runs green again
    const callCut = () => !!((L.options && L.options.extras) || [])[5];
    const sync = () => {
      const phase = o.phase(),
        lights = o.lights ? o.lights() : 0,
        flag = o.flag();
      const want = lightsFor(phase, lights, flag);
      let sent = false;
      if (flag !== 'yellow') yellowByButton = false;
      if (cutByCall && phase === 'running' && flag !== 'red') {
        cutByCall = false;
        L.send(C.mainPower(wantPower));
        if (L.setPower) L.setPower(wantPower);
        sent = true;
      }
      if (want !== lastLights) {
        L.send(C.lights(want));
        sent = true;
        if (setup.boxBeeps !== false) {
          if (phase === 'countdown' && (lights | 0) > lastCount && (lights | 0) > 0) L.send(C.beep(1));
          else if (want === 'G' && /^[1-5]$/.test(lastLights || '')) L.send(C.beep(3));
        } // (GO sounds after a countdown, not when a flag is cleared)
        lastLights = want;
      }
      lastCount = phase === 'countdown' ? lights | 0 : -1;
      if (setup.boxLanePower === 'retired')
        (o.cars() || []).forEach((c: SF.Car | null | undefined) => {
          if (!c) return;
          if ((c.retired || c.dq) && !lanePowerOff.has(c.lane)) {
            lanePowerOff.add(c.lane);
            autoOff.add(c.lane);
            L.send(C.lanePower(c.lane, false));
            sent = true;
          } else if (!c.retired && !c.dq && autoOff.has(c.lane)) {
            autoOff.delete(c.lane);
            lanePowerOff.delete(c.lane);
            L.send(C.lanePower(c.lane, true));
            sent = true;
          } // (2.4.0: reinstated by the Race Director)
        });
      return sent;
    };
    const off = L.on((e: any) => {
      // any: an event of the box's link (its fields depend on its type)
      if (e.type === 'hit') {
        const phase = o.phase();
        if (phase === 'countdown') {
          if (o.onJump) o.onJump(e.lane, e.at);
          return;
        }
        if (phase === 'ready' || !Number.isFinite(e.at)) return;
        const i = carOf(e.lane);
        if (i >= 0) o.crossCar(i, e.at); // (a crossing without a real time never reaches the race)
      } else if (e.type === 'pit') {
        if (!pitBySensor) return;
        const i = carOf(Number.isInteger(e.lane) ? e.lane : e.pit);
        if (i >= 0) (e.in ? o.blockCar : o.unblockCar)(i);
      } // (2.4.0 review) the lane chosen for the pit sensor in Lane Check (sensor n is lane n until then), the same as Lane Check shows
      else if (e.type === 'call' || e.type === 'button') {
        // (the board has cut the power and shows red already: the lights are sent again at the next sync, and the power the race wants once it runs green.
        // The link's own power is left alone: the race's Track Call "power" mode toggles it, and W is also the Start/Pause button, which cuts nothing.)
        if (callCut()) {
          cutByCall = true;
          lastLights = null;
        }
        if (e.type === 'call') {
          if (o.trackcall) o.trackcall();
        } else if (o.actions && o.actions.call) o.actions.call(e.lane);
      } else if (e.type === 'yellow') {
        const flag = o.flag();
        if (e.on && flag !== 'yellow' && flag !== 'red' && o.phase() === 'running' && o.actions && o.actions.yellow) {
          yellowByButton = true;
          o.actions.yellow();
        } else if (!e.on && flag === 'yellow' && yellowByButton && o.actions && o.actions.yellow) {
          yellowByButton = false;
          o.actions.yellow(); // (the engine's yellow toggles: this clears it)
        }
      } else if (e.type === 'sector') {
        const i = carOf(e.lane);
        if (i >= 0 && o.phase() === 'running' && o.onSector && Number.isFinite(e.at)) o.onSector(i, e.sector, e.at);
      } else if (e.type === 'trap') {
        if (o.onTrap) o.onTrap(e.lane, e.ms);
      } else if (e.type === 'safe' && e.on) {
        if (o.onSafe) o.onSafe({ stalled: stalled() });
      } // (audit 2.2.5: the box lost us and cut the power: the race is told, as a timing fault)
      else if (e.type === 'safe' && !e.on) {
        L.send(C.mainPower(wantPower));
        L.setPower(wantPower);
        lastLights = null;
        sync();
      } // the box is back from its safe state (it cut the track power when it lost us): tell it the lights and the track power again
      else if (e.type === 'version') {
        // (2.4.0) the box started again (a brown-out): it woke with the track power off and every lane powered, so it is told everything again
        L.send(C.mainPower(wantPower));
        L.setPower(wantPower);
        lanePowerOff.forEach(lane => L.send(C.lanePower(lane, false)));
        lastLights = null;
        sync();
        if (o.onReboot) o.onReboot(); // (audit 2026-11: the race is told)
      }
    });
    // the keep-alive: every second while bound (the page sends one too while its tab is open; two are harmless)
    // (2.2.5) When this window stood still (a dialog, a busy moment) the keep-alives were not sent: a safe state that follows is ours, not the connection's
    let lastKeep = Date.now(),
      stallUntil = 0;
    const stalled = () => Date.now() < stallUntil || (keep && Date.now() - lastKeep > 2 * B.KEEPALIVE_MS);
    if (typeof setInterval === 'function' && o.keepalive !== false)
      keep = setInterval(() => {
        const now = Date.now();
        if (now - lastKeep > 2.5 * B.KEEPALIVE_MS) stallUntil = now + 3 * B.KEEPALIVE_MS + 1000;
        lastKeep = now;
        L.send(C.keepalive());
      }, B.KEEPALIVE_MS);
    L.send(C.readings(false)); // the live readings of the Arduino page cost serial time on the box: never during a race
    // the track power at the start, as the Trackmate setting says (on or off; race.js calls power(true) at lights out when it is its choice)
    let wantPower = setup.startPower !== 'off'; // the track power the race wants now (a box that comes back from its safe state is told)
    L.send(C.mainPower(wantPower));
    if (L.setPower) L.setPower(wantPower); // (audit 2026-11: the link knows it too, so the first Track Call press in 'power' mode switches the right way)
    sync();
    return {
      sync,
      power: (on: boolean) => {
        wantPower = !!on;
        L.send(C.mainPower(wantPower));
        L.setPower(wantPower);
      },
      lanePower: (lane: number, on: boolean) => {
        L.send(C.lanePower(lane, !!on));
        autoOff.delete(lane); // (the Race Director decides this lane now)
        if (on) lanePowerOff.delete(lane);
        else lanePowerOff.add(lane);
      },
      laneLight: (lane: number, hex: string) => {
        if (setup.boxLaneLights) L.send(C.lanePixel(lane, hex));
      },
      beep: (n: number) => L.send(C.beep(n)),
      off: () => {
        off();
        if (keep) clearInterval(keep);
        L.send(C.lights('S'));
        lanePowerOff.forEach(lane => L.send(C.lanePower(lane, true)));
        lanePowerOff.clear();
        autoOff.clear();
      },
      lightsFor: () => lightsFor(o.phase(), o.lights ? o.lights() : 0, o.flag())
    };
  }
  const api = { DEFAULTS, lightsFor, bind };
  root.ArduinoRace = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArduinoRace: typeof ArduinoRaceLib;
