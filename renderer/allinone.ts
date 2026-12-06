// Read-only compositions: shared presentation for editor samples and every timing viewer.
// Values come from Timing's existing fields and the engine's public views; no race rules live here.
const AllInOneLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const E = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine;
  const Tw = typeof module !== 'undefined' ? require!('./tyrewear.js') : root.TyreWear;
  const Ps = typeof module !== 'undefined' ? require!('./pushsave.js') : root.PushSave;
  const Sw = typeof module !== 'undefined' ? require!('./strategywidgets.js') : root.StrategyWidgets;
  const esc = (v: string | number | null | undefined) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const DEFINITIONS: [string, string, number, number, string[]][] = [
    ['aiolane', 'Lane Card', 340, 175, ['avatar', 'car', 'gap']],
    ['aiotiming', 'Timing Bar', 440, 145, ['last']],
    ['aiodriver', 'Driver Dashboard', 450, 360, ['avatar', 'car', 'fuel', 'tyres', 'pace', 'last']],
    ['aiopit', 'Pit & Service Card', 360, 310, ['repairs', 'penalties', 'mandatory']],
    ['aiorace', 'Race Overview', 620, 185, ['track', 'weather', 'leader']],
    ['aiostrategy', 'Strategy Card', 380, 260, ['multipliers']],
    ['aioresults', 'Driver Results Card', 400, 285, ['avatar', 'car', 'total', 'points']]
  ];
  const TYPES = new Set(DEFINITIONS.map(x => x[0]));
  const LABELS = {
    avatar: 'Driver avatar',
    car: 'Slotcar description',
    gap: 'Gap to leader',
    last: 'Last and average lap',
    fuel: 'Fuel',
    tyres: 'Tyre condition',
    pace: 'Push & Save',
    repairs: 'Repair status',
    penalties: 'Pit penalties',
    mandatory: 'Mandatory stops',
    track: 'Track name',
    weather: 'Weather',
    leader: 'Race leader',
    multipliers: 'Consumption multipliers',
    total: 'Total time (including penalties)',
    points: 'Championship / heat points'
  };
  function defaults(preset: string) {
    const compact = preset === 'compact',
      detailed = preset === 'detailed';
    return Object.fromEntries(
      Object.keys(LABELS).map(k => [
        k,
        ['last', 'points'].includes(k) ? detailed : k === 'penalties' || k === 'gap' || k === 'leader' ? true : !compact
      ])
    );
  }
  function clean(opt: any = {}) {
    // any: a widget's options (SF.WidgetOptions) or nothing, each checked here against its own list
    opt = opt || {};
    const preset = ['compact', 'standard', 'detailed'].includes(opt.preset) ? opt.preset : 'standard',
      d = defaults(preset);
    return {
      ...d,
      ...Object.fromEntries(
        Object.keys(d)
          .filter(k => typeof opt[k] === 'boolean')
          .map(k => [k, opt[k]])
      ),
      preset,
      iconLayout: ['left', 'above', 'none'].includes(opt.iconLayout) ? opt.iconLayout : 'left',
      arrangement: ['auto', 'wide', 'stacked', 'compact'].includes(opt.arrangement) ? opt.arrangement : 'auto',
      gapTo: opt.gapTo === 'ahead' ? 'ahead' : 'leader'
    };
  }
  function options(type: string) {
    const d = DEFINITIONS.find(x => x[0] === type);
    return [
      {
        key: 'preset',
        label: 'Detail preset',
        type: 'select',
        default: 'standard',
        choices: [
          ['compact', 'Compact'],
          ['standard', 'Standard'],
          ['detailed', 'Detailed']
        ],
        rerender: true,
        hint: 'Applies a set of optional fields. You can adjust each field below.'
      },
      {
        key: 'arrangement',
        label: 'Arrangement',
        type: 'select',
        default: 'auto',
        choices: [
          ['auto', 'Automatic (follows widget width)'],
          ['wide', 'Wide'],
          ['stacked', 'Stacked'],
          ['compact', 'Compact']
        ]
      },
      ...(['aiolane', 'aiodriver', 'aioresults'].includes(type)
        ? [
            {
              key: 'iconLayout',
              label: 'Identity arrangement',
              type: 'select',
              default: 'left',
              choices: [
                ['left', 'Avatar beside name'],
                ['above', 'Avatar above name'],
                ['none', 'Text only (keep position)']
              ],
              hint: 'Uses the existing Driver avatar switch. Text-only hides the picture but keeps the driver and position.'
            }
          ]
        : []),
      ...(['aiotiming', 'aiodriver'].includes(type)
        ? [
            {
              key: 'gapTo',
              label: 'Gap compares with',
              type: 'select',
              default: 'leader',
              choices: [
                ['leader', 'Leader'],
                ['ahead', 'Car ahead']
              ]
            }
          ]
        : []),
      ...d![4].map((key: string) => ({
        key,
        label: (LABELS as Record<string, string>)[key],
        type: 'checkbox',
        default: defaults('standard')[key],
        defaultOf: (raw: SF.WidgetOptions) => (clean(raw) as Record<string, unknown>)[key]
      })),
      {
        key: 'sizeNote',
        type: 'note',
        label:
          'Content reflows without tiny text. Enlarge the widget if its selected fields cannot fit. Lane colour, stripe, radius and border use the normal widget controls.'
      }
    ];
  }
  function applyPreset(opt: SF.WidgetOptions, preset: string) {
    return { ...opt, preset, ...defaults(preset) };
  }
  const available = (e: SF.Race, k: string, fallback: unknown) => (e.systemEnabled ? e.systemEnabled(k) : !!fallback);
  const fmt = (n: unknown) => (Number.isFinite(n) ? E.fmtTime(n) : '—');
  function read(type: string, c: SF.Car | null | undefined, S: any, helpers: any) {
    // any: the widgets' drawing state (widgets.ts S: the race and when it is); any: the values the widget worked out already, which the card's values are built on field by field
    const e = S.eng,
      t = e.status === 'paused' ? e.pausedAt : e.status === 'finished' ? e.endAt : S.now;
    const m = {
      ...helpers,
      lane: c ? c.lane + 1 : null,
      name: c?.driverName || '—',
      car: c?.carName || '',
      status: c?.dq
        ? 'Disqualified'
        : c?.retired
          ? 'Retired'
          : c?.done
            ? 'Finished'
            : e.status === 'ready'
              ? 'Ready'
              : e.status === 'paused'
                ? 'Paused'
                : c?.blockAt != null
                  ? 'In pits'
                  : 'On track'
    };
    if (!c) return m;
    const i = e.cars.indexOf(c),
      physical = i >= 0 && !c.virtual;
    m.laps = c.virtual ? c.lapsAll : e.lapsOf ? e.lapsOf(c) : c.laps.length;
    m.best = fmt(c.best);
    const a = E.averageLaps(c);
    m.average = a.length ? fmt(a.reduce((n: number, x: number) => n + x, 0) / a.length) : '—';
    m.last = c.laps.length ? fmt(c.laps[c.laps.length - 1]) : '—';
    if (!['aiodriver', 'aiopit', 'aiostrategy'].includes(type)) return m;
    const tw = physical && available(e, 'tyrewear', e.tyrewear) ? Tw.view(e, [c.lane], t).rows[0] : null;
    m.fuel = { value: 'Off', percent: null };
    if (physical && available(e, 'fuel', e.fuel?.on)) {
      const tank = e.tankOf ? e.tankOf(i) : e.fuel.tank,
        v = e.fuelOf(i, t),
        pct = tank > 0 && Number.isFinite(v) ? Math.max(0, Math.min(100, (v / tank) * 100)) : null;
      m.fuel = { value: pct === null ? '—' : Math.round(pct) + '%', percent: pct };
    }
    m.tyres = tw
      ? {
          value: tw.shown + '%',
          percent: tw.shown,
          color: tw.color,
          name: tw.tyre,
          left: tw.leftText,
          fitting: tw.fitting,
          note: Tw.withTyres(e.cfg.tyrewear?.tyres || e.tyrewear.tyres).stateOf(tw).text
        }
      : { value: 'Off', percent: null, name: 'Tyres', left: 'Off' };
    const ps = physical && available(e, 'pushsave', e.pushSave) ? e.psInfo(c) : null;
    m.pace = ps
      ? {
          value: Ps.kindText(ps.kind),
          kind: ps.kind,
          note: Number.isFinite(ps.p) ? Ps.pctText(ps.p) + ' pace' : Ps.whyText(ps.why),
          fuel: ps.fuel,
          tyres: ps.tyres
        }
      : { value: 'Off', kind: 'off', note: '' };
    m.range =
      physical && available(e, 'fuel', e.fuel?.on) ? Sw.read('fuelrange', c, { ...S, now: t }) : { value: 'Off', note: 'Fuel system off' };
    if (type === 'aiopit') {
      const held = physical && e.pitControl && ['auto', 'manual', 'driver'].includes(e.pitControl.mode);
      const elapsed = physical ? e.pitTime(i, t) : null;
      m.service = held
        ? Sw.read('servicestop', c, { ...S, now: t })
        : {
            value: elapsed ? Sw.clock(elapsed.ms) : '—',
            note: c.blockAt != null ? 'Pit time elapsed · sensor-controlled stop' : 'Not in pits'
          };
      m.serviceLabel = held ? 'Service stop' : 'Pit time elapsed';
      m.penalty = physical ? Sw.read('penaltyserve', c, { ...S, now: t }) : { value: '—', note: '' };
      m.mandatory = tw?.mand ? Tw.withTyres(e.tyrewear.tyres).mandStateText(tw.mand) : 'Off';
    }
    return m;
  }
  const fact = (label: string, value: string | number | null | undefined, primary = false, raw = false) =>
    `<div class="aio-fact${primary ? ' aio-primary' : ''}"><small>${esc(label)}</small><b>${raw ? value : esc(value ?? '—')}</b></div>`;
  const line = (label: string, value: string | null | undefined, numeric = false) =>
    `<div class="aio-line"><span>${esc(label)}</span><strong${numeric ? ' data-wd-numeric' : ''}>${esc(value ?? '—')}</strong></div>`;
  const meter = (p: any) =>
    // any: a percentage that may be missing: Number.isFinite checks it before the arithmetic
    Number.isFinite(p)
      ? `<span class="aio-meter" role="meter" aria-label="Remaining" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p)}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></span>`
      : '';
  function html(type: string, m: any, raw: SF.WidgetOptions = {}) {
    // any: the values of a card (read() or sample()), read field by field for its type
    const o: ReturnType<typeof clean> & Record<string, unknown> = clean(raw),
      identity = () =>
        `<div class="aio-identity aio-icon-${o.iconLayout}"><span class="aio-position" aria-label="Position">${esc(m.position || '—')}</span>${o.avatar && o.iconLayout !== 'none' ? `<span class="aio-avatar">${m.avatarHtml || esc((m.name || '?')[0])}</span>` : ''}<div class="aio-who"><strong>${esc(m.name)}</strong>${o.car && m.car ? `<span>${esc(m.car)}</span>` : ''}</div></div>`;
    const lap = () =>
      `<div class="aio-laprow"><div><small>Laps driven</small><strong>${esc(m.laps)}${m.limit > 0 ? ` <em>/ ${esc(m.limit)}</em>` : ''}</strong></div><span class="aio-status">${esc(m.status)}</span></div>`;
    const timing = () =>
      `<div class="aio-facts">${fact('Current lap', m.current, true, true)}${fact(o.gapTo === 'ahead' ? 'Gap ahead' : 'Gap to leader', o.gapTo === 'ahead' ? m.ahead : m.gap, false, true)}${fact('Best legal lap', m.best)}</div>${o.last ? `<div class="aio-foot">${line('Last lap', m.last)}${line('Average lap', m.average)}</div>` : ''}`;
    const sys = (label: string, v: string, pct: number | null, note: string, kind = '', color = '') =>
      `<div class="aio-system ${kind}"${/^#[0-9a-f]{3,8}$/i.test(color) ? ` style="--aio-meter:${color}"` : ''}><small>${esc(label)}</small><strong>${esc(v)}</strong>${meter(pct)}${note ? `<span>${esc(note)}</span>` : ''}</div>`;
    let body = '';
    if (type === 'aiolane')
      body = identity() + lap() + (o.gap ? `<div class="aio-foot"><span>Gap to leader</span><b>${m.gap || '—'}</b></div>` : '');
    if (type === 'aiotiming') body = timing();
    if (type === 'aiodriver')
      body =
        identity() +
        lap() +
        '<div class="aio-rule"></div>' +
        timing() +
        (o.fuel || o.tyres || o.pace
          ? `<div class="aio-systems" style="--aio-system-count:${[o.fuel, o.tyres, o.pace].filter(Boolean).length}">${o.fuel ? sys('Fuel', m.fuel.value, m.fuel.percent, '', 'aio-fuel') : ''}${o.tyres ? sys(m.tyres.name === 'Tyres' ? 'Tyres' : 'Tyres · ' + m.tyres.name, m.tyres.value, m.tyres.percent, '', 'aio-tyres', m.tyres.color) : ''}${o.pace ? sys('Push & Save', m.pace.value, null, m.pace.note, 'aio-pace aio-' + (['push', 'normal', 'save'].includes(m.pace.kind) ? m.pace.kind : 'off')) : ''}</div>`
          : '');
    if (type === 'aiopit')
      body = `<div class="aio-service">${fact(m.serviceLabel, m.service.value, true)}<p>${esc(m.service.note)}</p>${Number.isFinite(m.service.progress) ? meter(m.service.progress * 100) : ''}</div><div class="aio-lines">${line('Fuel', m.fuel.value, true)}${line('Tyres', m.tyres.note || m.tyres.value)}${o.repairs ? `<div class="aio-line"><span>Repairs</span><strong>${m.repairs || 'Off'}</strong></div>` : ''}${o.penalties ? line('Pit penalties', m.penalty.value, true) + `<p class="aio-note">${esc(m.penalty.note)}</p>` : ''}${o.mandatory ? line('Mandatory stops', m.mandatory) : ''}</div>`;
    if (type === 'aiorace')
      body = `<div class="aio-session"><strong>${m.session || 'Race Overview'}</strong>${o.track ? `<span>${m.track || '—'}</span>` : ''}</div><div class="aio-facts">${fact('Elapsed race time', m.clock, true, true)}${fact(m.remainingLabel, m.remaining, false, true)}${fact('Flag', m.flag, false, true)}</div><div class="aio-foot">${o.weather ? `<span>Weather <b>${m.weather || 'Off'}</b></span>` : ''}${o.leader ? `<span>Leader <b data-wd-identity>${m.leader || '—'}</b></span>` : ''}</div>`;
    if (type === 'aiostrategy')
      body = `<div class="aio-facts aio-range">${fact('Fuel range', m.range.value, true)}${fact('Tyre life', m.tyres.left)}</div><p class="aio-note">${esc(m.range.note)} · ${esc(m.tyres.name)}</p><div class="aio-rule"></div>${line('Push & Save', m.pace.value)}<p class="aio-note">${esc(m.pace.note)}</p>${o.multipliers ? `<div class="aio-foot">${line('Fuel use', Number.isFinite(m.pace.fuel) ? '×' + m.pace.fuel.toFixed(2) : 'Off')}${line('Tyre wear', Number.isFinite(m.pace.tyres) ? '×' + m.pace.tyres.toFixed(2) : 'Off')}</div>` : ''}`;
    if (type === 'aioresults')
      body =
        identity() +
        '<div class="aio-rule"></div>' +
        `<div class="aio-facts">${fact('Laps driven', m.laps, true)}${fact('Best legal lap', m.best)}${fact('Gap to leader', m.gap, false, true)}</div><div class="aio-foot">${o.total ? `<span>Total time <b>${m.total || '—'}</b></span>` : ''}${o.points ? `<span>Championship / heat points <b>${esc(m.points ?? '—')}</b></span>` : ''}</div>`;
    const label =
      type === 'aioresults'
        ? m.final
          ? m.position === 1 && !['Disqualified', 'Retired'].includes(m.status)
            ? 'Winner'
            : 'Results'
          : 'Provisional results'
        : type === 'aiorace'
          ? 'Race Overview'
          : m.virtualRival
            ? 'Virtual rival'
            : `Lane ${m.lane}`;
    return `<div class="aio-box aio-${o.arrangement}" data-aio="${type}"${type === 'aioresults' && m.final && !['Disqualified', 'Retired'].includes(m.status) && m.position >= 1 && m.position <= 3 ? ` data-medal="${['gold', 'silver', 'bronze'][m.position - 1]}"` : ''}><div class="aio-content"><div class="aio-heading"><span>${esc(label)}</span>${type !== 'aiorace' ? `<span>${esc(m.status === 'On track' ? 'Live' : m.status)}</span>` : ''}</div>${body}</div></div>`;
  }
  function sample(type: string, lane: number, opt: SF.WidgetOptions, avatarHtml = '') {
    const n = lane % 8;
    return html(
      type,
      {
        lane: n + 1,
        name: ['James', 'Bjornie', 'Maria', 'Sam'][n % 4],
        car: ['NSR Mosler MT900R', 'NSR Corvette C7.R'][n % 2],
        position: n + 1,
        status: type === 'aioresults' ? 'Finished' : 'On track',
        final: type === 'aioresults',
        avatarHtml,
        laps: 24,
        limit: 65,
        current: '9.142',
        gap: n ? '+0.642' : 'Leader',
        ahead: n ? '+0.642' : 'Leader',
        best: '8.402',
        last: '9.208',
        average: '9.364',
        fuel: { value: '62%', percent: 62 },
        tyres: { value: '74%', percent: 74, name: 'Soft', left: '23 laps', note: 'Fitting Medium · 8.0 s' },
        pace: { value: 'PUSH', kind: 'push', note: '−2.4% pace', fuel: 1.22, tyres: 1.35 },
        range: { value: '≈ 18.4 laps', note: 'Estimated · last 5 clean laps' },
        service: { value: '00:18.0', note: 'Service in progress · includes 5 s penalty', progress: 0.4 },
        serviceLabel: 'Service stop',
        penalty: { value: '00:05.0', note: '1 pit penalty' },
        repairs: 'No damage',
        mandatory: '1 stop remaining',
        session: 'Slotrace Circuit Grand Prix',
        track: 'Slotrace Circuit',
        clock: '03:52.4',
        remainingLabel: 'Laps remaining',
        remaining: '41',
        flag: 'Green flag',
        weather: 'Dry',
        leader: 'James',
        total: '10:08.660',
        points: 25
      },
      opt
    );
  }
  // One shared bounded fitter adjusts typography and spacing together, without
  // transforming or hiding selected fields. Frame reports genuinely undersized cards.
  const fitCache = new WeakMap<Element, { key: string; factor: number }>();
  let fontEpoch = 0;
  root.document?.fonts?.addEventListener('loadingdone', () => {
    fontEpoch++;
  });
  function fit(
    rootEl: HTMLElement | null | undefined,
    w: Partial<SF.Widget> = {},
    context: { t?: ReturnType<typeof Frame.typography>; scale?: number; valueMin?: number; supportMin?: number } = {}
  ) {
    if (!rootEl?.querySelectorAll || !root.Frame) return false;
    const { t = root.Frame.typography(w), scale = 1, valueMin = t.minSize, supportMin = Math.min(11, t.minSize) } = context;
    let ok = true;
    for (const el of rootEl.querySelectorAll('.aio-box')) {
      const content = el.querySelector('.aio-content');
      if (!content) continue;
      const manual = t.mode === 'manual',
        base = manual ? t.valueSize * scale : 36;
      const apply = (factor: number) => {
        const set = (name: string, value: number) => el.style.setProperty('--aio-' + name, value + 'px');
        set('primary', Math.max(valueMin, base * factor));
        set('value', Math.max(valueMin, base * 0.72 * factor));
        set('name', Math.max(valueMin, base * 0.72 * factor));
        set('support', Math.max(supportMin, (manual ? t.supportSize * scale : 12) * factor));
        set('label', Math.max(supportMin, (manual ? t.labelSize * scale : 11) * factor));
        set('gap', Math.max(2, (el.classList.contains('aio-compact') ? 5 : 8) * factor));
        set('avatar', Math.max(14, 36 * factor));
      };
      const fits = () =>
        root.Frame.textFits(content, rootEl) &&
        content.getBoundingClientRect().bottom <= rootEl.getBoundingClientRect().bottom + 0.5 &&
        [...content.querySelectorAll('.aio-fact b,.aio-system strong')].every(n => root.Frame.textFits(n, n, false));
      if (manual && !t.shrink) {
        apply(1);
        ok = fits() && ok;
      } else {
        // Timer digits change often. Reuse a verified size for equal-shaped text;
        // still measure it once, so proportional/custom fonts cannot overflow.
        const style = root.getComputedStyle(rootEl),
          key = JSON.stringify([
            rootEl.clientWidth,
            rootEl.clientHeight,
            w.type,
            w.opt,
            w.appearance,
            w.fonts,
            w.numberFormat,
            t,
            scale,
            valueMin,
            supportMin,
            content.textContent.replace(/\d/g, '0'),
            style.fontFamily,
            style.fontWeight,
            style.fontStyle,
            style.letterSpacing,
            rootEl.closest('.lw')?.getAttribute('style'),
            fontEpoch
          ]);
        const cached = fitCache.get(rootEl);
        if (cached?.key === key) {
          apply(cached.factor);
          if (fits()) continue;
        }
        const result = root.Frame.fitSize(1, manual ? 100 : 300, (p: number) => apply(p / 100), fits);
        if (result.fits) fitCache.set(rootEl, { key, factor: result.size / 100 });
        else fitCache.delete(rootEl);
        ok = result.fits && ok;
      }
    }
    return ok;
  }
  const api = { TYPES, DEFINITIONS, options, clean, applyPreset, read, html, sample, fit };
  root.AllInOne = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AllInOne: typeof AllInOneLib;
