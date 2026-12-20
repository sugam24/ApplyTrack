-- Short, permanent reference numbers: J1, J2… for jobs and A1, A2… for
-- academic records, in the order they were added. Numbers are never reused.
CREATE TABLE serials (
  target TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('J','A')),
  n INTEGER NOT NULL CHECK(n>0),
  UNIQUE(kind,n)
) STRICT;
INSERT INTO serials SELECT id,'J',row_number() OVER (ORDER BY rowid) FROM jobs;
INSERT INTO serials SELECT id,'A',row_number() OVER (ORDER BY rowid) FROM academics;
CREATE TRIGGER job_serial AFTER INSERT ON jobs BEGIN
  INSERT OR IGNORE INTO serials VALUES(new.id,'J',(SELECT coalesce(max(n),0)+1 FROM serials WHERE kind='J'));
END;
CREATE TRIGGER academic_serial AFTER INSERT ON academics BEGIN
  INSERT OR IGNORE INTO serials VALUES(new.id,'A',(SELECT coalesce(max(n),0)+1 FROM serials WHERE kind='A'));
END;
-- The organization's own website, next to the posting link.
ALTER TABLE job_details RENAME TO previous_details;
CREATE TABLE job_details (
  job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  field TEXT NOT NULL CHECK(field IN ('jobId','url','website','description','location','arrangement',
    'employment','salary','currency','sponsorship','source','recruiter','referral',
    'cv','cover','deadline','followUp','priority','tags','notes')),
  value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 50000),
  PRIMARY KEY(job,field)
) STRICT;
INSERT INTO job_details SELECT job,field,value FROM previous_details;
DROP TABLE previous_details;
PRAGMA user_version=9;
