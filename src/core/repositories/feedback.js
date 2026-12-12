'use strict';

const { nowIso } = require('../util');

const ACTIONS = ['save', 'unsave', 'dislike', 'ignore', 'archive', 'restore'];

/**
 * Append-only feedback log. In V1 it is recorded for transparency and for a
 * future preference-learning module; it does not alter scores.
 */
function createFeedbackRepo(db) {
  function record(listingId, action, { score = null, profileIds = [] } = {}, now = nowIso()) {
    if (!ACTIONS.includes(action)) throw new Error(`Unknown feedback action ${action}`);
    db.prepare('INSERT INTO feedback (listing_id, action, score_at_time, profile_ids, created_at) VALUES (?, ?, ?, ?, ?)').run(
      listingId,
      action,
      score,
      JSON.stringify(profileIds),
      now
    );
  }

  function forListing(listingId) {
    return db.prepare('SELECT * FROM feedback WHERE listing_id = ? ORDER BY created_at DESC, id DESC').all(listingId);
  }

  function summary() {
    return db.prepare('SELECT action, COUNT(*) AS count FROM feedback GROUP BY action').all();
  }

  return { record, forListing, summary };
}

module.exports = { createFeedbackRepo, ACTIONS };
