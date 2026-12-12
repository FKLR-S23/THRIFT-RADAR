'use strict';

/**
 * Recommendation layer: turns per-profile scores into one listing-level
 * decision (overall score, feed bucket, relevance level, attribution).
 *
 * Buckets:
 *   match     — at least one enabled profile's TEXT score ≥ matchThreshold AND that
 *               profile matched something distinctive (brand, style tag, keyword or
 *               construction detail) — or its text score is ≥ highThreshold.
 *               Generic attributes alone (e.g. "grey oversized knit") go to explore.
 *   explore   — "Worth a look": not a match, but either little information is
 *               available (low confidence) or there is a weak signal
 *               (overall ≥ exploreMin, e.g. seller context or one low-priority hit).
 *               This is the exploration mechanism: uncertain listings are
 *               surfaced instead of being discarded.
 *   low       — scored, little relevance (visible under "All" in For You)
 *   excluded  — every enabled profile excluded it (hidden from For You,
 *               still visible and flagged in Recent Listings)
 *   unscored  — no enabled profiles
 *
 * Feedback (save/dislike/…) is applied as a filter on top in the feed queries;
 * it does not change scores in V1. Preference learning would plug in here.
 */

function relevanceLevel(score, scoring) {
  if (score === null || score === undefined) return 'none';
  if (score >= scoring.highThreshold) return 'high';
  if (score >= scoring.mediumThreshold) return 'medium';
  return 'low';
}

function summarize(perProfile, confidence, scoring) {
  if (perProfile.length === 0) {
    return { overall: null, textScore: null, bucket: 'unscored', level: 'none', matchedProfiles: [], best: null };
  }
  const eligible = perProfile.filter((p) => !p.excluded);
  if (eligible.length === 0) {
    return { overall: 0, textScore: 0, bucket: 'excluded', level: 'none', matchedProfiles: [], best: null };
  }
  const best = eligible.reduce((a, b) => (b.overall > a.overall ? b : a));
  const isMatch = eligible.some(
    (p) => p.textScore >= scoring.matchThreshold && (p.distinctive || p.textScore >= scoring.highThreshold)
  );

  let bucket;
  if (isMatch) bucket = 'match';
  else if (confidence < 0.5 || best.overall >= scoring.exploreMin) bucket = 'explore';
  else bucket = 'low';

  const matchedProfiles = eligible
    .filter((p) => p.overall >= scoring.attributionMin && p.textScore > 0)
    .sort((a, b) => b.overall - a.overall)
    .map((p) => ({ id: p.profileId, name: p.name, score: p.overall }));

  return {
    overall: best.overall,
    textScore: best.textScore,
    bucket,
    level: relevanceLevel(best.overall, scoring),
    matchedProfiles,
    best,
  };
}

module.exports = { summarize, relevanceLevel };
