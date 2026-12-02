'use strict';
/**
 * Where ClockMixer keeps its data (settings JSON + uploaded images).
 *
 *  - Microsoft Store (MSIX):  %APPDATA%\ClockMixer          (install folder is read-only)
 *  - Portable build (.exe):   <folder of the portable exe>\ClockMixerData
 *  - Installed / unpacked:    <folder of ClockMixer.exe>\ClockMixerData  (if writable)
 *  - Development (npm start): <project>\ClockMixerData
 *
 * Everything for the free/portable edition therefore travels with the program
 * folder: copy the folder to another PC and clocks + images come along.
 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DATA_FOLDER = 'ClockMixerData';
let cached = null;

function writable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-test');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch (_) {
    return false;
  }
}

function edition() {
  if (process.windowsStore) return 'store';
  if (process.env.PORTABLE_EXECUTABLE_DIR) return 'portable';
  if (app.isPackaged) return 'installed';
  return 'dev';
}

function dataDir() {
  if (cached) return cached;
  const ed = edition();
  let dir;
  if (ed === 'store') dir = app.getPath('userData');
  else if (ed === 'portable') dir = path.join(process.env.PORTABLE_EXECUTABLE_DIR, DATA_FOLDER);
  else if (ed === 'installed') dir = path.join(path.dirname(process.execPath), DATA_FOLDER);
  else dir = path.join(app.getAppPath(), DATA_FOLDER);
  if (!writable(dir)) dir = app.getPath('userData');
  cached = dir;
  return dir;
}

function assetsDir() {
  const d = path.join(dataDir(), 'images');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Resolve an asset file name safely (no path traversal). */
function assetPath(name) {
  const base = path.basename(String(name || ''));
  if (!base || base.startsWith('.')) return null;
  return path.join(assetsDir(), base);
}

module.exports = { dataDir, assetsDir, assetPath, edition };
