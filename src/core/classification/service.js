'use strict';

const { classify, compileProfile } = require('./engine');
const { normalizeProfileInput } = require('../repositories/profiles');
const { nowIso } = require('../util');

/**
 * Bridges the pure engine and storage: loads enabled profiles + seller
 * context, classifies, and persists results. Listens to discovery events
 * (listing:created / listing:updated) and announces listing:classified.
 */
function createClassificationService({ db, listingsRepo, profilesRepo, sellersRepo, getSettings, imageStage, events }) {
  function context() {
    const compiled = profilesRepo.getEnabledForScoring().map(compileProfile);
    return { compiled, scoring: getSettings().scoring, imageStage };
  }

  function sellerFor(row, cache) {
    if (!row.seller_id) return null;
    if (cache && cache.has(row.seller_id)) return cache.get(row.seller_id);
    const s = sellersRepo.get(row.seller_id);
    if (cache) cache.set(row.seller_id, s);
    return s;
  }

  function classifyOne(id, { isNew = false } = {}) {
    const row = listingsRepo.get(id);
    if (!row) return null;
    const ctx = context();
    const result = classify(row, { ...ctx, seller: sellerFor(row) });
    listingsRepo.saveClassification(id, result, nowIso());
    events.emit('listing:classified', { id, isNew });
    return result;
  }

  /** Re-scores every listing (after profile/settings changes). Synchronous; fast for thousands of rows. */
  function rescoreAll({ sellerId = null } = {}) {
    const ctx = context();
    const rows = listingsRepo.allForScoring({ sellerId });
    const cache = new Map();
    const now = nowIso();
    db.transaction(() => {
      for (const row of rows) {
        listingsRepo.saveClassification(row.id, classify(row, { ...ctx, seller: sellerFor(row, cache) }), now);
      }
    })();
    events.emit('listings:rescored', { count: rows.length });
    return rows.length;
  }

  /**
   * Scores sample text against an UNSAVED profile draft (Algorithm Studio's
   * "Test a caption" panel). Nothing is stored.
   */
  function previewText(draft, sample) {
    const rec = normalizeProfileInput({ name: draft.name || 'Draft', description: '', criteria: draft.criteria || [] });
    const compiled = compileProfile({ id: draft.id || 0, name: rec.name, criteria: rec.criteria });
    const listing = {
      title: String(sample.title || '').slice(0, 300),
      description: String(sample.description || '').slice(0, 10000),
      brand: String(sample.brand || '').slice(0, 120),
      category: String(sample.category || '').slice(0, 80),
    };
    const result = classify(listing, { compiled: [compiled], scoring: getSettings().scoring, imageStage });
    const p = result.perProfile[0];
    return {
      textScore: p.textScore,
      overall: p.overall,
      excluded: p.excluded,
      exclusions: p.exclusions,
      matches: p.matches,
      penalties: p.penalties,
      points: p.points,
      bucket: result.bucket,
      relevanceLevel: result.relevanceLevel,
      confidence: result.confidence,
    };
  }

  events.on('listing:created', ({ id }) => classifyOne(id, { isNew: true }));
  events.on('listing:updated', ({ id }) => classifyOne(id, { isNew: false }));

  return { classifyOne, rescoreAll, previewText };
}

module.exports = { createClassificationService };
