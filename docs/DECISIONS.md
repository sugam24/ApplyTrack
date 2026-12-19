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
