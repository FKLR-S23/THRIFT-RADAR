'use strict';

const { normalizeListingInput } = require('./listingInput');
const { nowIso, optDate } = require('../util');

/**
 * Single entry point for new listings from ANY source: manual form, sample
 * data, and future collectors (browser extension, permitted APIs).
 *
 *  1. validate/normalise (platform detection, canonical URL, source id)
 *  2. de-duplicate (platform + source id, then canonical URL)
 *  3. link to a registered seller when the name matches unambiguously
 *  4. store listing + image references
 *  5. emit `listing:created` — classification and notifications react to it
 *
 * Discovery never scores listings itself; classification is a separate module.
 */
function createIngest({ db, listingsRepo, sellersRepo, events, getSettings }) {
  function ingest(input, { origin = 'manual', images = [], firstSeenAt = null } = {}) {
    const settings = getSettings();
    const record = normalizeListingInput({ ...input, origin }, { defaultCurrency: settings.general.currency });

    const dup = listingsRepo.findDuplicate(record);
    if (dup) {
      listingsRepo.touchSeen(dup.id);
      return { status: 'duplicate', id: dup.id, by: dup.by };
    }

    if (record.seller_id) {
      const seller = sellersRepo.get(record.seller_id);
      if (!seller) record.seller_id = null;
      else if (!record.seller_name) record.seller_name = seller.handle || seller.alias;
    } else if (record.seller_name) {
      record.seller_id = sellersRepo.findByName(record.platform, record.seller_name);
    }

    const now = nowIso();
    const firstSeen = firstSeenAt && origin !== 'manual' ? optDate(firstSeenAt) : now;
    const id = db.transaction(() => {
      const newId = listingsRepo.insert({ ...record, first_seen_at: firstSeen }, now);
      if (images.length) listingsRepo.addImages(newId, images, now);
      return newId;
    })();
    events.emit('listing:created', { id, origin });
    return { status: 'created', id };
  }

  return { ingest };
}

module.exports = { createIngest };
