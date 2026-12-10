'use strict';

// v2 entry point: no BrowserWindow at all. Teams itself runs in a real,
// natively-installed Edge app window (native Document Picture-in-Picture for
// calls), while this process is just a tray icon that tracks its title for
// the unread count and can bring it to the front.

const path = require('path');
const { app, Menu } = require('electron');
const { parseUnread } = require('../unread');
const { DesktopBus } = require('../desktop-bus');
const { ResilientTray } = require('../tray');
const { EdgeApp } = require('./edge-app');

const DESKTOP_ID = 'teams-desk-v2.desktop';
const TRAY_DIR = path.join(__dirname, '..', '..', 'assets-v2', 'tray');

let tray;
let bus = null;
let edgeApp;

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: 'Show Teams', click: () => edgeApp.focus() },
    ...(tray.count ? [{ label: `${tray.count} unread`, enabled: false }] : []),
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]);
}

async function connectBus() {
  if (process.platform !== 'linux') {
    tray.setWatcherPresent(true);
    return;
  }
  bus = new DesktopBus(DESKTOP_ID);
  bus.on('watcher', (present) => tray.setWatcherPresent(present));
  try {
    tray.setWatcherPresent(await bus.connect());
  } catch (err) {
    console.error('[dbus] unavailable, tray will not self-heal:', err.message);
    bus = null;
    tray.setWatcherPresent(true);
  }
}

async function start() {
  Menu.setApplicationMenu(null);

  tray = new ResilientTray({ tooltip: 'Teams Desk (native)', buildMenu: buildTrayMenu, onClick: () => edgeApp.focus(), trayDir: TRAY_DIR });
  edgeApp = new EdgeApp();
  edgeApp.onTitleChange((title) => {
    const count = parseUnread(title);
    if (count === tray.count) return;
    console.log(`[v2] unread ${tray.count} -> ${count} (title: ${title})`);
    tray.setCount(count);
    if (bus) bus.setLauncherCount(count);
  });

  await connectBus();
  await edgeApp.ensureRunning();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => edgeApp && edgeApp.focus());
  app.whenReady().then(start);
}
