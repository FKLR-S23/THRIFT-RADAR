'use strict';

const { PLATFORMS, STATUS_LABELS, AUTOMATION_LABELS } = require('./platforms');
const { createManualOnlyAdapter } = require('./adapters/base');
const { nowIso } = require('../util');

/**
 * Holds one adapter per platform. In V1 every adapter is manual-only.
 * `syncSources` mirrors adapter definitions into the `sources` table so the
 * UI and future integrations share one place for runtime state.
 */
function createAdapterRegistry() {
  const adapters = new Map(PLATFORMS.map((p) => [p.key, createManualOnlyAdapter(p)]));

  function get(key) {
    return adapters.get(key) || adapters.get('website');
  }

  function register(adapter) {
    adapters.set(adapter.key, adapter);
  }

  function list() {
    return [...adapters.values()].map((a) => ({
      key: a.key,
      name: a.name,
      status: a.status,
      statusLabel: STATUS_LABELS[a.status],
      automation: a.automation,
      automationLabel: AUTOMATION_LABELS[a.automation] || '',
      automationNote: a.automationNote,
      collectionMethod: a.capabilities.collectSellerListings ? 'Automatic' : 'Manual entry',
      capabilities: { ...a.capabilities },
    }));
  }

  function syncSources(db) {
    const upsert = db.prepare(`INSERT INTO sources (key, name, status, collection_method, updated_at)
      VALUES (@key, @name, @status, @method, @now)
      ON CONFLICT(key) DO UPDATE SET name = excluded.name, status = excluded.status,
        collection_method = excluded.collection_method, updated_at = excluded.updated_at`);
    const now = nowIso();
    db.transaction(() => {
      for (const a of adapters.values()) {
        upsert.run({ key: a.key, name: a.name, status: a.status, method: a.capabilities.collectSellerListings ? 'automatic' : 'manual', now });
      }
    })();
  }

  return { get, register, list, syncSources };
}

module.exports = { createAdapterRegistry };
