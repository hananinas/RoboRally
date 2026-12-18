-- Author: Abid - s252729

-- migrate:up
-- Each player's energy reserve (#198). Games saved before energy existed resume
-- with the starting five.
ALTER TABLE seat ADD COLUMN energy INTEGER NOT NULL DEFAULT 5 CHECK (energy >= 0);

-- The energy tiles of a game that still hold their cube. A cube taken by a robot
-- loses its row and never comes back.
CREATE TABLE energy_cube (
  game_id TEXT NOT NULL REFERENCES game (id),
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  PRIMARY KEY (game_id, x, y)
) STRICT;

-- Nobody could take a cube before this migration, so every saved game still has
-- one on each energy tile of its map.
INSERT INTO energy_cube (game_id, x, y)
SELECT game.id, json_extract(tile.value, '$[0]'), json_extract(tile.value, '$[1]')
FROM game
JOIN map ON map.id = game.map_id
JOIN json_each(map.layout, '$.energySpaces') AS tile;

-- migrate:down
DROP TABLE energy_cube;
ALTER TABLE seat DROP COLUMN energy;
