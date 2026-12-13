-- Schema of the retired self-hosted server (backend/src/db.js and migrations at its last release),
-- kept so the history preview can be tested against synthetic snapshots.

CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  parent_name TEXT NOT NULL DEFAULT '',
  child_name TEXT NOT NULL DEFAULT '',
  child_pin TEXT NOT NULL DEFAULT '',
  star_balance INTEGER NOT NULL DEFAULT 0,
  lifetime_stars_earned INTEGER NOT NULL DEFAULT 0,
  current_streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_streak_date TEXT,
  settings TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_id TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  picture TEXT,
  created_at TEXT NOT NULL,
  family_id TEXT
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  star_value INTEGER NOT NULL DEFAULT 1,
  icon TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  recurrence TEXT NOT NULL DEFAULT '{}',
  start_time TEXT,
  end_time TEXT,
  category TEXT,
  requires_proof INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS periods (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  star_budget INTEGER NOT NULL DEFAULT 0,
  stars_earned INTEGER NOT NULL DEFAULT 0,
  stars_pending INTEGER NOT NULL DEFAULT 0,
  thresholds TEXT NOT NULL DEFAULT '{}',
  outcome TEXT
);

CREATE TABLE IF NOT EXISTS completions (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  period_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  task_name TEXT NOT NULL,
  task_star_value INTEGER NOT NULL DEFAULT 1,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  completed_at TEXT NOT NULL,
  reviewed_at TEXT,
  rejection_reason TEXT,
  on_time_bonus INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS completion_proofs (
  completion_id TEXT PRIMARY KEY REFERENCES completions(id) ON DELETE CASCADE,
  note TEXT,
  photo BLOB,
  CHECK ((note IS NULL) <> (photo IS NULL)),
  CHECK (length(note) BETWEEN 1 AND 500),
  CHECK (length(photo) BETWEEN 1 AND 786432)
);

CREATE TABLE IF NOT EXISTS rewards (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  star_cost INTEGER NOT NULL DEFAULT 1,
  icon TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  availability TEXT NOT NULL DEFAULT 'unlimited',
  quantity INTEGER,
  requires_approval INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS redemptions (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  reward_id TEXT NOT NULL,
  reward_name TEXT NOT NULL,
  star_cost INTEGER NOT NULL,
  redeemed_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  fulfilled_at TEXT
);

CREATE TABLE IF NOT EXISTS galo_schedule (
  family_id TEXT PRIMARY KEY,
  data TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS galo_news_state (
  family_id TEXT PRIMARY KEY,
  shown_ids TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS canguru_sessions (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  date TEXT NOT NULL,
  mode TEXT NOT NULL,
  total_questions INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  wrong INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  stars_earned INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT NOT NULL
);
CREATE TABLE app_migrations (version INTEGER PRIMARY KEY);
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
    

      ALTER TABLE periods ADD COLUMN imported_stars_earned INTEGER NOT NULL DEFAULT 0;
      UPDATE periods
      SET imported_stars_earned = MAX(0, stars_earned - COALESCE((
        SELECT SUM(task_star_value) FROM completions
        WHERE completions.family_id = periods.family_id AND completions.period_id = periods.id
        AND completions.status = 'approved'
      ), 0))
      WHERE status = 'active' AND stars_earned > 0;
      INSERT INTO app_migrations VALUES (2);
    INSERT INTO app_migrations VALUES (1);
