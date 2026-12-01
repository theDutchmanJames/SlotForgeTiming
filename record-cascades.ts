'use strict';
// Shared domain deletion rules; each backend supplies its transaction and lap/counter removal.
const PaddockRecords = require('./paddockrecords');
const schema = require('./schema');
function dependencies(entity: string) {
  const special = {
    tracks: ['sessions', 'fuelrules', 'championships', 'virtualrivalsystems'],
    drivers: ['sessions', 'teams', 'championships', 'multiclasssystems'],
    slotcars: ['sessions'],
    laps: ['sessions'],
    teams: ['championships'],
    raceclasses: ['multiclasssystems']
  };
  return [
    ...new Set<any>([
      entity,
      ...((special as any)[entity] || []),
      ...Object.entries<any>(schema)
        .filter(([, s]) => (s.fields || []).some((f: any) => f.type === 'ref' && f.ref === entity))
        .map(([name]) => name)
    ])
  ];
}
function remove(d: any, entity: string, id: string, removeLapsWhere: any) {
  if (['tracks', 'drivers', 'slotcars', 'laps'].includes(entity))
    for (const s of d.sessions) {
      const key = entity === 'drivers' ? 'driverId' : 'carId';
      const affected =
        entity === 'tracks'
          ? s.trackId === id || d.laps.some((l: any) => l.sessionId === s.id && l.trackId === id)
          : d.laps.some((l: any) => l.sessionId === s.id && (entity === 'laps' ? l.id === id : l[key] === id)) ||
            (entity !== 'laps' &&
              ((s.standings || []).some((row: any) => row[key] === id) ||
                (s.paddockJournal?.heats || []).some((h: any) =>
                  (h.entries || []).some(
                    (e: any) => e[key] === id || (entity === 'drivers' && (e.changes || []).some((change: any) => change.driverId === id))
                  )
                )));
      if (affected) PaddockRecords.withdraw(d, s, 'Timing records were removed from this session.');
    }
  if (entity === 'raceclasses') {
    // Remove current catalogue links, never frozen race/heat/championship history.
    for (const table of ['slotcars', 'drivers', 'teams'])
      d[table].forEach((row: any) => {
        if (row.raceClass === id) row.raceClass = '';
      });
    d.multiclasssystems.forEach((p: any) => {
      p.classes = (p.classes || []).filter((c: any) => c.id !== id);
      p.driverClasses = (p.driverClasses || []).filter((a: any) => a.classId !== id);
    });
  }
  if (entity === 'tracks') {
    const removedSessions = new Set<any>(d.sessions.filter((s: any) => s.trackId === id).map((s: any) => s.id));
    removeLapsWhere((l: any) => l.trackId === id || removedSessions.has(l.sessionId));
    d.sessions = d.sessions.filter((s: any) => s.trackId !== id);
    d.racesetups.forEach((r: any) => {
      if (r.track === id) r.track = '';
    });
    d.fuelrules.forEach((f: any) => {
      if (f.paceTrack === id) {
        f.paceTrack = '';
        f.paceSource = 'constant';
      }
    });
    d.virtualrivalsystems.forEach((v: any) => {
      if (v.trackId === id) v.trackId = '';
    }); // (the replay keeps its laps; the editor asks for a recording with a track again)
  }
  if (entity === 'tracks')
    d.championships.forEach((c: any) =>
      (c.rounds || []).forEach((r: any) => {
        if (r.track === id) r.track = '';
      })
    ); // (a round with no track uses the track of its race setup)
  if (entity === 'teams')
    d.championships.forEach((c: any) =>
      (c.roster || []).forEach((x: any) => {
        if (x.team === id) x.team = '';
      })
    );
  if (entity === 'drivers')
    d.championships.forEach((c: any) => {
      if (Array.isArray(c.roster)) c.roster = c.roster.filter((x: any) => x.driver !== id);
    });
  if (entity === 'drivers') {
    d.multiclasssystems.forEach((p: any) => {
      if (Array.isArray(p.driverClasses)) p.driverClasses = p.driverClasses.filter((a: any) => a.driverId !== id);
    });
    d.teams.forEach((t: any) => {
      if (Array.isArray(t.drivers)) t.drivers = t.drivers.filter((x: string) => x !== id);
    });
    removeLapsWhere((l: any) => l.driverId === id);
    d.sessions.forEach((s: any) => {
      if (Array.isArray(s.standings)) s.standings = s.standings.filter((x: any) => x.driverId !== id);
    });
  }
  if (entity === 'slotcars') {
    removeLapsWhere((l: SF.Lap) => l.carId === id);
    d.sessions.forEach((s: any) => {
      if (Array.isArray(s.standings)) s.standings = s.standings.filter((x: any) => x.carId !== id);
    });
  }
  if (entity === 'laps') removeLapsWhere((l: SF.Lap | SF.LapFields) => l.id === id);
  for (const [table, definition] of Object.entries<any>(schema))
    for (const field of definition.fields || [])
      if (field.type === 'ref' && field.ref === entity) for (const row of d[table] || []) if (row[field.key] === id) row[field.key] = '';
  d[entity] = d[entity].filter((r: any) => r.id !== id);
}
// (2.4) One driver merged into another: the kept driver takes over every lap, result, team place, roster place and class of the duplicate,
// then the duplicate is removed. relabelLapsWhere(pred, patch) lets the backend change the laps so its own caches stay right.
function merge(d: any, fromId: unknown, intoId: unknown, relabelLapsWhere: any) {
  if (typeof fromId !== 'string' || !fromId || typeof intoId !== 'string' || !intoId) throw new Error('Choose two drivers to merge.');
  if (fromId === intoId) throw new Error('A driver cannot be merged into itself.');
  const from = (d.drivers || []).find((r: any) => r.id === fromId),
    into = (d.drivers || []).find((r: any) => r.id === intoId);
  if (!from) throw new Error('The driver to merge was not found.');
  if (!into) throw new Error('The driver to keep was not found.');
  const name = into.name;
  // (a session row is put back field by field when a merge fails: its standings and journal get new objects, never changed in place)
  const relabel = (row: any) => {
    if (!row || row.driverId !== fromId) return row;
    const next = { ...row, driverId: intoId };
    if (Object.hasOwn(row, 'driverName') && name !== undefined) next.driverName = name;
    return next;
  };
  const named = (e: any) => e.driverId === fromId || (e.changes || []).some((change: any) => change.driverId === fromId);
  // (2.4.0 review) every driver link of a result (team members, stints, best lap by, class and heat rows, virtual rivals), as an export follows them
  const T = require('./transfer'),
    linked = (entity: string, row: any) => T.refsOf(entity, row).filter((r: any) => r.entity === 'drivers' && r.get() === fromId);
  for (const s of d.sessions || []) {
    const affected =
      (d.laps || []).some((l: any) => l.sessionId === s.id && l.driverId === fromId) ||
      (s.standings || []).some((row: any) => row.driverId === fromId) ||
      linked('sessions', s).length > 0 ||
      (s.paddockJournal?.heats || []).some((h: any) => (h.entries || []).some(named));
    if (affected) PaddockRecords.withdraw(d, s, 'Timing records were changed in this session.');
  }
  relabelLapsWhere((l: any) => l.driverId === fromId, Object.assign({ driverId: intoId }, name !== undefined ? { driverName: name } : {}));
  for (const s of d.sessions || []) {
    if (Array.isArray(s.standings) && s.standings.some((row: any) => row.driverId === fromId)) s.standings = s.standings.map(relabel);
    if (linked('sessions', s).length) {
      // (2.4.0 review) copies, never changed in place (a failed merge puts the session's own fields back)
      const copy = {};
      for (const k of ['standings', 'classStandings', 'heatResults', 'virtualRivals', 'rivalClassification', 'multiclass'])
        if (s[k] !== undefined) (copy as any)[k] = structuredClone(s[k]);
      linked('sessions', copy).forEach((r: any) => r.set(intoId));
      Object.assign(s, copy);
    }
    const heats = s.paddockJournal?.heats;
    if (Array.isArray(heats) && heats.some(h => (h.entries || []).some(named)))
      s.paddockJournal = {
        ...s.paddockJournal,
        heats: heats.map(h =>
          Array.isArray(h.entries)
            ? {
                ...h,
                entries: h.entries.map((e: any) => {
                  const next = relabel(e);
                  return Array.isArray(e.changes) ? { ...next, changes: e.changes.map(relabel) } : next;
                })
              }
            : h
        )
      };
  }
  (d.teams || []).forEach((t: any) => {
    if (!Array.isArray(t.drivers) || !t.drivers.includes(fromId)) return;
    const out: any[] = [];
    for (const x of t.drivers.map((x: string) => (x === fromId ? intoId : x))) if (x !== intoId || !out.includes(x)) out.push(x);
    t.drivers = out;
  });
  (d.championships || []).forEach((c: any) => {
    if (!Array.isArray(c.roster) || !c.roster.some((x: any) => x.driver === fromId)) return;
    const kept = c.roster.some((x: any) => x.driver === intoId);
    c.roster = kept ? c.roster.filter((x: any) => x.driver !== fromId) : c.roster;
    c.roster.forEach((x: any) => {
      if (x.driver === fromId) x.driver = intoId;
    });
  });
  (d.multiclasssystems || []).forEach((p: any) => {
    if (!Array.isArray(p.driverClasses) || !p.driverClasses.some((a: any) => a.driverId === fromId)) return;
    const kept = p.driverClasses.some((a: any) => a.driverId === intoId);
    p.driverClasses = kept ? p.driverClasses.filter((a: any) => a.driverId !== fromId) : p.driverClasses;
    p.driverClasses.forEach((a: any) => {
      if (a.driverId === fromId) a.driverId = intoId;
    });
  });
  for (const [table, definition] of Object.entries<any>(schema))
    for (const field of definition.fields || [])
      if (field.type === 'ref' && field.ref === 'drivers')
        for (const row of d[table] || []) if (row[field.key] === fromId) row[field.key] = intoId;
  d.drivers = d.drivers.filter((r: any) => r.id !== fromId);
}
module.exports = { remove, merge, dependencies };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
