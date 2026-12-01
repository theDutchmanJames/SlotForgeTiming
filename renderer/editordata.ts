(function (root: any, factory: any) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EditorData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';
  async function choices(api: any, entity: string, kind = 'page') {
    if (!api.editorRead) return api.list(entity);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const items = [];
        let cursor = null;
        do {
          const page: any = await api.editorRead(kind, entity, { cursor });
          items.push(...page.items);
          cursor = page.next;
        } while (cursor);
        return items;
      } catch (error: any) {
        if (attempt === 2 || !(error.code === 'CATALOGUE_CHANGED' || /catalogue changed/i.test(error.message))) throw error;
      }
    }
  }
  function needed(ed: any) {
    const images = new Set(),
      rows = new Set(),
      charts = new Set();
    const scan = (value: any) => {
      if (!value || typeof value !== 'object') return;
      if (typeof value.imageSet === 'string' && value.imageSet && value.imageSet !== 'none') images.add(value.imageSet);
      if (typeof value.chartDesign === 'string') charts.add(value.chartDesign);
      if (value.type === 'leaderboard' && value.opt?.design) rows.add(value.opt.design);
      if (value.kind === 'component' && value.component === 'leaderboard' && value.options?.design) rows.add(value.options.design);
      for (const v of Object.values(value)) if (typeof v === 'object') scan(v);
    };
    scan(ed.draft);
    for (const id of rows) scan(ed.rowDesigns?.find((r: any) => r.id === id));
    return { images, track: [...charts].some(id => ed.chartDesigns?.find((c: any) => c.id === id)?.style === 'track') };
  }
  async function refresh(api: any, ed: any) {
    if (!api.editorRead) return false;
    ed.previewLoads ||= new Map();
    const loads = ed.previewLoads,
      before = ed.previewVersion || 0;
    const load = async (key: string, fetch: any, apply: any) => {
      if (loads.has(key)) {
        await loads.get(key);
        return;
      }
      const task = Promise.resolve()
        .then(fetch)
        .then(value => {
          if (ed.previewLoads !== loads) return;
          apply(value);
          ed.previewVersion = (ed.previewVersion || 0) + 1;
        })
        .catch(error => {
          loads.delete(key);
          throw error;
        });
      loads.set(key, task);
      await task;
    };
    const dependencies = needed(ed);
    for (const id of dependencies.images) {
      if (!ed.imageSets.some((s: any) => s.id === id)) continue;
      await load(
        'image:' + id,
        () => api.getRecord('imagesets', id),
        (row: any) => {
          if (row) ed.imageSets = ed.imageSets.map((s: any) => (s.id === id ? row : s));
        }
      );
    }
    const id = ed.previewTrackId;
    if (dependencies.track && id && ed.previewTracks.some((t: any) => t.id === id))
      await load(
        'track:' + id,
        () => api.editorRead('track', 'tracks', id),
        (row: any) => {
          if (row) ed.previewTracks = ed.previewTracks.map((t: any) => (t.id === id ? { ...t, ...row } : t));
        }
      );
    return ed.previewLoads === loads && (ed.previewVersion || 0) !== before;
  }
  async function load(api: any, ed: any, raceTrackId: any) {
    ed.classDefs = await api.list('raceclasses');
    ed.rowDesigns = await api.list('rowdesigns');
    ed.chartDesigns = await api.list('chartdesigns');
    ed.customWidgets = await api.list('customwidgets');
    ed.previewTracks = await choices(api, 'tracks');
    ed.imageSets = await choices(api, 'imagesets');
    ed.teams = await choices(api, 'teams');
    const sample = (entity: string) => (api.editorRead ? api.editorRead('sample', entity) : api.list(entity));
    ed.drivers = await sample('drivers');
    ed.cars = await sample('slotcars');
    const teams = await sample('teams');
    ed.teams = ed.teams.map((t: any) => ({ ...t, ...teams.find((s: any) => s.id === t.id) }));
    if (ed.previewTrackId === undefined)
      ed.previewTrackId =
        (
          ed.previewTracks.find((t: any) => t.id === raceTrackId && (t.hasTrackDesign || t.trackDesign)) ||
          ed.previewTracks.find((t: any) => t.hasTrackDesign || t.trackDesign)
        )?.id || '';
    ed.previewLoads = new Map();
    await refresh(api, ed);
  }
  async function setupHistory(api: any, kind: string, options: any = {}) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        let cursor = null,
          first;
        const items = [];
        do {
          const page: any = await api.editorRead(kind, kind === 'rival-laps' ? 'laps' : 'sessions', { ...options, cursor });
          first ||= page;
          items.push(...page.items);
          cursor = page.next;
        } while (cursor);
        return { ...first, items, next: null };
      } catch (error: any) {
        if (attempt === 2 || !(error.code === 'CATALOGUE_CHANGED' || /catalogue changed/i.test(error.message))) throw error;
      }
    }
  }
  return { choices, needed, refresh, load, setupHistory };
});
