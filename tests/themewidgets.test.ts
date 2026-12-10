// (2026-12) The widget themes made their own: Night Race neon glass, Heritage the official programme, Endurance's clock, stints and tags, and
// Grand Prix TV's styling cues. The widgets they brought (Gap Line, Endurance Clock, Stint Timeline) work in every theme; the touches and the
// marks the themes read (the leader's row, the pit state, the class colour, the place-change flash, the stopwatch's seconds) are tested here.
const assert = require('assert/strict');
const W = require('../renderer/widgets'),
  P = require('../renderer/widgetpreview'),
  T = require('../renderer/timing'),
  WT = require('../renderer/widgetthemes');
let checks = 0;
const ok = (name: string, cond: unknown) => {
  assert.ok(cond, name);
  checks++;
  console.log('ok   ' + name);
};
const run = (type: string, opt: Record<string, unknown> = {}, setup: Record<string, unknown> | null = null) => {
  const base = W.newWidget(type, 0, 0, 0),
    w = { ...base, opt: { ...(base.opt || {}), ...opt } },
    S = P.state(w);
  if (setup) S.setup = { ...S.setup, ...setup };
  return T.content(w, S).html as string;
};
const keys = (type: string, theme: string, extra: Record<string, unknown> = {}) =>
  WT.extrasOf({ type, lane: 0, ...extra }, { widgetTheme: theme })
    .filter((x: { on: boolean }) => x.on)
    .map((x: { key: string }) => x.key);

// ---- the new widgets, in the right folders
ok('Gap Line, Endurance Clock and Stint Timeline are widgets for the whole race', ['gapline', 'enduroclock', 'stints'].every(t => W.def(t) && !W.def(t).perLane));
ok('...in Position and Progress, Race, Team and Swaps', W.def('gapline').group === 'Position and Progress' && W.def('enduroclock').group === 'Race' && W.def('stints').group === 'Team and Swaps');

// ---- the Gap Line
const gl = run('gapline');
ok('the Gap Line places every car on the line, the leader first and marked', /^<span class="gpl"><i class="gpl-line"><\/i><span class="gpl-d gpl-lead" style="left:3%/.test(gl) && (gl.match(/class="gpl-d/g) || []).length === 8);
ok('...two cars close together are a battle, with their gap', /class="gpl-b"[^>]*><small>\d+\.\d{3}<\/small>/.test(gl));
ok('...no battles when the setting is 0', !/gpl-b/.test(run('gapline', { battle: 0 })));
ok('...the names can be codes', /<b>[A-Z0-9]{1,3}<\/b>/.test(run('gapline', { code: true })));

// ---- the Endurance Clock
ok('the Endurance Clock of a race of three hours: HOUR n OF 3, the time left and the day-to-night bar', /<b>HOUR 1<\/b><small>OF 3<\/small>.*Time left.*[23]:\d\d:\d\d.*enc-bar/.test(run('enduroclock', {}, { sessionType: 'race', raceBy: 'time', duration: 180 })));
ok('...an hour or less: the minute', /<b>MINUTE \d+<\/b><small>OF 60<\/small>/.test(run('enduroclock', {}, { sessionType: 'race', raceBy: 'time', duration: 60 })));
ok('...without the bar when it is switched off', !/enc-bar/.test(run('enduroclock', { daynight: false }, { sessionType: 'race', raceBy: 'time', duration: 180 })));
ok('...a race over laps: the lap of the race', /<b>LAP \d+<\/b><small>OF \d+<\/small>/.test(run('enduroclock', {}, { sessionType: 'race', raceBy: 'laps', laps: 40 })));

// ---- the Stint Timeline
const st = run('stints');
ok('the Stint Timeline shows each team, the driver at the wheel marked, and who is next', /class="stl-team">Team /.test(st) && /stl-now/.test(st) && /Next: /.test(st));
ok('...without who is next when that is switched off', !/Next: /.test(run('stints', { next: false })));

// ---- the touches of the themes
ok('Night Race (neon glass): tubes, neon ring, glow on a position', keys('position', 'nightrace').join() === 'tubes,ring,glow');
ok('Heritage: the printed sheet and the typewriter figures on every widget, the pennant on the race info, the stopwatch, the enamel lights', keys('lastlap', 'heritage').join() === 'frame,sheet,typewriter' && keys('info', 'heritage').includes('pennant') && keys('clock', 'heritage').includes('stopwatch') && keys('lights', 'heritage').includes('enamel'));
ok('Endurance: the pit tags on a name; the door-number plate is off to begin with', keys('name', 'endurance').join() === 'italic,plate,tags' && keys('name', 'endurance', { themeExtras: { door: true } }).includes('door'));
ok('...the class band on the position', keys('position', 'endurance').includes('classband'));
ok('Grand Prix TV: the logo tile, the banner wipe, the place flash and the glass blur', keys('logo', 'grandprix').includes('logo') && keys('rcbanner', 'grandprix').includes('wipe') && ['flash', 'blur'].every(k => keys('gap', 'grandprix').includes(k)));

// ---- what decorate marks for the themes
const el = () => {
  const data: Record<string, string> = {},
    style: Record<string, string> = {};
  return { dataset: data, classList: { contains: (c: string) => c === 'wt' }, style: { setProperty: (k: string, v: string) => (style[k] = v) }, _style: style };
};
const leader = { laps: [1, 2], blockAt: null, outlap: false, classColor: '#d8a21a' },
  pitted = { laps: [1], blockAt: 1000, outlap: false },
  outlap = { laps: [1], blockAt: null, outlap: true };
const cars = [leader, pitted, outlap];
const S = { carByLane: (l: number) => cars[l] || null, rowOf: (c: unknown) => ({ pos: cars.indexOf(c as never) + 1 }) };
const a = el(),
  b = el(),
  c = el(),
  clock = el();
WT.decorate(
  [
    { w: { type: 'name', lane: 0 }, el: a, val: { textContent: 'Sven' } },
    { w: { type: 'name', lane: 1 }, el: b, val: { textContent: 'Kim' } },
    { w: { type: 'name', lane: 2 }, el: c, val: { textContent: 'Lisa' } },
    { w: { type: 'clock', lane: null }, el: clock, val: { textContent: '02:32.5' } }
  ],
  S
);
ok("the leader's row is marked on every widget of its lane", a.dataset.wtLeadrow === '1' && !b.dataset.wtLeadrow);
ok('...the pit state: in the pits, on the out lap', b.dataset.wtPit === 'in' && c.dataset.wtPit === 'out' && !a.dataset.wtPit);
ok('...the class colour of the car (Multi-Class)', a.dataset.wtClass === '1' && a._style['--wt-class'] === '#d8a21a' && !b.dataset.wtClass);
ok("...the clock's seconds, for the stopwatch hand", clock.dataset.wtSec === '32' && clock._style['--wt-sec'] === '32');
// the place-change flash: a car that gains a place when it crosses the line flashes up, the one it passed flashes down
const p1 = { laps: [1] },
  p2 = { laps: [1] };
let order = [p1, p2];
const S2 = { carByLane: (l: number) => [p1, p2][l], rowOf: (x: unknown) => ({ pos: order.indexOf(x as never) + 1 }) };
const e1 = el(),
  e2 = el();
const nodes = [
  { w: { type: 'position', lane: 0 }, el: e1, val: { textContent: '1' } },
  { w: { type: 'position', lane: 1 }, el: e2, val: { textContent: '2' } }
];
WT.decorate(nodes, S2);
ok('no flash before anything changed', !e1.dataset.wtFlash && !e2.dataset.wtFlash);
p2.laps.push(2); // (only the car that passes crosses the line: the car it passed flashes at once too)
order = [p2, p1];
WT.decorate(nodes, S2);
ok('...a place gained flashes up, a place lost flashes down', e2.dataset.wtFlash === 'up' && e1.dataset.wtFlash === 'down');

console.log(`THEME WIDGETS PASSED: ${checks} checks`);
