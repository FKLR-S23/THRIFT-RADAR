'use strict';

const { ipcMain, dialog, shell, BrowserWindow, app } = require('electron');
const path = require('node:path');

const IMAGE_FILTERS = [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp'] }];

/**
 * Registers every IPC channel the renderer may call. Each handler returns
 * { ok: true, data } or { ok: false, error } so the UI can show friendly
 * messages; unexpected errors are logged with their stack.
 */
function registerIpc({ core, log, isTrustedSender }) {
  const winOf = (event) => BrowserWindow.fromWebContents(event.sender);

  const handlers = {
    // listings
    'listings:query': (e, q) => core.listings.query(q || {}),
    'listings:get': (e, id) => core.listings.get(Number(id)),
    'listings:create': (e, input) => core.listings.create(input || {}),
    'listings:update': (e, id, input) => core.listings.update(Number(id), input || {}),
    'listings:remove': (e, id) => core.listings.remove(Number(id)),
    'listings:setState': (e, id, state) => core.listings.setState(Number(id), state),
    'listings:setSaved': (e, id, saved) => core.listings.setSaved(Number(id), Boolean(saved)),
    'listings:setAvailability': (e, id, a) => core.listings.setAvailability(Number(id), a),
    'listings:inspectUrl': (e, url, platform) => core.listings.inspectUrl(url, platform),
    'listings:counts': () => core.listings.counts(),

    // images (listing form staging)
    'images:pick': async (e) => {
      const res = await dialog.showOpenDialog(winOf(e), {
        title: 'Choose listing images',
        properties: ['openFile', 'multiSelections'],
        filters: IMAGE_FILTERS,
      });
      if (res.canceled) return [];
      return core.images.stageFiles(res.filePaths, 'listings');
    },
    'images:stagePaths': (e, paths) => core.images.stageFiles(Array.isArray(paths) ? paths.map(String) : [], 'listings'),
    'images:stageUrl': (e, url) => core.images.stageUrl(String(url || '')),

    // sellers
    'sellers:list': () => core.sellers.list(),
    'sellers:get': (e, id) => core.sellers.get(Number(id)),
    'sellers:create': (e, input) => core.sellers.create(input || {}),
    'sellers:update': (e, id, input) => core.sellers.update(Number(id), input || {}),
    'sellers:setMonitoring': (e, id, m) => core.sellers.setMonitoring(Number(id), m),
    'sellers:remove': (e, id) => core.sellers.remove(Number(id)),
    'sellers:markChecked': (e, id, opts) => core.sellers.markChecked(Number(id), opts || {}),
    'sellers:checkNow': (e, id) => core.sellers.checkNow(Number(id)),

    // search profiles / Algorithm Studio
    'profiles:list': () => core.profiles.list(),
    'profiles:get': (e, id) => core.profiles.get(Number(id)),
    'profiles:create': (e, input) => core.profiles.create(input || {}),
    'profiles:update': (e, id, input) => core.profiles.update(Number(id), input || {}),
    'profiles:setEnabled': (e, id, enabled) => core.profiles.setEnabled(Number(id), Boolean(enabled)),
    'profiles:duplicate': (e, id) => core.profiles.duplicate(Number(id)),
    'profiles:remove': (e, id) => core.profiles.remove(Number(id)),
    'profiles:reorder': (e, ids) => core.profiles.reorder(Array.isArray(ids) ? ids : []),
    'profiles:pickReferences': async (e, id, opts) => {
      const res = await dialog.showOpenDialog(winOf(e), {
        title: 'Choose reference images',
        properties: ['openFile', 'multiSelections'],
        filters: IMAGE_FILTERS,
      });
      if (res.canceled) return { results: [], profile: core.profiles.get(Number(id)) };
      return core.profiles.addReferenceFiles(Number(id), res.filePaths, opts || {});
    },
    'profiles:addReferencePaths': (e, id, paths, opts) =>
      core.profiles.addReferenceFiles(Number(id), Array.isArray(paths) ? paths.map(String) : [], opts || {}),
    'profiles:updateReference': (e, refId, patch) => core.profiles.updateReference(Number(refId), patch || {}),
    'profiles:removeReference': (e, refId) => core.profiles.removeReference(Number(refId)),
    'profiles:previewText': (e, draft, sample) => core.profiles.previewText(draft, sample),
    'profiles:meta': () => core.profiles.meta(),

    // notifications
    'notifications:list': (e, q) => core.notifications.list(q || {}),
    'notifications:unreadCount': () => core.notifications.unreadCount(),
    'notifications:markRead': (e, id) => core.notifications.markRead(Number(id)),
    'notifications:markAllRead': () => core.notifications.markAllRead(),
    'notifications:remove': (e, id) => core.notifications.remove(Number(id)),
    'notifications:clearAll': () => core.notifications.clearAll(),
    'notifications:sendTest': () => core.notifications.sendTest(),

    // settings
    'settings:get': () => core.settings.get(),
    'settings:update': (e, patch) => core.settings.update(patch || {}),

    // data management
    'data:info': () => core.data.info(),
    'data:backup': async (e) => {
      const stamp = new Date().toISOString().slice(0, 10);
      const res = await dialog.showSaveDialog(winOf(e), {
        title: 'Back up database',
        defaultPath: path.join(app.getPath('documents'), `thrift-radar-backup-${stamp}.sqlite`),
        filters: [{ name: 'SQLite database', extensions: ['sqlite'] }],
      });
      if (res.canceled || !res.filePath) return null;
      return core.data.backupTo(res.filePath);
    },
    'data:exportJson': async (e) => {
      const stamp = new Date().toISOString().slice(0, 10);
      const res = await dialog.showSaveDialog(winOf(e), {
        title: 'Export data as JSON',
        defaultPath: path.join(app.getPath('documents'), `thrift-radar-export-${stamp}.json`),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (res.canceled || !res.filePath) return null;
      return core.data.exportJson(res.filePath);
    },
    'data:loadSamples': () => core.data.loadSamples(),
    'data:removeSamples': () => core.data.removeSamples(),
    'data:openFolder': async () => {
      const err = await shell.openPath(core.data.info().dataDir);
      return err ? { opened: false, error: err } : { opened: true };
    },

    // platforms / app
    'platforms:list': () => core.platforms(),
    'app:openExternal': async (e, url) => {
      let u;
      try {
        u = new URL(String(url));
      } catch {
        throw Object.assign(new Error('Invalid link'), { userFacing: true });
      }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        throw Object.assign(new Error('Only web links can be opened'), { userFacing: true });
      }
      await shell.openExternal(u.toString());
      return true;
    },
    'app:info': () => ({
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
      packaged: app.isPackaged,
    }),
  };

  for (const [channel, fn] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!isTrustedSender(event)) return { ok: false, error: 'Untrusted sender' };
      try {
        return { ok: true, data: await fn(event, ...args) };
      } catch (err) {
        if (!err.userFacing) log(`IPC ${channel} failed: ${err && err.stack ? err.stack : err}`);
        return { ok: false, error: err.userFacing ? err.message : `Something went wrong: ${err.message}` };
      }
    });
  }
  return Object.keys(handlers);
}

module.exports = { registerIpc };
