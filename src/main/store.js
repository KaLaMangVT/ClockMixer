'use strict';
/**
 * Tiny JSON store (no third-party libraries -> nothing extra to certify for the Store).
 * Data lives in <dataDir>/clockmixer.json – see paths.js for where that is per edition.
 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { dataDir } = require('./paths');

const FILE_NAME = 'clockmixer.json';
const STORE_VERSION = 1;

function defaultData() {
  return {
    version: STORE_VERSION,
    settings: {
      language: 'en',          // 'en' | 'th'
      languageChosen: false,   // true once the user picks a language in Settings
      theme: 'dark',           // manager window theme
      startHidden: false,      // start in tray only
      launchAtStartup: false,  // (non-Store builds only)
      closeToTray: true,
      defaultStyle: null,      // "Default All Clock" – design applied to new clocks
      platformIcons: {},       // platform -> uploaded image file name (official logos)
      customPlatforms: [],     // [{id:'cp_xxx', name, prefix, icon}] – user-defined platforms
    },
    clocks: [],
    customPresets: [],         // [Custom Preset] from the concept
    lastOpenedClockId: null,   // "Last Clock Call"
  };
}

class Store {
  constructor() {
    this.file = path.join(dataDir(), FILE_NAME);
    // one-time migration from the old location (AppData) to the program data folder
    const legacy = path.join(app.getPath('userData'), FILE_NAME);
    if (!fs.existsSync(this.file) && legacy !== this.file && fs.existsSync(legacy)) {
      try { fs.copyFileSync(legacy, this.file); } catch (_) { /* ignore */ }
    }
    this.data = defaultData();
    this._timer = null;
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        const base = defaultData();
        this.data = {
          ...base,
          ...raw,
          settings: { ...base.settings, ...(raw.settings || {}) },
          clocks: Array.isArray(raw.clocks) ? raw.clocks : [],
          customPresets: Array.isArray(raw.customPresets) ? raw.customPresets : [],
        };
        // Tipme was replaced by SociaBuzz
        const swap = (o) => { for (const sl of (o && o.options && o.options.slides) || []) if (sl.platform === 'tipme') sl.platform = 'sociabuzz'; };
        this.data.clocks.forEach(swap);
        this.data.customPresets.forEach(swap);
        const pi = this.data.settings.platformIcons || {};
        if (pi.tipme && !pi.sociabuzz) pi.sociabuzz = pi.tipme;
        delete pi.tipme;
        // English is the default; keep another language only if the user chose it.
        if (!this.data.settings.languageChosen) this.data.settings.language = 'en';
      }
    } catch (err) {
      // Corrupt file: keep a backup and start fresh rather than crash.
      try { fs.copyFileSync(this.file, this.file + '.broken-' + Date.now()); } catch (_) { /* ignore */ }
      this.data = defaultData();
    }
  }

  /** Debounced write – many small edits (sliders, dragging) become one disk write. */
  save(immediate = false) {
    clearTimeout(this._timer);
    const write = () => {
      try {
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        const tmp = this.file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
        fs.renameSync(tmp, this.file);
      } catch (err) {
        console.error('[store] save failed', err);
      }
    };
    if (immediate) write(); else this._timer = setTimeout(write, 400);
  }

  getClock(id) { return this.data.clocks.find((c) => c.id === id) || null; }
}

/** Recursive merge for plain objects; arrays and primitives are replaced. */
function deepMerge(target, patch) {
  if (!patch || typeof patch !== 'object') return target;
  for (const key of Object.keys(patch)) {
    const val = patch[key];
    if (val && typeof val === 'object' && !Array.isArray(val) &&
        target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) {
      deepMerge(target[key], val);
    } else {
      target[key] = val;
    }
  }
  return target;
}

module.exports = { Store, deepMerge };
