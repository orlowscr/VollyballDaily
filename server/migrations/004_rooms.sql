-- Online rooms. A room and its matches are deleted when nobody has been in it for a while.
CREATE TABLE rooms (
  code TEXT PRIMARY KEY, state TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, touched_at INTEGER NOT NULL
) STRICT;
CREATE INDEX rooms_touched ON rooms(touched_at);
CREATE TABLE room_members (
  user_id TEXT NOT NULL REFERENCES users(id), code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE, PRIMARY KEY (user_id, code)
) STRICT;
CREATE INDEX room_members_code ON room_members(code);
CREATE TABLE room_matches (
  id TEXT PRIMARY KEY, code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE, stage TEXT NOT NULL, log BLOB NOT NULL
) STRICT;
CREATE INDEX room_matches_code ON room_matches(code);
