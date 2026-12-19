# ApplyTrack

Offline-first Linux application tracker under development. Desktop version 0.6.0 saves jobs, academics, tasks, documents and privacy rules locally in SQLCipher. The browser preview is temporary and loses all records when reloaded. Use fictional jobs while evaluating recovery.

## Launch the desktop app

From the project root, run `./src-tauri/target/release/applytrack` to open the built desktop app directly. No development server is required.

For a system launcher on Ubuntu amd64, install the generated package and open ApplyTrack from the applications menu.

```bash
sudo apt install ./src-tauri/target/release/bundle/deb/ApplyTrack_0.6.0_amd64.deb
```

## Protect and recover your records

Unlock your Linux login keyring when prompted. Only one instance can edit a profile. Release data lives under `$XDG_DATA_HOME/dev.applytrack.desktop/desktop/` (typically `~/.local/share/dev.applytrack.desktop/desktop/`). Debug builds use a separate development profile. If startup fails, close other instances, check free space and unlock Secret Service before retrying. Keep the database and original keyring together.

In **Settings**, choose **Export encrypted backup**. Select a new file on another drive, then enter and confirm a unique recovery passphrase in the desktop prompt. Store it separately. Backups include jobs, trash, history, academics, manual tasks, privacy and reminder rules, document copies and links. Theme preferences stay on this machine.

Use **Restore portable backup** on a clean profile with the file and its recovery passphrase. Check the job counts before accepting replacement. **Restore local snapshot** requires the original profile key. Before replacing jobs, ApplyTrack saves a local copy of your current records. Local snapshots alone cannot recover from disk or keyring loss.

## Browser preview

Use Node 22.22+ and npm 11. Run `npm ci` on a clean checkout, then `npm run dev -- --host 127.0.0.1`. Open the address Vite prints. Stop it with Ctrl+C before starting Tauri.

## Ubuntu desktop build

Install a recent stable Rust toolchain including Cargo and the Ubuntu development packages.

```sh
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libssl-dev libdbus-1-dev libnotify-bin xdg-utils tzdata zenity gnome-keyring librsvg2-dev libxdo-dev libayatana-appindicator3-dev
npm run tauri dev
```

After stopping development mode, run `npm run tauri build`. Look in `src-tauri/target/release/bundle/deb/` for the installer.

See [progress and test plan](docs/PROGRESS.md).

## Local build environment

This checkout has an ignored `.native/` directory containing a local Rust toolchain, Ubuntu development libraries and Cargo cache. From the project root, use the following commands to rebuild with those dependencies. A fresh checkout needs the Ubuntu prerequisites above instead.

```bash
source .native/env
CARGO_NET_OFFLINE=true npm run tauri build
cd src-tauri
cargo test --locked --offline --release --features tauri/custom-protocol
cargo check --locked --offline --release --features tauri/custom-protocol
```

## Package check

From a fresh terminal in the project root with a graphical session, stop Vite and run the following with the specific package path if multiple builds exist.

```bash
scripts/check-package.sh src-tauri/target/release/bundle/deb/ApplyTrack_0.6.0_amd64.deb
```

The script requires desktop-file-utils. It extracts the package into a temporary directory, checks the desktop entry, icon and runtime libraries, then launches the packaged binary with isolated settings. With `--smoke-test`, React runs ten synthetic privacy checks and sends the native version back to Rust after mounting. Rust checks the version and closes the window. A normal launch stays open.

## Jobs and companies in 0.3.0

Open **Companies** to search by employer, view all active roles or rename the company across those roles. The directory groups names ignoring case and repeated spaces. Trashed jobs keep their original company name.

Use **Add job** or Ctrl+N to record a job. **More job details** includes deadlines, pay, recruiter, application materials and tags. CV and cover letter fields store references only. Use **Edit** to revise a record. Matching company and job ID or matching normalized posting URL prompts for confirmation. Similar titles alone do not block a save.

**CSV** accepts UTF-8 files up to 5 MB and 10,000 rows. Review the column mapping and preview. Imports skip invalid rows and default to excluding duplicates. Importing appends records. Export includes active jobs and their details in plaintext. Values that resemble spreadsheet formulas gain a leading apostrophe. For complete recovery use an encrypted backup instead.

Before upgrading, export a portable backup from the current version. Version 0.6.0 creates an encrypted local snapshot before upgrading existing profiles. Older app versions cannot read the upgraded database.

## Academics in 0.4.0

Open **Academics** and add a university. Add professors and log sent messages, replies and meetings. Set funding and availability separately from interest. Open **PhD applications**, select a university, enter the program and intake, and check the faculty to link. Reuse the same professor across applications. Add a checklist and track invitation, submission, receipt and reminder dates for each recommender.

Scholarships can stand alone. Use the optional links to associate awards with universities, professors or applications. Each tab supports search, stage filters and archiving. Archived records retain their links. Select **Archived** to restore them.

While in Academics, Ctrl+N opens a form for the current tab, Ctrl+K focuses search and Ctrl+Enter saves an open form. Communications and document references are manual entries. Calendar rules use outreach dates and academic deadlines. The CSV workflow remains job-only.

Restoring a backup from before 0.4.0 replaces all data and leaves the academic workspace empty. Check the preview counts and keep a current portable backup.

## Calendar and documents in 0.5.0

Select an agenda count on Overview to see its records. In Calendar, switch between Agenda, Week and Month. Add a task, deadline or interview and optionally link it to a record. Timed events use an IANA zone such as Asia/Kathmandu and display in your local time. Leave time empty for date-only tasks. Ambiguous or skipped daylight-saving times require a different time.

Expand **Reminders and notifications** to change offsets or clear a rule. Private desktop alerts are opt-in and contain no names. The running app checks approximately every 30 seconds and on focus. It catches up when reopened. A logged Reply cancels the outstanding outreach reminder for that professor. Bounce and Vacation reply are separate log types. No mailbox is connected.

Use **Documents** in the desktop app to choose or drop a supported file up to 20 MB. Select the exact records for that version. Changed contents create a separate version even with the same name. Identical copies share one file and retain existing links. Searching by record name finds its documents. Only open trusted documents. Native preview creates a temporary plaintext file, removed after five minutes or on normal exit. Crashes and external viewer caches can leave copies.

Export a portable backup before upgrading. Restoring a backup from before 0.5.0 replaces the entire workspace and clears tasks and document copies. Each daily snapshot includes the vault and can consume significant space. Snapshot pruning is still manual.

## Offline email privacy simulator in 0.6.0

Use **Privacy** in the desktop app. Gmail is disconnected. The simulator passes synthetic metadata to Rust. Its transport counts single-message body requests without requesting any content. No credentials or mailbox data are needed.

1. Run **Bank domain** with the initial sample rules. It should show Blocked and zero mock body requests, even in an approved conversation.
2. Run **Unknown sender** in Balanced mode. Select **Read once**, then run it again. The message returns to Review. Allowing or blocking a sender edits the draft. Select **Save rules** to persist it.
3. Try Strict, Balanced and Automatic modes, set a history range, and test exclusions before saving. Use one rule per line. Enable subdomains for child hosts. Examples use synthetic addresses and conversation IDs. They do not constitute a complete list of protected institutions.

Rules apply to plain parsed addresses, visible recipients and available Bcc, labels, subjects and conversation IDs. Unknown address syntax and incomplete metadata block the mock request. The built-in English subject and recruiting-platform lists are heuristics. No real message parser, sender authentication, Gmail authorization or live fetch is included. The desktop simulator is unavailable in the temporary browser preview.
