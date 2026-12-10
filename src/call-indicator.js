'use strict';

const path = require('path');
const { BrowserWindow, screen, ipcMain } = require('electron');

const DIR = path.join(__dirname, 'call-indicator');
const WIDTH = 150;
const HEIGHT = 56;
const CHANNELS = {
  toggleMic: 'call-indicator:toggle-mic',
  toggleCamera: 'call-indicator:toggle-camera',
};

// A small always-on-top reminder that a call is live, shown only while its
// audio/video would otherwise be out of sight (see windows.js: only the main
// window's call media triggers this — a call already in its own window is
// already visible, so it doesn't need a second reminder).
class CallIndicator {
  constructor({ onToggleMic, onToggleCamera }) {
    this.onToggleMic = onToggleMic;
    this.onToggleCamera = onToggleCamera;
    this.win = null;
    this.startedAt = null;
    this.timer = null;
    this.status = null;
    const fromThisWindow = (event) => this.win && event.sender === this.win.webContents;
    this.handleToggleMic = (event) => { if (fromThisWindow(event)) this.onToggleMic(); };
    this.handleToggleCamera = (event) => { if (fromThisWindow(event)) this.onToggleCamera(); };
  }

  // status: { micOn, cameraOn }. Opens the window on first call, otherwise
  // just refreshes the mic/camera icons.
  update(status) {
    this.status = status;
    if (this.win) return this.sendStatus();
    this.open();
  }

  open() {
    this.startedAt = Date.now();
    const { workArea } = screen.getPrimaryDisplay();
    this.win = new BrowserWindow({
      x: workArea.x + workArea.width - WIDTH - 16,
      y: workArea.y + 16,
      width: WIDTH,
      height: HEIGHT,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      backgroundColor: '#1f1f1f',
      webPreferences: {
        preload: path.join(DIR, 'preload.js'),
        contextIsolation: true,
        sandbox: true,
      },
    });
    this.win.loadFile(path.join(DIR, 'indicator.html'));
    this.win.webContents.once('did-finish-load', () => this.sendStatus());
    this.win.on('closed', () => this.stop());
    this.timer = setInterval(() => this.tick(), 1000);
    ipcMain.on(CHANNELS.toggleMic, this.handleToggleMic);
    ipcMain.on(CHANNELS.toggleCamera, this.handleToggleCamera);
  }

  sendStatus() {
    if (this.win && !this.win.isDestroyed() && this.status) this.win.webContents.send('call-indicator:status', this.status);
  }

  tick() {
    if (!this.win || this.win.isDestroyed()) return;
    const seconds = Math.floor((Date.now() - this.startedAt) / 1000);
    const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
    const ss = String(seconds % 60).padStart(2, '0');
    this.win.webContents.send('call-indicator:tick', `${mm}:${ss}`);
  }

  hide() {
    if (this.win && !this.win.isDestroyed()) this.win.close();
    this.stop();
  }

  stop() {
    this.win = null;
    this.status = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    ipcMain.removeListener(CHANNELS.toggleMic, this.handleToggleMic);
    ipcMain.removeListener(CHANNELS.toggleCamera, this.handleToggleCamera);
  }
}

module.exports = { CallIndicator };
