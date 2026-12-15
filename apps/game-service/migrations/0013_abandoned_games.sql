-- migrate:up transaction:false
PRAGMA foreign_keys = off;

BEGIN;

CREATE TABLE game_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  map_id TEXT NOT NULL REFERENCES map (id),
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'finished', 'abandoned', 'aborted')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  finished_at INTEGER,
  winner_player_id TEXT REFERENCES seat (player_id),
  round_count INTEGER NOT NULL
) STRICT;

INSERT INTO game_new
SELECT id, name, map_id, status, created_at, updated_at, finished_at, winner_player_id, round_count
FROM game;

DROP TABLE game;

ALTER TABLE game_new RENAME TO game;

COMMIT;

PRAGMA foreign_keys = on;

-- migrate:down transaction:false
PRAGMA foreign_keys = off;

BEGIN;

CREATE TABLE game_old (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  map_id TEXT NOT NULL REFERENCES map (id),
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'finished', 'aborted')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  finished_at INTEGER,
  winner_player_id TEXT REFERENCES seat (player_id),
  round_count INTEGER NOT NULL
) STRICT;

INSERT INTO game_old
SELECT
  id, name, map_id,
  CASE status WHEN 'abandoned' THEN 'aborted' ELSE status END,
  created_at, updated_at, finished_at, winner_player_id, round_count
FROM game;

DROP TABLE game;

ALTER TABLE game_old RENAME TO game;

COMMIT;

PRAGMA foreign_keys = on;
