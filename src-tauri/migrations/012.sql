-- Email templates, the emails the person said they sent, and links saved for later.
-- The app never sends mail: an email is logged only after the person confirms
-- they sent it from Gmail or their own mail app.
CREATE TABLE template_categories (
  id TEXT PRIMARY KEY NOT NULL,
  track TEXT NOT NULL CHECK(track IN ('professional','academic')),
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
  position INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE templates (
  id TEXT PRIMARY KEY NOT NULL,
  category TEXT NOT NULL REFERENCES template_categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),
  subject TEXT NOT NULL CHECK(length(subject) <= 1000),
  body TEXT NOT NULL CHECK(length(body) <= 50000),
  follow_up INTEGER CHECK(follow_up IS NULL OR follow_up BETWEEN 1 AND 365),
  position INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE emails (
  id TEXT PRIMARY KEY NOT NULL,
  target TEXT NOT NULL,
  sent TEXT NOT NULL CHECK(sent GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  recipient TEXT NOT NULL CHECK(length(recipient) <= 1000),
  template TEXT NOT NULL CHECK(length(template) <= 400),
  subject TEXT NOT NULL CHECK(length(subject) <= 1000),
  body TEXT NOT NULL CHECK(length(body) <= 50000)
) STRICT;
CREATE INDEX emails_target ON emails(target);
CREATE TABLE saved_links (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('job','program')),
  url TEXT NOT NULL CHECK(length(url) BETWEEN 8 AND 2000),
  note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= 5000),
  apply_by TEXT NOT NULL DEFAULT '' CHECK(apply_by = '' OR apply_by GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  added TEXT NOT NULL CHECK(added GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- The record made from this link, or empty while it is still only saved.
  record TEXT NOT NULL DEFAULT ''
) STRICT;
PRAGMA user_version=12;
