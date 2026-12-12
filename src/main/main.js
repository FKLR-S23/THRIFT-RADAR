'use strict';

/**
 * Electron main process: window, custom protocols, native notifications,
 * menus and timers. All application logic lives in src/core.
 */

const { app, BrowserWindow, protocol, net, nativeImage, Notification, Menu, shell, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { createCore } = require('../core');
const { registerIpc } = require('./ipc');

const APP_ID = 'com.thriftradar.app';
const RENDERER_DIR = path.join(__dirname, '..', 'renderer');
const ICON_PATH = path.join(__dirname, '..', '..', 'build', 'icon.png');
const REMINDER_INTERVAL_MS = 15 * 60 * 1000;

// Optional data-folder override (used by the automated tests):
//   --data-dir=<path>  or  THRIFT_RADAR_DATA_DIR=<path>
const dataDirArg = process.argv.find((a) => a.startsWith('--data-dir='));
const customDataDir = dataDirArg ? dataDirArg.slice('--data-dir='.length) : process.env.THRIFT_RADAR_DATA_DIR;
if (customDataDir) app.setPath('userData', path.resolve(customDataDir));

app.setName('Thrift Radar');

let mainWindow = null;
let core = null;
let logFile = null;
const liveNotifications = new Set(); // keep references so click handlers survive GC

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  if (!app.isPackaged) process.stdout.write(line);
  try {
    if (logFile) fs.appendFileSync(logFile, line);
  } catch {
    /* logging must never crash the app */
  }
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'thrift-img', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => focusWindow());
  app.whenReady().then(start).catch((err) => {
    log(`Startup failed: ${err.stack || err}`);
    const { dialog } = require('electron');
    dialog.showErrorBox('Thrift Radar could not start', String(err.message || err));
    app.quit();
  });
}

function focusWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

/** Creates a JPEG thumbnail (max 640 px wide) with Electron's built-in image decoder. */
function thumbnailer(buffer) {
  const img = nativeImage.createFromBuffer(buffer);
  if (img.isEmpty()) return null; // e.g. formats nativeImage can't decode: the original is used instead
  const { width, height } = img.getSize();
  const resized = width > 640 ? img.resize({ width: 640, quality: 'good' }) : img;
  return { buffer: resized.toJPEG(82), width, height };
}

function deliverNative({ title, body, listingId = null, sellerId = null, notificationId = null, thumbFile = null }) {
  if (!Notification.isSupported()) throw new Error('Desktop notifications are not supported on this system');
  let icon;
  if (thumbFile) {
    const abs = core.images.resolve(thumbFile);
    if (abs && fs.existsSync(abs)) icon = nativeImage.createFromPath(abs);
  }
  if ((!icon || icon.isEmpty()) && fs.existsSync(ICON_PATH)) icon = nativeImage.createFromPath(ICON_PATH);
  const n = new Notification({ title, body, icon, silent: false });
  liveNotifications.add(n);
  const release = () => liveNotifications.delete(n);
  n.on('click', () => {
    focusWindow();
    send('navigate', { listingId, sellerId, notificationId });
    release();
  });
  n.on('close', release);
  n.on('failed', (_e, error) => {
    log(`Native notification failed: ${error}`);
    release();
  });
  n.show();
}

function registerProtocols() {
  const rendererRoot = path.resolve(RENDERER_DIR) + path.sep;
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
    const abs = path.resolve(RENDERER_DIR, `.${rel}`);
    if (!abs.startsWith(rendererRoot) || !fs.existsSync(abs)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(abs).toString());
  });
  protocol.handle('thrift-img', (request) => {
    const { pathname } = new URL(request.url);
    const abs = core && core.images.resolve(decodeURIComponent(pathname.replace(/^\/+/, '')));
    if (!abs || !fs.existsSync(abs)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(abs).toString());
  });
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Add listing…', accelerator: 'CmdOrCtrl+N', click: () => send('menu:command', { command: 'addListing' }) },
        { label: 'Register seller…', accelerator: 'CmdOrCtrl+Shift+N', click: () => send('menu:command', { command: 'addSeller' }) },
        { type: 'separator' },
        { label: 'Open data folder', click: () => shell.openPath(app.getPath('userData')) },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 640,
    title: 'Thrift Radar',
    backgroundColor: '#0e0e0f',
    autoHideMenuBar: true,
    show: false,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false, // Electron would download Hunspell dictionaries from Google; see docs/DECISIONS.md
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  // Never navigate away from the app; open web links in the default browser instead.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://thrift/')) event.preventDefault();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.loadURL('app://thrift/index.html');
}

async function start() {
  if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? APP_ID : process.execPath);
  // Local-first: the spellchecker would download dictionaries from Google's CDN (docs/DECISIONS.md, B5).
  session.defaultSession.setSpellCheckerEnabled(false);
  const dataDir = app.getPath('userData');
  fs.mkdirSync(dataDir, { recursive: true });
  logFile = path.join(dataDir, 'thrift-radar.log');
  log(`Starting Thrift Radar ${app.getVersion()} (Electron ${process.versions.electron}); data folder: ${dataDir}`);

  core = createCore({
    dataDir,
    thumbnailer,
    fetchImpl: (url, opts) => net.fetch(url, opts),
    deliverNative,
    log,
  });

  registerProtocols();
  registerIpc({
    core,
    log,
    isTrustedSender: (event) => {
      const url = event.senderFrame ? event.senderFrame.url : '';
      return url.startsWith('app://thrift/');
    },
  });
  core.events.on('data:changed', (payload) => send('data:changed', payload));
  core.events.on('notification:created', () => send('data:changed', { scope: 'notifications' }));

  buildMenu();
  createWindow();

  const runReminders = () => {
    try {
      core.notifications.checkSellerReminders();
    } catch (err) {
      log(`Seller reminder check failed: ${err.stack || err}`);
    }
  };
  setTimeout(runReminders, 5000);
  setInterval(runReminders, REMINDER_INTERVAL_MS);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  if (core) {
    core.close();
    core = null;
  }
});
