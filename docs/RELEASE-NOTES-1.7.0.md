# ApplyTrack 1.7.0

Builds on 1.6.0 (templates, Write email, Add from link). Storage format 13: the upgrade keeps a backup first and changes no existing record.

## Your CVs

The **Documents** page now starts with **Your CVs**: the general CVs you keep for each kind of application, such as "Data engineering", "AI/ML" or "Research". They are separate from the CV you tailor for one company, which stays an ordinary document of that job.

- **Add a CV** gives it a name, what it is used for (Jobs, Academic or both) and, if you have it, the PDF.
- **Replace** takes the new file in one step. The old file is kept as an earlier version; nothing is overwritten.
- Each card shows the current file, "Updated N days ago" (amber after about six weeks), its size and how many applications it was sent with.
- **View** opens the current file inside ApplyTrack, so you can see what the interviewer has in front of them. **Versions** lists every earlier file, with where each was sent, and **Make current** goes back to one. **Show in folder** opens it in your file manager.
- Rename it or change what it is for from its ⋯ menu. **Remove from Your CVs** asks first and can be undone for a few seconds; its files stay in Documents.

## The CV you sent, kept with each application

- In the job form the CV list starts with your CVs ("Data engineering · current, added 21 Dec 2026"), then older versions.
- **Write email** picks the CV usually sent with the template's category (set it on the Templates page: "CV usually sent with …"), else your first CV for jobs or academic work. **Show CV in folder** opens that exact file.
- **Did you send it?** asks which CV you attached. The email log under the record names that file and version, and the job's "What you sent" shows it, so before an interview you open exactly what you sent, even after you have replaced it.

## Your details

**Your details** (Templates page) now has a section for links: website, LinkedIn, GitHub, Google Scholar, ORCID and portfolio, plus city. Each is a placeholder (`{my_website}`, `{my_linkedin}`, `{my_github}`, `{my_scholar}`, `{my_orcid}`, `{my_portfolio}`, `{my_city}`) in **Insert placeholder** and the preview. **Add a link or detail** makes your own, such as `{my_kaggle}`. If you leave "Your links" empty, `{my_links}` becomes your links in one line.

## Add from link, tested on live pages

Every reader was checked against real public adverts and program pages in December 2026, and fixed where it was wrong:

- New: **Workable** (apply.workable.com, including the short `/j/` links) and **Personio** (`*.jobs.personio.de`), common for German start-ups and SMEs.
- Greenhouse jobs shown on a company's own site (links with `gh_jid=`) are read from the Greenhouse board when its name matches the site.
- Remote/hybrid/on-site and full-time/part-time/internship are written the way the job form offers them ("OnSite" → On-site, "FullTime" → Full-time, "Werkstudent" → Part-time).
- More country codes (such as TR → Türkiye); Workday's internal company codes are removed ("IN01 NVIDIA …" → "NVIDIA …").
- Program pages: a deadline must contain a date ("Application deadlines" alone is no longer taken), the date after the word "deadline" wins over an earlier opening date, periods such as "01.02. – 31.05." or "1 February – 15 March" give their last day, and a heading whose date is on the next line is read. Tuition and fees must show an amount.
- Pages that show a robot check ("Making sure you're not a bot") are refused with a clear message instead of filling the form with the check page.

## Other

- A message from an action taken inside an open window (for example "This is the same file as the current version") now shows in that window instead of behind it.
