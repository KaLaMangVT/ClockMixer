/* ClockMixer manager window */
(async function () {
  'use strict';
  const Core = window.ClockCore;
  const api = window.api;

  const S = {
    data: null,
    env: null,
    page: 'clocks',
    editId: null,
    editTab: 'general',
    addTheme: 'midnight',
    views: new Map(), // key -> {view, clockId}
  };
  const t = (k) => window.I18N.t(S.data.settings.language, k);
  const $ = (sel, root = document) => root.querySelector(sel);

  const CREDITS = {
    creator: 'KaLaMangVT',
    links: [
      ['GitHub', 'https://github.com/KaLaMangVT/ClockMixer'],
      ['Donate', 'https://sociabuzz.com/kalamangvt/donate'],
      ['YouTube', 'https://www.youtube.com/@KaLaMangVT'],
    ],
  };

  // ------------------------------------------------------------ helpers
  function el(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(e.dataset, v);
      else if (k === 'style') e.style.cssText = v;
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, v);
    }
    for (const c of children.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  }
  const getClock = (id) => S.data.clocks.find((c) => c.id === id);
  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  function pathPatch(path, value) {
    const keys = path.split('.');
    const root = {};
    let cur = root;
    keys.forEach((k, i) => { if (i === keys.length - 1) cur[k] = value; else cur = cur[k] = {}; });
    return root;
  }
  function deepMerge(target, patch) {
    for (const k of Object.keys(patch)) {
      const v = patch[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) deepMerge(target[k], v);
      else target[k] = v;
    }
    return target;
  }
  function toast(msg) {
    const box = $('#toast');
    box.textContent = msg;
    box.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => box.classList.remove('show'), 2200);
  }
  /** Small in-app text prompt (window.prompt is not available in Electron). */
  function askText(title, value = '') {
    return new Promise((resolve) => {
      const input = el('input', { type: 'text', value });
      const close = (v) => { overlay.remove(); resolve(v); };
      const overlay = el('div', { class: 'modal-bg', onclick: (e) => { if (e.target === overlay) close(null); } },
        el('div', { class: 'modal' },
          el('h3', { text: title }), input,
          el('div', { class: 'stack end' },
            el('button', { class: 'btn ghost', onclick: () => close(null), text: t('cancel') }),
            el('button', { class: 'btn primary', onclick: () => close(input.value.trim()), text: 'OK' }))));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') close(input.value.trim()); if (e.key === 'Escape') close(null); });
      document.body.append(overlay);
      input.focus(); input.select();
    });
  }

  const debouncers = new Map();
  function debounced(key, fn, ms = 80) {
    clearTimeout(debouncers.get(key));
    debouncers.set(key, setTimeout(fn, ms));
  }

  // ------------------------------------------------------------ views
  function mountView(key, container, clock, interactive = true, hideControls = false) {
    unmountView(key);
    const view = Core.createView(container, clock, {
      interactive,
      hideControls,
      lang: S.data.settings.language,
      platformIcons: S.data.settings.platformIcons || {},
      customPlatforms: S.data.settings.customPlatforms || [],
      t,
      onAction: (a, arg) => api.clockAction(clock.id, a, arg),
    });
    S.views.set(key, { view, clockId: clock.id });
    return view;
  }
  function unmountView(key) {
    const v = S.views.get(key);
    if (v) { v.view.destroy(); S.views.delete(key); }
  }
  function unmountAll() { for (const k of [...S.views.keys()]) unmountView(k); }
  function updateViewsFor(clock) {
    for (const [, v] of S.views) if (v.clockId === clock.id) v.view.update(clock);
  }

  // ------------------------------------------------------------ navigation
  function navigate(page, id) {
    if (page !== S.page || id !== S.editId) S.themeGridScroll = 0;
    S.page = page;
    if (page === 'edit') {
      S.editId = id || S.editId;
      if (!getClock(S.editId)) S.page = 'clocks';
    }
    render();
  }

  function renderNav() {
    const nav = $('#nav');
    nav.innerHTML = '';
    const items = [
      ['clocks', '◷', t('myClocks')],
      ['add', '＋', t('addClock')],
      ['settings', '⚙', t('settings')],
      ['help', '?', t('help')],
    ];
    for (const [p, icon, label] of items) {
      const active = S.page === p || (S.page === 'edit' && p === 'clocks');
      nav.append(el('button', { class: 'nav-item' + (active ? ' active' : ''), onclick: () => navigate(p) },
        el('span', { class: 'nav-icon', text: icon }), el('span', { text: label })));
    }
    $('#side-foot').innerHTML = '';
    $('#side-foot').append(
      el('div', { class: 'side-count', text: `${S.data.clocks.filter((c) => c.visible).length} / ${S.data.clocks.length} ${t('onScreen')}` }),
      el('div', { class: 'side-actions' },
        el('button', { class: 'btn ghost sm', onclick: () => api.allWidgets('show'), text: t('showAll') }),
        el('button', { class: 'btn ghost sm', onclick: () => api.allWidgets('hide'), text: t('hideAll') }),
      ),
      el('div', { class: 'side-credit' }, `v${S.env.version} · by `,
        el('a', { href: CREDITS.links[0][1], target: '_blank', rel: 'noopener', text: CREDITS.creator })),
    );
  }

  function render(opts = {}) {
    const main = $('#main');
    const keepTop = opts.keepScroll ? main.scrollTop : 0;
    unmountAll();
    renderNav();
    main.innerHTML = '';
    main.scrollTop = 0;
    if (opts.keepScroll) requestAnimationFrame(() => { main.scrollTop = keepTop; });
    const pages = { clocks: renderClocks, add: renderAdd, edit: renderEdit, settings: renderSettings, help: renderHelp };
    (pages[S.page] || renderClocks)(main);
  }

  // ------------------------------------------------------------ page: clocks
  function renderClocks(main) {
    main.append(el('header', { class: 'page-head' },
      el('div', {}, el('h1', { text: t('myClocks') }), el('p', { class: 'muted', text: t('myClocksSub') })),
      el('div', { class: 'head-actions' },
        el('button', { class: 'btn ghost', onclick: () => api.allWidgets('unlock'), text: '🔓 ' + t('unlockAll') }),
        el('button', { class: 'btn primary', onclick: () => navigate('add'), text: '＋ ' + t('newClock') }),
      )));

    if (!S.data.clocks.length) {
      main.append(el('div', { class: 'empty' },
        el('div', { class: 'empty-icon', text: '◷' }),
        el('p', { text: t('noClocksYet') }),
        el('button', { class: 'btn primary', onclick: () => navigate('add'), text: '＋ ' + t('newClock') })));
      return;
    }

    const grid = el('div', { class: 'grid' });
    main.append(grid);
    for (const c of S.data.clocks) grid.append(clockCard(c));
  }

  function clockCard(c) {
    const preview = el('div', { class: 'card-preview checker' });
    const vis = el('input', {
      type: 'checkbox', checked: c.visible,
      onchange: (e) => api.updateClock(c.id, { visible: e.target.checked }),
    });
    const card = el('div', { class: 'card' + (c.visible ? '' : ' hidden-clock') },
      preview,
      el('div', { class: 'card-body' },
        el('div', { class: 'card-title' },
          el('div', {}, el('div', { class: 'card-name', text: c.name || t('type_' + c.type) }),
            el('div', { class: 'card-meta', text: metaText(c) })),
          el('label', { class: 'switch', title: t('showOnDesktop') }, vis, el('span'))),
        el('div', { class: 'card-actions' },
          el('button', { class: 'btn sm', onclick: () => navigate('edit', c.id), text: '✎ ' + t('edit') }),
          el('button', { class: 'btn ghost sm', title: t('locate'), onclick: () => api.focusClock(c.id), text: '◎' }),
          el('button', { class: 'btn ghost sm', title: t('duplicate'), onclick: () => api.duplicateClock(c.id), text: '⧉' }),
          el('button', { class: 'btn ghost sm danger', title: t('delete'), onclick: () => confirmDelete(c), text: '🗑' }),
        )));
    preview.addEventListener('dblclick', () => navigate('edit', c.id));
    requestAnimationFrame(() => mountView('card:' + c.id, preview, c, true, true));
    return card;
  }

  function metaText(c) {
    const bits = [];
    if (c.options.timeZone && c.options.timeZone !== 'local') bits.push(Core.zoneCity(c.options.timeZone));
    if (c.window.locked) bits.push('🔒 ' + t('locked'));
    if (c.window.alwaysOnTop) bits.push('📌');
    if (c.state && c.state.running) bits.push('▶ ' + t('running'));
    if (c.state && c.state.ringing) bits.push('🔔');
    if (c.type === 'alarm') bits.push(`${(c.options.alarms || []).filter((a) => a.enabled).length} ${t('alarmsOn')}`);
    return [t('type_' + c.type), ...bits].join('  ·  ');
  }

  function confirmDelete(c) {
    if (window.confirm(`${t('confirmDelete')} "${c.name}"?`)) {
      api.removeClock(c.id);
      if (S.editId === c.id) navigate('clocks');
    }
  }

  // ------------------------------------------------------------ page: add
  function renderAdd(main) {
    main.append(el('header', { class: 'page-head' },
      el('div', {}, el('h1', { text: t('addClock') }), el('p', { class: 'muted', text: t('addSub') })),
      el('div', { class: 'head-actions' },
        el('button', { class: 'btn ghost', onclick: async () => { const n = await api.importPreset(); if (n) toast(`${t('imported')} ${n}`); }, text: '⇩ ' + t('importPreset') }))));

    // theme picker (expandable gallery with live previews)
    const sampleForThemes = Core.makeClock('digital', {}, null);
    main.append(el('h2', { class: 'group-title', text: t('chooseStyle') }),
      themeGallery(sampleForThemes, S.addTheme, (key) => { S.addTheme = key; render({ keepScroll: true }); }));

    main.append(el('h2', { class: 'group-title', text: t('chooseType') }));
    const grid = el('div', { class: 'grid add-grid' });
    main.append(grid);
    for (const type of Core.TYPE_ORDER) {
      const sample = Core.makeClock(type, { style: themeStyle(S.addTheme) }, null);
      if (type === 'countdown') sample.state = { running: true, endAt: Date.now() + 4 * 60e3 + 32e3, finished: false, ringing: false };
      if (type === 'stopwatch') sample.state = { running: true, startAt: Date.now() - 83e3, elapsed: 0, laps: [{ n: 2, total: 61e3, split: 29e3 }, { n: 1, total: 32e3, split: 32e3 }] };
      if (type === 'ticker') sample.options.slides = [{ id: 'a', kind: 'social', platform: 'x', text: 'clockmixer' }, { id: 'b', kind: 'text', label: 'Art', text: '#clockmixer_art' }, { id: 'c', kind: 'date' }];
      if (type === 'alarm') sample.options.alarms = [{ id: 'x', time: '07:30', days: [1, 2, 3, 4, 5], label: '', enabled: true }];
      const preview = el('div', { class: 'card-preview tall checker' });
      grid.append(el('div', { class: 'card add-card', onclick: () => create(type) },
        preview,
        el('div', { class: 'card-body' },
          el('div', { class: 'card-name', text: t('type_' + type) }),
          el('div', { class: 'card-meta wrap', text: t('desc_' + type) }))));
      requestAnimationFrame(() => mountView('add:' + type, preview, sample, false));
    }

    // custom presets
    main.append(el('h2', { class: 'group-title', text: t('myPresets') }));
    if (!S.data.customPresets.length) {
      main.append(el('p', { class: 'muted', text: t('noPresets') }));
    } else {
      const pg = el('div', { class: 'grid add-grid' });
      main.append(pg);
      for (const p of S.data.customPresets) {
        const sample = Core.makeClock(p.type, { options: p.options, style: p.style }, null);
        const preview = el('div', { class: 'card-preview tall checker' });
        pg.append(el('div', { class: 'card add-card' },
          preview,
          el('div', { class: 'card-body' },
            el('div', { class: 'card-name', text: p.name }),
            el('div', { class: 'card-meta', text: t('type_' + p.type) }),
            el('div', { class: 'card-actions' },
              el('button', { class: 'btn primary sm', onclick: () => createFromPreset(p), text: '＋ ' + t('use') }),
              el('button', { class: 'btn ghost sm', onclick: () => api.exportPreset(p.id), text: '⇧ ' + t('export') }),
              el('button', { class: 'btn ghost sm danger', onclick: () => api.removePreset(p.id), text: '🗑' })))));
        requestAnimationFrame(() => mountView('preset:' + p.id, preview, sample, false));
      }
    }
  }

  /**
   * Theme picker: a compact row of chips + "Show all themes" which expands a grid of
   * live previews (rendered with the given sample clock).
   */
  function themeGallery(sampleClock, selectedKey, onPick) {
    const keys = Object.keys(Core.THEMES);
    const box = el('div', { class: 'theme-gallery' + (S.themesOpen ? ' open' : '') });
    const chips = el('div', { class: 'theme-row' });
    const QUICK = 8;
    const quick = keys.slice(0, QUICK);
    if (selectedKey && !quick.includes(selectedKey)) quick[QUICK - 1] = selectedKey;
    for (const key of quick) {
      chips.append(el('button', { class: 'theme-chip' + (selectedKey === key ? ' active' : ''), onclick: () => onPick(key) },
        el('span', { class: 'swatch', style: `background:${swatchBg(key)}` }), t('theme_' + key)));
    }
    const toggle = el('button', {
      class: 'theme-chip more', text: (S.themesOpen ? '▴ ' + t('fewerThemes') : `▾ ${t('allThemes')} (${keys.length})`),
      onclick: () => {
        S.themesOpen = !S.themesOpen;
        for (const k of [...S.views.keys()]) if (k.startsWith('theme:')) unmountView(k);
        box.replaceWith(themeGallery(sampleClock, selectedKey, onPick));
      },
    });
    chips.append(toggle);
    box.append(chips);
    if (S.themesOpen) {
      const grid = el('div', { class: 'theme-grid' });
      for (const key of keys) {
        const prev = el('div', { class: 'theme-prev checker' });
        const card = el('button', { class: 'theme-card' + (selectedKey === key ? ' active' : ''), onclick: () => onPick(key), title: t('theme_' + key) },
          prev, el('span', { class: 'theme-card-name', text: t('theme_' + key) }));
        grid.append(card);
        const sample = Core.clone(sampleClock);
        // own id: previews must never receive live updates meant for the real clock
        sample.id = 'preview-theme-' + key;
        sample.style = Object.assign(Core.clone(Core.DEFAULT_STYLE), Core.THEMES[key]);
        requestAnimationFrame(() => mountView('theme:' + key, prev, sample, false, true));
      }
      box.append(grid);
      // keep the grid where the user left it when the gallery is rebuilt after a pick
      grid.addEventListener('scroll', () => { S.themeGridScroll = grid.scrollTop; });
      requestAnimationFrame(() => { grid.scrollTop = S.themeGridScroll || 0; });
    }
    return box;
  }

  function themeStyle(key) {
    if (key === 'midnight') return S.data.settings.defaultStyle ? Core.clone(S.data.settings.defaultStyle) : {};
    return Object.assign(Core.clone(Core.DEFAULT_STYLE), Core.THEMES[key]);
  }
  function swatchBg(key) {
    const s = Object.assign({}, Core.DEFAULT_STYLE, Core.THEMES[key]);
    if (s.background === 'transparent') return 'repeating-conic-gradient(#555 0 25%, #333 0 50%) 50% / 10px 10px';
    if (s.background === 'chroma') return s.chromaColor;
    if (s.background === 'gradient') return `linear-gradient(135deg, ${s.bgColor}, ${s.bgColor2})`;
    return `linear-gradient(135deg, ${s.bgColor} 55%, ${s.accentColor} 55%)`;
  }

  async function create(type) {
    const style = themeStyle(S.addTheme);
    const c = await api.createClock(type, { style });
    S.data = (await api.getState()).data;
    toast(t('created'));
    navigate('edit', c.id);
  }
  async function createFromPreset(p) {
    const c = await api.createClock(p.type, { options: p.options, style: p.style, bounds: p.size, name: p.name });
    S.data = (await api.getState()).data;
    navigate('edit', c.id);
  }

  // ------------------------------------------------------------ page: edit
  function renderEdit(main) {
    const c = getClock(S.editId);
    if (!c) return renderClocks(main);

    const nameInput = el('input', {
      class: 'title-input', value: c.name, placeholder: t('type_' + c.type),
      oninput: (e) => debounced('name', () => api.updateClock(c.id, { name: e.target.value }), 250),
    });
    main.append(el('header', { class: 'page-head edit-head' },
      el('div', { class: 'edit-title' },
        el('button', { class: 'btn ghost sm', onclick: () => navigate('clocks'), text: '← ' + t('back') }),
        nameInput,
        el('span', { class: 'badge', text: t('type_' + c.type) })),
      el('div', { class: 'head-actions' },
        el('label', { class: 'switch-label' },
          el('label', { class: 'switch' }, el('input', { type: 'checkbox', checked: c.visible, 'data-path': 'visible', onchange: (e) => api.updateClock(c.id, { visible: e.target.checked }) }), el('span')),
          t('showOnDesktop')),
        el('button', { class: 'btn ghost', onclick: () => api.focusClock(c.id), text: '◎ ' + t('locate') }),
      )));

    const preview = el('div', { class: 'edit-preview checker', id: 'edit-preview' });
    const left = el('div', { class: 'edit-left' },
      preview,
      el('p', { class: 'hint', text: t('previewHint') }),
      el('div', { class: 'stack' },
        el('button', { class: 'btn', onclick: async () => { const name = await askText(t('presetName'), c.name); if (name) { await api.savePreset(c.id, name); toast(t('presetSaved')); } }, text: '★ ' + t('saveAsPreset') }),
        el('button', { class: 'btn ghost', onclick: () => api.exportPreset(c.id), text: '⇧ ' + t('exportPreset') }),
        el('button', {
          class: 'btn ghost', title: t('exportHtmlHint'), text: '</> ' + t('exportHtml'),
          onclick: async () => { const f = await api.exportHtml(c.id); if (f) { toast(t('exportedHtml')); api.showFile(f); } },
        }),
        el('button', { class: 'btn ghost', onclick: () => api.duplicateClock(c.id).then(() => toast(t('duplicated'))), text: '⧉ ' + t('duplicate') }),
        el('button', { class: 'btn ghost danger', onclick: () => confirmDelete(c), text: '🗑 ' + t('deleteClock') }),
      ),
      el('div', { id: 'extra-panel' }));

    const tabs = el('div', { class: 'tabs' });
    for (const [k, label] of [['general', t('tabGeneral')], ['design', t('tabDesign')], ['window', t('tabWindow')]]) {
      tabs.append(el('button', { class: 'tab' + (S.editTab === k ? ' active' : ''), onclick: () => { S.editTab = k; render(); }, text: label }));
    }
    const form = el('div', { class: 'form', id: 'edit-form' });
    const right = el('div', { class: 'edit-right' }, tabs, form);
    main.append(el('div', { class: 'edit-layout' }, left, right));

    buildForm(form, c);
    renderExtra(c);
    requestAnimationFrame(() => mountView('edit', preview, c, true));
  }

  // ---------- schema-driven form
  const DATE_FIELDS = (prefix, show) => [
    { section: 'dateFormat', show },
    { type: 'patterns', show },
    { path: prefix + '.order', type: 'select', label: 'dfOrder', show, choices: [['DMY', 'DD/MM/YYYY'], ['MDY', 'MM/DD/YYYY'], ['YMD', 'YYYY/MM/DD']] },
    { path: prefix + '.month', type: 'select', label: 'dfMonth', show, choices: [['2', '12'], ['short', 'Dec'], ['long', 'December']] },
    { path: prefix + '.year', type: 'select', label: 'dfYear', show, choices: [['4', '2023'], ['2', '23'], ['none', '—']] },
    { path: prefix + '.sep', type: 'select', label: 'dfSep', show, choices: [['/', '/'], ['-', '-'], ['.', '.'], [' ', '␣ (space)'], ['', '(none)']] },
    { path: prefix + '.weekday', type: 'select', label: 'dfWeekday', show, choices: [['none', '—'], ['short', 'Mon'], ['long', 'Monday']] },
    { path: prefix + '.locale', type: 'select', label: 'dfLocale', show, choices: Object.entries(Core.LANG_NAMES) },
    { path: prefix + '.buddhistYear', type: 'toggle', label: 'dfBuddhist', show },
    { path: prefix + '.dayPad', type: 'toggle', label: 'dfDayPad', show },
  ];
  const TZ = { type: 'tz', path: 'options.timeZone', label: 'timeZone' };
  const SOUND_CHOICES = () => [['chime', t('snd_chime')], ['beep', t('snd_beep')], ['alarm', t('snd_alarm')], ['digital', t('snd_digital')], ['none', t('snd_none')]];

  function generalSchema(c) {
    const o = (k) => (cl) => !!cl.options[k];
    switch (c.type) {
      case 'digital': return [
        TZ,
        { path: 'options.label', type: 'text', label: 'label' },
        { path: 'options.showZone', type: 'toggle', label: 'showZone' },
        { path: 'options.hour12', type: 'toggle', label: 'hour12' },
        { path: 'options.showSeconds', type: 'toggle', label: 'showSeconds' },
        { path: 'options.leadingZero', type: 'toggle', label: 'leadingZero' },
        { path: 'options.blinkColon', type: 'toggle', label: 'blinkColon' },
        { path: 'options.showDate', type: 'toggle', label: 'showDate' },
        { type: 'splitDate', show: o('showDate') },
        ...DATE_FIELDS('options.dateFormat', o('showDate')),
      ];
      case 'ticker': {
        const hasDate = (cl) => (cl.options.slides || []).some((x) => x.kind === 'date');
        return [
          { type: 'slides' },
          { section: 'tickerMotion' },
          { path: 'options.transition', type: 'select', label: 'transition', choices: [['slide', t('trSlide')], ['fade', t('trFade')], ['cut', t('trCut')]] },
          { path: 'options.direction', type: 'select', label: 'direction', show: (cl) => cl.options.transition === 'slide', choices: [['up', '↑ ' + t('dirUp')], ['down', '↓ ' + t('dirDown')], ['left', '← ' + t('dirLeft')], ['right', '→ ' + t('dirRight')], ['random', '⤨ ' + t('dirRandom')]] },
          { path: 'options.interval', type: 'number', label: 'interval', min: 1, max: 600 },
          { path: 'options.transitionMs', type: 'range', label: 'transitionMs', min: 100, max: 2000, step: 50, fmt: (v) => (v / 1000).toFixed(2) + 's', show: (cl) => cl.options.transition !== 'cut' },
          { path: 'options.shuffle', type: 'toggle', label: 'shuffle' },
          { path: 'options.align', type: 'select', label: 'align', choices: [['center', t('alignCenter')], ['left', t('alignLeft')], ['right', t('alignRight')]] },
          { path: 'options.tickerSize', type: 'range', label: 'tickerSize', min: 0.2, max: 0.9, step: 0.01, fmt: (v) => Math.round(v * 100) + '%' },
          { path: 'options.autoAt', type: 'toggle', label: 'autoAt', hint: 'autoAtHint' },
          { section: 'timeSection' },
          TZ,
          { path: 'options.showClockIcon', type: 'toggle', label: 'showClockIcon' },
          { path: 'options.iconSeconds', type: 'toggle', label: 'iconSeconds', show: (cl) => !!cl.options.showClockIcon },
          { path: 'options.hour12', type: 'toggle', label: 'hour12' },
          { path: 'options.showSeconds', type: 'toggle', label: 'showSeconds' },
          { path: 'options.leadingZero', type: 'toggle', label: 'leadingZero' },
          { path: 'options.blinkColon', type: 'toggle', label: 'blinkColon' },
          ...DATE_FIELDS('options.dateFormat', hasDate),
        ];
      }
      case 'analog': return [
        TZ,
        { path: 'options.label', type: 'text', label: 'label' },
        { path: 'options.showZone', type: 'toggle', label: 'showZone' },
        { path: 'options.showSeconds', type: 'toggle', label: 'showSeconds' },
        { path: 'options.smoothSeconds', type: 'toggle', label: 'smoothSeconds', show: o('showSeconds') },
        { path: 'options.numbers', type: 'select', label: 'numbers', choices: [['arabic', '1 2 3'], ['roman', 'I II III'], ['quarters', '12 3 6 9'], ['none', t('none')]] },
        { path: 'options.ticks', type: 'select', label: 'ticks', choices: [['all', t('ticksAll')], ['hours', t('ticksHours')], ['none', t('none')]] },
        { path: 'options.showDigital', type: 'toggle', label: 'showDigital' },
        { path: 'options.showDate', type: 'toggle', label: 'showDate' },
        { type: 'splitDate', show: o('showDate') },
        ...DATE_FIELDS('options.dateFormat', o('showDate')),
      ];
      case 'date': return [
        TZ,
        { path: 'options.label', type: 'text', label: 'label' },
        { path: 'options.layout', type: 'select', label: 'layout', choices: [['line', t('layoutLine')], ['stacked', t('layoutStacked')]] },
        ...DATE_FIELDS('options.dateFormat', () => true),
      ];
      case 'world': return [
        { path: 'options.label', type: 'text', label: 'label' },
        { path: 'options.layout', type: 'select', label: 'layout', choices: [['column', t('layoutColumn')], ['row', t('layoutRow')]] },
        { path: 'options.hour12', type: 'toggle', label: 'hour12' },
        { path: 'options.showSeconds', type: 'toggle', label: 'showSeconds' },
        { path: 'options.showOffset', type: 'toggle', label: 'showOffset' },
        { type: 'zones' },
      ];
      case 'countdown': return [
        { type: 'duration' },
        { path: 'options.label', type: 'text', label: 'label' },
        { path: 'options.showMs', type: 'toggle', label: 'showMs' },
        { path: 'options.showProgress', type: 'toggle', label: 'showProgress' },
        { path: 'options.autoRestart', type: 'toggle', label: 'autoRestart' },
        { type: 'presetsEdit' },
        { section: 'soundSection' },
        { path: 'options.sound', type: 'select', label: 'sound', choices: SOUND_CHOICES() },
        { path: 'options.volume', type: 'range', label: 'volume', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%' },
        { path: 'options.ringSeconds', type: 'number', label: 'ringSeconds', min: 0, max: 600 },
        { path: 'options.notify', type: 'toggle', label: 'notify' },
        { type: 'testSound' },
      ];
      case 'stopwatch': return [
        { path: 'options.label', type: 'text', label: 'label' },
        { path: 'options.showMs', type: 'toggle', label: 'showMs' },
        { path: 'options.showLaps', type: 'toggle', label: 'showLaps' },
        { path: 'options.maxLaps', type: 'range', label: 'maxLaps', min: 1, max: 10, step: 1, show: o('showLaps') },
      ];
      case 'alarm': return [
        { type: 'alarms' },
        { path: 'options.label', type: 'text', label: 'label' },
        { path: 'options.hour12', type: 'toggle', label: 'hour12' },
        { path: 'options.showSeconds', type: 'toggle', label: 'showSeconds' },
        { path: 'options.showNext', type: 'toggle', label: 'showNext' },
        { path: 'options.snoozeMinutes', type: 'number', label: 'snoozeMinutes', min: 1, max: 60 },
        { section: 'soundSection' },
        { path: 'options.sound', type: 'select', label: 'sound', choices: SOUND_CHOICES() },
        { path: 'options.volume', type: 'range', label: 'volume', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%' },
        { path: 'options.ringSeconds', type: 'number', label: 'ringSeconds', min: 0, max: 600 },
        { path: 'options.notify', type: 'toggle', label: 'notify' },
        { path: 'options.showOnRing', type: 'toggle', label: 'showOnRing' },
        { type: 'testSound' },
      ];
      default: return [];
    }
  }

  function designSchema(c) {
    const bg = (...v) => (cl) => v.includes(cl.style.background);
    const isAnalog = c.type === 'analog';
    // only show text styling that the current clock actually draws
    const anaText = (cl) => !!(cl.options.label || cl.options.showDigital || cl.options.showDate || cl.options.showZone);
    const anaAnyText = (cl) => anaText(cl) || cl.options.numbers !== 'none';
    const glow = (cl) => cl.style.shadow === 'glow';
    const SHOW = {
      analog: {
        'style.fontFamily': anaAnyText, 'style.fontWeight': anaAnyText, 'style.italic': anaAnyText, 'style.letterSpacing': anaAnyText,
        'style.shadow': anaAnyText, 'style.textColor': anaText, 'style.secondaryColor': anaText, 'style.accentColor': glow,
      },
      date: {
        'style.secondaryColor': (cl) => !!cl.options.label || cl.options.layout === 'stacked',
        'style.accentColor': (cl) => cl.options.layout === 'stacked' || (cl.options.dateFormat || {}).weekday !== 'none' || glow(cl),
      },
    }[c.type] || {};
    const secShow = {
      digital: (cl) => !!cl.options.showSeconds, ticker: (cl) => !!cl.options.showSeconds, alarm: (cl) => !!cl.options.showSeconds,
      countdown: (cl) => !!cl.options.showMs, stopwatch: (cl) => !!cl.options.showMs,
    }[c.type];
    const withShow = (list) => list.map((f) => {
      if (f.path === 'style.secondsSize' && secShow) return Object.assign({}, f, { show: secShow });
      if (SHOW[f.path]) { const prev = f.show; return Object.assign({}, f, { show: prev ? (cl) => prev(cl) && SHOW[f.path](cl) : SHOW[f.path] }); }
      return f;
    });
    const fields = [
      { type: 'themes' },
      { section: 'text' },
      { path: 'style.fontFamily', type: 'font', label: 'font' },
      { path: 'style.fontWeight', type: 'select', label: 'weight', choices: [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold'], [900, 'Black']], num: true },
      { path: 'style.italic', type: 'toggle', label: 'italic' },
      { path: 'style.letterSpacing', type: 'range', label: 'letterSpacing', min: -4, max: 16, step: 0.5, fmt: (v) => v + 'px' },
      ...(['digital', 'ticker', 'world', 'countdown', 'stopwatch', 'alarm'].includes(c.type)
        ? [{ path: 'style.fixedDigits', type: 'toggle', label: 'fixedDigits', hint: 'fixedDigitsHint' }] : []),
      { path: 'style.textColor', type: 'color', label: 'textColor' },
      { path: 'style.secondaryColor', type: 'color', label: 'secondaryColor' },
      { path: 'style.accentColor', type: 'color', label: 'accentColor' },
      { path: 'style.shadow', type: 'select', label: 'shadow', choices: [['none', t('none')], ['soft', t('shSoft')], ['glow', t('shGlow')], ['outline', t('shOutline')]] },
      { path: 'style.outlineColor', type: 'color', label: 'outlineColor', show: (cl) => cl.style.shadow === 'outline' },
    ];
    if (['digital', 'ticker', 'countdown', 'stopwatch', 'alarm'].includes(c.type)) {
      fields.push({ path: 'style.secondsSize', type: 'select', label: 'secondsSize', choices: [['small', t('small')], ['same', t('sameSize')]] });
    }
    fields.push(
      { section: 'background' },
      { path: 'style.background', type: 'select', label: 'bgMode', choices: [['solid', t('bgSolid')], ['gradient', t('bgGradient')], ['transparent', t('bgTransparent')], ['chroma', t('bgChroma')]] },
      { path: 'style.bgColor', type: 'color', label: 'bgColor', show: bg('solid', 'gradient') },
      { path: 'style.bgColor2', type: 'color', label: 'bgColor2', show: bg('gradient') },
      { path: 'style.gradientAngle', type: 'range', label: 'gradientAngle', min: 0, max: 360, step: 5, fmt: (v) => v + '°', show: bg('gradient') },
      { path: 'style.bgOpacity', type: 'range', label: 'bgOpacity', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%', show: bg('solid', 'gradient') },
      { path: 'style.chromaColor', type: 'color', label: 'chromaColor', show: bg('chroma') },
      { path: 'style.radius', type: 'range', label: 'radius', min: 0, max: 80, step: 1, fmt: (v) => v + 'px', show: bg('solid', 'gradient') },
      { path: 'style.padding', type: 'range', label: 'padding', min: 0, max: 60, step: 1, fmt: (v) => v + 'px' },
      { path: 'style.borderWidth', type: 'range', label: 'borderWidth', min: 0, max: 10, step: 1, fmt: (v) => v + 'px', show: bg('solid', 'gradient', 'transparent') },
      { path: 'style.borderColor', type: 'color', label: 'borderColor', show: (cl) => cl.style.borderWidth > 0 && cl.style.background !== 'chroma' },
      { path: 'style.borderOpacity', type: 'range', label: 'borderOpacity', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%', show: (cl) => cl.style.borderWidth > 0 && cl.style.background !== 'chroma' },
    );
    if (isAnalog) {
      fields.push(
        { section: 'analogFace' },
        { path: 'style.faceColor', type: 'color', label: 'faceColor' },
        { path: 'style.faceOpacity', type: 'range', label: 'faceOpacity', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%' },
        { path: 'style.rimColor', type: 'color', label: 'rimColor' },
        { path: 'style.rimWidth', type: 'range', label: 'rimWidth', min: 0, max: 14, step: 1, fmt: (v) => v + 'px' },
        { path: 'style.tickColor', type: 'color', label: 'tickColor' },
        { path: 'style.numberColor', type: 'color', label: 'numberColor' },
        { path: 'style.handStyle', type: 'select', label: 'handStyle', choices: [['rounded', t('handRounded')], ['classic', t('handClassic')], ['thin', t('handThin')]] },
        { path: 'style.hourHandColor', type: 'color', label: 'hourHand' },
        { path: 'style.minuteHandColor', type: 'color', label: 'minuteHand' },
        { path: 'style.secondHandColor', type: 'color', label: 'secondHand' },
      );
    }
    fields.push({ section: 'designDefaults' }, { type: 'designDefaults' });
    return withShow(fields);
  }

  function windowSchema() {
    return [
      { section: 'behaviour' },
      { path: 'window.alwaysOnTop', type: 'toggle', label: 'alwaysOnTop' },
      { path: 'window.locked', type: 'toggle', label: 'lockClickThrough', hint: 'lockHint' },
      { path: 'window.hideControls', type: 'toggle', label: 'hideControls', hint: 'hideControlsHint' },
      { path: 'window.controlsPosition', type: 'select', label: 'controlsPosition', hint: 'controlsPositionHint',
        show: (cl) => ['countdown', 'stopwatch', 'alarm'].includes(cl.type) && !cl.window.hideControls,
        choices: [['below', t('ctrlBelow')], ['inside', t('ctrlInside')]] },
      { path: 'window.showInTaskbar', type: 'toggle', label: 'showInTaskbar', hint: 'taskbarHint' },
      { path: 'window.opacity', type: 'range', label: 'opacity', min: 0.1, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%' },
      { section: 'sizePos' },
      { path: 'bounds.width', type: 'range', label: 'widthPx', min: 60, max: 1600, step: 1, fmt: (v) => Math.round(v) + 'px', slow: true },
      { type: 'position' },
      { section: 'obs' },
      { type: 'obsHelp' },
    ];
  }

  function buildForm(form, c) {
    form.innerHTML = '';
    const schema = S.editTab === 'design' ? designSchema(c) : S.editTab === 'window' ? windowSchema(c) : generalSchema(c);
    for (const f of schema) {
      const row = buildField(f, c);
      if (!row) continue;
      if (f.show) { row._show = f.show; row.hidden = !f.show(c); }
      form.append(row);
    }
  }

  function commit(c, path, value, slow) {
    deepMerge(c, pathPatch(path, value));
    updateViewsFor(c);
    refreshVisibility(c);
    // switches / dropdowns are discrete: send right away so nothing can overtake them
    if (slow === 'now') { clearTimeout(debouncers.get('commit:' + path)); api.updateClock(c.id, pathPatch(path, value)); return; }
    debounced('commit:' + path, () => api.updateClock(c.id, pathPatch(path, value)), slow ? 120 : 40);
  }

  function fieldRow(labelKey, control, hintKey) {
    return el('div', { class: 'field' },
      el('div', { class: 'field-label' }, el('span', { text: t(labelKey) }), hintKey ? el('small', { text: t(hintKey) }) : null),
      el('div', { class: 'field-control' }, control));
  }

  function buildField(f, c) {
    if (f.section) return el('h3', { class: 'form-section', text: t(f.section) });
    const value = f.path ? getPath(c, f.path) : undefined;
    switch (f.type) {
      case 'text': {
        const i = el('input', { type: 'text', value: value || '', 'data-path': f.path, oninput: (e) => commit(c, f.path, e.target.value, true) });
        return fieldRow(f.label, i, f.hint);
      }
      case 'number': {
        const i = el('input', {
          type: 'number', value, min: f.min, max: f.max, 'data-path': f.path,
          oninput: (e) => { const v = Math.min(f.max, Math.max(f.min, Number(e.target.value) || 0)); commit(c, f.path, v, true); },
        });
        return fieldRow(f.label, i, f.hint);
      }
      case 'toggle': {
        const i = el('input', { type: 'checkbox', checked: !!value, 'data-path': f.path, onchange: (e) => commit(c, f.path, e.target.checked, 'now') });
        return fieldRow(f.label, el('label', { class: 'switch' }, i, el('span')), f.hint);
      }
      case 'select': {
        const s = el('select', {
          'data-path': f.path,
          onchange: (e) => commit(c, f.path, f.num ? Number(e.target.value) : e.target.value, 'now'),
        }, f.choices.map(([v, l]) => el('option', { value: v, selected: String(v) === String(value), text: l })));
        if (f.path === 'style.fontFamily' && !f.choices.some(([v]) => v === value)) s.prepend(el('option', { value, selected: true, text: value }));
        return fieldRow(f.label, s, f.hint);
      }
      case 'color': {
        const i = el('input', { type: 'color', value: value || '#000000', 'data-path': f.path, oninput: (e) => commit(c, f.path, e.target.value) });
        const hex = el('span', { class: 'hex', text: (value || '').toUpperCase() });
        i.addEventListener('input', () => { hex.textContent = i.value.toUpperCase(); });
        return fieldRow(f.label, el('div', { class: 'color-wrap' }, i, hex), f.hint);
      }
      case 'range': {
        const out = el('span', { class: 'range-out', text: f.fmt ? f.fmt(value) : value });
        const i = el('input', {
          type: 'range', min: f.min, max: f.max, step: f.step, value, 'data-path': f.path,
          oninput: (e) => { const v = Number(e.target.value); out.textContent = f.fmt ? f.fmt(v) : v; commit(c, f.path, v, f.slow); },
        });
        i._out = out; i._fmt = f.fmt;
        return fieldRow(f.label, el('div', { class: 'range-wrap' }, i, out), f.hint);
      }
      case 'tz': return fieldRow(f.label, tzSelect(value, (v) => commit(c, f.path, v), true));
      case 'font': return fontField(c, f);
      case 'patterns': return patternsRow(c);
      case 'splitDate':
        return el('div', { class: 'field' }, el('div', { class: 'field-label' }, el('small', { text: t('splitDateHint') })),
          el('div', { class: 'field-control' }, el('button', { class: 'btn sm', onclick: () => splitDate(c), text: '⇱ ' + t('splitDate') })));
      case 'duration': return durationRow(c);
      case 'presetsEdit': return presetsRow(c);
      case 'zones': return zonesEditor(c);
      case 'slides': return slidesEditor(c);
      case 'alarms': return alarmsEditor(c);
      case 'testSound':
        return el('div', { class: 'field' }, el('div'), el('div', { class: 'field-control' },
          el('button', { class: 'btn sm', onclick: () => window.Sound.preview(c.options.sound, c.options.volume), text: '🔊 ' + t('testSound') })));
      case 'themes': return themesRow(c);
      case 'designDefaults':
        return el('div', { class: 'stack' },
          el('button', { class: 'btn sm', onclick: async () => { await api.updateSettings({ defaultStyle: Core.clone(c.style) }); toast(t('defaultSaved')); }, text: '★ ' + t('setDefaultDesign') }),
          el('button', {
            class: 'btn ghost sm', onclick: async () => {
              if (!confirm(t('applyAllConfirm'))) return;
              for (const x of S.data.clocks) if (x.id !== c.id) await api.updateClock(x.id, { style: Core.clone(c.style) });
              toast(t('appliedAll'));
            }, text: t('applyDesignAll'),
          }),
          el('button', { class: 'btn ghost sm', onclick: () => { api.updateClock(c.id, { style: Object.assign(Core.clone(Core.DEFAULT_STYLE), S.data.settings.defaultStyle || {}) }).then(() => { buildForm($('#edit-form'), getClock(c.id)); }); }, text: '↺ ' + t('resetDesign') }));
      case 'position':
        return el('div', { class: 'field' }, el('div', { class: 'field-label' }, el('span', { text: t('position') })),
          el('div', { class: 'field-control stack' },
            ...[['tl', '↖'], ['tr', '↗'], ['c', '◎'], ['bl', '↙'], ['br', '↘']].map(([k, icon]) =>
              el('button', { class: 'btn ghost sm', title: t('pos_' + k), onclick: () => movePreset(c, k), text: icon }))));
      case 'obsHelp':
        return el('div', { class: 'help-box' }, ...t('obsSteps').split('\n').map((l) => el('p', { text: l })));
      default: return null;
    }
  }

  function refreshVisibility(c) {
    const form = $('#edit-form');
    if (!form) return;
    for (const row of form.children) if (row._show) row.hidden = !row._show(c);
  }

  function syncForm(c) {
    const form = $('#edit-form');
    if (!form) return;
    for (const inp of form.querySelectorAll('[data-path]')) {
      // don't fight the user while they type/drag – but switches & dropdowns always reflect the truth
      const typing = inp === document.activeElement && !(inp.type === 'checkbox' || inp.tagName === 'SELECT');
      if (typing) continue;
      const v = getPath(c, inp.dataset.path);
      if (inp.type === 'checkbox') inp.checked = !!v;
      else if (v != null && String(inp.value) !== String(v)) {
        inp.value = v;
        if (inp._out) inp._out.textContent = inp._fmt ? inp._fmt(v) : v;
      }
    }
    const vis = document.querySelector('.edit-head [data-path="visible"]');
    if (vis) vis.checked = c.visible;
    refreshVisibility(c);
  }

  // ---------- font picker: built-in list + every font installed on this PC
  const fontValue = (name) => `'${String(name).replace(/'/g, '')}', 'Leelawadee UI', sans-serif`;
  function loadPcFonts(force) {
    if (force) S.fontsPromise = null;
    if (!S.fontsPromise) {
      S.fontsPromise = api.listFonts(force).then(async (list) => {
        if ((!list || !list.length) && window.queryLocalFonts) {
          try { list = [...new Set((await window.queryLocalFonts()).map((f) => f.family))].sort((a, b) => a.localeCompare(b)); } catch (_) { list = []; }
        }
        S.pcFonts = list || [];
        return S.pcFonts;
      });
    }
    return S.fontsPromise;
  }
  function fontField(c, f) {
    const value = getPath(c, f.path);
    const sel = el('select', { 'data-path': f.path, onchange: (e) => { commit(c, f.path, e.target.value, 'now'); sample.style.fontFamily = e.target.value; } });
    const search = el('input', { type: 'text', class: 'font-search', placeholder: '🔍 ' + t('searchFonts') });
    const sample = el('div', { class: 'font-sample', text: 'Aa 12:34 กขค', style: `font-family:${value}` });
    const fill = () => {
      const q = search.value.trim().toLowerCase();
      sel.innerHTML = '';
      const builtIn = el('optgroup', { label: t('fontsBuiltIn') });
      for (const x of Core.FONTS) if (!q || x.label.toLowerCase().includes(q)) builtIn.append(el('option', { value: x.value, text: x.label }));
      sel.append(builtIn);
      const pc = el('optgroup', { label: S.pcFonts ? `${t('fontsPc')} (${S.pcFonts.length})` : t('fontsLoading') });
      for (const name of S.pcFonts || []) if (!q || name.toLowerCase().includes(q)) pc.append(el('option', { value: fontValue(name), text: name }));
      sel.append(pc);
      const curVal = getPath(c, f.path) || '';
      if (![...sel.options].some((o) => o.value === curVal)) {
        const m = /^'([^']+)'/.exec(curVal);
        sel.prepend(el('option', { value: curVal, text: (m ? m[1] : curVal) + ' ✎' }));
      }
      sel.value = curVal;
    };
    search.addEventListener('input', fill);
    fill();
    if (!S.pcFonts) loadPcFonts().then(() => { if (sel.isConnected) fill(); });
    // type any font name directly (works even for fonts the scan could not read)
    const typed = el('input', { type: 'text', placeholder: t('typeFontPh') });
    const useTyped = () => {
      const name = typed.value.trim();
      if (!name) return;
      const v = fontValue(name);
      commit(c, f.path, v, 'now');
      sample.style.fontFamily = v;
      typed.value = '';
      fill();
    };
    typed.addEventListener('keydown', (e) => { if (e.key === 'Enter') useTyped(); });
    const rescan = el('button', {
      class: 'btn ghost xs', title: t('rescanFonts'), text: '↻',
      onclick: async () => { sel.disabled = true; await loadPcFonts(true); sel.disabled = false; fill(); toast(`${t('fontsPc')}: ${S.pcFonts.length}`); },
    });
    return el('div', { class: 'field font-field' },
      el('div', { class: 'field-label' }, el('span', { text: t('font') }), el('small', { text: t('fontHint') })),
      el('div', { class: 'field-control col' },
        el('div', { class: 'slide-line' }, search, rescan),
        sel,
        el('div', { class: 'slide-line' }, typed, el('button', { class: 'btn sm', onclick: useTyped, text: t('useFont') })),
        sample));
  }

  function tzSelect(value, onChange, allowLocal) {
    const s = el('select', { 'data-tz': '1', onchange: (e) => onChange(e.target.value) });
    if (allowLocal) s.append(el('option', { value: 'local', text: t('localTime') }));
    const now = Date.now();
    const zones = Core.listTimeZones();
    if (value && value !== 'local' && !zones.includes(value)) zones.unshift(value);
    for (const z of zones) {
      const off = Core.tzOffsetMinutes(now, z);
      const sign = off >= 0 ? '+' : '−';
      const lbl = `(UTC${sign}${Core.pad(Math.abs(off) / 60)}:${Core.pad(Math.abs(off) % 60)}) ${z.replace(/_/g, ' ')}`;
      s.append(el('option', { value: z, text: lbl }));
    }
    s.value = value || 'local';
    return s;
  }

  function patternsRow(c) {
    const now = Date.now();
    const pats = [
      { month: '2', year: '2' }, { month: '2', year: '4' }, { month: 'short', year: '2' }, { month: 'long', year: '2' },
      { month: 'long', year: '4' },
    ];
    const box = el('div', { class: 'chips' });
    for (const p of pats) {
      const df = Object.assign({}, c.options.dateFormat, p, { weekday: 'none' });
      box.append(el('button', {
        class: 'chip', text: Core.formatDate(now, c.options.timeZone, df),
        onclick: () => {
          const next = Object.assign({}, c.options.dateFormat, p);
          c.options.dateFormat = next;
          api.updateClock(c.id, { options: { dateFormat: next } });
          updateViewsFor(c); syncForm(c);
        },
      }));
    }
    return el('div', { class: 'field' }, el('div', { class: 'field-label' }, el('span', { text: t('dfPatterns') })), el('div', { class: 'field-control' }, box));
  }

  async function splitDate(c) {
    const df = Core.clone(c.options.dateFormat);
    const d = await api.createClock('date', {
      name: `${c.name} – ${t('type_date')}`,
      options: { timeZone: c.options.timeZone, dateFormat: df },
      style: Core.clone(c.style),
    });
    await api.updateClock(c.id, { options: { showDate: false } });
    toast(t('splitDone'));
    S.data = (await api.getState()).data;
    navigate('edit', d.id);
  }

  function durationRow(c) {
    const d = c.options.duration;
    const hh = el('input', { type: 'number', min: 0, max: 99, value: Math.floor(d / 3600e3), class: 'dur' });
    const mm = el('input', { type: 'number', min: 0, max: 59, value: Math.floor((d % 3600e3) / 60e3), class: 'dur' });
    const ss = el('input', { type: 'number', min: 0, max: 59, value: Math.floor((d % 60e3) / 1e3), class: 'dur' });
    const apply = () => {
      const ms = (Math.min(99, +hh.value || 0) * 3600 + Math.min(59, +mm.value || 0) * 60 + Math.min(59, +ss.value || 0)) * 1000;
      if (ms >= 1000) api.clockAction(c.id, 'setDuration', ms);
    };
    [hh, mm, ss].forEach((i) => i.addEventListener('change', apply));
    return el('div', { class: 'field wide' },
      el('div', { class: 'field-label' }, el('span', { text: t('duration') }), el('small', { text: t('durationHint') })),
      el('div', { class: 'field-control dur-wrap' }, hh, el('span', { text: t('hShort') }), mm, el('span', { text: t('mShort') }), ss, el('span', { text: t('sShort') })));
  }

  function presetsRow(c) {
    const i = el('input', {
      type: 'text', value: (c.options.presets || []).map((p) => p / 60e3).join(', '),
      onchange: (e) => {
        const list = e.target.value.split(/[,\s]+/).map(Number).filter((n) => n > 0 && n <= 99 * 60).slice(0, 7).map((n) => Math.round(n * 60e3));
        commit(c, 'options.presets', list);
      },
    });
    return fieldRow('quickPresets', i, 'quickPresetsHint');
  }

  // ---------- ticker slides editor
  const customPlatforms = () => S.data.settings.customPlatforms || [];
  function platformIconEl(key, slideIcon) {
    const box = el('span', { class: 'pf-icon' });
    const cp = customPlatforms().find((x) => x.id === key);
    const file = (key === 'custom' && slideIcon) || (cp ? cp.icon : (S.data.settings.platformIcons || {})[key]);
    if (file) box.append(el('img', { src: Core.assetUrl(file), alt: '' }));
    else box.innerHTML = Core.platformBadgeSvg(cp ? 'custom' : key);
    return box;
  }
  function platformSelect(value, onChange) {
    const sel = el('select', { onchange: (e) => onChange(e.target.value) });
    for (const g of Core.PLATFORM_GROUPS) {
      const og = el('optgroup', { label: t('pg_' + g) });
      for (const [k, p] of Object.entries(Core.PLATFORMS)) if (p.group === g) og.append(el('option', { value: k, selected: k === value, text: p.name }));
      sel.append(og);
    }
    const mine = el('optgroup', { label: t('pg_mine') });
    for (const p of customPlatforms()) mine.append(el('option', { value: p.id, selected: p.id === value, text: p.name }));
    mine.append(el('option', { value: '__new', text: '＋ ' + t('newPlatform') }));
    sel.append(mine);
    return sel;
  }
  async function createCustomPlatform() {
    const name = await askText(t('newPlatformName'));
    if (!name) return null;
    toast(t('pickPlatformIcon'));
    const r = await api.importImage();
    const p = { id: 'cp_' + Core.uid(), name: name.slice(0, 40), prefix: '', icon: (r && r.name) || '' };
    await api.updateSettings({ customPlatforms: customPlatforms().concat(p) });
    S.data.settings.customPlatforms = customPlatforms().concat(p);
    return p;
  }

  function slidesEditor(c) {
    const box = el('div', { class: 'list-editor' });
    const save = () => { api.updateClock(c.id, { options: { slides: c.options.slides } }); updateViewsFor(c); refreshVisibility(c); };
    const KIND_ICON = { social: '@', text: 'T', image: '🖼', date: '📅' };
    const draw = () => {
      box.innerHTML = '';
      box.append(el('h3', { class: 'form-section', text: `${t('slides')} (${c.options.slides.length})` }));
      if (!c.options.slides.length) box.append(el('p', { class: 'muted', text: t('noSlides') }));
      c.options.slides.forEach((ss, i) => {
        const sl = () => c.options.slides[i];
        const set = (k, v, slow) => { sl()[k] = v; if (slow) debounced('slides', save, 300); else save(); };
        let body;
        if (ss.kind === 'social') {
          const pfIcon = platformIconEl(ss.platform, ss.icon);
          const sel = platformSelect(ss.platform, async (v) => {
            if (v === '__new') {
              const p = await createCustomPlatform();
              if (p) set('platform', p.id);
              draw();
              return;
            }
            set('platform', v); draw();
          });
          const line = el('div', { class: 'slide-line' }, pfIcon, sel);
          if (ss.platform === 'custom') {
            line.append(el('button', {
              class: 'btn sm', text: ss.icon ? t('changeIcon') : t('chooseIcon'),
              onclick: async () => { const r = await api.importImage(); if (r && r.name) { set('icon', r.name); draw(); } },
            }));
          }
          body = el('div', { class: 'slide-fields' }, line,
            el('input', { type: 'text', value: ss.text || '', placeholder: t('handlePh'), oninput: (e) => set('text', e.target.value, true) }));
        } else if (ss.kind === 'text') {
          body = el('div', { class: 'slide-fields' },
            el('div', { class: 'slide-line' },
              el('input', { type: 'text', class: 'w-label', value: ss.label || '', placeholder: t('accentLabelPh'), oninput: (e) => set('label', e.target.value, true) }),
              el('input', { type: 'text', value: ss.text || '', placeholder: t('slideTextPh'), oninput: (e) => set('text', e.target.value, true) })));
        } else if (ss.kind === 'image') {
          const thumb = el('div', { class: 'slide-thumb checker' }, ss.file ? el('img', { src: Core.assetUrl(ss.file), alt: '' }) : el('span', { text: '🖼' }));
          body = el('div', { class: 'slide-fields' },
            el('div', { class: 'slide-line' }, thumb,
              el('button', {
                class: 'btn sm', text: ss.file ? t('changeImage') : t('chooseImage'),
                onclick: async () => {
                  const r = await api.importImage();
                  if (r && r.error) return toast(t('imageTooLarge'));
                  if (r && r.name) { set('file', r.name); draw(); }
                },
              }),
              el('label', { class: 'mini' }, t('imageHeight'),
                el('input', { type: 'range', min: 0.6, max: 4, step: 0.1, value: ss.height || 1.4, oninput: (e) => set('height', Number(e.target.value), true) }))),
            el('input', { type: 'text', value: ss.text || '', placeholder: t('captionPh'), oninput: (e) => set('text', e.target.value, true) }));
        } else {
          body = el('div', { class: 'slide-fields' }, el('div', { class: 'muted', text: t('dateSlideHint') }));
        }
        box.append(el('div', { class: 'slide-row' + (ss.enabled === false ? ' off' : '') },
          el('div', { class: 'slide-kind', title: t('slide_' + ss.kind), text: KIND_ICON[ss.kind] || '•' }),
          body,
          el('div', { class: 'slide-side' },
            el('label', { class: 'mini', title: t('slideDurHint') }, t('secShort'),
              el('input', { type: 'number', min: 0, max: 600, class: 'dur-in', value: ss.duration || '', placeholder: String(c.options.interval), onchange: (e) => set('duration', Number(e.target.value) || undefined) })),
            el('div', { class: 'stack tight' },
              el('label', { class: 'switch sm', title: t('slideOn') }, el('input', { type: 'checkbox', checked: ss.enabled !== false, onchange: (e) => { set('enabled', e.target.checked); draw(); } }), el('span')),
              el('button', { class: 'btn ghost xs', disabled: i === 0, onclick: () => { c.options.slides.splice(i - 1, 0, c.options.slides.splice(i, 1)[0]); save(); draw(); }, text: '↑' }),
              el('button', { class: 'btn ghost xs', disabled: i === c.options.slides.length - 1, onclick: () => { c.options.slides.splice(i + 1, 0, c.options.slides.splice(i, 1)[0]); save(); draw(); }, text: '↓' }),
              el('button', { class: 'btn ghost xs danger', onclick: () => { c.options.slides.splice(i, 1); save(); draw(); }, text: '✕' }))),
        ));
      });
      const add = (slide) => { c.options.slides.push(Object.assign({ id: Core.uid() }, slide)); save(); draw(); };
      box.append(el('div', { class: 'stack add-slides' },
        el('button', { class: 'btn sm', onclick: () => add({ kind: 'social', platform: 'x', text: '' }), text: '＋ ' + t('slide_social') }),
        el('button', { class: 'btn sm', onclick: () => add({ kind: 'text', label: '', text: '' }), text: '＋ ' + t('slide_text') }),
        el('button', {
          class: 'btn sm', text: '＋ ' + t('slide_image'),
          onclick: async () => {
            const r = await api.importImage();
            if (r && r.error) return toast(t('imageTooLarge'));
            if (r && r.name) add({ kind: 'image', file: r.name, height: 1.4, text: '' });
          },
        }),
        el('button', { class: 'btn sm', onclick: () => add({ kind: 'date' }), text: '＋ ' + t('slide_date') })));
    };
    draw();
    return box;
  }

  function zonesEditor(c) {
    const box = el('div', { class: 'list-editor' });
    const save = () => { api.updateClock(c.id, { options: { zones: c.options.zones } }); updateViewsFor(c); };
    const draw = () => {
      box.innerHTML = '';
      box.append(el('h3', { class: 'form-section', text: t('zones') }));
      c.options.zones.forEach((zz, i) => {
        const z = () => c.options.zones[i];
        box.append(el('div', { class: 'list-row' },
          tzSelect(zz.timeZone, (v) => { const o = z(); o.timeZone = v; if (!o.label || o.auto) { o.label = Core.zoneCity(v); o.auto = true; } save(); draw(); }, false),
          el('input', { type: 'text', value: zz.label || '', placeholder: t('label'), oninput: (e) => { const o = z(); o.label = e.target.value; delete o.auto; debounced('zones', save, 250); } }),
          el('button', { class: 'btn ghost sm', disabled: i === 0, onclick: () => { c.options.zones.splice(i - 1, 0, c.options.zones.splice(i, 1)[0]); save(); draw(); }, text: '↑' }),
          el('button', { class: 'btn ghost sm danger', onclick: () => { c.options.zones.splice(i, 1); save(); draw(); }, text: '✕' })));
      });
      box.append(el('button', {
        class: 'btn sm', onclick: () => { c.options.zones.push({ timeZone: 'UTC', label: 'UTC', auto: true }); save(); draw(); }, text: '＋ ' + t('addZone'),
      }));
    };
    draw();
    return box;
  }

  function alarmsEditor(c) {
    const box = el('div', { class: 'list-editor' });
    const lang = S.data.settings.language;
    const save = () => { api.updateClock(c.id, { options: { alarms: c.options.alarms } }); updateViewsFor(c); };
    // Sunday 2023-01-01 -> names for 0..6
    const dayNames = [0, 1, 2, 3, 4, 5, 6].map((d) => Core.intlName(lang, 'weekdayShort', Date.UTC(2023, 0, 1 + d, 12), 'UTC'));
    const draw = () => {
      box.innerHTML = '';
      box.append(el('h3', { class: 'form-section', text: t('alarms') }));
      c.options.alarms.forEach((aa, i) => {
        const a = () => c.options.alarms[i];
        const days = el('div', { class: 'days' });
        [1, 2, 3, 4, 5, 6, 0].forEach((d) => {
          days.append(el('button', {
            class: 'day' + (aa.days.includes(d) ? ' on' : ''), text: dayNames[d],
            onclick: () => { const o = a(); o.days = o.days.includes(d) ? o.days.filter((x) => x !== d) : o.days.concat(d); save(); draw(); },
          }));
        });
        box.append(el('div', { class: 'alarm-row' + (aa.enabled ? '' : ' off') },
          el('label', { class: 'switch' }, el('input', { type: 'checkbox', checked: aa.enabled, onchange: (e) => { a().enabled = e.target.checked; save(); draw(); } }), el('span')),
          el('input', { type: 'time', value: aa.time, class: 'time-in', onchange: (e) => { a().time = e.target.value; save(); } }),
          el('div', { class: 'alarm-mid' },
            el('input', { type: 'text', value: aa.label || '', placeholder: t('alarmLabel'), oninput: (e) => { a().label = e.target.value; debounced('alarms', save, 300); } }),
            days,
            el('small', { class: 'muted', text: aa.days.length ? '' : t('onceHint') })),
          el('button', { class: 'btn ghost sm danger', onclick: () => { c.options.alarms.splice(i, 1); save(); draw(); }, text: '✕' })));
      });
      box.append(el('button', {
        class: 'btn sm', text: '＋ ' + t('addAlarm'),
        onclick: () => {
          const d = new Date(Date.now() + 60e3);
          c.options.alarms.push({ id: Core.uid(), time: `${Core.pad(d.getHours())}:${Core.pad(d.getMinutes())}`, days: [], label: '', enabled: true });
          save(); draw();
        },
      }));
    };
    draw();
    return box;
  }

  function themesRow(c) {
    const current = Object.keys(Core.THEMES).find((k) => {
      const th = Object.assign({}, Core.DEFAULT_STYLE, Core.THEMES[k]);
      return Object.keys(th).every((p) => JSON.stringify(th[p]) === JSON.stringify(c.style[p]));
    });
    const sample = Core.clone(c);
    sample.state = Core.defaultState(c.type);
    return el('div', {}, el('h3', { class: 'form-section', text: t('themes') }),
      themeGallery(sample, current, async (key) => {
        const style = Object.assign(Core.clone(Core.DEFAULT_STYLE), Core.THEMES[key]);
        const main = $('#main');
        const top = main.scrollTop;
        await api.updateClock(c.id, { style });
        buildForm($('#edit-form'), getClock(c.id));
        main.scrollTop = top;
        requestAnimationFrame(() => { main.scrollTop = top; });
      }));
  }

  function movePreset(c, where) {
    const sw = window.screen.availWidth;
    const sh = window.screen.availHeight;
    const sx = window.screen.availLeft || 0;
    const sy = window.screen.availTop || 0;
    const w = c.bounds.width;
    const h = c.bounds.height;
    const m = 24;
    const pos = {
      tl: [sx + m, sy + m], tr: [sx + sw - w - m, sy + m], c: [sx + (sw - w) / 2, sy + (sh - h) / 2],
      bl: [sx + m, sy + sh - h - m], br: [sx + sw - w - m, sy + sh - h - m],
    }[where];
    api.updateClock(c.id, { visible: true, bounds: { x: Math.round(pos[0]), y: Math.round(pos[1]) } });
  }

  // Extra panel under preview: laps table for stopwatch, controls for timers
  function renderExtra(c) {
    const box = $('#extra-panel');
    if (!box) return;
    box.innerHTML = '';
    if (c.type === 'stopwatch') {
      const laps = (c.state && c.state.laps) || [];
      const fmt = (ms) => { const d = Core.formatDuration(ms, { showMs: true }); return d.main + '.' + d.ms; };
      box.append(el('div', { class: 'panel' },
        el('div', { class: 'panel-head' }, el('h3', { text: `${t('laps')} (${laps.length})` }),
          el('div', { class: 'stack' },
            el('button', { class: 'btn sm', onclick: () => api.clockAction(c.id, 'toggle'), text: c.state.running ? '❚❚ ' + t('pause') : '▶ ' + t('start') }),
            el('button', { class: 'btn ghost sm', disabled: !c.state.running, onclick: () => api.clockAction(c.id, 'lap'), text: '⚑ ' + t('lap') }),
            el('button', { class: 'btn ghost sm', onclick: () => api.clockAction(c.id, 'reset'), text: '↺ ' + t('reset') }),
            el('button', {
              class: 'btn ghost sm', disabled: !laps.length, text: '⧉ ' + t('copyLaps'),
              onclick: () => {
                const txt = laps.slice().reverse().map((l) => `${l.n}\t${fmt(l.split)}\t${fmt(l.total)}`).join('\n');
                navigator.clipboard.writeText(`#\t${t('split')}\t${t('total')}\n${txt}`).then(() => toast(t('copied')));
              },
            }))),
        laps.length ? el('table', { class: 'laps-table' },
          el('thead', {}, el('tr', {}, el('th', { text: '#' }), el('th', { text: t('split') }), el('th', { text: t('total') }))),
          el('tbody', {}, laps.map((l) => el('tr', {}, el('td', { text: l.n }), el('td', { text: '+' + fmt(l.split) }), el('td', { text: fmt(l.total) })))))
          : el('p', { class: 'muted', text: t('noLaps') })));
    }
    if (c.type === 'countdown') {
      box.append(el('div', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h3', { text: t('controls') }),
        el('div', { class: 'stack' },
          el('button', { class: 'btn sm', onclick: () => api.clockAction(c.id, 'toggle'), text: c.state.running ? '❚❚ ' + t('pause') : '▶ ' + t('start') }),
          el('button', { class: 'btn ghost sm', onclick: () => api.clockAction(c.id, 'reset'), text: '↺ ' + t('reset') }),
          c.state.ringing ? el('button', { class: 'btn primary sm', onclick: () => api.clockAction(c.id, 'stopRing'), text: '■ ' + t('stop') }) : null))));
    }
    if (c.type === 'alarm' && c.state.ringing) {
      box.append(el('div', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h3', { text: '⏰ ' + t('ringing') }),
        el('div', { class: 'stack' },
          el('button', { class: 'btn primary sm', onclick: () => api.clockAction(c.id, 'stopRing'), text: '■ ' + t('stop') }),
          el('button', { class: 'btn ghost sm', onclick: () => api.clockAction(c.id, 'snooze'), text: 'Zz ' + t('snooze') })))));
    }
  }

  // ------------------------------------------------------------ page: settings
  function renderSettings(main) {
    const s = S.data.settings;
    main.append(el('header', { class: 'page-head' }, el('div', {}, el('h1', { text: t('settings') }))));
    const form = el('div', { class: 'form narrow' });
    const set = (patch) => api.updateSettings(patch);
    form.append(
      el('h3', { class: 'form-section', text: t('general') }),
      fieldRow('language', el('select', { onchange: (e) => set({ language: e.target.value, languageChosen: true }) },
        el('option', { value: 'en', selected: s.language === 'en', text: 'English' }),
        el('option', { value: 'th', selected: s.language === 'th', text: 'ไทย (Thai)' }))),
      fieldRow('closeToTray', el('label', { class: 'switch' }, el('input', { type: 'checkbox', checked: s.closeToTray, onchange: (e) => set({ closeToTray: e.target.checked }) }), el('span')), 'closeToTrayHint'),
      fieldRow('startHidden', el('label', { class: 'switch' }, el('input', { type: 'checkbox', checked: s.startHidden, onchange: (e) => set({ startHidden: e.target.checked }) }), el('span'))),
    );
    if (!S.env.isStore) {
      form.append(fieldRow('launchAtStartup', el('label', { class: 'switch' }, el('input', { type: 'checkbox', checked: s.launchAtStartup, onchange: (e) => set({ launchAtStartup: e.target.checked }) }), el('span'))));
    } else {
      form.append(el('p', { class: 'muted', text: t('storeStartupHint') }));
    }
    form.append(
      el('h3', { class: 'form-section', text: t('designDefaults') }),
      el('p', { class: 'muted', text: s.defaultStyle ? t('hasDefaultDesign') : t('noDefaultDesign') }),
      s.defaultStyle ? el('button', { class: 'btn ghost sm', onclick: () => set({ defaultStyle: null }), text: '↺ ' + t('clearDefaultDesign') }) : '',
      el('h3', { class: 'form-section', text: t('platformIcons') }),
      el('p', { class: 'muted', text: t('platformIconsHint') }),
      platformIconsGrid(),
      el('h3', { class: 'form-section', text: t('myPlatforms') }),
      el('p', { class: 'muted', text: t('myPlatformsHint') }),
      myPlatformsEditor(),
      el('h3', { class: 'form-section', text: t('data') }),
      el('p', { class: 'muted', text: t('dataHint_' + S.env.edition) }),
      el('p', { class: 'muted mono', text: S.env.userData }),
      el('div', { class: 'stack' },
        el('button', { class: 'btn ghost sm', onclick: () => api.openDataFolder(), text: '📁 ' + t('openDataFolder') }),
        el('button', { class: 'btn ghost sm', onclick: async () => { const n = await api.cleanupImages(); toast(`${t('cleaned')} ${n}`); }, text: '🧹 ' + t('cleanImages') }),
        el('button', { class: 'btn ghost sm', onclick: () => api.allWidgets('unlock'), text: '🔓 ' + t('unlockAll') }),
        el('button', { class: 'btn ghost sm danger', onclick: () => { if (confirm(t('quitConfirm'))) api.quit(); }, text: '⏻ ' + t('quit') })),
      el('h3', { class: 'form-section', text: t('about') }),
      creditsBox(),
    );
    main.append(form);
  }

  function platformIconsGrid() {
    const wrap = el('div', {});
    const icons = S.data.settings.platformIcons || {};
    wrap.append(el('div', { class: 'stack', style: 'margin-bottom:10px' },
      el('button', {
        class: 'btn sm', text: '📂 ' + t('importIconPack'),
        onclick: async () => {
          const r = await api.importIconPack();
          if (r) toast(r.length ? `${t('iconPackDone')} ${r.length}` : t('iconPackNone'));
        },
      }),
      el('span', { class: 'muted small', text: t('iconPackHint') })));
    for (const g of Core.PLATFORM_GROUPS) {
      wrap.append(el('div', { class: 'pf-group', text: t('pg_' + g) }));
      const grid = el('div', { class: 'pf-grid' });
      for (const [k, p] of Object.entries(Core.PLATFORMS)) {
        if (p.group !== g || k === 'custom') continue;
        grid.append(el('div', { class: 'pf-item' },
          platformIconEl(k),
          el('span', { class: 'pf-name', text: p.name, title: `${t('fileName')}: ${k}.png` }),
          el('button', {
            class: 'btn ghost xs', title: t('uploadIcon'), text: '⇪',
            onclick: async () => { const r = await api.importImage(); if (r && r.name) api.updateSettings({ platformIcons: { [k]: r.name } }); },
          }),
          icons[k] ? el('button', { class: 'btn ghost xs', title: t('resetIcon'), onclick: () => api.updateSettings({ platformIcons: { [k]: null } }), text: '↺' }) : ''));
      }
      wrap.append(grid);
    }
    return wrap;
  }

  function myPlatformsEditor() {
    const box = el('div', {});
    const list = customPlatforms().map((p) => Object.assign({}, p));
    const save = (redraw) => api.updateSettings({ customPlatforms: list }).then(() => { if (redraw) render(); });
    if (!list.length) box.append(el('p', { class: 'muted', text: t('noMyPlatforms') }));
    list.forEach((p, i) => {
      box.append(el('div', { class: 'cp-row' },
        el('button', {
          class: 'cp-icon checker', title: t('changeIcon'),
          onclick: async () => { const r = await api.importImage(); if (r && r.name) { p.icon = r.name; save(true); } },
        }, p.icon ? el('img', { src: Core.assetUrl(p.icon), alt: '' }) : el('span', { text: '＋' })),
        el('input', { type: 'text', value: p.name, placeholder: t('platformName'), oninput: (e) => { p.name = e.target.value; debounced('cp', () => save(false), 400); } }),
        el('input', { type: 'text', class: 'cp-prefix', value: p.prefix || '', placeholder: '@', title: t('prefixHint'), oninput: (e) => { p.prefix = e.target.value.slice(0, 6); debounced('cp', () => save(false), 400); } }),
        el('button', { class: 'btn ghost xs danger', onclick: () => { if (confirm(`${t('confirmDelete')} "${p.name}"?`)) { list.splice(i, 1); save(true); } }, text: '✕' })));
    });
    box.append(el('button', { class: 'btn sm', onclick: async () => { if (await createCustomPlatform()) render(); }, text: '＋ ' + t('newPlatform') }));
    return box;
  }

  function creditsBox() {
    return el('div', { class: 'credits' },
      el('span', { class: 'k', text: 'Creator' }), el('span', { text: CREDITS.creator }),
      el('span', { class: 'k', text: 'Ver' }), el('span', { text: `${S.env.version} · ${t('edition_' + S.env.edition)}` }),
      ...CREDITS.links.flatMap(([k, url]) => [el('span', { class: 'k', text: k }), el('a', { href: url, target: '_blank', rel: 'noopener', text: url })]));
  }

  function renderHelp(main) {
    main.append(el('header', { class: 'page-head' }, el('div', {}, el('h1', { text: t('help') }))));
    const box = el('div', { class: 'form narrow' });
    for (const key of ['helpWidgets', 'helpObs', 'helpTimers', 'helpShortcuts']) {
      const [title, ...lines] = t(key).split('\n');
      box.append(el('h3', { class: 'form-section', text: title }), el('div', { class: 'help-box' }, ...lines.map((l) => el('p', { text: l }))));
    }
    box.append(el('h3', { class: 'form-section', text: t('about') }), creditsBox());
    main.append(box);
  }

  // ------------------------------------------------------------ sound
  function syncSounds() {
    const ringing = new Set();
    for (const c of S.data.clocks) {
      if (c.state && c.state.ringing && c.options.sound && c.options.sound !== 'none') {
        ringing.add(c.id);
        window.Sound.start(c.id, c.options.sound, c.options.volume);
      }
    }
    window.Sound.stopAllExcept(ringing);
  }

  // ------------------------------------------------------------ events
  api.onStoreChanged((st) => {
    S.data = st.data;
    S.env = st.env;
    document.documentElement.lang = S.data.settings.language;
    syncSounds();
    render();
  });

  api.onClockUpdated((clock) => {
    const cur = getClock(clock.id);
    if (!cur) return;
    // Keep object identity (form closures reference it) – replace contents in place.
    const prev = Core.clone(cur);
    for (const k of Object.keys(cur)) delete cur[k];
    Object.assign(cur, clock);
    clock = cur;
    syncSounds();
    updateViewsFor(clock);
    if (S.page === 'edit' && S.editId === clock.id) {
      syncForm(clock);
      if (JSON.stringify(prev.state) !== JSON.stringify(clock.state)) renderExtra(clock);
      const editing = document.activeElement && document.activeElement.closest('#edit-form');
      if (JSON.stringify(prev.options) !== JSON.stringify(clock.options) && !editing && S.editTab === 'general') {
        buildForm($('#edit-form'), clock);
      }
    } else if (S.page === 'clocks') {
      if (prev.visible !== clock.visible || prev.name !== clock.name || JSON.stringify(prev.window) !== JSON.stringify(clock.window) || JSON.stringify(prev.state) !== JSON.stringify(clock.state)) render();
    }
    renderNav();
  });

  api.onNavigate((v) => {
    if (!v) return;
    if (v.page === 'edit') { S.editTab = 'general'; navigate('edit', v.id); } else navigate(v.page);
  });

  // ------------------------------------------------------------ start
  const st = await api.getState();
  S.data = st.data;
  S.env = st.env;
  document.documentElement.lang = S.data.settings.language;
  render();
  syncSounds();
})();
