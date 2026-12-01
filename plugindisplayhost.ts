const D = require('./renderer/plugindisplay');
class DisplayHost {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare busy: any;
  declare last: any;
  declare runtime: any;
  constructor(runtime: any) {
    this.runtime = runtime;
    this.busy = false;
    this.last = 0;
  }
  catalog() {
    return this.runtime.store.state.plugins
      .filter((p: any) => p.current.manifest.display)
      .map((p: any) => ({
        id: p.current.manifest.id,
        name: p.current.manifest.name,
        version: p.current.manifest.version,
        state: this.runtime.state(p.current.manifest.id).state,
        display: p.current.manifest.display
      }));
  }
  resolve(r: any) {
    if (
      !r ||
      !['widgets', 'pages', 'tools'].includes(r.kind) ||
      Object.keys(r).some(k => !['key', 'plugin', 'item', 'kind', 'lane', 'settings'].includes(k))
    )
      throw Error('Unknown contribution kind or field.');
    if (typeof r.plugin !== 'string' || r.plugin.length > 80 || typeof r.item !== 'string' || r.item.length > 40)
      throw Error('Invalid contribution identity.');
    const p = this.runtime.store.get(r.plugin),
      d = p.current.manifest.display?.[r.kind].find((x: any) => x.id === r.item);
    if (!d) throw Error('Plugin contribution is missing.');
    if (
      r.kind === 'widgets' &&
      ((d.scope === 'lane' && (!Number.isInteger(r.lane) || r.lane < 0 || r.lane > 7)) || (d.scope === 'race' && r.lane !== null))
    )
      throw Error('Widget lane does not match its scope.');
    const raw = r.settings || {};
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid contribution inputs.');
    const current =
      r.kind === 'widgets'
        ? Object.fromEntries(Object.entries<any>(raw).filter(([key]) => d.settings.some((f: any) => f.id === key)))
        : raw;
    return { ...r, settings: D.inputs(d.settings, current) };
  }
  async render(snapshot: any, requests: any) {
    if (this.busy || Date.now() - this.last < 200) throw Error('Display refresh is already in progress.');
    if (!Array.isArray(requests) || requests.length > 32) throw Error('Display request limit is 32.');
    const clean = D.cleanSnapshot(snapshot);
    this.busy = true;
    this.last = Date.now();
    try {
      const groups = new Map<any, any>(),
        result = {};
      for (const r of requests) {
        if (typeof r?.key !== 'string' || r.key.length > 4000 || ['__proto__', 'constructor', 'prototype'].includes(r.key))
          throw Error('Invalid display key.');
        if (r.kind === 'tools') throw Error('Tools require an explicit action.');
        try {
          const c = this.resolve(r);
          if (!groups.has(c.plugin)) groups.set(c.plugin, []);
          groups.get(c.plugin).push(c);
        } catch (e: any) {
          (result as any)[r.key] = { error: e.message };
        }
      }
      await Promise.all(
        [...groups].map(async ([id, items]) => {
          try {
            const views = await this.runtime.display(id, { snapshot: clean, requests: items });
            if (!Array.isArray(views) || views.length !== items.length) throw Error('Plugin returned an incomplete display.');
            items.forEach((r: any, i: number) => {
              try {
                (result as any)[r.key] = { view: D.view(views[i]) };
              } catch (e: any) {
                (result as any)[r.key] = { error: e.message };
              }
            });
          } catch (e: any) {
            items.forEach((r: any) => {
              (result as any)[r.key] = { error: e.message };
            });
          }
        })
      );
      if (JSON.stringify(result).length > 128000)
        return Object.fromEntries(
          requests.map(r => [r.key, { error: 'Combined plugin displays exceed 128 KB. Use fewer or simpler widgets.' }])
        );
      return result;
    } finally {
      this.busy = false;
    }
  }
  async tool(request: any) {
    const r = this.resolve({ ...request, kind: 'tools' });
    if (this.runtime.timing?.uses(r.plugin)) throw Error('Disconnect this timing plugin before running tools.');
    return D.view(await this.runtime.display(r.plugin, { tool: r }));
  }
}
module.exports = { DisplayHost };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
