# Development status

The project started in an empty Git working tree. This session reports Ubuntu 26.04.1 x86_64, GNOME Wayland and Node 22.22.1. Other installations remain untested.

## Shell and practice workflow

React, TypeScript, Vite and Tauri 2 scaffold with local icons and an app_info command. Overview, job search, stage filters, quick add, theme preference and collapsible sidebar implemented. Browser shortcuts can be intercepted by the browser.

- npm run build passed including type checks.
- npm test passed three jsdom tests covering job entry, stage changes, dashboard filtering, search keyboard shortcuts and theme persistence. Dialog opening and closing are mocked.
- Vite returned the entry page on loopback.
- Built an amd64 Linux release using Rust 1.93.1 and Ubuntu libraries extracted into the ignored .native directory. Cargo.lock pins the Rust dependencies. The project-local XDG cache lets Tauri bundle the GStreamer plugin without writing outside the workspace.
- Cargo check and the Rust unit test passed. The package script validated launcher syntax, executable, icon and runtime library resolution. With Vite stopped, the extracted executable mounted React, completed a version round trip with Rust and exited. Ubuntu apt simulated installation without additional dependencies.
- System installation, launching via the GNOME menu, manual keyboard interaction and testing on another machine remain unverified. The startup test uses bundled assets with no dev server. Networking was not disabled at the OS level.

## Desktop storage 0.2.0

SQLCipher schema 1, separate development and release profiles, Linux Secret Service, job history, soft deletion, local snapshots and portable backup and recovery are implemented. Desktop jobs persist across restarts. Browser preview remains temporary.

- Four UI tests passed, including trash and restore. The release frontend build and Cargo check passed.
- Three standard Rust tests passed, including invalid input rollback, restart, recovery on a new profile and rejection of incorrect keys and damaged archives. The fourth test passed separately against a disposable GNOME keyring via scripts/check-keyring.sh.
- The amd64 0.2.0 deb passed startup, package inspection and apt installation simulation. The startup check skips live storage. Native passphrase dialogs, a real user keyring and installation via the desktop launcher remain untested.
- Local snapshots run on load, before edits and hourly while open when records exist, at most once per local day, plus before restore. No automatic retention pruning yet. Exports include records and history only. The first job alone needs a subsequent check or manual export for backup.

## Jobs and companies 0.3.0

Company directory and rename, editable job details, duplicate warnings, reapplication confirmation and CSV mapping, preview, import and export implemented. Format 2 adds optional details and preserves compatibility with format 1 restores.

Nine frontend tests, five standard Rust tests, isolated keyring restart, Cargo check, production build and packaged startup passed. Tests cover two roles at one employer, repeated company job ID, normalized URLs, CSV round trips, batch rollback, migration and restore. The native file picker and a live user profile upgrade have not been exercised.

## Academic tracking 0.4.0

Universities, professors, PhD applications and scholarships share encrypted storage. Application checklists, recommendation dates, manual communication logs, archive and restore, linked faculty and independent awards are supported. No personal or mailbox data was used.

Ten frontend tests and eight Rust tests passed, including the separate keyring test. The phase 4 scenario links five professors to one PhD application and creates a standalone scholarship. Synthetic storage tests cover reopening, backup and restore, rejection of invalid links and upgrading a format 2 database containing job details. Cargo check, production build and packaged startup passed.

## Calendar and vault 0.5.0

Dashboard agenda filters, task and interview scheduling, calendar views, editable reminder offsets, opt-in private notifications and document versions are implemented. Fourteen frontend tests and ten Rust tests passed, including the separate disposable keyring check. Tests cover time zones, daylight-saving gaps and overlaps, selective reply cancellation, snooze and catch-up, calendar navigation, migration, attachment identity and encrypted recovery. Cargo check, the production build and the packaged startup check passed.

Live desktop notification delivery, interactive drag and drop, external viewer behavior and upgrades of a personal profile remain unverified. Reminders rely on manually logged communication until Gmail integration. Snapshot retention is manual.

## Email privacy 0.6.0

The desktop Privacy page edits encrypted rules and simulates decisions using synthetic metadata. The Rust gate checks each message individually and gives exclusions priority over approval. The mock transport observed zero body requests for bank domains, OTPs, protected conversations and blocked recipients in all three modes. One-time approval is bound to the reviewed message. Gmail remains disconnected.

Seventeen frontend tests and seventeen Rust tests passed, counting the separate disposable keyring test. Coverage includes domain boundaries, protected To/Cc/Bcc, rule changes before a request, redacted results, format 4 upgrade and encrypted policy recovery. Cargo check, the production build and all ten simulator examples through the packaged desktop app passed. The simulator does not validate live Gmail parsing or integration.

## Gmail test integration 0.7.0

The desktop app has a Gmail test-account page with explicit scope acknowledgement, native client selection, OAuth, local disconnect, revocation, manual and scheduled metadata sync, cancellation and retry. No Google account was connected during development. This build does not request content or classify messages. See README.md for the test-account procedure.

- Browser and React tests. All 19 passed, including the acknowledgement gate, manual mode and offline startup retry. TypeScript and Vite production build passed.
- Native tests. All 22 standard Rust tests passed, plus two isolated checks with a disposable GNOME keyring and loopback-only synthetic browser callback. Cargo check passed. Tests cover state and PKCE, pagination, stale history, replay, offline failure, policy invalidation and backup exclusion.
- Packaging. The amd64 deb passed desktop entry, icon, runtime library and isolated launch checks. Apt simulated installation. The startup check keeps Gmail disabled.
- Pending acceptance. Live consent, refresh expiry, revocation and real Gmail synchronization need a dedicated Google test user with synthetic messages. No test credentials or mailbox data belong in the repository.

## Review, analytics and release rehearsal in 0.9.0

The local desktop build includes message preview, inspection, per-message consent, optional selected analysis, review, linking, task creation and reversible imports. It supports sorting, a saved status filter, bulk status changes, an optional job column, notes, linked history, onboarding, focus indicators, text sizing and cohort analytics.

- React and browser simulation. All 23 jsdom tests passed, including sender inspection before one-time access, cohort counts, focus navigation, shortcut handling and enlarged text. npm run build passed. These are simulated browser interactions.
- Rust. Cargo check and all 27 standard release tests passed. These include five replay attempts, ambiguous references, quoted history, unknown senders, protected Bcc, late confirmation, undo after a manual edit and resuming an interrupted scan. SQLCipher diagnostics in negative recovery tests are expected. Two additional tests passed against disposable Secret Service and a loopback-only OAuth callback.
- Storage. A synthetic format 6 profile upgraded, grew to 10,000 jobs, updated ten stages in a transaction, exported an encrypted archive and restored into an independent profile with notes and event history intact. This exercises native storage rather than interactive performance with 10,000 visible rows.
- Package. Built the amd64 deb. Its extracted launcher, icon, dependencies and isolated WebKit startup passed, including ten privacy simulations and a version round trip. Apt simulated installation with only apply-track added. Static inspection found only the smoke-test version print in application sources. No live account or personal profile was exercised.

## V1 acceptance remaining

1. Use the dedicated synthetic Gmail account described in README.md to check consent, token refresh and revocation, offline retry, actual MIME responses, sender rules and historical import. Inspect test logs for synthetic identifiers. Keep primary Gmail disconnected. Header matching is heuristic and does not authenticate senders.
2. Check full keyboard-only navigation, readable scaling, notifications, drag and drop, external viewing and native dialogs on the target desktop. Check that counts match the imported test records and undo works after a restart.
3. Perform a clean system installation, launcher start and upgrade on a disposable desktop profile. Verify backup recovery there before tagging v1.0.0. No release has been published.

## Packaged upgrade rehearsal after 0.9.0

Native checks passed on Wayland using the extracted 0.6.0 and 0.9.0 desktop packages. A Rust fixture inserted a synthetic job in the old encrypted profile. The upgraded database and one pre-upgrade snapshot passed integrity checks. The job ID survived upgrade, restart and restoration into a fresh profile. Startup logs contained none of the checked synthetic identifiers or token field names. This limited check did not exercise live Gmail. The private session reported FUSE mount and PipeWire warnings, so native document portal behavior remains unverified. The 27 standard Rust tests also passed.

No frontend changes or additional browser checks in this step. System installation and menu launch remain separate acceptance steps.

## 1.0.0-rc.1

Fixed undo so that an imported submission date survives a later manual stage change. Added encrypted restart coverage, desktop package description and category, a repeatable test-profile launcher and Debian prerelease ordering. Verified that 0.9.0 sorts before 1.0.0~rc.1 and the stable 1.0.0 sorts after it.

- Frontend simulation. 25 tests passed including synthetic document drops and unsupported input. TypeScript and Vite production build passed.
- Native. Cargo check and 28 standard Rust tests passed. Four isolated cases passed separately covering disposable keyring, synthetic loopback sign-in, private notification and viewer receivers, and packaged upgrade and recovery. The notification receiver observed one generic notification across two submissions. Preview cleanup removed the temporary synthetic file.
- Packaging. Prepared amd64 deb, apt simulation, isolated package startup, scratch dpkg install and purge, GTK desktop launcher, profile creation, 0.6.0 upgrade, restart and encrypted snapshot recovery passed. The private desktop portal reported a FUSE mount failure. This does not establish normal host portal behavior.
- Pending. See [release checks](RELEASE.md) for live Gmail verification, interactive accessibility, native dialogs, document viewing and notification display. No stable tag yet.

## Release candidate browser handoff

The test profile's isolated XDG settings selected Firefox for HTTPS while the normal desktop selected Brave. The launcher now passes the original desktop directories to Rust for external browser launches only. ApplyTrack keeps the isolated workspace. Sign-in now reports an unsuccessful opener exit during the callback wait instead of silently waiting for the full timeout. All 28 standard Rust tests and both private keyring and loopback checks passed, including a simulated browser failure. Actual Google consent still requires an interactive retry. No frontend source changes.

## Live Gmail empty search

The connected test profile reproduced HTTP 204 on messages.list. The app had treated this successful empty response as rejection. Request resultSizeEstimate alongside IDs and pagination, accept no content only for the message list, and keep required profile, label, history and individual message data mandatory. HTTP 400 errors now identify the operation without server payloads or identifiers.

A user-approved metadata-only diagnostic against the dedicated test profile succeeded after the fix. It did not save the scan or advance the checkpoint. Temporary diagnostic code was removed. Confirm the saved timestamp and repeated sync in the updated desktop app before testing matching mail.

## Automated Gmail acceptance workflow

The user confirmed a successful live first sync with a timestamp and zero counters after the empty-page fix. For the nonempty case the Rust workflow test uses a synthetic provider and a disposable SQLCipher database. No live mail or login keyring is involved. The TechNova scenario exercises one pending confirmation, a bank message and an OTP in the same thread. It verifies sender inspection, refusal of unapproved batch reads, a protected label added after discovery, exactly one approved plain-text request, company and reference matching, approval, encrypted reopen, offline retry, five replays and undo without reimport.

Native checks passed with 30 standard Rust tests. Frontend simulation passed with 26 tests including the approval and undo interaction using a mocked bridge. Live nonempty Gmail responses and Google-side revocation remain unverified. No test messages were sent and the user's connection was left intact.

## 1.0.0 release preparation (Claude, 2026-12-20)

Took over from 0210baf. Audited against the blueprint. Fixed the gaps below and rebuilt the stable package. Nothing pushed, tagged or published. The connected test profile and its keyring entry were not opened or modified. No live Google requests were made.

Fixes:
- Classification. Courtesy openings ("thank you for applying") no longer turn rejections and interview invitations into Uncertain. Broader unambiguous rejection, interview and assessment phrases. A bare "funding" no longer marks confirmations as Funding.
- Matching. Academic application references need at least five alphanumeric characters to count as a strong match. A year such as "2026" no longer links mail.
- Transitions. A scholarship confirmation no longer moves Shortlisted back to Submitted. Scholarship rejection is accepted from Shortlisted.
- OAuth. New **Reconnect test account** renews an expired or revoked grant for the same address and keeps the checkpoint, queue and imports. A different account is refused and its grant revoked. A grant is revoked if the user cancels after consent. Token 429 reports rate limiting instead of expiry. Revoking an already invalid token counts as success. Token responses are parsed by a pure function tested against synthetic replies.
- Backups. Daily snapshot retention: 30 daily, 12 weekly, 12 monthly. Only `daily-YYYY-MM-DD.db` files are pruned.
- Overview and Gmail status show the pending email review count.
- `scripts/check-upgrade.sh` accepts `same-schema` for the rc.1 to 1.0.0 rehearsal.

Simulated and native checks (this machine, Ubuntu 26.04.1 GNOME Wayland):
- Frontend simulation: 28 jsdom tests passed, including reconnect, pending count and a 10,000-record analytics cohort. npm run build passed.
- Native: 35 standard Rust tests passed (synthetic corpus classification, short references, transitions, synthetic token endpoint replies, snapshot retention over 500 days). Cargo check clean. Isolated keyring and loopback sign-in passed. Integration receiver check passed.
- Package: ApplyTrack_1.0.0_amd64.deb (Debian version 1.0.0, not converted). Package inspection and smoke launch, scratch dpkg install with GTK launcher and purge, and apt simulation passed. dpkg orders 1.0.0~rc.1 before 1.0.0.
- Upgrades: 0.6.0 to 1.0.0 (schema 5 to 7, pre-upgrade snapshot recovery) and rc.1 to 1.0.0 (same schema, no migration snapshot, portable restore into a fresh profile) passed in disposable profiles.

Not verified here (needs the user, see docs/RELEASE.md): live sync of nonempty test mail through review, approval and undo; Reconnect against Google after real expiry; Google-side revocation; hands-on keyboard and screen reader pass; native dialogs, drag and drop and notification display on the host desktop.

Next step for another agent: run the remaining live acceptance with the user, then commit any fixes. Tagging v1.0.0 needs the user's explicit request.

## Calendar and daily-use pass (Claude, 2026-12-20, branch claude/usability-calendar)

Built on top of claude/v1.0.0-release after a usability review. The user asked for a friendlier app where data reliability comes first. Nothing pushed or tagged. The connected test profile, its keyring entry and target/release were not touched; the release build for checks went to .native/usability-build.

Changes:
- Reliability. Calendar edits are sent to Rust one item at a time (Task, Untask, Mark, Reminders actions) instead of replacing the whole plan, so a stale screen can no longer overwrite a task added meanwhile, for example by Gmail review. Tasks gain optional notes, place and length; 1.0.0 records load unchanged.
- Time zones. Browsers report old ICU names such as Asia/Katmandu, which Ubuntu's tzdata no longer ships and Rust rejected. Zones are now saved under their current names.
- Calendar. Agenda grouped into Overdue, Today, Tomorrow, Next 7 days and Later, with completed items hidden. Each deadline shows once with a countdown; the 30/14/7/1-day offsets only drive notifications and stop once the deadline is done. Week view has an hourly grid and All day row, month cells show colour-coded items with times. Item panel with details, linked record, snooze choices, edit and delete. Searchable time zone list.
- Interviews. Moving a job, PhD application or professor to Interview, Final interview or Meeting offers to schedule it, unless one is already planned.
- Academic dates. Recommender reminder dates (until a letter arrives) and expected decision dates appear.
- Export. One-way .ics export of the current filter or a single item, saved through a zenity dialog in Rust.
- Background. One switch adds a login entry (~/.config/autostart/applytrack.desktop), a tray icon with Open and Quit, close-to-tray and a hidden start. A per-profile Unix socket makes a second launch show the running window. The Tauri bundler adds the libayatana-appindicator3-1 dependency; building the .deb needs a pkg-config entry for it (a local stub in .native works with the installed runtime library).
- Overview shows a Today list with Done and Snooze. Sidebar is grouped into Daily, Records and Setup.

Checks on this machine (Ubuntu 26.04.1, GNOME Wayland):
- Frontend simulation: 33 jsdom tests passed (agenda, delete, reopen, interview prompt, hidden reminders, countdown, .ics output, per-item changes, zone names). npm run build passed. Browser preview inspected in Agenda, Week, Month, panel and Overview.
- Native: 37 standard Rust tests passed, including per-item changes against old records and the login entry. Release build with --smoke-test reached frontend ready. scripts/check-desktop.sh (private D-Bus, disposable keyring, throwaway folders) passed handoff to a running instance, stale socket recovery after a crash, background start and launcher handoff to it.

Not verified: the tray icon's appearance and menu on the user's own panel, GNOME Calendar and Google Calendar opening a real export, and notification display while hidden. No new .deb was built.

## 1.1.0: data folder, real attachments and a hands-on pass (Claude, 2026-12-20)

The user found CV fields were text, documents could not be seen, and many screens felt rough. They asked for a visible master folder that survives uninstalling and for no encryption of ordinary records. Changes are listed in docs/RELEASE-NOTES-1.1.0.md and the storage design in docs/MIGRATIONS.md (format 8).

Browser checks (real Rust storage through `scripts/ui-bridge.sh` and `npm run dev` with `?bridge=5199`, driven by Playwright with synthetic files in /tmp): Documents add, view (pdf.js rendering checked), links and remove; job form with a saved CV, written cover letter, then uploaded CV and cover letter files on edit; details and history open the viewer; interview prompt for a new job; Calendar add; Academics add and edit with a Files section; Companies; Trash and restore; Privacy save; Analytics; CSV; Gmail; Settings; an 820 px window. 38 jsdom tests and the production build passed.

Native checks: 39 standard Rust tests (including conversion of an encrypted hidden profile, attachments, unlink on replace, file recreation). `scripts/check-migration.sh` ran the real 1.1.0 release app against a seeded 1.0.0 encrypted profile in a disposable keyring: plain SQLite readable by Python, CV in Documents/CVs, snapshot copied to Backups, old profile unchanged. `scripts/check-keyring.sh`, `scripts/check-integrations.sh` (opening a document file with xdg-open), `scripts/check-desktop.sh` and `scripts/check-package.sh` with `--smoke-test` on ApplyTrack_1.1.0_amd64.deb passed.

Not verified: the user's own profile conversion (it happens on their first 1.1.0 launch), zenity save and restore dialogs, Show in folder in Files, drag and drop from Files onto the window, `scripts/check-upgrade.sh` (needs the older packages). The test profile launcher keeps the hidden encrypted profile and will get schema 8 (one table, with a before-v8 snapshot) on its next launch.

## 1.5.2: no lost forms, bug hunt

- The user lost a half-filled Add job form by cancelling the file window, and asked for bugs to be hunted down, not only the ones they report.
- Cause: an input type=file fires a bubbling "cancel" when its picker is dismissed; Modal treated it as Escape on the dialog. Modal now ignores cancel events from inside, and asks before closing a changed form on Esc, backdrop, the X, any form's Cancel, and the window close button (Rust CloseRequested asks the page through window.__applytrackClose; close_now / close_asked; a second close with no answer closes anyway). A form counts as changed when its field values or visible text differ from a snapshot taken at the first key or pointer press (or 60 ms after opening).
- Also fixed: required empty rows blocked Save silently (WebKitGTK shows no validation bubble), so Modal now names the missing field; CV drop "Where" accepts email addresses and places (Rust place() refuses only non-http(s)/mailto schemes); Undo after trash/archive; useDismiss closed lists on any scroll, including a text field scrolling to its caret; calendar chips have full-title tooltips.
- New native check: scripts/check-webkit-e2e.sh (WebKitGTK, bridge on throwaway /tmp data): forms 71, flows 26, sizes 70 at each of 1846x1006, 1280x720 and 1000x640, all passing. Browser checks: vitest 49/49, npm run build. cargo test 44 passed (new assertions for drop places).

## 1.5.1: control states polished

- The user reported a double box around fields while typing, and a selected tab (Scholarships) that did not look selected. They asked for a pass over such glitches everywhere, with no layout changes.
- Causes and fixes: text fields got the global focus outline on top of their own ring (fields now keep only their ring, or their box's); hovering the chosen option of a segmented switch erased its highlight because the hover rule was more specific (the chosen option now keeps its look, and its count turns accent); the row ⋯ menu inherited the table cell's nowrap and laid its items side by side; menus that open upward were placed a full list height above their button (now anchored to the button), and right-aligned menus were shifted left; a list could run 4px past the window bottom; dialogs opened with a ring on the X button (they now start in the first field, or on the window); the CV drop form had a "Company" heading over a "Company" field.
- Native checks (WebKitGTK 4.1, 1846×1006, dark and light): a script that compares every selected option with its neighbours, with and without a simulated pointer over it, focuses every field to look for a second outline, and opens every pop-up on each page to check it stays in the window and in one column. All pass (one hit is a menu inside a closed "Earlier drops" section, which nobody can open). Browser checks: vitest 46/46, `npm run build`. cargo test unchanged from 1.5.0.

## 1.5.0: age badges, remembered filters, several keywords, export one record

- The user picked three ideas: a "days since applied" badge, remembering each page's filters (with search by several keywords), and exporting one record as text or PDF.
- Applied and Sent dates show how long ago they were ("12 d ago"). Applications, CV drops, Documents, Organizations and the Calendar remember their filters in local storage. Search boxes keep keywords as chips (Enter or comma) with "Match all" or "Match any".
- Job, program, professor, scholarship and CV drop details can be saved as a .txt file (Rust save dialog) or printed through the system print window (Tauri `print`), where "Print to File" makes a PDF. No storage change.
- Native checks: cargo test (44 passed); the print path rendered to PDF by WebKitGTK's own print operation, and pages checked at 1846×1006. Browser checks: vitest 46/46, `npm run build`.

## 1.4.0: CV drops inside Applications, countries

- The user asked for CV drops to live in Applications next to Add job rather than in the sidebar, for a Country menu on applications, and for a Settings button to add countries.
- Professional applications now switch between Jobs and CV drops; "Drop a CV" sits beside "Add job". Jobs have a Country (storage format 11) shown under the company and filterable; programs gain their own Country (falling back to the university's); every country menu uses the list in Settings › Countries.
- Native checks: cargo test (44 passed), upgrade of a format 10 profile through the UI bridge with a before-v11 snapshot, pages rendered in WebKitGTK at 1846×1006. Browser checks: vitest 42/42, `npm run build`.

## 1.3.0: CV drops

- The user asked for a "Drop my CV" record in Professional: companies with no opening where they leave a CV, seeing later which CV they sent, and dropping an updated one.
- New "CV drops" page in the sidebar: one card per company with the newest drop, the CV sent (opens in the viewer), roles, link and contact, earlier drops underneath, a status, "Drop again" (copies the details and asks for the new CV), and a hint after 90 days without an answer. Drops get D tags, can link calendar follow-ups, show in Documents and go to Trash with Restore and Delete forever.
- Storage format 10 (docs/MIGRATIONS.md). Native checks: cargo test (43 passed), upgrade of a format 9 profile through the UI bridge with a before-v10 snapshot, pages rendered in WebKitGTK at 1846×1006. Browser checks: vitest, `npm run build`.

## 1.2.1: dialog and trash fixes

- Dialogs no longer collapse in WebKitGTK (`.modalbody` uses `flex: 1 1 auto; min-height: 0`); the Dashboard no longer scrolls into white (chart table wrapped in `.sr-only`, `html` background set).
- Trash and archive never auto-delete. `Purge` (Rust) deletes a trashed job or archived academic record with its history, document links and calendar items, after a confirmation and an 8-second Undo in the UI.
- Browser checks: vitest 40/40, `npm run build`. Native checks: cargo test (42 passed), the dialogs and delete flow rendered in WebKitGTK 2.52 at 1846×1006 through the UI bridge, package smoke test.

## 1.2.0: redesign (Claude, 2026-12-20)

The user asked for automatic J/A tags, clear status groups with filters, academic countries and room for papers and SOPs, grouped navigation, a real dashboard and insights, a calendar you can jump around in, documents split by track with clear "used for", organization links, and no native dropdowns or date inputs. Changes are listed in docs/RELEASE-NOTES-1.2.0.md and the storage change in docs/MIGRATIONS.md (format 9).

Browser checks (real Rust storage through `scripts/ui-bridge.sh` with a throwaway HOME in the session scratchpad, `npm run dev` with `?bridge=5199`, synthetic records seeded through the bridge, driven in the desktop app's browser pane): Dashboard in both themes, Applications for both tracks, job panel and form, status dropdown, program panel and editor (resources, checklist, files), Organizations for both tracks, Calendar month, week, jump popover and reminder settings, Documents, Insights, Import & export, Gmail, Privacy, Settings. Fixes from that pass: tile alignment, welcome card only for an empty profile, segmented selection contrast, table widths (Updated column hidden below 1400 px, country under university), calendar side column width and week header alignment, jump popover closes on Escape or outside click, a visible CSV file button, checkbox labels on Gmail and Privacy, plurals on university cards, interview count per track, auto "Submitted on" for programs and scholarships.

Native checks: 41 standard Rust tests passed (including reference numbers surviving upgrade and restore, academic links and notes validation, link opening). 39 jsdom tests and the production build passed.

Not verified: the user's own folder upgrading to format 9 (it happens on their first 1.2.0 launch, with a before-v9 snapshot), the look in the installed WebKitGTK window, `scripts/check-upgrade.sh` against older packages.

## Gmail fixes before hands-on testing (2026-12-21)

- Link to on a suggestion lists only active jobs and academic records. CV drops, trashed jobs and archived records failed with "Missing record" on approve.
- A rejection email moves a job, PhD or scholarship in "No response" to Rejected, also with automatic apply.
- Open in Gmail adds `authuser` with the connected address, so it opens the test account instead of the browser's first account.

Native checks: 45 Rust tests (new: Open link, No response rejection), release build and `--smoke-test` in a throwaway HOME. Browser checks: 50 jsdom tests (new: Link to list), production build, WebKitGTK walk-through 70/70 at three sizes. Live Gmail steps are left to the user with the test profile.

## Gmail turned off (2026-12-21)

The user decided not to connect any mailbox. `GMAIL = false` in src/App.tsx hides the Gmail and Privacy pages, stops all Gmail calls, drops the Gmail status text and the Insights "Days to first email reply" tile. The Rust code and earlier fixes stay. README no longer describes Gmail setup.

Browser checks: 50 jsdom tests, production build, WebKitGTK walk-through (forms 69/69 with a new "gmail hidden" step, three sizes 66/66). Native: release .deb build and `--smoke-test` in a throwaway HOME.

## 1.6.0: email templates, Write email, Add from link, saved links (2026-12-21)

The user asked for email templates per category, writing emails from a record into Gmail or the mail app (never sending or reading mail), adding jobs and programs from a pasted link, saved links, Contact by / Apply by dates, deadlines with time zones, a uni-assist VPD helper with a document checklist, and fees in NPR. Details in docs/RELEASE-NOTES-1.6.0.md; storage format 12 in docs/MIGRATIONS.md.

- Link reader (Rust, src-tauri/src/fetch.rs): https only, port 443, no cookies, no IP literals or private/local addresses (also after DNS and on every redirect), 20 s timeout, 3 MB cap (25 MB for an Ashby board). Parsers for Greenhouse, Lever, Ashby, SmartRecruiters and Workday APIs, schema.org JSON-LD, OpenGraph, DAAD International Programmes pages and plain program pages, tested on synthetic fixtures in src-tauri/tests/fixtures. LinkedIn, Indeed, Glassdoor, Handshake and XING are refused with a paste-the-text message. DAAD (www2.daad.de) refused connections from this machine during development, so the DAAD parser was built from archived copies of real pages and has not read a live page.
- Exchange rates (src-tauri/src/rates.rs) from api.frankfurter.dev, cached in `exchange-rates.json` for offline use; NPR falls back to INR × 1.6.
- Native checks: cargo test 56 passed (new: format 11 → 12 upgrade with snapshot, templates/emails/saved links backup and restore, link parsers, unsafe and walled links, rates, mailto links). `scripts/check-upgrade.sh` from 1.5.2 (`previous`, new mode) and from 0.6.0 passed. Release .deb built; `scripts/check-package.sh` passed.
- Browser checks: vitest 57 passed, `npm run build`. WebKitGTK walk-through through the bridge: forms 69, flows 26, new outreach walk (scripts/webkit-e2e/walk3.js) 84, three window sizes 97–102 each (the count depends on the records present), now also covering Saved links, Templates, Add template, Your details, Save a link, Add from link and Write email.
- Bugs found by the new walk and fixed: a job deadline with a time zone could not be saved ("Use valid YYYY-MM-DD dates"); due counters on timed deadlines; truncated category names; cramped Write email and template preview layout; raw ISO dates on saved links. Restoring a backup from before 1.6.0 now keeps templates.
- Not verified: Gmail compose and mailto opening in the installed app on the user's desktop (the bridge stubs them), reading live pages from each job board (fixtures only), the native file dialogs for template export and import.

## 1.7.0: Your CVs, the CV sent with each email, more of your details, Add from link on live pages (2026-12-21)

The user asked for named general CVs per kind of application (Data engineering, AI/ML, Research…) kept apart from company-tailored CVs, a Replace button for frequent updates, the exact version kept with each application for interview preparation, more placeholders for their links, and real-world testing of Add from link. Details in docs/RELEASE-NOTES-1.7.0.md; storage format 13 in docs/MIGRATIONS.md.

- Add from link was run against 28 real public pages with plain GETs (no forms, no logins) through the ignored Rust test `fetch::tests::live_pages` (`LIVE_URLS`, `LIVE_OUT`; `LIVE_ARCHIVE=1` reads DAAD pages from web.archive.org because www2.daad.de does not accept TCP connections from this network, any user agent). Fixes: Workable and Personio readers, Greenhouse ids on company sites, job form values for arrangement and employment, more country codes, Workday entity codes, deadlines must hold a date (date after the keyword, last day of a period, date on the next line, "31.05." without a year), fees need an amount, robot-check pages refused. New synthetic fixtures: workable-*.json/html, personio.xml, period-program.html, robot-check.html.
- Native checks: cargo test 60 passed, 7 ignored (new: format 12 → 13 upgrade, CV versions replace/restore/backup, Workable/Personio/own-site Greenhouse, periods, amounts, robot checks). Release .deb 1.7.0 built; `scripts/check-package.sh` passed; `scripts/check-upgrade.sh` from 1.6.0 (`previous`) and from 0.6.0 passed.
- Browser checks: vitest 61 passed (new cvs.test.ts), `npm run build`. WebKitGTK walk-through: forms 69, flows 26, outreach 84, new CV walk (scripts/webkit-e2e/walk4.js) 30, three window sizes 107 each (now also the Add a CV dialog).
- Bugs found and fixed: messages from actions inside an open window showed behind it; an open file viewer stayed over other pages; "Replace" on a CV with no file; walk3 used an old button name.
- Not verified: the native file dialog for Replace in the installed app (the walk sets the file input directly), Gmail compose and mailto opening on the user's desktop, live DAAD pages.

## 1.8.0: Company watch and paper reviews (2026-12-21)

The user asked for daily checks of company job boards they choose ("like an agent going to the career page"), doubted it would work for Nepali companies, and asked for a paper review section under each professor instead of looking up recent papers. Details in docs/RELEASE-NOTES-1.8.0.md; storage format 14 in docs/MIGRATIONS.md.

- Company watch reads public job lists (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Personio, Recruitee), found from the list's own link or from a careers page that embeds it. Pages without a list (many Nepali companies) are compared with the previous day's text; only new lines are shown, ignoring lines that differ only in numbers. Checks run in the app (startup + hourly timer, once a day per company, a failed check again after three hours) while the window or tray is running; there is no system service.
- Live check, read-only plain GETs through the ignored Rust test `watch::tests::live_boards` (`LIVE_URLS`): GitLab and Airbnb (Greenhouse), about.gitlab.com (embedded Greenhouse), Zoox and Palantir (Lever), Ramp and Notion (Ashby), Hugging Face (Workable), Bosch Group (SmartRecruiters, newest 100), two Personio boards, bunq (Recruitee), Leapfrog Technology (page method). Every role had a title, place, date and link. Fixed from the live run: "page not found" pages are refused, an empty list is explained. Lever and Recruitee timed out or answered 503 once and worked on retry; a failed check shows "Last check failed" and is retried later.
- Paper reviews are written by hand; nothing is looked up online.
- Native checks: cargo test 67 passed, 8 ignored (new: format 13 → 14 upgrade with snapshot, watched companies with fixtures (detect, keywords and places, never new twice, dismissed kept, failed check, backup/restore, stop watching), every list reader and the page-change diff, "not found" pages and empty lists, paper reviews with PDF, two professors, restore and delete). Release .deb 1.8.0 built; `scripts/check-package.sh` passed; `scripts/check-upgrade.sh` from 1.7.0 (`previous`) and from 0.6.0 passed.
- Browser checks: vitest 65 passed (new watch.test.ts), `npm run build`. WebKitGTK walk-through: forms 69, flows 26, outreach 84, cvs 30, new company watch and papers walk (scripts/webkit-e2e/walk5.js) 50, three window sizes 137 each (now also Company watch, its dialog, Papers, Add paper and a professor's panel). One earlier run stalled in the window-size walk and did not repeat in three later runs.
- Bugs found and fixed: a form changed only through a segmented control or star rating closed without asking; the watch form's URL button wrapped under the field; the paper file picker was invisible; a `{paper_title}` saved in Your details hid the professor's reviewed papers in Write email; the notify bell icon broke the company card layout.
- Not verified: desktop notifications from a daily check in the installed app (the bridge turns them off), the daily timer across midnight while in the tray, Workday career sites (their job list needs a POST request, so they get the page method), job lists that need scripts to show anything (the page method warns when a page has very little text).

## 1.9.0: Letters per application and the weekly summary (2026-12-22)

The user asked for SOP and motivation letter versions per university, "like the CV library, so you can see what you sent where", and a weekly summary of what was sent, what is due and who to follow up with, and said this is the last feature round before using the app daily. Details in docs/RELEASE-NOTES-1.9.0.md; storage format 15 in docs/MIGRATIONS.md.

- Letters belong to academic records (programs, scholarships, universities, professors), one per kind. Files go to Documents through the existing content-addressed store and are linked to the record. A submitted version is never changed. Written text keeps one version per (UTC) day; a new file is always a new version. Word counts are counted from the written text only: ApplyTrack does not read the words inside PDF or Word files.
- The weekly summary is computed in the page from records, emails, CV drops, letters and calendar events; its settings are in the planner body. The desktop notification is sent from Rust (notify-send) once per week, when the app is open or in the tray at the chosen time or within three days after it.
- Native checks: cargo test 69 passed, 8 ignored (new: format 14 → 15 upgrade with snapshot and papers kept; letters with versions, one version per day, same file refused, duplicate kind refused, submitted version locked, make current, start from, backup/restore, delete; weekly settings validation).
- Browser checks: vitest 69 passed (new weekly.test.ts), `npm run build`. WebKitGTK walk-through: forms 69, flows 26, outreach 84, cvs 30, watch 50, new letters and weekly walk (scripts/webkit-e2e/walk6.js) 38, three window sizes 160 each (now also the Weekly summary page and settings, the Letters tab, a letter form, a program's Letters section and Add letter).
- Bugs found and fixed: version dates of CVs and letters showed the UTC day (a version saved late in the evening in Nepal showed yesterday's date); the Dashboard's week card ignored the Academics / Professional switch; calendar titles repeated the record name in the weekly lists; the letters header wrapped in the record panel.
- Not verified: the weekly desktop notification in the installed app (the bridge turns notifications off), the print window's PDF output, the native save dialog for the text file.

## 1.10.0: Local time and a bug hunt (2026-12-22)

The user asked for the local time of a professor, city or country, "to know when to mail and when not", as the final feature, and for every page and form to be searched for bugs. Details in docs/RELEASE-NOTES-1.10.0.md. No new storage format (docs/MIGRATIONS.md has a note on the "Time zone" field).

- The zone comes from a built-in table (src/features/places.ts): country, then city or state for the United States, Canada, Australia and Russia. When a place is ambiguous the app asks for the city instead of guessing; a zone read from a university's name says so. "Time zone" on a university or professor overrides it. Good time to email is 9:00 to 17:00 on a workday there; weekends follow the country; public holidays are not known.
- Native checks: cargo test 77 passed, 8 ignored. Release .deb 1.10.0 built; `scripts/check-package.sh` passed; `scripts/check-upgrade.sh` from 1.9.0 (`same-schema`) and 1.8.0 (`previous`) passed. New `scripts/check-native.sh`: the release program on a headless GNOME desktop with a private D-Bus sends the weekly notification and a due reminder once each while hidden, remembers the week, and prints the weekly summary to a one-page PDF (11 of 11).
- Browser checks: vitest 116 passed, `npm run build`. WebKitGTK walk-through: forms 69, flows 26, outreach 84, cvs 32, watch 50, letters 38, local time (walk7.js) 28, light theme in a small window (walk8.js) 9, three window sizes 160 each.
- Not verified: Add from link on live DAAD pages (www2.daad.de does not answer from this network; saved pages only), notifications across a real week or midnight, a paper printer, the native save windows for calendar and text files (the name handling has a unit test), Gmail import (hidden, not touched).
