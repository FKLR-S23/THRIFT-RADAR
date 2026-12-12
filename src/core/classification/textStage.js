'use strict';

/**
 * STAGE 1 — description analysis (rule-based, transparent).
 *
 * A profile is compiled once into matchers; each listing is then checked
 * criterion by criterion. Every criterion counts at most once and contributes
 * its priority points. Points are mapped onto 0–100 with a saturating curve so
 * a few strong matches already give a high score:
 *
 *     score = 100 * (1 - e^(-points / saturation))      (saturation default 7)
 *
 *  e.g. one High brand (3 pts) ≈ 35, + High construction (6) ≈ 58, + Medium colour (8) ≈ 68.
 *
 * Exclusions:
 *  - excluded brand  in brand field or title    -> profile EXCLUDES the listing
 *  - excluded category in category field or title -> profile EXCLUDES the listing
 *  - excluded brand mentioned only in the description, and any excluded
 *    keyword                                      -> score penalty (soft)
 * Hard exclusion is deliberately limited to the title/brand/category so a
 * passing mention ("not Shein", "pairs well with boots") can't hide a listing.
 */

const { buildTermMatcher, makeDoc } = require('./normalize');
const { lookup } = require('./vocabulary');
const { POSITIVE_KINDS, KIND_SHORT, PRIORITIES, priorityPoints } = require('./criteria');

const FIELD_ORDER = ['brand', 'title', 'category', 'description'];

function compileCriterion(c) {
  const spellings = new Map(); // normalised -> display spelling
  const add = (s) => {
    const t = String(s || '').trim();
    if (t && !spellings.has(t.toLowerCase())) spellings.set(t.toLowerCase(), t);
  };
  add(c.value);
  for (const a of c.aliases || []) add(a);
  const vocab = lookup(c.kind, c.value);
  if (vocab) vocab.spellings.forEach(add);
  const matchers = [];
  for (const spelling of spellings.values()) {
    const m = buildTermMatcher(spelling);
    if (m) matchers.push({ spelling, test: m });
  }
  return {
    id: c.id,
    kind: c.kind,
    value: c.value,
    priority: c.priority,
    points: POSITIVE_KINDS.includes(c.kind) ? priorityPoints(c.priority) : 0,
    matchers,
  };
}

/** Compiles a profile ({id, name, criteria[]}) for repeated scoring. */
function compileProfile(profile) {
  const criteria = (profile.criteria || []).map(compileCriterion).filter((c) => c.matchers.length);
  return {
    id: profile.id,
    name: profile.name,
    positive: criteria.filter((c) => POSITIVE_KINDS.includes(c.kind)),
    excludeKeyword: criteria.filter((c) => c.kind === 'exclude_keyword'),
    excludeBrand: criteria.filter((c) => c.kind === 'exclude_brand'),
    excludeCategory: criteria.filter((c) => c.kind === 'exclude_category'),
  };
}

/** Prepares a listing's text fields once. */
function makeListingDocs(listing) {
  return {
    brand: makeDoc(listing.brand),
    title: makeDoc(listing.title),
    category: makeDoc(listing.category),
    description: makeDoc(listing.description),
  };
}

function findIn(criterion, docs, fields) {
  for (const field of fields) {
    const doc = docs[field];
    if (!doc || !doc.text) continue;
    for (const m of criterion.matchers) {
      if (m.test(doc)) return { field, spelling: m.spelling };
    }
  }
  return null;
}

function curve(points, saturation) {
  if (points <= 0) return 0;
  return 100 * (1 - Math.exp(-points / Math.max(0.5, saturation)));
}

/**
 * Scores listing text against one compiled profile.
 * @returns {{score:number, points:number, matches:Array, penalties:Array, excluded:boolean, exclusions:Array}}
 */
function scoreText(docs, compiled, scoring) {
  const matches = [];
  let points = 0;
  for (const c of compiled.positive) {
    const hit = findIn(c, docs, FIELD_ORDER);
    if (!hit) continue;
    points += c.points;
    matches.push({
      kind: c.kind,
      kindLabel: KIND_SHORT[c.kind],
      value: c.value,
      priority: c.priority,
      priorityLabel: (PRIORITIES[c.priority] || PRIORITIES[2]).label,
      points: c.points,
      matched: hit.spelling,
      field: hit.field,
    });
  }

  const exclusions = [];
  const penalties = [];
  for (const c of compiled.excludeBrand) {
    const hard = findIn(c, docs, ['brand', 'title']);
    if (hard) exclusions.push({ kind: c.kind, value: c.value, matched: hard.spelling, field: hard.field });
    else {
      const soft = findIn(c, docs, ['description']);
      if (soft) penalties.push({ kind: c.kind, value: c.value, matched: soft.spelling, field: soft.field });
    }
  }
  for (const c of compiled.excludeCategory) {
    const hard = findIn(c, docs, ['category', 'title']);
    if (hard) exclusions.push({ kind: c.kind, value: c.value, matched: hard.spelling, field: hard.field });
  }
  for (const c of compiled.excludeKeyword) {
    const hit = findIn(c, docs, FIELD_ORDER);
    if (hit) penalties.push({ kind: c.kind, value: c.value, matched: hit.spelling, field: hit.field });
  }

  const penaltyEach = Number(scoring.excludeKeywordPenalty) || 0;
  const base = curve(points, scoring.saturation);
  const score = Math.max(0, Math.min(100, base - penaltyEach * penalties.length));
  for (const p of penalties) p.points = -penaltyEach;

  matches.sort((a, b) => b.points - a.points);
  return {
    score: Math.round(score),
    points,
    matches,
    penalties,
    excluded: exclusions.length > 0,
    exclusions,
  };
}

/**
 * Seller context: how well a monitored seller's described brands/aesthetic fit
 * a profile. Returns a small, capped boost — it provides context and can never
 * on its own turn a listing into a "match" (see engine.js).
 */
function scoreSellerContext(sellerDoc, compiled, scoring) {
  if (!sellerDoc || !sellerDoc.text) return { boost: 0, matches: [] };
  const matches = [];
  let points = 0;
  for (const c of compiled.positive) {
    const hit = c.matchers.find((m) => m.test(sellerDoc));
    if (!hit) continue;
    points += c.points;
    matches.push({ kind: c.kind, value: c.value, matched: hit.spelling });
  }
  const cap = Number(scoring.sellerContextCap) || 0;
  const boost = Math.min(cap, Math.round(points * 1.25));
  return { boost, matches };
}

function makeSellerDoc(seller) {
  if (!seller) return null;
  const brands = Array.isArray(seller.brands) ? seller.brands.join(' . ') : '';
  return makeDoc(`${brands} . ${seller.aesthetic || ''}`);
}

module.exports = { compileProfile, makeListingDocs, scoreText, scoreSellerContext, makeSellerDoc, curve };
