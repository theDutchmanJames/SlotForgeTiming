// The SlotForge box (an Arduino running firmware/SlotForgeBox): the stream it sends and the link that turns it into race events. Pure (no screen, no port), so it can be tested.
// The box speaks the Trackmate protocol (letters A..H while a lane sensor is covered, W for the Track call button, a tick "digits LF CR" with the box clock) plus,
// once the app has sent V, events in square brackets. See firmware/SlotForgeBox/protocol.h for the whole list; this file is its mirror image.
//
// Events of the link (the same shape as Trackmate.link, so a race listens the same way, plus the box's extras):
//   { type: 'hit', lane, at }                 a crossing on lane (0-based, after the sensor-to-lane map); at = PC clock, from the box clock
//   { type: 'call', at }                      the Track call / Start button of the box (W)
//   { type: 'pit', pit, in, at }              pit sensor `pit` (0-based) covered or freed
//   { type: 'button', lane, at }              the call button of a lane (the ladder), lane 0-based
//   { type: 'trap', lane, ms, at }            the car covered lane's sensor for ms (the speed trap)
//   { type: 'sector', lane, sector, at }      (1.1.0) a car passed the end of sector 1 or 2 of lane (a sector line)
//   { type: 'yellow', on, at }                (1.1.0) the yellow flag button was switched on or off (the board lowered the voltage / lit the lamp itself)
//   { type: 'reading', pin, raw }             a live reading of an analog pin (when the readings stream is on)
//   { type: 'calibrated', pin, base, arm, trig }
//   { type: 'version', version, board, pins } the answer to V (the box is now in SlotForge mode)
//   { type: 'safe', on }                      the box entered (on) or left its safe state (no keep-alive for 3 s)
//   { type: 'option', key, values }           a setting of the box (the answer to ?)
//   { type: 'message', text }                 a line for the log
//   { type: 'ack' }                           the answer to a keep-alive (when they stop while the ticks go on, the box has rebooted into Trackmate mode: send V again)
// Buffered crossings ([B lane ms], laps counted while the PC was away) come out as ordinary hits with their box time.
const ArduinoBoxLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const H = typeof module !== 'undefined' ? require!('./hardware.js') : root.Hardware;
  const TM = typeof module !== 'undefined' ? require!('./trackmate.js') : root.Trackmate;
  const QUIET = 250; // ms without a letter before a lane sensor counts as free. The Trackmate link uses 500; the box ends a pass itself and repeats letters every 50 ms, and its blackout is 300 ms, so two real cars are never closer than that: 250 lets two cars 0.3-0.5 s apart count as two laps
  const KEEPALIVE_MS = 1000; // how often the page sends "!"
  const ROLES = [
    ['N', 'Not used'],
    ['L', 'Lane sensor'],
    ['P', 'Pit sensor'],
    ['K', 'Call buttons (ladder)'],
    ['S1', 'End of sector 1'], // (1.1.0) sector lines: two more beams per lane, as on the SlotForge Mega; the index is the lane
    ['S2', 'End of sector 2']
  ];
  const ROLE_CODES = ['N', 'L', 'P', 'K', 'S1', 'S2']; // the role numbers of the [O pin ...] answer
  const hasIndex = (role: string) => role === 'L' || role === 'P' || role === 'S1' || role === 'S2';
  // (1.1.0) the extras, each on a free digital pin (0 = not fitted): the keys of their options, in the order of the [O extras ...] answer
  const EXTRAS = [
    ['yellowpin', 'Yellow flag button'],
    ['fullpin', 'Relay B (full voltage)'],
    ['fullnc', ''],
    ['flagred', 'Red flag lamp'],
    ['flagyellow', 'Yellow flag lamp'],
    ['callcut', '']
  ];
  const EXTRA_PINS = ['yellowpin', 'fullpin', 'flagred', 'flagyellow'];
  // the digital pins the extras may use on a board: D7..D13 on a Nano or Uno (shared with the plain LEDs and the lane relays), D37..D44 on a Mega
  const extraPool = (board?: string) => (board === 'mega' ? [37, 38, 39, 40, 41, 42, 43, 44] : [7, 8, 9, 10, 11, 12, 13]);
  // what each digital pin of the pool does now: { pin: label }; `except`: the extra being chosen (its own pin is free for it)
  function pinUse(options: Record<string, number[] | undefined>, board?: string, except = '') {
    const use: Record<number, string> = {},
      ex = options.extras || [];
    if (board !== 'mega') {
      if ((options.lights || [1])[0] === 2) for (let p = 7; p <= 13; p++) use[p] = 'plain LEDs';
      const relays = (options.relay || [0, 0])[1] || 0;
      for (let i = 0; i < relays && i < 7; i++) use[7 + i] = 'lane relay ' + (i + 1);
    }
    EXTRAS.forEach(([key, label], i) => {
      if (EXTRA_PINS.includes(key) && key !== except && ex[i]) use[ex[i]] = label;
    });
    return use;
  }
  const KINDS = [
    [0, 'Light sensor'],
    [1, 'Contact (reed, dead strip)']
  ];
  const LIGHTS = [
    [0, 'No lights'],
    [1, 'LED strip (WS2812) on D6'],
    [2, 'Plain LEDs on D7..D13']
  ];
  // the board the box reports in its V answer: nano, uno (1.0.9: the Nano's pins without A6/A7) or mega; virtual for the virtual box
  const boardName = (board?: string) => ({ nano: 'Nano', uno: 'Uno', mega: 'Mega', virtual: 'virtual Nano' })[board || ''] || 'Nano';
  const lightChoices = (board?: string) => LIGHTS.map(([v, label]) => [v, v === 2 && board === 'mega' ? 'Plain LEDs on D30..D36' : label]);
  function outputConflict(options: Record<string, number[] | undefined>, key: string, value: number, board: string) {
    const n0 = Number(value);
    if (EXTRA_PINS.includes(key) && n0) {
      if (!extraPool(board).includes(n0)) return `Choose a pin from D${extraPool(board)[0]} to D${extraPool(board).slice(-1)[0]}.`;
      const taken = pinUse(options, board, key)[n0];
      if (taken) return `D${n0} is used by the ${taken}. Choose a free pin.`;
    }
    if (board === 'mega') return '';
    const n = Number(value),
      lights = (options.lights || [1])[0],
      relays = (options.relay || [0, 0])[1];
    const on = board === 'uno' ? 'an Uno' : 'a Nano';
    if (key === 'lanerelays' && (n < 0 || n > 7)) return `${on[0].toUpperCase() + on.slice(1)} supports up to 7 lane relays.`;
    if ((key === 'lights' && n === 2 && relays > 0) || (key === 'lanerelays' && n > 0 && lights === 2))
      return `On ${on}, plain LEDs and lane relays share D7–D13. Disable one before enabling the other, or use an LED strip.`;
    const ex = (options.extras || []).filter((v, i) => EXTRA_PINS.includes(EXTRAS[i][0]) && v);
    if ((key === 'lights' && n === 2 && ex.length) || (key === 'lanerelays' && ex.some(p => p >= 7 && p < 7 + n)))
      return `An extra (flag button, Relay B or a flag lamp) uses one of those pins. Move it first.`;
    return '';
  }
  const cmd = (text: string) => H.cmd(text); // text + LF, as the Trackmate commands are sent
  function optionError(options: Record<string, number[] | undefined>, key: string, value: string | number, board: string) {
    const range = (
      {
        blackout: [0, 5000],
        lights: [0, 2],
        pixels: [7, 60],
        bright: [0, 255],
        lanerelays: [0, board === 'mega' ? 8 : 7],
        lanepix: [0, 1],
        relaync: [0, 1],
        lanerelaysnc: [0, 1],
        buzzer: [0, 1],
        safeoff: [0, 1],
        ladder: [0, 1],
        yellowpin: [0, 69],
        fullpin: [0, 69],
        fullnc: [0, 1],
        flagred: [0, 69],
        flagyellow: [0, 69],
        callcut: [0, 1]
      } as Record<string, number[]>
    )[key];
    const n = Number(value);
    if (!range) return 'Unknown Arduino option.';
    if (!/^[+-]?\d+$/.test(String(value)) || !Number.isInteger(n) || n < range[0] || n > range[1])
      return `Use a whole number from ${range[0]} to ${range[1]}.`;
    return outputConflict(options, key, n, board);
  }

  // Reads the byte stream (any pieces) and gives whole messages: { type: 'lane', lane 1..8 } for a letter, { type: 'call' } for W,
  // { type: 'tick', ms } for "digits LF CR", { type: 'ext', text } for "[...]", { type: 'other' }. Each has raw: the bytes of that message.
  // (audit 2.2.5) What came before a CR, as clock ticks. A tick is "digits LF". When a CR got lost on the way, two ticks arrive as one ("200 LF 200 LF CR"):
  // each counts, so the clock stays right. Anything that cannot be a clock step (no digits, more than 4 digits, over 5 s) is not a tick: counting it would
  // jump the clock and make every sensor that is covered let go at once (a car on the pit sensor would leave and count a lap).
  function ticksOf(cur: number[]): SF.BoxMessage[] {
    const parts = [];
    let digits = [],
      raw = []; // (raw: the bytes as they came, for the monitor)
    for (const b of cur) {
      raw.push(b);
      if (b === 10) {
        if (digits.length) {
          parts.push({ digits, raw });
          digits = [];
          raw = [];
        }
      } else digits.push(b);
    }
    if (digits.length) parts.push({ digits, raw });
    else if (parts.length) parts[parts.length - 1].raw.push(...raw);
    const text = (p: { digits: number[] }) => String.fromCharCode(...p.digits);
    if (!parts.length || !parts.every(p => /^\d{1,4}$/.test(text(p)) && Number(text(p)) <= 5000))
      return [{ type: 'other', raw: cur.concat(13) }];
    parts[parts.length - 1].raw.push(13);
    return parts.map(p => ({ type: 'tick', ms: Number(text(p)), raw: p.raw }));
  }
  function parser() {
    let cur: number[] = [],
      ext: number[] | null = null,
      discardExt = false;
    return {
      feed(bytes: Iterable<number> | ArrayLike<number>) {
        const out: SF.BoxMessage[] = [];
        Array.from<number>(bytes).forEach(b => {
          // (audit 2.2.5) An event is one line. A CR, LF, a new "[" or a byte that is not printable ends an event that was cut off (the box restarted half-way),
          // and that byte is then read as usual: the lap letters after it are not swallowed while waiting for a "]" that never comes.
          const breaks = b === 13 || b === 10 || b === 91 || b < 32 || b > 126;
          if (discardExt) {
            if (b === 93) {
              discardExt = false;
              return;
            }
            if (!breaks) return;
            discardExt = false;
          } else if (ext !== null) {
            if (b === 93) {
              out.push({ type: 'ext', text: String.fromCharCode(...ext), raw: [91].concat(ext, 93) });
              ext = null;
              return;
            }
            if (!breaks) {
              if (ext.length < 120) ext.push(b);
              else {
                ext = null;
                discardExt = true;
              }
              return;
            }
            out.push({ type: 'other', raw: [91].concat(ext) });
            ext = null;
          }
          if (b === 91) {
            ext = [];
            return;
          }
          if (b >= 65 && b <= 72) out.push({ type: 'lane', lane: b - 64, raw: [b] });
          else if (b === 87) out.push({ type: 'call', raw: [b] });
          else if ((b >= 48 && b <= 57) || b === 10) {
            cur.push(b);
            if (cur.length > 12) {
              out.push({ type: 'other', raw: cur });
              cur = [];
            }
          } else if (b === 13) {
            out.push(...ticksOf(cur));
            cur = [];
          } else out.push({ type: 'other', raw: [b] });
        });
        return out;
      }
    };
  }
  // "[P2+]" -> { tag: 'P', n: 2, sign: '+' }; "[T1 123]" -> { tag: 'T', n: 1, args: [123] }; "[V 1.0.0 nano 8]" -> { tag: 'V', args: ['1.0.0','nano','8'] }
  function parseExt(text: string) {
    const m = /^([A-Z!])(\d*)([+-]?)\s*(.*)$/.exec(text);
    if (!m) return null;
    return { tag: m[1], n: m[2] === '' ? null : Number(m[2]), sign: m[3] || '', args: m[4] ? m[4].split(/\s+/) : [] };
  }
  const note = (m: SF.BoxMessage) =>
    m.type === 'lane'
      ? `lane ${m.lane} sensor`
      : m.type === 'call'
        ? 'Track call button'
        : m.type === 'tick'
          ? `tick ${m.ms} ms`
          : m.type === 'ext'
            ? describeExt(m.text)
            : '';
  function describeExt(text: string) {
    const e = parseExt(text);
    if (!e) return text;
    return (
      {
        V: `${boardName(e.args[1])} firmware ${e.args[0] || ''} · ${e.args[2] || '?'} analog pins`,
        P: `pit sensor ${e.n} ${e.sign === '+' ? 'covered' : 'free'}`,
        K: `call button lane ${e.n}`,
        T: `lane ${e.n} covered for ${e.args[0]} ms`,
        Z: `pin ${e.n} reads ${e.args[0]}`,
        C: `pin ${e.n} calibrated: base ${e.args[0]}, arm ${e.args[1]}, trigger ${e.args[2]}`,
        S: e.sign === '+' ? 'SAFE STATE: no keep-alive' : 'back from the safe state',
        B: `buffered lap, lane ${e.n} at ${e.args[0]} ms`,
        R: `lane ${e.n} passed the end of sector ${e.args[0]}`,
        Y: e.sign === '+' ? 'yellow flag button switched on' : 'yellow flag button switched off',
        O: `setting ${e.args.join(' ')}`,
        E: e.args.join(' ')
      }[e.tag] || text
    );
  }

  // ---- commands to the box (each a line) ----
  const C = {
    version: () => cmd('V'),
    keepalive: () => cmd('!'),
    trackmateMode: () => cmd('G'),
    lights: (c: string) => cmd('L' + c), // '0'..'5', 'G', 'S', 'Y'
    beep: (n: number) => cmd('B' + Math.max(1, Math.min(3, n | 0))),
    mainPower: (on: boolean) => cmd('M' + (on ? 1 : 0)),
    lanePower: (lane0: number, on: boolean) => cmd('Q' + (lane0 + 1) + (on ? 1 : 0)),
    lanePixel: (lane0: number, hex: string) => cmd('N' + (lane0 + 1) + ' ' + String(hex).replace('#', '')),
    calibrate: () => cmd('X'),
    thresholds: (pin: number, arm: number, trig: number) => cmd(`H${pin} ${arm | 0} ${trig | 0}`),
    pinRole: (pin: number, role: string, index: number, kind: number) => cmd(`P${pin} ${hasIndex(role) ? role + index : role} ${kind | 0}`), // role: 'L' | 'P' | 'K' | 'N' | 'S1' | 'S2' (S13: the end of sector 1 of lane 3)
    option: (key: string, value: string | number) => cmd(`O ${key} ${value}`),
    save: () => cmd('W'),
    list: () => cmd('?'),
    readings: (on: boolean) => cmd('Z' + (on ? 1 : 0)),
    trackmateInit: (o: unknown) => H.trackmateInit(o) // the Trackmate setup the box also understands
  };

  // ---- the link ----
  // (2.4.0 review) the saved pit sensor map (abPitMap): for each of the 8 pit sensors the lane (from 0); anything that is not one is sensor n = lane n
  function pitMap(saved: unknown) {
    return Array.from({ length: 8 }, (_, i) => {
      const v = Array.isArray(saved) ? saved[i] : undefined;
      return Number.isInteger(v) && v >= 0 && v < 8 ? v : i;
    });
  }
  function createLink(o: { now?: () => number } = {}) {
    const clock = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const L: any = {
      // any: the link: its state and its methods, added below
      connected: false,
      slotforge: false,
      version: null,
      safe: false,
      ticks: 0,
      hits: 0,
      power: null,
      lastAck: 0,
      readings: {},
      pins: {},
      options: {},
      yellow: false, // (1.1.0) the yellow flag button is switched on
      covered: Array(8).fill(false),
      lit: Array(8).fill(null),
      pitCovered: Array(8).fill(false),
      map: TM.laneMap(null),
      pitMap: pitMap(null) // (2.4.0 review: pit sensor -> lane, chosen in Lane Check by clicking the pit light; sensor n is lane n until then)
    };
    const subs = new Set<(e: Record<string, unknown>) => void>(),
      statusSubs = new Set<(on: boolean) => void>();
    let P = parser(),
      hwMs = 0,
      recent: number[] = [],
      offset: number | null = null,
      sender: ((bytes: Uint8Array) => void) | null = null;
    const lastHit = Array(8).fill(0);
    // (a frame with a sensor number out of 1..8 or a time that is not one whole number of ms is dropped, as noise on the line: it never reaches the race as a lane undefined or a NaN time)
    const okN = (n: number | null) => Number.isInteger(n) && n! >= 1 && n! <= 8,
      okMs = (a: string[]) => a.length === 1 && /^\d+$/.test(a[0]) && Number(a[0]) <= 4294967295;
    const emit = (e: Record<string, unknown>) =>
      subs.forEach(f => {
        try {
          f(e);
        } catch (x) {
          /* a listener problem never stops the stream */
        }
      });
    const toPc = (h: number) => (offset === null ? clock() : h + offset);
    const relativeB = () => {
      const v = L.version && String(L.version.version).split('.').map(Number);
      return !v || v.length < 3 || v[0] > 1 || v[1] > 0 || v[2] >= 5;
    }; // (firmware 1.0.5 and later send a buffered lap as "ms ago"; an unknown version is taken as current)
    L.on = (f: (e: Record<string, unknown>) => void) => {
      subs.add(f);
      return () => subs.delete(f);
    };
    L.emit = emit;
    L.onStatus = (f: (on: boolean) => void) => {
      statusSubs.add(f);
      return () => statusSubs.delete(f);
    };
    L.setConnected = (on: boolean) => {
      on = !!on;
      if (on === L.connected) return;
      L.connected = on;
      if (!on) L.reset();
      statusSubs.forEach(f => f(on));
    };
    L.setPower = (on: boolean) => {
      L.power = on;
      statusSubs.forEach(f => f(L.connected));
    };
    L.setMap = (saved: number[]) => {
      L.map = TM.laneMap(saved);
    };
    L.setPitMap = (saved: number[] | null) => {
      L.pitMap = pitMap(saved);
    };
    L.reset = () => {
      P = parser();
      hwMs = 0;
      L.lastAck = 0;
      recent = [];
      offset = null;
      L.covered.fill(false);
      L.lit.fill(null);
      L.pitCovered.fill(false);
      lastHit.fill(0);
      L.ticks = 0;
      L.slotforge = false;
      L.version = null;
      L.safe = false;
      L.readings = {};
      L.pins = {};
      L.options = {};
      L.power = null;
      L.yellow = false;
    };
    // the page installs how bytes reach the box; the race glue and the page send through here
    L.setSender = (f: (bytes: Uint8Array) => void) => {
      sender = f;
    };
    L.send = (bytes: Uint8Array) => {
      if (sender && L.connected) {
        try {
          sender(bytes);
        } catch (x) {
          /* the page reports it */
        }
      }
    };
    L.feed = (bytes: Iterable<number> | ArrayLike<number>) => {
      const arrival = clock(),
        msgs = P.feed(bytes);
      msgs.forEach(m => {
        if (m.type === 'tick') {
          hwMs += m.ms;
          L.ticks++;
          recent.push(arrival - hwMs);
          if (recent.length > 25) recent.shift();
          offset = Math.min(...recent);
          for (let i = 0; i < 8; i++) if (L.covered[i] && hwMs - lastHit[i] > QUIET) L.covered[i] = false;
        } else if (m.type === 'lane') {
          const s = m.lane - 1,
            lane = L.map[s];
          L.lit[s] = arrival;
          if (!L.covered[s]) {
            L.covered[s] = true;
            L.hits++;
            emit({ type: 'hit', lane, at: toPc(hwMs) });
          }
          lastHit[s] = hwMs;
        } else if (m.type === 'call') emit({ type: 'call', at: toPc(hwMs) });
        else if (m.type === 'ext') {
          const e = parseExt(m.text);
          if (!e) return;
          if (e.tag === 'V') {
            L.slotforge = true;
            L.version = { version: e.args[0], board: e.args[1], pins: Number(e.args[2]) || 8 };
            emit({ type: 'version', ...L.version });
          } else if (e.tag === 'P' && okN(e.n) && (e.sign === '+' || e.sign === '-')) {
            const pit = e.n! - 1,
              on = e.sign === '+';
            if (L.pitCovered[pit] !== on) {
              L.pitCovered[pit] = on;
              emit({ type: 'pit', pit, lane: L.pitMap[pit], in: on, at: toPc(hwMs) });
            }
          } else if (e.tag === 'K' && okN(e.n) && L.map[e.n! - 1] !== undefined)
            emit({ type: 'button', lane: L.map[e.n! - 1], at: toPc(hwMs) });
          else if (e.tag === 'T' && okN(e.n) && okMs(e.args)) {
            // The sketch confirms release explicitly. QUIET remains the fallback for older streams.
            L.covered[e.n! - 1] = false;
            emit({ type: 'trap', lane: L.map[e.n! - 1], ms: Number(e.args[0]) || 0, at: toPc(hwMs) });
          } else if (e.tag === 'Z' && e.n !== null) {
            L.readings[e.n] = Number(e.args[0]);
            emit({ type: 'reading', pin: e.n, raw: Number(e.args[0]) });
          } else if (e.tag === 'C' && e.n !== null) {
            const r = { pin: e.n, base: Number(e.args[0]), arm: Number(e.args[1]), trig: Number(e.args[2]) };
            L.pins[e.n] = { ...(L.pins[e.n] || {}), arm: r.arm, trig: r.trig };
            emit({ type: 'calibrated', ...r });
          } else if (e.tag === 'S') {
            L.safe = e.sign === '+';
            emit({ type: 'safe', on: L.safe });
          } else if (e.tag === 'B' && okN(e.n) && okMs(e.args) && L.map[e.n! - 1] !== undefined) {
            const v = Number(e.args[0]);
            L.hits++;
            emit({ type: 'hit', lane: L.map[e.n! - 1], at: toPc(relativeB() ? hwMs - v : v), buffered: true });
          } // (1.0.5: ms before the tick that came with it; 1.0.4 and before: the absolute box time, right only when the box clock started at the connection)
          else if (e.tag === 'O') {
            if (e.args[0] === 'pin') {
              const [, pin, role, index, kind, arm, trig] = e.args.map(Number);
              L.pins[pin] = { role: ROLE_CODES[role] || 'N', index, kind, arm, trig };
            } else L.options[e.args[0]] = e.args.slice(1).map(Number);
            emit({ type: 'option', key: e.args[0], values: e.args.slice(1) });
          } else if (e.tag === 'E') emit({ type: 'message', text: e.args.join(' ') });
          else if (e.tag === 'R' && okN(e.n) && (e.args[0] === '1' || e.args[0] === '2') && L.map[e.n! - 1] !== undefined)
            emit({ type: 'sector', lane: L.map[e.n! - 1], sector: Number(e.args[0]), at: toPc(hwMs) }); // (1.1.0)
          else if (e.tag === 'Y' && (e.sign === '+' || e.sign === '-')) {
            L.yellow = e.sign === '+'; // (1.1.0) the yellow flag button: the board has lowered the voltage already
            emit({ type: 'yellow', on: L.yellow, at: toPc(hwMs) });
          } else if (e.tag === '!') {
            L.lastAck = arrival;
            emit({ type: 'ack' });
          }
        }
      });
      return msgs;
    };
    return L;
  }
  // the check lights beside the sensors, as on the Trackmate page
  const ledsOn = (litAt: null[], now: number, hold = 1000, count = 8) => TM.ledsOn(litAt, now, hold, count);

  const api = {
    parser,
    parseExt,
    note,
    describeExt,
    C,
    cmd,
    createLink,
    ledsOn,
    ROLES,
    hasIndex,
    EXTRAS,
    EXTRA_PINS,
    extraPool,
    pinUse,
    KINDS,
    LIGHTS,
    boardName,
    lightChoices,
    outputConflict,
    optionError,
    KEEPALIVE_MS,
    QUIET,
    laneMap: TM.laneMap,
    pitMap,
    swapLane: TM.swapLane,
    link: createLink()
  };
  root.ArduinoBox = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArduinoBox: typeof ArduinoBoxLib;
