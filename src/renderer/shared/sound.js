/* Synthesised alarm sounds (Web Audio) – no audio files to license or ship. */
(function () {
  'use strict';
  let ctx = null;
  const active = new Map(); // id -> {timer}

  function ac() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, start, dur, vol, type = 'sine') {
    const a = ac();
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, a.currentTime + start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), a.currentTime + start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
    o.connect(g).connect(a.destination);
    o.start(a.currentTime + start);
    o.stop(a.currentTime + start + dur + 0.05);
  }

  const PATTERNS = {
    // each returns its loop length in ms
    chime(v) { [880, 1108.7, 1318.5].forEach((f, i) => tone(f, i * 0.18, 1.1, v * 0.5)); return 2200; },
    beep(v) { [0, 0.25, 0.5].forEach((s) => tone(1000, s, 0.14, v * 0.45, 'square')); return 1500; },
    alarm(v) { for (let i = 0; i < 4; i++) { tone(1400, i * 0.16, 0.1, v * 0.4, 'square'); } tone(1050, 0.75, 0.3, v * 0.35, 'triangle'); return 1400; },
    digital(v) { for (let i = 0; i < 8; i++) tone(i % 2 ? 2093 : 1568, i * 0.09, 0.07, v * 0.35, 'square'); return 1300; },
  };

  function playOnce(kind, vol) {
    const p = PATTERNS[kind] || PATTERNS.chime;
    return p(Math.max(0, Math.min(1, vol == null ? 0.8 : vol)));
  }

  window.Sound = {
    start(id, kind, vol) {
      if (active.has(id) || kind === 'none') return;
      const loop = () => {
        const len = playOnce(kind, vol);
        active.get(id).timer = setTimeout(loop, len);
      };
      active.set(id, { timer: null });
      loop();
    },
    stop(id) {
      const a = active.get(id);
      if (a) { clearTimeout(a.timer); active.delete(id); }
    },
    stopAllExcept(keep) {
      for (const id of [...active.keys()]) if (!keep.has(id)) this.stop(id);
    },
    preview(kind, vol) { if (kind && kind !== 'none') playOnce(kind, vol); },
  };
})();
