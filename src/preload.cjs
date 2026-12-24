const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('invoke', (name, ...args) => ipcRenderer.invoke(name, ...args));
contextBridge.exposeInMainWorld('listen', (name, listener) => ipcRenderer.on(name, (_, payload) => listener(payload)));