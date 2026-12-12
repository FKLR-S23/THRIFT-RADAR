'use strict';

const { nowIso, parseJson, str, ValidationError, NotFoundError } = require('../util');
const { isKnownPlatform } = require('../discovery/platforms');
const { parseUrl, canonicalizeUrl, extractHandle, detectPlatform } = require('../discovery/urls');

function toList(v, maxItems = 60, maxLen = 80) {
  const arr = Array.isArray(v) ? v : String(v || '').split(/[,\n]/);
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const s = String(item || '').trim().slice(0, maxLen);
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s);
    }
  }
  return out.slice(0, maxItems);
}

function normalizeSellerInput(input, { defaultInterval = 3 } = {}) {
  if (!input || typeof input !== 'object') throw new ValidationError('Seller data is missing');
  const rawUrl = str(input.account_url, 2000);
  let accountUrl = null;
  if (rawUrl) {
    const u = parseUrl(rawUrl);
    if (!u) throw new ValidationError('The account URL is not a valid http(s) address');
    accountUrl = u.toString();
  }
  let platform = str(input.platform, 40);
  if (!platform || !isKnownPlatform(platform)) platform = accountUrl ? detectPlatform(accountUrl) : 'website';
  const handle = str(input.handle, 120).replace(/^@/, '') || (accountUrl ? extractHandle(platform, accountUrl) : '') || '';
  const alias = str(input.alias, 120) || handle;
  if (!alias) throw new ValidationError('Give the seller an alias (or an account URL/handle)');
  const monitoring = input.monitoring === 'paused' ? 'paused' : 'active';
  const interval = input.check_interval_days === undefined || input.check_interval_days === '' ? defaultInterval : Number(input.check_interval_days);
  if (!Number.isInteger(interval) || interval < 1 || interval > 365) {
    throw new ValidationError('Check reminder interval must be a whole number of days (1–365)');
  }
  return {
    alias,
    platform,
    handle: handle || null,
    account_url: accountUrl,
    account_url_canonical: accountUrl ? canonicalizeUrl(accountUrl) : null,
    brands: JSON.stringify(toList(input.brands)),
    aesthetic: str(input.aesthetic, 3000),
    notes: str(input.notes, 5000),
    monitoring,
    check_interval_days: interval,
  };
}

function mapRow(r) {
  if (!r) return null;
  return { ...r, brands: parseJson(r.brands, []) };
}

function createSellersRepo(db) {
  const listSql = `SELECT s.*,
      (SELECT COUNT(*) FROM listings l WHERE l.seller_id = s.id) AS listing_count,
      (SELECT MAX(l.first_seen_at) FROM listings l WHERE l.seller_id = s.id) AS last_listing_at
    FROM sellers s`;

  function list() {
    return db.prepare(`${listSql} ORDER BY s.monitoring = 'paused', s.alias COLLATE NOCASE`).all().map(mapRow);
  }

  function get(id) {
    return mapRow(db.prepare(`${listSql} WHERE s.id = ?`).get(id));
  }

  function assertUnique(rec, excludeId = null) {
    if (!rec.account_url_canonical) return;
    const row = db
      .prepare('SELECT id, alias FROM sellers WHERE platform = ? AND account_url_canonical = ? AND id IS NOT ?')
      .get(rec.platform, rec.account_url_canonical, excludeId);
    if (row) throw new ValidationError(`This account is already registered as “${row.alias}”`);
  }

  function create(input, opts = {}, now = nowIso()) {
    const rec = normalizeSellerInput(input, opts);
    assertUnique(rec);
    const id = db
      .prepare(`INSERT INTO sellers (alias, platform, handle, account_url, account_url_canonical, brands, aesthetic, notes,
        monitoring, check_interval_days, created_at, updated_at)
        VALUES (@alias, @platform, @handle, @account_url, @account_url_canonical, @brands, @aesthetic, @notes,
        @monitoring, @check_interval_days, @now, @now)`)
      .run({ ...rec, now }).lastInsertRowid;
    return Number(id);
  }

  function update(id, input, opts = {}, now = nowIso()) {
    const rec = normalizeSellerInput(input, opts);
    assertUnique(rec, id);
    const res = db
      .prepare(`UPDATE sellers SET alias = @alias, platform = @platform, handle = @handle, account_url = @account_url,
        account_url_canonical = @account_url_canonical, brands = @brands, aesthetic = @aesthetic, notes = @notes,
        monitoring = @monitoring, check_interval_days = @check_interval_days, updated_at = @now WHERE id = @id`)
      .run({ ...rec, now, id });
    if (res.changes === 0) throw new NotFoundError('Seller not found');
  }

  function setMonitoring(id, monitoring, now = nowIso()) {
    const m = monitoring === 'paused' ? 'paused' : 'active';
    const res = db.prepare('UPDATE sellers SET monitoring = ?, updated_at = ? WHERE id = ?').run(m, now, id);
    if (res.changes === 0) throw new NotFoundError('Seller not found');
  }

  /** Deletes the seller profile. Its listings are kept (seller_id becomes NULL). */
  function remove(id) {
    const res = db.prepare('DELETE FROM sellers WHERE id = ?').run(id);
    if (res.changes === 0) throw new NotFoundError('Seller not found');
  }

  /** Records a check you did yourself (manual-only sources). */
  function recordCheck(id, { method = 'manual', status = 'success', listingsFound = 0, note = '' } = {}, now = nowIso()) {
    const seller = get(id);
    if (!seller) throw new NotFoundError('Seller not found');
    db.transaction(() => {
      db.prepare(`INSERT INTO seller_checks (seller_id, method, status, listings_found, note, checked_at)
        VALUES (?, ?, ?, ?, ?, ?)`).run(id, method, status, Math.max(0, Number(listingsFound) || 0), str(note, 1000), now);
      if (status === 'success') {
        db.prepare('UPDATE sellers SET last_checked_at = ?, last_success_at = ?, last_error = NULL WHERE id = ?').run(now, now, id);
      } else {
        db.prepare('UPDATE sellers SET last_checked_at = ?, last_error = ? WHERE id = ?').run(now, str(note, 1000), id);
      }
    })();
  }

  function checks(id, limit = 20) {
    return db.prepare('SELECT * FROM seller_checks WHERE seller_id = ? ORDER BY checked_at DESC, id DESC LIMIT ?').all(id, limit);
  }

  /** Active sellers whose manual check is overdue and who haven't been reminded since it became due. */
  function dueForReminder(now = nowIso()) {
    const nowMs = Date.parse(now);
    return list().filter((s) => {
      if (s.monitoring !== 'active') return false;
      const ref = Date.parse(s.last_checked_at || s.created_at);
      const dueAt = ref + s.check_interval_days * 86400000;
      if (nowMs < dueAt) return false;
      if (s.last_reminded_at && Date.parse(s.last_reminded_at) >= dueAt) return false;
      return true;
    });
  }

  function setReminded(id, now = nowIso()) {
    db.prepare('UPDATE sellers SET last_reminded_at = ? WHERE id = ?').run(now, id);
  }

  /** Links a free-text seller name to a registered seller on the same platform, if unambiguous. */
  function findByName(platform, name) {
    const n = String(name || '').trim().replace(/^@/, '').toLowerCase();
    if (!n) return null;
    const rows = db
      .prepare(`SELECT id FROM sellers WHERE platform = ? AND (lower(alias) = ? OR lower(handle) = ?)`)
      .all(platform, n, n);
    return rows.length === 1 ? rows[0].id : null;
  }

  return { list, get, create, update, setMonitoring, remove, recordCheck, checks, dueForReminder, setReminded, findByName };
}

module.exports = { createSellersRepo, normalizeSellerInput, toList };
