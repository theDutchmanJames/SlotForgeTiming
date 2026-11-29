'use strict';
// The small quality-of-life batch of 2.5.2 (docs/qol-2026-11-26.md: A1–A6, B1, C1, C2, D1; B2 and B3, Draw lanes and Clear all, were taken out again).
const test = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm');
const { code, has } = require('./source.cjs');

test('A1: the computer stays awake while a race is on, and is let go when the race is left', () => {
  const main = code('main.js'),
    race = code('renderer/race.js');
  assert(has(main, "awakeId = powerSaveBlocker.start('prevent-display-sleep');"));
  assert(has(main, 'if (awakeId !== null && powerSaveBlocker.isStarted(awakeId)) powerSaveBlocker.stop(awakeId);'));
  assert(has(main, "wc.on('render-process-gone', off);") && has(main, "wc.on('did-start-navigation', nav);"), 'a reload or a crash of the window lets go too');
  assert(has(code('preload.js'), "raceAwake: on => call('race:awake', !!on),"));
  assert(has(race, "const awake = ['countdown', 'running', 'paused', 'between', 'review'].includes(live.phase) || !!live.saving || !!live.rescue;"), 'also while the results are saved, or wait for Retry');
  assert(has(race, 'if (live.awake && api.raceAwake) api.raceAwake(false).catch(() => {});'), 'leaving the race lets the computer sleep again');
});

test('A2: a lap counted by hand can be taken back with Ctrl + Shift + the lane number, and the next lap is timed from the crossing before', () => {
  const E = require('../renderer/engine.js'),
    r = E.createRace({ type: 'race', laps: 30, entries: [{ lane: 0 }] });
  r.start(0);
  r.cross(0, 100);
  r.cross(0, 5100); // a real lap of 5 s
  r.cross(0, 6000); // a lap counted by hand by mistake
  const c = r.cars[0],
    gone = c.laps[1];
  assert.equal(r.removeLap(0, 1, true), true);
  c.last -= gone; // (what undoHandLap does)
  r.cross(0, 10100);
  assert.equal(c.laps.length, 2);
  assert.equal(Math.round(c.laps[1]), 5000, 'the next real lap is a whole lap, not the part after the mistake');
  const race = code('renderer/race.js');
  assert(has(race, '(ev.shiftKey ? undoHandLap : actions.call)(l);'));
  assert(has(race, 'function raceButtonsAndKeys({ actions, crossLane, lanes, layout, togglePit, ui, update, undoHandLap }) {') && has(race, 'raceButtonsAndKeys({ actions, crossLane, lanes, layout, togglePit, ui, update, undoHandLap });'), 'the key handler gets it (it lives in another function)');
  assert(has(race, 'if (!c || c.done || h.n !== c.laps.length - 1) {'), 'only the latest lap of a car that is still racing');
});

test('A3: Undo DNF in the review classifies the car by its laps again, and can be done again', () => {
  const E = require('../renderer/engine.js'),
    Review = require('../renderer/review.js');
  const r = E.createRace({ type: 'race', laps: 3, endRule: 'all', entries: [{ lane: 0 }, { lane: 1 }] });
  r.start(0);
  r.cross(0, 100);
  r.cross(1, 100);
  r.cross(1, 5000);
  r.cross(1, 9000);
  r.retire(1, 9500);
  r.cross(0, 10000);
  r.cross(0, 14000);
  r.cross(0, 18000);
  assert.equal(r.status, 'finished');
  assert.equal(r.standings().find(x => x.car.lane === 1).pos, 2, 'the DNF car is behind');
  const changes = [];
  Review.record(r, { op: 'undnf', car: 1 }, changes);
  assert.equal(r.cars[1].retired, false);
  assert.equal(r.cars[1].retiredBy, '');
  assert.equal(changes.length, 1);
  Review.undo(r, changes);
  assert.equal(r.cars[1].retiredBy, 'director', 'Undo gives the DNF back');
  assert.equal(r.setDnf(0, false), false, 'a car that was not retired by the Race Director is left alone');
  assert.equal(r.setDnf(0, true), false, 'and a DNF is not made in the check for a car that raced on (a phone cannot either)');
  assert.equal(r.cars[1].retiredAt !== null, true, 'the time of the DNF is back with it');
  assert.equal(require('../server.js').cleanCommand({ type: 'review', op: 'undnf', car: 1 }).op, 'undnf', 'the phone may send it');
});

test('A4–A6: the race in the phone header, a quick reconnect, Saving the results…', () => {
  const view = code('renderer/liveview.js'),
    web = code('renderer/webapi.js');
  assert(has(view, 'function controlTitle(d) {'));
  assert(has(view, "isControl(page) ? controlTitle(d) : V.stat().title,"));
  assert(has(web, 'liveReconnect: () => reconnectNow(true),'));
  assert(has(web, "window.addEventListener('online', () => {"));
  assert(has(view, 'el.onclick = () => api.liveReconnect();'));
  assert(has(code('renderer/race.js'), "ui('msg').textContent = 'Saving the results…';"));
});

test('B1, C1: greyed-out drivers and cars, a deleted layout or system in the race check', () => {
  const L = code('renderer/landing.js');
  // optionsOf, run on its own: a car on another lane is grey and cannot be picked twice
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'renderer', 'landing.js'), 'utf8'),
    start = src.indexOf('const optionsOf = '),
    end = src.indexOf('\n\n', start);
  const ctx = { esc: x => String(x), titleOf: (e, i) => i.name };
  vm.createContext(ctx);
  vm.runInContext(src.slice(start, end) + ';this.o=optionsOf;', ctx);
  const html = ctx.o('slotcars', [{ id: 'a', name: 'Audi' }, { id: 'b', name: 'BMW' }], 'a', '(choose)', new Map([['b', 'on lane 2']]));
  assert(/value="b" disabled>BMW · on lane 2</.test(html), html);
  assert(/value="a" selected>Audi</.test(html), 'the row\'s own choice stays');
  assert(has(L, "if (display || (key === 'driverId' && withTeam) || (key === 'carId' && seats)) return null;"), 'team races and Swap Seats keep their rules, the second screen draws no lists');
  assert(!has(L, 'drawlanes') && !has(L, 'clearlanes') && !has(L, 'hs-tools'), 'Draw lanes and Clear all are gone again (they broke up the Start a race card)');
  const RC = require('../renderer/racecheck.js');
  const items = RC.build({ hasSetup: true, entries: 2, lanes: 2, missing: ['Its Fuel system was deleted: the race runs without it.'] }).sections.find(x => x.key === 'race').items;
  const warn = items.find(x => x.title === 'About the race setup');
  assert(warn && warn.level === 'warn' && /Fuel system was deleted/.test(warn.sub));
  assert(has(L, "missing.push('Its layout has no Followed widgets"), 'C1');
});

test('C2: in a choice dialog the arrow keys move the choice and Enter answers', () => {
  const D = code('renderer/dialogs.js');
  assert(has(D, "const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];"));
  assert(has(D, "} else if (ev.key === 'Enter') {"));
});

test('D1: the Record Book says when it read its data, and Refresh reads it again', () => {
  const R = code('renderer/database/recordbookview.js');
  assert(has(R, 'Data as of ${esc(rbAsOf())}'));
  assert(has(R, 'rbCache = null; // (2.5.2: read again now)'));
});

test('Record Book: the three fastest drivers of a track by their personal best, next to the records', () => {
  const RB = require('../renderer/recordbook.js');
  const l = (id, t, d, ms, date) => ({ id, trackId: t, driverId: d, time: ms, date });
  const pb = [l('a', 't1', 'd1', 6700, '2026-11-01'), l('b', 't1', 'd2', 6574, '2026-11-07'), l('c', 't2', 'd3', 3900, ''), l('d', 't1', 'd3', 6700, '2026-10-01'), l('e', 't1', 'd4', 6900, ''), l('f', 't1', '', 6000, ''), l('g', 't1', 'shared:["pc2",""]', 6100, '')];
  assert.deepEqual(RB.topBests(pb, 't1').map(x => x.id), ['b', 'd', 'a'], 'fastest first, the earlier lap first on a tie, only three, never a Guest (also not one of another computer)');
  assert.deepEqual(RB.topBests(pb, 't2').map(x => x.id), ['c'], 'a track with one driver shows one');
  assert.deepEqual(RB.topBests(null, 't1'), []);
  const V = code('renderer/database/recordbookview.js');
  assert(has(V, "const topTrack = (f.track && recs.find(r => r.track.id === f.track)) || shownRecs[0] || null,"), 'the track of the Track filter, else the first record card');
  assert(has(V, "'equals the record'"), 'a lap as fast as the record does not say +0.000');
  assert(has(V, "topsHtml && shownRecs.length <= 2 ? ' side' : ''"), 'beside one or two record cards, under more (the records keep the whole width)');
  assert(has(V, '<button type="button" class="rb-top3" data-rb-driver="${esc(l.driverId)}"'), 'a card opens the driver');
});

test('Home: Start a race sits halfway over the cover photo (its rule no longer waits for the old update notice, gone in 2.5.0)', () => {
  const css = code('renderer/styles.css'),
    home = code('renderer/landing.js');
  assert(has(css, '.hm-hero+#hm-detect[hidden]+#hmc-start{margin-top:-62px}'));
  assert.equal(css.split('.hm-hero:has(+#hm-detect[hidden]+#hmc-start)').length - 1, 3, 'the band and the logo make room by the same rule');
  assert(has(home, "${display ? '' : customHtml() + resumeHtml}"), 'the second screen has nothing between the photo and the card');
  assert(!has(css, '#hm-update'), 'no rule waits for an element Home no longer has');
  assert(has(home, '<div id="hm-detect" hidden></div>') && !has(home, 'id="hm-update"'));
});

test('Head to head counts the podiums of each in the races together, and the run of races in a row one finished ahead, the latest first', () => {
  const H = require('../renderer/homestats.js');
  const race = (date, order) => ({ sessionType: 'race', date, standings: order.map(([id, pos]) => ({ driverId: id, pos, best: 6600 + pos })) });
  const r = H.headToHead({ sessions: [race('2026-11-07', [['a', 1], ['b', 2]]), race('2026-10-30', [['c', 1], ['a', 2], ['x', 3], ['b', 4]]), race('2026-10-20', [['b', 1], ['a', 2]]), race('2026-10-10', [['a', 1], ['b', 2]])], driverIds: ['a', 'b'], driverName: x => x });
  assert.deepEqual(r.wins, [[0, 3], [1, 0]]);
  assert.deepEqual(r.podiums, [[0, 4], [3, 0]], 'a 4th place is no podium');
  assert.deepEqual(r.run, [[0, 2], [0, 0]], 'the run ends at the first race the other was ahead');
});

test('Personal bests on the grid give the car and the day of the lap, also from the shared library', () => {
  const H = require('../renderer/homestats.js');
  const laps = [{ sessionType: 'race', trackId: 't', driverId: 'a', carId: 'c1', time: 6600, date: '2026-11-01' }, { trackId: 't', driverId: 'a', carId: 'c2', time: 6574, date: '2026-11-07' }];
  const g = H.gridBests({ laps, trackId: 't', grid: [{ driverId: 'a', color: '#f00' }], driverName: () => 'A', carName: id => ({ c2: 'Audi' })[id] });
  assert.equal(g[0].time, 6574);
  assert.equal(g[0].car, 'Audi');
  assert.equal(g[0].date, '2026-11-07');
  const R = code('shared-library-reads.js');
  assert(has(R, "car: (r && r.carName) || '',") && has(R, "date: (r && (r.startedAt || r.savedAt)) || ''"));
});

test('Timing Screen in a light theme: the columns fade into white, with dark text', () => {
  const css = code('renderer/styles.css');
  assert(has(css, "html[data-header-brand-ink='dark'] .hm-grid .hm-cell>.card.hm-ts{color:var(--ink);--tsm:color-mix(in srgb,var(--muted) 70%,var(--ink));"));
  assert(has(css, 'linear-gradient(180deg,color-mix(in srgb,var(--a) 24%,var(--panel)),var(--panel) 74%)'));
  assert(has(code('renderer/themeui.js'), "root.dataset.headerBrandInk = custom"), 'the page says when its panels are light');
});
