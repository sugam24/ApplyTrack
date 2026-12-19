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

## Next checks and roadmap

4. Add academic applications, outreach and scholarships, then tasks, calendar and encrypted documents.
5. Test privacy exclusions with synthetic mail before introducing optional OAuth, synchronization, review and undo.
6. Validate analytics, accessibility, upgrades and release packaging with large synthetic datasets.
