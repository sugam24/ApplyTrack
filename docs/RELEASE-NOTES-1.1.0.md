# ApplyTrack 1.1.0 release notes (draft)

Status: built and verified with automated checks. Not tagged or published.

- Your data lives in one visible folder, `~/Documents/ApplyTrack`: `Documents/` holds your CVs and letters as normal files sorted by type, `Data/applytrack.db` holds your records as a plain SQLite file, and `Backups/` holds daily copies. Uninstalling never touches it. On first launch your existing records are converted and checked automatically; the old hidden folder is kept unchanged as a safety copy.
- No more encryption of records or documents. Only your Gmail sign-in stays in the login keyring.
- The job form attaches a real CV file (pick a saved one or upload a new one). The cover letter can be a file or text you write in the form. Replacing a file unlinks the old one from that job.
- Built-in viewer for PDFs, images and text files, with zoom, Open in default app and Show in folder.
- Documents page: click or drop to add, type guessed from the file name, filter by type, edit links, remove (the file goes to the desktop Trash).
- Professors, PhD applications, scholarships and universities have a Files section instead of a "Documents" text box. Earlier notes stay visible.
- Settings › Your data: open the folder, save a backup copy, restore a daily copy or a backup file.
- Usability fixes: buttons that looked like plain text now look like buttons, oversized bold text in job details, Applied-on hidden for Saved and Preparing, a narrow window collapses the sidebar and keeps table words whole, Add job appears only where it makes sense, the interview prompt also appears for a new job created at an interview stage, CSV export lists attached files by name and import ignores file references.
