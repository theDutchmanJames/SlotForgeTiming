'use strict';
const Compose = require('./renderer/widgetcompose');
// Follow the same explicit references consumed by Widgets.resolveOpt, Timing
// and ChartWidgets. Inline pictures/compositions stay in their owning document.
function read(source: any, layouts: any) {
  const ids = { rowdesigns: new Set<any>(), chartdesigns: new Set<any>(), imagesets: new Set<any>(), teams: new Set<any>() },
    rows = [];
  const add = (entity: string, id?: unknown) => {
    if (typeof id === 'string' && id) (ids as any)[entity].add(id);
  };
  function widget(w: any, depth = 0) {
    if (depth > 32) throw Error('Widget composition nesting is too deep.');
    if (!w || typeof w !== 'object') return;
    const o = w.opt || {};
    add('imagesets', o.imageSet);
    if (w.type === 'leaderboard') add('rowdesigns', o.design);
    if (w.type === 'racechart') add('chartdesigns', o.chartDesign);
    if (['teamname', 'teampicture'].includes(w.type)) add('teams', o.team);
    if (['textlane', 'textrace'].includes(w.type) && o.composition) {
      const visit = (n: any) => {
        if (!n) return;
        if (n.kind === 'component') widget({ type: n.component, opt: n.options }, depth + 1);
        for (const c of n.children || []) visit(c);
      };
      visit(Compose.clean(o.composition).root);
    }
  }
  for (const layout of layouts || []) for (const w of layout.widgets || []) widget(w);
  // A set iterator also visits newly discovered row references and terminates on
  // repeated/deleted IDs. Normal row editors disallow nested leaderboards.
  for (const id of ids.rowdesigns) {
    const row = source.get('rowdesigns', id);
    if (row) {
      rows.push(row);
      for (const w of row.widgets || []) widget(w);
    }
  }
  const selected = (entity: string) => [...(ids as any)[entity]].map(id => source.get(entity, id)).filter(Boolean);
  return {
    rowdesigns: rows,
    chartdesigns: selected('chartdesigns'),
    imagesets: selected('imagesets'),
    teamIds: [...ids.teams],
    chartIds: [...ids.chartdesigns]
  };
}
function charts(source: any, ids: unknown) {
  if (!Array.isArray(ids) || ids.length > 4096 || ids.some(id => typeof id !== 'string' || !id)) throw Error('Invalid chart selection.');
  return [...new Set<any>(ids)].map(id => source.get('chartdesigns', id)).filter(Boolean);
}
module.exports = { read, charts };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
