CREATE TABLE users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
  guest INTEGER NOT NULL, pass TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
);
CREATE TABLE runs (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL, day TEXT NOT NULL, ranked INTEGER NOT NULL, status TEXT NOT NULL,
  salt TEXT NOT NULL, state TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL, finished_at INTEGER,
  placement TEXT, points INTEGER NOT NULL DEFAULT 0, team TEXT
);
CREATE UNIQUE INDEX runs_one_active ON runs(user_id, mode) WHERE status <> 'done';
CREATE INDEX runs_user_day ON runs(user_id, day, mode);
CREATE INDEX runs_day ON runs(day, mode, ranked, status);
CREATE INDEX runs_finished ON runs(finished_at);
CREATE TABLE matches (
  id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stage TEXT NOT NULL, won INTEGER NOT NULL, created_at INTEGER NOT NULL,
  longest_rally INTEGER NOT NULL, rating_gap REAL NOT NULL, top_scorer TEXT NOT NULL, top_points INTEGER NOT NULL,
  log BLOB NOT NULL
);
CREATE INDEX matches_run ON matches(run_id);
CREATE INDEX matches_user ON matches(user_id, won);
CREATE TABLE daily_field (day TEXT PRIMARY KEY, squads TEXT NOT NULL, built_at INTEGER NOT NULL);
CREATE TABLE submissions (
  run_id TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL, placement TEXT NOT NULL, points INTEGER NOT NULL, team TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX submissions_day ON submissions(day);
-- One row per run and kind: the primary key is what makes a second claim impossible.
CREATE TABLE rewards (
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE, kind TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL, day TEXT NOT NULL, points INTEGER NOT NULL, PRIMARY KEY (run_id, kind)
);
CREATE INDEX rewards_day ON rewards(day, mode);
CREATE INDEX rewards_user ON rewards(user_id);
CREATE TABLE usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, item_id TEXT NOT NULL,
  uses INTEGER NOT NULL, wins INTEGER NOT NULL, PRIMARY KEY (user_id, kind, item_id)
);
CREATE INDEX usage_kind ON usage(kind, item_id);
CREATE TABLE custom_players (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, player TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX custom_players_user ON custom_players(user_id);
