CREATE TABLE job_details (
  job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  field TEXT NOT NULL CHECK(field IN ('jobId','url','description','location','arrangement',
    'employment','salary','currency','sponsorship','source','recruiter','referral',
    'cv','cover','deadline','followUp','priority','tags')),
  value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 50000),
  PRIMARY KEY(job,field)
) STRICT;
PRAGMA user_version=2;
