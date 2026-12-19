CREATE TABLE privacy_rules (
    id INTEGER PRIMARY KEY CHECK(id=1),
    policy TEXT NOT NULL
) STRICT;
PRAGMA user_version=5;
