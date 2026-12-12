'use strict';

const { nowIso, parseJson, NotFoundError, ValidationError } = require('../util');

const USER_STATES = ['active', 'disliked', 'ignored', 'archived'];

const UPDATABLE = new Set([
  'platform', 'source_listing_id', 'url', 'canonical_url', 'title', 'description', 'brand', 'category', 'size',
  'condition', 'price_amount', 'currency', 'price_note', 'seller_name', 'seller_id', 'posted_at', 'availability',
  'notes', 'user_state', 'saved', 'saved_at',
]);

const SORTS = {
  relevance: 'score_sort DESC, l.first_seen_at DESC, l.id DESC',
  newest: 'l.first_seen_at DESC, l.id DESC',
  oldest: 'l.first_seen_at ASC, l.id ASC',
  posted: 'COALESCE(l.posted_at, l.first_seen_at) DESC, l.id DESC',
  price_asc: 'l.price_amount IS NULL, l.price_amount ASC, l.id DESC',
  price_desc: 'l.price_amount IS NULL, l.price_amount DESC, l.id DESC',
  saved: 'l.saved_at DESC, l.id DESC',
};

function mapRow(row) {
  if (!row) return null;
  return {
    ...row,
    saved: Boolean(row.saved),
    explanation: parseJson(row.explanation, []),
    matched_profiles: parseJson(row.matched_profiles, []),
  };
}

function createListingsRepo(db) {
  const insertStmt = db.prepare(`INSERT INTO listings (
      platform, source_listing_id, url, canonical_url, title, description, brand, category, size, condition,
      price_amount, currency, price_note, seller_name, seller_id, posted_at, first_seen_at, last_seen_at,
      updated_at, origin, availability, notes)
    VALUES (@platform, @source_listing_id, @url, @canonical_url, @title, @description, @brand, @category, @size,
      @condition, @price_amount, @currency, @price_note, @seller_name, @seller_id, @posted_at, @first_seen_at,
      @last_seen_at, @updated_at, @origin, @availability, @notes)`);
  const getStmt = db.prepare(`SELECT l.*, s.alias AS seller_alias FROM listings l
    LEFT JOIN sellers s ON s.id = l.seller_id WHERE l.id = ?`);
  const imagesStmt = db.prepare('SELECT * FROM listing_images WHERE listing_id = ? ORDER BY position, id');
  const insertImage = db.prepare(`INSERT INTO listing_images
    (listing_id, position, file, thumb_file, original_url, sha256, mime, width, height, created_at)
    VALUES (@listing_id, @position, @file, @thumb_file, @original_url, @sha256, @mime, @width, @height, @created_at)`);

  function insert(record, now = nowIso()) {
    const row = {
      platform: 'website', source_listing_id: null, url: null, canonical_url: null, title: '', description: '',
      brand: '', category: '', size: '', condition: '', price_amount: null, currency: 'PHP', price_note: '',
      seller_name: '', seller_id: null, posted_at: null, origin: 'manual', availability: 'available', notes: '',
      ...record,
      first_seen_at: record.first_seen_at || now,
      last_seen_at: now,
      updated_at: now,
    };
    return Number(insertStmt.run(row).lastInsertRowid);
  }

  function update(id, patch, now = nowIso()) {
    const keys = Object.keys(patch);
    if (keys.length === 0) return;
    for (const k of keys) {
      if (!UPDATABLE.has(k)) throw new ValidationError(`Field cannot be updated: ${k}`);
    }
    const sets = keys.map((k) => `${k} = @${k}`).join(', ');
    const res = db.prepare(`UPDATE listings SET ${sets}, updated_at = @__now WHERE id = @__id`).run({ ...patch, __now: now, __id: id });
    if (res.changes === 0) throw new NotFoundError('Listing not found');
  }

  function get(id) {
    return mapRow(getStmt.get(id));
  }

  function getImages(listingId) {
    return imagesStmt.all(listingId);
  }

  /** Finds an existing listing that is the same item (source id first, then canonical URL). */
  function findDuplicate({ platform, source_listing_id, canonical_url }, excludeId = null) {
    if (source_listing_id) {
      const row = db
        .prepare('SELECT id FROM listings WHERE platform = ? AND source_listing_id = ? AND id IS NOT ?')
        .get(platform, source_listing_id, excludeId);
      if (row) return { id: row.id, by: 'source_id' };
    }
    if (canonical_url) {
      const row = db.prepare('SELECT id FROM listings WHERE canonical_url = ? AND id IS NOT ?').get(canonical_url, excludeId);
      if (row) return { id: row.id, by: 'url' };
    }
    return null;
  }

  function touchSeen(id, now = nowIso()) {
    db.prepare('UPDATE listings SET last_seen_at = ? WHERE id = ?').run(now, id);
  }

  function addImages(listingId, images, now = nowIso()) {
    const start = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 FROM listing_images WHERE listing_id = ?').pluck().get(listingId);
    images.forEach((img, i) => {
      insertImage.run({
        listing_id: listingId,
        position: start + i,
        file: img.file || null,
        thumb_file: img.thumb_file || null,
        original_url: img.original_url || null,
        sha256: img.sha256 || null,
        mime: img.mime || null,
        width: img.width || null,
        height: img.height || null,
        created_at: now,
      });
    });
  }

  /** Replaces the image list; returns removed image rows (for file cleanup). */
  function replaceImages(listingId, images, now = nowIso()) {
    const before = getImages(listingId);
    db.prepare('DELETE FROM listing_images WHERE listing_id = ?').run(listingId);
    addImages(listingId, images, now);
    const keep = new Set(images.map((i) => i.file).filter(Boolean));
    return before.filter((b) => b.file && !keep.has(b.file));
  }

  function remove(id) {
    const images = getImages(id);
    const res = db.prepare('DELETE FROM listings WHERE id = ?').run(id);
    if (res.changes === 0) throw new NotFoundError('Listing not found');
    return images;
  }

  function setUserState(id, state, now = nowIso()) {
    if (!USER_STATES.includes(state)) throw new ValidationError('Invalid listing state');
    update(id, { user_state: state }, now);
  }

  function setSaved(id, saved, now = nowIso()) {
    update(id, { saved: saved ? 1 : 0, saved_at: saved ? now : null }, now);
  }

  const delScores = db.prepare('DELETE FROM listing_profile_scores WHERE listing_id = ?');
  const insScore = db.prepare(`INSERT INTO listing_profile_scores
    (listing_id, profile_id, text_score, image_score, seller_boost, overall_score, confidence, excluded, matches, computed_at)
    VALUES (@listing_id, @profile_id, @text_score, @image_score, @seller_boost, @overall_score, @confidence, @excluded, @matches, @computed_at)`);
  const updSummary = db.prepare(`UPDATE listings SET text_score = @text_score, image_score = @image_score,
    overall_score = @overall_score, confidence = @confidence, relevance_level = @relevance_level, bucket = @bucket,
    explanation = @explanation, matched_profiles = @matched_profiles, classified_at = @classified_at WHERE id = @id`);

  /** Persists an engine result (per-profile rows + cached summary). */
  function saveClassification(id, result, now = nowIso()) {
    delScores.run(id);
    for (const p of result.perProfile) {
      insScore.run({
        listing_id: id,
        profile_id: p.profileId,
        text_score: p.textScore,
        image_score: p.imageScore,
        seller_boost: p.sellerBoost,
        overall_score: p.overall,
        confidence: result.confidence,
        excluded: p.excluded ? 1 : 0,
        matches: JSON.stringify({ matches: p.matches, penalties: p.penalties, exclusions: p.exclusions, seller: p.sellerMatches }),
        computed_at: now,
      });
    }
    updSummary.run({
      id,
      text_score: result.textScore,
      image_score: result.imageScore,
      overall_score: result.overall,
      confidence: result.confidence,
      relevance_level: result.relevanceLevel,
      bucket: result.bucket,
      explanation: JSON.stringify(result.explanation),
      matched_profiles: JSON.stringify(result.matchedProfiles),
      classified_at: now,
    });
  }

  function getProfileScores(listingId) {
    return db
      .prepare(`SELECT ps.*, p.name AS profile_name, p.enabled AS profile_enabled FROM listing_profile_scores ps
        JOIN search_profiles p ON p.id = ps.profile_id WHERE ps.listing_id = ? ORDER BY ps.overall_score DESC`)
      .all(listingId)
      .map((r) => ({ ...r, excluded: Boolean(r.excluded), matches: parseJson(r.matches, {}) }));
  }

  /** Rows needed by the classifier. */
  function allForScoring({ sellerId = null } = {}) {
    if (sellerId) return db.prepare('SELECT * FROM listings WHERE seller_id = ?').all(sellerId);
    return db.prepare('SELECT * FROM listings').all();
  }

  /**
   * Feed query used by For You, Recent, Saved and seller pages.
   * @param {object} q
   *   view: 'forYou' | 'recent' | 'saved' | 'all'
   *   tab (forYou): 'matches' | 'explore' | 'all'
   *   profileId, platform, origin, availability, sellerId, search, minPrice, maxPrice, minScore,
   *   includeDismissed (recent/all), hideUnavailable, sort, limit, offset
   * @param {object} scoring settings.scoring (thresholds)
   */
  function query(q = {}, scoring = {}) {
    const where = [];
    const params = {};
    const view = q.view || 'recent';
    let join = '';
    let scoreExpr = 'l.overall_score';

    if (q.profileId) {
      join = 'JOIN listing_profile_scores ps ON ps.listing_id = l.id AND ps.profile_id = @profileId AND ps.excluded = 0';
      params.profileId = Number(q.profileId);
      scoreExpr = 'ps.overall_score';
    }

    if (view === 'forYou') {
      where.push("l.user_state = 'active'");
      const tab = q.tab || 'matches';
      if (q.profileId) {
        params.matchThreshold = scoring.matchThreshold ?? 30;
        params.attributionMin = scoring.attributionMin ?? 20;
        if (tab === 'matches') where.push('ps.text_score >= @matchThreshold');
        else if (tab === 'explore') where.push("l.bucket = 'explore' AND ps.overall_score > 0");
        else where.push("l.bucket IN ('match','explore','low')");
      } else if (tab === 'matches') where.push("l.bucket = 'match'");
      else if (tab === 'explore') where.push("l.bucket = 'explore'");
      else where.push("l.bucket IN ('match','explore','low')");
    } else if (view === 'saved') {
      where.push('l.saved = 1');
    } else if (!q.includeDismissed) {
      where.push("l.user_state = 'active'");
    }

    if (q.platform) {
      where.push('l.platform = @platform');
      params.platform = String(q.platform);
    }
    if (q.origin) {
      where.push('l.origin = @origin');
      params.origin = String(q.origin);
    }
    if (q.availability) {
      where.push('l.availability = @availability');
      params.availability = String(q.availability);
    }
    if (q.hideUnavailable) where.push("l.availability NOT IN ('sold','removed')");
    if (q.sellerId) {
      where.push('l.seller_id = @sellerId');
      params.sellerId = Number(q.sellerId);
    }
    if (q.search) {
      where.push(`(l.title LIKE @search ESCAPE '\\' OR l.description LIKE @search ESCAPE '\\' OR l.brand LIKE @search ESCAPE '\\'
        OR l.seller_name LIKE @search ESCAPE '\\' OR s.alias LIKE @search ESCAPE '\\')`);
      params.search = `%${String(q.search).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    }
    if (q.minPrice !== undefined && q.minPrice !== null && q.minPrice !== '') {
      where.push('l.price_amount >= @minPrice');
      params.minPrice = Number(q.minPrice);
    }
    if (q.maxPrice !== undefined && q.maxPrice !== null && q.maxPrice !== '') {
      where.push('l.price_amount <= @maxPrice');
      params.maxPrice = Number(q.maxPrice);
    }
    if (q.minScore) {
      where.push(`${scoreExpr} >= @minScore`);
      params.minScore = Number(q.minScore);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const defaultSort = view === 'forYou' ? 'relevance' : view === 'saved' ? 'saved' : 'newest';
    const order = SORTS[q.sort] || SORTS[defaultSort];
    const limit = Math.min(Math.max(Number(q.limit) || 60, 1), 500);
    const offset = Math.max(Number(q.offset) || 0, 0);

    const from = `FROM listings l LEFT JOIN sellers s ON s.id = l.seller_id ${join} ${whereSql}`;
    const total = db.prepare(`SELECT COUNT(*) ${from}`).pluck().get(params);
    const rows = db
      .prepare(`SELECT l.*, s.alias AS seller_alias,
          COALESCE(${scoreExpr}, -1) AS score_sort,
          ${q.profileId ? 'ps.overall_score AS profile_score, ps.text_score AS profile_text_score,' : ''}
          (SELECT COALESCE(i.thumb_file, i.file) FROM listing_images i WHERE i.listing_id = l.id ORDER BY i.position, i.id LIMIT 1) AS thumb_file,
          (SELECT i.original_url FROM listing_images i WHERE i.listing_id = l.id ORDER BY i.position, i.id LIMIT 1) AS image_url,
          (SELECT COUNT(*) FROM listing_images i WHERE i.listing_id = l.id) AS image_count
        ${from} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`)
      .all(params)
      .map(mapRow);
    return { items: rows, total, limit, offset };
  }

  function counts() {
    return db
      .prepare(`SELECT
        COUNT(*) AS total,
        COALESCE(SUM(saved), 0) AS saved,
        COALESCE(SUM(CASE WHEN bucket = 'match' AND user_state = 'active' THEN 1 ELSE 0 END), 0) AS matches,
        COALESCE(SUM(CASE WHEN bucket = 'explore' AND user_state = 'active' THEN 1 ELSE 0 END), 0) AS explore,
        COALESCE(SUM(CASE WHEN origin = 'sample' THEN 1 ELSE 0 END), 0) AS sample,
        COALESCE(SUM(CASE WHEN origin = 'manual' THEN 1 ELSE 0 END), 0) AS manual,
        COALESCE(SUM(CASE WHEN origin = 'collected' THEN 1 ELSE 0 END), 0) AS collected
      FROM listings`)
      .get();
  }

  function idsByOrigin(origin) {
    return db.prepare('SELECT id FROM listings WHERE origin = ?').pluck().all(origin);
  }

  return {
    insert, update, get, getImages, findDuplicate, touchSeen, addImages, replaceImages, remove,
    setUserState, setSaved, saveClassification, getProfileScores, allForScoring, query, counts, idsByOrigin,
  };
}

module.exports = { createListingsRepo, USER_STATES };
