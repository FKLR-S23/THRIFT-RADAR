'use strict';

const { str, optStr, optDate, optNumber, ValidationError } = require('../util');
const { isKnownPlatform } = require('./platforms');
const { parseUrl, detectPlatform, canonicalizeUrl, extractSourceId } = require('./urls');

const AVAILABILITY = ['available', 'reserved', 'sold', 'removed', 'unknown'];
const ORIGINS = ['manual', 'sample', 'collected', 'imported'];

const PM_PRICE_RE =
  /\b(pm|dm|message)\b[^.\n]{0,20}\b(price|for price|sent)\b|\bprice\b[^.\n]{0,10}\b(pm|dm)\b|\bpm\s*(sent|for)\b|\bpm\s+is\s+the\s+key\b|\bpmik\b/i;

/**
 * Validates and normalises a listing from any source (manual form, sample
 * data, future collectors) into database columns.
 * `partial` = only keys present in the input are returned (for updates).
 */
function normalizeListingInput(input, { defaultCurrency = 'PHP', partial = false } = {}) {
  if (!input || typeof input !== 'object') throw new ValidationError('Listing data is missing');
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);
  const out = {};

  if (!partial || has('url') || has('platform')) {
    const rawUrl = str(input.url, 2000);
    let url = null;
    if (rawUrl) {
      const parsed = parseUrl(rawUrl);
      if (!parsed) throw new ValidationError('The listing URL is not a valid http(s) address');
      url = parsed.toString();
    }
    let platform = str(input.platform, 40);
    if (!platform || !isKnownPlatform(platform)) platform = url ? detectPlatform(url) : 'website';
    out.platform = platform;
    out.url = url;
    out.canonical_url = url ? canonicalizeUrl(url) : null;
    const explicitId = optStr(input.source_listing_id, 200);
    out.source_listing_id = explicitId || (url ? extractSourceId(platform, url) : null);
  }

  const text = (k, max) => {
    if (!partial || has(k)) out[k] = str(input[k], max);
  };
  text('title', 300);
  text('description', 10000);
  text('brand', 120);
  text('category', 80);
  text('size', 40);
  text('condition', 80);
  text('seller_name', 120);
  text('notes', 5000);
  text('price_note', 120);

  if (!partial || has('price_amount')) {
    out.price_amount = optNumber(input.price_amount, { min: 0, max: 1e9, label: 'Price' });
  }
  if (!partial || has('currency')) {
    const cur = str(input.currency, 10).toUpperCase() || defaultCurrency;
    if (!/^[A-Z]{3}$/.test(cur)) throw new ValidationError('Currency must be a 3-letter code such as PHP, JPY or USD');
    out.currency = cur;
  }
  if (!partial || has('seller_id')) {
    const id = input.seller_id === '' || input.seller_id === null || input.seller_id === undefined ? null : Number(input.seller_id);
    if (id !== null && (!Number.isInteger(id) || id <= 0)) throw new ValidationError('Invalid seller');
    out.seller_id = id;
  }
  if (!partial || has('posted_at')) out.posted_at = optDate(input.posted_at);
  if (!partial || has('availability')) {
    const a = str(input.availability, 20) || 'available';
    if (!AVAILABILITY.includes(a)) throw new ValidationError('Invalid availability');
    out.availability = a;
  }

  if (!partial) {
    const origin = str(input.origin, 20) || 'manual';
    if (!ORIGINS.includes(origin)) throw new ValidationError('Invalid origin');
    out.origin = origin;

    if (!out.title && out.description) {
      const firstLine = out.description.split(/\r?\n/).find((l) => l.trim()) || '';
      out.title = firstLine.trim().slice(0, 90);
    }
    if (!out.title && !out.url) {
      throw new ValidationError('Add at least a title, description or listing URL');
    }
    if (out.price_amount === null && !out.price_note && PM_PRICE_RE.test(`${out.title} ${out.description}`)) {
      out.price_note = 'PM for price';
    }
  }
  return out;
}

module.exports = { normalizeListingInput, AVAILABILITY, ORIGINS };
