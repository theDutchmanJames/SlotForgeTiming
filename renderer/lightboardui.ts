// App Settings › Timing Hardware › Light Board (2026-12, SlotForgeRestyle.md "Light Board"): a second Arduino for the race lights only (lightboard.ts). The
// connection, kept while the app runs and used by every race; the page: how many start lights and flag posts, what is on which pin, a Test for every lamp, the
// light states, Save to the board and the sketch. It looks and works as the page of SlotForge Mega, Nano and Uno (megaui.ts), whose board drawing it uses.
// Settings kept in the app: lbDevice ({ vid, pid }), lbVirtual, lbAuto, lbBoard, lbStarts, lbPosts, lbLanes. Kept on the board (P ... then W): the pins and options.
// The light board is a help, not timing: when it is lost the race goes on, and it connects by itself when it is back.
const lbd: {
  dev: any; // any: a Web Serial port, or the virtual board's asPort()
  info: { usbVendorId?: number; usbProductId?: number };
  open: boolean;
  writer: any; // any: the port's stream writer
  reader: any; // any: the port's stream reader
  gen: number;
  keep: ReturnType<typeof setInterval> | null;
  had: boolean; // it was connected since the app started: when it is lost it comes back by itself, also with "Connect when the app starts" off
  keepIt: boolean; // a port the person chose: remembered as the light board once it turns out to be no timing board
  stay: boolean; // the person pressed Disconnect: it does not connect by itself until Connect, or the next start of the app
  tries: number;
  pick: { list: SF.HwPickDevice[]; res: (id: string | undefined) => void } | null;
  draft: Record<string, { role: string; arg: number; flags: number }> | null; // the pins being edited (sent to the board as they change; saved with W)
  dirty: boolean;
  flash: Record<string, number>; // the flag lights chosen but not saved on the board yet
  sel: string; // the pin chosen on the drawn board
  msg: string;
} = { dev: null, info: {}, open: false, writer: null, reader: null, gen: 0, keep: null, had: false, keepIt: false, stay: false, tries: 0, pick: null, draft: null, dirty: false, flash: {}, sel: '', msg: '' };

const lbdLocked = () => typeof raceKept === 'function' && raceKept();
function lbdSettings() {
  const s: SF.Settings = (typeof state !== 'undefined' && state.settings) || {},
    board = SlotMega.boardOf(s.lbBoard || 'nano'),
    starts = Number.isInteger(s.lbStarts) && s.lbStarts! >= 0 && s.lbStarts! <= LightBoard.maxStarts(board) ? s.lbStarts! : 1,
    max = LightBoard.maxPosts(starts, board),
    posts = Number.isInteger(s.lbPosts) && s.lbPosts! >= 0 ? Math.min(max, s.lbPosts!) : 1;
  return {
    auto: s.lbAuto !== false,
    virtual: s.lbVirtual === true,
    device: s.lbDevice || null,
    board,
    starts,
    posts,
    lanes: Number.isInteger(s.lbLanes) && s.lbLanes! > 0 ? Math.min(LightBoard.maxLanes(starts, posts, board), s.lbLanes!) : 0
  };
}
// a light board was set up: the pages say so when it is not connected
const lbdWanted = () => {
  const t = lbdSettings();
  return !!t.device || t.virtual;
};
// for the status lights and the race page: 'on', 'warn' (set up, not connected), or undefined (there is none)
const lbdStanding = () => (LightBoard.link.connected ? 'on' : lbdWanted() ? 'warn' : undefined);
const lbdSave = async (patch: Partial<SF.Settings>) => {
  state.settings = await api.setSettings(patch);
};
function lbdMsg(text: string) {
  lbd.msg = text;
  const el = document.getElementById('lbd-msg');
  if (el) el.textContent = text;
}

// ---- the ports: which one is the light board, which one the timing hardware ----
const lbdSerial = () => (typeof navigator !== 'undefined' && navigator.serial ? navigator.serial : null);
// the remembered device of the timing hardware in use (null: none, a virtual one, or one without a remembered device)
function lbdTimingDevice(): { vid: number; pid?: number } | null {
  const s = state.settings || {},
    chosen = Hardware.timingChosen(s);
  if (chosen === 'mega' && s.mgVirtual) return null;
  return (typeof HwDetect !== 'undefined' && s[(HwDetect.KEYS as Record<string, string>)[chosen]]) || null;
}
// the ports the timing hardware has open now
const lbdTimingPorts = () =>
  [
    typeof mg !== 'undefined' && mg.open && mg.dev,
    typeof hw !== 'undefined' && hw.open && hw.dev,
    typeof dsc !== 'undefined' && dsc.open && dsc.dev,
    typeof slc !== 'undefined' && slc.open && slc.dev
  ].filter(Boolean);
// ask a board what is on its pins: only listened to until the SlotForge sketch is heard, so nothing is ever written to a device of another make
async function lbdProbe(port: any): Promise<'lights' | 'timing' | 'blank' | 'other' | null> {
  // any: a Web Serial port
  const L = SlotMega.createLink();
  try {
    await port.open({ baudRate: SlotMega.BAUD, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });
  } catch (x) {
    return null; // (in use by another program: not known)
  }
  let reader: any = null, // any: the port's stream reader
    writer: any = null; // any: the port's stream writer
  try {
    await port.setSignals?.({ dataTerminalReady: true, requestToSend: true }).catch(() => {});
    L.setConnected(true);
    reader = port.readable.getReader();
    writer = port.writable.getWriter();
    void (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && value.length) L.feed(value);
        }
      } catch (x) {
        /* closed */
      }
    })();
    const from = performance.now();
    let asked = 0;
    while (performance.now() - from < (asked ? 7000 : 5000) && !L.layoutRead) {
      await new Promise(r => setTimeout(r, 50));
      if ((L.version || L.ticks > 0) && performance.now() - asked > 1200) {
        asked = performance.now();
        await writer.write(SlotMega.C.dump());
      }
    }
    return L.layoutRead ? LightBoard.kindOf(L.layout) : 'other';
  } catch (x) {
    return null;
  } finally {
    try {
      if (reader) {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
      if (writer) writer.releaseLock();
      await port.close();
    } catch (x) {
      /* it went away */
    }
  }
}
const lbdFinder = LightBoard.createFinder({ probe: lbdProbe, inUse: () => ({ lights: lbd.open ? lbd.dev : null, timing: lbdTimingPorts() }), sketch: () => Hardware.timingChosen(state.settings) === 'mega' });
// the port of the timing hardware among these ports, by its remembered device. Without a light board of the same type this is the first that matches
function lbdTimingPort(ports: any[], dev: { vid?: number; pid?: number } | null | undefined): Promise<any> {
  // any: Web Serial ports
  const t = lbdSettings();
  return lbdFinder.pick('timing', ports, dev, t.virtual ? null : t.device);
}

// ---- the connection ----
let lbdOpening = false;
async function lbdOpen() {
  if (lbdOpening || lbd.open || !lbd.dev) return false;
  lbdOpening = true;
  const dev = lbd.dev,
    L = LightBoard.link;
  try {
    await dev.open({ baudRate: SlotMega.BAUD, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });
    lbd.open = true;
    lbd.had = true;
    lbd.stay = false;
    lbd.tries = 0;
    lbdMsg(''); // (what was said about the last connection is over)
    try {
      await dev.setSignals({ dataTerminalReady: true, requestToSend: true });
    } catch (x) {
      /* not every port can */
    }
    lbd.writer = dev.writable ? dev.writable.getWriter() : null;
    L.setSender((b: Uint8Array) => {
      if (lbd.writer) lbd.writer.write(b).catch(() => {});
    });
    L.setGuard(!dev.virtual); // (the bootloader of a real board must not hear a byte while it starts)
    L.setConnected(true);
    const gen = ++lbd.gen;
    void lbdRead(dev, gen);
    // a board starts again when its port opens: give it a moment, then ask who it is and what is on its pins
    setTimeout(() => {
      if (!lbd.open || lbd.gen !== gen) return;
      L.send(SlotMega.C.hello());
      L.send(SlotMega.C.dump());
      for (const [k, v] of Object.entries(lbd.flash)) L.send(SlotMega.C.option(k, v)); // (chosen before it was connected, not saved yet)
    }, dev.virtual ? 50 : 1800);
    let tickAt = performance.now();
    lbd.keep = setInterval(() => {
      if (!lbd.open || lbd.gen !== gen) return;
      const t = performance.now(),
        late = t - tickAt > 2500; // (the window itself stood still: what the board sent meanwhile is still to be read)
      tickAt = t;
      // (the page that tried a state on the lamps is gone: they follow the race again)
      if (!document.getElementById('lbd-page')) lbdDriver.test(null);
      // a board that hangs (it ticks every 250 ms): its port is opened again, which starts it again
      if (!late && L.lastDataAt > 0 && t - L.lastDataAt > 5000) return void lbdClose().then(() => lbdRetry(500));
      L.send(SlotMega.C.keepalive());
    }, SlotMega.KEEPALIVE_MS);
    return true;
  } catch (x: unknown) {
    lbd.open = false;
    lbdMsg(
      lbdTimingPorts().includes(dev)
        ? 'That port is the timing board, which is connected. Choose the other one.'
        : 'Could not open the port: ' + (x as Error).message
    );
    return false;
  } finally {
    lbdOpening = false;
  }
}
async function lbdRead(dev: any, gen: number) {
  // any: a Web Serial port
  const mine = () => lbd.open && lbd.gen === gen;
  while (mine() && dev.readable) {
    try {
      lbd.reader = dev.readable.getReader();
      for (;;) {
        const { value, done } = await lbd.reader.read();
        if (done) break;
        if (mine() && value && value.length) LightBoard.link.feed(value);
      }
      if (mine()) break; // (the stream ended by itself: the board is gone)
    } catch (x) {
      /* a read fault: the next reader goes on, or the port is gone */
    } finally {
      try {
        lbd.reader?.releaseLock();
      } catch (x) {
        /* gone */
      }
    }
  }
  if (!mine()) return;
  // the cable was pulled out: the lamps are lost, the race goes on
  lbdForgetPort();
  try {
    await dev.close();
  } catch (x) {
    /* it is gone */
  }
  lbdMsg('The light board went away. It connects by itself when it is back.');
  lbdRetry(3000);
}
function lbdForgetPort() {
  lbd.open = false;
  if (lbd.keep) clearInterval(lbd.keep);
  lbd.keep = null;
  try {
    if (lbd.writer) lbd.writer.releaseLock();
  } catch (x) {
    /* already gone */
  }
  lbd.writer = null;
  LightBoard.link.setConnected(false);
}
async function lbdClose() {
  if (!lbd.open) return;
  const dev = lbd.dev,
    reader = lbd.reader;
  lbdForgetPort();
  try {
    if (reader) await reader.cancel().catch(() => {});
    await dev.close();
  } catch (x) {
    /* already closed */
  }
}
// another board: what the page knew of the last one is not this one's (the first board: lamps chosen before it was connected stay)
function lbdForget(always = false) {
  if (!always && !lbd.dev) return;
  lbd.draft = null;
  lbd.dirty = false;
  lbd.flash = {};
  lbd.sel = '';
  LightBoard.link.layout = {};
  LightBoard.link.options = {};
}
// a port chosen by the person (the page, or the card on Home): remembered as the light board when its pins are read (lbdKeep)
async function lbdUsePort(port: any) {
  // any: a Web Serial port
  if (!port) return false;
  if (lbdTimingPorts().includes(port)) {
    lbdMsg('That port is the timing board, which is connected. Choose the other one.');
    return false;
  }
  if (lbd.open) await lbdClose();
  if (lbd.dev !== port) lbdForget();
  lbd.dev = port;
  lbd.info = port.getInfo ? port.getInfo() : {};
  lbd.keepIt = true;
  if (!(await lbdOpen())) return false;
  const gen = lbd.gen;
  setTimeout(() => {
    if (lbd.open && lbd.gen === gen && !LightBoard.link.version) lbdMsg('This device does not answer as a SlotForge board. Upload the sketch to it first, or choose another port.');
  }, 7000);
  return true;
}
// the board on this port is the light board from now on, also at the next start
async function lbdKeep() {
  lbd.keepIt = false;
  lbdFinder.claim(lbd.dev, 'lights');
  const d = lbd.info;
  if (lbd.dev?.virtual || d.usbVendorId === undefined) return;
  await lbdSave({ lbDevice: { vid: d.usbVendorId, pid: d.usbProductId }, lbVirtual: false, lbAuto: true });
  lbdRedraw();
}
async function lbdUseVirtual() {
  const t = lbdSettings();
  if (lbd.open) await lbdClose();
  lbdForget(true);
  lbd.keepIt = false;
  lbd.dev = SlotMegaSim.createSim({ layout: LightBoard.layout(t.starts, t.posts, t.board, t.lanes) || {}, board: t.board, cars: [] }).asPort();
  lbd.info = lbd.dev.getInfo();
  return lbdOpen();
}
// at the start of the app, when a device is plugged in, and for the Connect button (force)
async function lbdAutoConnect(force = false): Promise<boolean> {
  try {
    const t = lbdSettings(),
      serial = lbdSerial();
    if (force) lbd.stay = false;
    if ((!t.auto && !force && !lbd.had) || lbd.stay || lbd.open || lbdOpening) return false;
    if (t.virtual) return await lbdUseVirtual();
    if (!t.device || !serial) return false;
    const port = await lbdFinder.pick('lights', await serial.getPorts(), t.device, lbdTimingDevice());
    if (!port || lbd.open || lbdOpening || lbd.stay) return false;
    if (lbd.dev !== port) lbdForget();
    lbd.dev = port;
    lbd.info = port.getInfo ? port.getInfo() : {};
    return await lbdOpen();
  } catch (x) {
    return false;
  }
}
let lbdRetryTimer: ReturnType<typeof setTimeout> | undefined;
function lbdRetry(ms: number) {
  clearTimeout(lbdRetryTimer);
  lbdRetryTimer = setTimeout(async () => {
    if (lbd.open || lbd.stay || lbd.tries++ > 5) return;
    if (!(await lbdAutoConnect()) && !lbd.open && lbdWanted()) lbdRetry(5000);
  }, ms);
}
if (typeof navigator !== 'undefined' && navigator.serial && navigator.serial.addEventListener)
  navigator.serial.addEventListener('connect', () => {
    lbd.tries = 0;
    if (!lbd.open && lbdWanted()) lbdRetry(400);
  });

// ---- the lamps follow the race, and the buttons of the timing board ----
const lbdTimingLink = () => (typeof state !== 'undefined' && state.settings && Hardware.timingChosen(state.settings) === 'mega' ? SlotMega.link : null);
const lbdDriver = LightBoard.createDriver({ link: LightBoard.link, timing: lbdTimingLink });
SlotMega.link.on((e: any) => {
  // any: a link event (its fields depend on its type)
  if (e.type === 'state' || e.type === 'hello') lbdDriver.apply();
});
SlotMega.link.onStatus(() => lbdDriver.apply());
LightBoard.link.on((e: any) => {
  // any: as above
  if (e.type === 'hello' && e.board && e.board !== lbdSettings().board && !lbd.dev?.virtual) {
    if (lbd.draft) lbd.draft = SlotMega.cleanLayout(lbd.draft, e.board); // (chosen for another board: its pins that this one does not have go)
    void lbdSave({ lbBoard: e.board }).then(lbdRedraw);
  }
  if (e.type === 'layout') {
    const kind = LightBoard.kindOf(e.pins),
      t = lbdSettings();
    // (a timing board chosen by mistake stays free for the timing hardware; the page says so)
    if (kind === 'timing') lbdFinder.claim(lbd.dev, 'timing');
    else if (lbd.keepIt) void lbdKeep();
    // (lamps chosen before it was connected, or changed and not saved when it was lost: on the board, so they can be tested)
    if (lbd.dirty && Object.keys(lbd.draft || {}).length && !lbdLocked()) {
      for (const c of SlotMega.layoutCommands(lbd.draft!, e.board || t.board)) LightBoard.link.send(c);
      LightBoard.link.pins = SlotMega.cleanLayout(lbd.draft, t.board);
    }
    if (!lbd.dirty) lbd.draft = LightBoard.onlyLights(e.pins);
    // a new board: the lamps chosen on the page are its pins to begin with
    if (kind === 'blank' && !Object.keys(lbd.draft || {}).length && document.getElementById('lbd-page') && !lbdLocked()) void lbdLay(t.starts, t.posts, t.lanes);
    lbdRedraw();
  } else if (e.type === 'state') lbdDrawState();
  else if (e.type === 'hello' || e.type === 'safe') lbdRedraw();
  else if (e.type === 'message' && e.text !== 'saved') lbdMsg('The board: ' + e.text);
});
// the layout of a choice on the page, and on the board when it is connected (not saved yet)
function lbdLay(starts: number, posts: number, lanes: number) {
  const b = lbdSettings().board,
    lay = LightBoard.layout(starts, posts, b, lanes);
  if (!lay) return;
  lbd.draft = lay;
  lbd.dirty = true;
  lbd.sel = '';
  if (LightBoard.link.connected) {
    for (const c of SlotMega.layoutCommands(lay, b)) LightBoard.link.send(c);
    LightBoard.link.pins = lay; // (a race goes by what is on the board, saved or not)
  }
  lbdMsg(lbd.open ? 'Everything is on these pins: test it, then Save to the board.' : 'The pins are ready: connect the board, then Save to the board.');
}

// ---- the page ----
function lbdRedraw() {
  const box = document.getElementById('lbd-page');
  if (box && box.parentElement) renderLightBoard(box.parentElement as HTMLElement);
}
// what the lamps show now: a start light and a flag post
function lbdLampsHtml() {
  const q = LightBoard.link.q,
    l = q ? q.lights : '0',
    o = { ...LightBoard.link.options, ...lbd.flash },
    red = (n: number) => l === 'S' || l === 'A' || (/^[1-5]$/.test(l) && n <= Number(l)),
    yellow = l === 'Y',
    lamp = (cls: string, on: boolean, blink = false) => `<i class="${cls}${on ? ' on' : ''}${on && blink ? ' blink' : ''}"></i>`;
  const words: Record<string, string> = { '0': 'All lamps are off', G: 'Green: racing', Y: 'Yellow flag', S: lbdDriver.shown() === 'R' ? 'Red flag' : 'Red: stopped', A: 'All lamps on' };
  return `<div class="lbd-lamps${q ? '' : ' none'}" aria-hidden="true"><span class="lbd-start">${lamp('g', l === 'G' || l === 'A')}${[1, 2, 3, 4, 5].map(n => lamp('r', red(n))).join('')}${lamp('g', l === 'G' || l === 'A')}<b>${lamp('y', yellow || l === 'A', o.flash === 1).repeat(3)}</b></span><span class="lbd-post">${lamp('r', l === 'S', lbdDriver.shown() === 'R' && o.flashred === 1)}${lamp('y', yellow, o.flash === 1)}</span></div>
    <span class="lbd-word">${q ? (LightBoard.link.safe ? 'Red: the board does not hear Timing' : words[l] || `Countdown: ${l} red`) : 'Connect the board to see its lamps.'}</span>`;
}
function lbdDrawState() {
  const el = document.getElementById('lbd-state');
  if (el) el.innerHTML = lbdLampsHtml();
}
function lbdEditorHtml(board: string) {
  if (!lbd.sel) return '<p class="muted">Choose a pin on the board to see or change what is on it.</p>';
  if (SlotMega.NO_OUTPUT.has(lbd.sel)) return `<p class="muted">${lbd.sel} takes no lamp or relay: the board blinks it by itself when it starts.</p>`;
  const p = (lbd.draft && lbd.draft[lbd.sel]) || { role: 'none', arg: 0, flags: 0 };
  return `<div class="mg-edit" data-lbd-edit="${lbd.sel}" data-board="${esc(board)}"><b>${lbd.sel}</b>
    <select data-lbd-role aria-label="What is on ${lbd.sel}" data-lbd-config>${['none', ...LightBoard.ROLES].filter(k => k !== 'lanerelay' || k === p.role || LightBoard.link.canLane() !== false).map(k => `<option value="${k}"${k === p.role ? ' selected' : ''}>${esc(SlotMega.roleOf(k).label)}</option>`).join('')}</select>${
      p.role === 'red' ? `<select data-lbd-arg aria-label="Which red" data-lbd-config>${[1, 2, 3, 4, 5].map(n => `<option value="${n}"${n === p.arg ? ' selected' : ''}>Red ${n}</option>`).join('')}</select>` : ''
    }${
      p.role === 'lanerelay'
        ? `<select data-lbd-arg aria-label="Lane" data-lbd-config>${Array.from({ length: SlotMega.maxLanesOf(board) }, (_, i) => `<option value="${i + 1}"${i + 1 === p.arg ? ' selected' : ''}>Lane ${i + 1}</option>`).join('')}</select>`
        : ''
    }
    ${p.role !== 'none' ? `<label class="mg-inv" title="For a module that switches on a LOW input"><input type="checkbox" data-lbd-inv data-lbd-config${p.flags & 1 ? ' checked' : ''}> Inverted</label>` : ''}
    <button type="button" class="btn sm" data-lbd-test="${lbd.sel}" data-lbd-config>Test</button></div>`;
}
function lbdRolesHtml() {
  const rows = Object.entries(lbd.draft || {}).sort((a, b) => LightBoard.ROLES.indexOf(a[1].role) - LightBoard.ROLES.indexOf(b[1].role) || a[1].arg - b[1].arg);
  return rows.length
    ? rows
        .map(
          ([pin, p]) =>
            `<div class="mg-rrow"><button type="button" class="mg-ptag g-${p.role === 'lanerelay' ? 'r' : 'l'}" data-lbd-pick="${pin}">${pin}</button><span>${esc(SlotMega.roleLabel(p))}</span><button type="button" class="btn sm" data-lbd-test="${pin}" data-lbd-config>Test</button>${p.role === 'lanerelay' ? `<button type="button" class="btn sm" data-lbd-stutter="${p.arg}" data-lbd-config>Stutter</button>` : ''}</div>`
        )
        .join('')
    : '<p class="muted">Nothing yet: choose the lamps above, or click a pin.</p>';
}
const lbdFlashOf = (key: string) => (lbd.flash[key] ?? (LightBoard.link.options[key] || 0)) === 1;
const lbdFlashRow = (key: string, label: string, off: boolean) =>
  `<div class="mg-flash" role="group" aria-label="${label}"><span>${label}</span><span class="seg">${[0, 1]
    .map(v => {
      const on = lbdFlashOf(key) === !!v;
      return `<button type="button" class="btn sm${on ? ' on' : ''}" aria-pressed="${on}" data-lbd-flash="${key}" data-v="${v}" data-lbd-config${off ? ' disabled' : ''}>${v ? 'Flashing' : 'Steady'}</button>`;
    })
    .join('')}</span></div>`;
function renderLightBoard(box: HTMLElement) {
  const t = lbdSettings(),
    L = LightBoard.link,
    v = L.version,
    can = !!lbdSerial(),
    locked = lbdLocked(),
    W = SlotMega.SHORT_NAMES[t.board as 'mega' | 'nano' | 'uno'],
    known = !!(lbd.open && v && !lbd.dev?.virtual), // (the board said itself what it is)
    timing = L.layoutRead && LightBoard.kindOf(L.layout) === 'timing',
    old = L.connected && L.canHold() === false,
    oldLane = L.connected && L.canLane() === false; // (a relay per lane: sketch 1.4.0)
  if (!lbd.draft) lbd.draft = L.connected && L.layoutRead ? LightBoard.onlyLights(L.layout) : {};
  const count = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : `No ${many}`),
    choice = (id: string, label: string, cur: number, max: number, one: string, many: string) =>
      `<label>${label} <select id="${id}" data-lbd-config>${Array.from({ length: max + 1 }, (_, i) => `<option value="${i}"${i === cur ? ' selected' : ''}>${count(i, one, many)}</option>`).join('')}</select></label>`;
  box.innerHTML = `<div class="interface-setup mg-setup lbd" id="lbd-page">
  <div class="card mg-conn"><div class="row"><i class="hd-dot ${lbd.open ? 'use' : 'off'}" aria-hidden="true"></i><b>Light Board</b>
    <span class="muted">${lbd.dev ? (lbd.dev.virtual ? 'Virtual ' + W : esc(Hardware.describe('serial', lbd.info))) + (lbd.open ? ' · connected' : '') : t.device ? 'Remembered, not connected' : 'No board chosen'}${v ? ` · sketch ${esc(v.version)}${v.version !== SlotMega.VERSION ? ` (Timing ships ${SlotMega.VERSION})` : ''}` : ''}</span>
    <span class="grow"></span>
    <button class="btn${lbd.dev || lbdWanted() ? '' : ' primary'}" id="lbd-find" ${can ? '' : 'disabled'} data-lbd-config>Find the light board</button>
    <button class="btn${!lbd.open && (lbd.dev || lbdWanted()) ? ' primary' : ''}" id="lbd-conn" ${lbd.dev || lbdWanted() ? '' : 'disabled'}>${lbd.open ? 'Disconnect' : 'Connect'}</button>
    <button class="btn" id="lbd-download">Download the sketch</button></div>
    <div class="row muted"><label><input type="checkbox" id="lbd-auto"${t.auto ? ' checked' : ''}> Connect when the app starts</label><label><input type="checkbox" id="lbd-virtual" data-lbd-config${t.virtual ? ' checked' : ''}> Use a virtual light board (no board needed)</label>${lbdWanted() ? '<button type="button" class="btn sm ghost" id="lbd-remove" data-lbd-config>Stop using a light board</button>' : ''}</div>
    <div id="lbd-pick"></div>
    ${locked ? '<p class="mg-lock">A race is open: finish or leave it before changing pins or testing lamps. Connecting works.</p>' : ''}
    ${timing ? '<p class="mg-warn">This board has sensors, buttons or track relays on it, so it looks like a timing board. Choose the other board. To make this one a light board, choose the lamps below and save: what is on its other pins is then removed.</p>' : ''}
    <p id="lbd-msg" class="muted" role="status">${esc(lbd.msg)}</p></div>

  <div class="card"><h3>The lamps</h3>
    <p class="muted">A second Arduino for the start lights and flag lights. It counts no laps: your timing hardware does that. Wire each lamp as in the Slotcar Timing Setup Guide, through its driver board or MOSFET module, never straight on a pin.</p>
    <p class="muted">Lane relays are optional: one relay in the power wire of each lane (step 4B of the guide). A car that is out of the race then loses its power, and a car with an empty tank can stutter.</p>
    <div class="mg-guide"><label>Board <select id="lbd-board" data-lbd-config${known ? ' disabled title="The board says so itself"' : ''}>${(['nano', 'uno', 'mega'] as const).map(b => `<option value="${b}"${b === t.board ? ' selected' : ''}>${SlotMega.BOARD_NAMES[b]}</option>`).join('')}</select></label>
    ${choice('lbd-starts', 'Start lights', t.starts, LightBoard.maxStarts(t.board), 'start light', 'start lights')}${choice('lbd-posts', 'Flag posts', t.posts, LightBoard.maxPosts(t.starts, t.board), 'flag post', 'flag posts')}${choice('lbd-lanes', 'Lane relays', t.lanes, LightBoard.maxLanes(t.starts, t.posts, t.board), 'lane relay', 'lane relays')}</div>
    ${oldLane && t.lanes ? `<p class="mg-warn">Lane relays need sketch 1.4.0 on the board (it has ${esc(v.version)}): download it above and upload it.</p>` : ''}
    <div class="row"><button class="btn" id="lbd-apply" data-lbd-config${t.starts + t.posts + t.lanes && !(oldLane && t.lanes) ? '' : ' disabled'}>Use these lamps</button><span class="muted">Replaces the pins below. All start lights show the same, and so do all flag posts.</span></div></div>

  <div class="card"><h3>The board</h3>${mgBoardHtml({ id: 'lbd-board-pins', board: t.board as 'mega' | 'nano' | 'uno', draft: lbd.draft, sel: lbd.sel, lights: true })}
    <div class="mg-grid">
      <div><h4>The pin</h4><div id="lbd-editor">${lbdEditorHtml(t.board)}</div>
        <h4>The lamps now</h4><div id="lbd-state" class="lbd-state">${lbdLampsHtml()}</div>
        <div class="row mg-states">${[
          ['3', 'Countdown 3'],
          ['G', 'Racing'],
          ['Y', 'Yellow'],
          ['R', 'Red flag'],
          ['S', 'Paused or finished'],
          ['A', 'All lamps'],
          ['', 'Off']
        ]
          .map(([k, l]) => `<button type="button" class="btn sm" data-lbd-show="${k}" data-lbd-config>${l}</button>`)
          .join('')}</div>
        <h4>Flag lights</h4><p class="muted">Kept on the board with Save to the board.</p>${lbdFlashRow('flash', 'Yellow flag', false)}${lbdFlashRow('flashred', 'Red flag', old)}${old ? '<p class="muted">Flashing red needs sketch 1.2.0 on the board: download it above and upload it.</p>' : ''}</div>
      <div><h4>What is on which pin</h4><div id="lbd-roles">${lbdRolesHtml()}</div>
        <div class="row"><button class="btn primary" id="lbd-save" data-lbd-config${lbd.open ? '' : ' disabled'}>Save to the board</button>${lbd.dirty || Object.keys(lbd.flash).length ? '<span class="mg-tag warn">Not saved on the board yet</span>' : ''}</div></div>
    </div></div></div>`;
  if (locked) box.querySelectorAll('[data-lbd-config]').forEach((el: Element) => ((el as HTMLButtonElement).disabled = true));
  lbdDrawPick();
  if (api.onHwChoose)
    api.onHwChoose(async (_kind: string, list: SF.HwPickDevice[]) => {
      api.hwChosen(await lbdChoose(list));
    });
  const $ = (id: string) => document.getElementById(id) as any, // any: a control of this page, read by what it is
    draw = () => renderLightBoard(box),
    may = () => {
      if (!lbdLocked()) return true;
      lbdMsg('Finish or leave the race before changing the light board.');
      return false;
    };
  $('lbd-find').onclick = async () => {
    if (!may()) return;
    try {
      const port = await navigator.serial.requestPort();
      if (!port) return lbdMsg('No board chosen.');
      lbdMsg('');
      await lbdUsePort(port);
      draw();
    } catch (x: unknown) {
      lbdMsg((x as Error).name === 'NotFoundError' ? 'No board chosen.' : 'Could not find the board: ' + (x as Error).message);
    }
  };
  $('lbd-conn').onclick = async () => {
    if (lbd.open) return lbdDisconnect().then(draw);
    await lbdConnect();
    draw();
  };
  if ($('lbd-remove'))
    $('lbd-remove').onclick = async () => {
      if (!may()) return;
      await lbdDisconnect();
      lbdForget(true);
      lbd.dev = null;
      await lbdSave({ lbDevice: null as any, lbVirtual: false }); // any: null takes the setting away
      lbdMsg('');
      draw();
    };
  $('lbd-auto').onchange = (e: Event) => lbdSave({ lbAuto: (e.target as HTMLInputElement).checked });
  $('lbd-virtual').onchange = async (e: Event) => {
    if (!may()) return;
    const on = (e.target as HTMLInputElement).checked;
    await lbdSave({ lbVirtual: on });
    await lbdClose();
    lbdForget(true);
    lbd.dev = null;
    lbdMsg('');
    if (on) await lbdUseVirtual();
    else await lbdAutoConnect(true);
    draw();
  };
  $('lbd-download').onclick = () => mgDownloadSketch(lbdSettings().board as 'mega' | 'nano' | 'uno', 'Light Board', lbdMsg);
  $('lbd-board').onchange = async (e: Event) => {
    await lbdSave({ lbBoard: SlotMega.boardOf((e.target as HTMLSelectElement).value) });
    // (the pins of another board are not this one's)
    lbdForget(true);
    if (lbd.dev?.virtual) await lbdUseVirtual();
    draw();
  };
  $('lbd-starts').onchange = async (e: Event) => {
    await lbdSave({ lbStarts: Number((e.target as HTMLSelectElement).value) });
    draw();
  };
  $('lbd-posts').onchange = async (e: Event) => {
    await lbdSave({ lbPosts: Number((e.target as HTMLSelectElement).value) });
    draw();
  };
  $('lbd-lanes').onchange = async (e: Event) => {
    await lbdSave({ lbLanes: Number((e.target as HTMLSelectElement).value) });
    draw();
  };
  $('lbd-apply').onclick = async () => {
    if (!may()) return;
    if (Object.keys(lbd.draft || {}).length && !(await Dialog.confirm('Replace every pin below with these lamps?', { ok: 'Replace', title: 'Light Board' }))) return;
    lbdLay(t.starts, t.posts, t.lanes);
    draw();
  };
  $('lbd-save').onclick = async () => {
    if (!may() || !lbd.open) return;
    if (!L.layoutRead && !lbd.dirty) return lbdMsg('Still reading the pins of the board: try again in a moment.');
    if (!Object.keys(lbd.draft || {}).length) return lbdMsg('There is nothing to save: choose the lamps above first.');
    if (mgTooOld(L, lbd.draft)) return lbdMsg(mgTooOld(L, lbd.draft));
    const other = LightBoard.otherPins(L.layout);
    if (
      other.length &&
      !(await Dialog.confirm(`This board also has something else on ${other.slice(0, 6).join(', ')}${other.length > 6 ? ' and more pins' : ''}: sensors, buttons or track relays. Saving removes them, and it can no longer be your timing board.`, {
        ok: 'Make it a light board',
        title: 'Light Board'
      }))
    )
      return;
    if (!lbd.open) return lbdMsg('The board went away: nothing was saved.');
    for (const c of SlotMega.layoutCommands(lbd.draft || {}, lbdSettings().board)) L.send(c);
    for (const [k, val] of Object.entries(lbd.flash)) L.send(SlotMega.C.option(k, val));
    L.send(SlotMega.C.save());
    lbd.dirty = false;
    for (const k of Object.keys(lbd.flash)) L.options[k] = lbd.flash[k]; // (until the board says so itself)
    lbd.flash = {};
    L.send(SlotMega.C.dump());
    void lbdKeep();
    lbdMsg('Saved on the board: it keeps these pins, also without the PC.');
    draw();
  };
  const setPin = (pin: string, p: { role: string; arg: number; flags: number }) => {
    // (one pin changed before the board's own pins are known would replace them all at Save)
    if (lbd.open && !L.layoutRead && !Object.keys(lbd.draft || {}).length) return lbdMsg('Still reading the pins of the board: try again in a moment.');
    if (!lbd.draft) lbd.draft = {};
    if (p.role === 'none') delete lbd.draft[pin];
    else lbd.draft[pin] = p;
    lbd.dirty = true;
    L.send(SlotMega.C.pin(pin, p.role === 'none' ? null : p));
    if (L.connected) L.pins = SlotMega.cleanLayout(lbd.draft, lbdSettings().board);
  };
  box.onchange = (ev: Event) => {
    const el = ev.target as HTMLInputElement,
      edit = el.closest('[data-lbd-edit]') as HTMLElement | null;
    if (!edit || !may()) return;
    const pin = edit.dataset.lbdEdit!,
      cur = (lbd.draft && lbd.draft[pin]) || { role: 'none', arg: 0, flags: 0 };
    if (el.matches('[data-lbd-role]')) setPin(pin, { role: el.value, arg: SlotMega.roleOf(el.value).arg ? 1 : 0, flags: 0 });
    else if (el.matches('[data-lbd-arg]')) setPin(pin, { ...cur, arg: Number(el.value) });
    else if (el.matches('[data-lbd-inv]')) setPin(pin, { ...cur, flags: el.checked ? 1 : 0 });
    draw();
  };
  box.onclick = (ev: MouseEvent) => {
    const el = (ev.target as Element).closest('button') as HTMLButtonElement | null;
    if (!el || el.disabled) return;
    const d = el.dataset;
    if (d.mgPin || d.lbdPick) {
      lbd.sel = (d.mgPin || d.lbdPick)!;
      return draw();
    }
    if (d.lbdTest) {
      if (!may()) return;
      if (!lbd.open) return lbdMsg('Connect the board first.');
      const p = lbd.draft && lbd.draft[d.lbdTest];
      L.send(SlotMega.C.test(d.lbdTest, 700));
      return lbdMsg(
        p && p.role === 'lanerelay'
          ? `${d.lbdTest} cuts lane ${p.arg} for 0.7 s: its relay clicks, and only that lane has no power.`
          : `${d.lbdTest} is on for 0.7 s: look which lamp lights${p ? ' (' + SlotMega.roleLabel(p) + ')' : ''}.`
      );
    }
    if (d.lbdStutter) {
      if (!may()) return;
      if (!lbd.open) return lbdMsg('Connect the board first.');
      return lbdMsg(mgStutterTest(L, Number(d.lbdStutter), lbdLocked));
    }
    if (d.lbdFlash) {
      if (!may()) return;
      const val = Number(d.v) === 1 ? 1 : 0;
      if (lbdFlashOf(d.lbdFlash) === !!val) return;
      lbd.flash[d.lbdFlash] = val;
      L.send(SlotMega.C.option(d.lbdFlash, val));
      return draw();
    }
    if (d.lbdShow !== undefined) {
      if (!may()) return;
      if (!lbd.open) return lbdMsg('Connect the board first.');
      lbdDriver.test(d.lbdShow || null);
      lbdMsg(d.lbdShow ? 'Shown on the lamps. Off lets them follow Timing again.' : 'The lamps follow Timing again: off until a race starts.');
    }
  };
}
// Connect and Disconnect, on the page and on the big card
async function lbdConnect() {
  lbdMsg('');
  lbd.tries = 0;
  if (lbd.open) return true;
  if ((await lbdAutoConnect(true)) || lbd.open) return true;
  if (!lbd.msg) lbdMsg('The light board was not found. Check its cable, or press Find the light board.');
  return false;
}
async function lbdDisconnect() {
  lbd.stay = true;
  lbd.had = false;
  clearTimeout(lbdRetryTimer);
  await lbdClose();
}
// choosing the COM port: the main process lists the ports it found and asks the page to show them
function lbdDrawPick() {
  const el = document.getElementById('lbd-pick');
  if (!el) return;
  const p = lbd.pick;
  el.innerHTML = p
    ? `<div class="card"><strong>Choose a port</strong>${p.list.length ? p.list.map((d: SF.HwPickDevice, i: number) => `<div class="row"><button class="btn" data-pickport="${i}">${esc(d.displayName || d.name || d.portName || 'Port')} <span class="muted">${esc(d.portName || '')}</span></button></div>`).join('') : '<p class="muted">No serial port found. Is the board plugged in?</p>'}<div class="row"><button class="btn sm ghost" data-pickport="-1">Cancel</button></div></div>`
    : '';
  el.onclick = (ev: MouseEvent) => {
    const b = (ev.target as Element).closest('[data-pickport]') as HTMLElement | null,
      q = lbd.pick;
    if (!b || !q) return;
    ev.stopPropagation();
    const d = q.list[Number(b.dataset.pickport)];
    lbd.pick = null;
    lbdDrawPick();
    q.res(d ? d.portId || d.deviceId : '');
  };
}
const lbdChoose = (list: SF.HwPickDevice[]) =>
  new Promise<string | undefined>(res => {
    if (lbd.pick) lbd.pick.res('');
    if (!document.getElementById('lbd-pick')) return res('');
    lbd.pick = { list, res };
    lbdDrawPick();
  });
