'use strict';
// renderer/dialogs.js: the app's own confirm and alert. With a page: a modal <dialog>, one at a time, named buttons, Escape cancels,
// Cancel has the focus for a dangerous action. Without one (node tests): the browser's own confirm()/alert(), which tests replace.
const { test } = require('node:test'),
  assert = require('node:assert/strict');

test('without a page the stand-ins answer, through a Promise', async () => {
  const seen: any[] = [];
  (globalThis as any).confirm = (m: string) => (seen.push(['confirm', m]), false);
  (globalThis as any).alert = (m: string) => seen.push(['alert', m]);
  delete require.cache[require.resolve('../renderer/dialogs.js')];
  const D = require('../renderer/dialogs.js');
  assert.equal(await D.confirm('Delete it?', { danger: true }), false);
  (globalThis as any).confirm = () => true;
  assert.equal(await D.confirm('Again?'), true);
  assert.equal(await D.alert('Done.'), undefined);
  assert.deepEqual(seen, [['confirm', 'Delete it?'], ['alert', 'Done.']]);
  delete (globalThis as any).confirm;
  delete (globalThis as any).alert;
});

// a small stand-in page with <dialog>: enough to see what the module builds and how it answers
function page() {
  const made: any[] = [];
  class El {
    // (TypeScript: the fields the methods set, type-only; typed later)
    declare attrs: any;
    declare children: any;
    declare isConnected: any;
    declare listeners: any;
    declare open: any;
    declare textContent: any;
    constructor(tag: string) {
      Object.assign(this, { tag, children: [], attrs: {}, listeners: {}, className: '', textContent: '', isConnected: true, open: false });
    }
    append(...c: any[]) {
      this.children.push(...c);
    }
    appendChild(c: any) {
      this.children.push(c);
      return c;
    }
    setAttribute(k: string, v: string) {
      this.attrs[k] = v;
    }
    addEventListener(t: string, f: any) {
      this.listeners[t] = f;
    }
    focus() {
      (doc as any).activeElement = this;
    }
    showModal() {
      this.open = true;
    }
    close() {
      this.open = false;
    }
    remove() {
      this.isConnected = false;
    }
    get text() {
      return [this.textContent, ...this.children.map((c: any) => (c.text !== undefined ? c.text : ''))].join(' ').trim();
    }
  }
  const doc = {
    activeElement: null,
    body: new El('body'),
    createElement: (t: string) => {
      const e = new El(t);
      made.push(e);
      return e;
    },
    createDocumentFragment: () => new El('#fragment'),
    createTextNode: (t: string) => ({ text: t }),
    querySelectorAll: () => made.filter(e => e.tag === 'dialog' && e.open)
  };
  return { doc, made, El };
}

test('with a page: named buttons, focus on Cancel for a dangerous action, one dialog at a time, Escape cancels', async () => {
  const { doc, made, El } = page();
  (globalThis as any).document = doc;
  (globalThis as any).HTMLDialogElement = El;
  delete require.cache[require.resolve('../renderer/dialogs.js')];
  const D = require('../renderer/dialogs.js');
  const first = D.confirm('Delete the driver?\n\nLaps stay.', { ok: 'Delete', danger: true }),
    second = D.alert('Saved.');
  await new Promise(r => setTimeout(r, 0));
  const dialogs = () => made.filter(e => e.tag === 'dialog');
  assert.equal(dialogs().length, 1, 'the second waits for the first');
  const d = dialogs()[0],
    buttons = made.filter(e => e.tag === 'button');
  assert.match(d.className, /appdlg-danger/);
  const shown = made.find(e => /appdlg-buttons/.test(e.className)).children; // (the buttons as the dialog shows them)
  assert.deepEqual(
    shown.map((b: any) => b.textContent),
    ['Cancel', 'Delete']
  );
  assert.equal(doc.activeElement, shown[0], 'Cancel has the focus for a dangerous action');
  assert.equal(buttons.length, 2);
  assert.match(d.text, /Delete the driver\?/);
  assert.match(d.text, /Laps stay\./);
  d.listeners.cancel({ preventDefault() {} }); // Escape
  assert.equal(await first, false);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(dialogs().length, 2, 'now the second one opens');
  const ok = made.filter(e => e.tag === 'button').pop();
  assert.equal(ok.textContent, 'OK');
  ok.onclick();
  assert.equal(await second, undefined);
  delete (globalThis as any).document;
  delete (globalThis as any).HTMLDialogElement;
});

test('index.html loads dialogs.js before the screens, and screen tests get it too', () => {
  const { order, expand } = require('./renderer-scripts.cjs');
  assert(order.indexOf('dialogs.js') >= 0 && order.indexOf('dialogs.js') < order.indexOf('landing.js') && order.indexOf('dialogs.js') < order.indexOf('race.js'));
  assert.equal(expand(['listnum.js'])[0], 'dialogs.js');
});
