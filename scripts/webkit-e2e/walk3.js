// Runs in the page: see scripts/check-webkit-e2e.sh. Synthetic data only.
// 1.6.0: templates, Write email, Add from link, saved links, timed deadlines,
// uni-assist VPD, money and checklist settings.
(async () => {
  const main = () => $('main') || document.body;
  const rows = () => $$('table.records tbody tr');
  const rowWith = t => rows().find(r => txt(r).includes(t));
  const save = async (label) => { const d = dlg(); click(btn(label, d), label); await until(() => !dlg() || dlg() !== d || $('[role=alert]', d), 4000); await sleep(300); };
  const menuItem = async (t) => click(await until(() => $$('.popover [role=menuitem]').find(x => txt(x) === t || txt(x).startsWith(t))), 'menu ' + t);
  const byLabel = (l, r = dlg() || document) => $$('input, textarea, button', r).find(x => x.getAttribute('aria-label') === l);
  const asksOnClose = async () => { esc(); await sleep(200); const asked = !!$('.discard'); if (asked) { click(btn('Keep editing')); await sleep(150); } return asked; };
  const pick = async (label, option, r = dlg() || document) => {
    click($$('button[aria-haspopup]', r).find(b => b.getAttribute('aria-label') === label), 'select ' + label); await sleep(200);
    const o = await until(() => $$('.popover [role=option]').find(x => txt(x) === option || txt(x).startsWith(option)));
    click(o, 'option ' + option + ' in ' + label); await sleep(100);
  };
  const toastText = () => $$('[role=status], .toast').map(txt).join(' | ');

  /* ---------- seed records ---------- */
  await step('seed a job and two professors', async () => {
    go('Applications'); await sleep(200); show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(200);
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), 'Mailer GmbH'); setv(inp('Role'), 'Data Analyst');
    await save('Save job'); await escapeAll();
    check('seed job', rowWith('Mailer GmbH'));
    show('Academics'); await sleep(200); radio('Academic records', 'Professors'); await sleep(200);
    for (const [n, e] of [['Dr. Ada Example', 'ada@example.edu'], ['Prof. Ben Sample', 'ben@example.edu']]) {
      click($('#add-record')); await until(dlg); await sleep(150);
      setv(inp('Professor name'), n); setv(inp('Email addresses'), e);
      await save('Save professor'); await escapeAll();
    }
    check('seed professors', rowWith('Ada Example') && rowWith('Ben Sample'));
  });

  /* ---------- templates ---------- */
  await step('templates: category', async () => {
    go('Templates'); await sleep(300); show('Academics'); await sleep(300);
    check('empty templates page explains', /No academic categories yet/.test(txt(main())));
    click(btn('Add category')); await until(dlg); await sleep(150);
    click(btn('Save', dlg()) || btn('Add category', dlg())); await sleep(300);
    check('empty category name refused', dlg() && ($('[role=alert]', dlg()) || $$(':invalid', dlg()).length));
    setv(inp('Name'), 'PhD professors');
    check('typed category asks before closing', await asksOnClose());
    const d = dlg(); click($('footer button.primary', d), 'save category'); await until(() => !dlg(), 3000); await sleep(300); await escapeAll();
    check('category listed', /PhD professors/.test(txt($('.catlist'))));
    click(btn('Add category')); await until(dlg); await sleep(150);
    setv(inp('Name'), 'phd PROFESSORS'); click($('footer button.primary', dlg())); await sleep(500);
    check('duplicate category name refused', dlg() && /already|exists/i.test(txt(dlg())), dlg() ? txt($('[role=alert]', dlg())) : 'closed');
    await escapeAll();
  });

  await step('templates: your details', async () => {
    click(btn('Your details')); await until(dlg); await sleep(150);
    setv(inp('Your name · {my_name}'), 'Asha Sample');
    check('typed details ask before closing', await asksOnClose());
    click(btn('Add a link or detail', dlg())); await sleep(100);
    setv(byLabel('Placeholder name'), 'Paper Title!'); await sleep(50);
    check('own placeholder name cleaned', byLabel('Placeholder name').value === 'paper_title_', byLabel('Placeholder name').value);
    setv(byLabel('Placeholder name'), 'paper_title'); await sleep(50);
    setv(byLabel('Value for paper_title'), 'Graphs for Good');
    await save('Save details'); await escapeAll();
    check('details saved', !dlg());
  });

  await step('templates: add template with placeholders', async () => {
    click(btn('Add template')); await until(dlg); await sleep(150);
    click(btn('Add template', dlg())); await sleep(300);
    check('nameless template refused', dlg() && /name/i.test(txt($('[role=alert]', dlg()))));
    setv(inp('Name'), 'First contact'); setv(inp('Follow up after (days)'), '10');
    setv(inp('Subject'), 'PhD in ');
    const s = inp('Subject'); s.focus(); s.setSelectionRange(s.value.length, s.value.length);
    click(btn('Insert placeholder', dlg())); await menuItem('{research_area}'); await sleep(150);
    check('placeholder inserted at caret', /PhD in \{research_area\}/.test(inp('Subject').value), inp('Subject').value);
    setv(inp('Body'), 'Dear Prof. {last_name},\n\nI read {paper_title} and your work on {research_area}.\n\nBest regards,\n{my_name}');
    await pick('Preview with', 'Dr. Ada Example'); await sleep(200);
    const pv = txt($('.mailpreview', dlg()));
    check('preview fills last name', /Dear Prof\. Example/.test(pv), pv.slice(0, 120));
    check('preview fills own details', /Graphs for Good/.test(pv) && /Asha Sample/.test(pv));
    check('preview marks empty placeholder', $$('.mailpreview mark.hole', dlg()).some(m => /research_area/.test(txt(m))));
    check('typed template asks before closing', await asksOnClose());
    await save('Add template'); await escapeAll();
    check('template card', /First contact/.test(txt($('.tpllist'))) && /Follow up after 10 days/.test(txt($('.tpllist'))));
  });

  await step('templates: duplicate, delete and undo', async () => {
    click(btn('Duplicate')); await until(dlg); await sleep(150);
    check('duplicate prefilled', /First contact \(copy\)/.test(inp('Name').value));
    await save('Add template'); await escapeAll();
    check('two templates', $$('.tplcard').length === 2);
    const card = $$('.tplcard').find(c => /\(copy\)/.test(txt(c)));
    click(btn('Delete', card)); await until(dlg); await sleep(150);
    click(btn('Keep it', dlg())); await sleep(200);
    check('keep it keeps template', $$('.tplcard').length === 2);
    click(btn('Delete', $$('.tplcard').find(c => /\(copy\)/.test(txt(c))))); await until(dlg); await sleep(150);
    click($('button.danger-fill', dlg())); await sleep(300);
    check('template hidden at once', $$('.tplcard').length === 1);
    const undo = await until(() => btn('Undo'));
    check('undo offered', undo);
    if (undo) { click(undo); await sleep(500); check('undo brings it back', $$('.tplcard').length === 2); }
  });

  await step('templates: category menu rename', async () => {
    click(btn('Actions for PhD professors')); await menuItem('Rename'); await until(dlg); await sleep(150);
    setv(inp('Name'), 'PhD professors · ML'); click($('footer button.primary', dlg())); await until(() => !dlg(), 3000); await sleep(300);
    check('category renamed', /PhD professors · ML/.test(txt($('.catlist'))));
  });

  /* ---------- write email ---------- */
  await step('write email: holes block opening', async () => {
    go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', 'Professors'); await sleep(200);
    click(rowWith('Ada Example')); const p = await until(dlg); await sleep(150);
    click(btn('Write email', p)); await until(() => dlg() && /Write email/.test(txt($('h2', dlg())))); await sleep(300);
    const d = dlg();
    check('write email form', d && /Write email · Dr\. Ada Example/.test(txt($('h2', d))), d && txt($('h2', d)));
    await choose('Template', 'First contact'); await sleep(300);
    check('to is filled', inp('To').value === 'ada@example.edu', inp('To').value);
    check('subject has hole', /\{research_area\}/.test(inp('Subject').value), inp('Subject').value);
    check('holes listed', $('[aria-label="Placeholders to fill"]', dlg()));
    click(btn('Open in Gmail', dlg())); await sleep(300);
    check('cannot open with holes', dlg() && !/Did you send it/.test(txt(dlg())) && /fill|remove/i.test(txt(dlg())));
    const row = $('.holerow', dlg()); setv($('input', row), 'graph learning'); click(btn('Fill', row)); await sleep(200);
    check('hole filled', /PhD in graph learning/.test(inp('Subject').value) && !$('.holerow', dlg()), inp('Subject').value);
    check('edited email asks before closing', await asksOnClose());
    click(btn('Open in Gmail', dlg())); await sleep(500);
    check('asks did you send it', /Did you send it/.test(txt(dlg())));
    await choose('Change status to', 'Contacted');
    click(btn('Yes, I sent it', dlg())); await until(() => !dlg() || !/Did you send/.test(txt(dlg())), 4000); await sleep(400);
    await escapeAll();
    check('status contacted', /Contacted/.test(txt(rowWith('Ada Example'))), txt(rowWith('Ada Example')));
    click(rowWith('Ada Example')); const p2 = await until(dlg); await sleep(200);
    check('email in log', /Emails you sent/.test(txt(p2)) && /PhD in graph learning/.test(txt(p2)), txt(p2).slice(0, 300));
    check('next follow-up set', /follow-up/i.test(txt(p2)));
    await escapeAll();
  });

  await step('write email: several professors one by one', async () => {
    click(btn('Email several')); await until(dlg); await sleep(150);
    check('picker lists both', $$('.picklist li', dlg()).length >= 2);
    click(btn('Choose everyone not emailed yet', dlg())); await sleep(150);
    const chosen = $$('.picklist input:checked', dlg()).length;
    check('only not emailed chosen', chosen === 1, chosen);
    click(btn('Write 1 email', dlg()) || $('footer button.primary', dlg())); await sleep(500);
    check('queue opens', dlg() && /Ben Sample/.test(txt($('h2', dlg()))), dlg() && txt($('h2', dlg())));
    await escapeAll();
    click(btn('Email several')); await until(dlg); await sleep(150);
    const all = $$('.picklist input', dlg()); all.forEach(i => { if (!i.checked) click(i); }); await sleep(150);
    const n = all.length;
    click($('footer button.primary', dlg())); await sleep(500);
    check('queue of everyone', new RegExp('\\(1 of ' + n + '\\)').test(txt($('h2', dlg()))), txt($('h2', dlg())));
    click(btn('Skip this one', dlg())); await sleep(300);
    check('next person', new RegExp('\\(2 of ' + n + '\\)').test(txt($('h2', dlg()))), txt($('h2', dlg())));
    await escapeAll();
  });

  await step('write email: job by hand', async () => {
    show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(200);
    click(rowWith('Mailer GmbH')); const p = await until(dlg); await sleep(150);
    click(btn('Write email', p)); await sleep(400);
    check('no professional templates explained', /No professional templates yet/.test(txt(dlg())));
    setv(inp('To'), 'hr@example.com'); setv(inp('Subject'), 'Application: Data Analyst'); setv(inp('Message'), 'Hello,\n\nPlease find my application.\n');
    click(btn('Open in mail app', dlg())); await sleep(400);
    check('mail app path asks too', /Did you send it/.test(txt(dlg())));
    click(btn('Back to the email', dlg())); await sleep(200);
    check('back keeps text', inp('Subject') && inp('Subject').value === 'Application: Data Analyst');
    click(btn('Open in Gmail', dlg())); await sleep(400);
    await choose('Change status to', 'Applied');
    click(btn('Yes, I sent it', dlg())); await sleep(800); await escapeAll();
    check('job applied', /Applied/.test(txt(rowWith('Mailer GmbH'))), txt(rowWith('Mailer GmbH')));
  });

  /* ---------- add from link ---------- */
  await step('add job from link', async () => {
    click(btn('Add from link')); await until(dlg); await sleep(200);
    const u = byLabel('Link to the job advert'); check('link box first', u);
    setv(u, 'ftp://job-boards.greenhouse.io/examplecorp/jobs/4000000001'); click(btn('Fetch details', dlg())); await sleep(200);
    check('other kinds of address refused', /https/.test(txt($('[role=alert]', dlg()))));
    setv(u, 'https://www.linkedin.com/jobs/view/123'); click(btn('Fetch details', dlg()));
    await until(() => $('[role=alert]', dlg()) && !/Reading/.test(txt(dlg())), 6000); await sleep(100);
    check('linkedin explained', /log|paste/i.test(txt($('[role=alert]', dlg()))), txt($('[role=alert]', dlg())));
    setv(inp('Company'), 'Typed Co');
    setv(u, 'https://job-boards.greenhouse.io/examplecorp/jobs/4000000001'); click(btn('Fetch details', dlg()));
    await until(() => $('.reviewtable', dlg()), 8000); await sleep(200);
    check('review table', $('.reviewtable', dlg()), txt($('[role=alert]', dlg())));
    const use = byLabel('Use Company');
    check('typed company not ticked', use && !use.checked);
    check('role ticked', byLabel('Use Role') && byLabel('Use Role').checked);
    click(btn('Fill the form', dlg())); await sleep(300);
    check('typed company kept', inp('Company').value === 'Typed Co', inp('Company').value);
    check('role filled', /Data Engineer/.test(inp('Role').value), inp('Role').value);
    check('posting url filled', /greenhouse/.test(inp('Posting URL').value));
    setv(inp('Company'), 'Example Corp');
    await save('Save job'); await escapeAll();
    check('job from link saved', rowWith('Data Engineer'));
  });

  await step('add program from DAAD link with uni-assist', async () => {
    show('Academics'); await sleep(200); radio('Academic records', 'Programs'); await sleep(200);
    click(btn('Add from link')); await until(dlg); await sleep(200);
    setv(byLabel('Link to the program page'), 'https://www2.daad.de/deutschland/studienangebote/international-programmes/en/detail/9999/');
    click(btn('Fetch details', dlg())); await until(() => $('.reviewtable', dlg()), 8000); await sleep(200);
    check('daad review', /DAAD/.test(txt($('.review', dlg()))), txt($('[role=alert]', dlg())));
    click(btn('Fill the form', dlg())); await sleep(400);
    check('program name filled', /Data Science and Society/.test(inp('Program name').value), inp('Program name').value);
    const sw = $$('input[role=switch]', dlg()).find(i => /uni-assist/.test(txt(i.closest('label'))));
    check('uni-assist switch', sw);
    if (sw && !sw.checked) click(sw);
    const dl = byLabel('Submission deadline');
    if (dl) { setv(dl, '2027-03-15'); dl.dispatchEvent(new Event('blur')); await sleep(150); }
    const addTime = btn('Add a time and time zone', fld('Submission deadline'));
    check('time zone offered', addTime);
    if (addTime) { click(addTime); await sleep(200); check('time and zone fields shown', byLabel('Submission deadline time') && byLabel('Submission deadline time zone')); }
    const before = $$('input', dlg()).filter(i => /^Item \d/.test(i.getAttribute('aria-label') || '')).length;
    if (btn('Add the document checklist', dlg())) { click(btn('Add the document checklist', dlg())); await sleep(200); }
    const after = $$('input', dlg()).filter(i => /^Item \d/.test(i.getAttribute('aria-label') || '')).length;
    check('checklist present', after >= 5, before + '→' + after);
    if (!inp('University') && fld('University')) { /* chosen by the reader */ }
    await save('Save program');
    if (dlg() && $('[role=alert]', dlg())) T.notes.push('program save: ' + txt($('[role=alert]', dlg())));
    await escapeAll();
    const r = rowWith('Data Science and Society');
    check('program from link saved', r);
    if (r) {
      click(r); const p = await until(dlg); await sleep(200);
      check('VPD callout', /Applies via uni-assist/.test(txt($('.callout.vpd', p))) && /Request your VPD by/.test(txt(p)), txt($('.callout.vpd', p)));
      await escapeAll();
    }
  });

  /* ---------- saved links ---------- */
  await step('saved links', async () => {
    go('Saved links'); await sleep(300); show('Professional'); await sleep(200);
    check('empty saved links', /Nothing saved for later/.test(txt(main())));
    click(btn('Save a link')); await until(dlg); await sleep(150);
    setv(inp('Link'), 'not a link'); click(btn('Save link', dlg())); await sleep(300);
    check('bad link refused', dlg() && /https/.test(txt($('[role=alert]', dlg()))));
    setv(inp('Link'), 'https://careers.example-jsonld.com/jobs/42');
    setv(inp('Note'), 'Referred by a friend');
    const ab = byLabel('Apply by'); setv(ab, '2027-01-20'); ab.dispatchEvent(new Event('blur')); await sleep(100);
    check('typed link asks before closing', await asksOnClose());
    await save('Save link'); await escapeAll();
    check('saved link listed', /example-jsonld\.com/.test(txt($('.savedlinks'))) && /Referred by a friend/.test(txt($('.savedlinks'))));
    click(btn('Save a link')); await until(dlg); await sleep(150);
    setv(inp('Link'), 'https://careers.example-jsonld.com/jobs/42'); click(btn('Save link', dlg())); await sleep(300);
    check('duplicate link warned', /Already saved/.test(txt(dlg())) && btn('Save anyway', dlg()));
    await escapeAll();
    click(btn('Make a job')); await until(dlg); await sleep(300);
    await until(() => $('.reviewtable', dlg()), 8000); await sleep(200);
    check('make a job reads the link', $('.reviewtable', dlg()), txt($('[role=alert]', dlg())));
    if ($('.reviewtable', dlg())) click(btn('Fill the form', dlg()));
    await sleep(300);
    if (!inp('Company').value) setv(inp('Company'), 'JSON-LD Corp');
    if (!inp('Role').value) setv(inp('Role'), 'Engineer');
    await save('Save job'); await escapeAll();
    go('Saved links'); await sleep(300);
    check('moved to turned into records', /Nothing saved for later/.test(txt(main())));
    click($$('[aria-label="Show saved links"] button, [aria-label="Show saved links"] [role=radio]').find(b => /Turned into/.test(txt(b))), 'turned chip'); await sleep(200);
    check('done list shows record', /example-jsonld\.com/.test(txt($('.savedlinks'))) && $$('.savedlinks button').some(b => /Open$/.test(txt(b))), txt($('.savedlinks')));
    click(btn('Actions for https://careers.example-jsonld.com/jobs/42')); await menuItem('Delete'); await until(dlg); await sleep(100);
    click($('button.danger-fill', dlg())); await sleep(300);
    check('saved link hidden', !$('.savedlinks'));
    const undo = await until(() => btn('Undo')); if (undo) { click(undo); await sleep(500); }
    check('saved link undo', $('.savedlinks'));
  });

  /* ---------- job deadline with time zone ---------- */
  await step('job deadline time zone', async () => {
    go('Applications'); await sleep(200); show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(200);
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), 'Zone Inc'); setv(inp('Role'), 'Timer');
    const d = byLabel('Deadline'); setv(d, '2027-02-01'); d.dispatchEvent(new Event('blur')); await sleep(150);
    click(btn('Add a time and time zone', dlg())); await sleep(200);
    const z = byLabel('Deadline time zone'); if (z) { click(z); await sleep(200); const s = $('.popover input'); if (s) { setv(s, 'New_York'); await sleep(200); } const o = await until(() => $$('.popover [role=option]').find(x => /New_York/.test(txt(x)))); click(o, 'zone'); await sleep(200); }
    check('time zone chosen', /New York/.test(txt(fld('Deadline'))), txt(fld('Deadline')));
    await save('Save job'); await escapeAll();
    click(rowWith('Zone Inc')); const p = await until(dlg); await sleep(200);
    check('panel shows original zone', /New York/.test(txt(p)), txt(p).slice(0, 300));
    await escapeAll();
    go('Calendar'); await sleep(300); show('Academics'); await sleep(300);
    const ag = $$('[role=radio]').find(x => txt(x) === 'Agenda'); if (ag) { click(ag); await sleep(300); }
    check('calendar shows VPD reminder', /Request your VPD/.test(txt(main())));
    check('converted saved link not on calendar', !/saved job · careers/.test(txt(main())));
  });

  /* ---------- settings ---------- */
  await step('settings money and checklist', async () => {
    go('Settings'); await sleep(300);
    check('money card', /Show fees and salaries also in/.test(txt(main())));
    check('rates loaded', /Rates of \d{4}-\d\d-\d\d/.test(txt(main())), txt($$('.card').find(c => /Money/.test(txt(c)))));
    await choose('Show fees and salaries also in', 'EUR', document); await sleep(400);
    check('currency saved', /EUR/.test(txt(fld('Show fees and salaries also in', document))));
    await choose('Show fees and salaries also in', 'NPR', document); await sleep(400);
    click(btn('Update rates now')); await sleep(800);
    check('update rates reports', /updated|saved/i.test(toastText() + txt(main())));
    const add = btn('Add APS (optional)'); check('APS optional offered', add);
    if (add) { click(add); await sleep(400); check('APS added', /APS certificate/.test(txt($('[aria-label="Checklist items"]')))); }
    click(btn('Reset to the standard list')); await sleep(400);
    check('checklist reset', !/APS certificate/.test(txt($('[aria-label="Checklist items"]'))));
  });

  await step('job salary in home currency', async () => {
    go('Applications'); await sleep(200); show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(200);
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), 'Euro AG'); setv(inp('Role'), 'Paid'); setv(inp('Salary range'), 'EUR 50,000');
    await save('Save job'); await escapeAll();
    click(rowWith('Euro AG')); const p = await until(dlg); await sleep(200);
    check('salary shows NPR approx', /≈ NPR/.test(txt(p)), txt(p).slice(0, 300));
    await escapeAll();
  });

  await finish();
})();
