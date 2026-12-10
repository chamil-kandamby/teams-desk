'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('teamsDesk', {
  focus: () => ipcRenderer.send('teams-desk:focus'),
  callMedia: (active) => ipcRenderer.send('teams-desk:call-media', active),
});

// Runs in the page's world: clicking a desktop notification brings the window
// forward (Electron does not do this by itself when the window is hidden).
function wrapNotification() {
  const Native = window.Notification;
  if (!Native || Native.teamsDeskWrapped) return;
  class DeskNotification extends Native {
    constructor(title, options) {
      super(title, options);
      this.addEventListener('click', () => window.teamsDesk.focus());
    }
    static get permission() {
      return Native.permission;
    }
    static requestPermission(...args) {
      return Native.requestPermission(...args);
    }
  }
  DeskNotification.teamsDeskWrapped = true;
  window.Notification = DeskNotification;
}

// Electron has no WebAuthn UI on Linux (Windows has Windows Hello), so passkey /
// security-key prompts ("Face, fingerprint, PIN or security key") wait forever.
// Report WebAuthn as unsupported so Microsoft sign-in offers other methods.
function hideWebAuthn() {
  delete window.PublicKeyCredential;
  const creds = navigator.credentials;
  if (!creds) return;
  const unsupported = () => Promise.reject(new DOMException('WebAuthn is not available in this app', 'NotSupportedError'));
  const get = creds.get.bind(creds);
  const create = creds.create.bind(creds);
  creds.get = (options) => (options && options.publicKey ? unsupported() : get(options));
  creds.create = (options) => (options && options.publicKey ? unsupported() : create(options));
}

// Teams has no public "in a call" API, so this is a heuristic: report whether
// a call's WebRTC connection is currently open, by wrapping RTCPeerConnection
// itself. This is more reliable than watching the mic/camera stream, which
// Teams may keep alive (never firing 'ended') after you've actually left the
// call, and won't false-positive on something else grabbing the mic (e.g. a
// mic test in Settings), since that doesn't open a peer connection. Mic/
// camera on-off is read from what's actually being sent on the call (each
// sender's track `enabled` flag — what mute/camera-off toggles), so it stays
// correct regardless of whether it was toggled from Teams' own UI or ours.
function traceCallMedia() {
  const NativePeerConnection = window.RTCPeerConnection;
  if (!NativePeerConnection) return;
  const connections = new Set();

  const report = () => {
    for (const pc of [...connections]) {
      if (pc.connectionState === 'closed' || pc.connectionState === 'failed') connections.delete(pc);
    }
    const tracks = [...connections]
      .flatMap((pc) => pc.getSenders())
      .map((sender) => sender.track)
      .filter((track) => track && track.readyState === 'live');
    window.teamsDesk.callMedia({
      active: connections.size > 0,
      micOn: tracks.some((t) => t.kind === 'audio' && t.enabled),
      cameraOn: tracks.some((t) => t.kind === 'video' && t.enabled),
    });
  };

  class TrackedPeerConnection extends NativePeerConnection {
    constructor(...args) {
      super(...args);
      connections.add(this);
      this.addEventListener('connectionstatechange', report);
    }
  }
  window.RTCPeerConnection = TrackedPeerConnection;

  // No event fires when a sender track's `enabled` flag flips (mute/camera
  // toggle), so poll it instead.
  setInterval(report, 1000);
}

// Synchronous, so both are in place before any page script runs.
if (process.platform === 'linux') contextBridge.executeInMainWorld({ func: hideWebAuthn });
contextBridge.executeInMainWorld({ func: wrapNotification });
contextBridge.executeInMainWorld({ func: traceCallMedia });
