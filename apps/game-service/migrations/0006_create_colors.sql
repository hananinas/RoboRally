-- migrate:up
CREATE TABLE colors (
  hex TEXT PRIMARY KEY CHECK (hex GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'),
  name TEXT NOT NULL,
  retired_at INTEGER
) STRICT;

INSERT INTO colors (hex, name) VALUES
  ('#4d8deb', 'Blue'),
  ('#e55f5f', 'Red'),
  ('#ffc107', 'Yellow'),
  ('#4caf70', 'Green'),
  ('#a67de0', 'Purple'),
  ('#db79a8', 'Pink');

-- migrate:down
DROP TABLE colors;
