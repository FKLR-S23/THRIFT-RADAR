'use strict';

/**
 * The only bridge between the UI and the rest of the app. The renderer has no
 * Node.js access; it can only call allow-listed IPC channels through
 * `window.thrift`.
 */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const CHANNEL_RE = /^(listings|images|sellers|profiles|notifications|settings|data|platforms|app):[A-Za-z]+$/;
const EVENTS = new Set(['data:changed', 'navigate', 'menu:command']);

contextBridge.exposeInMainWorld('thrift', {
  invoke(channel, ...args) {
    if (!CHANNEL_RE.test(channel)) return Promise.reject(new Error(`Blocked channel ${channel}`));
    return ipcRenderer.invoke(channel, ...args);
  },
  on(event, callback) {
    if (!EVENTS.has(event)) throw new Error(`Blocked event ${event}`);
    const listener = (_e, payload) => callback(payload);
    ipcRenderer.on(event, listener);
    return () => ipcRenderer.removeListener(event, listener);
  },
  /** Absolute path of a dropped file (Electron ≥ 32 no longer exposes File.path). */
  pathForFile(file) {
    try {
      return webUtils.getPathForFile(file) || null;
    } catch {
      return null;
    }
  },
});
