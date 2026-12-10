// Most między stroną a procesem głównym. Strona widzi tylko window.api.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadSave: () => ipcRenderer.invoke('save:load'),
  writeSave: data => ipcRenderer.invoke('save:write', data),
  setFullscreen: on => ipcRenderer.invoke('window:fullscreen', on),
  onFullscreen: cb => ipcRenderer.on('fullscreen', (_e, on) => cb(on)),
  quit: () => ipcRenderer.invoke('app:quit'),
  version: () => ipcRenderer.invoke('app:version'),
  onUpdate: cb => ipcRenderer.on('update', (_e, info) => cb(info)),
  updateStatus: () => ipcRenderer.invoke('update:status'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
});
