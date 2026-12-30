// The Light Board (2026-12): a second Arduino (Nano, Uno or Mega) with the SlotForge sketch, for the race lights: start lights and flag lights, and (2.15.0) a
// relay per lane when the timing hardware has none (lanerelays.ts). It counts no laps, so there is still one timing system. It works next to any timing hardware (or none). The sketch is the one of
// SlotForge Mega, Nano and Uno (megalink.ts): only the light roles and the lane relays are on its pins.
// Pure: the pins of a choice, what kind of board a layout is, telling two boards of the same type apart (createFinder), and what the lamps must show
// (createDriver: the race's lights, or the timing board's own red or yellow when one of its buttons is pushed in). lightboardui.ts has the port and the page.
const LightBoardLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const M = typeof module !== 'undefined' ? require!('./megalink.js') : root.SlotMega;
  const Race = typeof module !== 'undefined' ? require!('./megarace.js') : root.SlotMegaRace;
  type PinRole = { role: string; arg: number; flags: number };
  type Layout = Record<string, PinRole>;
  type Kind = 'lights' | 'timing' | 'blank' | 'other';
  const ROLES = ['greens', 'yellows', 'red', 'flagred', 'flagyellow', 'lanerelay'];
  // (what a light board may have on a pin: a lamp, or the relay of a lane)
  const isLight = (role: string) => ROLES.includes(role);

  // ---- the pins ----
  // The first start light and the first flag post are where the guide has them (D4-D10, D11 and D12); more of them go on the free pins, in order.
  const GANTRY = Array.from({ length: 7 }, (_, i) => 'D' + (4 + i)),
    POST = ['D11', 'D12'];
  const FREE_MEGA = [...Array.from({ length: 32 }, (_, i) => 'D' + (22 + i)), ...Array.from({ length: 16 }, (_, i) => 'A' + i)],
    FREE_UNO = [...Array.from({ length: 6 }, (_, i) => 'A' + i), 'D2', 'D3'];
  const MAX = { mega: { starts: 4, posts: 8 }, small: { starts: 2, posts: 8 } };
  // the lane relays on a Mega: where the guide has them (step 4B: D30-D37) when those are free
  const RELAY_MEGA = Array.from({ length: 8 }, (_, i) => 'D' + (30 + i));
  // starts: start lights of seven outputs (greens, yellows, red 1-5); posts: flag posts of two (red, yellow); lanes: a relay for each of so many lanes.
  // null: they do not fit on the board
  function layout(starts: number, posts: number, board?: unknown, lanes = 0): Layout | null {
    const mega = M.boardOf(board) === 'mega',
      max = mega ? MAX.mega : MAX.small,
      s = Math.floor(Number(starts)) || 0,
      p = Math.floor(Number(posts)) || 0,
      n = Math.floor(Number(lanes)) || 0;
    if (s < 0 || p < 0 || n < 0 || s > max.starts || p > max.posts || n > M.maxLanesOf(board)) return null;
    const free = [...(mega ? FREE_MEGA : FREE_UNO), ...(s ? [] : GANTRY), ...(p ? [] : POST)],
      out: Layout = {};
    const put = (pins: string[], roles: [string, number][]) => {
      if (pins.length !== roles.length) return false;
      roles.forEach(([role, arg], i) => (out[pins[i]] = { role, arg, flags: 0 }));
      return true;
    };
    const START: [string, number][] = [['greens', 0], ['yellows', 0], ...[1, 2, 3, 4, 5].map(r => ['red', r] as [string, number])],
      FLAGS: [string, number][] = [['flagred', 0], ['flagyellow', 0]];
    for (let i = 0; i < s; i++) if (!put(i ? free.splice(0, 7) : GANTRY, START)) return null;
    for (let i = 0; i < p; i++) if (!put(i ? free.splice(0, 2) : POST, FLAGS)) return null;
    if (n) {
      const pins = mega && n <= 8 && RELAY_MEGA.every(pin => free.includes(pin)) ? RELAY_MEGA.slice(0, n) : free.slice(0, n);
      if (
        !put(
          pins,
          Array.from({ length: n }, (_, i) => ['lanerelay', i + 1] as [string, number])
        )
      )
        return null;
    }
    return out;
  }
  // how many flag posts still fit next to so many start lights
  function maxPosts(starts: number, board?: unknown) {
    let n = 0;
    while (layout(starts, n + 1, board)) n++;
    return n;
  }
  // how many lane relays still fit next to these lamps
  function maxLanes(starts: number, posts: number, board?: unknown) {
    let n = 0;
    while (layout(starts, posts, board, n + 1)) n++;
    return n;
  }
  const maxStarts = (board?: unknown) => (M.boardOf(board) === 'mega' ? MAX.mega : MAX.small).starts;
  // only the lights of a layout, and what is on it that is no light (sensors, buttons, the relays of the whole track)
  const onlyLights = (lay: Layout | null | undefined): Layout => Object.fromEntries(Object.entries(lay || {}).filter(([, p]) => isLight(p.role)));
  const otherPins = (lay: Layout | null | undefined) => Object.keys(lay || {}).filter(pin => !isLight(lay![pin].role));
  // what a board is for, by what is saved on it: a sensor makes it the timing board; lights and no sensor, a light board; nothing saved, blank
  function kindOf(lay: Layout | null | undefined): Kind {
    const roles = Object.values(lay || {}).map(p => p.role);
    if (!roles.length) return 'blank';
    if (roles.some(r => r === 'finish' || r === 'sector1' || r === 'sector2')) return 'timing';
    return roles.some(isLight) ? 'lights' : 'timing';
  }

  // ---- telling the boards apart ----
  // Two Arduinos of the same type have the same USB numbers, so when the light board and the timing hardware in use share theirs, the board itself is asked
  // what is on its pins (o.probe). A board that says what it is, is asked once per plug-in; one that did not answer, or has nothing saved on it, is asked again
  // the next time. With different numbers nothing is asked at all.
  type Dev = { vid?: number; pid?: number } | null | undefined;
  const infoOf = (p: any) => (p && p.getInfo ? p.getInfo() : {}); // any: a Web Serial port
  const matches = (d: Dev, info: { usbVendorId?: number; usbProductId?: number }) =>
    !!d && d.vid !== undefined && d.vid === info.usbVendorId && (d.pid === undefined || d.pid === info.usbProductId);
  const sameIds = (a: Dev, b: Dev) => !!a && !!b && a.vid !== undefined && a.vid === b.vid && (a.pid === undefined || b.pid === undefined || a.pid === b.pid);
  // o.probe(port) -> Kind, or null when the port could not be opened; o.inUse() -> the ports that are open now, { lights: port | null, timing: [ports] };
  // o.sketch() -> the timing hardware in use is a SlotForge board too (so it would have answered)
  function createFinder(o: { probe: (port: any) => Promise<Kind | null>; inUse: () => { lights: any; timing: any[] }; sketch?: () => boolean }) {
    // any: Web Serial ports
    const roles = new WeakMap<object, Kind>();
    let busy: Promise<unknown> = Promise.resolve();
    const claim = (port: any, kind: 'lights' | 'timing') => {
      if (port && typeof port === 'object') roles.set(port, kind);
    };
    async function choose(want: 'lights' | 'timing', ports: any[], dev: Dev, other: Dev) {
      const used = o.inUse(),
        open = [used.lights, ...used.timing].filter(Boolean),
        list = ports.filter(p => matches(dev, infoOf(p)) && !open.includes(p));
      if (!list.length) return null;
      if (!sameIds(dev, other)) return list[0];
      const known = list.find(p => roles.get(p) === want);
      if (known) return known;
      // the other board is connected, so the one port that is left is this one (a cable put back during a race is not kept waiting)
      const rest = list.filter(p => !roles.has(p));
      if ((want === 'timing' ? !!used.lights : used.timing.length > 0) && list.length === 1 && rest.length === 1) return rest[0];
      const said = new Map<any, Kind | null>(); // any: as above (what each said this time)
      for (const p of rest) {
        const kind = await o.probe(p);
        said.set(p, kind);
        if (kind === 'lights' || kind === 'timing') roles.set(p, kind);
        if (kind === want) return p;
      }
      // no board says that it is the one. When the other one is known, what is left is this one: timing hardware of another make, or a board that is not set up
      const left = list.filter(p => !roles.has(p));
      if (want === 'lights') return ((used.timing.length > 0 || list.some(p => roles.get(p) === 'timing')) && left.find(p => said.get(p) === 'blank')) || null;
      if (used.lights || list.some(p => roles.get(p) === 'lights')) return left[0] || null;
      // the light board is not known: a blank or silent board may be it, so only hardware of another make is taken, which never answers
      return (!(o.sketch && o.sketch()) && left.find(p => said.get(p) !== 'blank')) || null;
    }
    return {
      claim,
      kind: (port: any) => roles.get(port) || null,
      // one question at a time: the light board and the timing hardware connect at the same moment when the app starts
      pick(want: 'lights' | 'timing', ports: any[], dev: Dev, other: Dev): Promise<any> {
        const run = busy.then(() => choose(want, ports, dev, other));
        busy = run.catch(() => {});
        return run;
      }
    };
  }

  // ---- what the lamps show ----
  // the race's lights, as the timing board gets them (megarace.ts); power false: the track was switched off while racing, so red and not green
  const raceLook = (o: { phase: string; lights?: number; flag: string; power?: boolean }) =>
    o.phase === 'running' && !o.flag && o.power === false ? 'S' : Race.lightsFor(o.phase, o.lights || 0, o.flag);
  // the timing board's own word: a call or its safe state (red, as a red flag) and the yellow button; '' when it only follows Timing
  function buttonLook(q: { lights: string; cause: string } | null | undefined) {
    if (!q) return '';
    if (q.cause === 'c' || q.cause === 'l' || q.cause === 's') return 'R';
    return q.cause === 'y' && q.lights === 'Y' ? 'Y' : '';
  }
  // o.link: the light board's link; o.timing() -> the timing board's link when it is the timing hardware in use, else null
  function createDriver(o: { link: any; timing?: () => any }) {
    // any: links of megalink.ts
    let wish = '0',
      test: string | null = null, // (the page tries a state on the lamps)
      racing = false, // (the buttons of the timing board show on the lamps during a race only: without one a call stays latched on that board until the next race)
      sent = '';
    const look = () => {
      if (test !== null) return test;
      const t = racing && o.timing ? o.timing() : null;
      return (t && t.connected && buttonLook(t.q)) || wish;
    };
    const apply = (again = false) => {
      if (!o.link.connected) {
        sent = '';
        return;
      }
      const want = look(),
        s = want === 'R' && o.link.canHold() !== true ? 'S' : want; // (the red flag's own state is of sketch 1.2.0)
      if (s === sent && !again) return;
      sent = s;
      o.link.send(M.C.lights(s));
    };
    // the board started (again), or heard Timing again after its safe state: it has forgotten what it showed
    const off = o.link.on((e: any) => {
      if (e.type === 'hello' || (e.type === 'safe' && !e.on)) apply(true);
    });
    return {
      set(s: string) {
        wish = s;
        apply();
      },
      race(on: boolean) {
        racing = on;
        if (!on) wish = '0';
        apply();
      },
      test(s: string | null) {
        test = s;
        apply();
      },
      apply,
      shown: () => sent,
      wanted: look,
      off
    };
  }
  // a race drives the lamps: sync() after every update, off() when it is left
  function bindRace(driver: { set: (s: string) => void; test: (s: string | null) => void; race: (on: boolean) => void }, o: { phase: () => string; lights: () => number; flag: () => string; power?: () => boolean }) {
    driver.test(null);
    const sync = () => driver.set(raceLook({ phase: o.phase(), lights: o.lights(), flag: o.flag(), power: o.power ? o.power() : true }));
    driver.race(true);
    sync();
    return { sync, off: () => driver.race(false) };
  }

  const link = M.createLink();
  const api = { ROLES, isLight, layout, maxPosts, maxStarts, maxLanes, onlyLights, otherPins, kindOf, sameIds, matches, createFinder, raceLook, buttonLook, createDriver, bindRace, link };
  root.LightBoard = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LightBoard: typeof LightBoardLib;
