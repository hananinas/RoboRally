-- migrate:up
CREATE TABLE maps (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  layout TEXT NOT NULL CHECK (json_valid(layout)),
  retired_at INTEGER
) STRICT;

-- A stored game rebuilds its board from the layout it was played on, so a layout
-- may never change. Superseding a map means inserting a new row and retiring the
-- old one, which leaves every games.map_id still pointing at the board it used.
CREATE TRIGGER maps_layout_immutable
BEFORE UPDATE OF layout ON maps
FOR EACH ROW
WHEN NEW.layout IS NOT OLD.layout
BEGIN
  SELECT RAISE(ABORT, 'maps.layout is immutable; insert a new map row instead');
END;

INSERT INTO maps (id, name, icon, layout) VALUES (
  'b5d60245-1b28-4970-ab36-4ed34ea6f621',
  'Empty Map',
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzIDMiPjxyZWN0IHdpZHRoPSIzIiBoZWlnaHQ9IjMiIGZpbGw9IiM2YjcyODAiLz48cGF0aCBkPSJNMSAwVjNNMiAwVjNNMCAxSDNNMCAySDMiIHN0cm9rZT0iI2QxZDVkYiIgc3Ryb2tlLXdpZHRoPSIwLjA1Ii8+PC9zdmc+',
  '{
    "area": [{ "x": 0, "y": 0, "width": 21, "height": 15 }],
    "antenna": { "x": 10, "y": 0, "angle": 1.5707963267948966 },
    "rebootTiles": [[3, 3], [17, 3], [3, 11], [17, 11]],
    "walls": [],
    "startTiles": [[10, 7], [9, 7], [8, 7], [7, 7], [6, 7], [5, 7]],
    "checkpoints": [[10, 6], [8, 9]]
  }'
);

INSERT INTO maps (id, name, icon, layout) VALUES (
  'd04a8035-abc8-4a5e-bffb-18f968043095',
  'Test Map',
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0IDMiPjxyZWN0IHdpZHRoPSI0IiBoZWlnaHQ9IjMiIGZpbGw9IiM2YjcyODAiLz48cGF0aCBkPSJNMSAwVjNNMiAwVjNNMyAwVjNNMCAxSDRNMCAySDQiIHN0cm9rZT0iI2QxZDVkYiIgc3Ryb2tlLXdpZHRoPSIwLjA1Ii8+PHJlY3QgeD0iMC4zNSIgeT0iMS4wMiIgd2lkdGg9IjMuMyIgaGVpZ2h0PSIwLjk2IiByeD0iMC4xMiIgZmlsbD0iIzFmMjkzNyIgZmlsbC1vcGFjaXR5PSIwLjg4Ii8+PHRleHQgeD0iMiIgeT0iMS43MiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZmlsbD0iI2ZmZiIgZm9udC1mYW1pbHk9IkFyaWFsLHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMC42NCIgZm9udC13ZWlnaHQ9IjcwMCIgbGV0dGVyLXNwYWNpbmc9IjAuMDQiPlRFU1Q8L3RleHQ+PC9zdmc+',
  '{
    "area": [{ "x": 0, "y": 0, "width": 16, "height": 15 }],
    "antenna": { "x": 10, "y": 0, "angle": 1.5707963267948966 },
    "pits": [[3, 3], [13, 4], [12, 7], [15, 9], [5, 10], [12, 11]],
    "gears": [
      { "at": [9, 6], "rotation": "CLOCKWISE" },
      { "at": [11, 8], "rotation": "COUNTERCLOCKWISE" }
    ],
    "conveyors": [
      { "at": [4, 7], "speed": 1, "layout": "from-right", "direction": "EAST" },
      { "at": [5, 7], "speed": 1, "layout": "straight", "direction": "EAST" },
      { "at": [6, 7], "speed": 1, "layout": "from-right", "direction": "SOUTH" },
      { "at": [6, 8], "speed": 1, "layout": "straight", "direction": "SOUTH" },
      { "at": [6, 9], "speed": 1, "layout": "from-right", "direction": "WEST" },
      { "at": [5, 9], "speed": 1, "layout": "straight", "direction": "WEST" },
      { "at": [4, 9], "speed": 1, "layout": "from-right", "direction": "NORTH" },
      { "at": [4, 8], "speed": 1, "layout": "straight", "direction": "NORTH" }
    ],
    "rebootTiles": [[13, 2], [2, 6], [10, 10], [2, 13]],
    "checkpoints": [[10, 6], [8, 9]],
    "startTiles": [[8, 7], [3, 8], [10, 13], [1, 4], [10, 3], [5, 12]],
    "walls": [
      { "at": [1, 1], "directions": ["NORTH", "EAST"] },
      { "at": [1, 2], "directions": ["EAST"] },
      { "at": [2, 1], "directions": ["NORTH"] },
      { "at": [4, 1], "directions": ["NORTH", "WEST"] },
      { "at": [4, 2], "directions": ["NORTH", "WEST", "SOUTH"] },
      { "at": [6, 1], "directions": ["NORTH", "WEST", "SOUTH"] },
      { "at": [6, 2], "directions": ["SOUTH", "EAST"] },
      { "at": [8, 1], "directions": ["NORTH", "EAST"] },
      { "at": [8, 2], "directions": ["EAST"] },
      { "at": [9, 1], "directions": ["NORTH"] },
      { "at": [8, 5], "directions": ["SOUTH"] },
      { "at": [7, 6], "directions": ["NORTH"] },
      { "at": [6, 5], "directions": ["SOUTH"] },
      { "at": [6, 6], "directions": ["NORTH"] },
      { "at": [8, 10], "directions": ["WEST", "EAST"] },
      { "at": [8, 11], "directions": ["WEST", "EAST"] },
      { "at": [8, 12], "directions": ["WEST", "SOUTH", "EAST"] },
      { "at": [12, 0], "directions": [] },
      { "at": [12, 1], "directions": ["NORTH"] },
      { "at": [12, 2], "directions": ["WEST"] },
      { "at": [12, 3], "directions": ["SOUTH"] },
      { "at": [12, 5], "directions": ["EAST"] },
      { "at": [12, 7], "directions": ["NORTH", "WEST"] },
      { "at": [12, 9], "directions": ["WEST", "SOUTH"] },
      { "at": [12, 11], "directions": ["SOUTH", "EAST"] },
      { "at": [12, 13], "directions": ["NORTH", "EAST"] },
      { "at": [14, 1], "directions": ["NORTH", "WEST", "SOUTH", "EAST"] },
      { "at": [14, 3], "directions": ["NORTH", "SOUTH"] },
      { "at": [14, 5], "directions": ["WEST", "EAST"] },
      { "at": [14, 7], "directions": ["WEST", "SOUTH", "EAST"] },
      { "at": [14, 9], "directions": ["NORTH", "SOUTH", "EAST"] },
      { "at": [14, 11], "directions": ["NORTH", "WEST", "SOUTH"] },
      { "at": [14, 13], "directions": ["NORTH", "WEST", "EAST"] },
      { "at": [1, 10], "directions": ["WEST"] },
      { "at": [3, 10], "directions": ["WEST", "EAST"] },
      { "at": [1, 12], "directions": ["WEST", "EAST"] },
      { "at": [3, 12], "directions": ["WEST", "SOUTH"] }
    ]
  }'
);

-- migrate:down
DROP TRIGGER maps_layout_immutable;
DROP TABLE maps;
