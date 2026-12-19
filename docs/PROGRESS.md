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

## V1 progress

Seven of eleven blueprint phases (0 through 6) meet their core demonstration checks locally. This is approximately 64% by phase count. Phase sizes differ.

7. Gmail OAuth and offline sync with a test account.
8. Classification, matching, historical preview, review and undo.
9. Analytics, accessibility, preferences and onboarding.
10. Release packaging, upgrade testing and documentation.
