'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (cb) => {
  const fn = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('api', {
  // state
  getState: () => ipcRenderer.invoke('app:getState'),
  getClock: (id) => ipcRenderer.invoke('clock:get', id),
  onStoreChanged: on('store:changed'),
  onClockUpdated: on('clock:updated'),
  onSettingsChanged: on('settings:changed'),
  onNavigate: on('ui:navigate'),
  onHighlight: on('widget:highlight'),

  // clocks
  createClock: (type, preset) => ipcRenderer.invoke('clock:create', type, preset),
  updateClock: (id, patch) => ipcRenderer.invoke('clock:update', id, patch),
  removeClock: (id) => ipcRenderer.invoke('clock:remove', id),
  duplicateClock: (id) => ipcRenderer.invoke('clock:duplicate', id),
  clockAction: (id, action, arg) => ipcRenderer.invoke('clock:action', id, action, arg),
  reorderClocks: (ids) => ipcRenderer.invoke('clock:reorder', ids),
  focusClock: (id) => ipcRenderer.invoke('clock:focus', id),
  allWidgets: (action) => ipcRenderer.invoke('widgets:all', action),

  // settings & presets
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  savePreset: (clockId, name) => ipcRenderer.invoke('preset:save', clockId, name),
  removePreset: (id) => ipcRenderer.invoke('preset:remove', id),
  exportPreset: (id) => ipcRenderer.invoke('preset:export', id),
  importPreset: () => ipcRenderer.invoke('preset:import'),
  quit: () => ipcRenderer.invoke('app:quit'),
  importImage: () => ipcRenderer.invoke('asset:import'),
  exportHtml: (id) => ipcRenderer.invoke('clock:exportHtml', id),
  showFile: (file) => ipcRenderer.invoke('app:showFile', file),
  listFonts: (force) => ipcRenderer.invoke('fonts:list', !!force),
  importIconPack: () => ipcRenderer.invoke('asset:importIconPack'),
  cleanupImages: () => ipcRenderer.invoke('asset:cleanup'),
  openDataFolder: () => ipcRenderer.invoke('app:openDataFolder'),

  // widget window helpers
  widget: {
    move: (x, y) => ipcRenderer.send('widget:move', x, y),
    moveEnd: () => ipcRenderer.send('widget:moveEnd'),
    resize: (w, h, done) => ipcRenderer.send('widget:resize', w, h, !!done),
    menu: () => ipcRenderer.send('widget:menu'),
    edit: () => ipcRenderer.send('widget:edit'),
  },
});
