'use strict';
// 2.15.0: a relay per lane (sketch 1.4.0, step 4B of the setup guide; docs/slotforge-mega/PROTOCOL.md role 12): the pins, the words of the board, the virtual
// board, what the race wants of every lane (renderer/lanerelays.ts), a call without a flag and the moment a tank runs dry (engine.ts).
const test = require('node:test'),
  assert = require('node:assert/strict');
const M = require('../renderer/megalink.js'),
  Sim = require('../renderer/megasim.js'),
  Lanes = require('../renderer/lanerelays.js'),
  LB = require('../renderer/lightboard.js'),
  { createRace, fuelConfig } = require('../renderer/engine.js');

type Lay = Record<string, { role: string; arg: number; flags: number }>;
const relayPins = (lay: Lay) =>
  Object.entries(lay)
    .filter(([, p]) => p.role === 'lanerelay')
    .sort((a, b) => a[1].arg - b[1].arg)
    .map(([pin]) => pin);
const STEP4 = { laneCalls: true, central: true, yellow: true };

test('the pins: the guide has lanes 1-8 on D30-D37 of a Mega, and calls it step 4B', () => {
  assert.deepEqual(relayPins(M.layout(2, { ...STEP4, laneRelays: true })), ['D30', 'D31']);
  assert.deepEqual(relayPins(M.layout(8, { ...STEP4, laneRelays: true, startLight: true, flags: true })), ['D30', 'D31', 'D32', 'D33', 'D34', 'D35', 'D36', 'D37']);
  assert.equal(M.guideStep(2, { ...STEP4, laneRelays: true }), '4B');
  assert.equal(M.guideStep(2, { ...STEP4, laneRelays: true, startLight: true, flags: true }), '8 with 4B');
  assert.equal(M.guideStep(2, { ...STEP4, laneRelays: true }, 'nano'), '', 'the guide draws none on a Nano');
  assert.equal(M.guideStep(8, { ...STEP4, laneRelays: true, sectors: true, startLight: true, flags: true }), '');
  assert.equal(M.layoutName(2, { ...STEP4, laneRelays: true }), '2-Lane Laptiming, Lane Calls, Lane Relays, Central Call, Yellow Call');
});

test('the pins: with any lanes and parts, every lane has its own relay on a pin of its own and nothing else moves; or the page says that it does not fit', () => {
  const keys = ['sectors', 'laneCalls', 'central', 'yellow', 'startLight', 'flags'];
  let fits = 0,
    refused = 0;
  for (const board of ['mega', 'nano', 'uno'])
    for (let lanes = 1; lanes <= (board === 'mega' ? 16 : 8); lanes++)
      for (let bits = 0; bits < 64; bits++) {
        const parts: Record<string, boolean> = Object.fromEntries(keys.map((k, i) => [k, !!(bits & (1 << i))]));
        if (M.problemsOf(lanes, parts, board).length) continue; // (cannot be built without the relays either)
        const without = M.layout(lanes, parts, board) as Lay,
          problems = M.problemsOf(lanes, { ...parts, laneRelays: true }, board),
          lay = M.layout(lanes, { ...parts, laneRelays: true }, board) as Lay,
          pins = relayPins(lay),
          name = `${board}, ${lanes} lanes, ${keys.filter(k => parts[k]).join(' ')}`;
        for (const [pin, p] of Object.entries(without)) assert.deepEqual(lay[pin], p, name + ': ' + pin);
        if (problems.length) {
          refused++;
          assert.ok(board !== 'mega' && pins.length < lanes, name + ': refused, and it does not fit');
          continue;
        }
        fits++;
        assert.equal(pins.length, lanes, name);
        assert.deepEqual(pins.map(pin => lay[pin].arg), Array.from({ length: lanes }, (_, i) => i + 1), name);
        assert.ok(!pins.some(pin => M.SERIAL.has(pin) || M.NO_OUTPUT.has(pin)), name);
        assert.deepEqual(M.cleanLayout(lay, board), lay, name + ': all of it goes on the board');
      }
  assert.ok(fits > 500 && refused > 20, `${fits} fit, ${refused} refused`);
  assert.match(M.problemsOf(8, { laneRelays: true, central: true, yellow: true, flags: true }, 'nano')[0], /only 3 pins are free/);
});

test('a call button without a relay on a board that has relays is named', () => {
  const lay = M.layout(2, { ...STEP4, laneRelays: true });
  assert.deepEqual(M.check(lay), []);
  delete lay.D31;
  assert.deepEqual(M.check(lay), ['Lane 2 has a call button but no lane relay: its call stops the whole track.']);
});

test('the words of the board', () => {
  assert.deepEqual(M.parseLine('J 2 1 1500.250'), { type: 'lanecut', lane: 1, on: true, ms: 1500.25 });
  assert.deepEqual(M.parseLine('J 2 0 1500.250'), { type: 'lanecut', lane: 1, on: false, ms: 1500.25 });
  for (const bad of ['J', 'J 0 1 5', 'J 17 1 5', 'J 2 2 5', 'J 2 1']) assert.equal(M.parseLine(bad), null, bad);
  const text = (b: Uint8Array) => Buffer.from(b).toString();
  assert.equal(text(M.C.lane(3, 'cut')), 'J 3 0\n');
  assert.equal(text(M.C.lane(3, 'on')), 'J 3 1\n');
  assert.equal(text(M.C.lane(0, 'stutter')), 'J 0 2\n');
  assert.equal(text(M.C.laneResume(3)), 'R 3\n');
  assert.equal(M.roleLabel({ role: 'lanerelay', arg: 2 }), 'Lane 2 · lane relay');
});

// a link with a virtual board behind it, on a clock of its own
function board(o: { layout?: Lay; version?: string; own?: boolean; lanes?: number } = {}) {
  let t = 0;
  const L = M.createLink({ now: () => t }),
    sim = Sim.createSim({ now: () => t, random: () => 0.5, cars: [], version: o.version, layout: o.layout || M.layout(o.lanes || 2, { ...STEP4, laneRelays: true }) }),
    sent: string[] = [],
    events: any[] = []; // any: the link's events
  if (o.own !== false) sim.savedOptions.lanecall = 1;
  sim.onData((b: Uint8Array) => L.feed(b));
  L.setSender((b: Uint8Array) => {
    sent.push(Buffer.from(b).toString().trim());
    sim.write(b);
  });
  L.setConnected(true);
  L.on((e: any) => events.push(e)); // any: as above
  sim.start();
  L.send(M.C.dump());
  const run = (ms: number) => {
      for (const end = t + ms; t < end; ) {
        t += 10;
        sim.tick();
      }
    },
    call = (lane: number) => {
      const pin = Object.keys(sim.layout).find(p => sim.layout[p].role === 'lanecall' && sim.layout[p].arg === lane)!;
      sim.press(pin, 0);
      run(50);
      sim.press(pin, 1);
      run(50);
    },
    out = (role: string, lane?: number) => {
      const pin = Object.keys(sim.layout).find(p => sim.layout[p].role === role && (lane === undefined || sim.layout[p].arg === lane))!;
      return sim.state().outputs[pin];
    };
  run(10);
  return { L, sim, sent, events, run, call, out, now: () => t };
}

test('the virtual board: a call cuts its own lane, pressed again it has its power back; without the option it stops the track', () => {
  const b = board();
  b.L.send(M.C.power(true));
  b.L.send(M.C.lights('G'));
  b.call(1);
  assert.equal(b.out('lanerelay', 1), 1);
  assert.equal(b.out('lanerelay', 2), 0);
  assert.equal(b.out('power'), 1, 'the track stays on');
  assert.deepEqual(b.L.laneCut, { 0: true });
  b.call(1);
  assert.equal(b.out('lanerelay', 1), 0);
  assert.deepEqual(b.L.laneCut, {});
  assert.deepEqual(b.events.filter(e => e.type === 'lanecut').map(e => [e.lane, e.on]), [[0, true], [0, false]]);
  assert.ok(!b.events.some(e => e.type === 'call'));
  const whole = board({ own: false });
  whole.L.send(M.C.power(true));
  whole.call(1);
  assert.equal(whole.out('power'), 0);
  assert.equal(whole.out('lanerelay', 1), 0);
  assert.ok(whole.events.some(e => e.type === 'call' && e.lane === 0));
});

test('a board that started again: a lane it does not say again has its power back', () => {
  const b = board();
  b.call(2);
  b.events.length = 0;
  b.L.send(M.C.hello());
  b.run(300);
  assert.deepEqual(b.events.filter(e => e.type === 'lanecut').map(e => [e.lane, e.on]), [[1, true]], 'said again, and not taken back');
  assert.deepEqual(b.L.laneCut, { 1: true });
  b.events.length = 0;
  b.sim.start(); // (a reset: the relays are at rest)
  b.run(300);
  assert.deepEqual(b.events.filter(e => e.type === 'lanecut').map(e => [e.lane, e.on]), [[1, false]]);
  assert.deepEqual(b.L.laneCut, {});
});

test('the virtual board: an older sketch knows no lane relays, and Timing sends it none of their words', () => {
  const b = board({ version: '1.3.0' });
  assert.equal(b.L.canLane(), false);
  b.L.send(M.C.pin('D30', { role: 'lanerelay', arg: 1, flags: 0 }));
  assert.ok(b.events.some(e => e.type === 'message' && /bad role 12/.test(e.text)));
  assert.deepEqual(Lanes.lanesOf(b.L), []);
  const n = b.sent.length,
    r = Lanes.bind({ links: () => [b.L], phase: () => 'running', want: () => 'cut', onCall: () => true, calling: () => true, onBack: () => {} });
  r.sync();
  r.off();
  assert.equal(b.sent.length, n);
  assert.equal(r.has(), false);
});

test('in a race: what each lane gets is told once, told again after a restart, and at the end every lane has its power', () => {
  const b = board();
  let phase = 'ready';
  const want: Record<number, string> = { 0: 'on', 1: 'on' };
  b.sent.length = 0;
  const r = Lanes.bind({ links: () => [null, b.L], phase: () => phase, want: (lane: number) => want[lane], onCall: () => false, calling: () => false, onBack: () => {} });
  assert.equal(r.has(), true);
  assert.deepEqual(b.sent, ['J 1 1', 'J 2 1']);
  b.sent.length = 0;
  phase = 'countdown';
  r.sync();
  assert.deepEqual(b.sent, ['R 0'], 'the start lights: a lane cut before them has its power back');
  phase = 'running';
  want[1] = 'cut';
  r.sync();
  r.sync();
  assert.deepEqual(b.sent, ['R 0', 'J 2 0'], 'once');
  assert.equal(b.out('lanerelay', 2), 1);
  b.sent.length = 0;
  b.sim.start();
  assert.deepEqual(b.sent, ['J 1 1', 'J 2 0'], 'the board started again');
  want[0] = 'stutter';
  r.sync();
  let cuts = 0,
    was = b.out('lanerelay', 1);
  for (let i = 0; i < 500; i++) {
    b.run(10);
    const is = b.out('lanerelay', 1);
    if (is && !was) cuts++;
    was = is;
  }
  assert.ok(cuts >= 8 && cuts <= 30, `${cuts} cuts in five seconds`);
  assert.equal(b.out('lanerelay', 2), 1, 'the other lane is still cut');
  r.off();
  assert.deepEqual([b.out('lanerelay', 1), b.out('lanerelay', 2)], [0, 0]);
  b.sent.length = 0;
  b.sim.start();
  assert.deepEqual(b.sent, [], 'nothing after the end');
});

test("a lane's own call in a race: a call without a yellow flag; it ends at the button or at the Race Director's word", () => {
  const b = board(),
    eng = createRace({ type: 'race', laps: 50, minLap: 100, entries: [0, 1].map(lane => ({ lane, driverName: 'D' + lane })) }),
    open = (lane: number) => eng.calls.find((c: SF.RaceCall) => c.open && c.own && eng.cars[c.car].lane === lane);
  eng.start(0);
  const r = Lanes.bind({
    links: () => [b.L],
    phase: () => 'running',
    want: () => 'on',
    onCall: (lane: number) => !!eng.call(lane, b.now(), { own: true }),
    calling: (lane: number) => !!open(lane),
    onBack: (lane: number) => {
      const c = open(lane);
      if (c) eng.resolveCall(c.id, 'resume', b.now(), { note: 'again' });
    }
  });
  b.call(2);
  assert.equal(eng.flag, '', 'the others race on');
  assert.equal(open(1)?.own, true);
  r.sync();
  assert.equal(b.out('lanerelay', 2), 1, 'waiting: the lane stays cut');
  b.call(2);
  assert.equal(open(1), undefined, 'pressed again: the call is over');
  assert.equal(eng.calls.length, 1);
  assert.equal(eng.calls[0].note, 'again');
  b.call(1);
  assert.equal(b.out('lanerelay', 1), 1);
  assert.equal(eng.resolveCall(open(0)!.id, 'dismiss', b.now()), true);
  r.sync();
  assert.equal(b.out('lanerelay', 1), 0, 'settled on the screen: the board gives the lane back');
  assert.equal(eng.flag, '');
  // an ordinary call still raises the yellow flag
  eng.call(0, b.now());
  assert.equal(eng.flag, 'yellow');
  r.off();
});

test('the tank runs dry: at the part of the lap the fuel lasts, by the usual lap time, until the car has refuelled', () => {
  const race = (o: Record<string, unknown>) => {
    const r = createRace({
      type: 'race',
      laps: 50,
      endRule: 'all',
      minLap: 100,
      fuel: fuelConfig({ pitHold: 0.5 }, { tank: 5, perLap: 2, rate: 4, empty: 'warn', stutter: 'on', ...o }),
      entries: [0, 1].map(lane => ({ lane, driverName: 'D' + lane }))
    });
    r.start(0);
    return r;
  };
  let r = race({});
  assert.equal(r.fuel.stutter, true);
  assert.equal(fuelConfig({}, { tank: 5 }).stutter, false, 'off for a fuel system of before');
  r.cross(0, 10000);
  r.cross(0, 20000);
  assert.equal(r.cars[0].fuel, 1, 'half a lap of fuel');
  assert.equal(r.runsDry(0, 24900), false);
  assert.equal(r.runsDry(0, 25100), true, 'halfway a lap of ten seconds');
  assert.equal(r.runsDry(1, 25100), false, 'the other car has fuel');
  r.cross(0, 31000);
  assert.equal(r.cars[0].outOfFuel, true);
  assert.equal(r.runsDry(0, 31001), true, 'empty from the line on');
  // the stop: steady power while it stands there, and after a lap of fuel went in
  r.block(0, 40000);
  r.tick(40600);
  assert.ok(r.cars[0].pit);
  assert.equal(r.runsDry(0, 40600), false);
  r.unblock(0, 41600);
  assert.ok(r.cars[0].fuel >= 2);
  assert.equal(r.runsDry(0, 41700), false);
  // a tank that is empty exactly at the line; no lap yet to go by; no fuel in this race; over
  r = race({ tank: 2 });
  assert.equal(r.runsDry(0, 9000), false);
  r.cross(0, 10000);
  assert.equal(r.cars[0].fuel, 0);
  assert.equal(r.runsDry(0, 10001), true);
  r = race({ tank: 1 });
  assert.equal(r.runsDry(0, 9000), false, 'no lap time yet: known at the line');
  r.cross(0, 10000);
  assert.equal(r.runsDry(0, 10001), true);
  r.stop(12000);
  assert.equal(r.runsDry(0, 13000), false);
  const none = createRace({ type: 'race', laps: 5, entries: [{ lane: 0, driverName: 'A' }] });
  none.start(0);
  assert.equal(none.runsDry(0, 5000), false);
});

// a race on a virtual board, as race.ts binds it
function raced(b: ReturnType<typeof board>) {
  const eng = createRace({ type: 'race', laps: 50, minLap: 100, entries: [0, 1].map(lane => ({ lane, driverName: 'D' + lane })) }),
    st = { phase: 'ready' },
    open = (lane: number, own = false) => eng.calls.find((c: SF.RaceCall) => c.open && (c.own || !own) && eng.cars[c.car].lane === lane),
    r = Lanes.bind({
      links: () => [b.L],
      phase: () => st.phase,
      want: () => 'on',
      onCall: (lane: number) => ['running', 'paused'].includes(st.phase) && !!eng.call(lane, b.now(), { own: true }),
      calling: (lane: number) => !!open(lane),
      onBack: (lane: number) => {
        const c = open(lane, true);
        if (c) eng.resolveCall(c.id, 'resume', b.now(), { note: 'again' });
      }
    }),
    go = (phase: string) => {
      st.phase = phase;
      if (phase === 'running' && eng.status === 'ready') eng.start(b.now());
      r.sync();
    };
  return { eng, r, open, go };
}

test('a lane cut during the start lights, or before a race was resumed, is a call when racing begins', () => {
  const b = board(),
    x = raced(b);
  b.call(1); // (while the cars are put down)
  x.go('countdown');
  assert.equal(b.out('lanerelay', 1), 0, 'the start lights give it back');
  b.call(2);
  assert.equal(x.open(1), undefined, 'no call can be taken now');
  x.go('running');
  assert.equal(x.open(1)?.own, true, 'the Race Director sees it');
  assert.equal(b.out('lanerelay', 2), 1);
  x.eng.resolveCall(x.open(1)!.id, 'dismiss', b.now());
  x.r.sync();
  assert.equal(b.out('lanerelay', 2), 0, 'and can give it back');
  x.r.off();
  const c = board();
  c.call(1);
  const y = raced(c);
  y.go('paused');
  y.go('running');
  assert.equal(y.open(0)?.own, true, 'a race that is resumed');
  y.r.off();
});

test('relays on the board that are not saved yet work in a race too', () => {
  const b = board({ layout: M.layout(2, STEP4) });
  assert.deepEqual(Lanes.lanesOf(b.L), []);
  // (as the page does with Use this layout)
  const lay = M.layout(2, { ...STEP4, laneRelays: true });
  M.layoutCommands(lay).forEach((c: Uint8Array) => b.L.send(c));
  b.L.send(M.C.option('lanecall', 1));
  b.L.pins = lay;
  assert.deepEqual(b.L.layout, M.layout(2, STEP4), 'the saved layout is still the old one');
  const x = raced(b);
  x.go('running');
  b.call(1);
  x.eng.resolveCall(x.open(0)!.id, 'resume', b.now());
  x.r.sync();
  assert.equal(b.out('lanerelay', 1), 0);
  b.L.setConnected(false);
  assert.deepEqual(b.L.pins, {});
  x.r.off();
});

test('a lane that stopped itself holds no yellow flag up, and keeps its own power off while another call of that lane waits', () => {
  const b = board(),
    x = raced(b);
  x.go('running');
  b.call(1);
  x.eng.call(1, b.now());
  assert.equal(x.eng.flag, 'yellow');
  x.eng.resolveCall(x.open(1)!.id, 'resume', b.now(), { resume: true });
  assert.equal(x.eng.flag, '', 'the ordinary call is settled: racing resumes');
  assert.ok(x.open(0));
  x.eng.call(1, b.now());
  x.eng.resolveCall(x.open(0)!.id, 'resume', b.now(), { resume: true });
  assert.equal(x.eng.flag, 'yellow', 'settling the lane that stopped itself takes no flag in');
  x.r.sync();
  b.call(2); // (that lane has an ordinary call open: its relay still works)
  x.r.sync();
  assert.equal(b.out('lanerelay', 2), 1);
  x.eng.resolveCall(x.open(1)!.id, 'resume', b.now(), { resume: true });
  x.r.sync();
  assert.equal(b.out('lanerelay', 2), 0);
  assert.equal(x.eng.flag, '');
  x.r.off();
});

test('a short stop that leaves less than a lap of fuel: the time in the pits used none of it', () => {
  const r = createRace({
    type: 'race',
    laps: 50,
    endRule: 'all',
    minLap: 100,
    fuel: fuelConfig({ pitHold: 0.5 }, { tank: 4, perLap: 2, rate: 0.25, empty: 'warn', stutter: 'on' }),
    entries: [{ lane: 0, driverName: 'A' }]
  });
  r.start(0);
  r.cross(0, 10000);
  r.block(0, 20000);
  assert.equal(r.cars[0].fuel, 0);
  r.tick(26000);
  r.unblock(0, 26500);
  assert.ok(r.cars[0].fuel > 1.4 && r.cars[0].fuel < 1.6, String(r.cars[0].fuel));
  assert.equal(r.cars[0].outOfFuel, false);
  assert.equal(r.runsDry(0, 33000), false, '6.5 of the 7.5 seconds it can drive');
  assert.equal(r.runsDry(0, 34500), true);
});

test('the Light Board: a relay per lane next to the lamps, and it still counts as a light board', () => {
  assert.deepEqual(relayPins(LB.layout(1, 1, 'mega', 4)), ['D30', 'D31', 'D32', 'D33'], 'where the guide has them');
  for (const kind of ['mega', 'nano', 'uno'])
    for (let s = 0; s <= LB.maxStarts(kind); s++)
      for (let p = 0; p <= LB.maxPosts(s, kind); p++) {
        const max = LB.maxLanes(s, p, kind),
          lay = LB.layout(s, p, kind, max) as Lay;
        assert.equal(Object.keys(lay).length, s * 7 + p * 2 + max, `${kind} ${s} ${p} ${max}`);
        assert.ok(max === M.maxLanesOf(kind) || LB.layout(s, p, kind, max + 1) === null);
      }
  assert.equal(LB.maxLanes(1, 1, 'nano'), 8);
  const only = LB.layout(0, 0, 'nano', 2);
  assert.equal(LB.kindOf(only), 'lights');
  assert.deepEqual(LB.onlyLights(only), only);
  assert.deepEqual(LB.otherPins(only), []);
  assert.deepEqual(LB.layout(1, 1, 'nano'), LB.layout(1, 1, 'nano', 0), 'without relays as before');
});
