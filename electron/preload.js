const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('assistantBridge', {
  toggleWindow: () => ipcRenderer.invoke('window:toggle'),
  restart: () => ipcRenderer.invoke('assistant:restart'),
});
