-- migrate:up
-- The client sets --robot-colour on every robot it draws. The tank sprite still read the old --tank-colour,
-- which nothing sets, so the tank always showed its red fallback. Read --robot-colour in every sprite.
UPDATE robot_design
SET sprite = replace(
  replace(sprite, 'var(--robot-colour, var(--tank-colour, #c74f4f))', 'var(--robot-colour, #c74f4f)'),
  'var(--tank-colour, #c74f4f)', 'var(--robot-colour, #c74f4f)'
);

-- migrate:down
-- Nothing to undo: the old sprites ignored the player's colour.
