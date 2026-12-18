-- Author: Nathan Dane - s244832

-- migrate:up transaction:false
-- Saved games may contain damage cards in any card pile.
PRAGMA foreign_keys = off;

BEGIN;

CREATE TABLE card_new (
  card_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES seat (player_id),
  instruction TEXT NOT NULL CHECK (instruction IN (
    'MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN', 'POWER_UP',
    'AGAIN', 'SANDBOX_ROUTINE', 'WEASEL_ROUTINE', 'SPEED_ROUTINE', 'REPEAT_ROUTINE',
    'SPAM', 'TROJAN_HORSE', 'WORM', 'VIRUS'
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
    'MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN', 'POWER_UP',
    'AGAIN', 'SANDBOX_ROUTINE', 'WEASEL_ROUTINE', 'SPEED_ROUTINE', 'REPEAT_ROUTINE'
  )),
  pile TEXT NOT NULL CHECK (pile IN ('hand', 'draw', 'discard'))
) STRICT;

-- The previous schema cannot store damage cards.
INSERT INTO card_old SELECT card_id, player_id, instruction, pile FROM card WHERE instruction NOT IN ('SPAM', 'TROJAN_HORSE', 'WORM', 'VIRUS');

DROP INDEX card_by_player;
DROP TABLE card;

ALTER TABLE card_old RENAME TO card;

CREATE INDEX card_by_player ON card (player_id);

COMMIT;

PRAGMA foreign_keys = on;
