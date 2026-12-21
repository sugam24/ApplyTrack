-- Companies whose career pages are checked once a day. A page with a public
-- job list (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Personio,
-- Recruitee) is read as a list of roles; any other page is compared with the
-- text it had last time ("page").
CREATE TABLE watches (
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 url TEXT NOT NULL CHECK(length(url) BETWEEN 9 AND 2000),
 method TEXT NOT NULL CHECK(method IN ('greenhouse','lever','ashby','workable','smartrecruiters','personio','recruitee','page')),
 board TEXT NOT NULL DEFAULT '',
 keywords TEXT NOT NULL DEFAULT '',
 match_all INTEGER NOT NULL DEFAULT 0 CHECK(match_all IN (0,1)),
 places TEXT NOT NULL DEFAULT '',
 notify INTEGER NOT NULL DEFAULT 1 CHECK(notify IN (0,1)),
 added TEXT NOT NULL,
 checked TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT '',
 snapshot TEXT NOT NULL DEFAULT '',
 position INTEGER NOT NULL DEFAULT 0
) STRICT;
-- Every role seen on a watched list, so none is shown twice. "matched" says
-- whether it fits the company's keywords and places; dismissed roles stay.
CREATE TABLE watch_roles (
 watch TEXT NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
 key TEXT NOT NULL,
 title TEXT NOT NULL,
 location TEXT NOT NULL DEFAULT '',
 url TEXT NOT NULL DEFAULT '',
 posted TEXT NOT NULL DEFAULT '',
 first_seen TEXT NOT NULL,
 last_seen TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'new' CHECK(state IN ('new','saved','added','dismissed')),
 matched INTEGER NOT NULL DEFAULT 1 CHECK(matched IN (0,1)),
 PRIMARY KEY(watch, key)
) STRICT;
-- Lines that appeared on a watched page since the check before.
CREATE TABLE watch_changes (
 id TEXT PRIMARY KEY NOT NULL,
 watch TEXT NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
 found TEXT NOT NULL,
 added TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'new' CHECK(state IN ('new','seen','dismissed'))
) STRICT;
-- Papers the person reads and reviews, by hand. A paper can belong to
-- several professors (or none); its PDF, if any, is a document.
CREATE TABLE papers (
 id TEXT PRIMARY KEY NOT NULL,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 500),
 authors TEXT NOT NULL DEFAULT '',
 year TEXT NOT NULL DEFAULT '',
 venue TEXT NOT NULL DEFAULT '',
 link TEXT NOT NULL DEFAULT '',
 file TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'to_read' CHECK(status IN ('to_read','reading','done')),
 rating INTEGER NOT NULL DEFAULT 0 CHECK(rating BETWEEN 0 AND 5),
 summary TEXT NOT NULL DEFAULT '',
 ideas TEXT NOT NULL DEFAULT '',
 strengths TEXT NOT NULL DEFAULT '',
 weaknesses TEXT NOT NULL DEFAULT '',
 relevance TEXT NOT NULL DEFAULT '',
 questions TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '',
 added TEXT NOT NULL,
 updated TEXT NOT NULL
) STRICT;
CREATE TABLE paper_links (
 paper TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
 record TEXT NOT NULL REFERENCES academics(id) ON DELETE CASCADE,
 PRIMARY KEY(paper, record)
) STRICT;
CREATE INDEX paper_records ON paper_links(record);
PRAGMA user_version=14;
