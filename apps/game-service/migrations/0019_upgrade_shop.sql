-- migrate:up
-- NULL identifies a game saved before upgrades existed, even if a newer
-- game has no cards left in the shop or either pile.
ALTER TABLE game ADD COLUMN replace_unsold INTEGER CHECK (replace_unsold IN (0, 1));

CREATE TABLE upgrade_card (
  game_id TEXT NOT NULL REFERENCES game (id) ON DELETE CASCADE,
  card_id TEXT NOT NULL,
  upgrade TEXT NOT NULL CHECK (upgrade IN ('RECHARGE', 'HOVER_UNIT')),
  pile TEXT NOT NULL CHECK (pile IN ('shop', 'draw', 'discard', 'owned')),
  player_id TEXT REFERENCES seat (player_id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  CHECK ((pile = 'owned') = (player_id IS NOT NULL)),
  PRIMARY KEY (game_id, card_id)
) STRICT;

-- migrate:down
DROP TABLE upgrade_card;
ALTER TABLE game DROP COLUMN replace_unsold;
