'use strict';

/**
 * Local URL utilities for de-duplication and platform detection.
 * These only PARSE the URL string you typed or pasted; nothing here fetches
 * the page (automatic link previews are intentionally not part of V1).
 */

const { PLATFORMS, getPlatform } = require('./platforms');

// Query parameters that never identify a listing (tracking/sharing noise).
const TRACKING_PARAMS = new Set([
  'fbclid', 'gclid', 'igshid', 'igsh', 'mibextid', 'si', 'ref', 'ref_src', 'ref_url', 'share_id',
  'sharer', 'rdid', 'mc_cid', 'mc_eid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term',
  'utm_content', 'utm_id', '_branch_match_id', '_branch_referrer', 'is_from_webapp', 'sender_device',
  'web_id', '__tn__', '__cft__', 'hl', 'locale', 'referral_code', 'feature',
]);

function hostMatches(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}

function parseUrl(input) {
  if (!input) return null;
  let s = String(input).trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  } catch {
    return null;
  }
}

/** Detects the platform key from a URL; 'website' when unknown. */
function detectPlatform(input) {
  const u = parseUrl(input);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  for (const p of PLATFORMS) {
    if (p.hosts.some((h) => hostMatches(host, h))) return p.key;
  }
  return 'website';
}

/**
 * Canonical form used as the fallback de-duplication key:
 * https, lowercase host without www./m./web., no hash, no tracking params,
 * sorted remaining params, no trailing slash.
 */
function canonicalizeUrl(input) {
  const u = parseUrl(input);
  if (!u) return null;
  let host = u.hostname.toLowerCase().replace(/^(www|m|web|mobile)\./, '');
  const params = [...u.searchParams.entries()]
    .filter(([k]) => !TRACKING_PARAMS.has(k.toLowerCase()) && !k.toLowerCase().startsWith('utm_'))
    .sort(([a], [b]) => a.localeCompare(b));
  const search = params.length ? `?${new URLSearchParams(params).toString()}` : '';
  let pathname = u.pathname.replace(/\/{2,}/g, '/');
  if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');
  const port = u.port && u.port !== '443' && u.port !== '80' ? `:${u.port}` : '';
  return `https://${host}${port}${pathname}${search}`;
}

/** Platform-specific listing id from a URL (e.g. Instagram shortcode), or null. */
function extractSourceId(platformKey, input) {
  const u = parseUrl(input);
  if (!u) return null;
  const platform = getPlatform(platformKey);
  const target = `${u.pathname}${u.search}`;
  for (const re of platform.idPatterns) {
    const m = target.match(re);
    if (m) return m[1].replace('/', '.');
  }
  return null;
}

/** Best-effort account handle from a profile URL (e.g. instagram.com/handle -> handle). */
function extractHandle(platformKey, input) {
  const u = parseUrl(input);
  if (!u) return null;
  const platform = getPlatform(platformKey);
  if (!platform.handlePattern) return null;
  const m = u.pathname.match(platform.handlePattern);
  if (!m) return null;
  const reserved = ['p', 'reel', 'reels', 'explore', 'marketplace', 'groups', 'stories', 'share'];
  return reserved.includes(m[1].toLowerCase()) ? null : m[1];
}

module.exports = { parseUrl, detectPlatform, canonicalizeUrl, extractSourceId, extractHandle };
