# ApplyTrack 1.8.0

Builds on 1.7.0 (Your CVs). Storage format 14: the upgrade keeps a backup first and changes no existing record.

## Company watch

A new page, **Company watch** (under Track), keeps an eye on the career pages of companies you choose, so you do not have to visit them every day.

- **Watch a company**: paste its career page and press **Find job list**. ApplyTrack looks for a public job list and says what it found, for example "Found Example Corp's Greenhouse job list with 4 open roles".
- Job lists it reads: **Greenhouse**, **Lever**, **Ashby**, **Workable**, **SmartRecruiters** (newest 100 roles), **Personio** and **Recruitee**, whether you paste the list's own link or the company's careers page that shows it.
- **Keywords** (role title words, separated by commas) with **Any keyword** or **All keywords**, and optional **Places** such as "Remote, Germany, Nepal". Empty keywords show every role.
- **Page changes** for career pages with no public job list, such as many Nepali companies: ApplyTrack keeps the page's text and, each day, shows only the lines that are new. Lines that differ only in numbers or dates ("Updated 3 days ago", "12 openings") are ignored. Each company card says which method it uses.
- Checked **once a day** while ApplyTrack runs, including when it is in the tray, plus **Check now**. One request per company per day; a failed check is tried again after three hours. Optional desktop notification when something new appears.
- **New roles** lists company, title, place, posted date and link. **Add to Jobs** opens the job form with the company and role filled and reads the advert for you to review, as Add from link does. **Save for later** puts it in Saved links. **Dismiss** hides it; dismissed roles stay in their own list and can be restored. A role is never shown as new twice.
- **Stop watching** asks first and can be undone for a few seconds. Jobs you already added stay.
- Same safe reading as Add from link: https only, public addresses only, no cookies or logins, nothing about you is sent. LinkedIn, Indeed and other sites that need a login are refused with a reason.

## Paper reviews under professors

- Each professor's details now have a **Papers** section with **Add paper**. On the Applications page, Academics has a fourth tab, **Papers**, with every review, a search over titles, authors, professors and your notes, and a reading-status filter.
- A review holds the title, authors, year, venue, link or DOI, an optional PDF (kept in Documents under "Paper", opens inside ApplyTrack), **To read / Reading / Done**, a 1–5 rating and your notes: summary, key ideas, strengths, weaknesses and open questions, relevance to your research, questions to ask the professor, and free notes.
- One paper can be linked to several professors.
- Nothing is looked up online: you write the review.
- In **Write email**, a `{paper_title}` placeholder offers the titles of the papers you are reading or have read for that professor.
- **Delete review** asks first and can be undone for a few seconds; the PDF stays in Documents.

## Other

- Closing a form after only changing a choice (such as a segmented control or a star rating) now also asks before discarding.
