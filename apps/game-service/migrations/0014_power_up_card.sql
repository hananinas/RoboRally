-- Author: Abid - s252729

-- migrate:up transaction:false
-- The Power Up programming card (#198) is in every deck, so stored cards may hold it.
PRAGMA foreign_keys = off;

BEGIN;

CREATE TABLE card_new (
  card_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES seat (player_id),
  instruction TEXT NOT NULL CHECK (instruction IN (
    'MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN', 'POWER_UP',
    'AGAIN', 'SANDBOX_ROUTINE', 'WEASEL_ROUTINE', 'SPEED_ROUTINE', 'REPEAT_ROUTINE'
  )),
  pile TEXT NOT NULL CHECK (pile IN ('hand', 'draw', 'discard'))
) STRICT;

INSERT INTO card_new SELECT card_id, player_id, instruction, pile FROM card;

DROP INDEX card_by_player;
DROP TABLE card;

ALTER TABLE card_new RENAME TO card;

CREATE INDEX card_by_player ON card (player_id);

COMMIT;

PRAGMA foreign_keys = on;

-- migrate:down transaction:false
PRAGMA foreign_keys = off;

BEGIN;

CREATE TABLE card_old (
  card_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES seat (player_id),
  instruction TEXT NOT NULL CHECK (instruction IN (
    'MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN',
    'AGAIN', 'SANDBOX_ROUTINE', 'WEASEL_ROUTINE', 'SPEED_ROUTINE', 'REPEAT_ROUTINE'
  )),
  pile TEXT NOT NULL CHECK (pile IN ('hand', 'draw', 'discard'))
) STRICT;

-- Older code cannot read a Power Up card, so those cards go with the downgrade.
INSERT INTO card_old SELECT card_id, player_id, instruction, pile FROM card WHERE instruction <> 'POWER_UP';

DROP INDEX card_by_player;
DROP TABLE card;

ALTER TABLE card_old RENAME TO card;

CREATE INDEX card_by_player ON card (player_id);

COMMIT;

PRAGMA foreign_keys = on;
