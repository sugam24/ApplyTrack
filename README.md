# ApplyTrack

Offline-first Linux application tracker. Desktop version 1.4.0 keeps jobs, academics, tasks, documents and privacy rules in one visible folder, `~/Documents/ApplyTrack`. The browser preview is temporary and loses all records when reloaded. Use fictional jobs while evaluating recovery.

## Test profile

Use `scripts/launch-test-profile.sh` to reopen the persistent test workspace. Close any earlier test window first. This uses separate data, config and cache directories under your home directory and the same Linux login keyring. Use only synthetic records and a separate Google test account. See [release checks](docs/RELEASE.md) before using real records.

## Launch the desktop app

From the project root, run `./src-tauri/target/release/applytrack` to open the built desktop app directly. No development server is required.

For a system launcher on Ubuntu amd64, install the generated package and open ApplyTrack from the applications menu.

```bash
sudo apt install ./src-tauri/target/release/bundle/deb/ApplyTrack_1.4.0_amd64.deb
```

Installing 1.0.0 over the 1.0.0-rc.1 package (Debian version `1.0.0~rc.1`) is a normal apt upgrade with the same database format. No migration or pre-upgrade snapshot is needed.

## Your data folder

Everything lives in `~/Documents/ApplyTrack`. Uninstalling ApplyTrack never touches it, so copying this folder to another drive or a cloud folder is a complete backup.

- `Documents/` has your CVs, cover letters and other files as normal files, sorted into folders by type. ApplyTrack also keeps a copy inside its records, so a deleted file comes back on the next launch.
- `Data/applytrack.db` holds jobs, academics, calendar and settings as a plain SQLite file that DB Browser for SQLite, LibreOffice Base or Python can open. Close ApplyTrack before copying it.
- `Backups/` has a daily copy (newest 30 days, then weekly for 12 weeks and monthly for 12 months) plus copies saved before upgrades and restores.

Only one window can edit the folder at a time. Your Gmail sign-in, if connected, stays in the Linux login keyring and is never written to this folder.

On the first launch of 1.1.0, records from the older hidden encrypted profile (`~/.local/share/dev.applytrack.desktop/desktop/`) are converted into this folder and checked. Unlock the login keyring if asked; this is the only time it is needed. The old folder stays as it was, with a `MOVED.txt` note, and can be deleted later. Debug builds and runs with a custom `XDG_DATA_HOME` (including the test profile launcher) keep using the hidden encrypted profile.

In **Settings › Your data** you can open the folder, save a backup copy anywhere, restore a daily copy or restore from a backup file. Restoring saves your current records to Backups first. Older passphrase-protected backups still restore after you enter their passphrase.

## Browser preview

Use Node 22.22+ and npm 11. Run `npm ci` on a clean checkout, then `npm run dev -- --host 127.0.0.1`. Open the address Vite prints. Stop it with Ctrl+C before starting Tauri.

## Ubuntu desktop build

Install a recent stable Rust toolchain including Cargo and the Ubuntu development packages.

```sh
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libssl-dev libdbus-1-dev libnotify-bin xdg-utils tzdata zenity gnome-keyring librsvg2-dev libxdo-dev libayatana-appindicator3-dev
npm run tauri dev
```

After stopping development mode, run `npm run tauri build`. Stable versions such as 1.0.0 need no further step. Only for a prerelease version such as `X.Y.Z-rc.N`, run `scripts/prepare-rc.sh` on the generated deb so its Debian version becomes `X.Y.Z~rc.N` and sorts before the stable release. Never run it on a stable package.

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
scripts/check-package.sh src-tauri/target/release/bundle/deb/ApplyTrack_1.4.0_amd64.deb
```

The script requires desktop-file-utils. It extracts the package into a temporary directory, checks the desktop entry, icon and runtime libraries, then launches the packaged binary with isolated settings. With `--smoke-test`, React runs ten synthetic privacy checks and sends the native version back to Rust after mounting. Rust checks the version and closes the window. A normal launch stays open.

## Jobs and companies in 0.3.0

Open **Companies** to search by employer, view all active roles or rename the company across those roles. The directory groups names ignoring case and repeated spaces. Trashed jobs keep their original company name.

Use **Add job** or Ctrl+N to record a job. **More job details** includes deadlines, pay, recruiter, application materials and tags. The CV field attaches a real file (a saved one or a new upload) and the cover letter can be a file or text. PDFs, images and text files open in the built-in viewer. Use **Edit** to revise a record. Matching company and job ID or matching normalized posting URL prompts for confirmation. Similar titles alone do not block a save.

**CSV** accepts UTF-8 files up to 5 MB and 10,000 rows. Review the column mapping and preview. Imports skip invalid rows and default to excluding duplicates. Importing appends records. Export includes active jobs and their details in plaintext. Values that resemble spreadsheet formulas gain a leading apostrophe. For complete recovery copy the ApplyTrack folder or save a backup copy in Settings.

Before upgrading, export a portable backup from the current version. The release candidate creates an encrypted local snapshot before upgrading existing profiles. Older app versions cannot read the upgraded database.

## Academics in 0.4.0

Open **Academics** and add a university. Add professors and log sent messages, replies and meetings. Set funding and availability separately from interest. Open **PhD applications**, select a university, enter the program and intake, and check the faculty to link. Reuse the same professor across applications. Add a checklist and track invitation, submission, receipt and reminder dates for each recommender.

Scholarships can stand alone. Use the optional links to associate awards with universities, professors or applications. Each tab supports search, stage filters and archiving. Archived records retain their links. Select **Archived** to restore them.

While in Academics, Ctrl+N opens a form for the current tab, Ctrl+K focuses search and Ctrl+Enter saves an open form. Communications and document references are manual entries. Calendar rules use outreach dates and academic deadlines. The CSV workflow remains job-only.

Restoring a backup from before 0.4.0 replaces all data and leaves the academic workspace empty. Check the preview counts and keep a current portable backup.

## Calendar and documents

**Overview** opens with a **Today** list: overdue and due items with Done and Snooze, plus counts for Overdue, Today and the next 7 days.

In **Calendar**, choose Agenda, Week or Month. The agenda groups items into Overdue, Today, Tomorrow, Next 7 days and Later. Completed items are hidden until you pick **Completed** in the filter. Week shows an hourly grid with an All day row. Click an empty hour to add something at that time. Month shows up to three items a day; click the day number for the full list.

Select **+ Add** for a task, interview or deadline. Leave time empty for an all-day item. With a time you can set its length and time zone, which defaults to yours. Add a link or place and notes. Click any item to see details, open the linked record, snooze it (1 hour, tomorrow morning, next week or a date), edit or delete it. Dates that come from a record, such as a job follow-up or PhD deadline, change on that record.

Each deadline appears once with a countdown. The reminder offsets in **Reminder settings** (for example 30, 14, 7 and 1 days before) only decide when notifications fire, and stop once the deadline is marked done. Recommender reminder dates without a received letter and expected decision dates also appear.

When a job, PhD application or professor reaches Interview, Final interview or Meeting, ApplyTrack asks for the date and time. Choose **Skip for now** to add it later.

**Export to calendar** saves the items in the current filter as an .ics file, which GNOME Calendar opens and Google Calendar imports under Settings › Import & export. **Add to my calendar (.ics)** on an item exports just that one. The file is not encrypted and is a one-time copy, so re-export after changes.

Private desktop alerts are opt-in and contain no names. They fire while ApplyTrack runs. To keep them running, tick **Keep reminders running** in Reminder settings: ApplyTrack opens at login, starts hidden in the tray, and closing the window hides it. Open it from the tray menu or the app launcher, and use **Quit ApplyTrack** in the tray menu to stop it. Unticking removes the login entry. A logged Reply cancels the outstanding outreach reminder for that professor. Bounce and Vacation reply are separate log types.

Use **Documents** in the desktop app to click or drop a PDF, Word, ODT, text or image file up to 20 MB. The type is guessed from the file name, and you can link it to jobs and applications. Changed contents create a separate version even with the same name; identical copies share one file. **View** opens PDFs, images and text inside ApplyTrack; Word and ODT open in the default app. **Remove** moves the file to the desktop Trash. Professors, PhD applications, scholarships and universities have a Files section for the same files.

Export a portable backup before upgrading. Restoring a backup from before 0.5.0 replaces the entire workspace and clears tasks and document copies. Each daily snapshot includes the vault. Since 1.0.0, ApplyTrack keeps the newest 30 daily snapshots plus one per week for 12 weeks and one per month for 12 months, and deletes older `daily-*.db` files after a new daily snapshot succeeds. Upgrade and pre-restore snapshots and your exports are never pruned.

## Offline email privacy simulator in 0.6.0

Use **Privacy** in the desktop app. The simulator works without connecting Gmail. It passes synthetic metadata to Rust. Its transport counts single-message body requests without requesting any content. No credentials or mailbox data are needed.

1. Run **Bank domain** with the initial sample rules. It should show Blocked and zero mock body requests, even in an approved conversation.
2. Run **Unknown sender** in Balanced mode. Select **Read once**, then run it again. The message returns to Review. Allowing or blocking a sender edits the draft. Select **Save rules** to persist it.
3. Try Strict, Balanced and Automatic modes, set a history range, and test exclusions before saving. Use one rule per line. Enable subdomains for child hosts. Examples use synthetic addresses and conversation IDs. They do not constitute a complete list of protected institutions.

Rules apply to plain parsed addresses, visible recipients and available Bcc, labels, subjects and conversation IDs. Unknown address syntax and incomplete metadata block the mock request. The built-in English subject and recruiting-platform lists are heuristics. The simulator does not authenticate senders or contact Gmail. The desktop simulator is unavailable in the temporary browser preview.

## Gmail test account in 0.7.0

Live Google sign-in and an empty-mailbox sync were verified with a dedicated test account. Nonempty live mail is still covered only by synthetic provider tests. Use a dedicated test mailbox containing only synthetic messages. Do not connect your primary mailbox yet.

1. In a separate [Google Cloud project](https://console.cloud.google.com/), enable Gmail API. Configure Google Auth Platform for Testing and register the test address under Audience. Create an OAuth client of type Desktop app and download its JSON outside this repository.
2. Open **Privacy**. Replace the example rules with the test contacts, protected addresses and labels. Use a short history range. Run the offline examples and save the rules.
3. Open **Gmail**, review the scope warning, acknowledge it and choose **Connect test account**. Select the downloaded JSON in the native picker and enter the primary address of the test account. Complete Google authorization in the system browser. Do not paste credentials into chat.
4. Select **Sync now**. Review metadata counts. Eligible and Needs review count pending unique items in the current window. Excluded counts messages skipped during the last run. Manual is the default. You can also select startup or every 15 minutes while open.
5. To test offline recovery, interrupt connectivity during a sync and retry after reconnecting. Verify the last successful checkpoint remains unchanged on failure. Compare counts after a restart and after repeating sync. Save changed rules to clear existing decisions and rescan.
6. Google test projects expire sign-in after about seven days. When sync reports that authorization expired, choose **Reconnect test account** and sign in with the same address. The checkpoint, pending review items and imports are kept. A different account is refused and its new grant is revoked.
7. **Disconnect locally** clears the local session and keyring entry. **Revoke and disconnect** requests revocation from Google first. A token that already expired or was revoked counts as revoked. If Google refuses otherwise or the keyring is unavailable, review [Google Account connections](https://myaccount.google.com/connections). Restoring an archive disconnects locally. Reconnect explicitly afterward.

The [Gmail read-only scope](https://developers.google.com/workspace/gmail/api/auth/scopes) is restricted and permits broader access than the metadata requests made here. Local policy cannot limit a stolen token. External projects in Testing generally receive [refresh tokens that expire after seven days](https://developers.google.com/identity/protocols/oauth2#expiration) for this scope. Reconnect if required.

The app follows the [desktop authorization flow](https://developers.google.com/identity/protocols/oauth2/native-app) and [Gmail synchronization guidance](https://developers.google.com/workspace/gmail/api/guides/sync). It uses selected subject keywords, approved contacts and labels for candidate discovery. This can miss mail. Scheduled sync reads metadata only. The app cannot send mail. The Gmail session is excluded from backups. Imported facts and deduplication fingerprints are backed up. Browser preview has no Gmail connection.

## Reviewing messages in 0.9.0

Use a synthetic mailbox only. In **Gmail**, select **Sync now**. A full scan can reuse completed batches after interruption when the local day and Gmail history watermark still match. A changed watermark starts a fresh scan. Select a history range under **Privacy**. Saving a policy clears the pending preview and proposals. Imported facts stay in your workspace.

1. Use **Inspect sender** to see the From address. This is a header, not proof of identity. **Open in Gmail** opens the default browser account. Check that it is the test account. Ignore unwanted items. Allowing or blocking a sender or domain changes your privacy rules and requires a new sync.
2. For an unfamiliar applicant portal, use **Read once** after inspection. For eligible mail, select individual rows or the displayed group and choose **Analyze selected**. Stop the batch at any time. Completed proposals are saved individually. Select the remaining eligible rows to continue.
3. Analyzing a message requests its full MIME structure. Inline content may arrive. The Rust parser uses the subject and supported UTF-8 plain text, ignores named files, HTML and external attachments, and discards content. Short English phrase lists can miss messages and misclassify replies. Subject-only results are flagged. Leave automatic application off during initial testing.
4. Check the suggested event and link. For an unknown confirmation, add a job or academic record first, then return and link it. Approve to record the event. Interviews, assessments and document requests create a review task due today. Schedule actual appointments separately. Offers, funding and admission events leave the decision to you.
5. In **Imported events**, select **Undo**. This keeps an audit trail, preserves changed values and prevents another automatic import of the same message. Check the linked record and Calendar. Undo remains available after disconnect.

## Working with records

In **Jobs**, expand **Table options & bulk changes** to choose sorting, save a status filter, show one optional column or change selected job stages. History includes linked tasks and documents. Ctrl+K from Overview opens job search with matching academics, tasks and document names. In Academics the shortcut searches the current tab. Settings can restore the getting started guide or enlarge text.

**Analytics** groups active records by applied or submitted date. Set both endpoints for an inclusive cohort. Undated records, archived entries and trash are excluded. The response metric uses imported substantive events. Manually changing a job stage cannot supply a dated email reply. Professor responses use logged replies following outreach. Funding summarizes the funding flag for contacted professors.

## Packaged upgrade rehearsal

On Wayland, build the Rust tests as described above. Use the executable path printed by Cargo on the Running unittests line, relative to src-tauri. From the repository root run the following, replacing HASH with that build's suffix.

```bash
scripts/check-upgrade.sh src-tauri/target/release/bundle/deb/ApplyTrack_0.6.0_amd64.deb src-tauri/target/release/bundle/deb/ApplyTrack_1.4.0_amd64.deb src-tauri/target/release/deps/applytrack-HASH
```

To rehearse a same-schema upgrade from the release candidate, add `same-schema`. It also checks that no migration snapshot is created and that a portable backup restores into a fresh profile.

```bash
scripts/check-upgrade.sh src-tauri/target/release/bundle/deb/ApplyTrack_1.0.0-rc.1_amd64.deb src-tauri/target/release/bundle/deb/ApplyTrack_1.4.0_amd64.deb src-tauri/target/release/deps/applytrack-HASH same-schema
```

Use trusted local builds only. The script opens and stops three desktop windows in a temporary home with a private D-Bus and keyring. Leave those windows alone while the Rust test seeds a synthetic job, verifies the upgrade from schema 5 to 7 and restores the pre-upgrade snapshot. The script removes its temporary profile on exit.
