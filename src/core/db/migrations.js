'use strict';

/**
 * Ordered schema migrations. Never edit a migration that has shipped;
 * add a new one with the next version number instead.
 *
 * Timestamps are ISO-8601 UTC strings. JSON columns hold arrays/objects as text.
 */
module.exports = [
  {
    version: 1,
    name: 'initial_schema',
    up: `
-- Platform/source adapters. Definitions live in code (discovery/platforms.js);
-- this table keeps their runtime state (status, errors, future connection config).
CREATE TABLE sources (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('unsupported','manual_only','available','connected','monitoring','error')),
  collection_method TEXT NOT NULL DEFAULT 'manual',
  last_error TEXT,
  config TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

CREATE TABLE sellers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alias TEXT NOT NULL,
  platform TEXT NOT NULL,
  handle TEXT,
  account_url TEXT,
  account_url_canonical TEXT,
  brands TEXT NOT NULL DEFAULT '[]',
  aesthetic TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  monitoring TEXT NOT NULL DEFAULT 'active' CHECK (monitoring IN ('active','paused')),
  check_interval_days INTEGER NOT NULL DEFAULT 3,
  last_checked_at TEXT,
  last_success_at TEXT,
  last_error TEXT,
  last_reminded_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_sellers_account ON sellers(platform, account_url_canonical)
  WHERE account_url_canonical IS NOT NULL;

-- Log of every check of a seller (manual in V1; adapter runs in the future).
CREATE TABLE seller_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('manual','adapter')),
  status TEXT NOT NULL CHECK (status IN ('success','error')),
  listings_found INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  checked_at TEXT NOT NULL
);
CREATE INDEX ix_seller_checks_seller ON seller_checks(seller_id, checked_at);

CREATE TABLE listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL DEFAULT 'website',
  source_listing_id TEXT,
  url TEXT,
  canonical_url TEXT,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  condition TEXT NOT NULL DEFAULT '',
  price_amount REAL,
  currency TEXT NOT NULL DEFAULT 'PHP',
  price_note TEXT NOT NULL DEFAULT '',
  seller_name TEXT NOT NULL DEFAULT '',
  seller_id INTEGER REFERENCES sellers(id) ON DELETE SET NULL,
  posted_at TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual','sample','collected','imported')),
  availability TEXT NOT NULL DEFAULT 'available' CHECK (availability IN ('available','reserved','sold','removed','unknown')),
  user_state TEXT NOT NULL DEFAULT 'active' CHECK (user_state IN ('active','disliked','ignored','archived')),
  saved INTEGER NOT NULL DEFAULT 0,
  saved_at TEXT,
  notes TEXT NOT NULL DEFAULT '',
  -- cached classification summary (details per profile live in listing_profile_scores)
  text_score REAL,
  image_score REAL,
  overall_score REAL,
  confidence REAL,
  relevance_level TEXT,
  bucket TEXT,
  explanation TEXT NOT NULL DEFAULT '[]',
  matched_profiles TEXT NOT NULL DEFAULT '[]',
  classified_at TEXT
);
CREATE UNIQUE INDEX ux_listings_source ON listings(platform, source_listing_id)
  WHERE source_listing_id IS NOT NULL;
CREATE UNIQUE INDEX ux_listings_url ON listings(canonical_url)
  WHERE canonical_url IS NOT NULL;
CREATE INDEX ix_listings_first_seen ON listings(first_seen_at);
CREATE INDEX ix_listings_score ON listings(bucket, overall_score);
CREATE INDEX ix_listings_seller ON listings(seller_id);
CREATE INDEX ix_listings_saved ON listings(saved, saved_at);

CREATE TABLE listing_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  file TEXT,
  thumb_file TEXT,
  original_url TEXT,
  sha256 TEXT,
  mime TEXT,
  width INTEGER,
  height INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX ix_listing_images_listing ON listing_images(listing_id, position);

CREATE TABLE search_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  color TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE profile_criteria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL REFERENCES search_profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN (
    'style_tag','keyword','brand','category','fabric','color','silhouette','construction',
    'exclude_keyword','exclude_brand','exclude_category')),
  value TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '[]',
  priority INTEGER NOT NULL DEFAULT 2 CHECK (priority BETWEEN 0 AND 4),
  position INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX ux_profile_criteria ON profile_criteria(profile_id, kind, value COLLATE NOCASE);

CREATE TABLE reference_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL REFERENCES search_profiles(id) ON DELETE CASCADE,
  file TEXT NOT NULL,
  thumb_file TEXT,
  sha256 TEXT,
  mime TEXT,
  width INTEGER,
  height INTEGER,
  kind TEXT NOT NULL DEFAULT 'garment' CHECK (kind IN ('garment','outfit','moodboard','texture','silhouette','other')),
  note TEXT NOT NULL DEFAULT '',
  -- reserved for future visual similarity (V5); unused in V1
  embedding BLOB,
  embedding_model TEXT,
  embedded_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX ix_reference_images_profile ON reference_images(profile_id);

CREATE TABLE listing_profile_scores (
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  profile_id INTEGER NOT NULL REFERENCES search_profiles(id) ON DELETE CASCADE,
  text_score REAL NOT NULL DEFAULT 0,
  image_score REAL,
  seller_boost REAL NOT NULL DEFAULT 0,
  overall_score REAL NOT NULL DEFAULT 0,
  confidence REAL,
  excluded INTEGER NOT NULL DEFAULT 0,
  matches TEXT NOT NULL DEFAULT '{}',
  computed_at TEXT NOT NULL,
  PRIMARY KEY (listing_id, profile_id)
);
CREATE INDEX ix_lps_profile ON listing_profile_scores(profile_id, overall_score);

-- Append-only feedback log, kept for future preference learning.
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('save','unsave','dislike','ignore','archive','restore')),
  score_at_time REAL,
  profile_ids TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX ix_feedback_listing ON feedback(listing_id);

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('listing_match','seller_reminder','system')),
  listing_id INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  seller_id INTEGER REFERENCES sellers(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  relevance_level TEXT,
  score REAL,
  seller_name TEXT,
  platform TEXT,
  thumb_file TEXT,
  url TEXT,
  native_shown INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX ix_notifications_created ON notifications(created_at);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`,
  },
];
