'use strict';
// The tests run on the sources (docs/typescript-plan.md). A file that became TypeScript is x.ts, while the code and the tests still name x.js (the name it
// has in app/, where the app runs). Loaded first in every test process (tools/run-tests.cjs: node --require), this makes a missing x.js in the project
// mean its x.ts: require() loads the .ts (Node strips the types itself), and reading the file gives its text with the types blanked out (the lines, the
// columns and the code stay as they were, so a test that reads a renderer file and runs it, or checks a line of it, works as before).
// Only for files of the project, never node_modules/, app/ or dist/; a file that exists is never touched.
const fs = require('node:fs'),
  path = require('node:path'),
  Module = require('node:module'),
  url = require('node:url');

const root = path.join(__dirname, '..');
// (on Windows and macOS a path in other capitals is the same file)
const fold = p => (process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p);
const ROOT = fold(root + path.sep),
  OUTSIDE = ['node_modules', 'app', 'dist'].map(d => fold(path.join(root, d) + path.sep));
const twinOf = file => {
  if (Buffer.isBuffer(file)) file = file.toString();
  if (typeof file !== 'string' && !(file instanceof URL)) return null;
  let abs;
  try {
    abs = path.resolve(file instanceof URL || file.startsWith('file:') ? url.fileURLToPath(file) : file);
  } catch {
    return null;
  }
  const f = fold(abs);
  if (!f.startsWith(ROOT) || OUTSIDE.some(o => f.startsWith(o))) return null;
  const m = /\.(c|m)?js$/.exec(abs);
  if (!m) return null;
  const ts = abs.slice(0, -m[0].length) + '.' + (m[1] || '') + 'ts';
  return realExists(abs) || !realExists(ts) ? null : ts;
};
const realExists = fs.existsSync.bind(fs),
  realRead = fs.readFileSync.bind(fs);
const stripped = new Map();
const textOf = ts => {
  const st = fs.statSync(ts),
    key = ts + ':' + st.mtimeMs + ':' + st.size;
  if (!stripped.has(key)) stripped.set(key, Module.stripTypeScriptTypes(realRead(ts, 'utf8'), { mode: 'strip' }));
  return stripped.get(key);
};

fs.existsSync = function (file) {
  return realExists(file) || !!twinOf(file);
};
fs.readFileSync = function (file, options) {
  const ts = twinOf(file);
  if (!ts) return realRead(file, options);
  const text = textOf(ts),
    enc = typeof options === 'string' ? options : options && options.encoding;
  return enc ? text : Buffer.from(text, 'utf8');
};
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  try {
    return resolve.call(this, request, parent, ...rest);
  } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND' || !/^\.\.?[\\/]/.test(request) || !/\.(c|m)?js$/.test(request)) throw e;
    const base = parent && parent.filename ? path.dirname(parent.filename) : process.cwd(),
      ts = twinOf(path.resolve(base, request));
    if (!ts) throw e;
    return ts;
  }
};
module.exports = { twinOf };
