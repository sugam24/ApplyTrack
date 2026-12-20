# ApplyTrack

ApplyTrack is a desktop app for Linux that keeps track of job applications and academic applications (PhD and Master's programs, scholarships, professors and universities) in one place. It works offline. Everything is stored in one folder on your computer, `~/Documents/ApplyTrack`, which you can open, copy and back up.

Current version: **1.5.2**

![The ApplyTrack dashboard: today's tasks, deadlines and how jobs and academic applications are going](docs/images/dashboard.png)

## Contents

- [Install](#install)
- [Update to a new version](#update-to-a-new-version)
- [Your data and backups](#your-data-and-backups)
- [Screenshots](#screenshots)
- [Using ApplyTrack](#using-applytrack)
- [Gmail (optional)](#gmail-optional)
- [Build it yourself](#build-it-yourself)
- [Checks for developers](#checks-for-developers)
- [More documentation](#more-documentation)
- [License](#license)

## Install

ApplyTrack runs on Ubuntu (amd64). It is installed from a `.deb` package that you build inside the project folder. No ready-made download is published yet.

1. Open a terminal and go to the project folder. If you don't have it yet, download it first with `git clone https://github.com/sugam24/ApplyTrack.git`.

   ```bash
   cd ~/Projects/ApplyTrack
   ```

   Use the path where your copy is, for example `cd ApplyTrack` right after cloning.

2. If you haven't built the package yet, build it now (this takes a few minutes the first time). See [Build it yourself](#build-it-yourself) for what to install beforehand.

   ```bash
   npm ci
   npm run tauri build
   ```

3. Install the package:

   ```bash
   sudo apt install ./src-tauri/target/release/bundle/deb/ApplyTrack_1.5.2_amd64.deb
   ```

4. Open **ApplyTrack** from the applications menu.

Keep the `./` at the start of the path. It tells apt to install the file in this folder instead of searching online. 

## Update to a new version

Run the same two steps with the new version number. Your records stay where they are, and ApplyTrack saves a copy of them before any change to how they are stored.

```bash
cd ~/Projects/ApplyTrack
sudo apt install ./src-tauri/target/release/bundle/deb/ApplyTrack_<version>_amd64.deb
```

What changed in each version is in `docs/RELEASE-NOTES-<version>.md`.

## Your data and backups

Everything lives in `~/Documents/ApplyTrack`. Uninstalling ApplyTrack never touches this folder, so copying it to another drive or a cloud folder is a complete backup.

| Folder | What it holds |
| --- | --- |
| `Documents/` | Your CVs, cover letters and other files, as normal files sorted by type. ApplyTrack also keeps a copy, so a deleted file comes back on the next launch. |
| `Data/applytrack.db` | Jobs, academic records, calendar and settings, as a plain SQLite file. Close ApplyTrack before copying it. |
| `Backups/` | A daily copy (the newest 30 days, then weekly for 12 weeks and monthly for 12 months), plus copies saved before upgrades and restores. |

In **Settings › Your data** you can open the folder, save a backup copy anywhere, restore a daily copy, or restore from a backup file. Restoring saves your current records to `Backups/` first.

Good to know:

- Only one ApplyTrack window can edit the folder at a time.
- Nothing is deleted automatically. Records in **Trash & archive** stay until you choose **Delete forever**, which asks first and offers Undo for a few seconds.
- If you connect Gmail, the sign-in stays in the Linux login keyring and is never written to this folder.

## Screenshots

All screenshots use made-up sample records.

**Applications › Jobs**: every job with its tag, status, and how long ago you applied.

![Jobs list with status chips, filters and keyword search](docs/images/jobs.png)

**Applications › Academics**: PhD and Master's programs, scholarships and professors.

![Programs list with university, country, deadline and sent date](docs/images/academics.png)

**Calendar**: interviews, deadlines, follow-ups and your own tasks.

![Calendar month view with interviews, deadlines and tasks](docs/images/calendar.png)

**Insights**: how your applications are going over any period.

![Insights with sent, answered and interview rates and a chart of applications sent](docs/images/insights.png)

## Using ApplyTrack

The sidebar has these pages:

- **Dashboard**: today's tasks, upcoming deadlines and records waiting for a reply.
- **Applications**: switch between **Academics** (Programs, Scholarships, Professors) and **Professional** (Jobs, CV drops).
  - Each record gets a permanent tag: J for jobs, A for academic records, D for CV drops.
  - Rows show how long ago you applied, such as "2 wk ago".
  - Use **CV drops** for CVs left with companies that have no opening. **Drop again** keeps every earlier drop and the CV you sent each time.
- **Calendar**: deadlines, interviews, follow-ups and your own tasks, in Day, Week, Month, Year or Agenda view. You can export items to an `.ics` file for GNOME Calendar or Google Calendar.
- **Documents**: every file, and where you used it. PDFs, images and text open inside ApplyTrack.
- **Insights**: how your applications are going over a chosen period.
- **Organizations**: companies and universities, with their roles and programs.
- **Import & export**: jobs from and to CSV files.
- **Trash & archive**: restore records, or delete them for good.
- **Gmail** and **Privacy**: optional email import with your own privacy rules.
- **Settings**: theme, text size, your list of countries, keyboard shortcuts and your data folder.

Tips:

- **Search with several keywords.** Type a word and press Enter (or type a comma) to keep it, then add more. Choose **Match all** or **Match any**. Each page remembers its filters and search.
- **Export one record.** Open a record and choose **Export**: a text file, or a PDF through the print window ("Print to File").
- **Forms never lose what you typed.** Esc, clicking outside, ×, Cancel and closing the app all ask before throwing away unsaved changes.
- **Keyboard shortcuts.** Ctrl+K searches the current page, Ctrl+N adds a record, Ctrl+Enter saves the open form and Esc closes a window or menu.
- **Reminders.** Desktop alerts are opt-in. To get them while the window is closed, tick **Keep reminders running** in the Calendar's Reminder settings. ApplyTrack then starts at login in the tray, and closing the window only hides it. Use **Quit ApplyTrack** in the tray menu to stop it.

## Gmail (optional)

Gmail import is still being tested. Use a separate test Google account with synthetic messages only, not your main mailbox.

1. In your own [Google Cloud project](https://console.cloud.google.com/), enable the Gmail API. Set the Google Auth Platform to **Testing** and add the test address under **Audience**. Create an OAuth client of type **Desktop app** and download its JSON file outside this repository.
2. Open **Privacy**. Set the contacts, protected addresses and labels, choose a short history range, try the offline examples, and save the rules.
3. Open **Gmail**, read the scope warning and choose **Connect test account**. Pick the downloaded JSON file, enter the test address and finish signing in in your browser.
4. Choose **Sync now**. Only message metadata is read during sync. A message's text is read only when you choose **Read once** or **Analyze selected**, and nothing is ever sent.
5. Review the suggestions. Approve the ones that are right, or use **Undo** under **Imported events** later.

Google test projects end the sign-in after about seven days. When sync says so, choose **Reconnect test account**. **Disconnect locally** removes the local sign-in. **Revoke and disconnect** also asks Google to cancel access.

The Gmail read-only scope allows more access than ApplyTrack uses. See Google's [scope documentation](https://developers.google.com/workspace/gmail/api/auth/scopes) and [token expiry rules](https://developers.google.com/identity/protocols/oauth2#expiration).

## Build it yourself

You need Node 22.22 or newer, npm 11, a recent stable Rust toolchain, and these Ubuntu packages:

```bash
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libssl-dev libdbus-1-dev libnotify-bin xdg-utils tzdata zenity gnome-keyring librsvg2-dev libxdo-dev libayatana-appindicator3-dev
```

Then, from the project folder:

```bash
cd ~/Projects/ApplyTrack
npm ci
npm run tauri build
```

The package is written to `src-tauri/target/release/bundle/deb/`. Install it as described in [Install](#install).

To run the app without installing it, use `./src-tauri/target/release/applytrack`. For development with live reload, use `npm run tauri dev`.

This checkout also has an ignored `.native/` folder with a local Rust toolchain and libraries. To build with it instead:

```bash
cd ~/Projects/ApplyTrack
source .native/env
CARGO_NET_OFFLINE=true npm run tauri build
```

Only for a prerelease version such as `X.Y.Z-rc.N`, run `scripts/prepare-rc.sh` on the built package so it sorts before the stable release. Never run it on a stable package.

**Browser preview.** `npm run dev -- --host 127.0.0.1` opens the interface in a browser with sample data that disappears on reload. It has no storage, Gmail or file features.

## Checks for developers

Run these from the project folder. Use synthetic data only.

| Check | Command |
| --- | --- |
| Interface tests | `npm test` |
| Interface build | `npm run build` |
| Storage, migration and mail tests | `source .native/env && cd src-tauri && cargo test --locked --offline --release --features tauri/custom-protocol` |
| Package contents and a smoke launch | `scripts/check-package.sh src-tauri/target/release/bundle/deb/ApplyTrack_1.5.2_amd64.deb` |
| Every form and flow in WebKitGTK, at three window sizes | `scripts/check-webkit-e2e.sh` |
| Upgrade from an older package | `scripts/check-upgrade.sh OLD.deb NEW.deb src-tauri/target/release/deps/applytrack-HASH` |

Notes:

- `check-package.sh` needs desktop-file-utils and a graphical session. It unpacks the package into a temporary folder, checks the desktop entry, icon and libraries, and launches it with isolated settings.
- `check-webkit-e2e.sh` drives the real interface in WebKitGTK (the engine the app uses) against the real Rust storage, in a throwaway `/tmp` folder. It needs python3-gi with WebKit2 4.1.
- For `check-upgrade.sh`, build the Rust tests first and use the test binary path that Cargo prints. Add `same-schema` when both versions use the same storage format. It opens and closes three windows in a temporary home; leave them alone while it runs.
- `scripts/launch-test-profile.sh` opens a separate, persistent test profile. Use it only with synthetic records.

## More documentation

- [Progress, decisions and test results](docs/PROGRESS.md)
- [Release checks](docs/RELEASE.md)
- [Storage format changes](docs/MIGRATIONS.md)
- Release notes: `docs/RELEASE-NOTES-<version>.md`

## License

ApplyTrack is released under the [MIT License](LICENSE). Copyright (c) 2026 Sugam Dahal.
