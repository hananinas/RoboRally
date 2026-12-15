-- migrate:up
ALTER TABLE robot RENAME TO robot_design;

-- migrate:down
ALTER TABLE robot_design RENAME TO robot;
