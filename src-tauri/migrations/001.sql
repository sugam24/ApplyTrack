CREATE TABLE jobs (
  id TEXT PRIMARY KEY NOT NULL,
  company TEXT NOT NULL CHECK(length(trim(company)) BETWEEN 1 AND 250),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 250),
  status TEXT NOT NULL CHECK(status IN ('Saved','Preparing','Applied','Under review',
    'Screening','Assessment','Interview','Final interview','Offer','Accepted',
    'Declined','Rejected','Withdrawn','No response','Expired')),
  applied TEXT NOT NULL CHECK(applied='' OR (date(applied,'+0 days') IS applied AND length(applied)=10)),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1))
) STRICT;
CREATE INDEX jobs_company ON jobs(company COLLATE NOCASE);
CREATE TABLE history (
  job TEXT NOT NULL REFERENCES jobs(id),
  event TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE INDEX history_job ON history(job);
PRAGMA application_id=1096045131;
PRAGMA user_version=1;
