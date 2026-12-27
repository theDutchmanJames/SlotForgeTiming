'use strict';
// The recorded voices (renderer/recorded.ts): which recordings a sentence needs, what is said when there is none, and the packs that come with the app.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const R = require('../renderer/recorded.js'),
  S = require('../renderer/sound.js'),
  A = require('../renderer/announcer.js'),
  { allKeys, LINES, BASE } = require('../tools/voices/keys.cts');
const VARS = { driver: 'Alex', name: 'Alex', lane: 3, other: 'Sam', otherlane: 1, position: 'second', time: '4.82', gap: '0.8 seconds' };
const setOf = (voice: string) => {
  const d = S.defaultSet('t');
  for (const c of Object.values<{ on: boolean }>(d.calls)) c.on = true;
  return { ...d, voice };
};
const first = () => 0;

test('a driver is called by the lane, and a lap time is two recordings', () => {
  assert.deepEqual(R.plan('{driver} takes the lead!', VARS), ['Lane 3 takes the lead!']);
  assert.deepEqual(R.plan('{driver} passes {other} for {position} place.', VARS), ['Lane 3 passes', 'Lane 1', 'for second place.']);
  assert.deepEqual(R.plan('Fastest lap of the race! {driver}, {time}.', VARS), ['Fastest lap of the race! Lane 3,', '4 point', '8 2.']);
  assert.deepEqual(R.valueKeys('4.824', true), ['4 point', '8 2.']); // (two decimals)
  assert.deepEqual(R.valueKeys('1 minute 5.12', true), ['1 minute,', '5 point', '1 2.']);
  assert.deepEqual(R.valueKeys('0.12 seconds', true), ['0 point', '1 2 seconds.']);
});

test('without a lane, or with a word that is not recorded, there is no recording', () => {
  assert.equal(R.plan('{driver} takes the lead!', { driver: 'Alex' }), null);
  assert.equal(R.plan('{driver} takes the lead!', { driver: 'Alex', lane: 9 }), null);
  assert.equal(R.plan('Welcome to {track}!', { ...VARS, track: 'Club Oval' }), null);
  assert.equal(R.plan('{driver} goes to {tyre} tyres.', { ...VARS, tyre: 'My own mix' }), null);
});

test('every ready-made call can be said by a recorded voice, except those that need a name', () => {
  for (const c of A.CALLS) {
    const some = [...c.lines, ...(R.ALSO[c.id] || [])].some((l: string) => R.plan(l, BASE));
    assert.ok(some || R.NAME_ONLY.includes(c.id), c.id);
  }
});

test('the list of recordings has everything the calls ask for, for every lane and every amount', () => {
  const keys = new Set(allKeys());
  const need = (list: string[] | null, what: string) => (list || []).forEach(k => assert.ok(keys.has(k), `${what}: ${k}`));
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const any = (list: string[]) => list[rnd(list.length)];
  const amounts = [
    '5.12',
    '12.034',
    '59.99',
    '0.8 seconds',
    '0.04 seconds',
    '1 minute 5.1',
    '37 seconds',
    '2 minutes',
    '1 lap',
    '27 laps',
    '60 laps',
    '250',
    '1204',
    '8.5'
  ];
  for (let i = 0; i < 60; i++)
    for (const [id, l] of LINES) {
      const v: Record<string, unknown> = {
        ...BASE,
        lane: any(R.LANES),
        otherlane: any(R.LANES),
        orderlanes: [any(R.LANES), any(R.LANES), any(R.LANES)]
      };
      for (const [k, words] of Object.entries<string[]>(R.WORDS)) v[k] = any(words);
      for (const k of [
        'time',
        'gap',
        'left',
        'fuel',
        'laps',
        'seconds',
        'points',
        'record',
        'off',
        'target',
        'added',
        'consequence',
        'lap'
      ])
        if (k in v) v[k] = any(amounts);
      need(R.plan(l, v), id);
    }
  for (const [id, l] of LINES)
    for (const [heat, heats] of [
      ['3', '12'],
      ['9', '12'],
      ['23', '24']
    ])
      need(R.plan(l, { ...BASE, heat, heats }), id);
  for (const u of ['seconds', 'litres', 'laps', 'percent', 'points'])
    for (let n = 0; n < 2000; n += 13)
      for (const end of [true, false]) {
        const k = R.valueKeys(`${n / 10} ${u}`, end);
        assert.ok(k, `${n / 10} ${u}`);
        need(k, u);
      }
  for (let n = 0; n < 6000; n += 7) for (const end of [true, false]) need(R.valueKeys((n / 100).toFixed(2), end), String(n));
  for (let n = 0; n < 1300; n++)
    for (const u of ['', ' laps', ' seconds', ' percent', ' points', ' degrees', ' litres']) need(R.valueKeys(n + u, true), n + u);
});

test('a set with a recorded voice: the recordings, else the computer, else silence', () => {
  const heart = setOf('recorded:heart');
  const lead = S.choose(heart, 'newleader', VARS, first);
  assert.deepEqual([lead.keys, lead.spoken], [['Lane 3 takes the lead!'], 'Alex takes the lead!']);
  // a sentence of the user is said by the computer, or left out
  const own = { newleader: { on: true, lines: [{ text: 'Go {driver}, go!', file: '' }] } };
  assert.deepEqual(S.choose({ ...heart, calls: own }, 'newleader', VARS, first), { text: 'Go Alex, go!' });
  assert.equal(S.choose({ ...heart, calls: own, unrecorded: 'silent' }, 'newleader', VARS, first), null);
  // no lane: the name, by the computer
  assert.equal(S.choose(heart, 'finalwinner', { driver: 'Alex' }, first).text, 'It is official: Alex wins!');
  assert.equal(S.choose({ ...heart, unrecorded: 'silent' }, 'finalwinner', { driver: 'Alex' }, first), null);
  assert.equal(S.choose(heart, 'champwinner', { driver: 'Alex', lane: 3 }, first).keys, undefined);
  // a word that is not recorded is left out of the sentence
  assert.deepEqual(S.choose(heart, 'welcome', { track: 'Club Oval' }, first).keys, ['Welcome, racers!']);
  // a call that is off stays off, and a voice of the computer has no recordings
  assert.equal(S.choose({ ...heart, calls: { newleader: { ...heart.calls.newleader, on: false } } }, 'newleader', VARS, first), null);
  assert.deepEqual(S.choose(setOf(''), 'newleader', VARS, first), { text: 'Alex takes the lead!' });
});

test('amounts that need care', () => {
  assert.deepEqual(R.valueKeys('72.5 seconds', true), ['1 minute,', '12 point', '5 seconds.']);
  assert.deepEqual(R.valueKeys('62.3 litres', true), ['62,', 'litres.']);
  assert.deepEqual(R.valueKeys('2.00 seconds', true), ['2 seconds.']);
  assert.deepEqual(R.valueKeys('1.002 seconds', false), ['1 second,']);
  assert.deepEqual(R.valueKeys('60.00 seconds', true), ['1 minute.']);
  assert.deepEqual(R.valueKeys('1 minute 0.002 seconds', true), ['1 minute.']);
  assert.deepEqual(R.valueKeys('0.004 seconds', true), ['less than a tenth of a second.']);
});

test('the sound of the user is played when the sentence with it is not recorded', () => {
  const line = { text: 'Welcome to {track}!', file: 'data:audio/wav;base64,AA', mode: 'both' };
  const set = { ...setOf('recorded:heart'), unrecorded: 'silent', calls: { welcome: { on: true, lines: [line] } } };
  assert.deepEqual(S.choose(set, 'welcome', { track: 'Club Oval' }, first), { file: line.file });
  const said = S.choose({ ...set, unrecorded: 'computer' }, 'welcome', { track: 'Club Oval' }, first);
  assert.deepEqual(said, { file: line.file, text: 'Welcome to Club Oval!' });
});

test('the list of voices shows the voice of the set, also when this computer does not have it', () => {
  const chosen = (v: string, voices: object[] = []) => /value="([^"]*)" selected/.exec(R.options(v, voices, 'Default voice'))?.[1];
  assert.deepEqual(
    ['', 'recorded:emma', 'Hazel'].map(v => chosen(v)),
    ['', 'recorded:emma', 'Hazel']
  );
  assert.equal(R.options('Hazel', [{ name: 'Hazel' }], 'Default voice').split('Hazel').length, 3);
});

test('a race says the lane of the winner; heats, where everybody changes lanes, the name', () => {
  const AC = require('../renderer/audiocalls.js');
  (global as any).Announcer = (global as any).Announcer || A; // any: Node's global, where audiocalls.js looks for the announcer
  const row = { pos: 1, driverName: 'Team Red', driverId: '', laps: 5 };
  const lane = (r: object) =>
    AC.resultCalls({ sessionType: 'race', standings: [r] }).find((c: { call: string }) => c.call === 'finalwinner').vars.lane;
  assert.equal(lane({ ...row, lane: 2 }), 3);
  assert.equal(lane(row), undefined);
});

test('a set made before the recorded voices keeps its voice', () => {
  assert.equal(S.normalize({ name: 'Old', voice: 'Microsoft Hazel', calls: {} }).voice, 'Microsoft Hazel');
  assert.equal(S.normalize({ name: 'Old', calls: {} }).voice, '');
  assert.equal(R.idOf('recorded:nobody'), '');
});

test('the queue plays the recordings, and the computer speaks when they cannot be read', () => {
  const said: string[] = [];
  const keep = S.state.backend;
  let broken = false;
  S.state.backend = {
    speak: (t: string, _o: unknown, done: () => void) => (said.push('speak ' + t), done()),
    file: (_f: string, _o: unknown, done: () => void) => done(),
    recorded: (k: string[], _o: unknown, done: () => void, failed: () => void) =>
      broken ? failed() : (said.push('recorded ' + k.join('|')), done()),
    stop() {}
  };
  let after = 0;
  S.say(setOf('recorded:emma'), 'newleader', VARS, first, () => after++);
  broken = true;
  S.say(setOf('recorded:emma'), 'newleader', VARS, first, () => after++);
  S.state.backend = keep;
  assert.deepEqual(said, ['recorded Lane 3 takes the lead!', 'speak Alex takes the lead!']);
  assert.equal(after, 2);
});

test('every voice that comes with the app has every recording', () => {
  const keys = allKeys();
  for (const v of R.VOICES) {
    const p = R.openPack(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'voices', v.id + '.pack')));
    assert.deepEqual(
      keys.filter((k: string) => !p.clips[k]),
      [],
      v.name
    );
    for (const [from, size] of Object.values<[number, number]>(p.clips)) {
      assert.equal(String.fromCharCode(...p.data.subarray(from, from + 4)), 'OggS');
      assert.ok(size > 200 && from + size <= p.data.length);
    }
  }
});

test('without a chosen voice an English voice of the computer reads the calls', () => {
  const nl = { name: 'Frank', lang: 'nl-NL', default: true, localService: true },
    us = { name: 'David', lang: 'en-US', default: false, localService: true },
    online = { name: 'Aria', lang: 'en-GB', default: false, localService: false };
  assert.equal(S.voiceFor('', [nl, online, us]), us);
  assert.equal(S.voiceFor('', [nl, online]), online);
  assert.equal(S.voiceFor('Frank', [us, nl]), nl, 'a chosen voice stays, in every language');
  assert.equal(S.voiceFor('Not here', [nl, us]), us);
  assert.equal(S.voiceFor('', [nl]), undefined);
  assert.match(S.defaultVoice([nl, us]), /\(David\)/);
  assert.match(S.defaultVoice([nl]), /no English voice/);
  assert.equal(S.defaultVoice([]), 'Default voice');
});
