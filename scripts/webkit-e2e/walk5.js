// Runs in the page: see scripts/check-webkit-e2e.sh. Synthetic data only.
// Company watch (job lists from saved fixtures, a page without a list, new
// roles: add to Jobs, save for later, dismiss and restore, stop watching with
// undo) and paper reviews under professors (add, PDF, two professors, search,
// status, delete with undo, {paper_title} in Write email).
(async () => {
  const main = () => $('main') || document.body;
  const rows = () => $$('table.records tbody tr');
  const rowWith = t => rows().find(r => txt(r).includes(t));
  const save = async (label) => { const d = dlg(); click(btn(label, d), label); await until(() => !dlg() || dlg() !== d || $('[role=alert]', d), 6000); await sleep(300); };
  const asksOnClose = async () => { esc(); await sleep(200); const asked = !!$('.discard'); if (asked) { click(btn('Keep editing')); await sleep(150); } return asked; };
  const menuItem = async (t) => click(await until(() => $$('.popover [role=menuitem]').find(x => txt(x).startsWith(t))), 'menu ' + t);
  const chip = (label) => $$('[aria-label="Show in company watch"] button').find(b => txt(b).startsWith(label));
  const tab = async (label) => { click(chip(label), 'chip ' + label); await sleep(300); };
  const count = (label) => { const b = chip(label); const m = b && /(\d+)\s*$/.exec(txt(b)); return m ? +m[1] : -1; };
  const role = t => $$('.savedlink').find(r => txt(r).includes(t));
  const pick = async (label, option, r = dlg() || document) => {
    click($$('button[aria-haspopup]', r).find(b => b.getAttribute('aria-label') === label), 'select ' + label); await sleep(200);
    const o = await until(() => $$('.popover [role=option]').find(x => txt(x) === option || txt(x).startsWith(option)));
    click(o, 'option ' + option + ' in ' + label); await sleep(150);
  };
  const putFile = (input, name, text) => {
    const dt = new DataTransfer(); dt.items.add(new File([text], name, { type: 'application/pdf' }));
    input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const watchCompany = async (url, expect) => {
    click(btn('Watch a company')); await until(dlg); await sleep(200);
    setv(inp('Career page'), url); click(btn('Find job list', dlg()));
    const status = await until(() => $('.callout[role=status]', dlg()), 8000);
    check('detected ' + url, status && expect.test(txt(status)), txt(status) + ' ' + txt($('[role=alert]', dlg())));
  };

  /* ---------- company watch ---------- */
  await step('watch page starts empty and explains', async () => {
    go('Company watch'); await sleep(400);
    check('empty watch page explains methods', /No companies watched yet/.test(txt(main())) && /Nepali/.test(txt(main())));
  });

  await step('watch: walled and bad links refused', async () => {
    click(btn('Watch a company')); await until(dlg); await sleep(200);
    setv(inp('Career page'), 'www.linkedin.com/company/example/jobs'); click(btn('Find job list', dlg()));
    const alert = await until(() => $('[role=alert]', dlg()), 6000);
    check('linkedin refused with a reason', alert && /sign|LinkedIn|log/i.test(txt(alert)), txt(alert));
    setv(inp('Company name'), 'Walled Example'); click(btn('Start watching', dlg())); await sleep(300);
    check('cannot save without finding the list', dlg() && /Find job list/.test(txt($('[role=alert]', dlg()))));
    check('typed link asks before closing', await asksOnClose());
    await escapeAll();
  });

  await step('watch: company page with an embedded Greenhouse list', async () => {
    await watchCompany('https://careers.example-embed.com/jobs', /Greenhouse job list with 4 open roles/);
    check('name filled from the list', inp('Company name').value === 'Example Corp', inp('Company name').value);
    setv(inp('Keywords'), 'engineer'); radio('Keywords to match', 'Any keyword');
    setv(inp('Places'), 'Germany, Remote');
    check('watch form asks before closing', await asksOnClose());
    await save('Start watching');
    check('watch saved', !dlg(), txt($('[role=alert]', dlg() || document)));
    await until(() => count('New roles') > 0, 8000); await sleep(300);
    await tab('New roles');
    check('two new roles fit keywords and places', count('New roles') === 2, txt($('.chips')));
    check('Berlin data role listed', role('Senior Data Engineer') && /Example Corp · Berlin/.test(txt(role('Senior Data Engineer'))));
    check('sales role left out', !role('Account Executive'));
  });

  await step('watch: a page with no job list', async () => {
    await watchCompany('https://www.example-nepal.com.np/careers', /No public job list found/);
    setv(inp('Company name'), 'Example Tech Nepal');
    check('page method hides keywords', !inp('Keywords'));
    await save('Start watching');
    await tab('Companies');
    await until(() => /Example Tech Nepal/.test(txt(main())) && /First check saved/i.test(txt(main())), 8000);
    const cards = $$('.watchcard');
    check('two companies with their method', cards.length === 2 && /Greenhouse job list/.test(txt(cards[0]) + txt(cards[1])) && /Page changes/.test(txt(cards[0]) + txt(cards[1])), cards.map(txt).join(' | ').slice(0, 300));
    const np = cards.find(c => /Nepal/.test(txt(c)));
    click(btn('Check now', np)); await until(() => count('Page changes') === 1, 8000); await sleep(300);
    await tab('Page changes');
    check('the new line is shown, not the counter', /Junior Data Engineer \(Kathmandu\)/.test(txt(main())) && !/openings/.test(txt($('.changelines'))), txt(main()).slice(0, 300));
    click(btn('Mark as seen')); await sleep(500);
    check('seen leaves the count', count('Page changes') === 0);
  });

  await step('watch: check again finds nothing twice', async () => {
    await tab('New roles');
    click(btn('Check now')); await sleep(300); await until(() => !/Checking/.test(txt(main())), 8000); await sleep(300);
    check('same roles not shown twice', count('New roles') === 2 && $$('.savedlink').length === 2, count('New roles'));
  });

  await step('watch: save for later, dismiss and restore', async () => {
    await tab('New roles');
    click(btn('Save for later', role('Machine Learning Engineer'))); await sleep(600);
    check('saved for later', count('Saved for later') === 1 && count('New roles') === 1);
    click(btn('Dismiss', role('Senior Data Engineer'))); await sleep(600);
    check('dismissed leaves new roles', count('New roles') === 0 && count('Dismissed') === 1);
    await tab('Dismissed');
    click(btn('Restore', role('Senior Data Engineer'))); await sleep(600);
    check('restored', count('New roles') === 1 && count('Dismissed') === 0);
    go('Saved links'); await sleep(300); show('Professional'); await sleep(300);
    check('saved role is in Saved links', /Example Corp: Machine Learning Engineer/.test(txt(main())), txt(main()).slice(0, 300));
  });

  await step('watch: add a role to Jobs', async () => {
    go('Company watch'); await sleep(300); await tab('New roles');
    click(btn('Add to Jobs', role('Senior Data Engineer')));
    const d = await until(dlg, 4000);
    const fill = await until(() => btn('Fill the form', dlg()), 8000);
    check('link read for review first', fill, txt($('.linkfill', dlg())).slice(0, 300));
    click(fill, 'Fill the form'); await until(() => inp('Role') && inp('Role').value, 4000); await sleep(300);
    check('job form filled from the link', inp('Company').value === 'Example Corp' && inp('Role').value === 'Senior Data Engineer', inp('Company').value + ' / ' + inp('Role').value + ' :: ' + txt(dlg()).slice(0, 600));
    await save('Save job');
    // The same posting may already be saved by an earlier walk: confirm it.
    if (dlg() && btn('Save anyway', dlg())) await save('Save anyway');
    await escapeAll();
    go('Applications'); await sleep(200); show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(300);
    check('job made', rowWith('Example Corp'));
    go('Company watch'); await sleep(400);
    check('role moved to added', count('Added to Jobs') === 1 && count('New roles') === 0, txt($('.chips')));
  });

  await step('watch: edit keywords re-sorts roles', async () => {
    go('Company watch'); await sleep(300); await tab('Companies');
    const card = $$('.watchcard').find(c => /Example Corp/.test(txt(c)));
    click($('button[aria-label^="Actions for"]', card)); await menuItem('Edit'); await until(dlg); await sleep(200);
    check('edit keeps the method', /Greenhouse/.test(txt($('.callout', dlg()))));
    setv(inp('Places'), ''); setv(inp('Keywords'), 'account, executive'); radio('Keywords to match', 'All keywords');
    await save('Save changes');
    check('edit saved', !dlg());
    await tab('New roles');
    check('new keywords show the sales role', role('Account Executive'), txt(main()).slice(0, 200));
  });

  await step('watch: stop watching and undo', async () => {
    await tab('Companies');
    const card = $$('.watchcard').find(c => /Nepal/.test(txt(c)));
    click($('button[aria-label^="Actions for"]', card)); await menuItem('Stop watching'); await until(dlg); await sleep(150);
    click(btn('Stop watching', dlg())); await sleep(400);
    check('company hidden at once', !$$('.watchcard').some(c => /Nepal/.test(txt(c))));
    const undo = await until(() => btn('Undo')); if (undo) { click(undo); await sleep(500); }
    check('undo brings it back', $$('.watchcard').some(c => /Nepal/.test(txt(c))));
  });

  /* ---------- paper reviews ---------- */
  await step('papers: seed professors', async () => {
    go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', 'Professors'); await sleep(300);
    for (const [n, e] of [['Dr. Ada Reviewer', 'ada.reviewer@example.edu'], ['Prof. Ben Reader', 'ben.reader@example.edu']]) {
      if (rowWith(n.split(' ').slice(-2).join(' '))) continue;
      click($('#add-record')); await until(dlg); await sleep(150);
      setv(inp('Professor name'), n); setv(inp('Email addresses'), e);
      await save('Save professor'); await escapeAll();
    }
    check('professors there', rowWith('Ada Reviewer') && rowWith('Ben Reader'));
  });

  await step('papers: add a review from the professor panel', async () => {
    click(rowWith('Ada Reviewer')); const panel = await until(dlg); await sleep(300);
    const sec = $('[aria-label=Papers]', panel);
    check('papers section in the panel', sec && /No papers yet/.test(txt(sec)));
    click(btn('Add paper', sec)); await until(() => dlg() !== panel); await sleep(250);
    check('professor linked already', /Ada Reviewer/.test(txt($('.linkpicker', dlg()))));
    setv(inp('Title'), 'Graphs for Good: A Synthetic Study');
    setv(inp('Authors'), 'A. Example, B. Sample'); setv(inp('Year'), '25'); setv(inp('Venue'), 'Workshop on Examples');
    setv(inp('Summary'), 'A made-up paper about sparse graphs.');
    setv(inp('Questions to ask the professor'), 'Would sparse attention help here?');
    check('typed review asks before closing', await asksOnClose());
    await save('Add paper');
    check('bad year explained', dlg() && /four digits/.test(txt($('[role=alert]', dlg()))));
    setv(inp('Year'), '2025');
    radio('Reading status', 'Reading');
    click($('[aria-label="4 of 5"]', dlg())); await sleep(100);
    await pick('Link a professor', 'Prof. Ben Reader');
    putFile($('input[type=file]', dlg()), 'graphs-for-good.pdf', '%PDF-1.4 synthetic paper');
    await sleep(200);
    check('chosen file shown', /Saves graphs-for-good.pdf/.test(txt(dlg())));
    await save('Add paper');
    const back = await until(() => dlg() === panel || (dlg() && $('[aria-label=Papers]', dlg())), 4000);
    const sec2 = $('[aria-label=Papers]', dlg());
    check('paper listed under the professor', sec2 && /Graphs for Good/.test(txt(sec2)) && /Reading/.test(txt(sec2)) && $('[aria-label="Rated 4 of 5"]', sec2), txt(sec2).slice(0, 200));
    check('PDF button', sec2 && btn('PDF', sec2));
    await escapeAll();
  });

  await step('papers: rating and status changes ask before closing', async () => {
    click(rowWith('Ben Reader')); const panel = await until(dlg); await sleep(300);
    const sec = $('[aria-label=Papers]', panel);
    check('shared paper under second professor', sec && /Graphs for Good/.test(txt(sec)));
    click($('button.title', sec)); await until(() => dlg() !== panel); await sleep(250);
    radio('Reading status', 'Done'); await sleep(200);
    check('status change asks before closing', await asksOnClose());
    click($('[aria-label="5 of 5"]', dlg())); await sleep(100);
    await save('Save review');
    check('done and five stars', /Done/.test(txt($('[aria-label=Papers]', dlg()))) && $('[aria-label="Rated 5 of 5"]', dlg()));
    await escapeAll();
  });

  await step('papers: list, search and PDF', async () => {
    radio('Academic records', 'Papers'); await sleep(300);
    check('papers list', $$('.paperrow').length === 1 && /Ada Reviewer/.test(txt($('.paperrow'))) && /Ben Reader/.test(txt($('.paperrow'))));
    const search = $('input[aria-label="Search papers"]') || $('.toolbar input');
    setv(search, 'sparse attention'); await sleep(300);
    check('search finds notes', $$('.paperrow').length === 1);
    setv(search, 'nothing like this'); await sleep(300);
    check('search can find nothing', $$('.paperrow').length === 0 && /No papers match/.test(txt(main())));
    setv(search, ''); await sleep(300);
    click(btn('PDF', $('.paperrow'))); await until(() => $('.overlay.viewer'), 3000);
    const v = $('.overlay.viewer');
    check('PDF opens inside the app', v && /graphs-for-good/.test(v.getAttribute('aria-label')), v && v.getAttribute('aria-label'));
    go('Documents'); await sleep(400);
    check('viewer closed on another page', !$('.overlay.viewer'));
    check('paper file in Documents', /graphs-for-good\.pdf/.test(txt(main())));
  });

  await step('papers: paper title in Write email', async () => {
    go('Templates'); await sleep(300); show('Academics'); await sleep(300);
    click(btn('Add category')); await until(dlg); await sleep(150); setv(inp('Name'), 'Paper questions'); click($('footer button.primary', dlg())); await until(() => !dlg(), 3000); await sleep(300);
    const cat = $$('.catlist button').find(b => /Paper questions/.test(txt(b))); if (cat) { click(cat); await sleep(200); }
    click(btn('Add template')); await until(dlg); await sleep(200);
    setv(inp('Name'), 'Paper question'); setv(inp('Subject'), 'Question about {paper_title}');
    setv(inp('Body'), 'Dear {professor},\n\nI read {paper_title}.\n\n{my_name}');
    await save('Add template'); await escapeAll();
    go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', 'Professors'); await sleep(300);
    click(rowWith('Ada Reviewer')); const p = await until(dlg); await sleep(200);
    click(btn('Write email', p)); await sleep(500);
    await choose('Category', 'Paper questions'); await sleep(200);
    await choose('Template', 'Paper question'); await sleep(300);
    const box = $$('.holerow input').find(i => i.getAttribute('list') === 'compose-papers');
    check('paper title can be picked', box && $$('#compose-papers option').some(o => o.value.startsWith('Graphs for Good')), $$('.holerow').map(txt).join('|'));
    await escapeAll();
  });

  await step('papers: delete with undo', async () => {
    go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', 'Papers'); await sleep(300);
    click($('.paperrow button.title')); await until(dlg); await sleep(250);
    click($('button[aria-label="More actions for this paper"]', dlg())); await menuItem('Delete review'); await sleep(250);
    click(btn('Delete', dlg())); await sleep(500);
    check('paper hidden at once', !$$('.paperrow').length);
    const undo = await until(() => btn('Undo')); if (undo) { click(undo); await sleep(500); }
    check('undo brings the review back', $$('.paperrow').length === 1);
  });

  window.__e2e.shots.push('walk5-end');
  await finish();
})();
