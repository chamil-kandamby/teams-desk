'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('callIndicator', {
  onTick: (callback) => ipcRenderer.on('call-indicator:tick', (_event, text) => callback(text)),
  onStatus: (callback) => ipcRenderer.on('call-indicator:status', (_event, status) => callback(status)),
  toggleMic: () => ipcRenderer.send('call-indicator:toggle-mic'),
  toggleCamera: () => ipcRenderer.send('call-indicator:toggle-camera'),
});
