-- migrate:up transaction:false
-- SQLite cannot ADD CONSTRAINT, so the foreign key to maps needs the table
-- rebuild. The column rename and the UUID translation ride along in the same
-- copy. Foreign keys must be off because game_players references games, and
-- dropping the parent counts as deleting its rows; that pragma is a no-op
-- inside a transaction, hence transaction:false.
PRAGMA foreign_keys = off;

BEGIN;

CREATE TABLE games_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  map_id TEXT NOT NULL REFERENCES maps (id),
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'finished', 'aborted')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  finished_at INTEGER,
  winner_player_id TEXT,
  round_count INTEGER NOT NULL,
  schema_version INTEGER NOT NULL,
  state TEXT NOT NULL
) STRICT;

-- No ELSE: an unexpected map_name yields NULL and the NOT NULL constraint fails
-- the migration rather than silently storing an unresolvable reference.
INSERT INTO games_new
SELECT
  id,
  name,
  CASE map_name
    WHEN 'empty-map' THEN 'b5d60245-1b28-4970-ab36-4ed34ea6f621'
    WHEN 'test-map' THEN 'd04a8035-abc8-4a5e-bffb-18f968043095'
  END,
  status,
  created_at,
  updated_at,
  finished_at,
  winner_player_id,
  round_count,
  schema_version,
  state
FROM games;

DROP TABLE games;

ALTER TABLE games_new RENAME TO games;

COMMIT;

PRAGMA foreign_keys = on;

-- migrate:down transaction:false
PRAGMA foreign_keys = off;

BEGIN;

CREATE TABLE games_old (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  map_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'finished', 'aborted')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  finished_at INTEGER,
  winner_player_id TEXT,
  round_count INTEGER NOT NULL,
  schema_version INTEGER NOT NULL,
  state TEXT NOT NULL
) STRICT;

INSERT INTO games_old
SELECT
  id,
  name,
  CASE map_id
    WHEN 'b5d60245-1b28-4970-ab36-4ed34ea6f621' THEN 'empty-map'
    WHEN 'd04a8035-abc8-4a5e-bffb-18f968043095' THEN 'test-map'
  END,
  status,
  created_at,
  updated_at,
  finished_at,
  winner_player_id,
  round_count,
  schema_version,
  state
FROM games;

DROP TABLE games;

ALTER TABLE games_old RENAME TO games;

COMMIT;

PRAGMA foreign_keys = on;
