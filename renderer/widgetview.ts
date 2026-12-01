// One presentation/layout contract for live widgets, previews and embedded cells.
// Adapters own content layout, Frame owns appearance and safe text geometry.
const WidgetViewLib = (function (root: any) {
  const get = (name: string) => root[name];
  const esc = (value: string | null | undefined) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      c =>
        (
          ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
          }) as any
        )[c]
    );
  function kind(w: any) {
    return get('Widgets').layoutOfWidget(w);
  }
  function classes(w: SF.Widget) {
    const W = get('Widgets'),
      d = W.def(w.type);
    return (
      (d?.button ? ' btnw' : '') +
      W.alignClassOf(w) +
      W.clockClassOf(w) +
      (d?.layout === 'chart' ? ' chart-widget' : '') +
      (d?.layout === 'aio' ? ' aio-widget' : '')
    );
  }
  function style(w: any, l: any, { row = false } = {}) {
    const W = get('Widgets'),
      F = get('Frame'),
      d = W.def(w.type),
      U = W.U,
      H = W.heightOf(l),
      c = W.colorsOf(w, l);
    const stripe = row ? null : F.laneStripe(w, l, W.laneBackgroundOf(w, l), U);
    const radius = row ? '' : F.corner(w, l, U);
    return `left:${(w.x / U) * 100}%;top:${(w.y / H) * 100}%;width:${(w.w / U) * 100}%;height:${(w.h / H) * 100}%;font-size:${(w.textSize || d.textSize) / 10}cqw;color:${W.cssVal(c.color) || 'var(--ink)'};${F.css(c.bg, w, 'var(--line)', l, U)};--wf:${F.solidity(w, l)};${radius ? 'border-radius:' + radius + ';' : ''}${stripe?.css || ''}`;
  }
  function html(
    w: SF.Widget,
    l: SF.WidgetLayout,
    content: string,
    { row = false, extraClass = '', attributes = '', decoration = '' } = {}
  ) {
    const W = get('Widgets'),
      F = get('Frame'),
      stripe = row ? null : F.laneStripe(w, l, W.laneBackgroundOf(w, l), W.U);
    return `<div class="lw${extraClass}${classes(w)}${stripe?.cls || ''}" ${attributes} style="${style(w, l, { row })}">${!row && W.showTitleOf(w) ? `<span class="lw-title" style="${W.titleStyleOf(w)}">${esc(W.titleOf(w))}</span>` : ''}<span class="lw-val" style="${W.valueStyleOf(w)}">${content}</span>${decoration}</div>`;
  }
  function mount(canvas: any, w: SF.Widget, l: SF.WidgetLayout, o: any = {}) {
    const W = get('Widgets'),
      F = get('Frame'),
      d = W.def(w.type),
      el = root.document.createElement('div'),
      val = root.document.createElement(d.button ? 'button' : 'span');
    el.className = 'lw live' + classes(w);
    val.className = 'lw-val';
    el.style.cssText = style(w, l);
    if (!d.button) val.style.cssText = W.valueStyleOf(w);
    let tit = null;
    if (W.showTitleOf(w)) {
      tit = root.document.createElement('span');
      tit.className = 'lw-title';
      tit.textContent = W.titleOf(w);
      tit.style.cssText = W.titleStyleOf(w);
      el.appendChild(tit);
    }
    const stripe = F.laneStripe(w, l, W.laneBackgroundOf(w, l), W.U);
    if (stripe.cls) {
      el.className += stripe.cls;
      el.style.setProperty('--lane-stripe', stripe.color);
      el.style.setProperty('--lane-size', stripe.size);
    }
    if (d.button)
      val.onclick = (ev: any) => {
        ev?.currentTarget?.blur?.();
        o.onButton?.(w.type);
      };
    el.appendChild(val);
    canvas.appendChild(el);
    return { w, el, val, tit, layout: l, base: W.colorsOf(w, l), last: null };
  }
  const adapters = {
    text: (n: any) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'text' }),
    list: (n: any) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'list' }),
    stock: (n: any) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'stock' }),
    strategy: (n: any) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'strategy' }),
    pitcontrol: (n: any) => get('PitWidgets').fit(n),
    gauge: (n: any) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'gauge' }),
    aio: (n: any) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'aio' }),
    composition: (n: any) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'composition' }),
    clock: (n: any) => get('Widgets').fitClock(n.el, n.w),
    rows: (n: any) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'rows' }),
    weather: (n: any) => {
      // The weather adapter adds an inner shrink factor. Remove the previous
      // factor before fitting the outer text after a resize (fresh DOM has none).
      const inner = n.val.firstElementChild;
      if (/(^|\s)(wxw|wxt)(\s|$)/.test(String(inner?.className || ''))) inner.style.fontSize = '';
      get('Frame').fit(n.el, { ...n.w, layoutKind: 'text' });
      return get('WxW')?.fit(n.val);
    },
    delta: (n: any, o: any) => {
      const D = get('Delta');
      if (D?.fitQuick) D.fitQuick(n.val, undefined, o?.note);
      else D?.fit(n.val);
    },
    // Media and SVG charts already size their own content with CSS/viewBox.
    media: () => {},
    chart: () => {},
    flow: (n: any) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'text' })
  };
  // Embedded charts share the host's paint/fit lifecycle. Weak keys keep state
  // scoped to mounted DOM; removing a composition needs no timer cleanup.
  const componentCells = new WeakMap();
  function paintComponent(cell: any) {
    const { el, val, descriptor } = cell;
    if (!el.isConnected || !el.clientWidth || !el.clientHeight) return;
    const out: any = descriptor.render({ width: el.clientWidth, height: el.clientHeight });
    if (cell.html !== out.html) {
      val.innerHTML = out.html;
      cell.html = out.html;
      cell.chartTrackFrame = null;
    }
    if (out.chartTrack) get('ChartWidgets')?.updateTrack(cell, out, descriptor.state);
  }
  function updateComponents(n: any, out: any = {}) {
    if (!out.components?.length) return;
    const descriptors = new Map(out.components.map((d: any) => [d.id, d]));
    n.val.querySelectorAll('[data-wc-component]').forEach((el: any) => {
      const descriptor = descriptors.get(el.dataset.wcComponent);
      if (!descriptor) return;
      const val = el.querySelector(':scope > .lw-val');
      if (!val) return;
      let cell = componentCells.get(el);
      if (!cell) {
        cell = { el, val };
        componentCells.set(el, cell);
      }
      cell.descriptor = descriptor;
      paintComponent(cell);
    });
  }
  function fit(n: any, out: any = {}, o: any = {}) {
    if (!n?.val?.style || !n.el?.classList) return;
    if (!o.cell) get('Frame').present(n.el, n.w, n.layout, out, o.refit);
    if (!o.cell) get('Frame').fitTitle?.(n.el, n.w);
    const result = (adapters as any)[kind(n.w)](n, o);
    updateComponents(n, out);
    return result;
  }
  // A row/component only needs fit options, not pictures or a second copy of a
  // composition. These attributes retain its identity through HTML generation.
  function attributes(w: any) {
    const opt = {};
    for (const key of ['style', 'look', 'gaugeScale', 'pictureScale']) if (w.opt?.[key] !== undefined) (opt as any)[key] = w.opt[key];
    return `data-wv-type="${esc(w.type)}" data-wv-fit="${esc(JSON.stringify({ opt, composition: !!w.opt?.composition, typography: w.typography }))}"`;
  }
  // (audit 2026-11, speed) many cells at once: every size is cleared, then all are measured, then each is fitted, so the page is laid out once
  // for the measuring, not once per cell
  function fitCells(els: any, parent: any = {}) {
    const vals = els.map((el: any) => el?.querySelector?.(':scope > .lw-val') || null);
    vals.forEach((v: any) => {
      if (v) v.style.fontSize = '';
    });
    const pre: any = els.map((el: any, i: any) =>
      vals[i] && el.clientWidth ? { w: el.clientWidth, size: parseFloat(root.getComputedStyle(vals[i]).fontSize) || 20 } : null
    );
    els.forEach((el: any, i: any) => {
      if (pre[i]) fitCell(el, parent, pre[i]);
    });
  }
  function fitCell(el: any, parent: any = {}, pre = null) {
    const val = el?.querySelector?.(':scope > .lw-val');
    if (!val || !(pre ? (pre as any).w : el.clientWidth)) return;
    let saved: any = {};
    try {
      saved = JSON.parse(el.dataset.wvFit || '{}');
    } catch {
      /* older markup */
    }
    if (!pre) val.style.fontSize = '';
    const size = pre ? (pre as any).size : parseFloat(root.getComputedStyle(val).fontSize) || 20;
    const w = {
      type: el.dataset.wvType || 'rowcell',
      w: pre ? (pre as any).w : el.clientWidth,
      // Render-only size from the proportionally scaled row, never saved.
      ...(!saved.typography && !parent.typography && el.closest('.rrow') ? { rowTextSize: size } : {}),
      opt: saved.opt || {},
      typography: saved.typography ||
        parent.typography || {
          mode: 'manual',
          valueSize: size,
          minSize: 11,
          shrink: true
        }
    };
    if (saved.composition) w.opt.composition = true;
    fit({ el, val, w, layout: {} }, {}, { cell: true });
    const cell = componentCells.get(el);
    if (cell) paintComponent(cell);
  }
  const api = {
    kind,
    classes,
    style,
    html,
    mount,
    fit,
    fitCell,
    fitCells,
    attributes,
    updateComponents,
    adapters
  };
  root.WidgetView = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetView: typeof WidgetViewLib;
