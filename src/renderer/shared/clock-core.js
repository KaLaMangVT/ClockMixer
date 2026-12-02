/*
 * ClockCore – the shared clock engine.
 * Used by the main process (defaults + timer/alarm actions) and by every renderer
 * (manager previews and desktop widgets) to draw clocks. No dependencies.
 */
(function (global) {
  'use strict';

  // ---------------------------------------------------------------- helpers
  const pad = (n, l = 2) => String(Math.floor(Math.abs(n))).padStart(l, '0');
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function hexToRgba(hex, alpha) {
    let h = String(hex || '#000000').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16) || 0;
    const a = alpha == null ? 1 : alpha;
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  const LOCALES = {
    en: 'en-US', th: 'th-TH-u-ca-gregory', ja: 'ja-JP', zh: 'zh-CN', ko: 'ko-KR',
    fr: 'fr-FR', de: 'de-DE', es: 'es-ES', vi: 'vi-VN', id: 'id-ID',
  };
  const LANG_NAMES = {
    en: 'English', th: 'ไทย', ja: '日本語', zh: '中文', ko: '한국어',
    fr: 'Français', de: 'Deutsch', es: 'Español', vi: 'Tiếng Việt', id: 'Bahasa Indonesia',
  };

  // ------------------------------------------------------------ time parts
  const _fmtCache = new Map();
  function partsFormatter(tz) {
    const key = tz || 'local';
    if (!_fmtCache.has(key)) {
      const opts = {
        hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short',
      };
      if (tz && tz !== 'local') opts.timeZone = tz;
      let f;
      try { f = new Intl.DateTimeFormat('en-US', opts); } catch (_) {
        delete opts.timeZone; f = new Intl.DateTimeFormat('en-US', opts);
      }
      _fmtCache.set(key, f);
    }
    return _fmtCache.get(key);
  }
  const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  /** Wall-clock parts of `ms` in a time zone ('local' = system zone). */
  function getParts(ms, tz) {
    const out = { ms: ms % 1000 };
    for (const p of partsFormatter(tz).formatToParts(new Date(ms))) {
      if (p.type === 'weekday') out.weekday = WD[p.value];
      else if (p.type !== 'literal') out[p.type] = parseInt(p.value, 10);
    }
    if (out.hour === 24) out.hour = 0;
    return out; // {year, month(1-12), day, hour, minute, second, weekday(0-6), ms}
  }

  /** Offset of a zone vs UTC in minutes. */
  function tzOffsetMinutes(ms, tz) {
    const p = getParts(ms, tz);
    const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return Math.round((asUTC - (ms - (ms % 1000))) / 60000);
  }

  function listTimeZones() {
    try { return Intl.supportedValuesOf('timeZone'); } catch (_) {
      return ['UTC', 'Asia/Bangkok', 'Asia/Tokyo', 'Asia/Singapore', 'Europe/London', 'America/New_York'];
    }
  }

  function zoneCity(tz) {
    if (!tz || tz === 'local') {
      try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (_) { return ''; }
      if (!tz) return '';
    }
    return tz.split('/').pop().replace(/_/g, ' ');
  }

  // ------------------------------------------------------------ formatting
  function formatClockTime(p, o) {
    // o: {hour12, showSeconds, leadingZero}
    let h = p.hour;
    let ampm = '';
    if (o.hour12) { ampm = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12; }
    const hh = o.leadingZero === false ? String(h) : pad(h);
    return { hm: `${hh}:${pad(p.minute)}`, s: pad(p.second), ampm };
  }

  const _nameCache = new Map();
  function intlName(lang, kind, ms, tz) {
    const locale = LOCALES[lang] || lang || 'en-US';
    const key = locale + kind + (tz || '');
    if (!_nameCache.has(key)) {
      const opts = {};
      if (kind === 'monthShort') opts.month = 'short';
      if (kind === 'monthLong') opts.month = 'long';
      if (kind === 'weekdayShort') opts.weekday = 'short';
      if (kind === 'weekdayLong') opts.weekday = 'long';
      if (tz && tz !== 'local') opts.timeZone = tz;
      let f;
      try { f = new Intl.DateTimeFormat(locale, opts); } catch (_) {
        delete opts.timeZone; f = new Intl.DateTimeFormat(locale, opts);
      }
      _nameCache.set(key, f);
    }
    return _nameCache.get(key).format(new Date(ms));
  }

  /**
   * Date pattern from the concept: 31/12/23, 31/12/2023, 31/Dec/23, 31/December/23
   * + order of units, separator, multi-language month/weekday names, Buddhist year.
   */
  function formatDate(ms, tz, df) {
    df = Object.assign({}, DEFAULT_DATE_FORMAT, df || {});
    const p = getParts(ms, tz);
    const lang = df.locale || 'en';
    const day = df.dayPad === false ? String(p.day) : pad(p.day);
    let month;
    if (df.month === 'short') month = intlName(lang, 'monthShort', ms, tz);
    else if (df.month === 'long') month = intlName(lang, 'monthLong', ms, tz);
    else month = pad(p.month);
    let yearNum = p.year + (df.buddhistYear ? 543 : 0);
    let year = '';
    if (df.year === '4') year = String(yearNum);
    else if (df.year === '2') year = pad(yearNum % 100);

    const units = { D: day, M: month, Y: year };
    const order = (df.order || 'DMY').split('').filter((u) => units[u] !== '');
    const sep = df.month === 'long' && df.sep === '' ? ' ' : df.sep;
    let text = order.map((u) => units[u]).join(sep);

    if (df.weekday === 'short' || df.weekday === 'long') {
      const wd = intlName(lang, df.weekday === 'short' ? 'weekdayShort' : 'weekdayLong', ms, tz);
      text = `${wd}${lang === 'th' || lang === 'ja' || lang === 'zh' || lang === 'ko' ? ' ' : ', '}${text}`;
    }
    return text;
  }

  function formatDuration(ms, o = {}) {
    // o: {showMs, forceHours, compact}
    ms = Math.max(0, ms);
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const cs = Math.floor((ms % 1000) / 10);
    let main = (h > 0 || o.forceHours) ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
    return { main, ms: o.showMs ? pad(cs) : '' };
  }

  // ------------------------------------------------------------ defaults
  const DEFAULT_DATE_FORMAT = {
    order: 'DMY', year: '4', month: '2', sep: '/', locale: 'en', buddhistYear: false,
    weekday: 'none', dayPad: true,
  };

  const DEFAULT_STYLE = {
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI', 'Leelawadee UI', sans-serif",
    fontWeight: 600,
    italic: false,
    textColor: '#f4f4ff',
    secondaryColor: '#a9a8c9',
    accentColor: '#8b7bff',
    background: 'solid',       // solid | gradient | transparent | chroma
    bgColor: '#15141f',
    bgColor2: '#2b2152',
    gradientAngle: 135,
    bgOpacity: 0.88,
    chromaColor: '#00ff00',
    radius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: '#ffffff',
    borderOpacity: 0.08,
    shadow: 'soft',            // none | soft | glow | outline
    outlineColor: '#000000',
    letterSpacing: 0,
    secondsSize: 'small',      // same | small | hidden-ish handled by options
    fixedDigits: true,         // every digit as wide as the widest one -> frame never jumps
    // analog
    faceColor: '#1d1b2b',
    faceOpacity: 1,
    rimColor: '#8b7bff',
    rimWidth: 4,
    tickColor: '#d9d7f5',
    numberColor: '#f4f4ff',
    hourHandColor: '#f4f4ff',
    minuteHandColor: '#f4f4ff',
    secondHandColor: '#ff5c8a',
    handStyle: 'rounded',      // rounded | classic | thin
  };

  const TYPE_DEFAULTS = {
    analog: {
      size: { width: 240, height: 240 },
      options: {
        timeZone: 'local', showSeconds: true, smoothSeconds: false, numbers: 'arabic',
        ticks: 'all', showDigital: false, showDate: false, label: '', showZone: false,
        dateFormat: { ...DEFAULT_DATE_FORMAT, month: 'short', year: 'none' },
      },
    },
    digital: {
      size: { width: 380, height: 160 },
      options: {
        timeZone: 'local', hour12: false, showSeconds: true, leadingZero: true, blinkColon: false,
        showDate: true, label: '', showZone: false, dateFormat: { ...DEFAULT_DATE_FORMAT, weekday: 'short' },
      },
    },
    date: {
      size: { width: 340, height: 110 },
      options: {
        timeZone: 'local', layout: 'line', label: '',
        dateFormat: { ...DEFAULT_DATE_FORMAT, month: 'long', weekday: 'long' },
      },
    },
    ticker: {
      size: { width: 300, height: 140 },
      options: {
        timeZone: 'local', hour12: false, showSeconds: false, leadingZero: true, blinkColon: false,
        showClockIcon: true, iconSeconds: true,
        transition: 'slide',      // slide | fade | cut
        direction: 'up',          // up | down | left | right | random
        interval: 4,              // seconds each slide stays
        transitionMs: 600,
        shuffle: false, autoAt: true, align: 'center', tickerSize: 0.42,
        dateFormat: { ...DEFAULT_DATE_FORMAT, month: 'short', year: 'none', weekday: 'short', sep: ' ', order: 'MDY', dayPad: false },
        slides: [
          { id: 's1', kind: 'social', platform: 'x', text: 'yourname' },
          { id: 's2', kind: 'text', label: 'Art', text: '#your_fanart' },
          { id: 's3', kind: 'date' },
        ],
      },
    },
    world: {
      size: { width: 360, height: 230 },
      options: {
        hour12: false, showSeconds: false, showOffset: true, layout: 'column', label: '',
        zones: [
          { timeZone: 'Asia/Bangkok', label: 'Bangkok' },
          { timeZone: 'Asia/Tokyo', label: 'Tokyo' },
          { timeZone: 'Europe/London', label: 'London' },
          { timeZone: 'America/New_York', label: 'New York' },
        ],
      },
    },
    countdown: {
      size: { width: 340, height: 170 },
      options: {
        duration: 5 * 60 * 1000, label: '', showMs: false, showProgress: true, autoRestart: false,
        sound: 'chime', volume: 0.8, ringSeconds: 30, notify: true,
        presets: [60e3, 3 * 60e3, 5 * 60e3, 10 * 60e3, 15 * 60e3, 30 * 60e3, 60 * 60e3],
      },
    },
    stopwatch: {
      size: { width: 340, height: 250 },
      options: { label: '', showMs: true, showLaps: true, maxLaps: 4 },
    },
    alarm: {
      size: { width: 340, height: 170 },
      options: {
        hour12: false, showSeconds: true, label: '', showNext: true, snoozeMinutes: 5,
        ringSeconds: 60, sound: 'alarm', volume: 0.9, notify: true, showOnRing: true,
        alarms: [{ id: 'a1', time: '07:00', days: [1, 2, 3, 4, 5], label: '', enabled: false }],
      },
    },
  };

  const TYPE_ORDER = ['digital', 'ticker', 'analog', 'date', 'world', 'countdown', 'stopwatch', 'alarm'];

  function defaultState(type) {
    switch (type) {
      case 'countdown': return { running: false, endAt: 0, remaining: null, finished: false, ringing: false };
      case 'stopwatch': return { running: false, startAt: 0, elapsed: 0, laps: [] };
      case 'alarm': return { ringing: false, ringingLabel: '', ringingSince: 0, snoozeUntil: 0, fired: {} };
      default: return {};
    }
  }

  function makeClock(type, patch = {}, defaultStyle = null) {
    const def = TYPE_DEFAULTS[type] || TYPE_DEFAULTS.digital;
    const clock = {
      id: uid(),
      type,
      name: patch.name || '',
      visible: true,
      createdAt: Date.now(),
      bounds: { x: null, y: null, width: def.size.width, height: def.size.height },
      window: { alwaysOnTop: true, locked: false, opacity: 1, showInTaskbar: false, hideControls: false, controlsPosition: 'below' },
      options: clone(def.options),
      style: Object.assign(clone(DEFAULT_STYLE), defaultStyle ? clone(defaultStyle) : {}),
      state: defaultState(type),
    };
    if (patch.options) Object.assign(clock.options, clone(patch.options));
    if (patch.style) Object.assign(clock.style, clone(patch.style));
    if (patch.window) Object.assign(clock.window, clone(patch.window));
    if (patch.bounds) Object.assign(clock.bounds, clone(patch.bounds));
    return clock;
  }

  // ------------------------------------------------------ social platforms
  // Built-in icons are simple original badges in each platform's colour.
  // Official logos can be uploaded once in Settings → Platform icons.
  const PLATFORMS = {
    // streaming
    twitch: { name: 'Twitch', group: 'stream', color: '#9146ff', glyph: 'Tw', prefix: '' },
    youtube: { name: 'YouTube', group: 'stream', color: '#ff0000', glyph: 'YT', prefix: '@' },
    kick: { name: 'Kick', group: 'stream', color: '#53fc18', fg: '#0b0b0b', glyph: 'K', prefix: '' },
    tiktok: { name: 'TikTok', group: 'stream', color: '#111111', fg: '#25f4ee', glyph: 'TT', prefix: '@' },
    facebook: { name: 'Facebook / FB Gaming', group: 'stream', color: '#1877f2', glyph: 'FB', prefix: '' },
    trovo: { name: 'Trovo', group: 'stream', color: '#19d66b', fg: '#0b0b0b', glyph: 'Tr', prefix: '' },
    bilibili: { name: 'Bilibili', group: 'stream', color: '#00a1d6', glyph: 'bili', prefix: '' },
    niconico: { name: 'Niconico', group: 'stream', color: '#252525', glyph: 'nico', prefix: '' },
    soop: { name: 'SOOP (AfreecaTV)', group: 'stream', color: '#0545b1', glyph: 'SP', prefix: '' },
    chzzk: { name: 'CHZZK', group: 'stream', color: '#00ffa3', fg: '#0b0b0b', glyph: 'CZ', prefix: '' },
    rumble: { name: 'Rumble', group: 'stream', color: '#85c742', fg: '#0b0b0b', glyph: 'Ru', prefix: '' },
    dlive: { name: 'DLive', group: 'stream', color: '#ffd300', fg: '#0b0b0b', glyph: 'DL', prefix: '' },
    steam: { name: 'Steam', group: 'stream', color: '#1b2838', glyph: 'St', prefix: '' },
    // social
    x: { name: 'X (Twitter)', group: 'social', color: '#0f0f0f', glyph: 'X', prefix: '@' },
    instagram: { name: 'Instagram', group: 'social', color: 'ig', glyph: 'IG', prefix: '@' },
    threads: { name: 'Threads', group: 'social', color: '#000000', glyph: 'Th', prefix: '@' },
    bluesky: { name: 'Bluesky', group: 'social', color: '#1185fe', glyph: 'Bs', prefix: '@' },
    discord: { name: 'Discord', group: 'social', color: '#5865f2', glyph: 'DC', prefix: '' },
    reddit: { name: 'Reddit', group: 'social', color: '#ff4500', glyph: 'R', prefix: 'u/' },
    line: { name: 'LINE', group: 'social', color: '#06c755', glyph: 'LINE', prefix: '' },
    pixiv: { name: 'pixiv', group: 'social', color: '#0096fa', glyph: 'px', prefix: '' },
    github: { name: 'GitHub', group: 'social', color: '#24292f', glyph: 'GH', prefix: '' },
    spotify: { name: 'Spotify', group: 'social', color: '#1db954', fg: '#0b0b0b', glyph: 'Sp', prefix: '' },
    // support / donate
    sociabuzz: { name: 'SociaBuzz', group: 'support', color: '#f6416c', glyph: 'SB', prefix: '' },
    streamlabs: { name: 'Streamlabs', group: 'support', color: '#80f5d2', fg: '#0b0b0b', glyph: 'SL', prefix: '' },
    patreon: { name: 'Patreon', group: 'support', color: '#ff424d', glyph: 'P', prefix: '' },
    kofi: { name: 'Ko-fi', group: 'support', color: '#29abe0', glyph: 'Ko', prefix: '' },
    // other
    website: { name: 'Website', group: 'other', color: '#4b5563', glyph: 'web', prefix: '' },
    email: { name: 'E-mail', group: 'other', color: '#6b7280', glyph: 'mail', prefix: '' },
    custom: { name: 'Other (own icon)', group: 'other', color: '#8b7bff', glyph: '★', prefix: '' },
  };
  const PLATFORM_GROUPS = ['stream', 'social', 'support', 'other'];

  function platformBadgeSvg(key) {
    const p = PLATFORMS[key] || PLATFORMS.custom;
    const fg = p.fg || '#ffffff';
    let bg = `fill="${p.color}"`;
    let defs = '';
    if (p.color === 'ig') {
      defs = '<defs><linearGradient id="cmIgGrad" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#feda75"/><stop offset=".35" stop-color="#fa7e1e"/><stop offset=".65" stop-color="#d62976"/><stop offset="1" stop-color="#4f5bd5"/></linearGradient></defs>';
      bg = 'fill="url(#cmIgGrad)"';
    }
    let inner;
    if (p.glyph === 'web') {
      inner = `<g fill="none" stroke="${fg}" stroke-width="1.6"><circle cx="12" cy="12" r="7"/><ellipse cx="12" cy="12" rx="3" ry="7"/><line x1="5" y1="12" x2="19" y2="12"/></g>`;
    } else if (p.glyph === 'mail') {
      inner = `<g fill="none" stroke="${fg}" stroke-width="1.6" stroke-linejoin="round"><rect x="5" y="7" width="14" height="10" rx="1.5"/><path d="M5.5 8 12 13l6.5-5"/></g>`;
    } else {
      const fs = p.glyph.length >= 4 ? 7.5 : p.glyph.length >= 3 ? 8.8 : p.glyph.length >= 2 ? 10.5 : 14;
      inner = `<text x="12" y="12.6" text-anchor="middle" dominant-baseline="central" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="${fs}" fill="${fg}">${p.glyph}</text>`;
    }
    // very dark badges get a soft light edge so they stay visible on black backgrounds
    const dark = /^#(0|1|2)[0-9a-f](0|1|2)[0-9a-f](0|1|2|3)[0-9a-f]$/i.test(p.color);
    const edge = dark ? ' stroke="rgba(255,255,255,.45)" stroke-width="1.2"' : '';
    return `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">${defs}<rect x=".6" y=".6" width="22.8" height="22.8" rx="6" ${bg}${edge}/>${inner}</svg>`;
  }

  /** URL for an image stored in the program's asset folder. */
  function assetUrl(name) {
    if (!name) return '';
    const map = typeof window !== 'undefined' && window.CM_ASSET_MAP;
    if (map && map[name]) return map[name]; // exported HTML: images embedded as data URLs
    return 'cmasset://img/' + encodeURIComponent(name);
  }

  // -------------------------------------------------------- design themes
  const THEMES = {
    midnight: { ...DEFAULT_STYLE },
    neon: {
      background: 'solid', bgColor: '#07060d', bgOpacity: 0.9, textColor: '#e9fbff', secondaryColor: '#7ad7ff',
      accentColor: '#00e5ff', shadow: 'glow', borderWidth: 1, borderColor: '#00e5ff', borderOpacity: 0.5,
      faceColor: '#07060d', rimColor: '#00e5ff', tickColor: '#7ad7ff', numberColor: '#e9fbff',
      hourHandColor: '#e9fbff', minuteHandColor: '#e9fbff', secondHandColor: '#ff2bd6',
      fontFamily: "'Bahnschrift', 'Segoe UI', sans-serif", fontWeight: 500,
    },
    paper: {
      background: 'solid', bgColor: '#fbfaf7', bgOpacity: 0.96, textColor: '#1d1d24', secondaryColor: '#6e6c78',
      accentColor: '#e4572e', shadow: 'none', borderWidth: 1, borderColor: '#000000', borderOpacity: 0.08,
      faceColor: '#fbfaf7', rimColor: '#1d1d24', rimWidth: 3, tickColor: '#1d1d24', numberColor: '#1d1d24',
      hourHandColor: '#1d1d24', minuteHandColor: '#1d1d24', secondHandColor: '#e4572e',
      fontFamily: "'Georgia', 'Leelawadee UI', serif", fontWeight: 400, handStyle: 'classic',
    },
    glass: {
      background: 'gradient', bgColor: '#ffffff', bgColor2: '#ffffff', bgOpacity: 0.14, textColor: '#ffffff',
      secondaryColor: '#e8e8f5', accentColor: '#ffffff', shadow: 'soft', borderWidth: 1, borderColor: '#ffffff',
      borderOpacity: 0.35, faceColor: '#ffffff', faceOpacity: 0.12, rimColor: '#ffffff', rimWidth: 2,
      tickColor: '#ffffff', numberColor: '#ffffff', hourHandColor: '#ffffff', minuteHandColor: '#ffffff',
      secondHandColor: '#ffd166', fontWeight: 300,
    },
    lcd: {
      background: 'solid', bgColor: '#0c1a0f', bgOpacity: 0.95, textColor: '#7dff9a', secondaryColor: '#3fae5a',
      accentColor: '#7dff9a', shadow: 'glow', borderWidth: 2, borderColor: '#2b4d31', borderOpacity: 1, radius: 8,
      fontFamily: "'Consolas', 'Cascadia Mono', monospace", fontWeight: 700,
      faceColor: '#0c1a0f', rimColor: '#2b4d31', tickColor: '#3fae5a', numberColor: '#7dff9a',
      hourHandColor: '#7dff9a', minuteHandColor: '#7dff9a', secondHandColor: '#ffef5c',
    },
    sunset: {
      background: 'gradient', bgColor: '#ff6a5b', bgColor2: '#7b2ff7', gradientAngle: 135, bgOpacity: 0.95,
      textColor: '#ffffff', secondaryColor: '#ffe3ef', accentColor: '#ffd166', shadow: 'soft', borderWidth: 0,
      faceColor: '#2a0f3d', faceOpacity: 0.35, rimColor: '#ffffff', tickColor: '#ffffff', numberColor: '#ffffff',
      hourHandColor: '#ffffff', minuteHandColor: '#ffffff', secondHandColor: '#ffd166', fontWeight: 700,
    },
    stream: {
      background: 'transparent', textColor: '#ffffff', secondaryColor: '#ffffff', accentColor: '#ffffff',
      shadow: 'outline', outlineColor: '#000000', borderWidth: 0, fontWeight: 800,
      faceColor: '#000000', faceOpacity: 0.35, rimColor: '#ffffff', tickColor: '#ffffff', numberColor: '#ffffff',
      hourHandColor: '#ffffff', minuteHandColor: '#ffffff', secondHandColor: '#ff3b3b',
    },
    pastel: {
      background: 'solid', bgColor: '#fff0f5', bgOpacity: 0.97, textColor: '#5b4a6b', secondaryColor: '#9a86b0',
      accentColor: '#ff8fab', shadow: 'none', borderWidth: 2, borderColor: '#ffc2d4', borderOpacity: 1, radius: 32,
      fontWeight: 700, faceColor: '#fff7fb', faceOpacity: 1, rimColor: '#ffb3c7', rimWidth: 6, tickColor: '#c9b6dd',
      numberColor: '#5b4a6b', hourHandColor: '#5b4a6b', minuteHandColor: '#7d6a92', secondHandColor: '#ff8fab',
    },
    cyber: {
      background: 'solid', bgColor: '#fcee0a', bgOpacity: 1, textColor: '#111111', secondaryColor: '#3a3a3a',
      accentColor: '#ff003c', shadow: 'none', borderWidth: 3, borderColor: '#111111', borderOpacity: 1, radius: 0,
      fontFamily: "'Bahnschrift', 'Segoe UI', sans-serif", fontWeight: 800, italic: true, letterSpacing: 1,
      faceColor: '#fcee0a', rimColor: '#111111', rimWidth: 6, tickColor: '#111111', numberColor: '#111111',
      hourHandColor: '#111111', minuteHandColor: '#111111', secondHandColor: '#ff003c', handStyle: 'classic',
    },
    ocean: {
      background: 'gradient', bgColor: '#0f2027', bgColor2: '#2c5364', gradientAngle: 160, bgOpacity: 0.94,
      textColor: '#e0fbfc', secondaryColor: '#98c1d9', accentColor: '#3ddcff', shadow: 'soft', borderWidth: 1,
      borderColor: '#3ddcff', borderOpacity: 0.25, radius: 24, fontWeight: 300,
      faceColor: '#123241', rimColor: '#3ddcff', rimWidth: 3, tickColor: '#98c1d9', numberColor: '#e0fbfc',
      hourHandColor: '#e0fbfc', minuteHandColor: '#e0fbfc', secondHandColor: '#3ddcff', handStyle: 'thin',
    },
    coffee: {
      background: 'solid', bgColor: '#f3e9dc', bgOpacity: 0.97, textColor: '#4a2c2a', secondaryColor: '#8b6b4a',
      accentColor: '#c0843d', shadow: 'none', borderWidth: 2, borderColor: '#c0843d', borderOpacity: 0.45, radius: 14,
      fontFamily: "'Georgia', 'Leelawadee UI', serif", fontWeight: 700,
      faceColor: '#fbf5ee', rimColor: '#6f4e37', rimWidth: 7, tickColor: '#6f4e37', numberColor: '#4a2c2a',
      hourHandColor: '#4a2c2a', minuteHandColor: '#4a2c2a', secondHandColor: '#c0843d', handStyle: 'classic',
    },
    vapor: {
      background: 'gradient', bgColor: '#ff71ce', bgColor2: '#01cdfe', gradientAngle: 120, bgOpacity: 0.9,
      textColor: '#fffb96', secondaryColor: '#ffffff', accentColor: '#b967ff', shadow: 'glow', borderWidth: 0,
      radius: 20, fontFamily: "'Arial Black', 'Arial', sans-serif", fontWeight: 900, italic: true,
      faceColor: '#2d0b4e', faceOpacity: 0.55, rimColor: '#fffb96', rimWidth: 4, tickColor: '#ffffff',
      numberColor: '#fffb96', hourHandColor: '#fffb96', minuteHandColor: '#ffffff', secondHandColor: '#01cdfe',
    },
    poster: {
      background: 'solid', bgColor: '#ffffff', bgOpacity: 1, textColor: '#000000', secondaryColor: '#000000',
      accentColor: '#ff2d2d', shadow: 'none', borderWidth: 0, radius: 0, letterSpacing: 1,
      fontFamily: "'Impact', 'Arial Black', sans-serif", fontWeight: 400, secondsSize: 'same',
      faceColor: '#ffffff', rimColor: '#000000', rimWidth: 10, tickColor: '#000000', numberColor: '#000000',
      hourHandColor: '#000000', minuteHandColor: '#000000', secondHandColor: '#ff2d2d', handStyle: 'classic',
    },
    royal: {
      background: 'solid', bgColor: '#14213d', bgOpacity: 0.96, textColor: '#e5c07b', secondaryColor: '#c9ada7',
      accentColor: '#e5c07b', shadow: 'soft', borderWidth: 2, borderColor: '#e5c07b', borderOpacity: 0.75, radius: 6,
      fontFamily: "'Times New Roman', serif", fontWeight: 600, letterSpacing: 2,
      faceColor: '#14213d', rimColor: '#e5c07b', rimWidth: 5, tickColor: '#e5c07b', numberColor: '#e5c07b',
      hourHandColor: '#e5c07b', minuteHandColor: '#e5c07b', secondHandColor: '#c9ada7', handStyle: 'classic',
    },
    outline: {
      background: 'transparent', textColor: '#ffffff', secondaryColor: '#e6e6e6', accentColor: '#ffffff',
      shadow: 'soft', borderWidth: 2, borderColor: '#ffffff', borderOpacity: 0.9, radius: 18, fontWeight: 300,
      faceColor: '#000000', faceOpacity: 0, rimColor: '#ffffff', rimWidth: 2, tickColor: '#ffffff', numberColor: '#ffffff',
      hourHandColor: '#ffffff', minuteHandColor: '#ffffff', secondHandColor: '#ffffff', handStyle: 'thin',
    },
    chroma: {
      background: 'chroma', chromaColor: '#00ff00', radius: 0, textColor: '#ffffff', secondaryColor: '#ffffff',
      accentColor: '#ffffff', shadow: 'outline', outlineColor: '#000000', borderWidth: 0, fontWeight: 800,
      faceColor: '#111111', faceOpacity: 1, rimColor: '#ffffff', tickColor: '#ffffff', numberColor: '#ffffff',
      hourHandColor: '#ffffff', minuteHandColor: '#ffffff', secondHandColor: '#ff3b3b',
    },
  };

  /** New themes only define the basics; dial colours are derived so analog clocks match. */
  function withDial(t) {
    const face = t.background === 'transparent' ? '#000000' : (t.background === 'gradient' ? t.bgColor2 : t.bgColor);
    return Object.assign({
      faceColor: face, faceOpacity: t.background === 'transparent' ? 0.25 : 1, rimColor: t.accentColor,
      tickColor: t.secondaryColor, numberColor: t.textColor, hourHandColor: t.textColor,
      minuteHandColor: t.textColor, secondHandColor: t.accentColor,
    }, t);
  }
  const MORE_THEMES = {
    hotpink: { background: 'solid', bgColor: '#0d0221', bgOpacity: 0.92, textColor: '#ff6ad5', secondaryColor: '#c774e8', accentColor: '#ff2a6d', shadow: 'glow', borderWidth: 1, borderColor: '#ff6ad5', borderOpacity: 0.55, radius: 16, fontFamily: "'Bahnschrift', 'Segoe UI', sans-serif", fontWeight: 600 },
    amber: { background: 'solid', bgColor: '#0a0700', bgOpacity: 0.95, textColor: '#ffb000', secondaryColor: '#b37a00', accentColor: '#ffcc4d', shadow: 'glow', borderWidth: 1, borderColor: '#ffb000', borderOpacity: 0.35, radius: 4, fontFamily: "'Consolas', 'Cascadia Mono', monospace", fontWeight: 400 },
    ink: { background: 'solid', bgColor: '#f5f1e8', bgOpacity: 0.97, textColor: '#1b1b1b', secondaryColor: '#5c5c5c', accentColor: '#c1272d', shadow: 'none', borderWidth: 0, radius: 2, fontFamily: "'Yu Mincho', 'MS Mincho', 'Georgia', serif", fontWeight: 600, letterSpacing: 1 },
    frost: { background: 'gradient', bgColor: '#e0f2fe', bgColor2: '#bae6fd', gradientAngle: 160, bgOpacity: 0.92, textColor: '#0c4a6e', secondaryColor: '#3b82a6', accentColor: '#0284c7', shadow: 'none', borderWidth: 1, borderColor: '#ffffff', borderOpacity: 0.9, radius: 22, fontWeight: 600 },
    forest: { background: 'solid', bgColor: '#1b2e1f', bgOpacity: 0.95, textColor: '#e9f5db', secondaryColor: '#a3b18a', accentColor: '#ffb703', shadow: 'soft', borderWidth: 0, radius: 18, fontWeight: 500 },
    noir: { background: 'solid', bgColor: '#0b0b0b', bgOpacity: 0.96, textColor: '#f2f2f2', secondaryColor: '#7a7a7a', accentColor: '#ffffff', shadow: 'none', borderWidth: 0, radius: 0, fontFamily: "'Times New Roman', serif", fontWeight: 400, italic: true, letterSpacing: 3 },
    candy: { background: 'solid', bgColor: '#ff5fa2', bgOpacity: 1, textColor: '#ffffff', secondaryColor: '#ffe3ef', accentColor: '#fff35c', shadow: 'none', borderWidth: 4, borderColor: '#ffffff', borderOpacity: 1, radius: 40, fontFamily: "'Comic Sans MS', 'Segoe UI', sans-serif", fontWeight: 700 },
    arcade: { background: 'solid', bgColor: '#1a1a2e', bgOpacity: 0.96, textColor: '#f9f871', secondaryColor: '#ff6f91', accentColor: '#00c9a7', shadow: 'none', borderWidth: 3, borderColor: '#ff6f91', borderOpacity: 1, radius: 4, fontFamily: "'Consolas', 'Cascadia Mono', monospace", fontWeight: 700 },
    terracotta: { background: 'solid', bgColor: '#e07a5f', bgOpacity: 0.97, textColor: '#fff8f0', secondaryColor: '#3d405b', accentColor: '#f2cc8f', shadow: 'none', borderWidth: 0, radius: 18, fontWeight: 700 },
    clean: { background: 'solid', bgColor: '#ffffff', bgOpacity: 0.94, textColor: '#111827', secondaryColor: '#6b7280', accentColor: '#2563eb', shadow: 'none', borderWidth: 1, borderColor: '#000000', borderOpacity: 0.08, radius: 14, fontWeight: 500 },
    carbon: { background: 'gradient', bgColor: '#1c1c1c', bgColor2: '#2e2e2e', gradientAngle: 180, bgOpacity: 0.96, textColor: '#e5e5e5', secondaryColor: '#9a9a9a', accentColor: '#ff6b00', shadow: 'none', borderWidth: 1, borderColor: '#ff6b00', borderOpacity: 0.4, radius: 10, fontFamily: "'Bahnschrift', 'Segoe UI', sans-serif", fontWeight: 700, letterSpacing: 1 },
    galaxy: { background: 'gradient', bgColor: '#0f0c29', bgColor2: '#302b63', gradientAngle: 135, bgOpacity: 0.94, textColor: '#ffffff', secondaryColor: '#c4b5fd', accentColor: '#f9a8ff', shadow: 'glow', borderWidth: 0, radius: 24, fontWeight: 300 },
    sticker: { background: 'solid', bgColor: '#ffffff', bgOpacity: 1, textColor: '#111111', secondaryColor: '#444444', accentColor: '#ff4f4f', shadow: 'none', borderWidth: 4, borderColor: '#111111', borderOpacity: 1, radius: 20, fontFamily: "'Arial Black', 'Arial', sans-serif", fontWeight: 900 },
  };
  for (const [k, v] of Object.entries(MORE_THEMES)) THEMES[k] = withDial(v);
  // keep "Green screen" last in the list
  { const ch = THEMES.chroma; delete THEMES.chroma; THEMES.chroma = ch; }

  const FONTS = [
    { label: 'Segoe UI', value: "'Segoe UI Variable Display', 'Segoe UI', 'Leelawadee UI', sans-serif" },
    { label: 'Bahnschrift', value: "'Bahnschrift', 'Segoe UI', sans-serif" },
    { label: 'Consolas (mono)', value: "'Consolas', 'Cascadia Mono', monospace" },
    { label: 'Cascadia Code', value: "'Cascadia Code', 'Consolas', monospace" },
    { label: 'Georgia (serif)', value: "'Georgia', 'Leelawadee UI', serif" },
    { label: 'Times New Roman', value: "'Times New Roman', serif" },
    { label: 'Arial', value: "'Arial', sans-serif" },
    { label: 'Arial Black', value: "'Arial Black', 'Arial', sans-serif" },
    { label: 'Impact', value: "'Impact', 'Arial Black', sans-serif" },
    { label: 'Tahoma', value: "'Tahoma', sans-serif" },
    { label: 'Leelawadee UI (ไทย)', value: "'Leelawadee UI', 'Leelawadee', sans-serif" },
    { label: 'Courier New', value: "'Courier New', monospace" },
    { label: 'Trebuchet MS', value: "'Trebuchet MS', sans-serif" },
    { label: 'Comic Sans MS', value: "'Comic Sans MS', cursive" },
  ];

  // ------------------------------------------------------ timer/alarm logic
  function countdownRemaining(clock, now) {
    const s = clock.state || {};
    if (s.running) return Math.max(0, s.endAt - now);
    if (s.remaining != null) return Math.max(0, s.remaining);
    return clock.options.duration;
  }

  function stopwatchElapsed(clock, now) {
    const s = clock.state || {};
    return (s.elapsed || 0) + (s.running ? now - s.startAt : 0);
  }

  const MAX_DURATION = 99 * 3600e3 + 59 * 60e3 + 59e3; // concept: max 99 hours

  /** Returns a patch {state, options?} for a user action. Pure – runs in main. */
  function applyAction(clock, action, arg, now = Date.now()) {
    const s = clock.state || {};
    const o = clock.options || {};
    if (clock.type === 'countdown') {
      const rem = countdownRemaining(clock, now);
      switch (action) {
        case 'start':
          if (s.running) return null;
          return { state: { running: true, endAt: now + (rem > 0 ? rem : o.duration), remaining: null, finished: false, ringing: false } };
        case 'pause':
          if (!s.running) return null;
          return { state: { running: false, remaining: rem } };
        case 'toggle':
          return applyAction(clock, s.running ? 'pause' : 'start', arg, now);
        case 'reset':
          return { state: { running: false, endAt: 0, remaining: null, finished: false, ringing: false } };
        case 'setDuration': {
          const d = Math.min(MAX_DURATION, Math.max(1000, Number(arg) || 0));
          return { options: { duration: d }, state: { running: false, endAt: 0, remaining: null, finished: false, ringing: false } };
        }
        case 'startWith': {
          const d = Math.min(MAX_DURATION, Math.max(1000, Number(arg) || 0));
          return { options: { duration: d }, state: { running: true, endAt: now + d, remaining: null, finished: false, ringing: false } };
        }
        case 'add': {
          const add = Number(arg) || 0;
          if (s.running) return { state: { endAt: Math.min(s.endAt + add, now + MAX_DURATION) } };
          return { state: { remaining: Math.min(MAX_DURATION, Math.max(0, rem + add)), finished: false } };
        }
        case 'stopRing':
          return { state: { ringing: false } };
        default: return null;
      }
    }
    if (clock.type === 'stopwatch') {
      const el = stopwatchElapsed(clock, now);
      switch (action) {
        case 'start': if (s.running) return null; return { state: { running: true, startAt: now } };
        case 'pause': if (!s.running) return null; return { state: { running: false, elapsed: el, startAt: 0 } };
        case 'toggle': return applyAction(clock, s.running ? 'pause' : 'start', arg, now);
        case 'lap': {
          if (el <= 0) return null;
          const laps = (s.laps || []).slice();
          const prev = laps.length ? laps[0].total : 0;
          laps.unshift({ n: laps.length + 1, total: el, split: el - prev, at: now });
          return { state: { laps: laps.slice(0, 999) } };
        }
        case 'reset': return { state: { running: false, startAt: 0, elapsed: 0, laps: [] } };
        default: return null;
      }
    }
    if (clock.type === 'alarm') {
      switch (action) {
        case 'stopRing': return { state: { ringing: false, snoozeUntil: 0, ringingLabel: '' } };
        case 'snooze':
          return { state: { ringing: false, snoozeUntil: now + (o.snoozeMinutes || 5) * 60e3 } };
        default: return null;
      }
    }
    return null;
  }

  /** Next upcoming alarm {at(ms), alarm} in local time, or null. */
  function nextAlarm(clock, now = Date.now()) {
    const list = (clock.options.alarms || []).filter((a) => a.enabled && /^\d{1,2}:\d{2}$/.test(a.time));
    let best = null;
    for (const a of list) {
      const [hh, mm] = a.time.split(':').map(Number);
      for (let add = 0; add < 8; add++) {
        const d = new Date(now);
        d.setDate(d.getDate() + add);
        d.setHours(hh, mm, 0, 0);
        if (d.getTime() <= now) continue;
        if (a.days && a.days.length && !a.days.includes(d.getDay())) continue;
        if (!best || d.getTime() < best.at) best = { at: d.getTime(), alarm: a };
        break;
      }
    }
    if (clock.state && clock.state.snoozeUntil > now && (!best || clock.state.snoozeUntil < best.at)) {
      best = { at: clock.state.snoozeUntil, alarm: { label: 'Snooze', time: '' }, snooze: true };
    }
    return best;
  }

  // ------------------------------------------------------------- styling
  function backgroundCss(st) {
    switch (st.background) {
      case 'transparent': return 'transparent';
      case 'chroma': return st.chromaColor || '#00ff00';
      case 'gradient':
        return `linear-gradient(${st.gradientAngle || 135}deg, ${hexToRgba(st.bgColor, st.bgOpacity)}, ${hexToRgba(st.bgColor2, st.bgOpacity)})`;
      default: return hexToRgba(st.bgColor, st.bgOpacity);
    }
  }

  function textShadowCss(st) {
    switch (st.shadow) {
      case 'soft': return '0 2px 10px rgba(0,0,0,.45)';
      case 'glow': return `0 0 6px ${hexToRgba(st.accentColor, 0.9)}, 0 0 18px ${hexToRgba(st.accentColor, 0.55)}`;
      case 'outline': {
        const c = st.outlineColor || '#000';
        return `-2px -2px 0 ${c}, 2px -2px 0 ${c}, -2px 2px 0 ${c}, 2px 2px 0 ${c}, 0 3px 8px rgba(0,0,0,.6)`;
      }
      default: return 'none';
    }
  }

  function applyStyle(face, st) {
    const s = face.style;
    s.setProperty('--cm-font', st.fontFamily);
    s.setProperty('--cm-weight', st.fontWeight);
    s.setProperty('--cm-italic', st.italic ? 'italic' : 'normal');
    s.setProperty('--cm-text', st.textColor);
    s.setProperty('--cm-secondary', st.secondaryColor);
    s.setProperty('--cm-accent', st.accentColor);
    s.setProperty('--cm-bg', backgroundCss(st));
    s.setProperty('--cm-radius', (st.background === 'chroma' ? 0 : st.radius) + 'px');
    s.setProperty('--cm-pad', st.padding + 'px');
    s.setProperty('--cm-border', st.borderWidth > 0 && st.background !== 'chroma'
      ? `${st.borderWidth}px solid ${hexToRgba(st.borderColor, st.borderOpacity)}` : '0 solid transparent');
    s.setProperty('--cm-shadow', textShadowCss(st));
    s.setProperty('--cm-spacing', (st.letterSpacing || 0) + 'px');
    s.setProperty('--cm-sec-f', st.secondsSize === 'same' ? 1 : 0.5);
    if (typeof document !== 'undefined') s.setProperty('--cm-dw', digitWidthEm(st).toFixed(4) + 'em');
  }

  // ------------------------------------------------------------ DOM utils
  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(tag, attrs) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  function setText(e, t) { if (e && e.textContent !== t) e.textContent = t; }
  /**
   * Render a time string ("12:34", ":05", ".21"). The colon gets its own span (coloured
   * per clock type, can blink). With fixed digits every digit sits in a box as wide as
   * the font's widest digit, so the clock never changes size when the numbers change.
   */
  function setTime(e, text, colonHidden, fixed) {
    const key = text + (colonHidden ? '|h' : '') + (fixed ? '|f' : '');
    if (e._k === key) return;
    e._k = key;
    e.textContent = '';
    let run = '';
    const flush = () => { if (run) { e.append(document.createTextNode(run)); run = ''; } };
    for (const ch of text) {
      if (ch === ':') { flush(); e.append(h('span', 'cm-colon' + (colonHidden ? ' cm-colon-off' : ''), ':')); }
      else if (fixed && ch >= '0' && ch <= '9') { flush(); e.append(h('span', 'cm-d', ch)); }
      else run += ch;
    }
    flush();
  }

  /** Widest digit of a font, in em (measured once per font with a canvas). */
  const _digitCache = new Map();
  function digitWidthEm(st) {
    const font = `${st.italic ? 'italic ' : ''}${st.fontWeight || 400} 100px ${st.fontFamily}`;
    if (_digitCache.has(font)) return _digitCache.get(font);
    let w = 0.62;
    try {
      const c = document.createElement('canvas').getContext('2d');
      c.font = font;
      w = Math.max(...'0123456789'.split('').map((d) => c.measureText(d).width)) / 100 || 0.62;
    } catch (_) { /* keep default */ }
    _digitCache.set(font, w);
    return w;
  }

  function makeControls(face, ctx, buttons) {
    if (!ctx.interactive) return null;
    // 'below' = own row under the face (crop-friendly) · 'inside' = overlay on the face, shown on hover
    const inside = ctx._controlsInside;
    const host = inside ? face : (ctx._ctrlHost || face);
    const bar = h('div', 'cm-controls ' + (inside ? 'cm-inside' : 'cm-below'));
    const row = h('div', 'cm-btn-row');
    for (const b of buttons) {
      const btn = h('button', 'cm-btn' + (b.primary ? ' cm-primary' : '') + (b.hidden ? ' cm-ghost' : ''), b.icon);
      btn.title = b.title || '';
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => { e.stopPropagation(); if (!b.hidden) ctx.onAction && ctx.onAction(b.action, b.arg); });
      row.appendChild(btn);
    }
    bar.appendChild(row);
    host.appendChild(bar);
    return bar;
  }
  function addChipRow(bar, ctx, presets, hidden) {
    const chips = h('div', 'cm-chips' + (hidden ? ' cm-ghost' : ''));
    for (const p of presets) {
      const c = h('button', 'cm-chip', p >= 3600e3 ? (p / 3600e3) + 'h' : p >= 60e3 ? (p / 60e3) + 'm' : (p / 1e3) + 's');
      c.addEventListener('pointerdown', (e) => e.stopPropagation());
      c.addEventListener('click', (e) => { e.stopPropagation(); if (!hidden) ctx.onAction('startWith', p); });
      chips.append(c);
    }
    bar.append(chips);
  }

  const ICON = { play: '▶', pause: '❚❚', reset: '↺', lap: '⚑', stop: '■', snooze: 'Zz' };

  // ------------------------------------------------------------ renderers
  const RENDERERS = {};

  RENDERERS.digital = function (face, clock, ctx) {
    const o = clock.options;
    const fx = clock.style.fixedDigits !== false;
    const label = h('div', 'cm-label');
    const row = h('div', 'cm-time-row');
    const hm = h('span', 'cm-time');
    const sec = h('span', 'cm-sec');
    const ampm = h('span', 'cm-ampm');
    const date = h('div', 'cm-date');
    row.append(hm, sec, ampm);
    face.append(label, row, date);
    label.hidden = !(o.label || o.showZone);
    sec.hidden = !o.showSeconds;
    ampm.hidden = !o.hour12;
    date.hidden = !o.showDate;
    return {
      tick(now) {
        const p = getParts(now, o.timeZone);
        const t = formatClockTime(p, o);
        const blinkOff = !!(o.blinkColon && p.second % 2);
        setTime(hm, t.hm, blinkOff, fx);
        if (o.showSeconds) setTime(sec, ':' + t.s, blinkOff, fx); else setText(sec, '');
        setText(ampm, t.ampm);
        setText(label, [o.label, o.showZone ? zoneCity(o.timeZone) : ''].filter(Boolean).join(' · '));
        if (o.showDate) setText(date, formatDate(now, o.timeZone, o.dateFormat));
        return date.textContent.length + '|' + t.hm.length;
      },
    };
  };

  RENDERERS.date = function (face, clock) {
    const o = clock.options;
    const label = h('div', 'cm-label');
    label.hidden = !o.label;
    face.append(label);
    if (o.layout === 'stacked') {
      const wd = h('div', 'cm-date-wd');
      const big = h('div', 'cm-date-big');
      const my = h('div', 'cm-date-my');
      face.append(wd, big, my);
      return {
        tick(now) {
          const df = o.dateFormat || {};
          const lang = df.locale || 'en';
          const p = getParts(now, o.timeZone);
          setText(label, o.label || '');
          setText(wd, intlName(lang, 'weekdayLong', now, o.timeZone));
          setText(big, String(p.day));
          const mName = intlName(lang, df.month === 'short' ? 'monthShort' : 'monthLong', now, o.timeZone);
          setText(my, `${mName} ${p.year + (df.buddhistYear ? 543 : 0)}`);
          return wd.textContent.length + '|' + my.textContent.length;
        },
      };
    }
    const line = h('div', 'cm-date-line');
    const wdEl = h('span', 'cm-date-wdl');
    const rest = h('span');
    line.append(wdEl, rest);
    face.append(line);
    return {
      tick(now) {
        const df = Object.assign({}, DEFAULT_DATE_FORMAT, o.dateFormat || {});
        const lang = df.locale || 'en';
        setText(label, o.label || '');
        if (df.weekday === 'short' || df.weekday === 'long') {
          const cjk = ['th', 'ja', 'zh', 'ko'].includes(lang);
          setText(wdEl, intlName(lang, df.weekday === 'short' ? 'weekdayShort' : 'weekdayLong', now, o.timeZone) + (cjk ? ' ' : ', '));
        } else setText(wdEl, '');
        setText(rest, formatDate(now, o.timeZone, Object.assign({}, df, { weekday: 'none' })));
        return String(line.textContent.length);
      },
    };
  };

  RENDERERS.analog = function (face, clock) {
    const o = clock.options;
    const st = clock.style;
    const S = svg('svg', { viewBox: '-110 -110 220 220', class: 'cm-analog' });
    S.append(svg('circle', {
      cx: 0, cy: 0, r: 104, fill: hexToRgba(st.faceColor, st.faceOpacity),
      stroke: st.rimColor, 'stroke-width': st.rimWidth,
    }));
    if (o.ticks !== 'none') {
      for (let i = 0; i < 60; i++) {
        const isHour = i % 5 === 0;
        if (!isHour && o.ticks === 'hours') continue;
        const a = (i / 60) * Math.PI * 2;
        const r1 = 98 - st.rimWidth / 2;
        const r2 = r1 - (isHour ? 10 : 4);
        S.append(svg('line', {
          x1: Math.sin(a) * r1, y1: -Math.cos(a) * r1, x2: Math.sin(a) * r2, y2: -Math.cos(a) * r2,
          stroke: st.tickColor, 'stroke-width': isHour ? 3 : 1.2, 'stroke-linecap': 'round',
          opacity: isHour ? 1 : 0.6,
        }));
      }
    }
    if (o.numbers && o.numbers !== 'none') {
      const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
      const quarters = o.numbers === 'quarters';
      for (let i = 0; i < 12; i++) {
        if (quarters && i % 3) continue;
        const a = (i / 12) * Math.PI * 2;
        const r = o.ticks === 'none' ? 86 : 74;
        const tx = svg('text', {
          x: Math.sin(a) * r, y: -Math.cos(a) * r, 'text-anchor': 'middle', 'dominant-baseline': 'central',
          fill: st.numberColor, 'font-size': o.numbers === 'roman' ? 14 : 17, class: 'cm-num',
        });
        tx.textContent = o.numbers === 'roman' ? roman[i] : String(i === 0 ? 12 : i);
        S.append(tx);
      }
    }
    const sub1 = svg('text', { x: 0, y: -36, 'text-anchor': 'middle', class: 'cm-an-label', fill: st.secondaryColor, 'font-size': 11 });
    const sub2 = svg('text', { x: 0, y: 44, 'text-anchor': 'middle', class: 'cm-an-digital', fill: st.textColor, 'font-size': 15 });
    const sub3 = svg('text', { x: 0, y: 60, 'text-anchor': 'middle', class: 'cm-an-date', fill: st.secondaryColor, 'font-size': 10 });
    S.append(sub1, sub2, sub3);

    const W = { rounded: [7, 5, 2], classic: [5, 3.5, 1.4], thin: [3, 2, 1] }[st.handStyle] || [7, 5, 2];
    const cap = st.handStyle === 'classic' ? 'butt' : 'round';
    const hourH = svg('line', { x1: 0, y1: 12, x2: 0, y2: -52, stroke: st.hourHandColor, 'stroke-width': W[0], 'stroke-linecap': cap });
    const minH = svg('line', { x1: 0, y1: 14, x2: 0, y2: -78, stroke: st.minuteHandColor, 'stroke-width': W[1], 'stroke-linecap': cap });
    const secG = svg('g', {});
    secG.append(svg('line', { x1: 0, y1: 20, x2: 0, y2: -88, stroke: st.secondHandColor, 'stroke-width': W[2], 'stroke-linecap': 'round' }));
    secG.append(svg('circle', { cx: 0, cy: 0, r: 4.5, fill: st.secondHandColor }));
    S.append(hourH, minH);
    if (o.showSeconds) S.append(secG);
    S.append(svg('circle', { cx: 0, cy: 0, r: 2, fill: o.showSeconds ? '#fff' : st.hourHandColor }));
    face.append(S);
    const df = o.dateFormat;
    return {
      smooth: !!(o.showSeconds && o.smoothSeconds),
      tick(now) {
        const p = getParts(now, o.timeZone);
        const sec = p.second + (o.smoothSeconds ? p.ms / 1000 : 0);
        const min = p.minute + sec / 60;
        const hr = (p.hour % 12) + min / 60;
        hourH.setAttribute('transform', `rotate(${hr * 30})`);
        minH.setAttribute('transform', `rotate(${min * 6})`);
        secG.setAttribute('transform', `rotate(${(o.smoothSeconds ? sec : p.second) * 6})`);
        setText(sub1, [o.label, o.showZone ? zoneCity(o.timeZone) : ''].filter(Boolean).join(' · '));
        setText(sub2, o.showDigital ? formatClockTime(p, { hour12: false }).hm : '');
        setText(sub3, o.showDate ? formatDate(now, o.timeZone, df) : '');
        return 'a';
      },
    };
  };

  RENDERERS.world = function (face, clock) {
    const o = clock.options;
    const fx = clock.style.fixedDigits !== false;
    const label = h('div', 'cm-label', o.label || '');
    label.hidden = !o.label;
    const list = h('div', 'cm-world ' + (o.layout === 'row' ? 'cm-world-row' : 'cm-world-col'));
    face.append(label, list);
    const rows = (o.zones || []).map((z) => {
      const r = h('div', 'cm-wz');
      const name = h('div', 'cm-wz-name', z.label || zoneCity(z.timeZone));
      const t = h('div', 'cm-wz-time');
      const off = h('div', 'cm-wz-off');
      off.hidden = !o.showOffset;
      r.append(name, t, off);
      list.append(r);
      return { z, t, off };
    });
    return {
      tick(now) {
        const local = getParts(now, 'local');
        const localOff = tzOffsetMinutes(now, 'local');
        let key = '';
        for (const r of rows) {
          const p = getParts(now, r.z.timeZone);
          const t = formatClockTime(p, o);
          setTime(r.t, t.hm + (o.showSeconds ? ':' + t.s : '') + (o.hour12 ? ' ' + t.ampm : ''), false, fx);
          if (o.showOffset) {
            const diff = (tzOffsetMinutes(now, r.z.timeZone) - localOff) / 60;
            const dayDiff = Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(local.year, local.month - 1, local.day);
            const dd = dayDiff > 0 ? ' · +1d' : dayDiff < 0 ? ' · −1d' : '';
            const ds = diff === 0 ? '±0h' : (diff > 0 ? '+' : '−') + Math.abs(diff) + 'h';
            setText(r.off, ds + dd);
          }
          key += r.t.textContent.length + r.off.textContent.length;
        }
        return key;
      },
    };
  };

  RENDERERS.countdown = function (face, clock, ctx) {
    const o = clock.options;
    const fx = clock.style.fixedDigits !== false;
    const s = clock.state;
    const label = h('div', 'cm-label', o.label || '');
    label.hidden = !o.label;
    const row = h('div', 'cm-time-row');
    const main = h('span', 'cm-time');
    const ms = h('span', 'cm-sec');
    ms.hidden = !o.showMs;
    row.append(main, ms);
    const bar = h('div', 'cm-progress');
    const fill = h('div', 'cm-progress-fill');
    bar.append(fill);
    bar.style.background = hexToRgba(clock.style.secondaryColor, 0.3);
    bar.hidden = !o.showProgress;
    face.append(label, row, bar);
    if (s.ringing || s.finished) face.classList.add('cm-done');
    if (s.ringing) face.classList.add('cm-ringing');

    if (ctx.interactive && !ctx.hideControls) {
      const btns = s.ringing
        ? [{ icon: ICON.stop + ' ' + ctx.t('stop'), action: 'stopRing', primary: true }]
        : [{ icon: s.running ? ICON.pause : ICON.play, action: 'toggle', primary: true, title: s.running ? ctx.t('pause') : ctx.t('start') }];
      btns.push({ icon: ICON.reset, action: 'reset', title: ctx.t('reset') }, { icon: '+1m', action: 'add', arg: 60000, title: '+1 min' });
      const bar = makeControls(face, ctx, btns);
      // Easy Select Time (concept): quick presets – kept in place (invisible) while running
      // (inside-the-face mode stays one compact row, so the time remains visible on hover)
      if (bar && !ctx._controlsInside && (o.presets || []).length) addChipRow(bar, ctx, o.presets.slice(0, 7), s.running || s.ringing);
    }
    return {
      smooth: !!o.showMs,
      tick(now) {
        const rem = countdownRemaining(clock, now);
        // round up so 4.2 s shows 00:05 while running (feels right for timers)
        const shown = o.showMs ? rem : Math.ceil(rem / 1000) * 1000;
        const d = formatDuration(shown, { showMs: o.showMs, forceHours: o.duration >= 3600e3 });
        setTime(main, d.main, false, fx);
        if (o.showMs) setTime(ms, '.' + d.ms, false, fx); else setText(ms, '');
        fill.style.width = (o.duration ? Math.min(100, (rem / o.duration) * 100) : 0) + '%';
        return d.main.length + '';
      },
    };
  };

  RENDERERS.stopwatch = function (face, clock, ctx) {
    const o = clock.options;
    const fx = clock.style.fixedDigits !== false;
    const s = clock.state;
    const label = h('div', 'cm-label', o.label || '');
    label.hidden = !o.label;
    const row = h('div', 'cm-time-row');
    const main = h('span', 'cm-time');
    const ms = h('span', 'cm-sec');
    ms.hidden = !o.showMs;
    row.append(main, ms);
    face.append(label, row);
    let lapsBox = null;
    if (o.showLaps && o.maxLaps > 0) {
      lapsBox = h('div', 'cm-laps');
      const laps = s.laps || [];
      for (let i = 0; i < o.maxLaps; i++) {
        const lap = laps[i];
        const r = h('div', 'cm-lap' + (lap ? '' : ' cm-empty'));
        const n = h('span', 'cm-lap-n', lap ? '#' + lap.n : '#–');
        const sp = h('span', 'cm-lap-split', lap ? '+' + fmtSw(lap.split, o) : '');
        const tt = h('span', 'cm-lap-total', lap ? fmtSw(lap.total, o) : '');
        r.append(n, sp, tt);
        lapsBox.append(r);
      }
      face.append(lapsBox);
    }
    if (ctx.interactive && !ctx.hideControls) {
      const el = stopwatchElapsed(clock, Date.now());
      makeControls(face, ctx, [
        { icon: s.running ? ICON.pause : ICON.play, action: 'toggle', primary: true, title: s.running ? ctx.t('pause') : ctx.t('start') },
        s.running ? { icon: ICON.lap, action: 'lap', title: ctx.t('lap') }
          : { icon: ICON.reset, action: 'reset', title: ctx.t('reset'), hidden: !(el > 0 || (s.laps || []).length) },
      ]);
    }
    return {
      smooth: !!(o.showMs && s.running),
      tick(now) {
        const el = stopwatchElapsed(clock, now);
        const d = formatDuration(el, { showMs: o.showMs });
        setTime(main, d.main, false, fx);
        if (o.showMs) setTime(ms, '.' + d.ms, false, fx); else setText(ms, '');
        return d.main.length + '';
      },
    };
  };
  function fmtSw(ms, o) { const d = formatDuration(ms, { showMs: o.showMs }); return d.main + (o.showMs ? '.' + d.ms : ''); }

  RENDERERS.alarm = function (face, clock, ctx) {
    const o = clock.options;
    const fx = clock.style.fixedDigits !== false;
    const s = clock.state;
    const label = h('div', 'cm-label');
    const row = h('div', 'cm-time-row');
    const hm = h('span', 'cm-time');
    const sec = h('span', 'cm-sec');
    const ampm = h('span', 'cm-ampm');
    sec.hidden = !o.showSeconds;
    ampm.hidden = !o.hour12;
    row.append(hm, sec, ampm);
    const next = h('div', 'cm-next');
    next.hidden = !o.showNext && !s.ringing;
    face.append(label, row, next);
    if (s.ringing) face.classList.add('cm-ringing');
    if (ctx.interactive && !ctx.hideControls) {
      makeControls(face, ctx, [
        { icon: ICON.stop + ' ' + ctx.t('stop'), action: 'stopRing', primary: true, hidden: !s.ringing },
        { icon: ICON.snooze + ' ' + (o.snoozeMinutes || 5) + 'm', action: 'snooze', hidden: !s.ringing },
      ]);
    }
    return {
      tick(now) {
        const p = getParts(now, 'local');
        const t = formatClockTime(p, o);
        setTime(hm, t.hm, false, fx);
        if (o.showSeconds) setTime(sec, ':' + t.s, false, fx); else setText(sec, '');
        setText(ampm, t.ampm);
        setText(label, s.ringing ? '⏰ ' + (s.ringingLabel || o.label || ctx.t('alarm')) : (o.label || ''));
        label.hidden = !label.textContent;
        if (!s.ringing && o.showNext) {
          const n = nextAlarm(clock, now);
          if (n) {
            const d = new Date(n.at);
            const tt = formatClockTime({ hour: d.getHours(), minute: d.getMinutes(), second: 0 }, o);
            const day = intlName(ctx.lang || 'en', 'weekdayShort', n.at, 'local');
            setText(next, `⏰ ${day} ${tt.hm}${o.hour12 ? ' ' + tt.ampm : ''}${n.alarm.label ? ' · ' + n.alarm.label : ''}`);
          } else setText(next, '⏰ ' + (ctx.t ? ctx.t('noAlarm') : '—'));
        }
        return next.textContent.length + '|' + label.textContent.length;
      },
    };
  };

  // Small live clock icon (outline face + hands) used next to digital time.
  function clockIconSvg(st, withSeconds) {
    const S = svg('svg', { viewBox: '-12 -12 24 24', class: 'cm-clock-icon' });
    S.append(svg('circle', { cx: 0, cy: 0, r: 10.6, fill: 'none', stroke: st.textColor, 'stroke-width': 1.7 }));
    const hh = svg('line', { x1: 0, y1: 0, x2: 0, y2: -5.4, stroke: st.textColor, 'stroke-width': 1.9, 'stroke-linecap': 'round' });
    const mm = svg('line', { x1: 0, y1: 0, x2: 0, y2: -8, stroke: st.textColor, 'stroke-width': 1.6, 'stroke-linecap': 'round' });
    const ss = svg('line', { x1: 0, y1: 1.8, x2: 0, y2: -8.6, stroke: st.accentColor, 'stroke-width': 0.9, 'stroke-linecap': 'round' });
    S.append(hh, mm);
    if (withSeconds) S.append(ss);
    S.append(svg('circle', { cx: 0, cy: 0, r: 1.1, fill: withSeconds ? st.accentColor : st.textColor }));
    return {
      el: S,
      set(p) {
        const sec = p.second;
        const min = p.minute + sec / 60;
        hh.setAttribute('transform', `rotate(${((p.hour % 12) + min / 60) * 30})`);
        mm.setAttribute('transform', `rotate(${min * 6})`);
        ss.setAttribute('transform', `rotate(${sec * 6})`);
      },
    };
  }

  const DIRS = ['up', 'down', 'left', 'right'];
  const VEC = {
    up: ['0, 100%', '0, -100%'], down: ['0, -100%', '0, 100%'],
    left: ['100%, 0', '-100%, 0'], right: ['-100%, 0', '100%, 0'],
  };

  function swapSlides(a, b, o) {
    const ms = Math.max(50, Number(o.transitionMs) || 600);
    for (const e of [a, b]) e.getAnimations().forEach((x) => x.cancel());
    b.classList.add('cm-on');
    if (o.transition === 'cut' || !a.animate) { a.classList.remove('cm-on'); return; }
    const ease = 'cubic-bezier(.22,.8,.24,1)';
    let inK; let outK;
    if (o.transition === 'fade') {
      inK = [{ opacity: 0 }, { opacity: 1 }];
      outK = [{ opacity: 1 }, { opacity: 0 }];
    } else {
      const dir = o.direction === 'random' ? DIRS[Math.floor(Math.random() * 4)] : (VEC[o.direction] ? o.direction : 'up');
      const v = VEC[dir];
      inK = [{ transform: `translate(${v[0]})`, opacity: 0 }, { transform: 'translate(0, 0)', opacity: 1 }];
      outK = [{ transform: 'translate(0, 0)', opacity: 1 }, { transform: `translate(${v[1]})`, opacity: 0 }];
    }
    b.animate(inK, { duration: ms, easing: ease });
    const out = a.animate(outK, { duration: ms, easing: ease, fill: 'forwards' });
    out.onfinish = () => { a.classList.remove('cm-on'); out.cancel(); };
  }

  RENDERERS.ticker = function (face, clock, ctx) {
    const o = clock.options;
    const fx = clock.style.fixedDigits !== false;
    const st = clock.style;
    const top = h('div', 'cm-ticker-top');
    let icon = null;
    if (o.showClockIcon) { icon = clockIconSvg(st, o.iconSeconds); top.append(icon.el); }
    const hm = h('span', 'cm-time');
    const sec = h('span', 'cm-sec');
    const ampm = h('span', 'cm-ampm');
    sec.hidden = !o.showSeconds;
    ampm.hidden = !o.hour12;
    const row = h('div', 'cm-time-row');
    row.append(hm, sec, ampm);
    top.append(row);
    face.append(top);

    const slides = (o.slides || []).filter((x) => x && x.enabled !== false);
    const box = h('div', 'cm-ticker cm-align-' + (o.align || 'center'));
    box.style.fontSize = Math.round(72 * (Number(o.tickerSize) || 0.42)) + 'px';
    box.hidden = !slides.length;
    face.append(box);

    const dateEls = [];
    const els = slides.map((sl, i) => {
      const e = h('div', 'cm-slide' + (i === 0 ? ' cm-on' : ''));
      if (sl.kind === 'social') {
        const cp = (ctx.customPlatforms || []).find((x) => x.id === sl.platform);
        const p = cp || PLATFORMS[sl.platform] || PLATFORMS.custom;
        const ico = h('span', 'cm-slide-icon');
        const iconFile = (sl.platform === 'custom' && sl.icon) ? sl.icon
          : cp ? cp.icon : (ctx.platformIcons && ctx.platformIcons[sl.platform]);
        if (iconFile) {
          const img = h('img');
          img.src = assetUrl(iconFile);
          img.addEventListener('load', () => face.dispatchEvent(new Event('cm-refit')));
          ico.append(img);
        } else ico.innerHTML = platformBadgeSvg(cp ? 'custom' : sl.platform);
        let txt = sl.text || '';
        if (o.autoAt && p.prefix && txt && !txt.startsWith(p.prefix)) txt = p.prefix + txt;
        e.append(ico, h('span', 'cm-slide-text', txt));
      } else if (sl.kind === 'image') {
        if (sl.file) {
          const img = h('img', 'cm-slide-img');
          img.src = assetUrl(sl.file);
          img.style.height = (Number(sl.height) || 1.4) + 'em';
          img.addEventListener('load', () => face.dispatchEvent(new Event('cm-refit')));
          e.append(img);
        }
        if (sl.text) e.append(h('span', 'cm-slide-text', sl.text));
      } else if (sl.kind === 'date') {
        const d = h('span', 'cm-slide-text');
        dateEls.push(d);
        e.append(d);
      } else {
        if (sl.label) e.append(h('span', 'cm-slide-label', sl.label));
        e.append(h('span', 'cm-slide-text', sl.text || ''));
      }
      box.append(e);
      return e;
    });

    let idx = 0;
    let to = null;
    const dur = (i) => Math.max(0.5, Number(slides[i] && slides[i].duration) || Number(o.interval) || 4) * 1000;
    function advance() {
      if (els.length < 2) return;
      let n = (idx + 1) % els.length;
      if (o.shuffle) { do { n = Math.floor(Math.random() * els.length); } while (n === idx); }
      swapSlides(els[idx], els[n], o);
      idx = n;
      to = setTimeout(advance, dur(idx));
    }
    if (els.length > 1) to = setTimeout(advance, dur(0));

    return {
      tick(now) {
        const p = getParts(now, o.timeZone);
        const t = formatClockTime(p, o);
        const blinkOff = !!(o.blinkColon && p.second % 2);
        setTime(hm, t.hm, blinkOff, fx);
        if (o.showSeconds) setTime(sec, ':' + t.s, blinkOff, fx); else setText(sec, '');
        setText(ampm, t.ampm);
        if (icon) icon.set(p);
        let k = t.hm.length + '';
        if (dateEls.length) {
          const ds = formatDate(now, o.timeZone, o.dateFormat);
          for (const d of dateEls) setText(d, ds);
          k += '|' + ds.length;
        }
        return k;
      },
      destroy() { clearTimeout(to); },
    };
  };

  // ------------------------------------------------------------ the view
  /**
   * Mount a clock into `container`. The clock face is laid out at its natural
   * size, then CSS-zoomed to fit the container (crisp text at any size).
   * ctx: { interactive, hideControls, lang, t(key), onAction(action,arg), onNaturalSize(w,h) }
   */
  function createView(container, clock, ctx = {}) {
    ctx = Object.assign({ interactive: false, lang: 'en', t: (k) => k, onAction: () => {} }, ctx);
    const root = h('div', 'cm-root');
    const stack = h('div', 'cm-stack');
    const face = h('div', 'cm-face');
    const ctrl = h('div', 'cm-ctrl-host');
    stack.append(face, ctrl);
    root.append(stack);
    container.append(root);
    let cur = clone(clock);
    let impl = null;
    let lastShape = '';
    let lastStructure = '';
    let timer = null;
    let destroyed = false;

    function structureKey(c) {
      return JSON.stringify([c.type, c.options, c.style, c.state, c.window && c.window.controlsPosition, ctx.hideControls, ctx.lang, ctx.platformIcons, ctx.customPlatforms]);
    }

    function build() {
      if (impl && impl.destroy) impl.destroy();
      face.innerHTML = '';
      ctrl.innerHTML = '';
      face.className = 'cm-face cm-type-' + cur.type + (cur.style.background === 'transparent' ? ' cm-no-bg' : '');
      applyStyle(face, cur.style);
      applyStyle(stack, cur.style);
      ctx._ctrlHost = ctrl;
      ctx._controlsInside = !!(cur.window && cur.window.controlsPosition === 'inside');
      impl = (RENDERERS[cur.type] || RENDERERS.digital)(face, cur, ctx);
      ctrl.hidden = !ctrl.childElementCount;
      lastShape = '';
      tick();
      fit();
      schedule();
    }

    function fit() {
      if (destroyed) return;
      stack.style.zoom = 1;
      const w = stack.offsetWidth;
      const hh = stack.offsetHeight;
      const cw = root.clientWidth;
      const ch = root.clientHeight;
      if (!w || !hh || !cw || !ch) return;
      const scale = Math.max(0.05, Math.min(cw / w, ch / hh));
      stack.style.zoom = scale;
      if (ctx.onNaturalSize) ctx.onNaturalSize(w, hh);
    }

    function tick() {
      if (!impl || destroyed) return;
      const shape = impl.tick(Date.now());
      if (shape !== lastShape) { lastShape = shape; if (lastShape !== '') fit(); }
    }

    function schedule() {
      clearInterval(timer);
      timer = setInterval(tick, impl && impl.smooth ? 33 : 200);
    }

    face.addEventListener('cm-refit', () => fit());
    const ro = new ResizeObserver(() => fit());
    ro.observe(root);

    lastStructure = structureKey(cur);
    build();

    return {
      root, face,
      update(next) {
        cur = clone(next);
        const k = structureKey(cur);
        if (k !== lastStructure) { lastStructure = k; build(); }
      },
      setContext(patch) { Object.assign(ctx, patch); lastStructure = ''; this.update(cur); },
      refit: fit,
      destroy() { destroyed = true; clearInterval(timer); if (impl && impl.destroy) impl.destroy(); ro.disconnect(); root.remove(); },
    };
  }

  const ClockCore = {
    pad, clone, uid, hexToRgba, getParts, tzOffsetMinutes, listTimeZones, zoneCity, intlName,
    formatDate, formatDuration, formatClockTime, countdownRemaining, stopwatchElapsed, nextAlarm,
    applyAction, makeClock, defaultState, createView, applyStyle, backgroundCss,
    DEFAULT_STYLE, DEFAULT_DATE_FORMAT, TYPE_DEFAULTS, TYPE_ORDER, THEMES, FONTS, LOCALES, LANG_NAMES,
    MAX_DURATION, PLATFORMS, PLATFORM_GROUPS, platformBadgeSvg, assetUrl,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = ClockCore;
  else global.ClockCore = ClockCore;
})(typeof window !== 'undefined' ? window : globalThis);
