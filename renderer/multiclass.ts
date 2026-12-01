// Classification is a view of the physical field. It never changes sensor events,
// lane indices, race clocks, pit work or the overall finish condition.
// (TypeScript, phase 2) the race engine, the heats and the profiles are typed when engine.js and race.js are converted: until then these functions take them untyped
const MultiClassLib = (function (root: any) {
  const text = (x?: string | null) =>
    String(x ?? '')
      .trim()
      .slice(0, 100);
  const esc = (x: string | null | undefined) =>
    String(x ?? '').replace(/[&<>"']/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as any)[c]);
  const table = (x: any) =>
    (Array.isArray(x) ? x : String(x || '').split(','))
      .filter(v => String(v).trim() !== '')
      .map(Number)
      .filter(v => Number.isFinite(v) && v >= 0 && v <= 1000)
      .slice(0, 60);
  function cleanAssignments(rows: any) {
    const used = new Set();
    return (Array.isArray(rows) ? rows : [])
      .filter(r => r && text(r.driverId) && text(r.classId) && !used.has(text(r.driverId)) && used.add(text(r.driverId)))
      .map(r => ({ driverId: text(r.driverId), classId: text(r.classId) }));
  }
  const catalogue = (cars: any, defs: any) => defs.filter((c: any) => cars.some((car: any) => car.raceClass === c.id));
  const driverClass = (p: any, id: string) => p?.driverClasses?.find((r: any) => r.driverId === id)?.classId || '';
  function assignedClass(row: any, p: any, db: any) {
    if (row.teamId) {
      const ids = db.teams?.find((t: any) => t.id === row.teamId)?.drivers || [];
      const all = [...new Set([...ids, ...(row.driverId ? [row.driverId] : [])])].map(id => driverClass(p, id));
      return all.length && all[0] && all.every(c => c === all[0]) ? all[0] : '';
    }
    return driverClass(p, row.driverId);
  }
  // (2.4.0) the class chosen for this entry in the race (Home), when it is one of the system's classes
  const chosenClass = (row: any, p: any) =>
    row && row.raceClass && p && p.classes.some((c: any) => c.id === row.raceClass) ? row.raceClass : '';
  const carsFor = (row: any, p: any, db: any) =>
    p?.assignment === 'roster'
      ? db.cars.filter(
          (c: any) => c.raceClass === (chosenClass(row, p) || assignedClass(row, p, db)) && p.classes.some((k: any) => k.id === c.raceClass)
        )
      : db.cars;
  function entryIssues(p: any, rows: any, db: any) {
    if (p?.assignment !== 'roster') return [];
    return rows.flatMap((r: any, i: number) => {
      if (r.absent) return [];
      const cls = chosenClass(r, p) || assignedClass(r, p, db),
        label = r.teamId ? 'Team ' + (i + 1) : 'Entry ' + (i + 1);
      if (!cls || !p.classes.some((c: any) => c.id === cls)) return [label + ' needs a class: choose it here.'];
      const car = db.cars.find((c: any) => c.id === r.carId);
      return !car || car.raceClass !== cls
        ? [label + ' needs a slotcar labelled ' + (p.classes.find((c: any) => c.id === cls)?.name || 'with its assigned class') + '.']
        : [];
    });
  }
  function clean(raw: any = {}) {
    const seen = new Set();
    return {
      name: text(raw.name) || 'New Multi-Class System',
      classes: (Array.isArray(raw.classes) ? raw.classes : [])
        .slice(0, 24)
        .filter((x: any) => x && text(x.id) && !seen.has(x.id) && seen.add(x.id))
        .map((x: any) => ({
          id: text(x.id),
          name: text(x.name),
          color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#63b9db',
          icon: ['car', 'driver', 'layers', 'racesetups', 'none'].includes(x.icon) ? x.icon : 'car',
          points: table(x.points)
        })),
      assignment: ['car', 'driver', 'team', 'roster'].includes(raw.assignment) ? raw.assignment : 'car',
      driverClasses: cleanAssignments(raw.driverClasses),
      heats: raw.heats === 'separate' ? 'separate' : 'mixed',
      pointsMode: ['overall', 'class', 'both'].includes(raw.pointsMode) ? raw.pointsMode : 'both',
      display: ['overall', 'grouped'].includes(raw.display) ? raw.display : 'grouped',
      announcements: raw.announcements !== false
    };
  }
  function freeze(profile: any, definitions: any) {
    if (!profile) return null;
    const p = clean(profile);
    p.classes = p.classes
      .map((c: any) => {
        const d = definitions.find((x: any) => x.id === c.id);
        return d ? { ...c, name: text(d.name), color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : c.color, icon: d.icon || 'car' } : null;
      })
      .filter(Boolean);
    return p;
  }
  function resolve(row: any, p: any, db: any) {
    if (!p) return '';
    if (p.assignment === 'roster') return chosenClass(row, p) || assignedClass(row, p, db);
    if (row.raceClass) return row.raceClass;
    const source =
      p.assignment === 'team'
        ? db.teams?.find((x: any) => x.id === row.teamId)
        : p.assignment === 'driver'
          ? db.drivers?.find((x: any) => x.id === row.driverId)
          : db.cars?.find((x: any) => x.id === row.carId);
    return source?.raceClass || '';
  }
  function validate(p: any, rows: any, setup: Partial<SF.RaceSetup> = {}) {
    if (!p) return [];
    const errors = [];
    if (!p.classes.length) errors.push('Choose at least one class in the Multi-Class System.');
    rows.forEach((r: any, i: number) => {
      if (!r.absent && !p.classes.some((c: any) => c.id === r.raceClass))
        errors.push(`Entry ${i + 1} needs a class included in this system.`);
    });
    // (audit 2026-11) only a race in heats has finals: a plain race keeps a hidden value from when it was heats
    if (p.heats === 'separate' && setup && setup.sessionType === 'heats' && setup.finals && setup.finals !== 'none')
      errors.push('Separate class heats require finals to be off. Overall A/B finals mix classes; use mixed heats for that format.');
    return errors;
  }
  function splitSchedule(schedule: SF.HeatPlace[][], rows: { raceClass?: string }[], p: any) {
    if (!p || p.heats !== 'separate') return schedule;
    return schedule.flatMap((h: SF.HeatPlace[]) =>
      p.classes.map((c: any) => h.filter((e: any) => rows[e.p]?.raceClass === c.id)).filter((h: any) => h.length)
    );
  }
  const out = (c: any) => !!(c.dq || c.retired || c.damageOut || c.dmgOut || c.failOut);
  function decorate(rows: any, p: any, measure: any) {
    if (!p) return rows;
    const by = new Map();
    return rows.map((x: any) => {
      const c = x.car || x,
        cls = !c.virtualRival && p.classes.find((k: any) => k.id === (c.raceClass || x.raceClass));
      if (!cls) return x;
      const a = by.get(cls.id) || [];
      by.set(cls.id, a);
      const leader = a[0],
        v = measure ? measure(x) : { laps: c.laps, time: c.total, best: c.best };
      const z = {
        ...x,
        raceClass: cls.id,
        className: cls.name,
        classColor: cls.color,
        classIcon: cls.icon,
        classPos: out(c) ? null : a.length + 1,
        classBest: c.best ?? null,
        classGap: null
      };
      if (!out(c)) {
        if (!leader) z.classGap = { kind: 'leader', value: 0 };
        else if (v.bestMode)
          z.classGap =
            Number.isFinite(v.best) && Number.isFinite(leader.v.best) ? { kind: 'time', value: Math.max(0, v.best - leader.v.best) } : null;
        else
          z.classGap =
            v.laps !== leader.v.laps
              ? { kind: 'laps', value: Math.max(0, leader.v.laps - v.laps) }
              : Number.isFinite(v.time) && Number.isFinite(leader.v.time)
                ? { kind: 'time', value: Math.max(0, v.time - leader.v.time) }
                : null;
        a.push({ v });
      }
      return z;
    });
  }
  function attach(R: any, cfg: any) {
    if (!cfg.multiclass) return;
    R.multiclass = clean(cfg.multiclass);
    R.cars.forEach((c: any) => {
      const cls = R.multiclass.classes.find((x: any) => x.id === c.raceClass);
      if (cls) Object.assign(c, { className: cls.name, classColor: cls.color });
    });
    // (audit 2026-11, speed) the race screen asks several times per update: the answer is kept while nothing in the result changed, for at most 100 ms
    // (gaps by distance move with the clock). Each caller gets its own copies.
    let memo: any = null;
    const keyOf = () =>
      R.status +
      '|' +
      R.cars
        .map((c: SF.Car) =>
          [
            c.laps.length,
            c.done,
            c.dq,
            c.retired,
            c.dmgOut,
            c.failOut,
            c.outOfFuel,
            c.points,
            c.adjMs,
            c.adjLaps,
            c.adjPoints,
            c.removed?.length,
            c.invalid?.length,
            c.extraMs,
            c.best,
            c.pending?.length,
            c.sector
          ].join(':')
        )
        .join(',');
    R.classStandings = () => {
      const key = keyOf(),
        at = Date.now();
      if (!memo || memo.key !== key || at - memo.at > 100 || at < memo.at) memo = { key, at, rows: classRows() };
      return memo.rows.map((x: any) => ({ ...x }));
    };
    const classRows = () => {
      const rows = decorate(R.standings(), R.multiclass, (x: any) => ({
        laps: R.lapsOf(x.car),
        time: R.timeOf(x.car),
        best: x.car.best,
        bestMode: R.type === 'practice' || R.type === 'qualifying'
      }));
      if (R.distance || R.compare)
        rows.forEach((x: any) => {
          if (x.classPos > 1) {
            const leader = rows.find((y: any) => y.raceClass === x.raceClass && y.classPos === 1);
            const v = leader ? R.distanceGapTo(x.car, leader.car) : null;
            x.classGap = Number.isFinite(v) ? { kind: 'time', value: v } : null;
          }
        });
      const pts = scoreHeat(
        rows.map((x: any) => ({
          ...x.car,
          pos: x.pos,
          laps: R.lapsOf(x.car),
          adjPoints: R.adjOf(x.car).points,
          pluginPoints: R.pluginPointsOf?.(x.car, x.pos) || 0
        })),
        R.multiclass,
        cfg.classPoints || [],
        cfg.classFastestBonus || 0
      );
      return rows.map((x: any) => {
        const times = rows
          .filter((y: any) => y.raceClass === x.raceClass && !out(y.car) && Number.isFinite(y.car.best) && y.car.best > 0)
          .map((y: any) => y.car.best);
        return {
          ...x,
          classBest: times.length ? Math.min(...times) : null,
          classPoints:
            R.multiclass.pointsMode === 'overall' || !cfg.classPoints?.length
              ? null
              : (pts.find((y: { lane: number; points: number }) => y.lane === x.car.lane)?.points ?? null)
        };
      });
    };
    const display = R.displayStandings?.bind(R) || R.standings.bind(R);
    R.displayStandings = () => {
      const cls = new Map<any, any>(R.classStandings().map((x: any) => [x.car, x]));
      return display().map((x: any) =>
        cls.has(x.car) ? { ...cls.get(x.car), ...x, classPos: cls.get(x.car).classPos, classGap: cls.get(x.car).classGap } : x
      );
    };
  }
  function scoreHeat(rows: any, p: any, points: any, bonus = 0) {
    return p.classes.flatMap((cls: any) => {
      const pool = rows.filter((r: any) => r.raceClass === cls.id),
        eligible = pool.filter((r: any) => !out(r)),
        best = eligible.filter((r: any) => Number.isFinite(r.best) && r.best > 0).sort((a: any, b: any) => a.best - b.best)[0],
        pt = cls.points.length ? cls.points : points;
      return pool.map((r: any) => {
        const pos = eligible.indexOf(r) + 1;
        return {
          ...r,
          overallPos: r.pos,
          pos: pos || pool.indexOf(r) + 1,
          classPos: pos || null,
          points: pos ? (pt[pos - 1] || 0) + (r.adjPoints || 0) + (r.pluginPoints || 0) + (r === best ? bonus : 0) : 0,
          bonus: r === best ? bonus : 0
        };
      });
    });
  }
  function heatStandings(H: any, cfg: any, extra: any, create: any) {
    const p = cfg.multiclass;
    if (!p) return [];
    const main = new Map(H.overall(extra).map((x: any) => [x.participant, x.pos]));
    return p.classes.flatMap((cls: any) => {
      // Reuse the existing dropped/best/average heat and final scoring rules.
      const C = create({
        ...cfg,
        resultBy: cfg.classResultBy || cfg.resultBy,
        points: cfg.classPointsTable || cfg.points,
        multiclass: null
      });
      C.idx = H.idx;
      C.finalPlan = H.finalPlan;
      C.results = (extra ? H.results.concat([extra]) : H.results).map((h: any) => ({
        ...h,
        rows: scoreHeat(h.rows, p, cfg.classPointsTable || cfg.points || [], H.scoring.fastestBonus).filter(
          (r: any) => r.raceClass === cls.id
        )
      }));
      const rows = C.overall().filter((r: any) => r.raceClass === cls.id),
        kind = C.kind(rows),
        lead = rows[0]?.score,
        best = rows.filter((r: any) => !r.dq && Number.isFinite(r.best) && r.best > 0).map((r: any) => r.best);
      let place = 0;
      return rows.map((r: any, i: number) => ({
        ...r,
        classPos: r.dq ? null : ++place,
        className: cls.name,
        classColor: cls.color,
        classIcon: cls.icon,
        classPoints: p.pointsMode === 'overall' ? null : r.scorePoints,
        classBest: best.length ? Math.min(...best) : null,
        classGap: r.dq
          ? null
          : i === 0
            ? { kind: 'leader', value: 0 }
            : Number.isFinite(r.score) && Number.isFinite(lead)
              ? { kind, value: Math.max(0, kind === 'time' ? r.score - lead : lead - r.score) }
              : null,
        overallPos: main.get(r.participant)
      }));
    });
  }
  function scopedSession(s: any, id: string) {
    if (!s?.multiclass?.classes?.some((c: any) => c.id === id)) return { ...s, standings: [], classScope: id };
    const source = s.classStandings?.length ? s.classStandings : s.standings || [];
    return {
      ...s,
      classScope: id,
      standings: source
        .filter((r: any) => r.raceClass === id && !r.virtualRival)
        .map((r: any, i: number) => ({ ...r, pos: r.classPos || i + 1 }))
    };
  }
  // A compact finished-event view. Send totals, not a second full lap history,
  // to viewers; the last heat's engine does not represent the whole field.
  function eventRows(H: any, people: any, laps: any, spent: number[][], extras = new Map()) {
    const S = typeof module !== 'undefined' ? require!('./stats.js') : root.Stats;
    const rows = H.overall(),
      classes = H.classOverall(),
      kind = H.kind(rows),
      lead = rows[0]?.score;
    return rows.map((r: any) => {
      const p = people[r.participant] || {},
        mine = laps.filter((l: any) => (p.asTeam ? l.teamId === p.teamId : l.driverId === p.driverId && (!p.carId || l.carId === p.carId)));
      const valid = mine.filter((l: any) => !l.invalid && !l.tooSlow && !l.late && l.time > 0),
        times = valid.filter((l: any) => !l.pit).map((l: any) => l.time),
        extra = extras.get(r.participant);
      const cls = classes.find((c: any) => c.participant === r.participant),
        gap =
          r.pos === 1
            ? { kind: 'leader', value: 0 }
            : Number.isFinite(r.score) && Number.isFinite(lead)
              ? { kind, value: Math.max(0, kind === 'time' ? r.score - lead : lead - r.score) }
              : null;
      return {
        ...p,
        dq: !!r.dq,
        retired: !!r.retired,
        participant: r.participant,
        pos: r.pos,
        aggregate: true,
        lane: r.participant,
        driverName: p.asTeam ? p.teamName : p.driverName,
        raceClass: r.raceClass,
        className: cls?.className,
        classColor: cls?.classColor,
        classIcon: cls?.classIcon,
        classPos: cls?.classPos,
        classPoints: cls?.classPoints,
        classBest: cls?.classBest,
        classGap: cls?.classGap,
        gap: r.pos === 1 ? '' : gapText(gap),
        resultStats: {
          laps: r.laps,
          total: spent.find((x: number[]) => x[0] === r.participant)?.[1] ?? null,
          best: r.best,
          average: times.length ? times.reduce((a: number, b: number) => a + b, 0) / times.length : null,
          consistency: S.consistency(valid.filter((l: any) => !l.pit).map((l: any) => l.time)),
          penalties: extra?.pen || 0,
          invalid: mine.filter((l: any) => l.invalid).length,
          pit: mine.filter((l: any) => l.pit).length
        }
      };
    });
  }
  function view(rows: any, mode: string, id: string) {
    if (mode === 'class')
      return rows
        .filter((x: any) => (x.raceClass || x.car?.raceClass) === id)
        .sort((a: any, b: any) => (a.classPos || 999) - (b.classPos || 999));
    if (mode === 'grouped')
      return rows
        .slice()
        .sort((a: any, b: any) => (a.className || '~').localeCompare(b.className || '~') || (a.classPos || 999) - (b.classPos || 999));
    return rows;
  }
  const gapText = (g: any) =>
    !g
      ? '—'
      : g.kind === 'leader'
        ? 'Class leader'
        : g.kind === 'laps'
          ? `+${g.value} lap${g.value === 1 ? '' : 's'}`
          : g.kind === 'points'
            ? `−${Math.round(g.value * 100) / 100} pts`
            : g.kind === 'distance'
              ? `+${Math.round(g.value * 100) / 100} m`
              : `+${(g.value / 1000).toFixed(3)}`;
  const badge = (x: any) =>
    x?.className
      ? `<span class="mc-badge" style="--mc:${esc(x.classColor)}">${x.classIcon && x.classIcon !== 'none' && root.Icons ? root.Icons.svg(x.classIcon, { size: 14 }) : ''}${esc(x.className)}</span>`
      : '';
  function resultsHtml(rows: any, p: any, winners = false) {
    if (!p) return '';
    const lists = p.classes
      .map((cls: any) => ({ cls, rows: rows.filter((r: any) => (r.raceClass || r.car?.raceClass) === cls.id) }))
      .filter((g: any) => g.rows.length);
    return `<section class="mc-results"><h3>${winners ? 'Class winners' : 'Class classification'}</h3><div class="mc-results-grid">${lists
      .map(({ cls, rows }: any) => {
        const list = winners
          ? rows.filter((x: any) => x.classPos === 1 && (Array.isArray(x.car?.laps) ? x.car.laps.length : Number(x.laps)) > 0).slice(0, 1)
          : rows;
        return `<article style="--mc:${esc(cls.color)}"><h4>${esc(cls.name)}</h4>${list.length ? list.map((x: any) => `<div class="mc-result-row"><b>${x.classPos || '—'}. ${esc(x.car?.driverName || x.teamName || x.driverName)}</b><span>${winners ? 'Class winner' : gapText(x.classGap)}</span>${Number.isFinite(x.classPoints) && p.pointsMode !== 'overall' ? `<strong>${x.classPoints} class points</strong>` : ''}</div>`).join('') : 'No classified finisher'}</article>`;
      })
      .join('')}</div></section>`;
  }
  const api = {
    clean,
    catalogue,
    driverClass,
    assignedClass,
    carsFor,
    entryIssues,
    freeze,
    resolve,
    validate,
    splitSchedule,
    decorate,
    attach,
    scoreHeat,
    heatStandings,
    scopedSession,
    eventRows,
    view,
    gapText,
    badge,
    resultsHtml,
    table
  };
  root.MultiClass = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var MultiClass: typeof MultiClassLib;
