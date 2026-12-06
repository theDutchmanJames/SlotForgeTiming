// Widget themes: a whole look for the widgets of a layout (Endurance, Night Race, Heritage), or for one widget of its own.
// A theme changes how a widget looks (its frame, type, numbers, the position and the lane colour), never where it sits or what it shows.
// The layout has one theme for all its widgets (layout.widgetTheme); a widget can have its own (widget.theme), which wins. No theme is Classic,
// the look of before. The looks themselves are in widgetthemes.css, keyed on the classes and data attributes set here.
// Pure functions that make class and attribute text, so they can be tested without a screen; decorate() marks the place and the fastest lap
// after the widgets are painted.
const WidgetThemesLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), where the module is set
  const THEMES: [string, string][] = [
    ['', 'Classic'],
    ['endurance', 'Endurance'],
    ['nightrace', 'Night Race'],
    ['heritage', 'Heritage']
  ];
  const KEYS = new Set(THEMES.map(t => t[0]).filter(Boolean));
  const clean = (v: unknown) => (typeof v === 'string' && KEYS.has(v) ? v : '');
  const layoutTheme = (l: { widgetTheme?: unknown } | null | undefined) => clean(l && l.widgetTheme);
  // A widget's own theme wins; 'classic' is a choice of its own (Classic on a themed layout); empty follows the layout.
  const of = (w: { theme?: unknown } | null | undefined, l: { widgetTheme?: unknown } | null | undefined) =>
    w && w.theme === 'classic' ? '' : clean(w && w.theme) || layoutTheme(l);
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
  // Slant: a slanted left side, right side or both, at an angle, for any widget (also Classic). A widget's own choice wins ('none' is no slant);
  // without one, a theme can slant some kinds (Endurance: the position on the left, the gap on the right, the race info on both sides).
  const SLANTS: [string, string][] = [
    ['none', 'None'],
    ['left', 'Left side'],
    ['right', 'Right side'],
    ['both', 'Both sides']
  ];
  const THEME_SLANTS: Record<string, Record<string, string>> = { endurance: { position: 'left', gap: 'right', info: 'both' } };
  const ANGLE = { min: 3, max: 40, standard: 12 };
  const ownSlant = (w: { slant?: unknown } | null | undefined) => (SLANTS.some(x => x[0] === (w && w.slant)) ? (w!.slant as string) : '');
  // the theme's slant for a kind of widget, '' when it has none
  const themeSlant = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => THEME_SLANTS[of(w, l)]?.[w.type] || '';
  const slantOf = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    const own = ownSlant(w),
      s = own || themeSlant(w, l);
    return s === 'none' ? '' : s;
  };
  const angleOf = (w: { slantAngle?: unknown } | null | undefined) => {
    const n = Number(w && w.slantAngle);
    return w && w.slantAngle != null && w.slantAngle !== '' && Number.isFinite(n)
      ? Math.min(ANGLE.max, Math.max(ANGLE.min, Math.round(n)))
      : ANGLE.standard;
  };
  // how far the slant comes in, as a share of the widget's width (layout units are square: a widget w wide and h high)
  const slantShare = (w: SF.Widget) => {
    const ratio = Number(w.h) > 0 && Number(w.w) > 0 ? Number(w.h) / Number(w.w) : 0.3;
    return Math.round(Math.min(45, Math.tan((angleOf(w) * Math.PI) / 180) * ratio * 100) * 100) / 100;
  };
  // The colours of a theme, as the app's own colour tokens on each widget (--panel, --ink, --muted, --line, --accent): every appearance setting
  // that uses "Theme" colours (the background, the border, the text, a gradient) then uses the theme's, and every setting of a widget's own
  // (a colour, Fill none, the opacity, a border, Rounded corners, a design rule) changes the theme's look as it changes Classic.
  // panel, line: what the page uses (may be see-through); panelHex: the same as a plain colour, for the automatic text colour (Frame.inkFor).
  interface Tokens {
    panel?: string;
    panelHex?: string;
    ink?: string;
    muted?: string;
    line?: string;
    accent?: string;
  }
  // a theme: its page colour, and its tokens by part (base: every widget; label: a text without a lane, as the column names; row: a lane's
  // widgets; then by kind)
  const TOKENS: Record<string, { page: string; parts: Record<string, Tokens> }> = {
    endurance: {
      page: '#0c1a2e',
      parts: {
        base: { panel: '#16304f', ink: '#ffffff', muted: '#7f93b0', line: '#2b5c94', accent: '#2b5c94' },
        info: { panel: '#f3f5f8', ink: '#0c1a2e', muted: '#5b6b82', line: '#c9d2de' },
        label: { panel: '#0c1a2e', ink: '#7f93b0', muted: '#7f93b0', line: '#0c1a2e' },
        row: { panel: '#f3f5f8', ink: '#1d2b40', muted: '#5b6b82', line: '#d5dbe3' },
        lap: { panel: '#e4e8ee', ink: '#5b6b82' },
        lastlap: { panel: '#e4e8ee' },
        position: { panel: '#1f3d66', ink: '#ffffff', line: '#1f3d66' },
        name: { ink: '#0c1a2e' },
        nickname: { ink: '#0c1a2e' },
        gap: { ink: '#c0262d' }
      }
    },
    nightrace: {
      page: '#05060d',
      parts: {
        base: {
          panel: 'rgba(255,255,255,.055)',
          panelHex: '#15161f',
          ink: '#e4e5ec',
          muted: '#8a8c99',
          line: 'rgba(255,255,255,.13)',
          accent: '#7c4dff'
        },
        label: { panel: 'rgba(255,255,255,0)', panelHex: '#05060d', ink: '#77798a', muted: '#77798a', line: 'rgba(255,255,255,0)' },
        lap: { ink: '#77798a' },
        laptime: { ink: '#ffffff' },
        name: { ink: '#ffffff' },
        nickname: { ink: '#ffffff' },
        gap: { ink: '#8ee8ff' }
      }
    },
    heritage: {
      page: '#efe5cf',
      parts: {
        base: { panel: '#1d2a44', ink: '#f3e9d2', muted: '#f3e9d2', line: '#f3e9d2', accent: '#c8322b' },
        info: { panel: '#c8322b', ink: '#f7eedb', muted: '#f7eedb', line: '#f3e9d2' },
        label: { panel: '#f7f0de', ink: '#1d2a44', muted: '#1d2a44', line: '#d8ccb0' },
        row: { panel: '#f7f0de', ink: '#1d2a44', muted: '#6d6250', line: '#d8ccb0' },
        lap: { ink: '#6d6250' },
        gap: { ink: '#c8322b' }
      }
    }
  };
  const laneOf = (w: SF.Widget) =>
    Number.isInteger(w.lane) && (w.lane as number) >= 0 && (w.lane as number) < 8 ? (w.lane as number) : null;
  // the tokens of a themed widget, null for Classic
  function tokens(w: SF.Widget, l: SF.WidgetLayout | null | undefined): (Tokens & { page: string }) | null {
    const t = TOKENS[of(w, l)];
    if (!t) return null;
    const lane = laneOf(w),
      label = w.type === 'textrace' && lane === null;
    const out: Tokens = {
      ...t.parts.base,
      ...(lane !== null ? t.parts.row : {}),
      ...(label ? t.parts.label : {}),
      ...(t.parts[w.type] || {})
    };
    // (an older widget made see-through with Transparency shows the page behind it: the text of the header, made for the page, not the row's)
    const F = root.Frame;
    if (F && !F.modern?.(w, l) && Number(F.solidity?.(w, l)) < 0.5)
      Object.assign(out, { ink: t.parts.base.ink, muted: t.parts.base.muted });
    // (the Lane Colour widget is its lane colour)
    if (w.type === 'lanecolor' && lane !== null) {
      const c = root.Frame?.laneColour?.(w, l) || '';
      if (/^#[0-9a-f]{3,8}$/i.test(c)) Object.assign(out, { panel: c, panelHex: c });
    }
    return { ...out, panelHex: out.panelHex || (/^#/.test(out.panel || '') ? out.panel : undefined), page: t.page };
  }
  // the theme's own touches, each one a switch of the widget (on unless it is switched off): theme -> [key, label, the kinds it is for]
  const EXTRAS: Record<string, [string, string, string[]][]> = {
    endurance: [
      ['italic', 'Italic (names, positions, the clock and the race info)', ['name', 'nickname', 'position', 'clock', 'info']],
      ['plate', 'Car-number plate before the name', ['name', 'nickname']],
      ['leader', 'LEADER in the gap of the leader', ['gap']]
    ],
    nightrace: [
      ['trail', 'Light trail behind the name', ['name', 'nickname']],
      ['glow', 'Glow (positions, gaps, the fastest lap, the clock)', []],
      ['leader', 'LEADER in the gap of the leader', ['gap']]
    ],
    heritage: [
      ['italic', 'Italic race info', ['info']],
      ['roundel', 'Number roundel', ['position']],
      ['mark', 'Lane mark after the name', ['name', 'nickname']],
      ['frame', 'Pin-stripe frame', []],
      ['leader', 'WINNING in the gap of the leader', ['gap']]
    ]
  };
  // the touches that apply to this widget (its theme's, for its kind or for every kind), with whether they are on
  const extrasOf = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) =>
    (EXTRAS[of(w, l)] || [])
      .filter(([, , kinds]) => !kinds.length || kinds.includes(w.type))
      .map(([key, label]) => ({ key, label, on: !(w.themeExtras && w.themeExtras[key] === false) }));
  // Neon glow, for any widget (also Classic): the text, the border and the lane or accent stripe glow in their own colour, at a strength of
  // 10 to 100 (standard 60). widget.glow = { text, border, stripe, strength }.
  const GLOW = { min: 10, max: 100, standard: 60 };
  const GLOW_PARTS: [string, string][] = [
    ['text', 'Text'],
    ['border', 'Border'],
    ['stripe', 'Lane or accent stripe']
  ];
  // (each part has its own strength: textStrength, borderStrength, stripeStrength; a shared strength of before is the fallback)
  const clampStrength = (v: unknown, fallback: number) => {
    const n = Number(v);
    return v != null && v !== '' && Number.isFinite(n) ? Math.min(GLOW.max, Math.max(GLOW.min, Math.round(n))) : fallback;
  };
  const glowOf = (w: { glow?: unknown } | null | undefined) => {
    const g = (w && w.glow && typeof w.glow === 'object' ? w.glow : {}) as Record<string, unknown>;
    const shared = clampStrength(g.strength, GLOW.standard);
    return {
      text: g.text === true,
      border: g.border === true,
      stripe: g.stripe === true,
      textStrength: clampStrength(g.textStrength, shared),
      borderStrength: clampStrength(g.borderStrength, shared),
      stripeStrength: clampStrength(g.stripeStrength, shared)
    };
  };
  // the strengths as CSS custom properties, 0.1 to 1, for the parts that glow
  const glowVars = (w: { glow?: unknown } | null | undefined): [string, string][] => {
    const g = glowOf(w);
    return (['text', 'border', 'stripe'] as const).filter(k => g[k]).map(k => [`--wg-${k}-s`, String(g[`${k}Strength`] / 100)]);
  };
  const glowOn = (w: { glow?: unknown } | null | undefined) => {
    const g = glowOf(w);
    return g.text || g.border || g.stripe;
  };
  // the colour of the border that glows: the widget's own border colour (Frame), else the line of its theme (the paint keeps it up to date,
  // as a race-state colour can change it)
  const glowBorder = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    if (!glowOf(w).border) return '';
    // (the widget's real background, so a border shaded from it is the same colour as the one painted)
    const bg = String(root.Widgets?.colorsOf?.(w, l)?.bg || '');
    const c = String(root.Frame?.style?.(bg, w, 'var(--line)', l || {}, 1000)?.borderColor || '');
    return c && !/[;{}<>"']/.test(c) ? c : '';
  };
  // the class of a themed widget (' wt wt-endurance'), its touches that are on (' wt-x-plate'), its glow (' wg-text') and of a slant
  // (' wt-slant-left'); nothing for a plain Classic widget
  const classOf = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    const t = of(w, l),
      s = slantOf(w, l);
    return (
      (t ? ` wt wt-${t}` : '') +
      extrasOf(w, l)
        .filter(x => x.on)
        .map(x => ` wt-x-${x.key}`)
        .join('') +
      GLOW_PARTS.map(([k]) => ((glowOf(w) as Record<string, unknown>)[k] ? ` wg-${k}` : '')).join('') +
      (s ? ` wt-slant-${s}` : '')
    );
  };
  const SAFE_COLOUR = /^(#[0-9a-f]{3,8}|rgba?\([0-9 ,.%]+\))$/i;
  // the tokens as CSS custom properties (--wt-solid: the surface as a plain colour, for what must not be see-through, as an error note)
  const tokenVars = (w: SF.Widget, l: SF.WidgetLayout | null | undefined): [string, string][] => {
    const t = tokens(w, l);
    if (!t) return [];
    const out = (['panel', 'ink', 'muted', 'line', 'accent'] as const)
      .filter(k => t[k] && SAFE_COLOUR.test(t[k]!))
      .map(k => ['--' + k, t[k]!] as [string, string]);
    if (t.panelHex && SAFE_COLOUR.test(t.panelHex)) out.push(['--wt-solid', t.panelHex]);
    return out;
  };
  // A widget that has a surface or a text colour of its own (its own or the lane's background, Fill none, a low opacity, Transparency, its
  // own text colour): the theme's surface touches (the leader's gold, the pin-stripe frame) and title colour stand back for it.
  const ownLook = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    if (!of(w, l)) return false;
    const F = root.Frame;
    if (!F) return false;
    if (F.hex?.(w.textColor) && (F.typography?.(w)?.textSource === 'custom' || !F.modern?.(w, l))) return true;
    if (F.modern?.(w, l)) {
      const a = F.appearance(w, l);
      return a.source !== 'theme' || a.fill === 'none' || a.surfaceOpacity < 50;
    }
    return !!root.Widgets?.colorsOf?.(w, l)?.bg || Number(F.solidity?.(w, l)) < 0.5;
  };
  // what the style sheet needs to know: the kind of widget, its lane (1 to 8) and the lane colour
  function attrs(
    w: SF.Widget,
    l: SF.WidgetLayout | null | undefined
  ): { data: { wtK?: string; wtLane?: string; wtOwn?: string }; lane: string } {
    if (!of(w, l)) return { data: {}, lane: '' };
    const lane = Number.isInteger(w.lane) && (w.lane as number) >= 0 && (w.lane as number) < 8 ? (w.lane as number) : null;
    const colour = lane === null ? '' : root.Frame?.laneColour?.(w, l) || '';
    return {
      data: { wtK: w.type, ...(lane === null ? {} : { wtLane: String(lane + 1) }), ...(ownLook(w, l) ? { wtOwn: '1' } : {}) },
      lane: colour
    };
  }
  // the same as attribute text, for widgets drawn as HTML
  function attrText(w: SF.Widget, l: SF.WidgetLayout | null | undefined) {
    const a = attrs(w, l);
    return `${a.data.wtK ? ` data-wt-k="${esc(a.data.wtK)}"` : ''}${a.data.wtLane ? ` data-wt-lane="${esc(a.data.wtLane)}"` : ''}${a.data.wtOwn ? ' data-wt-own="1"' : ''}`;
  }
  // (the leading ; ends a declaration before it that has none)
  const styleText = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    const c = attrs(w, l).lane;
    return (
      (c && /^#[0-9a-f]{3,8}$/i.test(c) ? `;--lanec:${c};` : '') +
      (slantOf(w, l) ? `;--wt-slant:${slantShare(w)}%;` : '') +
      glowVars(w)
        .map(([k, v]) => `;${k}:${v};`)
        .join('') +
      (gb => (gb ? `;--wg-border:${gb};` : ''))(glowBorder(w, l)) +
      tokenVars(w, l)
        .map(([k, v]) => `;${k}:${v};`)
        .join('')
    );
  };
  // on a mounted widget element
  function apply(el: HTMLElement, w: SF.Widget, l: SF.WidgetLayout | null | undefined) {
    const a = attrs(w, l);
    if (!el?.dataset) return;
    delete el.dataset.wtK;
    delete el.dataset.wtLane;
    delete el.dataset.wtOwn;
    Object.assign(el.dataset, a.data);
    // (?.: a stand-in page in the tests may lack them)
    if (a.lane && /^#[0-9a-f]{3,8}$/i.test(a.lane)) el.style?.setProperty?.('--lanec', a.lane);
    else el.style?.removeProperty?.('--lanec');
    if (slantOf(w, l)) el.style?.setProperty?.('--wt-slant', slantShare(w) + '%');
    else el.style?.removeProperty?.('--wt-slant');
    const gv = glowVars(w);
    for (const k of ['--wg-text-s', '--wg-border-s', '--wg-stripe-s']) {
      const v = gv.find(x => x[0] === k);
      if (v) el.style?.setProperty?.(k, v[1]);
      else el.style?.removeProperty?.(k);
    }
    const gb = glowBorder(w, l);
    if (gb) el.style?.setProperty?.('--wg-border', gb);
    else el.style?.removeProperty?.('--wg-border');
    const vars = tokenVars(w, l);
    for (const k of ['--panel', '--ink', '--muted', '--line', '--accent', '--wt-solid']) {
      const v = vars.find(x => x[0] === k);
      if (v) el.style?.setProperty?.(k, v[1]);
      else el.style?.removeProperty?.(k);
    }
  }
  // the page behind the widgets takes the layout's theme (its colour, glow or paper)
  function canvas(el: HTMLElement | null | undefined, l: SF.WidgetLayout | null | undefined) {
    if (!el?.classList) return;
    THEMES.forEach(([k]) => k && el.classList.remove('wt-canvas-' + k));
    const t = layoutTheme(l);
    if (t) el.classList.add('wt-canvas-' + t);
  }
  // a lap time as seconds: 1.234, 1:02.345 (anything else is not a time)
  const seconds = (text: string) => {
    const m = /^\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*$/.exec(text || '');
    return m ? Number(m[1] || 0) * 60 + Number(m[2]) : NaN;
  };
  // (a data attribute is only written when it changes: a paint runs many times a second)
  const mark = (el: HTMLElement, key: 'wtP' | 'wtFast' | 'wtLead', v: string | null) => {
    if (v === null) {
      if (key in el.dataset) delete el.dataset[key];
    } else if (el.dataset[key] !== v) el.dataset[key] = v;
  };
  // After a paint: the place of a Position widget (the leader can look different), the Gap widget of the leader (once it has a lap; the gap
  // is empty for every car before its first lap, so that alone does not tell) and the fastest Best lap of the race (of all Best lap widgets,
  // marked on the themed ones).
  // S: the race frame of the paint (carByLane, rowOf), when there is one
  function decorate(
    nodes: { w: SF.Widget; el: HTMLElement; val: HTMLElement; layout?: SF.WidgetLayout }[] | null | undefined,
    S?: { carByLane?: (lane: number) => { laps?: unknown[] } | null; rowOf?: (c: never) => { pos?: number } | undefined } | null
  ) {
    if (!nodes?.length) return;
    const best: { el: HTMLElement; s: number; themed: boolean }[] = [];
    nodes.forEach(n => {
      if (!n?.el?.dataset) return;
      const themed = !!n.el.classList?.contains?.('wt'); // (?.: a stand-in page in the tests may lack it)
      if (n.w.type === 'bestlap') best.push({ el: n.el, s: seconds(n.val.textContent || ''), themed });
      if (!themed) return;
      if (n.w.type === 'position') {
        const p = (n.val.textContent || '').trim();
        mark(n.el, 'wtP', /^\d{1,2}$/.test(p) ? p : null);
      } else if (n.w.type === 'gap') {
        const c = Number.isInteger(n.w.lane) && S?.carByLane ? S.carByLane(n.w.lane as number) : null;
        const lead = !!c && !!c.laps?.length && S?.rowOf?.(c as never)?.pos === 1;
        mark(n.el, 'wtLead', lead ? '1' : null);
      }
    });
    const min = Math.min(...best.map(b => (Number.isFinite(b.s) && b.s > 0 ? b.s : Infinity)));
    best.forEach(b => b.themed && mark(b.el, 'wtFast', Number.isFinite(min) && b.s === min ? '1' : null));
  }
  const api = {
    THEMES,
    TOKENS,
    GLOW,
    GLOW_PARTS,
    glowOf,
    glowOn,
    EXTRAS,
    tokens,
    extrasOf,
    ownLook,
    SLANTS,
    ANGLE,
    clean,
    of,
    layoutTheme,
    ownSlant,
    themeSlant,
    slantOf,
    angleOf,
    slantShare,
    classOf,
    attrs,
    attrText,
    styleText,
    apply,
    canvas,
    decorate,
    seconds
  };
  root.WidgetThemes = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetThemes: typeof WidgetThemesLib;
