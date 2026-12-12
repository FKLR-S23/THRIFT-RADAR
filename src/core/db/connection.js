'use strict';

const Database = require('better-sqlite3');

/**
 * Opens (or creates) the SQLite database used by Thrift Radar.
 * WAL mode keeps writes safe if the app is closed abruptly.
 */
function openDatabase(file) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  return db;
}

module.exports = { openDatabase };
