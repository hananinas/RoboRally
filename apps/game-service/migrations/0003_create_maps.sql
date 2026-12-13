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
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9Ii0wLjIxIC0wLjIxIDIxLjQyIDE1LjQyIj48cmVjdCB4PSIwIiB5PSIwIiB3aWR0aD0iMjEiIGhlaWdodD0iMTUiIGZpbGw9IiM2MDZhNzYiLz48cmVjdCB4PSIxMC4xMiIgeT0iNy4xMiIgd2lkdGg9IjAuNzYiIGhlaWdodD0iMC43NiIgZmlsbD0iI2E3OGJmYSIvPjxyZWN0IHg9IjkuMTIiIHk9IjcuMTIiIHdpZHRoPSIwLjc2IiBoZWlnaHQ9IjAuNzYiIGZpbGw9IiNhNzhiZmEiLz48cmVjdCB4PSI4LjEyIiB5PSI3LjEyIiB3aWR0aD0iMC43NiIgaGVpZ2h0PSIwLjc2IiBmaWxsPSIjYTc4YmZhIi8+PHJlY3QgeD0iNy4xMiIgeT0iNy4xMiIgd2lkdGg9IjAuNzYiIGhlaWdodD0iMC43NiIgZmlsbD0iI2E3OGJmYSIvPjxyZWN0IHg9IjYuMTIiIHk9IjcuMTIiIHdpZHRoPSIwLjc2IiBoZWlnaHQ9IjAuNzYiIGZpbGw9IiNhNzhiZmEiLz48cmVjdCB4PSI1LjEyIiB5PSI3LjEyIiB3aWR0aD0iMC43NiIgaGVpZ2h0PSIwLjc2IiBmaWxsPSIjYTc4YmZhIi8+PGNpcmNsZSBjeD0iMy41IiBjeT0iMy41IiByPSIwLjQ0IiBmaWxsPSIjZTVjMDRkIi8+PGNpcmNsZSBjeD0iMTcuNSIgY3k9IjMuNSIgcj0iMC40NCIgZmlsbD0iI2U1YzA0ZCIvPjxjaXJjbGUgY3g9IjMuNSIgY3k9IjExLjUiIHI9IjAuNDQiIGZpbGw9IiNlNWMwNGQiLz48Y2lyY2xlIGN4PSIxNy41IiBjeT0iMTEuNSIgcj0iMC40NCIgZmlsbD0iI2U1YzA0ZCIvPjxjaXJjbGUgY3g9IjEwLjUiIGN5PSIwLjUiIHI9IjAuNDQiIGZpbGw9IiNiMGI0YjgiLz48Y2lyY2xlIGN4PSIxMC41IiBjeT0iNi41IiByPSIwLjQ4IiBmaWxsPSIjYzc0ZjRmIi8+PHRleHQgeD0iMTAuNSIgeT0iNi41IiBmaWxsPSIjZmZmMWU5IiBmb250LWZhbWlseT0ic2Fucy1zZXJpZiIgZm9udC1zaXplPSIwLjc0IiBmb250LXdlaWdodD0iNzAwIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0iY2VudHJhbCI+MTwvdGV4dD48Y2lyY2xlIGN4PSI4LjUiIGN5PSI5LjUiIHI9IjAuNDgiIGZpbGw9IiNjNzRmNGYiLz48dGV4dCB4PSI4LjUiIHk9IjkuNSIgZmlsbD0iI2ZmZjFlOSIgZm9udC1mYW1pbHk9InNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMC43NCIgZm9udC13ZWlnaHQ9IjcwMCIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZG9taW5hbnQtYmFzZWxpbmU9ImNlbnRyYWwiPjI8L3RleHQ+PC9zdmc+',
  '{
    "area": [{ "x": 0, "y": 0, "width": 21, "height": 15 }],
    "antenna": { "x": 10, "y": 0, "angle": 1.5707963267948966 },
    "rebootTiles": [
      { "at": [3, 3], "direction": "EAST" },
      { "at": [17, 3], "direction": "WEST" },
      { "at": [3, 11], "direction": "EAST" },
      { "at": [17, 11], "direction": "WEST" }
    ],
    "walls": [],
    "startTiles": [[10, 7], [9, 7], [8, 7], [7, 7], [6, 7], [5, 7]],
    "checkpoints": [[10, 6], [8, 9]]
  }'
);

INSERT INTO maps (id, name, icon, layout) VALUES (
  'd04a8035-abc8-4a5e-bffb-18f968043095',
  'Test Map',
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9Ii0wLjIxIC0wLjIxIDE2LjQyIDE1LjQyIj48cmVjdCB4PSIwIiB5PSIwIiB3aWR0aD0iMTYiIGhlaWdodD0iMTUiIGZpbGw9IiM2MDZhNzYiLz48cmVjdCB4PSIzIiB5PSIzIiB3aWR0aD0iMSIgaGVpZ2h0PSIxIiBmaWxsPSIjMTIxNjFhIi8+PHJlY3QgeD0iMTMiIHk9IjQiIHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiMxMjE2MWEiLz48cmVjdCB4PSIxMiIgeT0iNyIgd2lkdGg9IjEiIGhlaWdodD0iMSIgZmlsbD0iIzEyMTYxYSIvPjxyZWN0IHg9IjE1IiB5PSI5IiB3aWR0aD0iMSIgaGVpZ2h0PSIxIiBmaWxsPSIjMTIxNjFhIi8+PHJlY3QgeD0iNSIgeT0iMTAiIHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiMxMjE2MWEiLz48cmVjdCB4PSIxMiIgeT0iMTEiIHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiMxMjE2MWEiLz48cmVjdCB4PSI4LjEyIiB5PSI3LjEyIiB3aWR0aD0iMC43NiIgaGVpZ2h0PSIwLjc2IiBmaWxsPSIjYTc4YmZhIi8+PHJlY3QgeD0iMy4xMiIgeT0iOC4xMiIgd2lkdGg9IjAuNzYiIGhlaWdodD0iMC43NiIgZmlsbD0iI2E3OGJmYSIvPjxyZWN0IHg9IjEwLjEyIiB5PSIxMy4xMiIgd2lkdGg9IjAuNzYiIGhlaWdodD0iMC43NiIgZmlsbD0iI2E3OGJmYSIvPjxyZWN0IHg9IjEuMTIiIHk9IjQuMTIiIHdpZHRoPSIwLjc2IiBoZWlnaHQ9IjAuNzYiIGZpbGw9IiNhNzhiZmEiLz48cmVjdCB4PSIxMC4xMiIgeT0iMy4xMiIgd2lkdGg9IjAuNzYiIGhlaWdodD0iMC43NiIgZmlsbD0iI2E3OGJmYSIvPjxyZWN0IHg9IjUuMTIiIHk9IjEyLjEyIiB3aWR0aD0iMC43NiIgaGVpZ2h0PSIwLjc2IiBmaWxsPSIjYTc4YmZhIi8+PHJlY3QgeD0iNC4wNiIgeT0iNy4wNiIgd2lkdGg9IjAuODgiIGhlaWdodD0iMC44OCIgZmlsbD0iIzMwMzk0MiIvPjxwb2x5bGluZSBwb2ludHM9IjQuNTEsNy4zNSA0LjYyLDcuNSA0LjUxLDcuNjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzcwY2U4OCIgc3Ryb2tlLXdpZHRoPSIwLjEiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxyZWN0IHg9IjUuMDYiIHk9IjcuMDYiIHdpZHRoPSIwLjg4IiBoZWlnaHQ9IjAuODgiIGZpbGw9IiMzMDM5NDIiLz48cG9seWxpbmUgcG9pbnRzPSI1LjUxLDcuMzUgNS42Miw3LjUgNS41MSw3LjY1IiBmaWxsPSJub25lIiBzdHJva2U9IiM3MGNlODgiIHN0cm9rZS13aWR0aD0iMC4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cmVjdCB4PSI2LjA2IiB5PSI3LjA2IiB3aWR0aD0iMC44OCIgaGVpZ2h0PSIwLjg4IiBmaWxsPSIjMzAzOTQyIi8+PHBvbHlsaW5lIHBvaW50cz0iNi42NSw3LjUxIDYuNSw3LjYyIDYuMzUsNy41MSIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjNzBjZTg4IiBzdHJva2Utd2lkdGg9IjAuMSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHJlY3QgeD0iNi4wNiIgeT0iOC4wNiIgd2lkdGg9IjAuODgiIGhlaWdodD0iMC44OCIgZmlsbD0iIzMwMzk0MiIvPjxwb2x5bGluZSBwb2ludHM9IjYuNjUsOC41MSA2LjUsOC42MiA2LjM1LDguNTEiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzcwY2U4OCIgc3Ryb2tlLXdpZHRoPSIwLjEiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxyZWN0IHg9IjYuMDYiIHk9IjkuMDYiIHdpZHRoPSIwLjg4IiBoZWlnaHQ9IjAuODgiIGZpbGw9IiMzMDM5NDIiLz48cG9seWxpbmUgcG9pbnRzPSI2LjQ5LDkuNjUgNi4zOCw5LjUgNi40OSw5LjM1IiBmaWxsPSJub25lIiBzdHJva2U9IiM3MGNlODgiIHN0cm9rZS13aWR0aD0iMC4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cmVjdCB4PSI1LjA2IiB5PSI5LjA2IiB3aWR0aD0iMC44OCIgaGVpZ2h0PSIwLjg4IiBmaWxsPSIjMzAzOTQyIi8+PHBvbHlsaW5lIHBvaW50cz0iNS40OSw5LjY1IDUuMzgsOS41IDUuNDksOS4zNSIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjNzBjZTg4IiBzdHJva2Utd2lkdGg9IjAuMSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHJlY3QgeD0iNC4wNiIgeT0iOS4wNiIgd2lkdGg9IjAuODgiIGhlaWdodD0iMC44OCIgZmlsbD0iIzMwMzk0MiIvPjxwb2x5bGluZSBwb2ludHM9IjQuMzUsOS40OSA0LjUsOS4zOCA0LjY1LDkuNDkiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzcwY2U4OCIgc3Ryb2tlLXdpZHRoPSIwLjEiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxyZWN0IHg9IjQuMDYiIHk9IjguMDYiIHdpZHRoPSIwLjg4IiBoZWlnaHQ9IjAuODgiIGZpbGw9IiMzMDM5NDIiLz48cG9seWxpbmUgcG9pbnRzPSI0LjM1LDguNDkgNC41LDguMzggNC42NSw4LjQ5IiBmaWxsPSJub25lIiBzdHJva2U9IiM3MGNlODgiIHN0cm9rZS13aWR0aD0iMC4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48Y2lyY2xlIGN4PSI5LjUiIGN5PSI2LjUiIHI9IjAuNDYiIGZpbGw9IiNiMGI0YjgiLz48Y2lyY2xlIGN4PSI5LjUiIGN5PSI2LjUiIHI9IjAuMTciIGZpbGw9IiM2MDZhNzYiLz48cG9seWdvbiBwb2ludHM9IjkuNzEsNi4xOSA5LjQ1LDYuMzQ1MDAwMDAwMDAwMDAxIDkuNDUsNi4wMzUiIGZpbGw9IiM0Y2FmNzAiLz48Y2lyY2xlIGN4PSIxMS41IiBjeT0iOC41IiByPSIwLjQ2IiBmaWxsPSIjYjBiNGI4Ii8+PGNpcmNsZSBjeD0iMTEuNSIgY3k9IjguNSIgcj0iMC4xNyIgZmlsbD0iIzYwNmE3NiIvPjxwb2x5Z29uIHBvaW50cz0iMTEuMjksOC4xOSAxMS41NSw4LjAzNSAxMS41NSw4LjM0NDk5OTk5OTk5OTk5OSIgZmlsbD0iI2M3NGY0ZiIvPjxjaXJjbGUgY3g9IjEzLjUiIGN5PSIyLjUiIHI9IjAuNDQiIGZpbGw9IiNlNWMwNGQiLz48Y2lyY2xlIGN4PSIyLjUiIGN5PSI2LjUiIHI9IjAuNDQiIGZpbGw9IiNlNWMwNGQiLz48Y2lyY2xlIGN4PSIxMC41IiBjeT0iMTAuNSIgcj0iMC40NCIgZmlsbD0iI2U1YzA0ZCIvPjxjaXJjbGUgY3g9IjIuNSIgY3k9IjEzLjUiIHI9IjAuNDQiIGZpbGw9IiNlNWMwNGQiLz48Y2lyY2xlIGN4PSIxMC41IiBjeT0iMC41IiByPSIwLjQ0IiBmaWxsPSIjYjBiNGI4Ii8+PGNpcmNsZSBjeD0iMTAuNSIgY3k9IjYuNSIgcj0iMC40OCIgZmlsbD0iI2M3NGY0ZiIvPjx0ZXh0IHg9IjEwLjUiIHk9IjYuNSIgZmlsbD0iI2ZmZjFlOSIgZm9udC1mYW1pbHk9InNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMC43NCIgZm9udC13ZWlnaHQ9IjcwMCIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZG9taW5hbnQtYmFzZWxpbmU9ImNlbnRyYWwiPjE8L3RleHQ+PGNpcmNsZSBjeD0iOC41IiBjeT0iOS41IiByPSIwLjQ4IiBmaWxsPSIjYzc0ZjRmIi8+PHRleHQgeD0iOC41IiB5PSI5LjUiIGZpbGw9IiNmZmYxZTkiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjAuNzQiIGZvbnQtd2VpZ2h0PSI3MDAiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGRvbWluYW50LWJhc2VsaW5lPSJjZW50cmFsIj4yPC90ZXh0PjxyZWN0IHg9IjEiIHk9IjAuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxLjc5IiB5PSIxIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMS43OSIgeT0iMiIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjIiIHk9IjAuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSI0IiB5PSIwLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMy43OSIgeT0iMSIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjQiIHk9IjEuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIzLjc5IiB5PSIyIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iNCIgeT0iMi43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjYiIHk9IjAuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSI1Ljc5IiB5PSIxIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iNiIgeT0iMS43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjYiIHk9IjIuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSI2Ljc5IiB5PSIyIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iOCIgeT0iMC43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjguNzkiIHk9IjEiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSI4Ljc5IiB5PSIyIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iOSIgeT0iMC43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjgiIHk9IjUuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSI3IiB5PSI1Ljc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iNiIgeT0iNS43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjYiIHk9IjUuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSI3Ljc5IiB5PSIxMCIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjguNzkiIHk9IjEwIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iNy43OSIgeT0iMTEiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSI4Ljc5IiB5PSIxMSIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjcuNzkiIHk9IjEyIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iOCIgeT0iMTIuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSI4Ljc5IiB5PSIxMiIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjEyIiB5PSIwLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTEuNzkiIHk9IjIiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxMiIgeT0iMy43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjEyLjc5IiB5PSI1IiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTIiIHk9IjYuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxMS43OSIgeT0iNyIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjExLjc5IiB5PSI5IiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTIiIHk9IjkuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxMiIgeT0iMTEuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxMi43OSIgeT0iMTEiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxMiIgeT0iMTIuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxMi43OSIgeT0iMTMiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxNCIgeT0iMC43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjEzLjc5IiB5PSIxIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTQiIHk9IjEuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxNC43OSIgeT0iMSIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjE0IiB5PSIyLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTQiIHk9IjMuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxMy43OSIgeT0iNSIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjE0Ljc5IiB5PSI1IiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTMuNzkiIHk9IjciIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxNCIgeT0iNy43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjE0Ljc5IiB5PSI3IiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTQiIHk9IjguNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxNCIgeT0iOS43OSIgd2lkdGg9IjEiIGhlaWdodD0iMC40MiIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjE0Ljc5IiB5PSI5IiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTQiIHk9IjEwLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTMuNzkiIHk9IjExIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTQiIHk9IjExLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTQiIHk9IjEyLjc5IiB3aWR0aD0iMSIgaGVpZ2h0PSIwLjQyIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTMuNzkiIHk9IjEzIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMTQuNzkiIHk9IjEzIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMC43OSIgeT0iMTAiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIyLjc5IiB5PSIxMCIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjMuNzkiIHk9IjEwIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMC43OSIgeT0iMTIiIHdpZHRoPSIwLjQyIiBoZWlnaHQ9IjEiIGZpbGw9IiNlMmNjMDQiLz48cmVjdCB4PSIxLjc5IiB5PSIxMiIgd2lkdGg9IjAuNDIiIGhlaWdodD0iMSIgZmlsbD0iI2UyY2MwNCIvPjxyZWN0IHg9IjIuNzkiIHk9IjEyIiB3aWR0aD0iMC40MiIgaGVpZ2h0PSIxIiBmaWxsPSIjZTJjYzA0Ii8+PHJlY3QgeD0iMyIgeT0iMTIuNzkiIHdpZHRoPSIxIiBoZWlnaHQ9IjAuNDIiIGZpbGw9IiNlMmNjMDQiLz48L3N2Zz4=',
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
    "rebootTiles": [
      { "at": [13, 2], "direction": "WEST" },
      { "at": [2, 6], "direction": "EAST" },
      { "at": [10, 10], "direction": "WEST" },
      { "at": [2, 13], "direction": "EAST" }
    ],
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

UPDATE maps SET retired_at = unixepoch() * 1000
WHERE id IN ('b5d60245-1b28-4970-ab36-4ed34ea6f621', 'd04a8035-abc8-4a5e-bffb-18f968043095');

-- migrate:down
DROP TRIGGER maps_layout_immutable;
DROP TABLE maps;
