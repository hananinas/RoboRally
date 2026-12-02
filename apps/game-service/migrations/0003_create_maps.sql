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
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9Ii0wLjIxIC0wLjIxIDIxLjQyIDE1LjQyIj48cmVjdCB4PSIwIiB5PSIwIiB3aWR0aD0iMjEiIGhlaWdodD0iMTUiIGZpbGw9IiM0YjU1NjMiLz48cmVjdCB4PSIxMC4xMiIgeT0iNy4xMiIgd2lkdGg9IjAuNzYiIGhlaWdodD0iMC43NiIgZmlsbD0iI2E3OGJmYSIvPjxyZWN0IHg9IjkuMTIiIHk9IjcuMTIiIHdpZHRoPSIwLjc2IiBoZWlnaHQ9IjAuNzYiIGZpbGw9IiNhNzhiZmEiLz48cmVjdCB4PSI4LjEyIiB5PSI3LjEyIiB3aWR0aD0iMC43NiIgaGVpZ2h0PSIwLjc2IiBmaWxsPSIjYTc4YmZhIi8+PHJlY3QgeD0iNy4xMiIgeT0iNy4xMiIgd2lkdGg9IjAuNzYiIGhlaWdodD0iMC43NiIgZmlsbD0iI2E3OGJmYSIvPjxyZWN0IHg9IjYuMTIiIHk9IjcuMTIiIHdpZHRoPSIwLjc2IiBoZWlnaHQ9IjAuNzYiIGZpbGw9IiNhNzhiZmEiLz48cmVjdCB4PSI1LjEyIiB5PSI3LjEyIiB3aWR0aD0iMC43NiIgaGVpZ2h0PSIwLjc2IiBmaWxsPSIjYTc4YmZhIi8+PGNpcmNsZSBjeD0iMy41IiBjeT0iMy41IiByPSIwLjQ0IiBmaWxsPSIjZjU5ZTBiIi8+PGNpcmNsZSBjeD0iMTcuNSIgY3k9IjMuNSIgcj0iMC40NCIgZmlsbD0iI2Y1OWUwYiIvPjxjaXJjbGUgY3g9IjMuNSIgY3k9IjExLjUiIHI9IjAuNDQiIGZpbGw9IiNmNTllMGIiLz48Y2lyY2xlIGN4PSIxNy41IiBjeT0iMTEuNSIgcj0iMC40NCIgZmlsbD0iI2Y1OWUwYiIvPjxjaXJjbGUgY3g9IjEwLjUiIGN5PSIwLjUiIHI9IjAuNDQiIGZpbGw9IiNlNWU3ZWIiLz48Y2lyY2xlIGN4PSIxMC41IiBjeT0iNi41IiByPSIwLjQ4IiBmaWxsPSIjZWY0NDQ0Ii8+PGNpcmNsZSBjeD0iOC41IiBjeT0iOS41IiByPSIwLjQ4IiBmaWxsPSIjZWY0NDQ0Ii8+PC9zdmc+',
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
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9Ii0wLjIxIC0wLjIxIDE2LjQyIDE1LjQyIj48cmVjdCB4PSIwIiB5PSIwIiB3aWR0aD0iMTYiIGhlaWdodD0iMTUiIGZpbGw9IiM0YjU1NjMiLz48cmVjdCB4PSIzIiB5PSIzIiB3aWR0aD0iMSIgaGVpZ2h0PSIxIiBmaWxsPSIjMTExODI3Ii8+PHJlY3QgeD0iMTMiIHk9IjQiIHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiMxMTE4MjciLz48cmVjdCB4PSIxMiIgeT0iNyIgd2lkdGg9IjEiIGhlaWdodD0iMSIgZmlsbD0iIzExMTgyNyIvPjxyZWN0IHg9IjE1IiB5PSI5IiB3aWR0aD0iMSIgaGVpZ2h0PSIxIiBmaWxsPSIjMTExODI3Ii8+PHJlY3QgeD0iNSIgeT0iMTAiIHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiMxMTE4MjciLz48cmVjdCB4PSIxMiIgeT0iMTEiIHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiMxMTE4MjciLz48cmVjdCB4PSI4LjEyIiB5PSI3LjEyIiB3aWR0aD0iMC43NiIgaGVpZ2h0PSIwLjc2IiBmaWxsPSIjYTc4YmZhIi8+PHJlY3QgeD0iMy4xMiIgeT0iOC4xMiIgd2lkdGg9IjAuNzYiIGhlaWdodD0iMC43NiIgZmlsbD0iI2E3OGJmYSIvPjxyZWN0IHg9IjEwLjEyIiB5PSIxMy4xMiIgd2lkdGg9IjAuNzYiIGhlaWdodD0iMC43NiIgZmlsbD0iI2E3OGJmYSIvPjxyZWN0IHg9IjEuMTIiIHk9IjQuMTIiIHdpZHRoPSIwLjc2IiBoZWlnaHQ9IjAuNzYiIGZpbGw9IiNhNzhiZmEiLz48cmVjdCB4PSIxMC4xMiIgeT0iMy4xMiIgd2lkdGg9IjAuNzYiIGhlaWdodD0iMC43NiIgZmlsbD0iI2E3OGJmYSIvPjxyZWN0IHg9IjUuMTIiIHk9IjEyLjEyIiB3aWR0aD0iMC43NiIgaGVpZ2h0PSIwLjc2IiBmaWxsPSIjYTc4YmZhIi8+PHJlY3QgeD0iNC4wNiIgeT0iNy4wNiIgd2lkdGg9IjAuODgiIGhlaWdodD0iMC44OCIgZmlsbD0iIzRhZGU4MCIvPjxyZWN0IHg9IjUuMDYiIHk9IjcuMDYiIHdpZHRoPSIwLjg4IiBoZWlnaHQ9IjAuODgiIGZpbGw9IiM0YWRlODAiLz48cmVjdCB4PSI2LjA2IiB5PSI3LjA2IiB3aWR0aD0iMC44OCIgaGVpZ2h0PSIwLjg4IiBmaWxsPSIjNGFkZTgwIi8+PHJlY3QgeD0iNi4wNiIgeT0iOC4wNiIgd2lkdGg9IjAuODgiIGhlaWdodD0iMC44OCIgZmlsbD0iIzRhZGU4MCIvPjxyZWN0IHg9IjYuMDYiIHk9IjkuMDYiIHdpZHRoPSIwLjg4IiBoZWlnaHQ9IjAuODgiIGZpbGw9IiM0YWRlODAiLz48cmVjdCB4PSI1LjA2IiB5PSI5LjA2IiB3aWR0aD0iMC44OCIgaGVpZ2h0PSIwLjg4IiBmaWxsPSIjNGFkZTgwIi8+PHJlY3QgeD0iNC4wNiIgeT0iOS4wNiIgd2lkdGg9IjAuODgiIGhlaWdodD0iMC44OCIgZmlsbD0iIzRhZGU4MCIvPjxyZWN0IHg9IjQuMDYiIHk9IjguMDYiIHdpZHRoPSIwLjg4IiBoZWlnaHQ9IjAuODgiIGZpbGw9IiM0YWRlODAiLz48Y2lyY2xlIGN4PSI5LjUiIGN5PSI2LjUiIHI9IjAuNDgiIGZpbGw9IiM5Y2EzYWYiLz48Y2lyY2xlIGN4PSIxMS41IiBjeT0iOC41IiByPSIwLjQ4IiBmaWxsPSIjOWNhM2FmIi8+PGNpcmNsZSBjeD0iMTMuNSIgY3k9IjIuNSIgcj0iMC40NCIgZmlsbD0iI2Y1OWUwYiIvPjxjaXJjbGUgY3g9IjIuNSIgY3k9IjYuNSIgcj0iMC40NCIgZmlsbD0iI2Y1OWUwYiIvPjxjaXJjbGUgY3g9IjEwLjUiIGN5PSIxMC41IiByPSIwLjQ0IiBmaWxsPSIjZjU5ZTBiIi8+PGNpcmNsZSBjeD0iMi41IiBjeT0iMTMuNSIgcj0iMC40NCIgZmlsbD0iI2Y1OWUwYiIvPjxjaXJjbGUgY3g9IjEwLjUiIGN5PSIwLjUiIHI9IjAuNDQiIGZpbGw9IiNlNWU3ZWIiLz48Y2lyY2xlIGN4PSIxMC41IiBjeT0iNi41IiByPSIwLjQ4IiBmaWxsPSIjZWY0NDQ0Ii8+PGNpcmNsZSBjeD0iOC41IiBjeT0iOS41IiByPSIwLjQ4IiBmaWxsPSIjZWY0NDQ0Ii8+PHJlY3QgeD0iMSIgeT0iMC43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjEuNzkiIHk9IjEiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxLjc5IiB5PSIyIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMiIgeT0iMC43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjQiIHk9IjAuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIzLjc5IiB5PSIxIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iNCIgeT0iMS43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjMuNzkiIHk9IjIiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSI0IiB5PSIyLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iNiIgeT0iMC43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjUuNzkiIHk9IjEiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSI2IiB5PSIxLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iNiIgeT0iMi43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjYuNzkiIHk9IjIiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSI4IiB5PSIwLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iOC43OSIgeT0iMSIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjguNzkiIHk9IjIiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSI5IiB5PSIwLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iOCIgeT0iNS43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjciIHk9IjUuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSI2IiB5PSI1Ljc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iNiIgeT0iNS43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjcuNzkiIHk9IjEwIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iOC43OSIgeT0iMTAiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSI3Ljc5IiB5PSIxMSIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjguNzkiIHk9IjExIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iNy43OSIgeT0iMTIiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSI4IiB5PSIxMi43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjguNzkiIHk9IjEyIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMTIiIHk9IjAuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxMS43OSIgeT0iMiIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjEyIiB5PSIzLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMTIuNzkiIHk9IjUiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxMiIgeT0iNi43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjExLjc5IiB5PSI3IiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMTEuNzkiIHk9IjkiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxMiIgeT0iOS43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjEyIiB5PSIxMS43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjEyLjc5IiB5PSIxMSIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjEyIiB5PSIxMi43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjEyLjc5IiB5PSIxMyIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjE0IiB5PSIwLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMTMuNzkiIHk9IjEiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxNCIgeT0iMS43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjE0Ljc5IiB5PSIxIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMTQiIHk9IjIuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxNCIgeT0iMy43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjEzLjc5IiB5PSI1IiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMTQuNzkiIHk9IjUiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxMy43OSIgeT0iNyIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjE0IiB5PSI3Ljc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMTQuNzkiIHk9IjciIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxNCIgeT0iOC43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjE0IiB5PSI5Ljc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMTQuNzkiIHk9IjkiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxNCIgeT0iMTAuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxMy43OSIgeT0iMTEiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxNCIgeT0iMTEuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxNCIgeT0iMTIuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxMy43OSIgeT0iMTMiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIxNC43OSIgeT0iMTMiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIwLjc5IiB5PSIxMCIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjIuNzkiIHk9IjEwIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMy43OSIgeT0iMTAiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIwLjc5IiB5PSIxMiIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2ZhY2MxNSIvPjxyZWN0IHg9IjEuNzkiIHk9IjEyIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZmFjYzE1Ii8+PHJlY3QgeD0iMi43OSIgeT0iMTIiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNmYWNjMTUiLz48cmVjdCB4PSIzIiB5PSIxMi43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2ZhY2MxNSIvPjwvc3ZnPg==',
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
