const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('invoke', (name, ...args) => ipcRenderer.invoke(name, ...args));