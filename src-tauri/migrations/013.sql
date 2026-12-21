-- Named general CVs ("Data engineering", "AI/ML", "Research"…), each with every
-- file version ever uploaded. The newest version is the current one. Files
-- themselves stay in documents; removing a CV here never deletes a file.
CREATE TABLE cvs (
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 track TEXT NOT NULL CHECK(track IN ('professional','academic','both')),
 position INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE cv_versions (
 cv TEXT NOT NULL REFERENCES cvs(id) ON DELETE CASCADE,
 digest TEXT NOT NULL REFERENCES documents(digest) ON DELETE CASCADE,
 added TEXT NOT NULL,
 PRIMARY KEY(cv, digest)
) STRICT;
-- A template category can name the CV that usually goes with its emails.
CREATE TABLE category_cvs (
 category TEXT PRIMARY KEY NOT NULL REFERENCES template_categories(id) ON DELETE CASCADE,
 cv TEXT NOT NULL REFERENCES cvs(id) ON DELETE CASCADE
) STRICT;
-- The exact CV file that went with a logged email (empty when none).
ALTER TABLE emails ADD COLUMN cv TEXT NOT NULL DEFAULT '';
PRAGMA user_version=13;
