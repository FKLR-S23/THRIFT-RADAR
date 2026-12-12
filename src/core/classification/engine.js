'use strict';

/**
 * Classification engine: compares one listing against the enabled search
 * profiles. Pure functions — no database access — so it can be unit-tested
 * and reused (e.g. by a future sync server or browser-extension bridge).
 *
 * Text and image scores are kept separate per profile:
 *   overall = text                                  (image unavailable)
 *   overall = (tw·text + iw·image) / (tw + iw)      (image available, V5)
 *   + seller context boost (capped, default ≤ 10)
 */

const { compileProfile, makeListingDocs, scoreText, scoreSellerContext, makeSellerDoc } = require('./textStage');
const { createImageStage } = require('./imageStage');
const { countWords } = require('./normalize');
const { summarize } = require('../recommendation/ranker');

/** Criterion kinds that identify a piece (vs. generic attributes like colour or category). */
const DISTINCTIVE_KINDS = ['brand', 'style_tag', 'keyword', 'construction'];

/**
 * Confidence = how much information the classifier had to work with.
 * Short captions / photo-only posts get low confidence, which routes them
 * to "Worth a look" instead of scoring them as irrelevant.
 */
function computeConfidence(listing, imageAvailable) {
  const words = countWords(`${listing.title || ''} ${listing.description || ''}`);
  let c;
  if (words <= 3) c = 0.25;
  else if (words <= 10) c = 0.55;
  else c = 0.8;
  if (listing.brand) c += 0.1;
  if (listing.category) c += 0.05;
  if (imageAvailable) c += 0.05;
  return Math.min(0.95, Math.round(c * 100) / 100);
}

function combine(text, image, boost, scoring) {
  let base = text;
  if (image !== null && image !== undefined) {
    const tw = Math.max(0, Number(scoring.textWeight) || 0);
    const iw = Math.max(0, Number(scoring.imageWeight) || 0);
    base = tw + iw > 0 ? (tw * text + iw * image) / (tw + iw) : text;
  }
  return Math.round(Math.max(0, Math.min(100, base + boost)));
}

function buildExplanation(summary, perProfile, imageStage) {
  const out = [];
  if (summary.bucket === 'unscored') {
    out.push({ type: 'note', text: 'No enabled search profiles — enable one in Algorithm Studio.' });
    return out;
  }
  if (summary.bucket === 'excluded') {
    for (const p of perProfile) {
      for (const e of p.exclusions) {
        out.push({ type: 'excluded', profile: p.name, text: `Excluded by ${p.name}: ${e.kind.replace('exclude_', '')} “${e.value}” in ${e.field}` });
      }
    }
    return out;
  }
  const best = summary.best;
  for (const m of best.matches) {
    out.push({
      type: 'match',
      profile: best.name,
      kind: m.kind,
      text: `${m.value} (${m.kindLabel} · ${m.priorityLabel})`,
      detail: m.matched.toLowerCase() !== m.value.toLowerCase() ? `matched “${m.matched}” in ${m.field}` : `in ${m.field}`,
      points: m.points,
    });
  }
  for (const p of best.penalties) {
    out.push({ type: 'penalty', profile: best.name, text: `Excluded term “${p.value}” in ${p.field}`, points: p.points });
  }
  if (best.sellerBoost > 0) {
    const what = best.sellerMatches.slice(0, 3).map((m) => m.value).join(', ');
    out.push({ type: 'seller', profile: best.name, text: `Seller context +${best.sellerBoost} (seller profile mentions ${what})`, points: best.sellerBoost });
  }
  if (best.matches.length === 0 && summary.bucket === 'explore') {
    out.push({ type: 'note', text: 'Little or no text match — shown for exploration.' });
  }
  if (!imageStage.available) {
    out.push({ type: 'note', text: 'Text-only score (image analysis not available yet).' });
  }
  return out;
}

/**
 * @param {object} listing    listing row (title, description, brand, category…)
 * @param {object} ctx
 * @param {Array}  ctx.profiles  enabled profiles with criteria ({id,name,criteria})
 *                               OR already-compiled profiles (ctx.compiled)
 * @param {object} [ctx.seller]  linked monitored seller (brands[], aesthetic)
 * @param {object} ctx.scoring   settings.scoring
 * @param {object} [ctx.imageStage]
 */
function classify(listing, ctx) {
  const scoring = ctx.scoring;
  const imageStage = ctx.imageStage || createImageStage();
  const compiled = ctx.compiled || (ctx.profiles || []).map(compileProfile);
  const docs = makeListingDocs(listing);
  const sellerDoc = makeSellerDoc(ctx.seller);
  const confidence = computeConfidence(listing, imageStage.available);

  const perProfile = compiled.map((cp) => {
    const text = scoreText(docs, cp, scoring);
    const image = imageStage.scoreListing(listing, cp);
    const seller = text.excluded ? { boost: 0, matches: [] } : scoreSellerContext(sellerDoc, cp, scoring);
    const overall = text.excluded ? 0 : combine(text.score, image.score, seller.boost, scoring);
    return {
      profileId: cp.id,
      name: cp.name,
      textScore: text.score,
      imageScore: image.score,
      sellerBoost: seller.boost,
      sellerMatches: seller.matches,
      overall,
      excluded: text.excluded,
      exclusions: text.exclusions,
      matches: text.matches,
      distinctive: text.matches.some((m) => DISTINCTIVE_KINDS.includes(m.kind)),
      penalties: text.penalties,
      points: text.points,
    };
  });

  const summary = summarize(perProfile, confidence, scoring);
  return {
    perProfile,
    overall: summary.overall,
    textScore: summary.textScore,
    imageScore: summary.best ? summary.best.imageScore : null,
    confidence,
    bucket: summary.bucket,
    relevanceLevel: summary.level,
    matchedProfiles: summary.matchedProfiles,
    explanation: buildExplanation(summary, perProfile, imageStage),
    imageStatus: imageStage.status,
  };
}

module.exports = { classify, compileProfile, computeConfidence };
