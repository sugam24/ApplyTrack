-- CV drops: a CV left with a company that has no matching opening right now.
-- Dropping again later adds another row, so every earlier drop and the CV
-- used for it stay visible.
CREATE TABLE cv_drops (
  id TEXT PRIMARY KEY NOT NULL,
  company TEXT NOT NULL CHECK(length(trim(company)) BETWEEN 1 AND 250),
  dropped TEXT NOT NULL CHECK(dropped GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  status TEXT NOT NULL CHECK(status IN ('Dropped','Acknowledged','In touch','Interview','Offer','Not now','No response')),
  cv TEXT NOT NULL DEFAULT '' CHECK(length(cv) <= 50000),
  url TEXT NOT NULL DEFAULT '' CHECK(length(url) <= 2000),
  website TEXT NOT NULL DEFAULT '' CHECK(length(website) <= 2000),
  interest TEXT NOT NULL DEFAULT '' CHECK(length(interest) <= 1000),
  contact TEXT NOT NULL DEFAULT '' CHECK(length(contact) <= 500),
  notes TEXT NOT NULL DEFAULT '' CHECK(length(notes) <= 20000),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1))
) STRICT;
-- Reference numbers gain D1, D2… for drops. The table is rebuilt to widen its
-- check; existing numbers are copied unchanged.
DROP TRIGGER job_serial;
DROP TRIGGER academic_serial;
CREATE TABLE serials_v10 (
  target TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('J','A','D')),
  n INTEGER NOT NULL CHECK(n>0),
  UNIQUE(kind,n)
) STRICT;
INSERT INTO serials_v10 SELECT target,kind,n FROM serials ORDER BY rowid;
DROP TABLE serials;
ALTER TABLE serials_v10 RENAME TO serials;
CREATE TRIGGER job_serial AFTER INSERT ON jobs BEGIN
  INSERT OR IGNORE INTO serials VALUES(new.id,'J',(SELECT coalesce(max(n),0)+1 FROM serials WHERE kind='J'));
END;
CREATE TRIGGER academic_serial AFTER INSERT ON academics BEGIN
  INSERT OR IGNORE INTO serials VALUES(new.id,'A',(SELECT coalesce(max(n),0)+1 FROM serials WHERE kind='A'));
END;
CREATE TRIGGER drop_serial AFTER INSERT ON cv_drops BEGIN
  INSERT OR IGNORE INTO serials VALUES(new.id,'D',(SELECT coalesce(max(n),0)+1 FROM serials WHERE kind='D'));
END;
PRAGMA user_version=10;
