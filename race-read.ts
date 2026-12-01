'use strict';
const D = require('./dashboard-read'),
  R = require('./reference-read'),
  E = require('./renderer/endurance');
function options(o: any) {
  if (
    !o ||
    typeof o.trackId !== 'string' ||
    !o.setup ||
    typeof o.setup !== 'object' ||
    !Array.isArray(o.rows) ||
    o.rows.length > 4096 ||
    o.rows.some((r: any) => !r || ['driverId', 'carId', 'teamId'].some(k => r[k] !== undefined && typeof r[k] !== 'string')) ||
    typeof o.championship !== 'boolean' ||
    (o.revision !== undefined && typeof o.revision !== 'string')
  )
    throw Error('Invalid race input request.');
  return o;
}
function read(source: any, value: any) {
  const o = options(value);
  if (o.revision !== undefined && o.revision !== source.revision()) throw require('./catalogue-read').stale();
  const setup = E.effective(o.setup),
    one = (entity: string, id?: unknown) => (typeof id === 'string' && id ? source.get(entity, id) : null),
    selected = (entity: string, ids: any) => [...new Set<any>(ids)].map(id => one(entity, id)).filter(Boolean);
  const teams = source.meta('teams'),
    rosters = new Set<any>(o.rows.flatMap((r: any) => teams.find((t: any) => t.id === r.teamId)?.drivers || [])),
    drivers = new Set<any>([...rosters, ...o.rows.map((r: any) => r.driverId)]);
  const allDrivers = source
    .meta('drivers')
    .map((d: any) => (setup.sessionType === 'tokens' || drivers.has(d.id) ? one('drivers', d.id) : d));
  const collections: any = {
    drivers: allDrivers,
    slotcars: selected(
      'slotcars',
      o.rows.map((r: any) => r.carId)
    ),
    teams,
    layouts: selected('layouts', [setup.layout, setup.layout2]),
    audiosets: selected('audiosets', [setup.audioSet])
  };
  for (const [entity, key] of Object.entries({
    penaltysystems: 'penaltySystem',
    fuelrules: 'fuelRules',
    weathersystems: 'weather',
    damagesystems: 'damageSystem',
    tyrewearsystems: 'tyreWear',
    safetycarsystems: 'safetyCar',
    pushsavesystems: 'pushSave',
    bopsystems: 'bopSystem',
    tokensystems: 'tokenSystem'
  }))
    collections[entity] = selected(entity, [setup[key]]);
  const display = require('./display-read').read(source, collections.layouts);
  const teamIds = new Set<any>([...o.rows.map((r: any) => r.teamId), ...display.teamIds]);
  collections.teams = teams.map((t: any) => (teamIds.has(t.id) ? one('teams', t.id) : t));
  for (const entity of ['rowdesigns', 'chartdesigns', 'imagesets']) collections[entity] = display[entity];
  collections.laps = []; // Championship history has its own aggregate reader.
  return { collections, chartIds: display.chartIds, records: D.records(source.laps(o.trackId), o.trackId, setup.sessionType === 'tokens') };
}
function jsonSource(db: any) {
  return {
    ...D.jsonSource(db),
    revision: () => require('./catalogue-read').jsonRevision(db),
    get: (e: string, id: string) => db.getRecord(e, id),
    meta: (e: string) => db.list(e).map((r: any) => R.project(e, r.id, (p: string[]) => p.reduce((x: any, k: string) => x?.[k], r)))
  };
}
module.exports = { options, read, jsonSource };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
