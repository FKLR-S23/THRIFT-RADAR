/**
 * Renderer-side API. Wraps window.thrift.invoke and turns { ok:false } into
 * thrown Errors so views can use try/catch.
 */
async function call(channel, ...args) {
  if (!window.thrift) throw new Error('Thrift Radar bridge is not available');
  const res = await window.thrift.invoke(channel, ...args);
  if (!res || !res.ok) throw new Error((res && res.error) || 'Unknown error');
  return res.data;
}

const group = (prefix, names) => Object.fromEntries(names.map((n) => [n, (...a) => call(`${prefix}:${n}`, ...a)]));

export const api = {
  listings: group('listings', ['query', 'get', 'create', 'update', 'remove', 'setState', 'setSaved', 'setAvailability', 'inspectUrl', 'counts']),
  images: group('images', ['pick', 'stagePaths', 'stageUrl']),
  sellers: group('sellers', ['list', 'get', 'create', 'update', 'setMonitoring', 'remove', 'markChecked', 'checkNow']),
  profiles: group('profiles', [
    'list', 'get', 'create', 'update', 'setEnabled', 'duplicate', 'remove', 'reorder', 'pickReferences',
    'addReferencePaths', 'updateReference', 'removeReference', 'previewText', 'meta',
  ]),
  notifications: group('notifications', ['list', 'unreadCount', 'markRead', 'markAllRead', 'remove', 'clearAll', 'sendTest']),
  settings: group('settings', ['get', 'update']),
  data: group('data', ['info', 'backup', 'exportJson', 'loadSamples', 'removeSamples', 'openFolder']),
  platforms: group('platforms', ['list']),
  app: group('app', ['openExternal', 'info']),
  on: (event, cb) => (window.thrift ? window.thrift.on(event, cb) : () => {}),
  pathForFile: (file) => (window.thrift ? window.thrift.pathForFile(file) : null),
};

/** URL for a file in the local image store. */
export function imageUrl(rel) {
  if (!rel) return null;
  return `thrift-img://img/${rel.split('/').map(encodeURIComponent).join('/')}`;
}
