'use strict';

/**
 * STAGE 2 — image analysis (NOT IMPLEMENTED IN V1).
 *
 * This module fixes the interface the engine uses, so a real implementation
 * can be dropped in later without touching the rest of the app.
 *
 * Planned approach (V5), see docs/ROADMAP.md:
 *  - A lightweight pretrained CLIP-style model run locally (e.g. via
 *    transformers.js / ONNX Runtime on the CPU). No custom training, no LLM.
 *  - Embed each reference image once (stored in reference_images.embedding).
 *  - Embed listing images, compare by cosine similarity to the profile's
 *    reference set, and optionally zero-shot labels for category/colour/silhouette.
 *  - Return a 0–100 score plus a short explanation; `null` when uncertain,
 *    so uncertain listings are never discarded because of images.
 *
 * While unavailable, `scoreListing` returns { score: null } and the engine
 * uses text scores only (and says so in the explanation).
 */
function createImageStage() {
  return {
    available: false,
    status: 'not_available',
    reason: 'Image analysis is planned for a later version. Scores currently use listing text only.',
    // eslint-disable-next-line no-unused-vars
    scoreListing(listing, profile) {
      return { score: null, status: 'not_available', details: [] };
    },
  };
}

module.exports = { createImageStage };
