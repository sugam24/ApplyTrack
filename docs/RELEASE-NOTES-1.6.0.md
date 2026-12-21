# ApplyTrack 1.6.0

## Email templates

A new **Templates** page (sidebar, under Track) keeps the emails you send most, grouped in categories you name yourself, separately for Professional (one per role, such as "Data engineer") and Academic (such as "PhD professors · ML").

- Each template has a name, subject, body and an optional "follow up after N days".
- **Insert placeholder** puts `{first_name}`, `{last_name}`, `{company}`, `{role}`, `{university}`, `{department}`, `{research_area}`, `{program}`, `{my_name}` and more where the cursor is. You can invent your own, such as `{paper_title}`.
- **Your details** holds your name, email, phone, links and your own placeholders once, for every template.
- **Preview with** fills a template with one of your records. Anything still empty is highlighted.
- Rename or delete categories from their ⋯ menu. Deleting a template or category asks first and can be undone for a few seconds.
- **Files** saves all templates as one plain text file or adds templates from one. A copy is also kept in `Templates/` inside your ApplyTrack folder.

## Write email

**Write email** in a job's, professor's or program's details (and in the ⋯ menu of an academic row; for several jobs, tick them and choose **Write emails, one by one**) picks a category and template, fills it for that record and shows the email to edit. Placeholders that are still empty must be filled or removed before it opens.

- **Open in Gmail** opens Gmail's compose window in your browser; **Open in mail app** uses your default mail program. ApplyTrack never reads or sends mail.
- A very long message is copied instead, ready to paste.
- **Show CV in folder** opens the folder with your CV so you can attach it.
- Afterwards ApplyTrack asks **Did you send it?** Yes logs the email (template, subject, text, date) under the record, can change the status and puts the follow-up on your calendar.
- **Email several** on the Professors list writes to several professors one at a time, each email filled for its person. Nothing goes out as one group email.

## Add from a link

**Add from link** on Jobs and Programs, or the link box at the top of an empty job form, reads one public page and fills the form for you to check:

- Job boards: Greenhouse, Lever, Ashby, SmartRecruiters and Workday adverts, and any page that describes the job in a standard way (schema.org JobPosting).
- Programs: DAAD International Programmes pages and many US and German university program pages (deadline, tuition, semester contribution, language tests, uni-assist).
- Every value shows where it came from; guesses from loose text are marked "check". Nothing you typed is replaced unless you tick it, and nothing is saved until you press Save.
- The advert text is saved with the record in Documents, so you still have it when the advert goes offline.
- LinkedIn, Indeed, Glassdoor, Handshake and XING need a login, so ApplyTrack does not read them. Paste their text into the description instead.
- Only `https://` pages are read, without cookies or logins, with a 20-second limit and a size limit. Local and private network addresses are refused. Nothing about you is sent.

## Saved links

**Saved links** (sidebar) keeps jobs and programs to look at later: the link, a note and an apply-by date, which shows on your calendar. **Make a job** or **Make a program** reads the link and opens the form; the link then moves to "Turned into records".

## Deadlines and dates

- Professors have **Contact by**, universities **Apply by**. Both show on the Dashboard and Calendar with reminders.
- Any deadline can have a time and a time zone ("23:59 America/New_York"). It is shown in your time, with the original in small text.

## Studying in Germany

- Programs have an **Applies via uni-assist** switch. With a submission deadline, ApplyTrack reminds you to request your VPD 8 weeks before (uni-assist takes 4–6 weeks; a VPD is valid for one year).
- **Add the document checklist** adds your standard list of documents to a program. Edit the list in Settings. An APS certificate is not on it by default; add it there if a program asks for one.

## Fees in your currency

Settings › Money: fees and salaries in other currencies also show roughly in your currency (NPR by default), marked "approx.". Rates come from Frankfurter (central bank rates, no account) about once a day and are kept for offline use.

## Storage

Storage format 12 adds templates, sent emails and saved links. Your data is upgraded on the first start after a backup copy is made (`Backups/before-v12-….db`). See docs/MIGRATIONS.md.
