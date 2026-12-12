'use strict';

const { NotSupportedError } = require('../../util');

/**
 * Source adapter contract. A future integration (V3 browser extension bridge,
 * V4 permitted platform API) implements the same shape and registers itself in
 * adapterRegistry.js; nothing else in the app needs to change.
 *
 * {
 *   key, name,
 *   status: 'unsupported'|'manual_only'|'available'|'connected'|'monitoring'|'error',
 *   capabilities: { manualEntry, collectSellerListings, fetchListing },
 *   async collectSellerListings(seller, { since }) -> Array<ListingInput>   // only if capable
 *   async fetchListing(url) -> ListingInput                                // only if capable
 * }
 *
 * ListingInput is the same object accepted by ingest() — collectors never
 * write to the database directly. Collected listings must use origin 'collected'.
 */
function createManualOnlyAdapter(platform) {
  return {
    key: platform.key,
    name: platform.name,
    status: 'manual_only',
    automation: platform.automation,
    automationNote: platform.automationNote,
    capabilities: { manualEntry: true, collectSellerListings: false, fetchListing: false },
    async collectSellerListings() {
      throw new NotSupportedError(`${platform.name} is manual-only in this version. Check the seller yourself and add listings by hand.`);
    },
    async fetchListing() {
      throw new NotSupportedError(`Automatic listing fetching is not available for ${platform.name}.`);
    },
  };
}

module.exports = { createManualOnlyAdapter };
