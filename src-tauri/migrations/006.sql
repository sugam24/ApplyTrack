-- Device-local only. Never copied to portable archives or snapshots.
CREATE TABLE gmail_session (
  id INTEGER PRIMARY KEY CHECK (id=1),
  state TEXT NOT NULL
) STRICT;
PRAGMA user_version=6;
