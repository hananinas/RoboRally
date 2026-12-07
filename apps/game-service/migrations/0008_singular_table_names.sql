-- migrate:up
-- One row, one name. SQLite rewrites the references to a renamed table for
-- us -- the foreign keys between them and the body of the layout trigger --
-- but not the names of the index and trigger themselves, so those are made
-- again.
ALTER TABLE maps RENAME TO map;
ALTER TABLE games RENAME TO game;
ALTER TABLE game_players RENAME TO game_player;
ALTER TABLE difficulties RENAME TO difficulty;
ALTER TABLE game_lengths RENAME TO game_length;

DROP INDEX game_players_by_user;
CREATE INDEX game_player_by_user ON game_player (user_id);

DROP TRIGGER maps_layout_immutable;
CREATE TRIGGER map_layout_immutable
BEFORE UPDATE OF layout ON map
FOR EACH ROW
WHEN NEW.layout IS NOT OLD.layout
BEGIN
  SELECT RAISE(ABORT, 'map.layout is immutable; insert a new map row instead');
END;

-- migrate:down
ALTER TABLE map RENAME TO maps;
ALTER TABLE game RENAME TO games;
ALTER TABLE game_player RENAME TO game_players;
ALTER TABLE difficulty RENAME TO difficulties;
ALTER TABLE game_length RENAME TO game_lengths;

DROP INDEX game_player_by_user;
CREATE INDEX game_players_by_user ON game_players (user_id);

DROP TRIGGER map_layout_immutable;
CREATE TRIGGER maps_layout_immutable
BEFORE UPDATE OF layout ON maps
FOR EACH ROW
WHEN NEW.layout IS NOT OLD.layout
BEGIN
  SELECT RAISE(ABORT, 'maps.layout is immutable; insert a new map row instead');
END;
