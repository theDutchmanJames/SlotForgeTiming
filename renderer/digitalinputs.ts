// Digital level processing shared by timing plugins. No native hardware dependency.
const DigitalInputsLib = (function (root: any) {
  const key = (address: string) => (typeof address === 'string' ? address : '');
  const sensor = () => ({ address: null, active: true });
  function config(v: any = {}) {
    return {
      ...v,
      lanes: v.lanes ?? 2,
      lap: Array.from({ length: 8 }, (_, i) => ({ ...sensor(), ...v.lap?.[i] })),
      pit: Array.from({ length: 8 }, (_, i) => ({ ...sensor(), ...v.pit?.[i] })),
      call: { ...sensor(), ...v.call },
      pitMode: v.pitMode ?? 'shared',
      pitAsLap: v.pitAsLap ?? false,
      trackcall: v.trackcall ?? false,
      rearm: v.rearm ?? 0
    };
  }
  function assignments(c: any) {
    const a = c.lap.slice(0, c.lanes).map((s: any, lane: number) => ({ ...s, kind: 'lap', lane }));
    if (c.pitMode === 'separate') a.push(...c.pit.slice(0, c.lanes).map((s: any, lane: number) => ({ ...s, kind: 'pit', lane })));
    if (c.trackcall) a.push({ ...c.call, kind: 'call' });
    return a;
  }
  function createLink(o: any = {}) {
    const listeners = new Set(),
      statuses = new Set(),
      observers = new Set();
    let c = config(o.config),
      sensors = new Map(),
      hold = 2000,
      last = -Infinity;
    const L: any = { connected: false, power: null, config: c, counts: Array(8).fill(0), total: 0, lastAt: null };
    const publish = (set: Set<unknown>, e: any) =>
      set.forEach((f: any) => {
        try {
          f(e);
        } catch (x) {
          if (o.onError) o.onError(x);
          else console.error(x);
        }
      });
    L.on = (f: any) => (listeners.add(f), () => listeners.delete(f));
    L.onStatus = (f: any) => (statuses.add(f), () => statuses.delete(f));
    L.onSensor = (f: any) => (observers.add(f), () => observers.delete(f));
    L.configure = (v: any) => {
      c = config(v);
      L.config = c;
      sensors.clear();
      last = -Infinity;
    };
    L.setConnected = (v: boolean) => {
      v = !!v;
      if (v === L.connected) return;
      L.connected = v;
      L.power = null;
      sensors.clear();
      last = -Infinity;
      publish(statuses, v);
    };
    L.setPower = (v: boolean) => {
      if (L.power === !!v) return;
      L.power = !!v;
      publish(statuses, L.connected);
    };
    L.setHold = (ms: number) => {
      hold = Number.isFinite(ms) ? Math.max(0, ms) : 2000;
    };
    L.rearm = (options: any = {}) => {
      const keep = new Set(options.keepBlocked || []);
      for (const a of assignments(c)) {
        const st = sensors.get(key(a.address));
        if (!st) continue;
        if (keep.has(a.lane) && st.on && st.blocked) continue;
        st.armed = !st.on;
        st.accepted = false;
        st.blocked = false;
      }
    };
    L.clearMonitor = () => {
      L.counts.fill(0);
      L.total = 0;
    };
    L.sensorLevels = () =>
      assignments(c)
        .filter((a: any) => ['lap', 'pit', 'call'].includes(a.kind))
        .map((a: any) => ({
          lane: a.lane,
          kind: a.kind,
          on: sensors.get(key(a.address))?.on ?? null,
          value: sensors.get(key(a.address))?.value ?? null,
          type: 'digital'
        }));
    const presence = (a: any, on: boolean, at: number) => publish(observers, { lane: a.lane, kind: a.kind, on, at });
    L.tick = (at: number) => {
      if (!L.connected || !Number.isFinite(at)) return;
      for (const a of assignments(c)) {
        const st = sensors.get(key(a.address));
        if (a.kind === 'lap' && c.pitMode === 'shared' && st?.on && st.accepted && !st.blocked && at - st.start >= hold) {
          st.blocked = true;
          publish(listeners, { type: 'block', lane: a.lane, at: st.start });
        }
      }
    };
    L.feed = (e: any) => {
      if (!L.connected || !e || !Number.isFinite(e.at) || e.at < last) return false;
      const a = assignments(c).find((a: any) => a.kind !== 'output' && key(a.address) === e.key);
      if (!a || !Number.isFinite(e.value)) return false;
      if (e.value !== 0 && e.value !== 1) return false;
      last = e.at;
      L.lastAt = e.at;
      let st = sensors.get(e.key),
        on;
      on = !!e.value === a.active;
      if (!st) {
        st = { on, value: e.value, armed: !on, start: e.at, clearAt: on ? null : e.at, accepted: false, blocked: false };
        sensors.set(e.key, st);
        presence(a, on, e.at);
        return true;
      }
      st.value = e.value;
      L.tick(e.at);
      if (on === st.on) return true;
      st.on = on;
      presence(a, on, e.at);
      if (on) {
        st.start = e.at;
        st.accepted = st.armed && st.clearAt !== null && e.at - st.clearAt >= c.rearm;
        st.armed = false;
        st.blocked = false;
        if (st.accepted) {
          if (a.kind === 'lap' || (a.kind === 'pit' && c.pitAsLap)) {
            L.counts[a.lane]++;
            L.total++;
            publish(listeners, { type: 'hit', lane: a.lane, at: e.at, shared: a.kind === 'lap' && c.pitMode === 'shared' });
          }
          if (a.kind === 'pit') {
            st.blocked = true;
            publish(listeners, { type: 'pit', lane: a.lane, in: true, at: e.at });
          }
          if (a.kind === 'call') publish(listeners, { type: 'call', at: e.at });
        }
      } else {
        if (st.blocked) publish(listeners, { type: a.kind === 'pit' ? 'pit' : 'free', lane: a.lane, in: false, at: e.at });
        st.clearAt = e.at;
        st.armed = true;
        st.accepted = st.blocked = false;
      }
      L.tick(e.at);
      return true;
    };
    return L;
  }
  const api = { key, createLink };
  root.DigitalInputs = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DigitalInputs: typeof DigitalInputsLib;
