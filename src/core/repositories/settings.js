'use strict';

const { parseJson, ValidationError } = require('../util');

/**
 * Default settings. Each top-level key is stored as its own row so new
 * sections can be added later without migrations; values are deep-merged
 * over these defaults on read.
 */
const DEFAULTS = Object.freeze({
  general: {
    currency: 'PHP',
  },
  scoring: {
    // A listing is a "match" when some profile's TEXT score reaches this.
    matchThreshold: 30,
    // Listings below the match threshold but at or above this go to "Worth a look".
    exploreMin: 8,
    // Minimum profile score for a profile to be credited on a card.
    attributionMin: 20,
    // Curve constant: score = 100 * (1 - e^(-points / saturation)).
    saturation: 7,
    // Maximum score points a seller's described aesthetic can add.
    sellerContextCap: 10,
    // Score points removed for each excluded keyword found.
    excludeKeywordPenalty: 30,
    // Relative weights once image analysis exists (image ignored while unavailable).
    textWeight: 1,
    imageWeight: 1,
    highThreshold: 70,
    mediumThreshold: 40,
  },
  notifications: {
    // Matches at or above this score are written to the in-app inbox.
    inboxThreshold: 40,
    // Windows (native) notifications.
    nativeEnabled: true,
    nativeThreshold: 70,
    // Also pop up native notifications for listings you add by hand.
    nativeForManual: true,
    sellerReminders: true,
    quietHours: { enabled: false, start: '22:00', end: '08:00' },
  },
  images: {
    // Download and keep a local copy when you give an image URL.
    cacheRemoteImages: true,
    maxDownloadMB: 15,
  },
  sellers: {
    defaultCheckIntervalDays: 3,
  },
});

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function deepMerge(base, patch) {
  if (!isPlainObject(base)) return patch === undefined ? base : patch;
  const out = { ...base };
  if (!isPlainObject(patch)) return out;
  for (const [k, v] of Object.entries(patch)) {
    out[k] = isPlainObject(base[k]) ? deepMerge(base[k], v) : v;
  }
  return out;
}

/** Restricts a patch to known keys and coerces/validates basic types. */
function sanitize(defaults, patch, pathLabel = 'settings') {
  if (!isPlainObject(patch)) throw new ValidationError(`${pathLabel} must be an object`);
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in defaults)) continue; // ignore unknown keys
    const def = defaults[k];
    const label = `${pathLabel}.${k}`;
    if (isPlainObject(def)) {
      out[k] = sanitize(def, v, label);
    } else if (typeof def === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) throw new ValidationError(`${label} must be a non-negative number`);
      out[k] = n;
    } else if (typeof def === 'boolean') {
      out[k] = Boolean(v);
    } else if (typeof def === 'string') {
      out[k] = String(v).slice(0, 200);
    }
  }
  return out;
}

function createSettingsRepo(db) {
  const getRow = db.prepare('SELECT value FROM settings WHERE key = ?');
  const upsert = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );

  function getAll() {
    const out = {};
    for (const key of Object.keys(DEFAULTS)) {
      const row = getRow.get(key);
      out[key] = deepMerge(DEFAULTS[key], row ? parseJson(row.value, {}) : {});
    }
    return out;
  }

  function update(patch) {
    const clean = sanitize(DEFAULTS, patch);
    const current = getAll();
    db.transaction(() => {
      for (const [key, value] of Object.entries(clean)) {
        upsert.run(key, JSON.stringify(deepMerge(current[key], value)));
      }
    })();
    return getAll();
  }

  /** Internal key/value flags (e.g. one-time seeding markers). */
  function getFlag(key) {
    const row = getRow.get(`flag:${key}`);
    return row ? parseJson(row.value, null) : null;
  }
  function setFlag(key, value) {
    upsert.run(`flag:${key}`, JSON.stringify(value));
  }

  return { getAll, update, getFlag, setFlag, DEFAULTS };
}

module.exports = { createSettingsRepo, DEFAULTS, deepMerge };
