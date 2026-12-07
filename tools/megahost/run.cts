'use strict';
// npm run megatest (node tools/node-ts.cts tools/megahost/run.cts): builds tools/megahost/test.cpp, which runs the SlotForge Mega sketch's logic
// (firmware/SlotForgeMega/mega_core.h) against a fake board, and runs it. It checks the logic and the protocol of the sketch, not the AVR side (mega_hal.h):
// that needs the Arduino IDE and a board. Needs a desktop g++ or clang++; without one it prints SKIPPED and exits 0.
const { spawnSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const root = path.join(__dirname, '..', '..');
const compiler = ['g++', 'clang++'].find((c: string) => {
  const r = spawnSync(c, ['--version']);
  return !r.error && r.status === 0;
});
if (!compiler) {
  console.log('SKIPPED: no g++ or clang++ on this machine (the SlotForge Mega host test is not run). Install g++ (build-essential) or clang to run it.');
  process.exit(0);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfmega-host-')),
  exe = path.join(dir, process.platform === 'win32' ? 'megatest.exe' : 'megatest');
const clean = () => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    /* the temp folder stays */
  }
};
const build = spawnSync(
  compiler,
  ['-std=c++11', '-O1', '-Wall', '-Wextra', '-I', path.join(root, 'firmware', 'SlotForgeMega'), path.join(__dirname, 'test.cpp'), '-o', exe],
  { encoding: 'utf8' }
);
if (build.status !== 0) {
  console.error('the SlotForge Mega host test did not compile:\n' + (build.stderr || String(build.error)));
  clean();
  process.exit(1);
}
if (build.stderr) console.log(build.stderr);
const run = spawnSync(exe, [], { stdio: 'inherit' });
clean();
process.exit(run.status === null ? 1 : run.status);
