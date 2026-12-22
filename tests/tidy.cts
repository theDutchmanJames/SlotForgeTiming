'use strict';
// A test's own folder (in .tmp-test) goes when the test ends, also when it failed. What Windows still holds at that moment stays: that is no test failure.
//   const dir = tidy(fs.mkdtempSync(...));
const fs = require('node:fs');
module.exports = function tidy(dir: string): string {
  process.on('exit', () => {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {}
  });
  return dir;
};
export type {}; // (TypeScript: a module of its own)
