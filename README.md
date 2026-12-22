# ApplyTrack

ApplyTrack is a desktop app for Linux that keeps track of job applications and academic applications (PhD and Master's programs, scholarships, professors and universities) in one place. It works offline, apart from reading a link you paste and daily exchange rates. Everything is stored in one folder on your computer, `~/Documents/ApplyTrack`, which you can open, copy and back up.

Current version: **1.10.0**

![The ApplyTrack dashboard: today's tasks, deadlines and how jobs and academic applications are going](docs/images/dashboard.png)

## Contents

- [Install](#install)
- [Update to a new version](#update-to-a-new-version)
- [Your data and backups](#your-data-and-backups)
- [Screenshots](#screenshots)
- [Using ApplyTrack](#using-applytrack)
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
   sudo apt install ./src-tauri/target/release/bundle/deb/ApplyTrack_1.10.0_amd64.deb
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
| `Templates/` | A plain text copy of your email templates, rewritten after each change. |
| `Backups/` | A daily copy (the newest 30 days, then weekly for 12 weeks and monthly for 12 months), plus copies saved before upgrades and restores. |

In **Settings › Your data** you can open the folder, save a backup copy anywhere, restore a daily copy, or restore from a backup file. Restoring saves your current records to `Backups/` first.

Good to know:

- Only one ApplyTrack window can edit the folder at a time.
- Nothing is deleted automatically. Records in **Trash & archive** stay until you choose **Delete forever**, which asks first and offers Undo for a few seconds.
- ApplyTrack does not connect to any email account. Gmail import code is in the source but turned off.
- ApplyTrack goes online only when you ask it to read a link (that one page) and about once a day for exchange rates (api.frankfurter.dev). Nothing about you is sent. Everything else works offline.

## Screenshots

All screenshots use made-up sample records.

**Applications › Jobs**: every job with its tag, status, and how long ago you applied.

![Jobs list with status chips, filters and keyword search](docs/images/jobs.png)

**Applications › Academics**: PhD and Master's programs, scholarships and professors.

![Programs list with university, country, deadline and sent date](docs/images/academics.png)

**Templates**: your emails in categories, with placeholders filled from each record.

![Templates page with categories on the left and template cards with highlighted placeholders](docs/images/templates.png)

![Your CVs on the Documents page: one card per general CV with Replace, View and Versions](docs/images/cvs.png)

**Company watch**: new roles from the job lists of companies you chose, checked once a day.

![Company watch with new roles from watched companies and their actions](docs/images/company-watch.png)

**Letters**: every statement of purpose and motivation letter, per program, with the version you submitted.

![Letters tab with each letter's program, university, status and word count](docs/images/letters.png)

![Letter form with word count against the limit and every earlier version](docs/images/letter-form.png)

**Weekly summary**: what you sent in the last 7 days, what is due in the next 7 and who to follow up with.

![Weekly summary with Sent, Replies and changes, Coming up and Follow up](docs/images/weekly.png)

**Paper reviews**: the papers you read for each professor, with your notes.

![Papers list with reading status, rating and the professors each paper belongs to](docs/images/papers.png)

**Write email**: a template filled for one professor, ready to open in Gmail or your mail app.

![Write email window with the filled-in email and the placeholders still to fill](docs/images/write-email.png)

**Add from link**: paste a job or program link and check what was read before it goes into the form.

![Job form with the values read from a job board link, each with its source](docs/images/add-from-link.png)

**Calendar**: interviews, deadlines, follow-ups and your own tasks.

![Calendar month view with interviews, deadlines and tasks](docs/images/calendar.png)

**Insights**: how your applications are going over any period.

![Insights with sent, answered and interview rates and a chart of applications sent](docs/images/insights.png)

## Using ApplyTrack

The sidebar has these pages:

- **Dashboard**: today's tasks, this week at a glance, upcoming deadlines and records waiting for a reply.
- **Weekly summary**: what you sent in the last 7 days, replies and status changes, what is due in the next 7 days and who to follow up with (follow-up dates, and applications with no reply for 14 days or more). Each line opens its record. Save it as a text file or PDF, add the follow-ups to the calendar, and turn on a weekly desktop reminder (Sunday 18:00 by default).
- **Local time**: professors, universities, programs and jobs show the time where they are, and whether it is a good time to email. Add the city (with its state, like "Austin, TX") to the university. Outside office hours, **Remind me then** puts the next good time in your calendar.
- **Applications**: switch between **Academics** (Programs, Scholarships, Professors, Papers, Letters) and **Professional** (Jobs, CV drops).
  - Each program, scholarship, university and professor has **Letters**: statement of purpose, motivation letter, personal statement, research proposal, cover letter or your own kind, as text, a file or both. Every version is kept, with a word count against an optional limit. **Mark as submitted** remembers which version went with the application; **Start from another letter** copies another university's letter as a draft.
  - Each record gets a permanent tag: J for jobs, A for academic records, D for CV drops.
  - Rows show how long ago you applied, such as "2 wk ago".
  - Use **CV drops** for CVs left with companies that have no opening. **Drop again** keeps every earlier drop and the CV you sent each time.
- **Saved links**: jobs and programs to look at later, with a note and an apply-by date. **Make a job** or **Make a program** turns one into a record.
- **Company watch**: career pages of companies you choose, checked once a day. New roles that fit your keywords and places (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Personio, Recruitee), or the new lines on a careers page without a job list. **Add to Jobs**, **Save for later** or **Dismiss** each one.
- **Templates**: the emails you send most, in your own categories, with placeholders such as `{last_name}`, `{research_area}` or `{company}`.
- **Calendar**: deadlines, interviews, follow-ups and your own tasks, in Day, Week, Month, Year or Agenda view. You can export items to an `.ics` file for GNOME Calendar or Google Calendar.
- **Documents**: every file, and where you used it. PDFs, images and text open inside ApplyTrack. **Your CVs** at the top keeps your general CVs ("Data engineering", "AI/ML", "Research"…) with a **Replace** button; every earlier version is kept, and each application remembers the exact version you sent.
- **Insights**: how your applications are going over a chosen period.
- **Organizations**: companies and universities, with their roles and programs.
- **Import & export**: jobs from and to CSV files.
- **Trash & archive**: restore records, or delete them for good.
- **Settings**: theme, text size, your list of countries, your home currency, the program document checklist, keyboard shortcuts and your data folder.

Tips:

- **Write email.** Open a job, professor or program and choose **Write email**. Pick a template, check the email, then **Open in Gmail** or **Open in mail app**. ApplyTrack never reads or sends mail; afterwards it asks whether you sent it and logs it with the record. **Email several** on the Professors list writes to each professor separately, one after another.
- **Add from link.** Paste a job advert (Greenhouse, Lever, Ashby, SmartRecruiters, Workday, Workable, Personio, or a page with standard job data) or a program page (DAAD, many university pages). You see every value found and where it came from before anything goes into the form. LinkedIn, Indeed, Glassdoor, Handshake and XING need a login and are not read: paste their text instead.
- **Deadlines with a time zone.** Any deadline can have a time and zone, such as 23:59 New York. It is shown in your time with the original next to it.
- **Germany.** Turn on **Applies via uni-assist** for a program to get a reminder to request your VPD 8 weeks before the deadline.
- **Fees in your currency.** Fees and salaries in other currencies also show roughly in NPR (or the currency you choose in Settings), from daily central bank rates.

- **Paper reviews.** Open a professor and choose **Add paper** under Papers: the paper's details, an optional PDF, To read / Reading / Done, a rating, and your notes (summary, key ideas, strengths, weaknesses, relevance to your research, questions to ask). One paper can belong to several professors. **Academics › Papers** lists and searches them all. Nothing is looked up online.
- **Search with several keywords.** Type a word and press Enter (or type a comma) to keep it, then add more. Choose **Match all** or **Match any**. Each page remembers its filters and search.
- **Export one record.** Open a record and choose **Export**: a text file, or a PDF through the print window ("Print to File").
- **Forms never lose what you typed.** Esc, clicking outside, ×, Cancel and closing the app all ask before throwing away unsaved changes.
- **Keyboard shortcuts.** Ctrl+K searches the current page, Ctrl+N adds a record, Ctrl+Enter saves the open form and Esc closes a window or menu.
- **Reminders.** Desktop alerts are opt-in. To get them while the window is closed, tick **Keep reminders running** in the Calendar's Reminder settings. ApplyTrack then starts at login in the tray, and closing the window only hides it. Use **Quit ApplyTrack** in the tray menu to stop it.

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
| Package contents and a smoke launch | `scripts/check-package.sh src-tauri/target/release/bundle/deb/ApplyTrack_1.10.0_amd64.deb` |
| Every form and flow in WebKitGTK, at three window sizes | `scripts/check-webkit-e2e.sh` |
| Weekly notification, due reminder and PDF in the real program, on a hidden desktop | `scripts/check-native.sh src-tauri/target/release/applytrack` |
| Upgrade from an older package | `scripts/check-upgrade.sh OLD.deb NEW.deb src-tauri/target/release/deps/applytrack-HASH` |

Notes:

- `check-package.sh` needs desktop-file-utils and a graphical session. It unpacks the package into a temporary folder, checks the desktop entry, icon and libraries, and launches it with isolated settings.
- `check-webkit-e2e.sh` drives the real interface in WebKitGTK (the engine the app uses) against the real Rust storage, in a throwaway `/tmp` folder. It needs python3-gi with WebKit2 4.1.
- For `check-upgrade.sh`, build the Rust tests first and use the test binary path that Cargo prints. Add `previous` when the old package uses the storage format just before this one (1.8.0 to 1.9.0), or `same-schema` when both use the same format. It opens and closes three windows in a temporary home; leave them alone while it runs.
- `scripts/launch-test-profile.sh` opens a separate, persistent test profile. Use it only with synthetic records.

## More documentation

- [Progress, decisions and test results](docs/PROGRESS.md)
- [Release checks](docs/RELEASE.md)
- [Storage format changes](docs/MIGRATIONS.md)
- Release notes: `docs/RELEASE-NOTES-<version>.md`

## License

ApplyTrack is released under the [MIT License](LICENSE). Copyright (c) 2026 Sugam Dahal.
