-- migrate:up
CREATE TABLE upgrade_card_new (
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
INSERT INTO upgrade_card_new SELECT * FROM upgrade_card;
DROP TABLE upgrade_card;
ALTER TABLE upgrade_card_new RENAME TO upgrade_card;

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

CREATE TABLE upgrade_card_old (
  game_id TEXT NOT NULL REFERENCES game (id) ON DELETE CASCADE,
  card_id TEXT NOT NULL,
  upgrade TEXT NOT NULL CHECK (upgrade IN ('RECHARGE', 'HOVER_UNIT')),
  pile TEXT NOT NULL CHECK (pile IN ('shop', 'draw', 'discard', 'owned')),
  player_id TEXT REFERENCES seat (player_id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  CHECK ((pile = 'owned') = (player_id IS NOT NULL)),
  PRIMARY KEY (game_id, card_id)
) STRICT;
INSERT INTO upgrade_card_old SELECT * FROM upgrade_card WHERE upgrade IN ('RECHARGE', 'HOVER_UNIT');
DROP TABLE upgrade_card;
ALTER TABLE upgrade_card_old RENAME TO upgrade_card;
