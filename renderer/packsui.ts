// Content-only library. Imported copies are independent, editable app content.
const ContentPacksPage = (() => {
  let pending: any = null,
    message = '',
    working = false,
    createDraft = { id: '', name: '', author: '', version: '1.0.0', license: '', description: '' },
    chosen: any = {},
    themeOn = false;
  const h = (v: any) =>
    String(v ?? '').replace(/[&<>"']/g, (c: any) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as any)[c]);
  async function render(box: any) {
    box.onclick = box.oninput = box.onchange = null;
    const model = await api.packsList!(),
      locked = model.raceLocked || !!model.error,
      dis = locked ? ' disabled' : '';
    const counts = (p: any) =>
      Object.entries(p.counts)
        .filter(([, n]) => n)
        .map(([e, n]) => `${n} ${model.choices[e]?.label || e}`)
        .concat(p.themes.length ? [`${p.themes.length} theme${p.themes.length === 1 ? '' : 's'}`] : [])
        .join(' · ');
    const manifest = (p: any) =>
      `<p class="muted">${h(p.manifest.author)} · Version ${h(p.manifest.version)} · ${h(p.manifest.license)}</p><p>${h(p.manifest.description)}</p><p class="muted">${h(counts(p))}</p>`;
    const fields = [
      ['id', 'Pack ID', 'club.race-night'],
      ['name', 'Pack name', 'Club Night Collection'],
      ['author', 'Author', 'Your name or club'],
      ['version', 'Pack version', '1.0.0'],
      ['license', 'Licence / sharing terms', 'For example: CC-BY-4.0']
    ];
    box.innerHTML = `<p class="pack-message${model.error ? ' error' : ''}" role="status">${h(model.error || message)}</p>${model.raceLocked ? '<p class="error">Pack changes are locked until the race and its results review are finished.</p>' : ''}
   <section data-settings-group="installed"><h3>Installed packs</h3><p>Enable a pack to use its library. <b>Add to my content</b> creates editable copies in the usual SlotForge editors. Disabling or removing a pack does not remove those copies or change existing layouts.</p>
   <div class="pack-grid">${
     model.packs
       .map(
         (p: any) =>
           `<article class="pack-card" data-pack="${h(p.manifest.id)}"><div class="pack-heading"><h3>${h(p.manifest.name)}</h3><span class="pill">${p.enabled ? 'Enabled' : 'Disabled'}</span></div>${manifest(p)}${p.compatibility ? `<p class="error">${h(p.compatibility)}</p>` : ''}<div class="row"><button class="btn" data-pack-action="enable" data-enabled="${!p.enabled}"${dis}>${p.enabled ? 'Disable' : 'Enable'}</button>${Object.values(p.counts).some(Boolean) ? `<button class="btn primary" data-pack-action="copy"${locked || !p.enabled || p.compatibility ? ' disabled' : ''}>Add to my content</button>` : ''}<button class="btn" data-pack-action="export"${dis}>Export pack</button></div>${p.themes
             .map(
               (t: any) =>
                 `<div class="pack-theme"><span class="pack-swatches" aria-hidden="true">${Object.values(t.colors)
                   .map((c: any) => `<i style="background:${c}"></i>`)
                   .join(
                     ''
                   )}</span><span>${h(t.name)}</span><button class="btn" data-pack-action="theme" data-theme-id="${h(t.id)}"${locked || !p.enabled || p.compatibility ? ' disabled' : ''}>Apply theme</button></div>${t.warnings.length ? `<p class="muted">${h(t.warnings.join(' '))}</p>` : ''}`
             )
             .join(
               ''
             )}<details><summary>Version and removal</summary><p class="muted">ID: ${h(p.manifest.id)}. Updating a pack refreshes its library only. Existing copies keep your edits.</p><div class="row">${p.previousVersion ? `<button class="btn" data-pack-action="rollback"${dis}>Roll back to ${h(p.previousVersion)}</button>` : ''}<button class="btn danger" data-pack-action="remove"${dis}>Remove pack</button></div></details></article>`
       )
       .join('') ||
     '<div class="pack-empty">No content packs installed yet. Choose a pack below, or create one from your own content.</div>'
   }</div></section>
   <section data-settings-group="install"><h3>Install or update</h3><p>Choose a <b>.slotforge-pack</b> file. Review its author, version and content before installation. Installing does not change your current theme or race setup. Updates use the same Pack ID and a higher version.</p><button class="btn primary" id="pack-open"${dis}>Choose content pack…</button>${pending ? `<article class="pack-card pack-review"><h3>Review: ${h(pending.manifest.name)}</h3>${manifest(pending)}${pending.previousVersion ? `<p>Updates version ${h(pending.previousVersion)}. Previous author: ${h(pending.previousAuthor)}. One previous version is retained for rollback.</p>` : ''}<p>Content API 1 · Embedded media only · No scripts or network access</p><div class="row"><button class="btn primary" id="pack-install"${dis}>${pending.previousVersion ? 'Update' : 'Install'} pack</button><button class="btn" id="pack-cancel">Cancel</button></div></article>` : ''}</section>
   <section data-settings-group="create"><h3>Create and share</h3><p>Package existing content without changing it. Linked layouts, charts, images and audio dependencies are included automatically. Personal drivers, cars, tracks and race history are not included; remove those links before sharing. Packs cannot contain code, HTML, CSS, SVG or external media URLs.</p><div class="pack-fields">${fields.map(([k, label, placeholder]) => `<label>${label}<input data-pack-meta="${k}" value="${h((createDraft as any)[k])}" placeholder="${placeholder}" maxlength="${k === 'license' ? 200 : 100}"${dis}></label>`).join('')}<label>Description<textarea data-pack-meta="description" maxlength="1200"${dis}>${h(createDraft.description)}</textarea></label></div><p class="muted">Choose a stable Pack ID, such as club.race-night. Increase the pack version for updates. Only share content you have permission to distribute.</p><label><input id="pack-theme-on" type="checkbox" ${themeOn ? 'checked' : ''}${dis}> Include the current app colour palette</label><div class="pack-picks">${Object.entries(
     model.choices
   )
     .map(
       ([entity, c]: [string, any]) =>
         `<details><summary>${h(c.label)} <span class="muted">(${c.items.length})</span></summary>${c.items.map((r: any) => `<label><input type="checkbox" data-pack-pick="${entity}" data-item="${h(r.id)}" ${chosen[entity]?.includes(r.id) ? 'checked' : ''}${dis}> ${h(r.name)}</label>`).join('') || '<p class="muted">No saved items.</p>'}</details>`
     )
     .join('')}</div><button class="btn primary" id="pack-create"${dis}>Export content pack…</button></section>
   <section data-settings-group="recovery"><h3>Compatibility and recovery</h3><p>Content API ${model.apiVersion} · SlotForge ${h(model.appVersion)}. Packs declare compatible app versions. These content packs share existing content. Executable plugins are managed separately under Plugins. They can provide timing interfaces, widgets, pages, tools and race rules. Installing a content pack does not install or activate code plugins. Updates are installed manually; nothing downloads or updates in the background.</p><p>The pack library is separate from your database. Export packs to back them up or move them to another computer. A database backup includes copies you have added, but not the installed pack library. The library keeps a previous-file safety copy beside its data file.</p><button class="btn" id="pack-disable-all"${dis}>Disable all packs</button> ${model.canRecover ? `<button class="btn" id="pack-recover"${model.raceLocked ? ' disabled' : ''}>Restore library backup</button>` : ''}<p class="muted">This disables library use. It does not undo applied themes or remove copied content. Themes can be changed under App Theme; copied content can be edited or deleted in its normal editor.</p></section>`;
    AppSettingsPage.enhance(box, 'contentpacks');
    async function perform(fn: any) {
      if (working) return;
      working = true;
      box.setAttribute('aria-busy', 'true');
      box.querySelectorAll('button').forEach((b: any) => (b.disabled = true));
      try {
        message = (await fn()) || 'Done.';
      } catch (e: any) {
        message = e.message || String(e);
      } finally {
        working = false;
        box.removeAttribute('aria-busy');
        if (box.isConnected) await render(box);
      }
    }
    box.oninput = (e: any) => {
      const k = e.target.dataset.packMeta;
      if (k) (createDraft as any)[k] = e.target.value;
    };
    box.onchange = (e: any) => {
      const t = e.target;
      if (t.id === 'pack-theme-on') themeOn = t.checked;
      const key = t.dataset.packPick;
      if (key) {
        const set = new Set(chosen[key] || []);
        t.checked ? set.add(t.dataset.item) : set.delete(t.dataset.item);
        chosen[key] = [...set];
      }
    };
    // (after a question the page may have been left or redrawn, which replaces the button: then nothing is done)
    const still = (b: any) => b.isConnected && !b.disabled && !working;
    box.onclick = async (e: any) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const id = b.closest('[data-pack]')?.dataset.pack,
        a = b.dataset.packAction;
      if (b.id === 'pack-open')
        return perform(async () => {
          pending = null;
          const p = await api.packsOpen();
          pending = p.canceled ? null : p;
          return p.canceled ? 'No file chosen.' : 'Review the selected pack before installing.';
        });
      if (b.id === 'pack-cancel')
        return perform(async () => {
          await api.packsCancel();
          pending = null;
          return 'Installation cancelled.';
        });
      if (b.id === 'pack-install')
        return perform(async () => {
          await api.packsInstall();
          pending = null;
          return 'Pack installed. Add its content or apply a theme when you are ready.';
        });
      if (b.id === 'pack-recover') {
        if (
          !(await Dialog.confirm(
            'Restore the previous pack library? Your current library file will be preserved, and copied app content will not change.',
            { ok: 'Restore library' }
          )) ||
          !still(b)
        )
          return;
        return perform(async () => {
          await api.packsRecover();
          return 'Previous pack library restored.';
        });
      }
      if (b.id === 'pack-disable-all')
        return perform(async () => {
          await api.packsDisableAll();
          return 'All packs disabled. Your existing content is unchanged.';
        });
      if (b.id === 'pack-create')
        return perform(async () => {
          const cs = getComputedStyle(document.documentElement),
            colors = Object.fromEntries(
              Theme.COLORS.map(([k]) => [k, Theme.hex6(cs.getPropertyValue('--' + k)) || (Theme.DEFAULT as any)[k]])
            );
          const result = await api.packsCreate(
            chosen,
            { ...createDraft, minAppVersion: model.appVersion },
            themeOn ? [{ id: 'app-theme', name: createDraft.name || 'App theme', colors }] : []
          );
          return result.saved ? 'Saved ' + result.file : 'Export cancelled.';
        });
      const ask: any =
        a === 'remove'
          ? [
              'Remove this pack from the library? Content you already copied and themes you applied will remain.',
              { ok: 'Remove pack', danger: true }
            ]
          : a === 'copy'
            ? ['Add new editable copies of this pack’s content? Existing copies and layouts will not be updated.', { ok: 'Add copies' }]
            : a === 'theme'
              ? ['Apply these colours as your Custom app theme? You can change them under App Theme.', { ok: 'Apply theme', danger: true }]
              : null;
      if (ask && (!(await Dialog.confirm(...(ask as [any, any]))) || !still(b))) return;
      if (a)
        return perform(async () => {
          if (a === 'enable') await api.packsEnable(id, b.dataset.enabled === 'true');
          if (a === 'remove') await api.packsRemove(id);
          if (a === 'rollback') await api.packsRollback(id);
          if (a === 'copy') {
            const counts = await api.packsCopy(id);
            state.refs = {};
            return (
              'Added editable copies: ' +
              Object.entries(counts)
                .map(([e, n]) => n + ' ' + (model.choices[e]?.label || e))
                .join(', ') +
              '.'
            );
          }
          if (a === 'theme') {
            state.settings = await api.packsTheme(id, b.dataset.themeId);
            applyTheme();
            return 'Theme applied. It remains available as your Custom theme.';
          }
          if (a === 'export') {
            const r = await api.packsExport(id);
            return r.saved ? 'Saved ' + r.file : 'Export cancelled.';
          }
          return 'Pack library updated.';
        });
    };
    TransferViews.attach(box, 'packs');
  }
  return { render };
})();

// Both sharing formats keep their existing handlers and storage. This switch
// only chooses the workflow; it does not migrate, delete or import anything.
const TransferViews = (() => {
  let current = 'items';
  const select = (mode: any) => {
    current = mode === 'packs' ? 'packs' : 'items';
  };
  async function render(box: any) {
    return current === 'packs' ? ContentPacksPage.render(box) : renderTransferSettings(box);
  }
  function attach(box: any, mode: string) {
    if (!box || box.nodeType !== 1) return;
    select(mode);
    box.querySelector(':scope > .transfer-views')?.remove();
    if (typeof SETTINGS_TABS !== 'undefined' && SETTINGS_TABS.some(t => t[0] === 'packs')) return; // (2.4.0, Settings Hub: Content Packs is a page of its own)
    const nav = document.createElement('div');
    nav.className = 'transfer-views';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Import and Export workflow');
    nav.innerHTML = `<button class="btn" data-transfer-view="items" aria-pressed="${mode === 'items'}"><strong>Items and database backups</strong><small>Share selected items, import copies or restore a backup</small></button><button class="btn" data-transfer-view="packs" aria-pressed="${mode === 'packs'}"><strong>Content Packs</strong><small>Share named collections with versions and a reusable library</small></button>`;
    nav.querySelectorAll('button').forEach(
      b =>
        (b.onclick = async (e: any) => {
          e.stopPropagation();
          if (current === b.dataset.transferView) return;
          nav.querySelectorAll('button').forEach(x => (x.disabled = true));
          select(b.dataset.transferView);
          try {
            await render(box);
          } catch (err: any) {
            if (box.isConnected) {
              const p = document.createElement('p');
              p.setAttribute('role', 'alert');
              p.textContent = err.message;
              box.append(p);
              nav.querySelectorAll('button').forEach(x => (x.disabled = false));
            }
          }
        })
    );
    box.prepend(nav);
  }
  return { render, attach, select };
})();
