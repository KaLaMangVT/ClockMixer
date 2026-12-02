/* Desktop widget: one frameless, transparent window per clock. */
(async function () {
  'use strict';
  const id = new URLSearchParams(location.search).get('id');
  const stage = document.getElementById('stage');
  const grip = document.getElementById('grip');

  const st = await window.api.getState();
  let settings = st.data.settings;
  let clock = await window.api.getClock(id);
  if (!clock) return;
  const t = (k) => window.I18N.t(settings.language, k);

  let aspect = clock.bounds.width / clock.bounds.height;
  let resizing = false;
  let fitTimer = null;

  const ctx = {
    interactive: true,
    hideControls: !!clock.window.hideControls,
    lang: settings.language,
    platformIcons: settings.platformIcons || {},
    customPlatforms: settings.customPlatforms || [],
    t,
    onAction: (action, arg) => window.api.clockAction(id, action, arg),
    onNaturalSize: (w, h) => {
      aspect = w / h;
      if (resizing) return;
      clearTimeout(fitTimer);
      fitTimer = setTimeout(() => {
        const cur = window.innerWidth / window.innerHeight;
        if (Math.abs(cur - aspect) / aspect > 0.02) {
          window.api.widget.resize(window.innerWidth, Math.round(window.innerWidth / aspect), true);
        }
      }, 120);
    },
  };

  const view = window.ClockCore.createView(stage, clock, ctx);
  document.body.classList.toggle('no-controls', !!clock.window.hideControls);

  let hideControls = !!clock.window.hideControls;
  window.api.onClockUpdated((c) => {
    if (c.id !== id) return;
    clock = c;
    const hc = !!c.window.hideControls;
    document.body.classList.toggle('no-controls', hc);
    if (hc !== hideControls) {
      hideControls = hc;
      view.setContext({ hideControls: hc }); // rebuilds with the new setting…
    }
    view.update(c);                          // …and always with the newest clock data
  });
  window.api.onSettingsChanged((s) => {
    const changed = s.language !== settings.language ||
      JSON.stringify(s.platformIcons || {}) !== JSON.stringify(settings.platformIcons || {}) ||
      JSON.stringify(s.customPlatforms || []) !== JSON.stringify(settings.customPlatforms || []);
    settings = s;
    if (changed) view.setContext({ lang: s.language, platformIcons: s.platformIcons || {}, customPlatforms: s.customPlatforms || [] });
  });
  window.api.onHighlight(() => {
    document.body.classList.remove('highlight');
    void document.body.offsetWidth;
    document.body.classList.add('highlight');
  });

  // ---------------------------------------------------------- drag to move
  let drag = null;
  let raf = 0;
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button, #grip')) return;
    drag = { sx: e.screenX, sy: e.screenY, wx: window.screenX, wy: window.screenY, moved: false };
    document.documentElement.setPointerCapture(e.pointerId);
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.screenX - drag.sx;
    const dy = e.screenY - drag.sy;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    drag.moved = true;
    document.body.classList.add('dragging');
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => window.api.widget.move(drag.wx + dx, drag.wy + dy));
  });
  const endDrag = () => {
    if (drag && drag.moved) setTimeout(() => window.api.widget.moveEnd(), 30);
    drag = null;
    document.body.classList.remove('dragging');
  };
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);

  // ---------------------------------------------------------- resize grip (keeps aspect)
  let rs = null;
  grip.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    rs = { sx: e.screenX, w: window.innerWidth };
    resizing = true;
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove', (e) => {
    if (!rs) return;
    const w = Math.max(60, rs.w + (e.screenX - rs.sx));
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => window.api.widget.resize(w, Math.round(w / aspect), false));
  });
  const endResize = () => {
    if (!rs) return;
    rs = null;
    setTimeout(() => { resizing = false; window.api.widget.resize(window.innerWidth, Math.round(window.innerWidth / aspect), true); }, 60);
  };
  grip.addEventListener('pointerup', endResize);
  grip.addEventListener('pointercancel', endResize);

  // Ctrl + mouse wheel = scale
  window.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const f = e.deltaY < 0 ? 1.08 : 1 / 1.08;
    const w = Math.max(60, Math.round(window.innerWidth * f));
    window.api.widget.resize(w, Math.round(w / aspect), true);
  }, { passive: false });

  document.addEventListener('contextmenu', (e) => { e.preventDefault(); window.api.widget.menu(); });
  document.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) window.api.widget.edit(); });
})();
