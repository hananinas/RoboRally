-- migrate:up
-- NULL identifies a game saved before upgrades existed, even if a newer
-- game has no cards left in the shop or either pile.
ALTER TABLE game ADD COLUMN replace_unsold INTEGER CHECK (replace_unsold IN (0, 1));

CREATE TABLE upgrade_card (
  game_id TEXT NOT NULL REFERENCES game (id) ON DELETE CASCADE,
  card_id TEXT NOT NULL,
  upgrade TEXT NOT NULL CHECK (upgrade IN ('RECHARGE', 'HOVER_UNIT',
    'FIREWALL', 'MEMORY_STICK', 'DOUBLE_BARREL_LASER', 'SANDBOX_ROUTINE', 'WEASEL_ROUTINE', 'SPEED_ROUTINE', 'REPEAT_ROUTINE', 'ENERGY_ROUTINE')),
  pile TEXT NOT NULL CHECK (pile IN ('shop', 'draw', 'discard', 'owned')),
  player_id TEXT REFERENCES seat (player_id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  CHECK ((pile = 'owned') = (player_id IS NOT NULL)),
  PRIMARY KEY (game_id, card_id)
) STRICT;

CREATE TABLE card_new (
  card_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES seat (player_id),
  instruction TEXT NOT NULL CHECK (instruction IN (
    'MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN', 'POWER_UP',
    'AGAIN', 'SANDBOX_ROUTINE', 'WEASEL_ROUTINE', 'ENERGY_ROUTINE', 'SPEED_ROUTINE', 'REPEAT_ROUTINE',
    'SPAM', 'TROJAN_HORSE', 'WORM', 'VIRUS'
  )),
  pile TEXT NOT NULL CHECK (pile IN ('hand', 'draw', 'discard'))
) STRICT;
INSERT INTO card_new SELECT * FROM card;
DROP TABLE card;
ALTER TABLE card_new RENAME TO card;
CREATE INDEX card_by_player ON card (player_id);

-- migrate:down
CREATE TABLE card_old (
  card_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES seat (player_id),
  instruction TEXT NOT NULL CHECK (instruction IN (
    'MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN', 'POWER_UP',
    'AGAIN', 'SANDBOX_ROUTINE', 'WEASEL_ROUTINE', 'SPEED_ROUTINE', 'REPEAT_ROUTINE',
    'SPAM', 'TROJAN_HORSE', 'WORM', 'VIRUS'
  )),
  pile TEXT NOT NULL CHECK (pile IN ('hand', 'draw', 'discard'))
) STRICT;
UPDATE card SET instruction = 'POWER_UP' WHERE instruction = 'ENERGY_ROUTINE';
INSERT INTO card_old SELECT * FROM card;
DROP TABLE card;
ALTER TABLE card_old RENAME TO card;
CREATE INDEX card_by_player ON card (player_id);

DROP TABLE upgrade_card;
ALTER TABLE game DROP COLUMN replace_unsold;
