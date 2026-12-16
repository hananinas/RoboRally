-- migrate:up
-- Preserve immutable layouts for saved games. Interpret the three- and two-digit
-- plates in the 2016 Game Guide (pp. 17–23) as odd and even on 2A and 4B.
-- The unnumbered panels on 1A and 3A keep their all-register schedule.
-- In each original layout's pushPanels order, O = odd, E = even, A = all.
CREATE TEMP TABLE revisions (old_id TEXT, new_id TEXT, schedule TEXT);
INSERT INTO revisions VALUES
  -- High Octane
  ('77a16137-997c-4c94-a9f0-32d08f489323', 'b4de769a-151c-4c1d-ad4c-5f11b454f55b', 'EE'),
  -- Passing Lane
  ('c8afb628-3da8-464b-be3e-0c7e41863d47', '36f22665-068e-4e7d-9817-606c3bdcabde', 'EE'),
  -- Chop Shop Challenge
  ('d1e3a607-540b-42c0-ba3a-3746bc669a0e', '2ddb0686-b39e-46fc-97b7-f8f2212a9c3d', 'OOEEOEEOEEOOAA'),
  -- Death Trap
  ('d3ed29c5-e80c-4bb8-8bf6-ec32940236c5', 'e82a7815-7236-4f84-a15e-9a438c974e35', 'OOEEOEEOEEOO'),
  -- Pilgrimage
  ('5fe5519f-7c1e-4a0a-9611-f614e7129901', 'c8f392a9-717a-4628-a3ce-1a6cf95c7137', 'EE'),
  -- Burn Run
  ('380d4dc5-01f4-4578-a8d4-270d287de071', 'f6809181-88b3-49a2-ae9f-6111919e0124', 'AAEE');

INSERT INTO map (id, name, icon, layout, difficulty_id, game_length_id)
SELECT new_id, name, icon, json_set(layout, '$.pushPanels', (
  SELECT json_group_array(json_set(value, '$.activeRegisters', json(
    CASE substr(schedule, key + 1, 1)
      WHEN 'O' THEN '[1,3,5]'
      WHEN 'E' THEN '[2,4]'
      WHEN 'A' THEN '[1,2,3,4,5]'
    END
  )))
  FROM json_each(layout, '$.pushPanels')
)), difficulty_id, game_length_id
FROM map JOIN revisions ON id = old_id;

UPDATE map SET retired_at = unixepoch() WHERE id IN (SELECT old_id FROM revisions);
DROP TABLE revisions;

-- migrate:down
DELETE FROM map WHERE id IN (
  'b4de769a-151c-4c1d-ad4c-5f11b454f55b',
  '36f22665-068e-4e7d-9817-606c3bdcabde',
  '2ddb0686-b39e-46fc-97b7-f8f2212a9c3d',
  'e82a7815-7236-4f84-a15e-9a438c974e35',
  'c8f392a9-717a-4628-a3ce-1a6cf95c7137',
  'f6809181-88b3-49a2-ae9f-6111919e0124'
);
UPDATE map SET retired_at = NULL WHERE id IN (
  '77a16137-997c-4c94-a9f0-32d08f489323',
  'c8afb628-3da8-464b-be3e-0c7e41863d47',
  'd1e3a607-540b-42c0-ba3a-3746bc669a0e',
  'd3ed29c5-e80c-4bb8-8bf6-ec32940236c5',
  '5fe5519f-7c1e-4a0a-9611-f614e7129901',
  '380d4dc5-01f4-4578-a8d4-270d287de071'
);
