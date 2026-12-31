-- The cast and the player format changed. Accounts, points, placements and boards stay; runs and
-- replays from before are kept but marked old, and unfinished ones are closed as abandoned.
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
ALTER TABLE runs ADD COLUMN old INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN old INTEGER NOT NULL DEFAULT 0;
UPDATE runs SET status = 'done', placement = 'abandoned', finished_at = started_at WHERE status <> 'done';
UPDATE runs SET old = 1;
UPDATE matches SET old = 1;
-- Built by the server for one day at a time; today's is built again with the new cast.
DELETE FROM daily_field;
