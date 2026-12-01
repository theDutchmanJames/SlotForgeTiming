// A second, presence-only subscription. Normal hardware hits and hardware monitors are unchanged.
const PitSensorsLib = (function (root: any) {
  function bind(o: any) {
    const offs: any[] = [],
      link = o.link;
    let lastEngine: any = null,
      lastStatus = '';
    const relevant = (e: any) =>
      !o.disabled &&
      (!['parallel', 'plugin'].includes(o.hardware) ||
        (link.config.pitMode === 'shared' ? e.kind === 'lap' : link.config.pitMode === 'separate' && e.kind === 'pit'));
    const observe = (e: any) => {
      const r = o.eng(),
        lane = o.hardware === 'trackmate' ? o.map()[e.lane] : e.lane;
      const i = r.cars.findIndex((c: any) => c.lane === lane);
      if (i >= 0 && relevant(e)) r.pitSensor(i, e.on, Math.min(Number.isFinite(e.at) ? e.at : o.now(), o.now()));
    };
    const levels = () => {
      if (!link.connected || o.disabled) return o.eng().cars.map((c: SF.Car) => ({ lane: c.lane, on: null, direct: true }));
      // (audit 2026-11) sensor n is the lane chosen for it in Lane Check (link.pitMap), the same lane the stop itself uses (arduinorace.js)
      if (o.hardware === 'arduino')
        return (link.pitCovered || []).map((on: boolean, pit: number) => ({
          lane: Number.isInteger((link.pitMap || [])[pit]) ? link.pitMap[pit] : pit,
          on
        }));
      return link.sensorLevels ? link.sensorLevels() : [];
    };
    const seed = () =>
      levels().forEach((e: any) => {
        if (e.direct) {
          const r = o.eng(),
            i = r.cars.findIndex((c: SF.Car) => c.lane === e.lane);
          r.pitSensor(i, null, o.now());
        } else observe(e);
      });
    if (o.hardware === 'arduino')
      offs.push(
        link.on((e: any) => {
          if (e.type === 'pit') observe({ lane: Number.isInteger(e.lane) ? e.lane : e.pit, on: e.in, at: e.at });
        })
      );
    else if (link.onSensor) offs.push(link.onSensor(observe));
    if (link.onStatus) offs.push(link.onStatus(seed));
    return {
      sync() {
        const r = o.eng();
        if (r !== lastEngine || (r.status !== lastStatus && lastStatus !== 'running' && lastStatus !== 'paused')) seed();
        lastEngine = r;
        lastStatus = r.status;
      },
      off() {
        offs.forEach(f => f());
      }
    };
  }
  const api = { bind };
  root.PitSensors = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PitSensors: typeof PitSensorsLib;
