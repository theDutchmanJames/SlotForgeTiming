// (2.15.0) A relay per lane (docs/slotforge-mega/PROTOCOL.md, role 12): what every lane gets during a race, on the board that has the relays, which is the SlotForge
// timing board or the Light Board next to other timing hardware (or both). At rest a lane has power; its relay cuts it. Three things use it:
//   - the lane's own call: the driver's button cuts that lane only, and gives it back when it is pressed again (the board does that itself and says so);
//   - a car that is out of the race (retired, disqualified) has no power;
//   - a car with an empty tank stutters, when the fuel system says so: the board switches the lane off and on in uneven moments.
// The whole track stays Relay A's (megarace.ts). Pure: it is given links (megalink.ts) and the race's functions, so it can be tested.
//
// bind(o):
//   o.links()              the boards' links to look at: [SlotMega.link, LightBoard.link]
//   o.want(lane)           what a lane (0-based) gets: 'on', 'cut' or 'stutter'
//   o.phase()              live.phase
//   o.onCall(lane, at)     a lane's own call cut its lane; returns true when the race took it as a call
//   o.calling(lane)        the race still has a call of that lane open (the Race Director may settle it on the screen: the lane then has its power back)
//   o.onBack(lane, at)     the driver pressed again, or the board started again: the lane has its power back
const LaneRelaysLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const M = typeof module !== 'undefined' ? require!('./megalink.js') : root.SlotMega;
  type Want = 'on' | 'cut' | 'stutter';
  // the lanes (0-based) with a relay on this board (its pins as they are now, saved or not); none when it is not connected, its pins are not known yet or its sketch
  // is older than 1.4.0
  const lanesOf = (L: any): number[] =>
    // any: a link of megalink.ts
    L && L.connected && L.canLane() === true ? M.lanesWith(L.pins, 'lanerelay').map((n: number) => n - 1) : [];

  function bind(o: any) {
    // any: the race screen's functions (see above)
    const all: any[] = o.links().filter(Boolean), // any: links
      sent = new Map<any, Record<number, Want>>(), // any: a link; what each of its lanes was told last
      own = new Set<number>(); // the lanes whose own call the race has open
    let was = '';
    const told = (L: any) => {
      // any: a link
      if (!sent.has(L)) sent.set(L, {});
      return sent.get(L)!;
    };
    const resume = (lane: number) => all.forEach(L => (lane < 0 ? lanesOf(L).length : lanesOf(L).includes(lane)) && L.send(M.C.laneResume(lane + 1)));
    const sync = () => {
      const phase = o.phase();
      // the start lights of a new race: a lane cut while the cars were put down has its power back
      if (phase === 'countdown' && (was === 'ready' || was === 'between' || was === '')) resume(-1);
      const begins = phase === 'running' && was !== 'running';
      was = phase;
      // racing begins (again) with a lane that was cut while no call could be taken: during the start lights, or before a race was resumed. It is a call now
      if (begins)
        all.forEach(L =>
          lanesOf(L).forEach(lane => {
            if (!L.laneCut[lane] || own.has(lane)) return;
            if (o.onCall(lane, 0)) own.add(lane);
            else L.send(M.C.laneResume(lane + 1)); // (no car of the race on that lane)
          })
        );
      own.forEach(lane => {
        if (o.calling(lane)) return;
        own.delete(lane);
        resume(lane);
      });
      all.forEach(L => {
        const before = told(L);
        lanesOf(L).forEach(lane => {
          const want: Want = o.want(lane);
          if (before[lane] === want) return;
          before[lane] = want;
          L.send(M.C.lane(lane + 1, want));
        });
      });
    };
    const offs = all.map(L =>
      L.on((e: any) => {
        // any: an event of the link
        if (e.type === 'lanecut') {
          if (e.on) {
            if (o.onCall(e.lane, e.at)) own.add(e.lane);
          } else {
            own.delete(e.lane);
            o.onBack(e.lane, e.at);
          }
        } else if (e.type === 'hello' || e.type === 'layout' || (e.type === 'safe' && !e.on)) {
          // the board has forgotten what its lanes get (a restart, its safe state), or its pins are known only now
          sent.delete(L);
          sync();
        }
      })
    );
    sync();
    return {
      sync,
      // the boards that have relays now, for the race screen's words
      has: () => all.some(L => lanesOf(L).length > 0),
      wanted: (lane: number): Want => o.want(lane),
      off: () => {
        offs.forEach(f => f());
        all.forEach(L => {
          if (!lanesOf(L).length) return;
          L.send(M.C.lane(0, 'on'));
          L.send(M.C.laneResume(0));
        });
      }
    };
  }
  const api = { lanesOf, bind };
  root.LaneRelays = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LaneRelays: typeof LaneRelaysLib;
