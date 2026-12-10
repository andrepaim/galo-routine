'use strict';

const { mkdtempSync, rmSync } = require('fs');
const { tmpdir } = require('os');
const { join } = require('path');
const Database = require('better-sqlite3');

test('legacy web fixture keeps existing balances, periods, and history through repeated startup', () => {
  const dir = mkdtempSync(join(tmpdir(), 'galo-migration-'));
  const file = join(dir, 'legacy.sqlite');
  const previousPath = process.env.DB_PATH;
  const original = new Database(file);
  original.exec(`
    CREATE TABLE families (
      id TEXT PRIMARY KEY, parent_name TEXT NOT NULL DEFAULT '', child_name TEXT NOT NULL DEFAULT '',
      child_pin TEXT NOT NULL DEFAULT '', star_balance INTEGER NOT NULL DEFAULT 0,
      lifetime_stars_earned INTEGER NOT NULL DEFAULT 0, current_streak INTEGER NOT NULL DEFAULT 0,
      best_streak INTEGER NOT NULL DEFAULT 0, last_streak_date TEXT, settings TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE periods (
      id TEXT PRIMARY KEY, family_id TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active', star_budget INTEGER NOT NULL DEFAULT 0, stars_earned INTEGER NOT NULL DEFAULT 0,
      stars_pending INTEGER NOT NULL DEFAULT 0, thresholds TEXT NOT NULL DEFAULT '{}', outcome TEXT
    );
    CREATE TABLE completions (
      id TEXT PRIMARY KEY, family_id TEXT NOT NULL, period_id TEXT NOT NULL, task_id TEXT NOT NULL, task_name TEXT NOT NULL,
      task_star_value INTEGER NOT NULL DEFAULT 1, date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      completed_at TEXT NOT NULL, reviewed_at TEXT, rejection_reason TEXT, on_time_bonus INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE redemptions (
      id TEXT PRIMARY KEY, family_id TEXT NOT NULL, reward_id TEXT NOT NULL, reward_name TEXT NOT NULL, star_cost INTEGER NOT NULL,
      redeemed_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', fulfilled_at TEXT
    );
    INSERT INTO families (id, parent_name, child_name, child_pin, star_balance, lifetime_stars_earned, best_streak)
    VALUES ('migration-family', 'Pai', 'Bia', '1111', 32, 55, 4);
    INSERT INTO periods (id, family_id, start_date, end_date, status, star_budget, stars_earned, outcome)
    VALUES ('historic-period', 'migration-family', '2026-01-04T03:00:00.000Z', '2026-01-11T02:59:59.999Z', 'completed', 10, 9, 'reward');
    INSERT INTO periods (id, family_id, start_date, end_date, status, star_budget, stars_earned)
    VALUES ('legacy-open', 'migration-family', '2026-01-11T03:00:00.000Z', '2026-01-18T02:59:59.999Z', 'active', 20, 12);
    INSERT INTO completions (id, family_id, period_id, task_id, task_name, task_star_value, date, status, completed_at)
    VALUES ('task_2026-01-07', 'migration-family', 'historic-period', 'task', 'Leitura', 3,
      '2026-01-08T01:00:00.000Z', 'approved', '2026-01-08T01:00:00.000Z'),
      ('open-task_2026-01-14', 'migration-family', 'legacy-open', 'task', 'Leitura', 3,
        '2026-01-14T21:00:00.000Z', 'approved', '2026-01-14T21:00:00.000Z'),
      ('open-task_2026-01-15', 'migration-family', 'legacy-open', 'task', 'Leitura', 4,
        '2026-01-15T21:00:00.000Z', 'pending', '2026-01-15T21:00:00.000Z');
    INSERT INTO redemptions (id, family_id, reward_id, reward_name, star_cost, redeemed_at)
    VALUES ('old-request', 'migration-family', 'reward', 'Cinema', 7, '2026-01-08T12:00:00.000Z');
  `);
  original.close();
  process.env.DB_PATH = file;
  try {
    jest.isolateModules(() => {
      const db = require('../src/db');
      expect(db.prepare("SELECT * FROM families WHERE id = 'migration-family'").get()).toMatchObject({
        star_balance: 32, lifetime_stars_earned: 55, best_streak: 4,
        parent_pin_hash: null, time_zone: 'America/Sao_Paulo',
      });
      expect(db.prepare("SELECT * FROM periods WHERE id = 'historic-period'").get()).toMatchObject({
        start_day: '2026-01-04', end_day: '2026-01-10', stars_earned: 9, outcome: 'reward',
      });
      expect(db.prepare("SELECT * FROM completions WHERE id = 'task_2026-01-07'").get()).toMatchObject({
        local_date: '2026-01-07', status: 'approved', task_star_value: 3,
      });
      expect(db.prepare("SELECT * FROM periods WHERE id = 'legacy-open'").get()).toMatchObject({
        stars_earned: 12, imported_stars_earned: 9,
      });
      expect(db.prepare("SELECT * FROM redemptions WHERE id = 'old-request'").get()).toMatchObject({
        status: 'pending', star_cost: 7, reserved_stars: 0, reserved_quantity: 0,
      });
      db.close();
    });
    jest.isolateModules(() => {
      const db = require('../src/db');
      const { reviewCompletion, reviewRedemption } = require('../src/services/commands');
      const { closePeriod } = require('../src/services/periods');
      const approval = reviewCompletion('migration-family', 'open-task_2026-01-15', 'approve', 'migration-approve');
      expect(reviewCompletion('migration-family', 'open-task_2026-01-15', 'approve', 'migration-approve')).toEqual(approval);
      expect(closePeriod.immediate('migration-family', 'legacy-open')).toMatchObject({
        stars_earned: 16, stars_pending: 0, status: 'completed', outcome: 'reward',
      });
      const fulfillment = reviewRedemption('migration-family', 'old-request', 'fulfill', 'migration-fulfill');
      expect(reviewRedemption('migration-family', 'old-request', 'fulfill', 'migration-fulfill')).toEqual(fulfillment);
      expect(db.prepare('SELECT kind, amount, balance_after FROM star_ledger ORDER BY rowid').all()).toEqual([
        { kind: 'opening_balance', amount: 32, balance_after: 32 },
        { kind: 'task_approved', amount: 4, balance_after: 36 },
        { kind: 'reward_fulfilled', amount: -7, balance_after: 29 },
      ]);
      db.close();
    });
  } finally {
    if (previousPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = previousPath;
    rmSync(dir, { recursive: true, force: true });
  }
});
