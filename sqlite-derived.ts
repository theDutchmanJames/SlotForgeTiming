'use strict';
// Only disposable projections use this check. Never infer that authoritative
// records, command receipts or identity metadata may be recreated when absent.
function tables(s: any, names: string[]) {
  // any: the working store (sqlite-working.ts, a required class)
  return names.every((name: string) => !!s.statement("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
}
module.exports = { tables };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
