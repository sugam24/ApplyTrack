CREATE TABLE academics (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('University','Professor','PhD','Scholarship')),
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 250),
  status TEXT NOT NULL,
  body TEXT NOT NULL,
  archived INTEGER NOT NULL CHECK(archived IN (0,1))
) STRICT;
CREATE TABLE academic_links (
  source TEXT NOT NULL REFERENCES academics(id) ON DELETE CASCADE,
  target TEXT NOT NULL REFERENCES academics(id) ON DELETE CASCADE,
  PRIMARY KEY(source,target),
  CHECK(source<>target)
) STRICT;
CREATE INDEX academic_incoming ON academic_links(target);
PRAGMA user_version=3;
