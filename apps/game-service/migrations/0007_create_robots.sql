-- migrate:up
CREATE TABLE robots (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  retired_at INTEGER
) STRICT;

INSERT INTO robots (id, name) VALUES
  ('tank', 'Tank'),
  ('fork-clamp', 'Fork Clamp');

-- migrate:down
DROP TABLE robots;
