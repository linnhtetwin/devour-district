-- Leaner leaderboard for the D1 free plan (5M rows read, 100k rows written, 5 GB a day).
--
-- * Run tickets are now signed by the Worker instead of stored, so starting a game writes nothing.
-- * The per-post history (scores) is gone: only each player's best is kept.
-- * bests is a WITHOUT ROWID table, so each row lives in one b-tree instead of two, and the
--   rank index includes updated_at, so the top 20 is read straight from the index.
-- Existing best scores are kept.

DROP TABLE IF EXISTS runs;
DROP TABLE IF EXISTS scores;

CREATE TABLE bests_lean (
  period TEXT NOT NULL,
  player_key TEXT NOT NULL,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  level INTEGER NOT NULL,
  best_combo INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (period, player_key)
) WITHOUT ROWID;

INSERT INTO bests_lean (period, player_key, name, score, level, best_combo, updated_at)
  SELECT period, player_key, name, score, level, best_combo, updated_at FROM bests;
DROP TABLE bests;
ALTER TABLE bests_lean RENAME TO bests;
CREATE INDEX bests_rank ON bests (period, score DESC, updated_at);
