'use strict';

/** Criterion kinds and priority levels shared by the profile manager, engine and UI. */

const POSITIVE_KINDS = ['style_tag', 'keyword', 'brand', 'category', 'fabric', 'color', 'silhouette', 'construction'];
const EXCLUDE_KINDS = ['exclude_keyword', 'exclude_brand', 'exclude_category'];
const ALL_KINDS = [...POSITIVE_KINDS, ...EXCLUDE_KINDS];

const KIND_LABELS = {
  style_tag: 'Style tags',
  keyword: 'Keywords',
  brand: 'Brands & designers',
  category: 'Garment categories',
  fabric: 'Fabrics',
  color: 'Colors',
  silhouette: 'Silhouettes',
  construction: 'Construction & details',
  exclude_keyword: 'Excluded keywords',
  exclude_brand: 'Excluded brands',
  exclude_category: 'Excluded categories',
};

/** Singular labels used in explanations ("brand", "color", …). */
const KIND_SHORT = {
  style_tag: 'style',
  keyword: 'keyword',
  brand: 'brand',
  category: 'category',
  fabric: 'fabric',
  color: 'color',
  silhouette: 'silhouette',
  construction: 'construction',
  exclude_keyword: 'excluded keyword',
  exclude_brand: 'excluded brand',
  exclude_category: 'excluded category',
};

/** Priority level (stored 1–4) -> label + score points. */
const PRIORITIES = {
  1: { label: 'Low', short: 'L', points: 1 },
  2: { label: 'Medium', short: 'M', points: 2 },
  3: { label: 'High', short: 'H', points: 3 },
  4: { label: 'Essential', short: 'E', points: 5 },
};

function priorityPoints(level) {
  return (PRIORITIES[level] || PRIORITIES[2]).points;
}

module.exports = { POSITIVE_KINDS, EXCLUDE_KINDS, ALL_KINDS, KIND_LABELS, KIND_SHORT, PRIORITIES, priorityPoints };
