// Championship points (1.56.0): what a race gives to the drivers and the teams of a championship, the standings, and what the panel after a race says.
// Pure rules (no screen in here); the rules themselves are in the championship record (championship.js: the table, the bonuses, the dropped results, the teams, the ties).
// - The points of a race come from the saved result of the session (its standings) and from the qualifying session of the same round (for the pole bonus).
//   They are worked out when they are asked for, from the sessions that are awarded, so the standings are always what the saved sessions say.
// - A session is awarded by a flag in its tag (champ.awarded = the time). A session that is awarded counts; a session that is not awarded does not (yet).
//   champ.off = true takes a session out of the championship altogether ("Do not count this race").
// - Only a race gives points. A driver who is not in the roster (from the round he joins) is a guest. A car that is out (disqualified, retired, out by damage or a failure) gets no points
//   for its place; it still gets the bonus for starting (not when it was disqualified).
// - A race that was driven by teams (an Endurance Race, a heat race for teams) is scored too (1.57.0): the team is the entrant, it gets the points of its place once (in the Teams standings),
//   and the drivers who drove for it get points in the Drivers standings by the rule teamRace (every driver gets the points of the place, the drivers share them by their laps, or only the team
//   gets them). The bonuses go to the team and to the driver who earned them (the fastest lap: the driver who set it; the pole: the pole sitter if he drove; the start: every driver who drove).
// (TypeScript, phase 2) the heats, the race engine, the championship records and the options of the callers are typed when engine.js, race.js and
// championshipui.js are converted: until then these functions take them untyped
const ChampPtsLib = (function (root: any) {
  const C = typeof module !== 'undefined' ? require!('./championship.js') : root.Champ;

  const round2 = (n: number) => Math.round(n * 100) / 100;
  // 26, 12.5, 0.25 (at most two decimals, no trailing zeros)
  const fmt = (n: string | number) => String(round2(Number(n) || 0) || 0);
  // +14, −5, 0
  const signed = (n: number) => {
    const v = round2(Number(n) || 0);
    return v > 0 ? '+' + fmt(v) : v < 0 ? '−' + fmt(-v) : '0';
  };
  // "A", "A and B", "A, B and C", "A, B and 2 more"
  function joinNames(list: any, max?: number) {
    const l = list.filter(Boolean),
      m = max || 3;
    if (l.length <= 1) return l.join('');
    if (l.length <= m) return l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
    return l.slice(0, m - 1).join(', ') + ' and ' + (l.length - (m - 1)) + ' more';
  }

  // What a race of teams gives (1.57.0), in words, for the panel after a race and for the standings. `noMin`: without the sentence about the minimum share of the laps.
  function teamRaceText(c: any, noMin?: boolean) {
    const t =
      (
        {
          every:
            'A race of teams gives the team the points of its place (in the Teams standings, once) and every driver who drove for it the same points (in the Drivers standings).',
          split:
            'A race of teams gives the team the points of its place (in the Teams standings, once); the drivers who drove for it share these points by their laps (in the Drivers standings).',
          team: 'A race of teams gives the points of its place to the team (in the Teams standings). The drivers get no points from it.'
        } as any
      )[c.teamRace] || '';
    return (
      t +
      (!noMin && c.teamMin > 0 && c.teamRace !== 'team'
        ? ` A driver who drove less than ${c.teamMin}% of the laps of his team gets nothing.`
        : '')
    );
  }

  // A race gives its full points (100), or a part of them (a sprint: 50). The rounding of the part is a rule of the championship.
  function scaled(raw: number, share: number, mode: string) {
    if (!share) return 0;
    if (share === 100) return round2(raw);
    const v = (raw * share) / 100;
    switch (mode) {
      case 'up':
        return Math.ceil(v - 1e-9);
      case 'down':
        return Math.floor(v + 1e-9);
      case 'none':
        return round2(v);
      default:
        return Math.floor(v + 0.5 + 1e-9);
    }
  }

  const outOf = (r: any) => !!(r.dq || r.retired || r.damageOut || r.failureOut);
  // the rows of a session that are drivers, in the order of the result
  const driverRows = (s: any) =>
    (s && Array.isArray(s.standings) ? s.standings : [])
      .filter((r: any) => r && r.driverId && !r.asTeam)
      .slice()
      .sort((a: any, b: any) => (Number(a.pos) || 0) - (Number(b.pos) || 0));
  // 1.57.0: every row of a session that can score (a driver, or a team that raced as a team), in the order of the result
  const entrantsOf = (s: any) =>
    (s && Array.isArray(s.standings) ? s.standings : [])
      .filter((r: any) => r && (r.asTeam || r.driverId))
      .slice()
      .sort((a: any, b: any) => (Number(a.pos) || 0) - (Number(b.pos) || 0));
  const entrantName = (r: any) => (r.asTeam ? r.teamName || r.driverName || '' : r.driverName || '');
  const OUT_TEXT = (r: any) => (r.dq ? 'DQ' : r.retired ? 'Out' : r.damageOut ? 'Out (damage)' : r.failureOut ? 'Out (failure)' : '');

  // The qualifying session of a round that was driven (the last one, when there are more): the saved session, or null.
  function qualifyingOf(c: any, sessions: any, ri: number, driven?: Map<unknown, unknown>) {
    const r = c.rounds[ri];
    if (!r) return null;
    const done = driven || C.driven(c, sessions);
    for (let k = r.sessions.length - 1; k >= 0; k--) {
      const d = done.get(C.keyOf(r.id, r.sessions[k].id));
      if (d && d.champ && d.champ.kind === 'qualifying') return d;
    }
    return null;
  }
  // the roster entries by driver
  const rosterOf = (c: any) => new Map<any, any>(c.roster.map((x: any, i: number) => [x.driver, { ...x, order: i }]));

  // The result of one saved race: who gets what.
  // { ok: true, ri, round, share, rows: [entrant], contrib, guests: [names], fastest, pole }
  // an entrant: { kind: 'driver' | 'team', driverId, teamId, name, shown, place, out, outText, guest, best, base, fastest, pole, start, raw, pts, members }
  //   (members: only for a team that raced as a team, the drivers who drove for it: { driverId, name, laps, guest, base, fastest, pole, start, raw, pts })
  // contrib: Map(driverId -> { pts, fast, places }) = what the Drivers standings get from this race (a driver can be in more than one row: the heats of a race of teams)
  // or { ok: false, reason: 'notfound' | 'practice' | 'qualifying' | 'noshare' | 'none' }.
  // `qual` is the saved qualifying session of the round, or null.
  function sessionResult(c: any, s: any, qual: any) {
    if (s?.multiclass?.pointsMode === 'class' && !s.classScope) return { ok: false, reason: 'noshare' };
    if (s?.classScope) {
      if (s.multiclass?.pointsMode === 'overall') return { ok: false, reason: 'noshare' };
      const t = s.multiclass?.classes?.find((x: any) => x.id === s.classScope)?.points;
      if (t?.length) c = { ...c, pointsMode: 'table', points: t };
    }
    const tag = s && s.champ,
      at = C.find(c, tag);
    if (!at) return { ok: false, reason: 'notfound' };
    if (tag.kind !== 'race') return { ok: false, reason: tag.kind === 'practice' || tag.kind === 'qualifying' ? tag.kind : 'none' };
    const share = c.rounds[at.ri].sessions[at.si].share; // (the share that the championship says now, so that a correction to the championship counts for races that were driven)
    if (!share) return { ok: false, reason: 'noshare' };
    const all = entrantsOf(s),
      round = at.ri + 1,
      by = rosterOf(c);
    const teamsIn = new Set(c.roster.filter((x: any) => x.team && x.from <= round).map((x: any) => x.team)); // (the teams of the championship in this round)
    const driverCounts = (id: string) => {
      const x = by.get(id);
      return !!x && x.from <= round;
    };
    const counts = (r: any) => (r.asTeam ? !!r.teamId && teamsIn.has(r.teamId) : driverCounts(r.driverId));
    const list = c.guestRule ? all.filter(counts) : all; // (a guest who is not counted at all, or who keeps his place and gives the points to nobody)
    const guests = c.guestRule ? all.filter((r: any) => !counts(r)).map(entrantName) : [];
    const fin = list.filter((r: any) => !outOf(r));
    const placeOf = new Map<any, any>(fin.map((r: any, i: number) => [r, i + 1]));
    // fastest lap: the best lap of the finishers; the bonus is for him only when he finishes in the first places
    const lapsOf = fin.filter((r: any) => Number(r.best) > 0);
    const fastRow = lapsOf.length ? lapsOf.reduce((a: any, b: any) => (Number(b.best) < Number(a.best) ? b : a)) : null;
    const fastGets = !!(fastRow && c.bonusFast > 0 && counts(fastRow) && placeOf.get(fastRow) <= c.bonusFastTop);
    // pole: the fastest of the qualifying session (of the roster, when guests are not counted); he has to start the race (for a team: the team of the pole sitter has to start it)
    const qrows = driverRows(qual).filter((r: any) => Number(r.best) > 0),
      qpool = c.guestRule ? qrows.filter((r: any) => driverCounts(r.driverId)) : qrows,
      poleQ = qpool[0] || null;
    const poleTeam = poleQ ? (by.get(poleQ.driverId) || {}).team || poleQ.teamId || '' : '';
    const poleRow = poleQ
      ? list.find((r: any) => (r.asTeam ? !!poleTeam && r.teamId === poleTeam : r.driverId === poleQ.driverId)) || null
      : null;
    const poleGets = !!(poleRow && c.bonusPole > 0 && counts(poleRow) && !poleRow.dq);
    const scale = (raw: number) => scaled(raw, share, c.sprintRound);
    const rows = list.map((r: any, i: number) => {
      const team = !!r.asTeam,
        guest = !counts(r),
        out = outOf(r),
        place = out ? 0 : placeOf.get(r);
      let base = 0,
        fastest = 0,
        pole = 0,
        start = 0;
      if (!guest) {
        if (!out)
          base =
            (c.pointsMode === 'beaten' ? list.length - 1 - i : place <= c.points.length ? c.points[place - 1] : c.pointsRest) +
            (Number.isFinite(r.pluginPoints) ? r.pluginPoints : 0);
        if (fastGets && r === fastRow) fastest = c.bonusFast;
        if (poleGets && r === poleRow) pole = c.bonusPole;
        if (!r.dq) start = c.bonusStart;
      }
      const raw = round2(base + fastest + pole + start);
      const row = {
        ...(r.pluginPoints !== undefined ? { pluginPoints: guest || out ? 0 : r.pluginPoints } : {}),
        kind: team ? 'team' : 'driver',
        driverId: team ? '' : r.driverId,
        teamId: team ? r.teamId || '' : '',
        name: entrantName(r),
        shown: i + 1,
        place,
        out,
        outText: OUT_TEXT(r),
        guest,
        best: Number(r.best) > 0 ? Number(r.best) : 0,
        base,
        fastest,
        pole,
        start,
        raw,
        pts: guest ? 0 : scale(raw)
      };
      if (team) (row as any).members = membersOf(r, row);
      return row;
    });
    // the drivers of a team that raced as a team: who drove (with a minimum share of the laps of the team, when the championship says so), and what each of them gets
    function membersOf(r: any, row: any) {
      const ds = (Array.isArray(r.drivers) ? r.drivers : []).filter(
        (d: any) => d && d.driverId && ((Number(d.laps) || 0) > 0 || (Number(d.ms) || 0) > 0)
      );
      const total = ds.reduce((a: number, d: any) => a + (Number(d.laps) || 0), 0),
        min = c.teamMin || 0;
      const eligible = ds.filter((d: any) => !min || (Number(d.laps) || 0) * 100 >= min * total); // (a team with no lap at all: nobody is short, everyone who drove counts)
      const eligLaps = eligible.reduce((a: number, d: any) => a + (Number(d.laps) || 0), 0);
      return ds.map((d: any) => {
        const laps = Number(d.laps) || 0,
          ok = eligible.includes(d),
          guest = !driverCounts(d.driverId) || row.guest,
          gets = ok && !guest && c.teamRace !== 'team';
        let base = 0,
          fastest = 0,
          pole = 0,
          start = 0;
        if (gets) {
          base = c.teamRace === 'split' ? round2(eligLaps > 0 ? (row.base * laps) / eligLaps : row.base / eligible.length) : row.base;
          if (row.fastest > 0 && r.bestBy === d.driverId) fastest = row.fastest;
          if (row.pole > 0 && poleQ && poleQ.driverId === d.driverId) pole = row.pole;
          start = row.start;
        }
        const raw = round2(base + fastest + pole + start);
        return {
          driverId: d.driverId,
          name: d.driverName || '',
          laps,
          guest,
          short: !ok,
          noPoints: c.teamRace === 'team',
          base,
          fastest,
          pole,
          start,
          raw,
          pts: gets ? scale(raw) : 0
        };
      });
    }
    // what the Drivers standings get: a driver entrant, and every driver of a team that raced as a team
    const contrib = new Map<any, any>();
    const give = (id: string, pts: number, fast: boolean, place: number) => {
      const k = contrib.get(id) || { pts: 0, fast: false, places: [] };
      k.pts = round2(k.pts + pts);
      if (fast) k.fast = true;
      if (place > 0) k.places.push(place);
      contrib.set(id, k);
    };
    rows.forEach((x: any) => {
      if (x.guest) return;
      if (x.kind === 'driver') give(x.driverId, x.pts, x.fastest > 0, x.place);
      else if (c.teamRace !== 'team')
        x.members.forEach((m: any) => {
          if (!m.guest && !m.short) give(m.driverId, m.pts, m.fastest > 0, x.place);
        });
    });
    const fname =
      fastRow && fastRow.asTeam
        ? ((fastRow.drivers || []).find((d: any) => d && d.driverId === fastRow.bestBy) || {}).driverName || ''
        : '';
    return {
      ok: true,
      ri: at.ri,
      round,
      share,
      rows,
      contrib,
      guests,
      fastest: fastRow
        ? {
            driverId: fastRow.asTeam ? fastRow.bestBy || '' : fastRow.driverId,
            name: fastRow.asTeam ? fname || entrantName(fastRow) : fastRow.driverName || '',
            team: fastRow.asTeam ? entrantName(fastRow) : '',
            ms: Number(fastRow.best),
            got: fastGets,
            shown: list.indexOf(fastRow) + 1
          }
        : null,
      pole: poleQ
        ? {
            driverId: poleQ.driverId,
            name: poleQ.driverName || '',
            team: poleRow && poleRow.asTeam ? entrantName(poleRow) : '',
            ms: Number(poleQ.best),
            got: poleGets
          }
        : null
    };
  }

  // the results the championship has in it: the awarded sessions, one for every session of a round (the latest, when a session was driven more than once and awarded more than once)
  function awardedOf(c: any, sessions: any) {
    const out = new Map<any, any>();
    (Array.isArray(sessions) ? sessions : []).forEach(s => {
      const t = s && s.champ;
      if (!t || t.id !== c.id || !t.awarded || t.off || !C.find(c, t)) return;
      const k = C.keyOf(t.roundId, t.sessionId),
        old = out.get(k);
      if (!old || String(s.date || '') >= String(old.date || '')) out.set(k, s);
    });
    return out;
  }

  // the dropped results: in a list of cells in the order of the rounds, the worst ones (the earlier round first when they are equal) are marked, leaving `keep` results
  function drop(cells: any, keep: number) {
    const sc = cells.filter((x: any) => x.state === 'score'),
      n = sc.length - keep;
    if (n <= 0) return;
    sc.map((x: any, i: number) => ({ x, i }))
      .sort((a: any, b: any) => a.x.pts - b.x.pts || a.i - b.i)
      .slice(0, n)
      .forEach((e: any) => {
        e.x.dropped = true;
      });
  }
  const sumOf = (cells: any) => round2(cells.reduce((a: number, x: any) => a + (x.state === 'score' && !x.dropped ? x.pts : 0), 0));
  // more is better, the first place counts most: [wins, seconds, thirds, ...]
  const vecCmp = (a: any, b: any) => {
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
      const d = (b[i] || 0) - (a[i] || 0);
      if (d) return d;
    }
    return 0;
  };
  const raceSessions = (c: any, ri: number, setups: SF.RaceSetup[]) =>
    c.rounds[ri].sessions.filter(
      (s: any) => s.share > 0 && (!setups || C.kindOf(setups.find((x: SF.RaceSetup) => x.id === s.setup)) === 'race')
    );

  // The standings of a championship, from its saved sessions. ctx (all optional): drivers, teams (the lists from the database, for the names), setups (to know which rounds have a race).
  // { cols: [{ ri, label, decided }], drivers: [row], teams: [row] | null, board: [round], decided, last, dropNote, results }
  // a driver row: { id, name, team, teamName, from, pos, cells: [{ state: 'open' | 'na' | 'score', pts, dropped, fast }], total, behind, wins, places, qplaces }
  function standings(c: any, sessions: any, ctx: any): any {
    ctx = ctx || {};
    if (ctx.classId) {
      const M = typeof module !== 'undefined' ? require!('./multiclass.js') : root.MultiClass;
      const scoped = (sessions || []).map((s: any) => M.scopedSession(s, ctx.classId));
      const result: any = standings(c, scoped, { ...ctx, classId: '' });
      const ids = new Set(
          scoped
            .flatMap((s: any) => s.standings || [])
            .flatMap((r: any) => [r.driverId, ...(r.drivers || r.stints || []).map((x: any) => x.driverId)])
        ),
        teams = new Set(
          scoped
            .flatMap((s: any) => s.standings || [])
            .map((r: any) => r.teamId)
            .filter(Boolean)
        );
      result.drivers = result.drivers.filter((r: any) => ids.has(r.id)).map((r: any, i: number) => ({ ...r, pos: i + 1 }));
      if (result.teams)
        result.teams = result.teams
          .filter((r: any) => teams.has(r.id) || result.drivers.some((d: any) => d.team === r.id))
          .map((r: any, i: number) => ({ ...r, pos: i + 1 }));
      return result;
    }
    const list = Array.isArray(sessions) ? sessions : [],
      aw = awardedOf(c, list),
      by = rosterOf(c);
    const roundRes = c.rounds.map(() => []),
      done = C.driven(c, list),
      quals = c.rounds.map((_: any, ri: number) => qualifyingOf(c, list, ri, done));
    c.rounds.forEach((r: any, ri: number) => {
      const qual = quals[ri];
      r.sessions.forEach((ses: any) => {
        const s = aw.get(C.keyOf(r.id, ses.id));
        if (!s) return;
        const res = sessionResult(c, s, qual);
        if (res.ok) roundRes[ri].push(res);
      });
    });
    const cols: any[] = [];
    c.rounds.forEach((r: any, ri: number) => {
      const decided = roundRes[ri].length > 0;
      if (decided || (ctx.setups ? raceSessions(c, ri, ctx.setups).length > 0 : r.sessions.some((s: any) => s.share > 0)))
        cols.push({ ri, label: 'R' + (ri + 1), name: C.roundLabel(c, ri), decided });
    });
    const decidedN = cols.filter(x => x.decided).length,
      // (2.4.0 review: "Best N of total": the N best results of the season count, so the points tally as the season goes and a result is only dropped
      // once a driver has more than N; before, the drops were taken from the rounds raced so far and points vanished mid-season)
      keep = c.drops > 0 ? Math.max(1, cols.length - c.drops) : Infinity;
    const names = new Map<any, any>(),
      tnames = new Map<any, any>();
    roundRes.forEach((rs: any) =>
      rs.forEach((res: any) =>
        res.rows.forEach((x: any) => {
          if (x.kind === 'team') {
            if (x.name && x.teamId) tnames.set(x.teamId, x.name);
            (x.members || []).forEach((m: any) => {
              if (m.name) names.set(m.driverId, m.name);
            });
          } else if (x.name) names.set(x.driverId, x.name);
        })
      )
    );
    const nameOf = (id: string) => {
      const d = (ctx.drivers || []).find((x: any) => x.id === id);
      return (d && d.name) || names.get(id) || '(removed driver)';
    };
    const teamName = (id: string) => {
      const t = (ctx.teams || []).find((x: any) => x.id === id);
      return (t && t.name) || tnames.get(id) || '(removed team)';
    };
    // the places in qualifying of a round (the same list as for the pole: the roster, or everybody when guests keep their place)
    const qplaceOf = (ri: number, id: string) => {
      const q = quals[ri];
      if (!q) return 0;
      const rows = driverRows(q).filter((r: any) => Number(r.best) > 0),
        pool = c.guestRule
          ? rows.filter((r: any) => {
              const x = by.get(r.driverId);
              return !!x && x.from <= ri + 1;
            })
          : rows;
      return pool.findIndex((r: any) => r.driverId === id) + 1;
    };
    const drivers = c.roster.map((x: any, order: number) => {
      const cells = cols.map(col => {
        if (!col.decided) return { state: 'open' };
        if (x.from > col.ri + 1) return { state: 'na' };
        let pts = 0,
          fast = false;
        roundRes[col.ri].forEach((res: any) => {
          const k = res.contrib.get(x.driver);
          if (k) {
            pts += k.pts;
            if (k.fast) fast = true;
          }
        });
        return { state: 'score', pts: round2(pts), fast };
      });
      const places: any[] = [],
        qplaces: any[] = [];
      roundRes.forEach((rs: any) =>
        rs.forEach((res: any) => {
          const k = res.contrib.get(x.driver);
          if (k)
            k.places.forEach((p: number) => {
              places[p - 1] = (places[p - 1] || 0) + 1;
            });
        })
      );
      cols.forEach(col => {
        if (!col.decided) return;
        const q = qplaceOf(col.ri, x.driver);
        if (q > 0) qplaces[q - 1] = (qplaces[q - 1] || 0) + 1;
      });
      drop(cells, keep);
      return {
        id: x.driver,
        name: nameOf(x.driver),
        team: x.team,
        teamName: x.team ? teamName(x.team) : '',
        from: x.from,
        order,
        cells,
        total: sumOf(cells),
        wins: places[0] || 0,
        places,
        qplaces
      };
    });
    // (2.4.0, SlotForgeRestyle.md "Season Calendar") the adjustments: points given or taken by hand, with the reason; they count in the total (never dropped)
    const adjustments = (Array.isArray(c.adjustments) ? c.adjustments : []).map((a: any) => ({
      ...a,
      name: nameOf(a.driver),
      roundLabel: a.round ? (ri => (ri >= 0 ? C.roundLabel(c, ri) : ''))(c.rounds.findIndex((r: any) => r.id === a.round)) : ''
    }));
    drivers.forEach((d: any) => {
      const mine = adjustments.filter((a: any) => a.driver === d.id);
      d.adj = round2(mine.reduce((n: number, a: any) => n + a.points, 0));
      d.adjWhy = mine.map((a: any) => `${signed(a.points)}: ${a.reason}`).join('; ');
      d.raced = d.cells.some((x: any) => x.state === 'score' && x.pts > 0) || d.places.length > 0;
      if (d.adj) d.total = round2(d.total + d.adj);
    });
    const cellPts = (row: any, i: number) => (row.cells[i] && row.cells[i].state === 'score' ? row.cells[i].pts : 0);
    function tie(a: any, b: any) {
      if (c.tie === 'last') {
        for (let i = cols.length - 1; i >= 0; i--) {
          if (!cols[i].decided) continue;
          const d = cellPts(b, i) - cellPts(a, i);
          if (d) return d;
        }
      }
      if (c.tie === 'qual') {
        const d = vecCmp(a.qplaces, b.qplaces);
        if (d) return d;
      }
      return vecCmp(a.places, b.places) || vecCmp(a.qplaces, b.qplaces);
    }
    drivers.sort((a: any, b: any) => b.total - a.total || tie(a, b) || a.order - b.order);
    drivers.forEach((d: any, i: number) => {
      d.pos = i + 1;
      d.behind = i ? round2(d.total - drivers[0].total) : 0;
    });

    // the teams: in a race of drivers the best N drivers of a team (or all of them) count; a team that raced as a team gets the points of its place, once; the dropped results are the team's own
    let teams: any = null;
    if (c.teamMode !== 'none') {
      const ids: any[] = [];
      c.roster.forEach((x: any) => {
        if (x.team && !ids.includes(x.team)) ids.push(x.team);
      });
      teams = ids.map((id, order) => {
        const members = c.roster.filter((x: any) => x.team === id);
        const cells = cols.map(col => {
          if (!col.decided) return { state: 'open' };
          if (!members.some((m: any) => m.from <= col.ri + 1)) return { state: 'na' };
          let pts = 0;
          roundRes[col.ri].forEach((res: any) => {
            const mine = res.rows
              .filter((x: any) => x.kind === 'driver' && !x.guest && (by.get(x.driverId) || {}).team === id)
              .map((x: any) => x.pts)
              .sort((a: number, b: number) => b - a);
            (c.teamMode === 'all' ? mine : mine.slice(0, c.teamBest)).forEach((v: number) => {
              pts += v;
            });
            res.rows.forEach((x: any) => {
              if (x.kind === 'team' && !x.guest && x.teamId === id) pts += x.pts;
            });
          });
          return { state: 'score', pts: round2(pts) };
        });
        drop(cells, keep);
        const places: any[] = []; // (the places of the drivers of the team in races of drivers, and the places of the team in races of teams: nobody is counted twice)
        roundRes.forEach((rs: any) =>
          rs.forEach((res: any) =>
            res.rows.forEach((x: any) => {
              if (x.guest || !(x.place > 0)) return;
              if (x.kind === 'team' ? x.teamId === id : (by.get(x.driverId) || {}).team === id)
                places[x.place - 1] = (places[x.place - 1] || 0) + 1;
            })
          )
        );
        return { id, name: teamName(id), drivers: members.map((m: any) => nameOf(m.driver)), cells, total: sumOf(cells), places, order };
      });
      teams.sort((a: any, b: any) => b.total - a.total || vecCmp(a.places, b.places) || a.order - b.order);
      teams.forEach((t: any, i: number) => {
        t.pos = i + 1;
        t.behind = i ? round2(t.total - teams[0].total) : 0;
      });
    }

    // the rounds: the winner of the main race of every round (the race that counts most, the later one when they are equal)
    let last = 0;
    const board = c.rounds.map((r: any, ri: number) => {
      const rs = roundRes[ri],
        decided = rs.length > 0;
      if (decided) last = ri + 1;
      let main: any = null;
      rs.forEach((res: any) => {
        if (!main || res.share >= main.share) main = res;
      });
      const win = main && main.rows.find((x: any) => x.place === 1 && !x.guest);
      return {
        ri,
        label: C.roundLabel(c, ri),
        date: C.dateText(r.date), // (2.4.0: a date in words; a date typed before as text stays as it was)
        decided,
        winner: win ? (win.kind === 'team' ? teamName(win.teamId) : nameOf(win.driverId)) : '',
        winnerId: win ? win.driverId || win.teamId : '',
        winnerTeam: !!(win && win.kind === 'team'),
        races: rs.length
      };
    });
    const total = cols.length;
    const teamRaces = roundRes.reduce(
      (a: number, rs: any) => a + rs.filter((res: any) => res.rows.some((x: any) => x.kind === 'team')).length,
      0
    ); // (the awarded races that were driven by teams)
    return {
      cols,
      drivers,
      teams,
      board,
      decided: decidedN,
      total,
      last,
      teamRaces,
      dropNote: c.drops > 0 && total ? `Best ${Math.max(1, total - c.drops)} of ${total} rounds count` : '',
      adjustments,
      results: roundRes,
      awarded: aw
    };
  }

  // "Maria leads by 5", "Maria and Dutch are level"; nothing before a race is awarded
  function leadText(st: any) {
    const d = st && st.drivers;
    if (!d || !d.length || !st.decided) return '';
    if (d.length === 1) return `${d[0].name} leads`;
    const level = d.filter((x: any) => x.total === d[0].total);
    if (level.length > 1) return `${joinNames(level.map((x: any) => x.name))} are level`;
    return `${d[0].name} leads by ${fmt(d[0].total - d[1].total)}`;
  }
  // The most a driver can still score in the rounds that are left (every race of them: the best place and all the bonuses).
  function reachOf(c: any, st: any, setups: SF.RaceSetup[]) {
    const maxPlace = c.pointsMode === 'beaten' ? Math.max(0, c.roster.length - 1) : Math.max(c.pointsRest, ...c.points);
    const raw = maxPlace + c.bonusFast + c.bonusPole + c.bonusStart;
    let left = 0,
      reach = 0;
    st.cols.forEach((col: any) => {
      if (col.decided) return;
      left++;
      reach += raceSessions(c, col.ri, setups).reduce((a: number, s: any) => a + scaled(raw, s.share, c.sprintRound), 0);
    });
    return { left, reach: round2(reach) };
  }
  // The note under the standings: who can still pass the leader, or that nobody can.
  function remainingNote(c: any, st: any, setups: SF.RaceSetup[]) {
    const d = st && st.drivers;
    if (!d || !d.length || !st.decided) return '';
    const { left, reach } = reachOf(c, st, setups);
    if (!left) return `${d[0].name} is the champion.`;
    if (d.length === 1) return '';
    const others = d.slice(1).filter((x: any) => d[0].total - x.total <= reach);
    if (!others.length) return `${d[0].name} can no longer be caught.`;
    return `${left === 1 ? 'One round is left' : left + ' rounds are left'}: ${left === 1 ? 'it gives' : 'they give'} up to ${fmt(reach)} points a driver, so ${joinNames(others.map((x: any) => x.name))} can still pass ${d[0].name}.`;
  }

  // the sessions with one session marked as awarded or not; a session of the same round and session that is awarded is replaced when the new one is awarded
  function marked(_c: any, sessions: any, s: any, on: boolean) {
    const t = s.champ,
      same = (x: any) => x.champ && x.champ.id === t.id && x.champ.roundId === t.roundId && x.champ.sessionId === t.sessionId;
    const flag = (x: any, v: boolean) => {
      const g = { ...x.champ };
      delete g.off;
      if (v) g.awarded = g.awarded || 'now';
      else delete g.awarded;
      return { ...x, champ: g };
    };
    return (Array.isArray(sessions) ? sessions : [])
      .filter(x => x.id !== s.id)
      .map(x => (on && same(x) && x.champ.awarded ? flag(x, false) : x))
      .concat([flag(s, on)]);
  }

  // What the panel after a race says. state: 'notfound' | 'off' | 'practice' | 'qualifying' | 'noshare' | 'race'.
  // For a race: { rows, guests, fastest, pole, awarded, share, lead, after (the standings after), notes }, every row with the points of this race, the round and the total now.
  // A row is a driver or (1.57.0) a team that raced as a team: the team has the drivers who drove for it in `members`, each with his own points, round, total and place in the Drivers standings;
  // the figures of the team itself (round, total, place) are those of the Teams standings.
  function awardView(c: any, s: any, sessions: any, ctx: any) {
    ctx = ctx || {};
    if (ctx.classId) {
      const M = typeof module !== 'undefined' ? require!('./multiclass.js') : root.MultiClass;
      const scoped = (sessions || []).map((x: any) => M.scopedSession(x, ctx.classId));
      return awardView(c, M.scopedSession(s, ctx.classId), scoped, { ...ctx, classId: '' });
    }
    const tag = s && s.champ,
      at = C.find(c, tag),
      head = { name: c.name, round: at ? at.ri + 1 : (tag && tag.round) || 0, roundLabel: at ? C.roundLabel(c, at.ri) : '' };
    if (!tag || !at) return { state: 'notfound', ...head };
    if (tag.off) return { state: 'off', ...head };
    if (tag.kind === 'practice' || tag.kind === 'qualifying') {
      const by = rosterOf(c),
        rows = tag.kind === 'qualifying' ? driverRows(s).filter((r: SF.Standing) => Number(r.best) > 0) : [],
        pool = c.guestRule
          ? rows.filter((r: SF.Standing) => {
              const x = by.get(r.driverId);
              return !!x && x.from <= at.ri + 1;
            })
          : rows,
        q = pool[0];
      return { state: tag.kind, ...head, pole: q ? q.driverName || '' : '', poleBonus: c.bonusPole };
    }
    const ses = c.rounds[at.ri].sessions[at.si];
    if (!ses.share) return { state: 'noshare', ...head };
    const list = Array.isArray(sessions) ? sessions : [],
      res = sessionResult(c, s, qualifyingOf(c, list, at.ri));
    if (!res.ok) return { state: 'notfound', ...head };
    const before = standings(c, marked(c, list, s, false), ctx),
      after = standings(c, marked(c, list, s, true), ctx);
    const col = after.cols.findIndex((x: any) => x.ri === at.ri),
      b = new Map<any, any>(before.drivers.map((d: any) => [d.id, d])),
      a = new Map<any, any>(after.drivers.map((d: any) => [d.id, d]));
    const tb = new Map<any, any>((before.teams || []).map((t: any) => [t.id, t])),
      ta = new Map<any, any>((after.teams || []).map((t: any) => [t.id, t]));
    const ofDriver = (x: any) => {
      // the figures of a driver (an entrant, or one who drove for a team) in the Drivers standings
      if (x.guest) return { round: 0, roundDropped: false, total: null, change: 0, pos: 0, posBefore: 0 }; // (a guest who keeps his place when the guest rule is off)
      const now = a.get(x.driverId),
        was = b.get(x.driverId),
        cell = now && col >= 0 ? now.cells[col] : null;
      return {
        name: now ? now.name : x.name,
        round: cell && cell.state === 'score' ? cell.pts : x.pts,
        roundDropped: !!(cell && cell.dropped),
        total: now ? now.total : 0,
        change: now && was ? round2(now.total - was.total) : x.pts,
        pos: now ? now.pos : 0,
        posBefore: was ? was.pos : 0
      };
    };
    const ofTeam = (x: any) => {
      // the figures of a team in the Teams standings (nothing when the championship has no team standings)
      const now = ta.get(x.teamId),
        was = tb.get(x.teamId),
        cell = now && col >= 0 ? now.cells[col] : null;
      if (!now) return { round: x.pts, roundDropped: false, total: null, change: 0, pos: 0, posBefore: 0 };
      return {
        name: now.name,
        round: cell && cell.state === 'score' ? cell.pts : x.pts,
        roundDropped: !!(cell && cell.dropped),
        total: now.total,
        change: was ? round2(now.total - was.total) : x.pts,
        pos: now.pos,
        posBefore: was ? was.pos : 0
      };
    };
    const rows = res.rows.map((x: any) => {
      if (x.kind === 'team') return { ...x, ...ofTeam(x), members: x.members.map((m: any) => ({ ...m, ...ofDriver(m) })) };
      return { ...x, ...ofDriver(x) };
    });
    const notes = [];
    const tracked: any[] = [];
    rows.forEach((x: any) => {
      if (!x.guest && x.total !== null) tracked.push(x);
      (x.members || []).forEach((m: any) => {
        if (!m.guest && !m.noPoints && !m.short && m.total !== null) tracked.push(m);
      });
    });
    const differ = tracked.filter(x => x.change !== x.round);
    if (differ.length)
      notes.push(
        `With dropped results the total does not always grow by the points of the round: ${joinNames(
          differ.map(x => `${x.name} scored ${fmt(x.round)} and gains ${fmt(x.change)}`),
          6
        )}.`
      );
    const gnames = c.guestRule ? res.guests : res.rows.filter((x: any) => x.guest).map((x: any) => x.name);
    if (gnames.length)
      notes.push(
        `${joinNames(gnames)} ${gnames.length === 1 ? 'is a guest' : 'are guests'}: no points${c.guestRule ? ', and the drivers behind move up' : ''}.`
      );
    const teamRows = rows.filter((x: any) => x.kind === 'team');
    if (teamRows.length) {
      notes.push(teamRaceText(c, true));
      if (c.teamMode === 'none')
        notes.push(
          'This championship has no team standings (Race Setup > Championships, Points), so only the drivers get points from this race.'
        );
      const guestDrivers = teamRows.flatMap((x: any) => (x.guest ? [] : x.members.filter((m: any) => m.guest).map((m: any) => m.name)));
      if (guestDrivers.length)
        notes.push(
          `${joinNames(guestDrivers)} ${guestDrivers.length === 1 ? 'is a guest' : 'are guests'} and drove for a team: the team gets its points, he gets none.`
        );
      const shorts = teamRows.flatMap((x: any) =>
        x.guest ? [] : x.members.filter((m: any) => m.short && !m.guest).map((m: any) => m.name)
      );
      if (shorts.length) notes.push(`${joinNames(shorts)} drove less than ${c.teamMin}% of the laps of the team and get no points.`);
    }
    const teams =
      after.teams && col >= 0
        ? after.teams
            .map((t: any) => ({ name: t.name, pts: t.cells[col].state === 'score' ? t.cells[col].pts : 0 }))
            .sort((x: any, y: any) => y.pts - x.pts)
        : null;
    return {
      state: 'race',
      ...head,
      share: ses.share,
      awarded: tag.awarded || '',
      rows,
      guests: res.guests,
      fastest: res.fastest,
      pole: res.pole,
      teams,
      notes,
      lead: leadText(after),
      decided: after.decided,
      total: after.total,
      before,
      after
    };
  }

  // The changes to the saved sessions that an action makes: [{ id, champ }], each the whole new tag of a session (a session is written with api.update('sessions', id, { champ })).
  // 'award' marks the session as awarded (and takes the mark off a session of the same round and session that was awarded before: it is replaced), 'undo' takes the mark off,
  // 'off' takes the session out of the championship ("do not count this race"), 'on' brings it back (not awarded).
  function awardPatches(sessions: any, s: any, mode: string, now: string) {
    const t = s && s.champ;
    if (!t) return [];
    const strip = (g: any, ...keys: any[]) => {
      const o = { ...g };
      keys.forEach(k => delete o[k]);
      return o;
    };
    const same = (x: any) =>
      x && x.id !== s.id && x.champ && x.champ.id === t.id && x.champ.roundId === t.roundId && x.champ.sessionId === t.sessionId;
    if (mode === 'award')
      return [
        ...(Array.isArray(sessions) ? sessions : [])
          .filter(x => same(x) && x.champ.awarded)
          .map(x => ({ id: x.id, champ: strip(x.champ, 'awarded') })),
        { id: s.id, champ: { ...strip(t, 'off'), awarded: now } }
      ];
    if (mode === 'undo') return [{ id: s.id, champ: strip(t, 'awarded') }];
    if (mode === 'off') return [{ id: s.id, champ: { ...strip(t, 'awarded'), off: true } }];
    if (mode === 'on') return [{ id: s.id, champ: strip(t, 'off') }];
    return [];
  }
  // the races that were driven for the championship and are not awarded (they are not in the standings yet): the latest of every session of a round
  function pendingOf(c: any, sessions: any) {
    return [...C.driven(c, sessions).values()].filter(s => {
      const t = s.champ,
        at = C.find(c, t);
      return t.kind === 'race' && !t.awarded && at && c.rounds[at.ri].sessions[at.si].share > 0;
    });
  }

  // The standings as a table, for the screen and for the PDF: which = 'drivers' | 'teams' | 'rounds'.
  // { title, note, columns: [{ label, r }], rows: [{ lead, cells: [{ t, b, cls }] }], legend: [{ cls, text }] }; cls: 'dr' (a dropped result), 'fl' (a fastest lap bonus is in it), 'mu' (nothing to show)
  function tableOf(c: any, st: any, which: string) {
    const after = st.decided ? `after round ${st.last} of ${st.total}` : 'no race is awarded yet';
    const cellOf = (x: any) =>
      x.state === 'open'
        ? { t: '\u2013', cls: 'mu' }
        : x.state === 'na'
          ? { t: 'n/a', cls: 'mu' }
          : { t: fmt(x.pts), cls: x.dropped ? 'dr' : x.fast ? 'fl' : '' };
    const roundCols = st.cols.map((x: any) => ({ label: x.label, r: true, title: x.name }));
    const behind = (r: any, i: number) => (i ? signed(r.behind) : '\u2013');
    const legend = [],
      note = st.teamRaces ? (st.dropNote ? st.dropNote + '. ' : '') + teamRaceText(c) : st.dropNote; // (a championship with a race of teams says what such a race gave)
    const anyDrop = [...st.drivers, ...(st.teams || [])].some(r => r.cells.some((x: any) => x.dropped)),
      anyFast = c.bonusFast > 0 && st.drivers.some((r: any) => r.cells.some((x: any) => x.fast));
    if (anyDrop) legend.push({ cls: 'dr', text: 'a dropped result' });
    if (anyFast) legend.push({ cls: 'fl', text: 'includes the fastest lap bonus' });
    if (st.cols.some((x: any) => !x.decided)) legend.push({ cls: 'mu', text: '\u2013 the round has not been driven' });
    if (st.drivers.some((r: any) => r.cells.some((x: any) => x.state === 'na')))
      legend.push({ cls: 'mu', text: 'n/a the driver joins later' });
    if (which === 'teams') {
      const rows = (st.teams || []).map((t: any, i: number) => ({
        lead: i === 0 && st.decided > 0,
        cells: [
          { t: String(t.pos) },
          { t: t.name, b: true },
          { t: t.drivers.join(', ') },
          ...t.cells.map(cellOf),
          { t: fmt(t.total), b: true, big: true },
          { t: behind(t, i) }
        ]
      }));
      return {
        title: `Teams: ${c.teamMode === 'all' ? 'all drivers of a team count in a race' : `the ${c.teamBest} best ${c.teamBest === 1 ? 'driver' : 'drivers'} of a team count in a race`}`,
        note,
        columns: [
          { label: 'Pos' },
          { label: 'Team' },
          { label: 'Drivers' },
          ...roundCols,
          { label: 'Points', r: true },
          { label: 'Behind', r: true }
        ],
        rows,
        legend: legend.filter(x => x.cls !== 'fl')
      };
    }
    if (which === 'rounds') {
      return {
        title: 'Rounds',
        note: 'Winner of each race',
        columns: [{ label: 'Round' }, { label: 'Winner' }, { label: 'Date' }],
        rows: st.board.map((b: any) => ({
          lead: false,
          cells: [
            { t: b.label },
            { t: b.decided ? b.winner || '\u2013' : 'not driven', b: !!b.winner, cls: b.decided ? '' : 'mu' },
            { t: b.date || '' }
          ]
        })),
        legend: []
      };
    }
    const anyAdj = st.drivers.some((d: any) => d.adj);
    if (anyAdj) legend.push({ cls: 'adj', text: 'Adj. points given or taken by hand (see the adjustments)' });
    const rows = st.drivers.map((d: any, i: number) => ({
      lead: i === 0 && st.decided > 0,
      raced: d.raced !== false || !!d.adj,
      cells: [
        { t: String(d.pos) },
        { t: d.name, b: true },
        { t: d.teamName },
        ...d.cells.map(cellOf),
        ...(anyAdj ? [d.adj ? { t: signed(d.adj), cls: d.adj < 0 ? 'neg' : 'pos', title: d.adjWhy } : { t: '–', cls: 'mu' }] : []),
        { t: fmt(d.total), b: true, big: true },
        { t: behind(d, i) },
        { t: String(d.wins) }
      ]
    }));
    return {
      title: `Drivers: ${after}`,
      note,
      columns: [
        { label: 'Pos' },
        { label: 'Driver' },
        { label: 'Team' },
        ...roundCols,
        ...(anyAdj ? [{ label: 'Adj.', r: true, title: 'Points given or taken by hand' }] : []),
        { label: 'Points', r: true },
        { label: 'Behind', r: true },
        { label: 'Wins', r: true }
      ],
      rows,
      legend,
      adjustments: (st.adjustments || []).map((a: any) => ({
        name: a.name,
        points: signed(a.points),
        reason: a.reason,
        round: a.roundLabel
      }))
    };
  }

  const api = {
    teamRaceText,
    awardPatches,
    pendingOf,
    tableOf,
    fmt,
    signed,
    joinNames,
    scaled,
    outOf,
    driverRows,
    qualifyingOf,
    sessionResult,
    awardedOf,
    standings,
    leadText,
    reachOf,
    remainingNote,
    marked,
    awardView
  };
  root.ChampPts = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ChampPts: typeof ChampPtsLib;
