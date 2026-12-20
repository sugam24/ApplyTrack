-- Each stored document is also kept as a normal, unencrypted file in the
-- visible Documents folder. The path is relative to that folder.
CREATE TABLE document_files (
 digest TEXT PRIMARY KEY NOT NULL REFERENCES documents(digest) ON DELETE CASCADE,
 path TEXT NOT NULL UNIQUE
) STRICT;
PRAGMA user_version=8;
