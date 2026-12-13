-- Timed-mode leaderboard.

-- One row per Timed game started. A score can only be posted once per run,
-- and only after the run has lasted about as long as a real game.
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  started_at INTEGER NOT NULL,
  ip_hash TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS runs_by_ip ON runs (ip_hash, started_at);
CREATE INDEX IF NOT EXISTS runs_by_time ON runs (started_at);

-- Every posted score, kept for moderation.
CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL UNIQUE,
  player_key TEXT NOT NULL,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  level INTEGER NOT NULL,
  eaten INTEGER NOT NULL,
  best_combo INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  ip_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS scores_by_player ON scores (player_key, created_at);

-- Each player's best score, all time (period 'all') and per week (period 'week-YYYY-MM-DD',
-- the Monday the week starts, UTC). The leaderboard reads only this table.
CREATE TABLE IF NOT EXISTS bests (
  period TEXT NOT NULL,
  player_key TEXT NOT NULL,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  level INTEGER NOT NULL,
  best_combo INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (period, player_key)
);
CREATE INDEX IF NOT EXISTS bests_rank ON bests (period, score DESC);
