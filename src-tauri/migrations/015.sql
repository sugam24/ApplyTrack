-- Letters written for one academic record: a statement of purpose, a
-- motivation letter, a research proposal… Each keeps every version, as a
-- file, as text written in ApplyTrack, or both. A version marked as
-- submitted is the one that went with the application; it is never changed.
CREATE TABLE letters (
 id TEXT PRIMARY KEY NOT NULL,
 record TEXT NOT NULL REFERENCES academics(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(length(kind) BETWEEN 1 AND 80),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','final')),
 word_limit INTEGER NOT NULL DEFAULT 0 CHECK(word_limit BETWEEN 0 AND 100000),
 added TEXT NOT NULL,
 position INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE letter_versions (
 id TEXT PRIMARY KEY NOT NULL,
 letter TEXT NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
 file TEXT NOT NULL DEFAULT '',
 text TEXT NOT NULL DEFAULT '' CHECK(length(text) <= 200000),
 added TEXT NOT NULL,
 submitted TEXT NOT NULL DEFAULT '',
 note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= 500)
) STRICT;
CREATE INDEX letter_records ON letters(record);
CREATE INDEX letter_history ON letter_versions(letter);
PRAGMA user_version=15;
