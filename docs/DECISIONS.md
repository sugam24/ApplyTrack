# Initial decisions

Target Ubuntu deb first. Use Tauri 2 and React with local CSS and Lucide icons. Browser preview supports UI development independently of Rust. The only persisted preference is the theme. Keep practice records in memory until encrypted storage is available. No mailbox integration or remote services are configured.

## 0.2.0

Desktop storage now uses bundled SQLCipher with a random key in Linux Secret Service. Debug and release keys and directories are separate. Zenity handles native file selection, passphrases and confirmation outside React. Unsupported or unavailable encryption stops desktop writes. Browser preview retains in-memory data only. Archive format 1 covers jobs and history. See MIGRATIONS.md.

## 0.3.0

Companies are grouped from active jobs. Renaming updates the selected active jobs and their histories in a single transaction. Job details store text references to submitted materials until document management is available. Papa Parse handles CSV mapping and preview locally. The Rust backend validates and commits each accepted batch atomically. Desktop CSV export uses a native file picker and refuses to overwrite files.

## 0.4.0

Academic tracking is a separate workspace within the existing desktop profile. University and professor records are reusable across programs and intakes. Program and intake are stored on each PhD application. Scholarships link optionally to a program through its application. Academic archiving is reversible and preserves relationships. Communication logs are manual and document fields are references until the encrypted vault ships.

## 0.5.0

Store document bytes inside SQLCipher so a consistent snapshot includes the vault. Restrict imports to 20 MB per document. Keep reminders derived from job and academic records and persist user overrides, manual tasks and notification receipts. Timed tasks keep UTC and the original zone. Calendar dates remain local dates. Generic libnotify messages are optional. Closing ApplyTrack stops reminder checks.

## 0.6.0

The desktop simulator passes metadata to one Rust decision function. Rules and approvals are loaded only on the Privacy page. A counter implements the transport during simulation. The only permitted transport operation targets an individual message ID. History windows use inclusive local dates. Unfamiliar candidates require review in Balanced mode. Explicitly selecting Automatic broadens the relevant candidates without overriding exclusions.

Before real integration, validate provider metadata and sender identity, bind identifiers to the account, and recheck the latest saved policy immediately before each read. Simulation metadata and one-time choices are transient. No live mailbox actions are present.

## 0.7.0

Test-account OAuth uses the system browser, loopback on an ephemeral IPv4 port, random state and S256 PKCE. Only fixed Google endpoints are contacted. The desktop client file and address prompt stay in Rust. Refresh credentials live in Secret Service and access tokens last for one operation. Account identity is checked before scanning. Manual synchronization is the default.

The sync adapter requests candidate identifiers, label mapping and selected metadata. It discards headers after applying the existing policy. It never requests full messages, attachments or whole threads. The UI receives aggregate counts. Unknown senders can remain pending review. Header-based decisions are provisional. Classification and body access require additional validation in phase 8.

## Mail review and analytics in 0.9.0

Keep scheduled sync metadata-only. Persist partial full-scan progress on the first eligible item and every 25 eligible items. Reuse it only on the same date and history watermark, after repeating candidate discovery. Recheck account, message identity, local policy and revision before individual content requests. Process only the first supported plain-text part. Headers, body and credentials stay out of logs. The inspected sender is returned transiently to the review screen.

Each review runs in a transaction with an account-scoped unique fingerprint. Only an explicitly opted-in selection can automatically apply strong matches for allowed contacts. Automated rejections additionally require an active dated job. Other events need review. A linked conversation ranks first, then application reference, employer plus job ID, professor address and cycle, then name or role. Ambiguity requires manual linking. Undo compares recorded values with current values before reversing them. An edit that restores the identical value cannot be distinguished from the original value.

Preferences are limited to nonsecret presentation choices. Saved filters store the stage only. Group metrics by distinct active dated application IDs and count imported substantive events separately from automatic acknowledgements.

## 1.0.0

Courtesy phrases count as a confirmation only when no other event matches. Strong confirmation phrases combined with a rejection remain contradictory and need review. Academic references shorter than five alphanumeric characters are not identifiers. Reconnect keeps the device-local session and replaces only the keyring credential, after verifying the same account. Daily snapshots follow 30 daily, 12 weekly and 12 monthly retention. Upgrade and restore snapshots stay until the user removes them. The stable deb keeps the plain Debian version 1.0.0.

## 1.1.0

The user asked for records and documents they can see, open and keep without ApplyTrack, comparable to a spreadsheet on their own disk. A job tracker holds no passwords, and an encryption key tied to the login keyring made data unrecoverable after an OS reinstall. So records, snapshots and documents are now plain files in `~/Documents/ApplyTrack`, which uninstalling never touches. Only genuine secrets, the Gmail OAuth credentials, remain in the keyring. Data and Backups folders stay private to the user (mode 700). Saved backup copies are plain SQLite; restoring still accepts older passphrase-protected backups.

PDFs render inside the app with pdf.js (fonts, character maps and decoders bundled, no network). Word and ODT files open in the default app.
