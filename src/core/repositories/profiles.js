'use strict';

const { nowIso, parseJson, str, ValidationError, NotFoundError } = require('../util');
const { ALL_KINDS, EXCLUDE_KINDS } = require('../classification/criteria');

const REFERENCE_KINDS = ['garment', 'outfit', 'moodboard', 'texture', 'silhouette', 'other'];
const MAX_CRITERIA = 600;

function normalizeCriteria(list) {
  if (list === undefined) return undefined;
  if (!Array.isArray(list)) throw new ValidationError('Criteria must be a list');
  const seen = new Set();
  const out = [];
  for (const c of list) {
    if (!c || !ALL_KINDS.includes(c.kind)) throw new ValidationError(`Unknown criterion type: ${c && c.kind}`);
    const value = str(c.value, 120);
    if (!value) continue;
    const key = `${c.kind}:${value.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let priority = EXCLUDE_KINDS.includes(c.kind) ? 0 : Number(c.priority ?? 2);
    if (!EXCLUDE_KINDS.includes(c.kind) && (!Number.isInteger(priority) || priority < 1 || priority > 4)) priority = 2;
    const aliases = (Array.isArray(c.aliases) ? c.aliases : String(c.aliases || '').split(','))
      .map((a) => str(a, 80))
      .filter(Boolean)
      .slice(0, 30);
    out.push({ kind: c.kind, value, priority, aliases });
  }
  if (out.length > MAX_CRITERIA) throw new ValidationError(`A profile can have at most ${MAX_CRITERIA} criteria`);
  return out;
}

function normalizeProfileInput(input, { partial = false } = {}) {
  if (!input || typeof input !== 'object') throw new ValidationError('Profile data is missing');
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);
  const out = {};
  if (!partial || has('name')) {
    out.name = str(input.name, 80);
    if (!out.name) throw new ValidationError('Profile name is required');
  }
  if (!partial || has('description')) out.description = str(input.description, 4000);
  if (!partial || has('enabled')) out.enabled = input.enabled === undefined ? 1 : input.enabled ? 1 : 0;
  if (!partial || has('color')) out.color = str(input.color, 20) || null;
  out.criteria = normalizeCriteria(input.criteria);
  return out;
}

function createProfilesRepo(db) {
  const insertCriterion = db.prepare(`INSERT INTO profile_criteria (profile_id, kind, value, aliases, priority, position)
    VALUES (@profile_id, @kind, @value, @aliases, @priority, @position)`);

  function writeCriteria(profileId, criteria) {
    db.prepare('DELETE FROM profile_criteria WHERE profile_id = ?').run(profileId);
    criteria.forEach((c, i) =>
      insertCriterion.run({ profile_id: profileId, kind: c.kind, value: c.value, aliases: JSON.stringify(c.aliases || []), priority: c.priority, position: i })
    );
  }

  function getCriteria(profileId) {
    return db
      .prepare('SELECT * FROM profile_criteria WHERE profile_id = ? ORDER BY kind, position, id')
      .all(profileId)
      .map((c) => ({ ...c, aliases: parseJson(c.aliases, []) }));
  }

  function getReferences(profileId) {
    return db
      .prepare(`SELECT id, profile_id, file, thumb_file, sha256, mime, width, height, kind, note, embedding_model, embedded_at, created_at
        FROM reference_images WHERE profile_id = ? ORDER BY id`)
      .all(profileId);
  }

  function list() {
    return db
      .prepare(`SELECT p.*,
          (SELECT COUNT(*) FROM profile_criteria c WHERE c.profile_id = p.id) AS criteria_count,
          (SELECT COUNT(*) FROM reference_images r WHERE r.profile_id = p.id) AS reference_count,
          (SELECT COUNT(*) FROM listing_profile_scores s WHERE s.profile_id = p.id AND s.excluded = 0 AND s.text_score > 0) AS matched_count
        FROM search_profiles p ORDER BY p.sort_order, p.id`)
      .all()
      .map((p) => ({ ...p, enabled: Boolean(p.enabled) }));
  }

  function get(id) {
    const p = db.prepare('SELECT * FROM search_profiles WHERE id = ?').get(id);
    if (!p) return null;
    return { ...p, enabled: Boolean(p.enabled), criteria: getCriteria(id), references: getReferences(id) };
  }

  /** Enabled profiles with criteria, as needed by the classification engine. */
  function getEnabledForScoring() {
    return db
      .prepare('SELECT id, name FROM search_profiles WHERE enabled = 1 ORDER BY sort_order, id')
      .all()
      .map((p) => ({ ...p, criteria: getCriteria(p.id) }));
  }

  function create(input, now = nowIso()) {
    const rec = normalizeProfileInput(input);
    return db.transaction(() => {
      const order = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 FROM search_profiles').pluck().get();
      const id = Number(
        db
          .prepare(`INSERT INTO search_profiles (name, description, enabled, color, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .run(rec.name, rec.description, rec.enabled, rec.color, order, now, now).lastInsertRowid
      );
      writeCriteria(id, rec.criteria || []);
      return id;
    })();
  }

  function update(id, input, now = nowIso()) {
    const rec = normalizeProfileInput(input, { partial: true });
    db.transaction(() => {
      const exists = db.prepare('SELECT id FROM search_profiles WHERE id = ?').get(id);
      if (!exists) throw new NotFoundError('Profile not found');
      const fields = ['name', 'description', 'enabled', 'color'].filter((k) => k in rec);
      if (fields.length) {
        db.prepare(`UPDATE search_profiles SET ${fields.map((f) => `${f} = @${f}`).join(', ')}, updated_at = @now WHERE id = @id`).run({
          ...Object.fromEntries(fields.map((f) => [f, rec[f]])),
          now,
          id,
        });
      } else {
        db.prepare('UPDATE search_profiles SET updated_at = ? WHERE id = ?').run(now, id);
      }
      if (rec.criteria) writeCriteria(id, rec.criteria);
    })();
  }

  function setEnabled(id, enabled, now = nowIso()) {
    const res = db.prepare('UPDATE search_profiles SET enabled = ?, updated_at = ? WHERE id = ?').run(enabled ? 1 : 0, now, id);
    if (res.changes === 0) throw new NotFoundError('Profile not found');
  }

  /** Deletes a profile (criteria, scores and reference rows cascade). Returns its reference image rows. */
  function remove(id) {
    const refs = getReferences(id);
    const res = db.prepare('DELETE FROM search_profiles WHERE id = ?').run(id);
    if (res.changes === 0) throw new NotFoundError('Profile not found');
    return refs;
  }

  function duplicate(id, now = nowIso()) {
    const src = get(id);
    if (!src) throw new NotFoundError('Profile not found');
    return db.transaction(() => {
      const newId = create(
        { name: `${src.name} (copy)`.slice(0, 80), description: src.description, enabled: false, color: src.color, criteria: src.criteria },
        now
      );
      const ins = db.prepare(`INSERT INTO reference_images (profile_id, file, thumb_file, sha256, mime, width, height, kind, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const r of src.references) ins.run(newId, r.file, r.thumb_file, r.sha256, r.mime, r.width, r.height, r.kind, r.note, now);
      return newId;
    })();
  }

  function reorder(ids) {
    const upd = db.prepare('UPDATE search_profiles SET sort_order = ? WHERE id = ?');
    db.transaction(() => ids.forEach((id, i) => upd.run(i + 1, id)))();
  }

  function addReference(profileId, stored, { kind = 'garment', note = '' } = {}, now = nowIso()) {
    if (!db.prepare('SELECT id FROM search_profiles WHERE id = ?').get(profileId)) throw new NotFoundError('Profile not found');
    const k = REFERENCE_KINDS.includes(kind) ? kind : 'other';
    const existing = db.prepare('SELECT id FROM reference_images WHERE profile_id = ? AND sha256 = ?').get(profileId, stored.sha256);
    if (existing) return { id: existing.id, duplicate: true };
    const id = db
      .prepare(`INSERT INTO reference_images (profile_id, file, thumb_file, sha256, mime, width, height, kind, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(profileId, stored.file, stored.thumb_file, stored.sha256, stored.mime, stored.width, stored.height, k, str(note, 500), now).lastInsertRowid;
    return { id: Number(id), duplicate: false };
  }

  function updateReference(refId, { kind, note }) {
    const row = db.prepare('SELECT * FROM reference_images WHERE id = ?').get(refId);
    if (!row) throw new NotFoundError('Reference image not found');
    db.prepare('UPDATE reference_images SET kind = ?, note = ? WHERE id = ?').run(
      REFERENCE_KINDS.includes(kind) ? kind : row.kind,
      note === undefined ? row.note : str(note, 500),
      refId
    );
  }

  function removeReference(refId) {
    const row = db.prepare('SELECT * FROM reference_images WHERE id = ?').get(refId);
    if (!row) throw new NotFoundError('Reference image not found');
    db.prepare('DELETE FROM reference_images WHERE id = ?').run(refId);
    return row;
  }

  return {
    list, get, getCriteria, getReferences, getEnabledForScoring, create, update, setEnabled, remove, duplicate, reorder,
    addReference, updateReference, removeReference, hasAny: () => db.prepare('SELECT COUNT(*) FROM search_profiles').pluck().get() > 0,
  };
}

module.exports = { createProfilesRepo, normalizeProfileInput, REFERENCE_KINDS };
