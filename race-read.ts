'use strict';
const D = require('./dashboard-read'),
  R = require('./reference-read'),
  E = require('./renderer/endurance');
function options(o: any): SF.RaceInputRequest {
  // any: untrusted IPC payload (checked here)
  if (
    !o ||
    typeof o.trackId !== 'string' ||
    !o.setup ||
    typeof o.setup !== 'object' ||
    !Array.isArray(o.rows) ||
    o.rows.length > 4096 ||
    o.rows.some(
      (r: Record<string, unknown> | null) => !r || ['driverId', 'carId', 'teamId'].some(k => r[k] !== undefined && typeof r[k] !== 'string')
    ) ||
    typeof o.championship !== 'boolean' ||
    (o.revision !== undefined && typeof o.revision !== 'string')
  )
    throw Error('Invalid race input request.');
  return o;
}
function read(source: any, value: unknown) {
  // any: a store of the records (jsonSource below, or the SQLite one; its rows are read by field)
  const o = options(value);
  if (o.revision !== undefined && o.revision !== source.revision()) throw require('./catalogue-read').stale();
  const setup = E.effective(o.setup),
    one = (entity: string, id?: unknown) => (typeof id === 'string' && id ? source.get(entity, id) : null),
    selected = (entity: string, ids: unknown[]) => [...new Set<unknown>(ids)].map(id => one(entity, id)).filter(Boolean);
  const teams = source.meta('teams'),
    rosters = new Set<unknown>(o.rows.flatMap(r => teams.find((t: SF.Team) => t.id === r.teamId)?.drivers || [])),
    drivers = new Set<unknown>([...rosters, ...o.rows.map(r => r.driverId)]);
  const allDrivers = source
    .meta('drivers')
    .map((d: SF.Driver) => (setup.sessionType === 'tokens' || drivers.has(d.id) ? one('drivers', d.id) : d));
  const collections: Record<string, unknown> = {
    drivers: allDrivers,
    slotcars: selected(
      'slotcars',
      o.rows.map(r => r.carId)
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
  const teamIds = new Set<unknown>([...o.rows.map(r => r.teamId), ...display.teamIds]);
  collections.teams = teams.map((t: SF.Team) => (teamIds.has(t.id) ? one('teams', t.id) : t));
  for (const entity of ['rowdesigns', 'chartdesigns', 'imagesets']) collections[entity] = display[entity];
  collections.laps = []; // Championship history has its own aggregate reader.
  return { collections, chartIds: display.chartIds, records: D.records(source.laps(o.trackId), o.trackId, setup.sessionType === 'tokens') };
}
function jsonSource(db: any) {
  // any: the JSON database (db.ts, a required class)
  return {
    ...D.jsonSource(db),
    revision: () => require('./catalogue-read').jsonRevision(db),
    get: (e: string, id: string) => db.getRecord(e, id),
    meta: (e: string) =>
      db.list(e).map((r: SF.RecordBase) => R.project(e, r.id, (p: string[]) => p.reduce((x: any, k: string) => x?.[k], r))) // any: dynamic key (a part of the record, dug into along a path)
  };
}
module.exports = { options, read, jsonSource };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
