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

## Next checks and roadmap

2. Implement encrypted storage, migrations, history, trash and verified backup. Test clean restore and corrupt backup rejection.
3. Connect jobs to storage. Add companies, duplicate detection and CSV round trips.
4. Add academic applications, outreach and scholarships, then tasks, calendar and encrypted documents.
5. Test privacy exclusions with synthetic mail before introducing optional OAuth, synchronization, review and undo.
6. Validate analytics, accessibility, upgrades and release packaging with large synthetic datasets.
