# Storage format 1

The initial migration in `src-tauri/migrations/001.sql` runs transactionally in a new encrypted temporary file. The file moves into place only after initialization succeeds. Existing files must match the application ID and schema version and pass SQLite integrity and foreign key checks. Unknown versions fail closed.

Jobs have UUIDs. Each add, status update and trash change appends history in the same transaction. Trash preserves records indefinitely. Local snapshots use the profile key. Portable archives are separate SQLCipher databases created with an independent passphrase. Restore validates the source and copies allowlisted columns into existing tables in one transaction. The source schema never replaces the running schema.

For a future upgrade, add a numbered migration, retain a verified pre-upgrade snapshot, test rollback on interruption and advance user_version in the same transaction. Version 1 has no earlier persistent format to upgrade.

## Storage format 2

Version 0.3.0 runs migration 002 to add optional job fields in a separate table keyed by job UUID and field name. A verified, encrypted format 1 snapshot is created before opening the upgrade transaction. Existing job and history rows remain unchanged. New databases run both migrations during initial setup.

Format 2 snapshots preserve the new details. Restoring a format 1 archive replaces jobs and history and clears any previous details through cascading deletion. A verified local snapshot is created before either restore. Unsupported versions are rejected.

## Storage format 3

Version 0.4.0 creates academics and academic_links. Academic records have UUIDs, type, name, stage, archive flag and a typed JSON body. Links use foreign keys and a unique source and target pair. A PhD application requires one university. A scholarship may have no links. The shared academic configuration defines fields, stages and allowed target types. Treat changes to those persisted names as schema changes.

Existing formats 1 and 2 are verified and copied to an encrypted before-v3 snapshot before the upgrade transaction. Format 1 runs both missing migrations. New snapshots include archived academic records and links. Older backups replace the entire workspace, including removal of current academic records. Restore requires confirmation and creates a pre-restore snapshot.

## Storage format 4

Migration 004 adds a typed planner payload, document content keyed by SHA-256, exact-version record links and a local backup verification timestamp. Formats 1 through 3 receive a verified pre-upgrade snapshot. Restoring older formats clears the planner and documents after confirmation and a safety snapshot. Format 4 archive validation checks each document digest, record references and task data before replacement. The local verification timestamp describes snapshots or exports created here and is excluded from portable archives.

## Storage format 5

Migration 005 adds the single privacy_rules policy row. A verified encrypted snapshot precedes the upgrade. Rules are validated on save, load and archive verification. Format 5 archives replace privacy rules, including a return to defaults if no custom rules were saved. Older archives preserve the current policy because they have no privacy settings. The restore prompt identifies which behavior applies. Simulation inputs, decisions and message contents are never part of this table.

## Storage format 6

Migration 006 adds a device-local Gmail session inside SQLCipher. Its single row holds the account address, a random reference to the Linux keyring entry, schedule, history checkpoint, aggregate counts and eligible or review message IDs with dates. It contains no tokens, subjects or raw messages. The app replaces the row only after every page succeeds. Saving privacy rules invalidates the cached decisions and cursor in one transaction.

The session is excluded from all archive copies. A restore clears local Gmail state and attempts keyring cleanup. It cannot revoke remote consent. Reconnect explicitly after restoring. Existing formats receive an encrypted pre-upgrade snapshot.

## Storage format 7

Version 0.9.0 upgrades formats 1–6 after making an encrypted before-v7 snapshot. Migration 007 copies job details into a table that accepts notes. Scholarship records may also store Submitted on. The mail_events table records account-scoped message and thread fingerprints, event, date, target, undo information and reversal flag. An ignored message stores a fingerprint without a target. Restoring an older backup clears the ledger. Restoring format 7 retains replay protection and undo.

The existing device-only session now includes thread identifiers, header fingerprints, partial scan progress and pending suggestions. Upgrading clears earlier metadata decisions while retaining the connection. Session state is still excluded from exports. User-visible records, events and privacy policies are included. Disconnecting removes session state and credentials. It leaves workspace history and deduplication fingerprints intact.

## Storage format 8 and the ApplyTrack folder (1.1.0)

Release builds now keep everything in one visible folder, `~/Documents/ApplyTrack` (the XDG documents folder): `Data/applytrack.db`, `Backups/` and `Documents/`. The records database and its daily snapshots are plain SQLite, readable by any SQLite tool without ApplyTrack or the keyring. Only the Gmail OAuth credentials stay in the Linux keyring.

On the first 1.1.0 launch, an existing hidden profile (`~/.local/share/dev.applytrack.desktop/desktop/jobs.db`) is converted once with `sqlcipher_export` into a temporary plain file, checked (integrity, foreign keys, row counts of jobs, history, academics, documents and links) and only then moved into place. Older daily and pre-upgrade snapshots are converted into `Backups/` the same way; one that cannot be converted is copied unchanged into `Backups/encrypted/`. The old folder is left byte-for-byte unchanged apart from a `MOVED.txt` note. The keyring is only read during this conversion. A Gmail connection carries over.

Migration 008 adds `document_files`, the relative path of each document's plain copy under `Documents/<type folder>/`. Document bytes also stay inside the database so one backup file is complete. Missing files are rewritten from the stored copy on launch; a different file with the same name gets a numbered name and nothing is overwritten. Removing a document in the app moves its file to the desktop Trash. Job details `cv` and `cover` may hold `doc:<sha256>` to point at a stored document; older typed values still load and display.

Development builds and any run with a non-default `XDG_DATA_HOME` (the test profile launcher, the check scripts) keep the hidden encrypted layout. `APPLYTRACK_HOME` overrides the folder.

## Storage format 9: reference numbers (1.2.0)

Migration 009 adds `serials(target, kind, n)`: a permanent number for every job (`J`) and academic record (`A`), shown as J1, J2… and A1, A2…. Existing records are numbered in the order they were added (rowid). Insert triggers on `jobs` and `academics` give each new record the next free number for its kind, so numbers are never typed, never reused and do not change when a record is trashed, archived, restored or renamed. A restore copies the source's `serials` table when both copies are format 9 or later; an older copy is numbered on upgrade. The upgrade keeps a verified `Backups/before-v9-<uuid>.db` snapshot first. `job_details` also accepts `website` (an http or https address, checked in Rust), and academic bodies accept `resources` (links, notes and statements of purpose; links must be http or https without a user name or password).

## Storage format 10: CV drops (1.3.0)

Migration 010 adds `cv_drops(id, company, dropped, status, cv, url, website, interest, contact, notes, deleted)` for CVs left with companies that have no current opening. Dropping again adds a new row, so each earlier drop and the CV sent with it stay in the history. `cv` is empty or `doc:<digest>` pointing at a stored document, which is linked to the drop in `document_links`. Status is one of Dropped, Acknowledged, In touch, Interview, Offer, Not now or No response. `serials` is rebuilt to accept a third kind, `D`, with its numbers copied unchanged, and a new insert trigger numbers drops D1, D2…. Backups and restores copy `cv_drops` when both copies are format 10. Only a drop in the trash can be deleted for good (`Purge`). The upgrade keeps a verified `Backups/before-v10-<uuid>.db` snapshot first.

## Storage format 11: job country (1.4.0)

Migration 011 rebuilds `job_details` with one more allowed field, `country`, and copies every existing detail unchanged. The person's own country list lives in the planner body as an optional `countries` array (no table change); when it is missing the app offers United States and Germany. Names are trimmed, at most 80 characters and unique ignoring case. The upgrade keeps a verified `Backups/before-v11-<uuid>.db` snapshot first.

## 1.10.0: no new storage format

Universities and professors may hold a "Time zone" field (a name from `/usr/share/zoneinfo`) in their JSON body. It exists only when chosen by hand. ApplyTrack 1.9.0 and older refuse fields they do not know, so they cannot open a store that holds one; 1.10.0 keeps unknown fields and opens it.

## Storage format 15: letters and their versions (1.9.0)

Migration 015 adds two tables and changes no existing row:

- `letters(id, record, kind, status, word_limit, added, position)`: one letter of a kind (Statement of purpose, Motivation letter… or the person's own name, 1–80 characters) for an academic record. `status` is `draft` or `final`; `word_limit` is 0 (none) to 100000. A record has at most one letter of each kind, ignoring case (checked in Rust).
- `letter_versions(id, letter, file, text, added, submitted, note)`: every version of a letter; the newest `added` is the current one. `file` is empty or the checksum of a document in `documents` (category "Statement of purpose", "Proposal", "Cover letter" or "Letter"), also linked to the record in `document_links`. `text` is at most 200000 characters. `submitted` is empty or the `YYYY-MM-DD` the version went with the application; a submitted version is never changed: new text or a new file then inserts a new version. `note` says where a copy came from.

Versions are deleted with their letter (`ON DELETE CASCADE`), which happens only after the person confirms and the Undo time has passed; the files stay in Documents. Backups and restores copy both tables when both copies are format 15; restoring an older backup clears letters (their files come back with the documents). The weekly summary settings (`weekly`: notify, day, time, quiet days, last week notified) live in the planner body, which needs no table change. The upgrade keeps a verified `Backups/before-v15-<uuid>.db` snapshot first.

## Storage format 14: watched companies and paper reviews (1.8.0)

Migration 014 adds five tables and changes no existing row:

- `watches(id, name, url, method, board, keywords, match_all, places, notify, added, checked, status, snapshot, position)`: a company's career page. `method` is `greenhouse`, `lever`, `ashby`, `workable`, `smartrecruiters`, `personio`, `recruitee` or `page`; `board` names the list for the first seven. `snapshot` is the page's text from the last check (page method only). `checked` is local time `YYYY-MM-DD HH:MM`; `status` is the last check's summary or "Last check failed: …". Changing the link, method or board clears `snapshot` and `checked`.
- `watch_roles(watch, key, title, location, url, posted, first_seen, last_seen, state, matched)`: every role ever seen on a watched list, keyed by the list's own id, so a role is never new twice. `state` is `new`, `saved`, `added` or `dismissed`; `matched` says whether it fits the current keywords and places and is recomputed when they change. Rows are kept when a role leaves the list.
- `watch_changes(id, watch, found, added, state)`: the new lines found on a page without a list; `state` is `new`, `seen` or `dismissed`.
- `papers(id, title, authors, year, venue, link, file, status, rating, summary, ideas, strengths, weaknesses, relevance, questions, notes, added, updated)`: a paper review; `file` is the checksum of its PDF in `documents` (category "Paper"), `status` is `to_read`, `reading` or `done`, `rating` 0–5.
- `paper_links(paper, record)`: the professors (academic records) a paper belongs to. The PDF is also linked to each of them in `document_links`.

Roles, changes and links are deleted with their company or paper (`ON DELETE CASCADE`), which happens only after the person confirms and the Undo time has passed. Backups and restores copy the five tables when both copies are format 14. Restoring an older backup clears watched companies and paper reviews (the PDFs are restored with the documents). The upgrade keeps a verified `Backups/before-v14-<uuid>.db` snapshot first.

## Storage format 13: your CVs, their versions and the CV sent with each email (1.7.0)

Migration 013 adds three tables and one column, and changes no existing row:

- `cvs(id, name, track, position)`: a named general CV such as "Data engineering" or "Research"; `track` is `professional`, `academic` or `both`; names are unique ignoring case (checked in Rust).
- `cv_versions(cv, digest, added)`: every file ever uploaded for that CV, pointing at the content-addressed `documents` row. The newest `added` is the current version; "Make current" gives an older one a new time. Removing a CV from Your CVs removes these rows only after the Undo time; the files stay in Documents.
- `category_cvs(category, cv)`: the CV usually sent with a template category, used first by Write email.
- `emails.cv`: the checksum of the CV file the person says they attached, or empty. Logging such an email also links that file to the record and, for a job with no CV yet, sets its CV field.

Backups and restores copy the three tables when both copies are format 13. Restoring an older backup clears Your CVs (the files themselves are restored with the documents) and keeps sent emails with no CV. The upgrade keeps a verified `Backups/before-v13-<uuid>.db` snapshot first.

## Storage format 12: email templates, sent emails and saved links (1.6.0)

Migration 012 adds four tables and changes no existing row:

- `template_categories(id, track, name, position)`: track is `professional` or `academic`; names are unique per track ignoring case (checked in Rust).
- `templates(id, category, name, subject, body, follow_up, position)`: `follow_up` is empty or 1–365 days. Deleting a category deletes its templates (`ON DELETE CASCADE`), only after the person confirms and the Undo time has passed.
- `emails(id, target, sent, recipient, template, subject, body)`: one row per email the person says they sent ("Did you send it?" → Yes). `target` is a job or academic record; the row is removed only when that record is deleted for good.
- `saved_links(id, kind, url, note, apply_by, added, record)`: links kept for later; `record` points at the job or program made from it.

Deadline fields (`deadline` on jobs, academic fields ending in "deadline", "Apply by", "Contact by") also accept `YYYY-MM-DD HH:MM Area/City`; the zone must exist in `/usr/share/zoneinfo`. A plain date stays valid. The planner body gains optional `currency`, `checklist` and `placeholders` (no table change). Exchange rates are a cache file, `exchange-rates.json`, next to the database and are not part of backups. After each template change a plain copy is written to `Templates/ApplyTrack templates.txt` in the ApplyTrack folder.

Backups and restores copy the four tables when both copies are format 12. Restoring an older backup clears sent emails and saved links but keeps the templates and categories, which belong to no record. The upgrade keeps a verified `Backups/before-v12-<uuid>.db` snapshot first.
