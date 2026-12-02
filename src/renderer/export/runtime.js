/*
 * ClockMixer – standalone runtime for exported HTML clocks.
 * Inlined into the exported file together with clock-core.js, i18n.js and sound.js.
 * Works in any browser and as an OBS "Browser Source". Timer/alarm state is kept
 * in localStorage so a refresh does not reset a running countdown.
 *
 * URL options:  ?controls=0  hide control buttons   ?controls=1  show them
 *               ?bg=transparent|#rrggbb  page background (default transparent)
 *               ?sound=0  mute timer/alarm sounds
 */
(function () {
  'use strict';
  const Core = window.ClockCore;
  const DATA = window.CM_EXPORT;
  const params = new URLSearchParams(location.search);
  const KEY = 'clockmixer:' + DATA.clock.id;

  let clock = Core.clone(DATA.clock);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && saved.state) clock.state = Object.assign({}, clock.state, saved.state);
    if (saved && saved.options) clock.options = Object.assign({}, clock.options, saved.options);
  } catch (_) { /* storage unavailable */ }

  const hideControls = params.has('controls') ? params.get('controls') === '0' : !!clock.window.hideControls;
  const mute = params.get('sound') === '0';
  const bg = params.get('bg');
  if (bg) document.body.style.background = bg;
  document.title = clock.name || 'ClockMixer';

  function deepMerge(t, p) {
    for (const k of Object.keys(p || {})) {
      const v = p[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) deepMerge(t[k], v);
      else t[k] = v;
    }
    return t;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ state: clock.state, options: { duration: clock.options.duration, alarms: clock.options.alarms } })); } catch (_) { /* ignore */ }
  }
  function apply(patch) {
    if (!patch) return;
    deepMerge(clock, patch);
    view.update(clock);
    save();
    syncSound();
  }

  const lang = DATA.settings.language || 'en';
  const view = Core.createView(document.getElementById('stage'), clock, {
    interactive: true,
    hideControls,
    lang,
    platformIcons: DATA.settings.platformIcons || {},
    customPlatforms: DATA.settings.customPlatforms || [],
    t: (k) => window.I18N.t(lang, k),
    onAction: (a, arg) => apply(Core.applyAction(clock, a, arg, Date.now())),
  });

  function syncSound() {
    if (!window.Sound) return;
    const s = clock.state || {};
    if (s.ringing && !mute && clock.options.sound && clock.options.sound !== 'none') window.Sound.start('x', clock.options.sound, clock.options.volume);
    else window.Sound.stop('x');
  }

  // same rules as the desktop app's scheduler
  function tick() {
    const now = Date.now();
    const s = clock.state || {};
    const o = clock.options || {};
    if (clock.type === 'countdown') {
      if (s.running && now >= s.endAt) {
        apply(o.autoRestart
          ? { state: { running: true, endAt: now + o.duration, finished: false, ringing: o.sound !== 'none', ringingSince: now } }
          : { state: { running: false, remaining: 0, finished: true, ringing: o.sound !== 'none', ringingSince: now } });
      }
    }
    if (clock.type === 'alarm') {
      const d = new Date(now);
      const minuteKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()} ${d.getHours()}:${d.getMinutes()}`;
      const hhmm = `${Core.pad(d.getHours())}:${Core.pad(d.getMinutes())}`;
      for (const a of o.alarms || []) {
        if (!a.enabled) continue;
        const [ah, am] = String(a.time).split(':').map(Number);
        if (`${Core.pad(ah)}:${Core.pad(am)}` !== hhmm) continue;
        if (a.days && a.days.length && !a.days.includes(d.getDay())) continue;
        if ((s.fired || {})[a.id] === minuteKey) continue;
        const patch = { state: { ringing: true, ringingSince: now, ringingLabel: a.label || '', snoozeUntil: 0, fired: Object.assign({}, s.fired, { [a.id]: minuteKey }) } };
        if (!a.days || !a.days.length) patch.options = { alarms: o.alarms.map((x) => (x.id === a.id ? Object.assign({}, x, { enabled: false }) : x)) };
        apply(patch);
      }
      if (s.snoozeUntil && now >= s.snoozeUntil && !s.ringing) apply({ state: { ringing: true, ringingSince: now, snoozeUntil: 0 } });
    }
    const st = clock.state || {};
    if (st.ringing && o.ringSeconds > 0 && now - (st.ringingSince || now) > o.ringSeconds * 1000) apply({ state: { ringing: false } });
  }
  setInterval(tick, 250);
  syncSound();
})();
