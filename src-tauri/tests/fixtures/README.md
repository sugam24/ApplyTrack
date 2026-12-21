Synthetic pages for the link reader tests. Every company, school, person and
number here is made up. Each file copies only the shape of the real answer
(field names and HTML structure checked against live pages in December 2026):

- greenhouse.json: boards-api.greenhouse.io/v1/boards/{board}/jobs/{id}?pay_transparency=true
- lever.json: api.lever.co/v0/postings/{company}/{id}
- ashby.json: api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true
- smartrecruiters.json: api.smartrecruiters.com/v1/companies/{company}/postings/{id}
- workday.json: {tenant}.wdN.myworkdayjobs.com/wday/cxs/{tenant}/{site}/job/{path}
- daad.html: www2.daad.de/deutschland/studienangebote/international-programmes/en/detail/{id}/ (dt/dd pairs)
- jsonld-job.html, og-only.html, us-program.html, german-program.html, login.html: generic pages
- workable-job.json, workable-account.json: apply.workable.com/api/v2/accounts/{account}/jobs/{code} and api/v1/accounts/{account}; workable-short.html is the /j/{code} page (account in meta "subdomain")
- personio.xml: {company}.jobs.personio.de/xml (one feed with every open job)
- period-program.html: a German programme page whose deadline is a period written "01.02. – 31.05." and whose fee heading comes before the amount
- robot-check.html: a "not a bot" challenge page, which is refused with a clear message
- gh-list.json, lever-list.json, workable-list.json, sr-list.json, recruitee-list.json: the public job lists of a whole company (watched companies); personio.xml and ashby.json serve as lists too
- careers-embed.html: a company career page that embeds a Greenhouse board
- careers-np-1.html, careers-np-2.html: a career page without a job list, before and after a new role appears
