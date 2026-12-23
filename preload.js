// preload.js — the "messenger" between the window (index.html) and main.js.
//
// The window can only do the things listed here. Each line sends a message
// to main.js, which does the real work and sends the answer back.
// index.html finds these under window.wee (for example wee.save(...)).

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wee', {
  native: true, // tells index.html "you are running as the PC app"

  // notes
  loadAll: () => ipcRenderer.invoke('load-all'),
  save: (key, obj) => ipcRenderer.invoke('save', key, obj),

  // paper files
  putFile: (id, type, bytes) => ipcRenderer.invoke('put-file', id, type, bytes),
  getFile: (id) => ipcRenderer.invoke('get-file', id),
  dropFile: (id) => ipcRenderer.invoke('drop-file', id),

  // article links
  fetch: (url, as) => ipcRenderer.invoke('fetch', url, as),

  // exports and Obsidian
  saveAs: (name, data) => ipcRenderer.invoke('save-as', name, data),
  pickFolder: (title) => ipcRenderer.invoke('pick-folder', title),
  writeVault: (vault, files) => ipcRenderer.invoke('write-vault', vault, files),
  openDataFolder: () => ipcRenderer.invoke('open-data-folder')
});
