'use strict';

const { nowIso, NotFoundError } = require('../util');

function createNotificationsRepo(db) {
  function create(n, now = nowIso()) {
    return Number(
      db
        .prepare(`INSERT INTO notifications (type, listing_id, seller_id, title, body, relevance_level, score, seller_name,
          platform, thumb_file, url, native_shown, created_at)
          VALUES (@type, @listing_id, @seller_id, @title, @body, @relevance_level, @score, @seller_name, @platform,
          @thumb_file, @url, @native_shown, @created_at)`)
        .run({
          type: n.type,
          listing_id: n.listing_id ?? null,
          seller_id: n.seller_id ?? null,
          title: String(n.title || '').slice(0, 300),
          body: String(n.body || '').slice(0, 1000),
          relevance_level: n.relevance_level ?? null,
          score: n.score ?? null,
          seller_name: n.seller_name ?? null,
          platform: n.platform ?? null,
          thumb_file: n.thumb_file ?? null,
          url: n.url ?? null,
          native_shown: n.native_shown ? 1 : 0,
          created_at: now,
        }).lastInsertRowid
    );
  }

  function markNativeShown(id) {
    db.prepare('UPDATE notifications SET native_shown = 1 WHERE id = ?').run(id);
  }

  function list({ unreadOnly = false, type = null, limit = 100, offset = 0 } = {}) {
    const where = [];
    const params = {};
    if (unreadOnly) where.push('n.read_at IS NULL');
    if (type) {
      where.push('n.type = @type');
      params.type = type;
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const items = db
      .prepare(`SELECT n.*, l.title AS listing_title, l.user_state AS listing_state, s.alias AS seller_alias
        FROM notifications n
        LEFT JOIN listings l ON l.id = n.listing_id
        LEFT JOIN sellers s ON s.id = n.seller_id
        ${w} ORDER BY n.created_at DESC, n.id DESC LIMIT ${Math.min(Number(limit) || 100, 500)} OFFSET ${Math.max(Number(offset) || 0, 0)}`)
      .all(params);
    const total = db.prepare(`SELECT COUNT(*) FROM notifications n ${w}`).pluck().get(params);
    return { items, total };
  }

  function get(id) {
    return db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) || null;
  }

  function unreadCount() {
    return db.prepare('SELECT COUNT(*) FROM notifications WHERE read_at IS NULL').pluck().get();
  }

  function markRead(id, now = nowIso()) {
    const res = db.prepare('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ?').run(now, id);
    if (res.changes === 0) throw new NotFoundError('Notification not found');
  }

  function markAllRead(now = nowIso()) {
    db.prepare('UPDATE notifications SET read_at = ? WHERE read_at IS NULL').run(now);
  }

  function remove(id) {
    db.prepare('DELETE FROM notifications WHERE id = ?').run(id);
  }

  function clearAll() {
    return db.prepare('DELETE FROM notifications').run().changes;
  }

  return { create, markNativeShown, list, get, unreadCount, markRead, markAllRead, remove, clearAll };
}

module.exports = { createNotificationsRepo };
