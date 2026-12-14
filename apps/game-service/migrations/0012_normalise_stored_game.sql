-- migrate:up
DROP INDEX game_player_by_user;
DROP TABLE game_player;
DROP TABLE game;

CREATE TABLE game (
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

CREATE TABLE seat (
  player_id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES game (id),
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  color_hex TEXT NOT NULL REFERENCES color (hex),
  robot_design_id TEXT NOT NULL REFERENCES robot_design (id),
  position_x INTEGER NOT NULL,
  position_y INTEGER NOT NULL,
  orientation TEXT NOT NULL CHECK (orientation IN ('NORTH', 'EAST', 'SOUTH', 'WEST')),
  last_checkpoint INTEGER NOT NULL,
  left_at INTEGER
) STRICT;

CREATE INDEX seat_by_game ON seat (game_id);
CREATE INDEX seat_by_user ON seat (user_id);

CREATE TABLE card (
  card_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES seat (player_id),
  instruction TEXT NOT NULL CHECK (instruction IN (
    'MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN',
    'AGAIN', 'SANDBOX_ROUTINE', 'WEASEL_ROUTINE', 'SPEED_ROUTINE', 'REPEAT_ROUTINE'
  )),
  pile TEXT NOT NULL CHECK (pile IN ('hand', 'draw', 'discard'))
) STRICT;

CREATE INDEX card_by_player ON card (player_id);

-- migrate:down
DROP INDEX card_by_player;
DROP TABLE card;
DROP INDEX seat_by_user;
DROP INDEX seat_by_game;
DROP TABLE seat;
DROP TABLE game;

CREATE TABLE game (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  map_id TEXT NOT NULL REFERENCES map (id),
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'finished', 'aborted')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  finished_at INTEGER,
  winner_player_id TEXT,
  round_count INTEGER NOT NULL,
  schema_version INTEGER NOT NULL,
  state TEXT NOT NULL
) STRICT;

CREATE TABLE game_player (
  game_id TEXT NOT NULL REFERENCES game (id),
  player_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  left_at INTEGER,
  PRIMARY KEY (game_id, player_id)
) STRICT;

CREATE INDEX game_player_by_user ON game_player (user_id);
