'use strict';

/**
 * Platform registry. Every platform a listing or seller can come from is
 * declared here with an HONEST status.
 *
 * Adapter status values (spec §7):
 *   unsupported  – cannot be used at all
 *   manual_only  – you can record listings/sellers by hand; nothing is collected automatically
 *   available    – an integration exists but is not set up
 *   connected    – integration set up (credentials/permissions granted)
 *   monitoring   – integration actively collecting
 *   error        – integration failing
 *
 * In V1 EVERY platform is `manual_only`. `automation` describes whether an
 * automated, permitted integration is possible in the future, based on
 * docs/PLATFORM_RESEARCH.md. Nothing here performs network access.
 */

const PLATFORMS = [
  {
    key: 'instagram',
    name: 'Instagram',
    hosts: ['instagram.com', 'instagr.am'],
    idPatterns: [/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/],
    handlePattern: /^\/([A-Za-z0-9._]+)\/?$/,
    automation: 'research',
    automationNote:
      'Possible future route: the official Instagram API — “Business Discovery” (public posts of Business/Creator accounts) and hashtag search (needs Meta App Review). Requires your own Instagram Professional account and a Meta app. Not implemented.',
  },
  {
    key: 'facebook',
    name: 'Facebook (Marketplace / Groups / Pages)',
    hosts: ['facebook.com', 'fb.com', 'fb.me', 'fb.watch'],
    idPatterns: [/\/marketplace\/item\/(\d+)/, /\/groups\/[^/]+\/(?:posts|permalink)\/(\d+)/, /\/posts\/([A-Za-z0-9]+)/],
    handlePattern: /^\/([A-Za-z0-9.]+)\/?$/,
    automation: 'unsupported',
    automationNote: 'Meta offers no public API for browsing Marketplace listings, and the Groups API was shut down in 2024. Manual entry only.',
  },
  {
    key: 'carousell',
    name: 'Carousell',
    hosts: ['carousell.ph', 'carousell.com', 'carousell.sg', 'carousell.com.my', 'carousell.com.hk', 'carousell.co.id', 'carousell.tw'],
    idPatterns: [/\/p\/(?:[^/]*?-)?(\d+)\/?/],
    handlePattern: /^\/u\/([A-Za-z0-9._-]+)\/?$/,
    automation: 'unsupported',
    automationNote: 'No public listing API known. Manual entry only.',
  },
  {
    key: 'threads',
    name: 'Threads',
    hosts: ['threads.net', 'threads.com'],
    idPatterns: [/\/post\/([A-Za-z0-9_-]+)/],
    handlePattern: /^\/@([A-Za-z0-9._]+)\/?$/,
    automation: 'research',
    automationNote: 'Possible future route: the official Threads API has keyword search and public-profile lookup, but reading other people’s posts needs Meta App Review approval. Not implemented.',
  },
  {
    key: 'tiktok',
    name: 'TikTok',
    hosts: ['tiktok.com'],
    idPatterns: [/\/video\/(\d+)/],
    handlePattern: /^\/@([A-Za-z0-9._]+)\/?$/,
    automation: 'unsupported',
    automationNote: 'No suitable public API for monitoring other accounts. Manual entry only.',
  },
  {
    key: 'depop',
    name: 'Depop',
    hosts: ['depop.com'],
    idPatterns: [/\/products\/([A-Za-z0-9_-]+)/],
    handlePattern: /^\/([A-Za-z0-9._-]+)\/?$/,
    automation: 'unsupported',
    automationNote: 'No public listing API. Manual entry only.',
  },
  {
    key: 'grailed',
    name: 'Grailed',
    hosts: ['grailed.com'],
    idPatterns: [/\/listings\/(\d+)/],
    handlePattern: /^\/([A-Za-z0-9._-]+)\/?$/,
    automation: 'unsupported',
    automationNote: 'No public listing API. Manual entry only.',
  },
  {
    key: 'mercari_jp',
    name: 'Mercari Japan',
    hosts: ['jp.mercari.com', 'mercari.com'],
    idPatterns: [/\/(?:item|items)\/(m\d+)/i],
    handlePattern: /^\/user\/profile\/(\d+)\/?$/,
    automation: 'unsupported',
    automationNote: 'No public API for third parties. Manual entry only (proxy-buying services may help).',
  },
  {
    key: 'yahoo_auctions_jp',
    name: 'Yahoo! Auctions Japan',
    hosts: ['auctions.yahoo.co.jp', 'page.auctions.yahoo.co.jp'],
    idPatterns: [/\/auction\/([a-z]?\d+)/i],
    handlePattern: null,
    automation: 'unsupported',
    automationNote: 'Yahoo! JAPAN discontinued its public auction web API (2018–2020). Manual entry only.',
  },
  {
    key: 'vinted',
    name: 'Vinted',
    hosts: ['vinted.com', 'vinted.co.uk', 'vinted.fr', 'vinted.de', 'vinted.it', 'vinted.es', 'vinted.nl', 'vinted.pl'],
    idPatterns: [/\/items\/(\d+)/],
    handlePattern: /^\/member\/(\d+)/,
    automation: 'unsupported',
    automationNote: 'No public listing API. Manual entry only.',
  },
  {
    key: 'shopee',
    name: 'Shopee',
    hosts: ['shopee.ph', 'shopee.com', 'shopee.sg', 'shopee.com.my'],
    idPatterns: [/-i\.(\d+\.\d+)/, /\/product\/(\d+\/\d+)/],
    handlePattern: /^\/([A-Za-z0-9._-]+)\/?$/,
    automation: 'research',
    automationNote: 'Shopee Open Platform is for sellers managing their own shops, not for browsing others. Not implemented.',
  },
  {
    key: 'website',
    name: 'Website / Other',
    hosts: [],
    idPatterns: [],
    handlePattern: null,
    automation: 'unsupported',
    automationNote: 'Any other shop or page. Manual entry only.',
  },
];

const STATUS_LABELS = {
  unsupported: 'Unsupported',
  manual_only: 'Manual only',
  available: 'Available',
  connected: 'Connected',
  monitoring: 'Monitoring',
  error: 'Error',
};

const AUTOMATION_LABELS = {
  unsupported: 'Not possible with a permitted API (as researched)',
  research: 'Possible future integration — not implemented',
};

function getPlatform(key) {
  return PLATFORMS.find((p) => p.key === key) || PLATFORMS.find((p) => p.key === 'website');
}

function isKnownPlatform(key) {
  return PLATFORMS.some((p) => p.key === key);
}

/** Public description for the UI (regexes stripped). */
function describePlatforms() {
  return PLATFORMS.map((p) => ({
    key: p.key,
    name: p.name,
    status: 'manual_only',
    statusLabel: STATUS_LABELS.manual_only,
    automation: p.automation,
    automationLabel: AUTOMATION_LABELS[p.automation],
    automationNote: p.automationNote,
    collectionMethod: 'Manual entry',
  }));
}

module.exports = { PLATFORMS, STATUS_LABELS, AUTOMATION_LABELS, getPlatform, isKnownPlatform, describePlatforms };
