'use strict';
/**
 * Lists installed font families by reading the font files themselves (the OpenType
 * "name" table). Covers .ttf / .otf (incl. PostScript-outline OTF) / .ttc / .otc,
 * system fonts AND fonts installed only for the current user – no PowerShell needed.
 * Only a few KB of each file are read, so even thousands of fonts load quickly.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const EXT = new Set(['.ttf', '.otf', '.ttc', '.otc']);

function fontDirs() {
  const home = os.homedir();
  if (process.platform === 'win32') {
    const win = process.env.WINDIR || 'C:\\Windows';
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return [path.join(win, 'Fonts'), path.join(local, 'Microsoft', 'Windows', 'Fonts')];
  }
  if (process.platform === 'darwin') {
    return ['/System/Library/Fonts', '/Library/Fonts', path.join(home, 'Library', 'Fonts')];
  }
  return ['/usr/share/fonts', '/usr/local/share/fonts', path.join(home, '.fonts'), path.join(home, '.local', 'share', 'fonts')];
}

async function walk(dir, depth, out) {
  let entries;
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (_) { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth < 5) await walk(p, depth + 1, out); } else if (EXT.has(path.extname(e.name).toLowerCase())) out.push(p);
  }
}

async function readAt(fh, pos, len) {
  const buf = Buffer.alloc(len);
  const { bytesRead } = await fh.read(buf, 0, len, pos);
  return buf.subarray(0, bytesRead);
}

function decode(buf, platformID, encodingID) {
  if (platformID === 0 || platformID === 3) {
    // UTF-16BE
    const sw = Buffer.alloc(buf.length - (buf.length % 2));
    for (let i = 0; i + 1 < buf.length; i += 2) { sw[i] = buf[i + 1]; sw[i + 1] = buf[i]; }
    return sw.toString('utf16le');
  }
  if (platformID === 1 && encodingID === 0) return buf.toString('latin1');
  return '';
}

/** Family name of one font face starting at `offset` (offset > 0 inside collections). */
async function faceFamily(fh, offset) {
  const head = await readAt(fh, offset, 12);
  if (head.length < 12) return null;
  const numTables = head.readUInt16BE(4);
  if (!numTables || numTables > 200) return null;
  const dir = await readAt(fh, offset + 12, numTables * 16);
  let nameOff = -1;
  let nameLen = 0;
  for (let i = 0; i + 16 <= dir.length; i += 16) {
    if (dir.toString('latin1', i, i + 4) === 'name') { nameOff = dir.readUInt32BE(i + 8); nameLen = dir.readUInt32BE(i + 12); break; }
  }
  if (nameOff < 0) return null;
  const t = await readAt(fh, nameOff, Math.min(nameLen, 256 * 1024));
  if (t.length < 6) return null;
  const count = t.readUInt16BE(2);
  const strOff = t.readUInt16BE(4);
  const best = {}; // nameID -> {score, text}
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12;
    if (r + 12 > t.length) break;
    const platformID = t.readUInt16BE(r);
    const encodingID = t.readUInt16BE(r + 2);
    const languageID = t.readUInt16BE(r + 4);
    const nameID = t.readUInt16BE(r + 6);
    if (nameID !== 1 && nameID !== 16) continue;
    const len = t.readUInt16BE(r + 8);
    const off = t.readUInt16BE(r + 10);
    const s = strOff + off;
    if (s + len > t.length) continue;
    const text = decode(t.subarray(s, s + len), platformID, encodingID).replace(/\0/g, '').trim();
    if (!text) continue;
    // prefer Windows/English names, then any Windows name, then Mac/Unicode
    const score = (platformID === 3 ? 4 : platformID === 0 ? 2 : 1) + (languageID === 0x409 || languageID === 0 ? 4 : 0);
    if (!best[nameID] || score > best[nameID].score) best[nameID] = { score, text };
  }
  // Typographic family (16) groups weights under one name, like browsers do; else legacy family (1).
  return (best[16] || best[1] || {}).text || null;
}

async function fileFamilies(file) {
  let fh;
  try {
    fh = await fs.promises.open(file, 'r');
    const head = await readAt(fh, 0, 12);
    if (head.length < 12) return [];
    if (head.toString('latin1', 0, 4) === 'ttcf') {
      const n = Math.min(head.readUInt32BE(8), 64);
      const offs = await readAt(fh, 12, n * 4);
      const out = [];
      for (let i = 0; i + 4 <= offs.length; i += 4) { const f = await faceFamily(fh, offs.readUInt32BE(i)); if (f) out.push(f); }
      return out;
    }
    const f = await faceFamily(fh, 0);
    return f ? [f] : [];
  } catch (_) {
    return [];
  } finally {
    if (fh) await fh.close().catch(() => {});
  }
}

let cache = null;
async function listFonts(force) {
  if (cache && !force) return cache;
  const files = [];
  for (const d of fontDirs()) await walk(d, 0, files);
  const names = new Set();
  // read in small batches – fast, without opening thousands of files at once
  for (let i = 0; i < files.length; i += 32) {
    const res = await Promise.all(files.slice(i, i + 32).map(fileFamilies));
    for (const list of res) for (const n of list) if (!n.startsWith('.')) names.add(n);
  }
  cache = [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  return cache;
}

module.exports = { listFonts };
