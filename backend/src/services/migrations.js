'use strict';

const { randomUUID } = require('crypto');
const { calendarDay } = require('./calendar');

function migrateLegacySchema(db) {
  db.transaction(() => {
    db.exec('CREATE TABLE IF NOT EXISTS app_migrations (version INTEGER PRIMARY KEY)');
    if (db.prepare('SELECT 1 FROM app_migrations WHERE version = 1').get()) return;
    db.exec(`
      ALTER TABLE families ADD COLUMN parent_pin_hash TEXT;
      ALTER TABLE families ADD COLUMN time_zone TEXT NOT NULL DEFAULT 'America/Sao_Paulo';
      ALTER TABLE completions ADD COLUMN local_date TEXT;
      ALTER TABLE periods ADD COLUMN start_day TEXT;
      ALTER TABLE periods ADD COLUMN end_day TEXT;
      ALTER TABLE redemptions ADD COLUMN reserved_stars INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE redemptions ADD COLUMN reserved_quantity INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE device_sessions (
        token_hash TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id),
        role TEXT NOT NULL CHECK(role IN ('parent', 'child')),
        name TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE device_pairings (
        code_hash TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id),
        role TEXT NOT NULL CHECK(role IN ('parent', 'child')),
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE parent_grants (
        token_hash TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id),
        session_hash TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE auth_attempts (
        scope TEXT PRIMARY KEY,
        attempts INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE family_commands (
        family_id TEXT NOT NULL REFERENCES families(id),
        command_id TEXT NOT NULL,
        operation TEXT NOT NULL,
        response TEXT NOT NULL,
        PRIMARY KEY (family_id, command_id)
      );
      CREATE TABLE star_ledger (
        id TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id),
        kind TEXT NOT NULL,
        reference_id TEXT NOT NULL,
        amount INTEGER NOT NULL,
        balance_after INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (family_id, kind, reference_id)
      );
      CREATE INDEX star_ledger_family ON star_ledger(family_id);
      CREATE INDEX completions_family_date ON completions(family_id, task_id, local_date);
      CREATE INDEX completions_family_status ON completions(family_id, status);
      CREATE INDEX redemptions_family_status ON redemptions(family_id, status);
      CREATE INDEX periods_family_days ON periods(family_id, start_day, end_day);
    `);
    const families = db.prepare('SELECT id, time_zone, star_balance FROM families').all();
    const setDate = db.prepare('UPDATE completions SET local_date = ? WHERE id = ?');
    const setPeriod = db.prepare('UPDATE periods SET start_day = ?, end_day = ? WHERE id = ?');
    const opening = db.prepare(`
      INSERT INTO star_ledger (id, family_id, kind, reference_id, amount, balance_after, created_at)
      VALUES (?, ?, 'opening_balance', ?, ?, ?, ?)
    `);
    for (const family of families) {
      opening.run(randomUUID(), family.id, family.id, family.star_balance, family.star_balance, new Date().toISOString());
      for (const row of db.prepare('SELECT id, date FROM completions WHERE family_id = ?').all(family.id)) {
        // Legacy web IDs encoded the local calendar date separately from the UTC timestamp.
        const idDate = row.id.match(/_(\d{4}-\d{2}-\d{2})$/)?.[1];
        setDate.run(idDate || calendarDay(row.date, family.time_zone), row.id);
      }
      for (const row of db.prepare('SELECT id, start_date, end_date FROM periods WHERE family_id = ?').all(family.id)) {
        setPeriod.run(calendarDay(row.start_date, family.time_zone), calendarDay(row.end_date, family.time_zone), row.id);
      }
    }
    db.prepare('INSERT INTO app_migrations VALUES (1)').run();
  }).immediate();
}

function migrate(db) {
  migrateLegacySchema(db);
  db.transaction(() => {
    if (db.prepare('SELECT 1 FROM app_migrations WHERE version = 2').get()) return;
    // Some imported periods carry earned stars without every corresponding approved row.
    // Keep that difference in the period and leave the saved household balance intact.
    db.exec(`
      ALTER TABLE periods ADD COLUMN imported_stars_earned INTEGER NOT NULL DEFAULT 0;
      UPDATE periods
      SET imported_stars_earned = MAX(0, stars_earned - COALESCE((
        SELECT SUM(task_star_value) FROM completions
        WHERE completions.family_id = periods.family_id AND completions.period_id = periods.id
        AND completions.status = 'approved'
      ), 0))
      WHERE status = 'active' AND stars_earned > 0;
      INSERT INTO app_migrations VALUES (2);
    `);
  }).immediate();
}

module.exports = { migrate };
