const assert = require('assert/strict');
const test = require('node:test');
require('../renderer/frame');
const WT = require('../renderer/widgetthemes');
const WV = require('../renderer/widgetview');
require('../renderer/widgets');

/** a mounted widget as decorate() reads it: its widget, element and value element (a stand-in for the DOM) */
interface ThemeNode {
  w: { type: string; lane?: number | null };
  el: { classList: { contains(c: string): boolean }; dataset: Record<string, string | undefined> };
  val: { textContent: string };
}
const node = (type: string, text: string, themed = true): ThemeNode => ({
  w: { type },
  el: { classList: { contains: (c: string) => themed && c === 'wt' }, dataset: {} },
  val: { textContent: text }
});

test('a widget takes its own theme, else the layout theme; Classic on a themed layout is a choice of its own', () => {
  assert.equal(WT.of({}, {}), '');
  assert.equal(WT.of({}, { widgetTheme: 'endurance' }), 'endurance');
  assert.equal(WT.of({ theme: 'heritage' }, { widgetTheme: 'endurance' }), 'heritage');
  assert.equal(WT.of({ theme: 'classic' }, { widgetTheme: 'nightrace' }), '');
  assert.equal(WT.of({ theme: '<script>' }, { widgetTheme: 'nightrace' }), 'nightrace', 'an unknown theme follows the layout');
  assert.equal(WT.layoutTheme({ widgetTheme: 'disco' }), '', 'an unknown layout theme is Classic');
  assert.deepEqual(
    WT.THEMES.map((t: string[]) => t[0]),
    ['', 'endurance', 'nightrace', 'heritage']
  );
});

test('a themed widget has its class, kind, lane and lane colour; a Classic one has nothing extra', () => {
  const l = { widgetTheme: 'endurance', laneColors: [{ bg: '#123456' }] };
  const name = { type: 'name', lane: 0 },
    clock = { type: 'clock', lane: null };
  assert.equal(WT.classOf(name, l), ' wt wt-endurance');
  assert.equal(WT.attrText(name, l), ' data-wt-k="name" data-wt-lane="1"');
  assert.equal(WT.styleText(name, l), ';--lanec:#123456;');
  assert.equal(WT.attrText(clock, l), ' data-wt-k="clock"');
  assert.equal(WT.styleText(clock, l), '');
  assert.equal(WT.classOf(name, {}), '');
  assert.equal(WT.attrText(name, {}), '');
  assert.match(
    WT.styleText({ type: 'name', lane: 2 }, { widgetTheme: 'heritage' }),
    /^;--lanec:#[0-9a-f]{6};$/i,
    'a lane without its own colour gets the standard one'
  );
});

test('the widget HTML of WidgetView carries the theme', () => {
  const l = { name: 'L', ratioW: 16, ratioH: 9, widgets: [], widgetTheme: 'nightrace' };
  const html = WV.html({ id: 'a', type: 'name', lane: 1, x: 0, y: 0, w: 100, h: 40 }, l, 'Kim');
  assert.match(html, /class="lw[^"]* wt wt-nightrace/);
  assert.match(html, /data-wt-k="name" data-wt-lane="2"/);
  assert.match(html, /--lanec:#[0-9a-f]{6};/i);
  assert.doesNotMatch(
    WV.html({ id: 'b', type: 'name', lane: 1, x: 0, y: 0, w: 100, h: 40 }, { ...l, widgetTheme: '' }, 'Kim'),
    /wt-|data-wt/
  );
  // a lane stripe ends its style without a ; the theme's lane colour must still be a declaration of its own
  const striped = WV.html(
    { id: 'c', type: 'name', lane: 0, x: 0, y: 0, w: 100, h: 40 },
    { ...l, laneColorStyle: 'side', laneColors: [{ bg: '#ff0000' }] },
    'Kim'
  );
  const style = /style="([^"]*)"/.exec(striped)![1];
  assert.match(style, /(^|;)--lanec:#[0-9a-f]{6};/i, style);
  assert.match(style, /--lane-size:[\d.]+cqw;/, 'the stripe is there and ends before the lane colour');
  assert.doesNotMatch(style, /cqw--lanec/);
  assert.doesNotMatch(
    WV.html({ id: 'd', type: 'name', lane: 0, x: 0, y: 0, w: 100, h: 40 }, l, 'Kim', { row: true }),
    /wt-|data-wt/,
    'a row cell is not themed'
  );
});

test('after a paint the leader and the fastest Best lap are marked', () => {
  const nodes = [
    node('position', '1'),
    node('position', '2'),
    node('bestlap', '1.020'),
    node('bestlap', '0.988'),
    node('bestlap', '1:02.100'),
    node('bestlap', '–')
  ];
  WT.decorate(nodes);
  assert.equal(nodes[0].el.dataset.wtP, '1');
  assert.equal(nodes[1].el.dataset.wtP, '2');
  assert.deepEqual(
    nodes.slice(2).map(n => n.el.dataset.wtFast),
    [undefined, '1', undefined, undefined]
  );
  nodes[3].val.textContent = '1.500';
  WT.decorate(nodes);
  assert.deepEqual(
    nodes.slice(2).map(n => n.el.dataset.wtFast),
    ['1', undefined, undefined, undefined],
    'the mark moves with the fastest lap'
  );
  // the fastest of all Best lap widgets: a faster one on a Classic widget means no themed one is purple
  const mixed = [node('bestlap', '0.950', false), node('bestlap', '0.988')];
  WT.decorate(mixed);
  assert.equal(mixed[1].el.dataset.wtFast, undefined);
  const classic = [node('position', '1', false)];
  WT.decorate(classic);
  assert.equal(classic[0].el.dataset.wtP, undefined, 'a Classic widget is left alone');
  assert.equal(WT.seconds('1:02.345'), 62.345);
  assert(Number.isNaN(WT.seconds('Leader')));
});

test('LEADER is only on the Gap widget of the leader once it has a lap (every gap is empty before the first lap)', () => {
  const cars = [{ laps: [] as unknown[] }, { laps: [1] }];
  const gap = (lane: number) => ({ ...node('gap', ''), w: { type: 'gap', lane } });
  const nodes = [gap(0), gap(1)];
  const S = { carByLane: (lane: number) => cars[lane], rowOf: (c: { laps: unknown[] }) => ({ pos: c === cars[0] ? 1 : 2 }) };
  WT.decorate(nodes, S);
  assert.deepEqual(
    nodes.map(n => n.el.dataset.wtLead),
    [undefined, undefined],
    'the leader without a lap yet'
  );
  cars[0].laps.push(1);
  WT.decorate(nodes, S);
  assert.deepEqual(
    nodes.map(n => n.el.dataset.wtLead),
    ['1', undefined]
  );
  WT.decorate(nodes);
  assert.deepEqual(
    nodes.map(n => n.el.dataset.wtLead),
    [undefined, undefined],
    'without a race frame nobody leads'
  );
});

test('Slant: any widget can have a slanted side at an angle; without its own, a theme can slant some kinds', () => {
  const plain = { type: 'name', w: 200, h: 50 },
    endurance = { widgetTheme: 'endurance' };
  assert.equal(WT.slantOf(plain, {}), '', 'no slant by default');
  assert.equal(WT.slantOf({ ...plain, slant: 'right' }, {}), 'right', 'also on a Classic widget');
  assert.equal(WT.classOf({ ...plain, slant: 'right' }, {}), ' wt-slant-right');
  assert.equal(WT.slantOf({ type: 'position', w: 60, h: 43 }, endurance), 'left', "Endurance's position");
  assert.equal(WT.slantOf({ type: 'gap', w: 115, h: 43 }, endurance), 'right');
  assert.equal(WT.slantOf({ type: 'info', w: 330, h: 60 }, endurance), 'both');
  assert.equal(WT.slantOf({ type: 'position', w: 60, h: 43, slant: 'none' }, endurance), '', 'None wins over the theme');
  assert.equal(WT.slantOf({ type: 'position', w: 60, h: 43, slant: 'oblique' }, endurance), 'left', 'an unknown slant takes the theme');
  assert.equal(WT.angleOf({}), 12);
  assert.equal(WT.angleOf({ slantAngle: '90' }), 40);
  assert.equal(WT.angleOf({ slantAngle: 1 }), 3);
  // tan(12°) x 50/200 = 5.31% of the width; a steeper angle or a taller widget comes in further
  assert.equal(WT.slantShare(plain), 5.31);
  assert(WT.slantShare({ ...plain, slantAngle: 30 }) > WT.slantShare(plain));
  assert.match(WT.styleText({ ...plain, slant: 'left' }, {}), /;--wt-slant:5\.31%;/);
  assert.equal(WT.styleText(plain, {}), '');
});

test('apply() keeps a mounted widget up to date: a resize changes the slant, no theme and no slant clear it', () => {
  const props = new Map<string, string>();
  const el = {
    dataset: {} as Record<string, string | undefined>,
    style: { setProperty: (k: string, v: string) => props.set(k, v), removeProperty: (k: string) => props.delete(k) }
  };
  const w = { type: 'name', lane: 0, w: 200, h: 50, slant: 'left' },
    l = { widgetTheme: 'endurance' };
  WT.apply(el, w, l);
  assert.equal(props.get('--wt-slant'), '5.31%');
  assert.equal(el.dataset.wtK, 'name');
  assert(props.has('--lanec'));
  w.h = 100; // (taller: the same angle comes in twice as far)
  WT.apply(el, w, l);
  assert.equal(props.get('--wt-slant'), '10.63%');
  WT.apply(el, { ...w, slant: 'none' }, {});
  assert(!props.has('--wt-slant') && !props.has('--lanec') && el.dataset.wtK === undefined);
  assert.equal(WT.angleOf({ slantAngle: null }), 12, 'no angle is the standard one');
});
