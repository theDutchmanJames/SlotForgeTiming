'use strict';
// node tools/node-ts.cjs [--electron] <arguments>: runs node (or, with --electron, Electron) on the sources, with tools/ts-sources.cjs loaded through
// NODE_OPTIONS, so every process it starts has it too (docs/typescript-plan.md). A file that became x.ts is still found as x.js: by require(), by reading
// it, and (in Electron) by the page that loads <script src="x.js">. The package.json test scripts run through this.
//   node tools/node-ts.cjs --test tests/dashboard-read.test.js
//   node tools/node-ts.cjs --electron tools/qa/race-results-electron.cjs
const { spawn } = require('node:child_process'),
  path = require('node:path');
const args = process.argv.slice(2),
  electron = args[0] === '--electron';
if (electron) args.shift();
// (forward slashes: inside NODE_OPTIONS quotes a backslash is an escape)
const hook = path.join(__dirname, 'ts-sources.cjs').split(path.sep).join('/');
const NODE_OPTIONS = [process.env.NODE_OPTIONS, `--require "${hook}"`].filter(Boolean).join(' ');
const bin = electron ? require('electron') : process.execPath; // (the electron package gives the path of its program)
const child = spawn(bin, args, { stdio: 'inherit', env: { ...process.env, NODE_OPTIONS } });
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
child.on('error', e => {
  console.error(e.message);
  process.exit(1);
});
