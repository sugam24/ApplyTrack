-- Jobs gain a country, picked from the person's own country list.
ALTER TABLE job_details RENAME TO previous_details;
CREATE TABLE job_details (
  job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  field TEXT NOT NULL CHECK(field IN ('jobId','url','website','description','location','country','arrangement',
    'employment','salary','currency','sponsorship','source','recruiter','referral',
    'cv','cover','deadline','followUp','priority','tags','notes')),
  value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 50000),
  PRIMARY KEY(job,field)
) STRICT;
INSERT INTO job_details SELECT job,field,value FROM previous_details;
DROP TABLE previous_details;
PRAGMA user_version=11;
