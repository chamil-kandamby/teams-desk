'use strict';

const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { CdpBrowser } = require('./cdp');
const links = require('../links');

const PORT = 9411;
const PROFILE_DIR = path.join(os.homedir(), '.var', 'app', 'com.microsoft.Edge', 'data', 'teams-desk-profile');

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function isReachable() {
  try {
    await fetchJson(`http://127.0.0.1:${PORT}/json/version`);
    return true;
  } catch {
    return false;
  }
}

function spawnEdge() {
  const child = spawn(
    'flatpak',
    [
      'run',
      'com.microsoft.Edge',
      `--app=${links.START_URL}`,
      `--user-data-dir=${PROFILE_DIR}`,
      `--remote-debugging-port=${PORT}`,
      '--class=teams-desk-v2',
      '--no-first-run',
    ],
    { detached: true, stdio: 'ignore', env: { ...process.env, CHROME_DESKTOP: 'teams-desk-v2.desktop' } },
  );
  child.unref();
}

async function waitUntilReachable(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isReachable()) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Edge did not come up on its debugging port in time');
}

// Drives an Edge app-mode window over the DevTools protocol: launches it if
// not already running, tracks the main Teams tab's title (for the unread
// count), and can bring it to the front. Meeting popups share the Teams
// origin too, so "the main tab" is the one CDP reports with no opener.
class EdgeApp {
  constructor() {
    this.browser = null;
    this.primaryTargetId = null;
    this.titleHandlers = new Set();
  }

  async ensureRunning() {
    if (!(await isReachable())) {
      spawnEdge();
      await waitUntilReachable(20000);
    }
    const { webSocketDebuggerUrl } = await fetchJson(`http://127.0.0.1:${PORT}/json/version`);
    this.browser = await CdpBrowser.connect(webSocketDebuggerUrl);
    this.browser.ws.addEventListener('message', (ev) => this.handleBrowserEvent(JSON.parse(ev.data)));
    await this.browser.send('Target.setDiscoverTargets', { discover: true });
    const { targetInfos } = await this.browser.send('Target.getTargets');
    for (const info of targetInfos) this.considerTarget(info);
  }

  handleBrowserEvent(msg) {
    if (msg.method === 'Target.targetInfoChanged' || msg.method === 'Target.targetCreated') {
      this.considerTarget(msg.params.targetInfo);
    } else if (msg.method === 'Target.targetDestroyed' && msg.params.targetId === this.primaryTargetId) {
      this.primaryTargetId = null;
    }
  }

  considerTarget(info) {
    if (info.type !== 'page' || !links.isTeams(info.url)) return;
    if (info.openerId && info.targetId !== this.primaryTargetId) return; // a meeting popup, not the main tab
    this.primaryTargetId = info.targetId;
    for (const fn of this.titleHandlers) fn(info.title);
  }

  onTitleChange(fn) {
    this.titleHandlers.add(fn);
    return () => this.titleHandlers.delete(fn);
  }

  async focus() {
    if (!this.browser) return this.ensureRunning().then(() => this.focus());
    if (!this.primaryTargetId) return;
    await this.browser.send('Target.activateTarget', { targetId: this.primaryTargetId });
  }
}

module.exports = { EdgeApp };
