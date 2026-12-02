'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const {
  app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, screen, dialog, Notification, shell, protocol, net,
} = require('electron');
const paths = require('./paths');
const { Store, deepMerge } = require('./store');
const Core = require('../renderer/shared/clock-core');
const T = require('./i18n-main');

// Keep widgets rendering while covered/minimised so OBS "Window Capture" never freezes.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const APP_ID = 'com.clockmixer.app';
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];

// cmasset://img/<file> serves images from the program's data folder to every window.
protocol.registerSchemesAsPrivileged([
  { scheme: 'cmasset', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
const ROOT = path.join(__dirname, '..');
const ASSETS = path.join(ROOT, 'assets');
const PRELOAD = path.join(ROOT, 'preload', 'preload.js');

let store;
let managerWin = null;
let tray = null;
const widgets = new Map(); // clockId -> BrowserWindow
let quitting = false;

const t = (key) => T(store ? store.data.settings.language : 'en', key);

// ------------------------------------------------------------------ boot
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showManager());
  app.whenReady().then(boot);
}

function boot() {
  app.setAppUserModelId(APP_ID);
  Menu.setApplicationMenu(null);
  protocol.handle('cmasset', (req) => {
    const name = decodeURIComponent(new URL(req.url).pathname.replace(/^\/+/, ''));
    const file = paths.assetPath(name);
    if (!file || !fs.existsSync(file)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  store = new Store();

  // First run: give the user something on screen.
  if (!store.data.clocks.length) {
    const c = Core.makeClock('digital', { name: 'Clock 1' });
    placeNewClock(c);
    store.data.clocks.push(c);
    store.save();
  }

  createTray();
  for (const c of store.data.clocks) if (c.visible) openWidget(c);

  const startedAtLogin = process.argv.includes('--hidden') ||
    (app.getLoginItemSettings && app.getLoginItemSettings().wasOpenedAtLogin);
  if (!(store.data.settings.startHidden || startedAtLogin)) showManager();
  else createManager(false);

  setInterval(schedulerTick, 250);
  setInterval(() => reassertTopmost(false), 2000);
  const { powerMonitor } = require('electron');
  for (const ev of ['resume', 'unlock-screen']) powerMonitor.on(ev, () => setTimeout(reapplyAllWindows, 800));
  screen.on('display-metrics-changed', () => setTimeout(() => reassertTopmost(true), 300));
  screen.on('display-added', () => setTimeout(() => reassertTopmost(true), 300));
  screen.on('display-removed', () => store.data.clocks.forEach(ensureOnScreen));
}

app.on('window-all-closed', () => { /* tray app: stay alive */ });
app.on('before-quit', () => { quitting = true; if (store) store.save(true); });

// ------------------------------------------------------------ manager window
function createManager(show) {
  if (managerWin && !managerWin.isDestroyed()) return managerWin;
  managerWin = new BrowserWindow({
    width: 1240, height: 800, minWidth: 980, minHeight: 640, show: false,
    title: 'ClockMixer', backgroundColor: '#0f0e17',
    icon: path.join(ASSETS, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: false, // keeps alarm sound playing while hidden in tray
    },
  });
  managerWin.loadFile(path.join(ROOT, 'renderer', 'manager', 'index.html'));
  if (show) managerWin.once('ready-to-show', () => managerWin.show());
  managerWin.on('close', (e) => {
    if (!quitting && store.data.settings.closeToTray) { e.preventDefault(); managerWin.hide(); }
  });
  managerWin.on('closed', () => {
    managerWin = null;
    if (!store.data.settings.closeToTray && !quitting) app.quit();
  });
  managerWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  return managerWin;
}

function showManager(view) {
  const w = createManager(true);
  if (w.webContents.isLoading()) {
    w.once('ready-to-show', () => { w.show(); if (view) w.webContents.send('ui:navigate', view); });
  } else {
    if (w.isMinimized()) w.restore();
    w.show(); w.focus();
    if (view) w.webContents.send('ui:navigate', view);
  }
}

// ------------------------------------------------------------ widget windows
function placeNewClock(clock) {
  const wa = screen.getPrimaryDisplay().workArea;
  const n = store.data.clocks.filter((c) => c.visible).length;
  clock.bounds.x = Math.round(wa.x + wa.width - clock.bounds.width - 40 - (n % 6) * 30);
  clock.bounds.y = Math.round(wa.y + 40 + (n % 6) * 30);
}

function ensureOnScreen(clock) {
  const b = clock.bounds;
  if (b.x == null || b.y == null) { placeNewClock(clock); return; }
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x + b.width > a.x + 20 && b.x < a.x + a.width - 20 && b.y + 10 > a.y && b.y < a.y + a.height - 20;
  });
  if (!visible) {
    placeNewClock(clock);
    const w = widgets.get(clock.id);
    if (w) w.setBounds(clock.bounds);
  }
}

function openWidget(clock) {
  if (widgets.has(clock.id)) return widgets.get(clock.id);
  ensureOnScreen(clock);
  const b = clock.bounds;
  const win = new BrowserWindow({
    x: b.x, y: b.y, width: Math.round(b.width), height: Math.round(b.height),
    minWidth: 40, minHeight: 24,
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    resizable: false, // resized via our own grip – resizable transparent windows are unreliable on Windows
    maximizable: false, fullscreenable: false, minimizable: false,
    skipTaskbar: !clock.window.showInTaskbar,
    alwaysOnTop: !!clock.window.alwaysOnTop,
    title: widgetTitle(clock),
    icon: path.join(ASSETS, 'icon.png'),
    show: false,
    webPreferences: {
      preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.clockId = clock.id;
  win.loadFile(path.join(ROOT, 'renderer', 'widget', 'widget.html'), { query: { id: clock.id } });
  win.once('ready-to-show', () => { win.showInactive(); applyWindowOptions(win, clock); });
  win.on('page-title-updated', (e) => e.preventDefault());
  win.on('moved', () => saveBounds(win));
  win.on('closed', () => widgets.delete(clock.id));
  // Windows shows the system menu when right-clicking non-client areas; show ours instead.
  win.on('system-context-menu', (e) => { e.preventDefault(); showWidgetMenu(win); });
  widgets.set(clock.id, win);
  return win;
}

function widgetTitle(clock) {
  return `ClockMixer – ${clock.name || t('type_' + clock.type)}`;
}

function applyWindowOptions(win, clock) {
  if (!win || win.isDestroyed()) return;
  const w = clock.window;
  // Taskbar first: on Windows changing it can reset the window's z-order flags.
  const skip = !w.showInTaskbar;
  if (win._skipTaskbar !== skip) { win.setSkipTaskbar(skip); win._skipTaskbar = skip; }
  win.setAlwaysOnTop(!!w.alwaysOnTop, 'screen-saver');
  if (w.alwaysOnTop) win.moveTop();
  win.setIgnoreMouseEvents(!!w.locked, { forward: true });
  win.setOpacity(Math.min(1, Math.max(0.1, Number(w.opacity) || 1)));
  win.setTitle(widgetTitle(clock));
}

/**
 * Windows can silently drop the "topmost" flag (display sleep, fullscreen apps,
 * Explorer restart, taskbar changes). Re-assert it for widgets that want it.
 */
function reassertTopmost(force) {
  for (const [id, win] of widgets) {
    if (!win || win.isDestroyed() || !win.isVisible()) continue;
    const c = store.getClock(id);
    if (!c || !c.window.alwaysOnTop) continue;
    if (force || !win.isAlwaysOnTop()) { win.setAlwaysOnTop(true, 'screen-saver'); win.moveTop(); }
  }
}
function reapplyAllWindows() {
  for (const [id, win] of widgets) { const c = store.getClock(id); if (c) applyWindowOptions(win, c); }
}

function closeWidget(id) {
  const w = widgets.get(id);
  if (w && !w.isDestroyed()) w.destroy();
  widgets.delete(id);
}

function saveBounds(win) {
  const clock = store.getClock(win.clockId);
  if (!clock) return;
  const b = win.getBounds();
  clock.bounds = { x: b.x, y: b.y, width: b.width, height: b.height };
  store.save();
  sendToManager('clock:updated', clock);
}

// ------------------------------------------------------------ broadcasting
function sendToManager(ch, payload) {
  if (managerWin && !managerWin.isDestroyed()) managerWin.webContents.send(ch, payload);
}
function sendToWidget(id, ch, payload) {
  const w = widgets.get(id);
  if (w && !w.isDestroyed()) w.webContents.send(ch, payload);
}
function broadcastClock(clock) {
  sendToManager('clock:updated', clock);
  sendToWidget(clock.id, 'clock:updated', clock);
}
function broadcastAll() {
  sendToManager('store:changed', publicState());
  for (const [, w] of widgets) if (!w.isDestroyed()) w.webContents.send('settings:changed', store.data.settings);
  refreshTrayMenu();
}
function publicState() {
  return {
    data: store.data,
    env: {
      version: app.getVersion(),
      isStore: !!process.windowsStore,
      edition: paths.edition(),
      platform: process.platform,
      userData: paths.dataDir(),
    },
  };
}

// ------------------------------------------------------------ clock ops
function updateClock(id, patch, { silentWidget = false } = {}) {
  const clock = store.getClock(id);
  if (!clock || !patch) return null;
  const prevVisible = clock.visible;
  const prevType = clock.type;

  // Arrays inside options (zones, alarms, presets) are replaced, not merged.
  deepMerge(clock, patch);
  if (patch.type && patch.type !== prevType) {
    clock.state = Core.defaultState(clock.type);
    clock.options = Object.assign(Core.clone(Core.TYPE_DEFAULTS[clock.type].options), patch.options || {});
  }
  store.save();

  const win = widgets.get(id);
  if (patch.visible !== undefined && patch.visible !== prevVisible) {
    if (clock.visible) openWidget(clock); else closeWidget(id);
  }
  if (win && !win.isDestroyed()) {
    if (patch.window || patch.name !== undefined) applyWindowOptions(win, clock);
    if (patch.bounds) {
      const cur = win.getBounds();
      const nb = {
        x: Math.round(clock.bounds.x ?? cur.x), y: Math.round(clock.bounds.y ?? cur.y),
        width: Math.max(40, Math.round(clock.bounds.width)), height: Math.max(24, Math.round(clock.bounds.height)),
      };
      win.setBounds(nb);
    }
  }
  if (silentWidget) sendToManager('clock:updated', clock); else broadcastClock(clock);
  if (patch.visible !== undefined || patch.name !== undefined || patch.window) refreshTrayMenu();
  return clock;
}

function createClock(type, preset = {}) {
  const clock = Core.makeClock(type, preset, store.data.settings.defaultStyle);
  if (!clock.name) {
    const same = store.data.clocks.filter((c) => c.type === type).length + 1;
    clock.name = `${t('type_' + type)} ${same}`;
  }
  placeNewClock(clock);
  store.data.clocks.push(clock);
  store.data.lastOpenedClockId = clock.id;
  store.save();
  openWidget(clock);
  broadcastAll();
  return clock;
}

function removeClock(id) {
  closeWidget(id);
  store.data.clocks = store.data.clocks.filter((c) => c.id !== id);
  store.save();
  broadcastAll();
}

function duplicateClock(id) {
  const src = store.getClock(id);
  if (!src) return null;
  const c = Core.clone(src);
  c.id = Core.uid();
  c.name = src.name + ' (2)';
  c.createdAt = Date.now();
  c.state = Core.defaultState(c.type);
  c.bounds.x = (src.bounds.x || 0) + 30;
  c.bounds.y = (src.bounds.y || 0) + 30;
  c.visible = true;
  store.data.clocks.push(c);
  store.save();
  openWidget(c);
  broadcastAll();
  return c;
}

function clockAction(id, action, arg) {
  const clock = store.getClock(id);
  if (!clock) return null;
  const patch = Core.applyAction(clock, action, arg, Date.now());
  if (!patch) return clock;
  return updateClock(id, patch);
}

// ------------------------------------------------------------ scheduler
function schedulerTick() {
  const now = Date.now();
  const d = new Date(now);
  const minuteKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()} ${d.getHours()}:${d.getMinutes()}`;

  for (const clock of store.data.clocks) {
    const s = clock.state || {};
    const o = clock.options || {};

    if (clock.type === 'countdown') {
      if (s.running && now >= s.endAt) {
        if (o.autoRestart) {
          updateClock(clock.id, { state: { running: true, endAt: now + o.duration, finished: false, ringing: o.sound !== 'none', ringingSince: now } });
        } else {
          updateClock(clock.id, { state: { running: false, remaining: 0, finished: true, ringing: o.sound !== 'none', ringingSince: now } });
        }
        notify(clock, o.label || clock.name, t('timerDone'));
      }
      if (s.ringing && o.ringSeconds > 0 && now - (s.ringingSince || now) > o.ringSeconds * 1000) {
        updateClock(clock.id, { state: { ringing: false } });
      }
    }

    if (clock.type === 'alarm') {
      {
        const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        for (const a of o.alarms || []) {
          if (!a.enabled) continue;
          const [ah, am] = String(a.time).split(':').map(Number);
          const norm = `${String(ah).padStart(2, '0')}:${String(am).padStart(2, '0')}`;
          if (norm !== hhmm) continue;
          if (a.days && a.days.length && !a.days.includes(d.getDay())) continue;
          if ((s.fired || {})[a.id] === minuteKey) continue;
          const fired = Object.assign({}, s.fired, { [a.id]: minuteKey });
          const patch = { state: { ringing: true, ringingSince: now, ringingLabel: a.label || '', snoozeUntil: 0, fired } };
          if (!a.days || !a.days.length) {
            // one-shot alarm: switch off after it rings
            patch.options = { alarms: o.alarms.map((x) => (x.id === a.id ? { ...x, enabled: false } : x)) };
          }
          if (o.showOnRing && !clock.visible) patch.visible = true;
          updateClock(clock.id, patch);
          notify(clock, a.label || o.label || t('alarm'), `${t('alarm')} ${norm}`);
        }
      }
      if (s.snoozeUntil && now >= s.snoozeUntil && !s.ringing) {
        updateClock(clock.id, { state: { ringing: true, ringingSince: now, snoozeUntil: 0 } });
        notify(clock, s.ringingLabel || o.label || t('alarm'), t('snoozeOver'));
      }
      if (s.ringing && o.ringSeconds > 0 && now - (s.ringingSince || now) > o.ringSeconds * 1000) {
        updateClock(clock.id, { state: { ringing: false } });
      }
    }
  }
}

function notify(clock, title, body) {
  if (clock.options.notify === false || !Notification.isSupported()) return;
  const n = new Notification({ title: title || 'ClockMixer', body, icon: path.join(ASSETS, 'icon.png'), silent: true });
  n.on('click', () => {
    const w = widgets.get(clock.id);
    if (w) w.show(); else showManager({ page: 'clocks' });
  });
  n.show();
}

// ------------------------------------------------------------ tray
function createTray() {
  const img = nativeImage.createFromPath(path.join(ASSETS, process.platform === 'win32' ? 'tray.ico' : 'tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createFromPath(path.join(ASSETS, 'icon.png')) : img);
  tray.setToolTip('ClockMixer');
  tray.on('click', () => showManager());
  tray.on('double-click', () => showManager());
  refreshTrayMenu();
}

function refreshTrayMenu() {
  if (!tray) return;
  const clocks = store.data.clocks.map((c) => ({
    label: c.name || t('type_' + c.type),
    type: 'checkbox',
    checked: !!c.visible,
    click: (mi) => updateClock(c.id, { visible: mi.checked }),
  }));
  const menu = Menu.buildFromTemplate([
    { label: t('openManager'), click: () => showManager() },
    { label: t('newClock'), click: () => showManager({ page: 'add' }) },
    { type: 'separator' },
    ...(clocks.length ? clocks : [{ label: t('noClocks'), enabled: false }]),
    { type: 'separator' },
    { label: t('showAll'), click: () => setAllVisible(true) },
    { label: t('hideAll'), click: () => setAllVisible(false) },
    { label: t('unlockAll'), click: () => store.data.clocks.forEach((c) => c.window.locked && updateClock(c.id, { window: { locked: false } })) },
    { type: 'separator' },
    { label: t('quit'), click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu);
}

function setAllVisible(v) {
  for (const c of store.data.clocks) if (c.visible !== v) updateClock(c.id, { visible: v });
}

// ------------------------------------------------------------ widget menu
function showWidgetMenu(win) {
  const clock = store.getClock(win.clockId);
  if (!clock) return;
  const id = clock.id;
  const items = [];
  const s = clock.state || {};
  if (clock.type === 'countdown' || clock.type === 'stopwatch') {
    items.push({ label: s.running ? t('pause') : t('start'), click: () => clockAction(id, 'toggle') });
    if (clock.type === 'stopwatch') items.push({ label: t('lap'), enabled: !!s.running, click: () => clockAction(id, 'lap') });
    items.push({ label: t('reset'), click: () => clockAction(id, 'reset') });
    items.push({ type: 'separator' });
  }
  if (s.ringing) {
    items.push({ label: t('stop'), click: () => clockAction(id, 'stopRing') });
    if (clock.type === 'alarm') items.push({ label: t('snooze'), click: () => clockAction(id, 'snooze') });
    items.push({ type: 'separator' });
  }
  items.push(
    { label: t('editDesign'), click: () => showManager({ page: 'edit', id }) },
    { type: 'separator' },
    { label: t('alwaysOnTop'), type: 'checkbox', checked: !!clock.window.alwaysOnTop, click: (mi) => updateClock(id, { window: { alwaysOnTop: mi.checked } }) },
    { label: t('lockClickThrough'), type: 'checkbox', checked: !!clock.window.locked, click: (mi) => updateClock(id, { window: { locked: mi.checked } }) },
    { label: t('showInTaskbar'), type: 'checkbox', checked: !!clock.window.showInTaskbar, click: (mi) => updateClock(id, { window: { showInTaskbar: mi.checked } }) },
    { label: t('hideControls'), type: 'checkbox', checked: !!clock.window.hideControls, click: (mi) => updateClock(id, { window: { hideControls: mi.checked } }) },
    ...(['countdown', 'stopwatch', 'alarm'].includes(clock.type) ? [{
      label: t('controlsPosition'),
      submenu: [['below', t('ctrlBelow')], ['inside', t('ctrlInside')]].map(([v, l]) => ({
        label: l, type: 'radio', checked: (clock.window.controlsPosition || 'below') === v,
        click: () => updateClock(id, { window: { controlsPosition: v } }),
      })),
    }] : []),
    {
      label: t('opacity'),
      submenu: [1, 0.9, 0.75, 0.5, 0.3].map((v) => ({
        label: Math.round(v * 100) + '%', type: 'radio', checked: Math.abs((clock.window.opacity || 1) - v) < 0.01,
        click: () => updateClock(id, { window: { opacity: v } }),
      })),
    },
    {
      label: t('size'),
      submenu: [0.5, 0.75, 1, 1.5, 2].map((f) => ({
        label: Math.round(f * 100) + '%',
        click: () => {
          const d = Core.TYPE_DEFAULTS[clock.type].size;
          const ratio = clock.bounds.height / clock.bounds.width;
          const w = Math.round(d.width * f);
          updateClock(id, { bounds: { width: w, height: Math.round(w * ratio) } });
        },
      })),
    },
    { type: 'separator' },
    { label: t('duplicate'), click: () => duplicateClock(id) },
    { label: t('exportHtml'), click: () => exportClockHtml(id, win) },
    { label: t('hideWidget'), click: () => updateClock(id, { visible: false }) },
    {
      label: t('deleteClock'),
      click: async () => {
        const r = await dialog.showMessageBox(win, {
          type: 'question', buttons: [t('delete'), t('cancel')], defaultId: 1, cancelId: 1,
          message: `${t('confirmDelete')} "${clock.name}"?`,
        });
        if (r.response === 0) removeClock(id);
      },
    },
  );
  Menu.buildFromTemplate(items).popup({ window: win });
}

// ------------------------------------------------------------ IPC
function senderClockId(e) {
  const win = BrowserWindow.fromWebContents(e.sender);
  return win && win.clockId;
}

ipcMain.handle('app:getState', () => publicState());
ipcMain.handle('clock:get', (_e, id) => store.getClock(id));
ipcMain.handle('clock:create', (_e, type, preset) => createClock(type, preset));
ipcMain.handle('clock:update', (_e, id, patch) => updateClock(id, patch));
ipcMain.handle('clock:remove', (_e, id) => { removeClock(id); return true; });
ipcMain.handle('clock:duplicate', (_e, id) => duplicateClock(id));
ipcMain.handle('clock:action', (_e, id, action, arg) => clockAction(id, action, arg));
ipcMain.handle('clock:reorder', (_e, ids) => {
  const map = new Map(store.data.clocks.map((c) => [c.id, c]));
  store.data.clocks = ids.map((i) => map.get(i)).filter(Boolean).concat(store.data.clocks.filter((c) => !ids.includes(c.id)));
  store.save();
  broadcastAll();
  return true;
});
ipcMain.handle('clock:focus', (_e, id) => {
  const c = store.getClock(id);
  if (!c) return;
  if (!c.visible) updateClock(id, { visible: true });
  const w = widgets.get(id);
  if (w) { w.show(); w.flashFrame && w.flashFrame(false); w.webContents.send('widget:highlight'); }
});

ipcMain.handle('settings:update', (_e, patch) => {
  deepMerge(store.data.settings, patch);
  if (patch.defaultStyle === null) store.data.settings.defaultStyle = null;
  if (patch.platformIcons) {
    // allow removing a single override with null
    for (const [k, v] of Object.entries(patch.platformIcons)) if (v == null) delete store.data.settings.platformIcons[k];
  }
  if (patch.launchAtStartup !== undefined && !process.windowsStore) {
    try { app.setLoginItemSettings({ openAtLogin: !!patch.launchAtStartup, args: ['--hidden'] }); } catch (_) { /* ignore */ }
  }
  store.save();
  broadcastAll();
  return store.data.settings;
});

ipcMain.handle('preset:save', (_e, clockId, name) => {
  const c = store.getClock(clockId);
  if (!c) return null;
  const p = { id: Core.uid(), name: name || c.name, type: c.type, options: Core.clone(c.options), style: Core.clone(c.style), size: { width: c.bounds.width, height: c.bounds.height } };
  store.data.customPresets.push(p);
  store.save();
  broadcastAll();
  return p;
});
ipcMain.handle('preset:remove', (_e, id) => {
  store.data.customPresets = store.data.customPresets.filter((p) => p.id !== id);
  store.save();
  broadcastAll();
  return true;
});
function referencedAssets(options) {
  const out = [];
  for (const x of (options && options.slides) || []) {
    if (!x) continue;
    if (x.kind === 'image' && x.file) out.push(x.file);
    if (x.kind === 'social' && x.icon) out.push(x.icon);
  }
  return out;
}
function usedCustomPlatforms(options) {
  const ids = new Set(((options && options.slides) || []).filter((x) => x && x.kind === 'social').map((x) => x.platform));
  return (store.data.settings.customPlatforms || []).filter((p) => ids.has(p.id));
}

function importAssetBuffer(buf, ext) {
  ext = String(ext || 'png').toLowerCase().replace(/^\./, '');
  if (!IMAGE_EXT.includes(ext)) ext = 'png';
  const name = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + '.' + ext;
  const file = paths.assetPath(name);
  if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
  return name;
}

ipcMain.handle('preset:export', async (_e, presetOrClockId) => {
  const c = store.getClock(presetOrClockId) || store.data.customPresets.find((p) => p.id === presetOrClockId);
  if (!c) return false;
  const payload = { clockmixer: 2, name: c.name, type: c.type, options: c.options, style: c.style, size: c.size || { width: c.bounds.width, height: c.bounds.height }, assets: {} };
  // embed images so the preset works on any PC
  payload.platforms = usedCustomPlatforms(c.options);
  for (const name of [...referencedAssets(c.options), ...payload.platforms.map((p) => p.icon).filter(Boolean)]) {
    const f = paths.assetPath(name);
    if (f && fs.existsSync(f)) payload.assets[name] = fs.readFileSync(f).toString('base64');
  }
  const r = await dialog.showSaveDialog(managerWin, {
    defaultPath: `${(c.name || 'clock').replace(/[\\/:*?"<>|]/g, '_')}.clockmixer.json`,
    filters: [{ name: 'ClockMixer preset', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, JSON.stringify(payload, null, 2), 'utf8');
  return true;
});
ipcMain.handle('preset:import', async () => {
  const r = await dialog.showOpenDialog(managerWin, {
    properties: ['openFile', 'multiSelections'], filters: [{ name: 'ClockMixer preset', extensions: ['json'] }],
  });
  if (r.canceled) return 0;
  let n = 0;
  for (const file of r.filePaths) {
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!j || !Core.TYPE_DEFAULTS[j.type]) continue;
      const options = typeof j.options === 'object' ? j.options : {};
      const rename = {};
      for (const [name, b64] of Object.entries(j.assets || {})) {
        rename[name] = importAssetBuffer(Buffer.from(String(b64), 'base64'), path.extname(name));
      }
      for (const sl of options.slides || []) {
        if (sl.kind === 'image' && rename[sl.file]) sl.file = rename[sl.file];
        if (sl.icon && rename[sl.icon]) sl.icon = rename[sl.icon];
      }
      const cps = store.data.settings.customPlatforms = store.data.settings.customPlatforms || [];
      for (const p of Array.isArray(j.platforms) ? j.platforms : []) {
        if (!p || !p.id || cps.some((x) => x.id === p.id)) continue;
        cps.push({ id: String(p.id), name: String(p.name || 'Platform').slice(0, 40), prefix: String(p.prefix || '').slice(0, 6), icon: rename[p.icon] || p.icon || '' });
      }
      store.data.customPresets.push({
        id: Core.uid(), name: String(j.name || path.basename(file)).slice(0, 60), type: j.type,
        options, style: typeof j.style === 'object' ? j.style : {},
        size: j.size && j.size.width ? { width: +j.size.width, height: +j.size.height } : undefined,
      });
      n++;
    } catch (_) { /* skip bad file */ }
  }
  store.save();
  broadcastAll();
  return n;
});

// --- images (stored in <data folder>/images so they travel with the portable app)
ipcMain.handle('asset:import', async () => {
  const r = await dialog.showOpenDialog(managerWin, {
    properties: ['openFile'], filters: [{ name: 'Images', extensions: IMAGE_EXT }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const src = r.filePaths[0];
  const stat = fs.statSync(src);
  if (stat.size > 20 * 1024 * 1024) return { error: 'tooLarge' };
  return { name: importAssetBuffer(fs.readFileSync(src), path.extname(src)) };
});
// Icon pack: a folder of official logos named after platforms (twitch.png, youtube.svg, x.png …)
const ICON_ALIASES = {
  twitter: 'x', 'x-twitter': 'x', yt: 'youtube', fb: 'facebook', 'facebook-gaming': 'facebook', ig: 'instagram',
  afreeca: 'soop', afreecatv: 'soop', 'ko-fi': 'kofi', socialbuzz: 'sociabuzz', 'socia-buzz': 'sociabuzz', nico: 'niconico', mail: 'email', web: 'website', bili: 'bilibili',
};
ipcMain.handle('asset:importIconPack', async () => {
  const r = await dialog.showOpenDialog(managerWin, { properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const dir = r.filePaths[0];
  const matched = [];
  const icons = Object.assign({}, store.data.settings.platformIcons);
  for (const f of fs.readdirSync(dir)) {
    const ext = path.extname(f).slice(1).toLowerCase();
    if (!IMAGE_EXT.includes(ext)) continue;
    let key = path.basename(f, path.extname(f)).toLowerCase().replace(/[\s_]+/g, '-').replace(/-?(logo|icon)$/, '');
    key = ICON_ALIASES[key] || key.replace(/-/g, '');
    if (!Core.PLATFORMS[key]) continue;
    const full = path.join(dir, f);
    if (fs.statSync(full).size > 20 * 1024 * 1024) continue;
    icons[key] = importAssetBuffer(fs.readFileSync(full), ext);
    matched.push(key);
  }
  store.data.settings.platformIcons = icons;
  store.save();
  broadcastAll();
  return matched;
});
ipcMain.handle('asset:cleanup', () => {
  const used = new Set(Object.values(store.data.settings.platformIcons || {}));
  for (const p of store.data.settings.customPlatforms || []) if (p.icon) used.add(p.icon);
  for (const c of [...store.data.clocks, ...store.data.customPresets]) referencedAssets(c.options).forEach((n) => used.add(n));
  let removed = 0;
  for (const f of fs.readdirSync(paths.assetsDir())) {
    if (!used.has(f)) { try { fs.unlinkSync(path.join(paths.assetsDir(), f)); removed++; } catch (_) { /* ignore */ } }
  }
  return removed;
});
// --- export a clock as one self-contained .html file (images embedded as data URLs)
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
function buildClockHtml(clock) {
  const shared = (f) => fs.readFileSync(path.join(ROOT, 'renderer', f), 'utf8');
  const settings = store.data.settings;
  const usedPlatforms = new Set(((clock.options && clock.options.slides) || []).filter((x) => x.kind === 'social').map((x) => x.platform));
  const platformIcons = {};
  for (const [k, v] of Object.entries(settings.platformIcons || {})) if (usedPlatforms.has(k)) platformIcons[k] = v;
  const customPlatforms = (settings.customPlatforms || []).filter((p) => usedPlatforms.has(p.id));
  const names = new Set([...referencedAssets(clock.options), ...Object.values(platformIcons), ...customPlatforms.map((p) => p.icon)].filter(Boolean));
  const assets = {};
  for (const n of names) {
    const f = paths.assetPath(n);
    if (!f || !fs.existsSync(f)) continue;
    const ext = path.extname(n).slice(1).toLowerCase();
    assets[n] = `data:${MIME[ext] || 'application/octet-stream'};base64,${fs.readFileSync(f).toString('base64')}`;
  }
  const exportClock = Core.clone(clock);
  exportClock.state = Core.defaultState(clock.type); // start fresh, keep design + options
  const data = {
    clock: exportClock,
    settings: { language: settings.language, platformIcons, customPlatforms },
    exportedAt: new Date().toISOString(),
    app: 'ClockMixer ' + app.getVersion(),
  };
  const js = (code) => code.replace(/<\/script/gi, '<\\/script');
  const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
  const title = String(clock.name || 'ClockMixer').replace(/[<>&"]/g, '');
  return `<!DOCTYPE html>
<html lang="${settings.language === 'th' ? 'th' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="ClockMixer ${app.getVersion()} – https://github.com/KaLaMangVT/ClockMixer">
<title>${title}</title>
<!--
  Exported from ClockMixer. Open in a browser, or add to OBS as a Browser Source
  (tick "Local file"). Suggested size: ${Math.round(clock.bounds.width)} x ${Math.round(clock.bounds.height)}.
  URL options (OBS: use a URL like file:///C:/path/clock.html?controls=0):
    ?controls=0  hide buttons    ?bg=%23000000  page background    ?sound=0  mute
-->
<style>
html, body { margin: 0; height: 100%; background: transparent; overflow: hidden; user-select: none; }
#stage { position: fixed; inset: 0; }
${shared('shared/clock.css')}
</style>
</head>
<body>
<div id="stage"></div>
<script>window.CM_ASSET_MAP = ${json(assets)}; window.CM_EXPORT = ${json(data)};</script>
<script>${js(shared('shared/i18n.js'))}</script>
<script>${js(shared('shared/clock-core.js'))}</script>
<script>${js(shared('shared/sound.js'))}</script>
<script>${js(shared('export/runtime.js'))}</script>
</body>
</html>
`;
}
async function exportClockHtml(id, parentWin) {
  const c = store.getClock(id);
  if (!c) return false;
  const r = await dialog.showSaveDialog(parentWin || managerWin, {
    defaultPath: `${(c.name || 'clock').replace(/[\\/:*?"<>|]/g, '_')}.html`,
    filters: [{ name: 'HTML', extensions: ['html'] }],
  });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, buildClockHtml(c), 'utf8');
  return r.filePath;
}
ipcMain.handle('clock:exportHtml', (_e, id) => exportClockHtml(id));
ipcMain.handle('app:showFile', (_e, file) => { if (file && fs.existsSync(file)) shell.showItemInFolder(file); });

// --- fonts installed on this PC (system + per-user, read straight from the font files)
const fontsLib = require('./fonts');
ipcMain.handle('fonts:list', (_e, force) => fontsLib.listFonts(!!force).catch(() => []));

ipcMain.handle('app:openDataFolder', () => shell.openPath(paths.dataDir()));

ipcMain.handle('widgets:all', (_e, action) => {
  if (action === 'show') setAllVisible(true);
  if (action === 'hide') setAllVisible(false);
  if (action === 'unlock') store.data.clocks.forEach((c) => c.window.locked && updateClock(c.id, { window: { locked: false } }));
  return true;
});

ipcMain.handle('app:quit', () => { quitting = true; app.quit(); });

// --- widget-only channels (sender identifies the clock)
ipcMain.on('widget:move', (e, x, y) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) win.setPosition(Math.round(x), Math.round(y));
});
ipcMain.on('widget:moveEnd', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) saveBounds(win);
});
ipcMain.on('widget:resize', (e, w, h, done) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win) return;
  const b = win.getBounds();
  win.setBounds({ x: b.x, y: b.y, width: Math.max(40, Math.round(w)), height: Math.max(24, Math.round(h)) });
  if (done) saveBounds(win);
});
ipcMain.on('widget:menu', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) showWidgetMenu(win);
});
ipcMain.on('widget:edit', (e) => {
  const id = senderClockId(e);
  if (id) showManager({ page: 'edit', id });
});
