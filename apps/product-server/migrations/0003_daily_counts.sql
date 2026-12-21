-- Daily totals that outlive the 24-hour room notes: rooms, hosts, returning hosts, games played.
-- Counts only; nothing in here names a person, an IP or a room.
CREATE TABLE daily_counts (
  day TEXT NOT NULL,      -- UTC date, YYYY-MM-DD
  key TEXT NOT NULL,      -- rooms, rooms:free, rooms:pass, hosts, hosts:returning, games, game:<id>
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, key)
);
