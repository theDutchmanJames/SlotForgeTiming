'use strict';
// npm run megatest (node tools/node-ts.cts tools/megahost/run.cts): builds tools/megahost/test.cpp, which runs the SlotForge sketch's logic
// (firmware/SlotForge/slotforge_core.h) against a fake board, as a Mega and as an Uno / Nano, and runs it. It checks the logic and the protocol of the sketch, not the AVR side (board_*.h):
// that needs the Arduino IDE and a board. Needs a desktop g++ or clang++, or on Windows the C++ build tools of Visual Studio; without one it prints SKIPPED and exits 0.
const { spawnSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const root = path.join(__dirname, '..', '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfmega-host-'));
const clean = () => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    /* the temp folder stays */
  }
};
// Visual Studio's compiler works only with the environment its own script sets: that script is run once and what it set is kept
function visualStudio(): NodeJS.ProcessEnv | null {
  if (process.platform !== 'win32') return null;
  const where = path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  if (!fs.existsSync(where)) return null;
  const found = spawnSync(
    where,
    ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'],
    { encoding: 'utf8' }
  );
  const vars = path.join(String(found.stdout || '').trim(), 'VC', 'Auxiliary', 'Build', 'vcvars64.bat');
  if (!String(found.stdout || '').trim() || !fs.existsSync(vars)) return null;
  const script = path.join(dir, 'env.cmd');
  fs.writeFileSync(script, `@call "${vars}" >nul\r\n@set\r\n`);
  const set = spawnSync('cmd.exe', ['/d', '/c', script], { encoding: 'utf8' });
  if (set.status !== 0) return null;
  const env: NodeJS.ProcessEnv = {};
  for (const l of String(set.stdout).split(/\r?\n/)) {
    const i = l.indexOf('=');
    if (i > 0) env[l.slice(0, i)] = l.slice(i + 1);
  }
  return env;
}
const compiler = ['g++', 'clang++'].find((c: string) => {
    const r = spawnSync(c, ['--version']);
    return !r.error && r.status === 0;
  }),
  vs = compiler ? null : visualStudio();
if (!compiler && !vs) {
  clean();
  console.log(
    'SKIPPED: no g++, clang++ or Visual C++ on this machine (the SlotForge Mega host test is not run). Install g++ (build-essential) or clang to run it.'
  );
  process.exit(0);
}
// (1.1.0) twice: as a Mega, and with SFM_BOARD_UNO as an Uno or Nano (the same core, the board's pins)
let failed = false;
for (const [board, flags] of [
  ['Mega', []],
  ['Uno / Nano', ['-DSFM_BOARD_UNO']]
] as [string, string[]][]) {
  const exe = path.join(dir, (flags.length ? 'unotest' : 'megatest') + (process.platform === 'win32' ? '.exe' : ''));
  const inc = path.join(root, 'firmware', 'SlotForge'),
    src = path.join(__dirname, 'test.cpp');
  const build = compiler
    ? spawnSync(compiler, ['-std=c++11', '-O1', '-Wall', '-Wextra', ...flags, '-I', inc, src, '-o', exe], { encoding: 'utf8' })
    : spawnSync(
        'cl.exe',
        [
          '/nologo',
          '/EHsc',
          '/O1',
          '/W3',
          '/D_CRT_SECURE_NO_WARNINGS',
          ...flags.map(f => f.replace(/^-/, '/')),
          '/I',
          inc,
          src,
          '/Fe:' + exe,
          '/Fo:' + exe + '.obj'
        ],
        { encoding: 'utf8', env: vs! }
      );
  if (build.status !== 0) {
    console.error(`the SlotForge host test (${board}) did not compile:\n` + (build.stdout + build.stderr || String(build.error)));
    clean();
    process.exit(1);
  }
  if (build.stderr) console.log(build.stderr);
  console.log(`\n== ${board}`);
  const run = spawnSync(exe, [], { stdio: 'inherit' });
  if (run.status !== 0) failed = true;
}
clean();
process.exit(failed ? 1 : 0);
