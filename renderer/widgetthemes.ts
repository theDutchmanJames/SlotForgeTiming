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
  // the class of a themed widget (' wt wt-endurance') and of a slant (' wt-slant-left'); nothing for a plain Classic widget
  const classOf = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    const t = of(w, l),
      s = slantOf(w, l);
    return (t ? ` wt wt-${t}` : '') + (s ? ` wt-slant-${s}` : '');
  };
  // what the style sheet needs to know: the kind of widget, its lane (1 to 8) and the lane colour
  function attrs(w: SF.Widget, l: SF.WidgetLayout | null | undefined): { data: { wtK?: string; wtLane?: string }; lane: string } {
    if (!of(w, l)) return { data: {}, lane: '' };
    const lane = Number.isInteger(w.lane) && (w.lane as number) >= 0 && (w.lane as number) < 8 ? (w.lane as number) : null;
    const colour = lane === null ? '' : root.Frame?.laneColour?.(w, l) || '';
    return { data: { wtK: w.type, ...(lane === null ? {} : { wtLane: String(lane + 1) }) }, lane: colour };
  }
  // the same as attribute text, for widgets drawn as HTML
  function attrText(w: SF.Widget, l: SF.WidgetLayout | null | undefined) {
    const a = attrs(w, l);
    return `${a.data.wtK ? ` data-wt-k="${esc(a.data.wtK)}"` : ''}${a.data.wtLane ? ` data-wt-lane="${esc(a.data.wtLane)}"` : ''}`;
  }
  // (the leading ; ends a declaration before it that has none)
  const styleText = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    const c = attrs(w, l).lane;
    return (c && /^#[0-9a-f]{3,8}$/i.test(c) ? `;--lanec:${c};` : '') + (slantOf(w, l) ? `;--wt-slant:${slantShare(w)}%;` : '');
  };
  // on a mounted widget element
  function apply(el: HTMLElement, w: SF.Widget, l: SF.WidgetLayout | null | undefined) {
    const a = attrs(w, l);
    if (!el?.dataset) return;
    delete el.dataset.wtK;
    delete el.dataset.wtLane;
    Object.assign(el.dataset, a.data);
    // (?.: a stand-in page in the tests may lack them)
    if (a.lane && /^#[0-9a-f]{3,8}$/i.test(a.lane)) el.style?.setProperty?.('--lanec', a.lane);
    else el.style?.removeProperty?.('--lanec');
    if (slantOf(w, l)) el.style?.setProperty?.('--wt-slant', slantShare(w) + '%');
    else el.style?.removeProperty?.('--wt-slant');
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
