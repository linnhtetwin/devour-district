-- How many players are on each board, so the bottom of the board can be numbered without
-- counting every row. Triggers keep it in step: one extra write when a player joins a board,
-- none when an existing best improves (an upsert that updates fires no INSERT trigger).
CREATE TABLE board_counts (
  period TEXT PRIMARY KEY,
  players INTEGER NOT NULL
) WITHOUT ROWID;

INSERT INTO board_counts (period, players) SELECT period, COUNT(*) FROM bests GROUP BY period;

CREATE TRIGGER bests_joined AFTER INSERT ON bests BEGIN
  INSERT INTO board_counts (period, players) VALUES (NEW.period, 1)
    ON CONFLICT (period) DO UPDATE SET players = players + 1;
END;

CREATE TRIGGER bests_removed AFTER DELETE ON bests BEGIN
  UPDATE board_counts SET players = players - 1 WHERE period = OLD.period;
END;
