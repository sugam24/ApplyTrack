ALTER TABLE job_details RENAME TO previous_details;
CREATE TABLE job_details (
  job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  field TEXT NOT NULL CHECK(field IN ('jobId','url','description','location','arrangement',
    'employment','salary','currency','sponsorship','source','recruiter','referral',
    'cv','cover','deadline','followUp','priority','tags','notes')),
  value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 50000),
  PRIMARY KEY(job,field)
) STRICT;
INSERT INTO job_details SELECT job,field,value FROM previous_details;
DROP TABLE previous_details;
-- Account-scoped fingerprints and reversible facts only. No headers or body.
CREATE TABLE mail_events (
  fingerprint TEXT PRIMARY KEY NOT NULL,
  conversation TEXT NOT NULL,
  target TEXT NOT NULL,
  event TEXT NOT NULL,
  received TEXT NOT NULL,
  undo TEXT NOT NULL,
  undone INTEGER NOT NULL DEFAULT 0 CHECK(undone IN (0,1))
) STRICT;
CREATE INDEX mail_thread ON mail_events(conversation);
PRAGMA user_version=7;
