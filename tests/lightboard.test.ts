'use strict';
// 2026-12: the Light Board (renderer/lightboard.ts), a second SlotForge board for the race lights only: the pins of a choice, telling it apart from a timing
// board of the same type, and what its lamps show next to any timing hardware, with virtual boards on both sides.
const test = require('node:test'),
  assert = require('node:assert/strict');
const M = require('../renderer/megalink.js'),
  Sim = require('../renderer/megasim.js'),
  Race = require('../renderer/megarace.js'),
  LB = require('../renderer/lightboard.js'),
  HomeStats = require('../renderer/homestats.js'),
  RaceCheck = require('../renderer/racecheck.js'),
  HwDetect = require('../renderer/hwdetect.js');

type Lay = Record<string, { role: string; arg: number; flags: number }>;
const count = (lay: Lay, role: string) => Object.values(lay).filter(p => p.role === role).length;

test('the pins of a choice: the guide’s pins first, every output once, and never a pin that takes no lamp', () => {
  const one = LB.layout(1, 1, 'nano') as Lay;
  assert.equal(one.D4.role, 'greens');
  assert.deepEqual([one.D10.role, one.D10.arg], ['red', 5]);
  assert.deepEqual([one.D11.role, one.D12.role], ['flagred', 'flagyellow']);
  for (const board of ['nano', 'uno', 'mega'])
    for (let s = 0; s <= LB.maxStarts(board); s++)
      for (let p = 0; p <= LB.maxPosts(s, board); p++) {
        const lay = LB.layout(s, p, board) as Lay;
        assert.equal(Object.keys(lay).length, s * 7 + p * 2, `${board} ${s} ${p}`);
        assert.deepEqual(M.cleanLayout(lay, board), lay); // (the sketch takes them all: pins of this board, no serial pin, not D13)
        assert.equal(count(lay, 'greens'), s);
        assert.equal(count(lay, 'flagred'), p);
        assert.equal(LB.kindOf(lay), s + p ? 'lights' : 'blank');
      }
  assert.equal(LB.maxPosts(2, 'uno'), 1);
  assert.equal(LB.layout(2, 2, 'uno'), null);
  assert.equal(LB.layout(4, 8, 'mega') !== null, true);
});

test('what a board is for, by its pins', () => {
  assert.equal(LB.kindOf(M.layout(2, { startLight: true, flags: true }, 'nano')), 'timing');
  assert.equal(LB.kindOf({}), 'blank');
  assert.deepEqual(LB.otherPins(M.layout(1, { flags: true }, 'nano')), ['A0']);
});

// ---- two boards of the same type ----
const port = (name: string, vid = 0x2341, pid = 0x43) => ({ name, getInfo: () => ({ usbVendorId: vid, usbProductId: pid }) });
const DEV = { vid: 0x2341, pid: 0x43 };
function finder(kinds: Record<string, string | null>, used: { lights?: unknown; timing?: unknown[]; sketch?: boolean } = {}) {
  const asked: string[] = [];
  const F = LB.createFinder({
    probe: async (p: { name: string }) => {
      asked.push(p.name);
      return kinds[p.name];
    },
    inUse: () => ({ lights: used.lights || null, timing: used.timing || [] }),
    sketch: () => !!used.sketch
  });
  return { F, asked };
}

test('two boards with the same USB numbers: each side gets its own, whichever is listed first, and each is asked once', async () => {
  for (const order of [['t', 'l'], ['l', 't']]) {
    const ports = order.map(n => port(n)),
      { F, asked } = finder({ t: 'timing', l: 'lights' });
    const [a, b] = await Promise.all([F.pick('timing', ports, DEV, DEV), F.pick('lights', ports, DEV, DEV)]); // (at the same moment, as when the app starts)
    assert.deepEqual([a.name, b.name], ['t', 'l']);
    await F.pick('timing', ports, DEV, DEV);
    assert.equal(asked.length, new Set(asked).size);
  }
});
test('only one of the two is plugged in: the other side takes nothing', async () => {
  assert.equal(await finder({ l: 'lights' }).F.pick('timing', [port('l')], DEV, DEV), null);
  assert.equal(await finder({ t: 'timing' }).F.pick('lights', [port('t')], DEV, DEV), null);
});
test('different USB numbers, or no light board: nothing is asked', async () => {
  const { F, asked } = finder({});
  assert.equal((await F.pick('timing', [port('x', 1, 2), port('t')], DEV, { vid: 1, pid: 2 })).name, 't');
  assert.equal((await F.pick('timing', [port('t'), port('u')], DEV, null)).name, 't');
  assert.equal((await F.pick('lights', [port('l', 1, 2), port('t')], { vid: 1, pid: 2 }, DEV)).name, 'l');
  assert.deepEqual(asked, []);
});
test('a cable put back while the other board is connected: not asked, and never the port that is open', async () => {
  const t = port('t'),
    l = port('l'),
    { F, asked } = finder({}, { timing: [t] });
  assert.equal(await F.pick('lights', [t, l], DEV, DEV), l);
  assert.equal(await F.pick('lights', [t], DEV, DEV), null);
  assert.deepEqual(asked, []);
});
test('timing hardware of another make with the same USB chip, a board not saved yet, and a port that does not open', async () => {
  assert.equal((await finder({ l: 'lights', x: 'other' }).F.pick('timing', [port('l'), port('x')], DEV, DEV)).name, 'x');
  assert.equal((await finder({ n: 'blank', t: 'timing' }).F.pick('lights', [port('n'), port('t')], DEV, DEV)).name, 'n');
  assert.equal(await finder({ n: 'blank' }).F.pick('lights', [port('n')], DEV, DEV), null); // (it may be the timing board: not guessed)
  assert.equal(await finder({ n: null }).F.pick('lights', [port('n')], DEV, DEV), null);
  const { F } = finder({});
  const p = port('p');
  F.claim(p, 'lights');
  assert.equal(await F.pick('timing', [p], DEV, DEV), null);
  assert.equal(await F.pick('lights', [p], DEV, DEV), p);
});

test('a board that did not answer is asked again, and a silent or blank one is not taken as the timing board', async () => {
  const kinds: Record<string, string | null> = { l: 'other', t: 'timing' },
    ports = [port('l'), port('t')],
    { F } = finder(kinds, { sketch: true });
  assert.equal(await F.pick('lights', ports, DEV, DEV), null); // (a slow start)
  kinds.l = 'lights';
  assert.equal((await F.pick('lights', ports, DEV, DEV)).name, 'l');
  assert.equal(await finder({ l: 'other' }, { sketch: true }).F.pick('timing', [port('l')], DEV, DEV), null);
  assert.equal(await finder({ l: 'blank' }).F.pick('timing', [port('l')], DEV, DEV), null);
  assert.equal((await finder({ x: 'other' }).F.pick('timing', [port('x')], DEV, DEV)).name, 'x'); // (a Trackmate with the same USB chip never answers)
  assert.equal((await finder({ l: 'lights', n: 'blank' }, { sketch: true }).F.pick('timing', [port('n'), port('l')], DEV, DEV)).name, 'n');
});

// ---- the lamps ----
// a virtual board on a link, driven by hand
function rig(layout: Lay, o: { version?: string } = {}) {
  let t = 1000;
  const sim = Sim.createSim({ now: () => t, cars: [], layout, board: 'nano', version: o.version }),
    link = M.createLink({ now: () => t });
  // (the bytes go round after each other, as on a cable: an answer never arrives in the middle of a command)
  const cable: (() => void)[] = [];
  let busy = false;
  const post = (f: () => void) => {
    cable.push(f);
    if (busy) return;
    busy = true;
    while (cable.length) cable.shift()!();
    busy = false;
  };
  sim.onData((b: Uint8Array) => post(() => link.feed(b)));
  link.setSender((b: Uint8Array) => post(() => sim.write(b)));
  link.setConnected(true);
  sim.start();
  return { sim, link, step: (ms: number) => ((t += ms), sim.tick()) };
}
const LAMPS = LB.layout(1, 1, 'nano') as Lay;

test('the lamps follow the race: countdown, green, yellow, red flag, a pause, the finish, and off when it is left', () => {
  const b = rig(LAMPS),
    d = LB.createDriver({ link: b.link }),
    race = { phase: 'ready', lights: 0, flag: '', power: true };
  const bound = LB.bindRace(d, { phase: () => race.phase, lights: () => race.lights, flag: () => race.flag, power: () => race.power });
  const at = (patch: Partial<typeof race>) => {
    Object.assign(race, patch);
    bound.sync();
    return b.sim.state().lights;
  };
  assert.equal(at({}), '0');
  assert.equal(at({ phase: 'countdown', lights: 3 }), '3');
  assert.deepEqual([b.sim.outputs.D8, b.sim.outputs.D9], [1, 0]); // (the third red on, the fourth not)
  assert.equal(at({ lights: 0 }), '0');
  assert.equal(at({ phase: 'running' }), 'G');
  assert.equal(at({ flag: 'yellow' }), 'Y');
  assert.equal(b.sim.outputs.D12, 1);
  assert.equal(at({ phase: 'paused', flag: 'red' }), 'S');
  assert.equal(d.shown(), 'R'); // (as the red flag, so its flag lights may flash)
  assert.equal(at({ phase: 'running', flag: '', power: false }), 'S'); // (the track power switched off while racing: not green)
  assert.equal(at({ power: true }), 'G');
  assert.equal(at({ phase: 'review' }), 'S');
  bound.off();
  assert.equal(b.sim.state().lights, '0');
});
test('a call or the yellow button on the timing board shows on the light board at once, before Timing answers', () => {
  const timing = rig(M.layout(2, { central: true, yellow: true }, 'nano')),
    b = rig(LAMPS),
    d = LB.createDriver({ link: b.link, timing: () => timing.link });
  timing.link.on((e: { type: string }) => e.type === 'state' && d.apply());
  timing.sim.press('D2', 0); // (no race: the lamps stay off, whatever is pressed)
  assert.equal(timing.sim.state().lights, 'S');
  assert.equal(b.sim.state().lights, '0');
  timing.sim.press('D2', 1);
  timing.link.send(M.C.resume());
  d.race(true);
  timing.link.send(M.C.lights('G'));
  timing.link.send(M.C.power(true));
  d.set('G');
  assert.equal(b.sim.state().lights, 'G');
  timing.sim.press('D3', 0); // the yellow button
  assert.equal(b.sim.state().lights, 'Y');
  timing.sim.press('D3', 1);
  assert.equal(b.sim.state().lights, 'G');
  timing.sim.press('D2', 0); // the central call
  assert.equal(b.sim.state().lights, 'S');
  assert.equal(d.shown(), 'R');
  timing.sim.press('D2', 1);
  timing.link.send(M.C.resume());
  timing.link.send(M.C.lights('G'));
  assert.equal(b.sim.state().lights, 'G');
  timing.link.setConnected(false); // (the timing board is gone: the race says what the lamps show)
  d.set('S');
  assert.equal(b.sim.state().lights, 'S');
});
test('the light board starts again, or did not hear Timing: it is told again what to show', () => {
  const b = rig(LAMPS),
    d = LB.createDriver({ link: b.link });
  d.set('G');
  b.sim.start();
  assert.equal(b.sim.state().lights, 'G');
  b.link.send(M.C.keepalive());
  b.step(3500);
  assert.equal(b.sim.state().lights, 'S'); // (no keep-alive for three seconds: red)
  b.link.send(M.C.keepalive());
  assert.equal(b.sim.state().lights, 'G');
  // connected only now, in the middle of a race
  b.link.setConnected(false);
  d.set('Y');
  b.link.setConnected(true);
  b.sim.start();
  assert.equal(b.sim.state().lights, 'Y');
});
test('an older sketch gets red for a red flag; a state tried on the page goes when the race takes over', () => {
  const b = rig(LAMPS, { version: '1.1.0' }),
    d = LB.createDriver({ link: b.link });
  d.set('R');
  assert.equal(d.shown(), 'S');
  d.test('A');
  assert.equal(b.sim.state().lights, 'A');
  LB.bindRace(d, { phase: () => 'running', lights: () => 0, flag: () => '' });
  assert.equal(b.sim.state().lights, 'G');
});
test('a light board next to a timing board shows what the timing board shows, all through a race', () => {
  const timing = rig(M.layout(2, { central: true, yellow: true, startLight: true, flags: true }, 'nano')),
    b = rig(LAMPS),
    d = LB.createDriver({ link: b.link, timing: () => timing.link }),
    live = { phase: 'ready', lights: 0, flag: '' };
  timing.link.on((e: { type: string }) => e.type === 'state' && d.apply());
  const same = { phase: () => live.phase, lights: () => live.lights, flag: () => live.flag };
  const mega = Race.bind({ ...same, link: timing.link, cars: () => [], crossCar() {}, actions: { yellow() {}, red() {} }, trackcall() {}, followPower: true, setup: {}, keepalive: false }),
    bound = LB.bindRace(d, { ...same, power: () => mega.powerWanted() });
  const steps = [{ phase: 'countdown', lights: 1 }, { lights: 5 }, { lights: 0 }, { phase: 'running' }, { flag: 'yellow' }, { flag: '' }, { phase: 'paused', flag: 'red' }, { phase: 'countdown', flag: 'red', lights: 2 }, { phase: 'running', flag: '', lights: 0 }, { phase: 'finished' }, { phase: 'review' }];
  for (const s of steps) {
    Object.assign(live, s);
    mega.sync();
    bound.sync();
    assert.equal(b.sim.state().lights, timing.sim.state().lights, JSON.stringify(live));
  }
  mega.off();
  bound.off();
});

// ---- the words around it ----
test('the status lights: amber when it is set up and away, nothing without one', () => {
  const chips = (lightBoard?: string) => HomeStats.chips({ hardware: 'trackmate', trackmate: true, lightBoard });
  assert.equal(chips().some((c: { key: string }) => c.key === 'lights'), false);
  const item = (s: string) =>
    RaceCheck.build({ hasSetup: true, chips: chips(s) })
      .sections.find((x: { key: string }) => x.key === 'timing')
      .items.find((x: { title: string }) => /light board/i.test(x.title));
  assert.deepEqual([item('warn').level, item('warn').fix.go], ['warn', 'lights']);
  assert.equal(item('on').level, 'ok');
});
test('the light board that is plugged in is no question on Home; a new device can be answered as one', () => {
  const info = { usbVendorId: 0x2341, usbProductId: 0x43 };
  assert.equal(HwDetect.decide({ lbDevice: DEV }, info, { chosen: 'trackmate' }).action, 'none');
  assert.equal(HwDetect.decide({ lbDevice: DEV, mgDevice: DEV }, info, { chosen: 'trackmate' }).action, 'none');
  assert.equal(HwDetect.decide({ lbDevice: DEV, mgDevice: DEV }, info, { chosen: 'mega' }).action, 'connect'); // (which of the two it is: Hardware.timingPort)
  // (the light board is connected on another port: this one is a new device, so it is asked about)
  assert.equal(HwDetect.decide({ lbDevice: DEV }, info, { chosen: 'trackmate', lightsOther: true }).action, 'ask');
  assert.match(HwDetect.homeHtml([{ key: 'k', info, action: 'ask', hw: 'mega' }]), /data-detect-use="lights"/);
});
