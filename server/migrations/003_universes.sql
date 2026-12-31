-- Runs and matches of the other universes. The volleyball tables are not touched.
CREATE TABLE u_runs (
  id TEXT PRIMARY KEY, universe TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id), mode TEXT NOT NULL, day TEXT NOT NULL, ranked INTEGER NOT NULL,
  salt TEXT NOT NULL, state TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, place TEXT, points INTEGER NOT NULL DEFAULT 0, started_at INTEGER NOT NULL, finished_at INTEGER
) STRICT;
CREATE UNIQUE INDEX u_runs_active ON u_runs(universe, user_id, mode) WHERE done = 0;
CREATE UNIQUE INDEX u_runs_ranked ON u_runs(universe, user_id, mode, day) WHERE ranked = 1;
CREATE INDEX u_runs_day ON u_runs(universe, day) WHERE ranked = 1;
CREATE TABLE u_matches (
  id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES u_runs(id), user_id TEXT NOT NULL, universe TEXT NOT NULL, stage TEXT NOT NULL, won INTEGER, goals INTEGER NOT NULL, against INTEGER NOT NULL, log BLOB NOT NULL, created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX u_matches_run ON u_matches(run_id);
CREATE INDEX u_matches_user ON u_matches(universe, user_id);
