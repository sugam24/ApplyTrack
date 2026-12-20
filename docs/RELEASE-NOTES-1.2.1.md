# ApplyTrack 1.2.1

A fix release after the first hands-on use of 1.2.0. Storage format is unchanged (9), so no migration runs.

## Fixed

- Every dialog (Add job, Add program, Add to calendar, reminders, and the rest) collapsed to a header and buttons in the installed app. The WebKitGTK engine the Linux app uses gave the scrolling body no height; the body now sizes from its content and scrolls inside the dialog.
- The Dashboard could be scrolled past its end into a white area. A hidden accessibility table under the chart was being laid out below the page, and the page behind the app had no background. Both are fixed.

## Trash and archive

- Nothing in the trash or the archive is ever deleted automatically. There is no timer, retention rule or background clean-up for them (daily backup copies have their own retention, which is unrelated).
- New **Delete forever** for a job in the trash or an archived academic record, in the list and in the details panel. It asks first, then shows an **Undo** for 8 seconds; the record is only deleted once that time has passed. The delete runs in Rust and only accepts records that are already in the trash or archive. Its J/A number is not reused, and files in `~/Documents/ApplyTrack/Files` are kept.

## Checks

- Dialogs, the Dashboard and the new delete flow were checked in WebKitGTK 2.52 at 1846×1006, the size of the reported window, against the real Rust storage with synthetic records.
