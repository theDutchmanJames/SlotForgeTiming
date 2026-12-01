// Public catalogue browser. One shared main-process revision check; no race-time polling.
(function (root: any) {
  const esc = (s: any) =>
    String(s ?? '').replace(/[&<>"']/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as any)[c]);
  function mount(box: any, api: any, options: any = {}) {
    let data: any = { cars: [] },
      source = 'paddock',
      busy = false,
      closed = false,
      timer: any,
      search = '',
      page = 0,
      local: any[] = [],
      markup = '',
      loadingImages = false,
      refreshing = false,
      pendingRefresh: any = null,
      connectionUI: any = null,
      connectionMount: any = null,
      connectionState: any;
    // a car without a picture: a colour from its model (the same model of another maker gets the same colour), so a page of them is not all grey
    const hueOf = (text: any) => {
      let h = 2166136261;
      for (const ch of String(text || '').toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
      return [0, 28, 48, 145, 178, 205, 230, 262, 292, 328][h % 10]; // (ten colours that look clearly different, not the whole wheel: most of it looks green)
    };
    const imageCache = new Map(),
      names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    const thumbnails = typeof CatalogueThumbnails !== 'undefined' ? CatalogueThumbnails.create() : null;
    box.classList.add('paddock-browser');
    box.innerHTML = `<div class="pb-toolbar"><div class="seg" role="group" aria-label="Car database"><button class="btn" data-source="local">Slotcar library</button><button class="btn on" data-source="paddock">Dealership Cars</button></div><label class="pf-search"><input type="search" data-search aria-label="Search cars" placeholder="Search by name, model or race class…"></label><button class="btn" data-connection>Connection settings</button><button class="btn" data-refresh>Refresh now</button></div><details class="dealership-inline" data-connection-panel hidden><summary>Connection settings</summary><div data-connection-form></div></details><p data-summary aria-live="polite"></p><p class="muted" data-guidance></p><p data-error role="status"></p><div class="pb-cars" data-cars></div><div class="pb-pages"><button class="btn" data-prev>Previous</button><span data-count></span><button class="btn" data-next>Next</button></div>`;
    if (options.shared) {
      box.querySelector('[aria-label="Car database"]').hidden = true;
      const tools = document.createElement('div');
      tools.className = 'row';
      tools.innerHTML =
        '<button class="btn primary" data-shared-add>Add slotcar</button><button class="btn" data-shared-saves>Save history &amp; recovery</button><button class="btn" data-local-only>Unlinked cars</button>';
      box.querySelector('.pb-toolbar').prepend(tools);
    }
    const q = (s: any) => [...box.querySelectorAll(s)].find(el => !el.closest('[data-connection-form]')),
      active = () => !closed && box.isConnected;
    function stop() {
      closed = true;
      clearTimeout(timer);
      observer.disconnect();
      imageCache.clear();
      connectionUI?.stop();
    }
    const observer = new MutationObserver(() => {
      if (!box.isConnected) stop();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    // Fetch one visible picture at a time. Keep base64 out of HTML parsing and
    // leave a turn for input/painting between pictures. Background checks do not
    // replace existing image nodes or decode unchanged pictures again.
    async function loadImages() {
      if (loadingImages) return;
      loadingImages = true;
      try {
        while (active()) {
          const img = q('img[data-picture]:not([data-loaded])');
          if (!img) break;
          img.dataset.loaded = 'true';
          const key = img.dataset.picture;
          let picture = imageCache.get(key);
          try {
            if (picture === undefined) {
              const load = () =>
                img.dataset.origin === 'local'
                  ? local.find(c => c.id === img.dataset.id)?.picture || ''
                  : api.paddockPicture(img.dataset.id, img.dataset.key);
              picture = thumbnails ? await thumbnails.get(key, load) : await load();
            }
          } catch {
            picture = '';
          }
          if (!active()) break;
          if (img.isConnected && picture) {
            if (!thumbnails) imageCache.set(key, picture);
            img.src = picture;
          }
          await new Promise(resolve => setTimeout(resolve, 16));
        }
      } finally {
        loadingImages = false;
      }
    }
    function paint() {
      if (!active()) return;
      box.querySelectorAll('[data-source]').forEach((b: any) => {
        b.classList.toggle('on', b.dataset.source === source);
        b.setAttribute('aria-pressed', String(b.dataset.source === source));
      });
      q('[data-source="paddock"]').textContent = 'Dealership Cars';
      const panel = q('[data-connection-panel]');
      panel.hidden = options.shared || source === 'local';
      q('[data-connection]').hidden = !options.shared;
      const connectionKey = JSON.stringify([source, !!data.connected, data.connection?.databaseId]);
      if (connectionState !== connectionKey) {
        connectionState = connectionKey;
        panel.open = !data.connected;
        connectionUI?.refresh();
        if (!panel.hidden && panel.open) ensureConnection();
      }
      q('[data-summary]').textContent =
        source === 'local'
          ? 'Your Timing cars'
          : (data.connection ? data.connection.name + ' · ' + (data.connected ? 'Connected' : 'Offline') : 'No Dealership connected') +
            (data.lastUpdated ? ' · Updated ' + new Date(data.lastUpdated).toLocaleString() : '');
      q('[data-guidance]').textContent = options.shared
        ? 'Your slotcar collection. Unlinked cars keep their existing records until you finish linking them.'
        : source === 'local'
          ? 'Cars managed in SlotForge Timing.'
          : 'Car details are managed in Paddock. Checks every 30 seconds while this view is open; only changes reload the catalogue. Finalised race results are sent back automatically.';
      if (options.shared) {
        q('[data-shared-add]').disabled = busy || !data.connected || !data.sharedCars;
      }
      // (2.4.0) the Dealership's own message (not connected…) belongs to the Dealership: not on the library, and quiet while it only says it is offline
      const err = q('[data-error]');
      err.hidden = source === 'local' && !options.shared;
      err.classList.toggle('pf-quiet', !data.connected);
      q('[data-refresh]').hidden = source === 'local';
      q('[data-refresh]').disabled = busy;
      if (options.guidance) q('[data-guidance]').textContent += ' ' + options.guidance;
      const available = options.shared ? [...data.cars, ...local] : source === 'local' ? local : data.cars;
      const list = available
        .filter(
          (c: any) =>
            (!options.accept || options.accept(c, source)) &&
            [c.name, c.maker, c.model, c.raceClassName || c.raceClass].join(' ').toLocaleLowerCase().includes(search.toLocaleLowerCase())
        )
        .sort((a: any, b: any) => names.compare(a.name, b.name));
      page = Math.min(page, Math.max(0, Math.ceil(list.length / 40) - 1));
      const html =
        list
          .slice(page * 40, page * 40 + 40)
          .map(
            (c: any) =>
              `<article class="pb-car">${(source === 'local' ? c.picture : c.pictureKey) ? `<img data-picture="${esc(source + ':' + c.id + ':' + (c.pictureKey || ''))}" data-id="${esc(c.id)}" data-key="${esc(c.pictureKey || '')}" data-origin="${source}" decoding="async" alt="">` : `<span class="pb-car-placeholder" aria-hidden="true" style="--h:${hueOf(c.model || c.name)}">${typeof Icons !== 'undefined' && Icons.has('car') ? Icons.svg('car', { size: 40 }) : '▱'}</span>`}<div><h3>${esc(c.name)}</h3><p>${esc([c.maker, c.raceClassName || c.raceClass].filter(Boolean).join(' · '))}</p><small>${c._timingOnly || source === 'local' ? 'Not yet linked' : c.capturedAt ? 'Available offline · captured ' + esc(new Date(c.capturedAt).toLocaleString()) : 'Available when connected'}</small></div><button class="btn" data-use="${esc(c.id)}" data-local-car="${c._timingOnly ? '1' : ''}" ${source === 'paddock' && !c._timingOnly && !data.connected && !c.capturedAt ? 'data-unavailable' : ''}>${options.choose ? 'Select car' : 'View car'}</button>${options.shared && !c._timingOnly ? `<button class="btn" data-shared-edit="${esc(c.id)}" ${!data.connected || !data.sharedCars ? 'disabled' : ''}>Edit car</button>` : ''}</article>`
          )
          .join('') ||
        '<p class="muted">' +
          (search
            ? 'No matching cars.'
            : source === 'local'
              ? 'No local cars yet.'
              : 'Connect to Dealership to load its available cars. A saved catalogue remains visible offline.') +
          '</p>';
      if (html !== markup) {
        markup = html;
        q('[data-cars]').innerHTML = html;
        const keys = new Set([...box.querySelectorAll('[data-picture]')].map(img => img.dataset.picture));
        for (const key of imageCache.keys()) if (!keys.has(key)) imageCache.delete(key);
      }
      loadImages();
      box.querySelectorAll('[data-use]').forEach((b: any) => (b.disabled = (busy && !refreshing) || b.hasAttribute('data-unavailable')));
      q('[data-count]').textContent = list.length + ' cars · Page ' + (page + 1) + ' of ' + Math.max(1, Math.ceil(list.length / 40));
      q('[data-prev]').disabled = page === 0;
      q('[data-next]').disabled = (page + 1) * 40 >= list.length;
    }
    function ensureConnection() {
      if (connectionMount) return connectionMount;
      const form = box.querySelector('[data-connection-form]');
      // Embedded buttons keep their own handlers; never invoke browser actions.
      form.onclick = (e: any) => e.stopPropagation();
      connectionMount = PaddockUI.mount(api, form, {
        compact: true,
        onChanged: async () => {
          if (pendingRefresh) await pendingRefresh;
          return refresh();
        }
      }).then((ui: any) => {
        connectionUI = ui;
        if (!active()) ui?.stop();
        return ui;
      });
      return connectionMount;
    }
    q('[data-connection-panel]').ontoggle = () => {
      const panel = q('[data-connection-panel]');
      if (panel.open && !panel.hidden) ensureConnection();
    };
    async function refresh(force = false) {
      if (!active() || busy) return;
      busy = true;
      refreshing = true;
      paint();
      pendingRefresh = (async () => {
        try {
          data = await api.paddockCatalogue(force);
          if (options.shared) {
            const rows = await api.paddockLocalCars();
            local = rows
              .filter((c: any) => !c.paddock)
              .map((c: any) => ({
                ...c,
                _timingOnly: true,
                name: [c.brand, c.manufacturer, c.model].filter(Boolean).join(' ') || 'Unnamed car'
              }));
          }
          if (active()) q('[data-error]').textContent = data.error || '';
        } catch (e: any) {
          if (active()) q('[data-error]').textContent = e.message;
        } finally {
          busy = false;
          refreshing = false;
          box.querySelectorAll('img[data-picture][data-loaded]').forEach((img: any) => {
            if (!img.getAttribute('src')) delete img.dataset.loaded;
          });
          paint();
        }
      })();
      try {
        await pendingRefresh;
      } finally {
        pendingRefresh = null;
      }
    }
    async function tick() {
      if (!active()) return stop();
      const modal = document.querySelector('dialog[open]');
      if (source === 'paddock' && !document.hidden && (!modal || modal.contains(box))) await refresh();
      if (active()) timer = setTimeout(tick, 30000);
    }
    q('[data-search]').oninput = (e: any) => {
      search = e.target.value;
      page = 0;
      paint();
    };
    box.onclick = async (e: any) => {
      const b = e.target.closest('button');
      if (!b) return;
      e.stopPropagation();
      if (b.hasAttribute('data-local-only')) return options.openLocal?.();
      if (b.hasAttribute('data-shared-add') || b.dataset.sharedEdit)
        return PaddockShared.open(api, b.dataset.sharedEdit, () => refresh(true));
      if (b.hasAttribute('data-shared-saves')) return PaddockShared.saves(api, () => refresh(true));
      if (b.dataset.source) {
        if (b.dataset.source === 'local' && options.openLocal) return options.openLocal();
        source = b.dataset.source;
        page = 0;
        if (source === 'local') {
          const [cars, classes] = await Promise.all([
            typeof referenceList === 'function' ? referenceList('slotcars') : api.paddockLocalCars(),
            api.list('raceclasses')
          ]);
          local = cars
            .filter((c: any) => !c.paddock)
            .map((c: any) => ({
              ...c,
              raceClassName: classes.find((x: any) => x.id === c.raceClass)?.name || '',
              name: [c.brand, c.manufacturer, c.model].filter(Boolean).join(' ') || 'Unnamed car'
            }));
          paint();
        } else await refresh();
        return;
      }
      if (b.hasAttribute('data-connection')) return PaddockUI.open(api, () => refresh());
      if (b.hasAttribute('data-refresh')) return refresh(true);
      if (b.hasAttribute('data-prev')) {
        page--;
        paint();
        return;
      }
      if (b.hasAttribute('data-next')) {
        page++;
        paint();
        return;
      }
      if (!b.dataset.use) return;
      // A periodic revision check must not steal keyboard focus or discard a
      // click. Finish that check, then select using the latest catalogue data.
      const requestedSource = source;
      if (pendingRefresh) await pendingRefresh;
      if (!active() || busy || source !== requestedSource) return;
      busy = true;
      paint();
      try {
        const selected = (b.dataset.localCar ? local : source === 'local' ? local : data.cars).find((c: any) => c.id === b.dataset.use);
        if (!selected) return;
        let car = selected._timingOnly || source === 'local' ? await api.getRecord('slotcars', selected.id) : null;
        if (!car) {
          if (data.connected) car = await api.paddockLink(selected.id);
          else car = selected.linked ? await api.getRecord('slotcars', selected.linked) : null;
          if (car?.paddock?.archived) car = null;
        }
        if (!car) throw Error('Reconnect to Paddock before selecting this car.');
        if (active()) await (options.choose || options.view)?.(car);
      } catch (err: any) {
        if (active()) q('[data-error]').textContent = err.message;
      } finally {
        busy = false;
        paint();
      }
    };
    paint();
    refresh().then(() => {
      if (active()) timer = setTimeout(tick, 30000);
    });
    return { stop, refresh };
  }
  function pick(api: any, choose: any, options: any = {}) {
    const dialog = document.createElement('dialog');
    dialog.className = 'paddock-dialog';
    dialog.innerHTML = `<header><div><span class="pf-eye">Parc fermé</span><h2>Choose a car</h2></div><button class="btn pf-close" data-close aria-label="Close" title="Close (Esc)">${typeof Icons !== 'undefined' && Icons.has('x') ? Icons.svg('x', { size: 18 }) : 'Close'}</button></header><div data-browser></div>`;
    document.body.append(dialog);
    dialog.showModal();
    const browser = mount(dialog.querySelector('[data-browser]'), api, {
      ...options,
      choose: async (car: any) => {
        await choose(car);
        dialog.close();
      }
    });
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.onclose = () => {
      browser.stop();
      dialog.remove();
    };
    return dialog;
  }
  root.PaddockBrowser = { mount, pick };
})(globalThis);
