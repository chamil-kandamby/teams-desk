'use strict';

// Minimal Chrome DevTools Protocol client (flattened sessions), built on
// Node's built-in WebSocket. Talks to a real browser's --remote-debugging-port
// instead of Electron's webContents, since v2 drives an installed Edge app
// window rather than embedding Chromium itself.

class CdpBrowser {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.sessionListeners = new Map(); // sessionId -> Set<handler>
    this.ws.addEventListener('message', (ev) => this.onMessage(ev));
  }

  static async connect(webSocketDebuggerUrl) {
    const ws = new WebSocket(webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    return new CdpBrowser(ws);
  }

  onMessage(ev) {
    const msg = JSON.parse(ev.data);
    if (msg.id != null && this.pending.has(msg.id)) {
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
      return;
    }
    if (msg.sessionId && this.sessionListeners.has(msg.sessionId)) {
      for (const handler of this.sessionListeners.get(msg.sessionId)) handler(msg);
    }
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  // Raw per-message listener, scoped to a session (used internally by Session).
  addSessionListener(sessionId, handler) {
    if (!this.sessionListeners.has(sessionId)) this.sessionListeners.set(sessionId, new Set());
    this.sessionListeners.get(sessionId).add(handler);
    return () => this.sessionListeners.get(sessionId)?.delete(handler);
  }

  async attach(targetId) {
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    return new CdpSession(this, sessionId, targetId);
  }

  close() {
    this.ws.close();
  }
}

// A flattened session against one target (one real browser tab/window).
class CdpSession {
  constructor(browser, sessionId, targetId) {
    this.browser = browser;
    this.sessionId = sessionId;
    this.targetId = targetId;
    this.eventHandlers = new Map(); // event name -> Set<fn>
    this.unsubscribe = browser.addSessionListener(sessionId, (msg) => {
      if (msg.method && this.eventHandlers.has(msg.method)) {
        for (const fn of this.eventHandlers.get(msg.method)) fn(msg.params);
      }
    });
  }

  send(method, params = {}) {
    return this.browser.send(method, params, this.sessionId);
  }

  on(eventName, fn) {
    if (!this.eventHandlers.has(eventName)) this.eventHandlers.set(eventName, new Set());
    this.eventHandlers.get(eventName).add(fn);
    return () => this.eventHandlers.get(eventName)?.delete(fn);
  }

  detach() {
    this.unsubscribe();
    return this.browser.send('Target.detachFromTarget', { sessionId: this.sessionId });
  }
}

module.exports = { CdpBrowser };
