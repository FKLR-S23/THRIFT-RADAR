'use strict';

const fs = require('node:fs');
const path = require('node:path');
const MIGRATIONS = require('./migrations');

/**
 * Applies pending migrations in order, each inside its own transaction.
 * If the database already contains data and a migration is pending, a full
 * snapshot is written to `backupDir` first (VACUUM INTO), so an upgrade can
 * never destroy existing data.
 */
function migrate(db, { backupDir = null, migrations = MIGRATIONS, log = () => {} } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`);
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').pluck().all());
  const pending = migrations
    .filter((m) => !applied.has(m.version))
    .sort((a, b) => a.version - b.version);

  if (pending.length === 0) return { applied: [], backup: null };

  let backup = null;
  if (applied.size > 0 && backupDir) {
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backup = path.join(backupDir, `pre-migration-v${Math.max(...applied)}-${stamp}.sqlite`);
    db.prepare('VACUUM INTO ?').run(backup);
    log(`Database backed up to ${backup} before migrating`);
  }

  const record = db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)');
  for (const m of pending) {
    db.transaction(() => {
      db.exec(m.up);
      record.run(m.version, m.name, new Date().toISOString());
    })();
    log(`Applied migration ${m.version} ${m.name}`);
  }
  return { applied: pending.map((m) => m.version), backup };
}

function currentVersion(db) {
  return db.prepare('SELECT COALESCE(MAX(version), 0) FROM schema_migrations').pluck().get();
}

module.exports = { migrate, currentVersion };
