// Runs in the page: see scripts/check-webkit-e2e.sh. Synthetic data only.
(async () => {
  const LONG = 'Long text '.repeat(600);
  const WEIRD = `<b>Bold?</b> "quotes" 'single' & ampersand — नमस्ते 😀 \\ back/slash %20 ${'${x}'}`;
  const rows = () => $$('table.records tbody tr');
  const rowWith = t => rows().find(r => txt(r).includes(t));
  const toast = () => txt($('[role=status], .toast'));
  const save = async (label) => { const d = dlg(); click(btn(label, d), label); await until(() => !dlg() || dlg() !== d || $('[role=alert]', d), 4000); await sleep(250); };

  /* ---------- jobs ---------- */
  await step('jobs page', async () => { go('Applications'); await sleep(200); show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(200); });

  await step('empty job form', async () => {
    click(btn('Add job')); await until(dlg); await sleep(150);
    const d = dlg(); click(btn('Save job', d)); await sleep(400);
    check('empty job stays open', dlg() === d);
    check('empty job explains', $('[role=alert]', d) || $$(':invalid', d).length, 'no message, no invalid field');
    esc(); await sleep(200);
    check('untouched job closes on Esc', !dlg());
  });

  await step('job file-picker cancel keeps form', async () => {
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), 'Picker Co'); setv(inp('Job description'), 'Typed description');
    $('input[type=file]', dlg()).dispatchEvent(new Event('cancel', { bubbles: true })); await sleep(200);
    check('form survives picker cancel', dlg() && inp('Job description').value === 'Typed description');
    click(dlg(), 'backdrop'); dlg().dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); await sleep(200);
    check('click outside asks', $('.discard'));
    click(btn('Keep editing')); await sleep(100);
    check('keep editing keeps text', inp('Company').value === 'Picker Co');
    click(btn('Close', dlg())); await sleep(100);
    check('X asks', $('.discard'));
    esc(); await sleep(100);
    check('Esc on the question keeps editing', dlg() && !$('.discard'));
    click(btn('Cancel', dlg())); await sleep(100); click(btn('Discard')); await sleep(300);
    check('discard closes', !dlg());
  });

  await step('add job with weird and long text', async () => {
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), WEIRD); setv(inp('Role'), 'Role ' + WEIRD);
    setv(inp('Location'), 'Kathmandu'); await choose('Country', 'Germany');
    await choose('Status', 'Interview');
    setv(inp('Posting URL'), 'https://jobs.example.test/a?b=1&c=2');
    setv(inp('Notes'), LONG); setv(inp('Job description'), LONG);
    setv(inp('Salary range'), '50,000 – 60,000');
    await save('Save job');
    T.notes.push('after weird save: ' + (dlg() ? txt($('h2', dlg())) : 'no dialog'));
    await escapeAll(); await sleep(300);
    const r = rowWith('Bold?');
    check('weird job row shows literal text', r && txt(r).includes('<b>Bold?</b>'));
    check('row not overflowing', !overflowX());
  });

  await step('double click save makes one job', async () => {
    const before = rows().length;
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), 'Twice Inc'); setv(inp('Role'), 'Clicker');
    const b = btn('Save job', dlg()); b.click(); b.click(); b.click();
    await sleep(1200); await escapeAll(); await sleep(200);
    check('one job after triple click', rows().filter(r => txt(r).includes('Twice Inc')).length === 1, rows().filter(r => txt(r).includes('Twice Inc')).length);
    check('row count +1', rows().length === before + 1, before + ' -> ' + rows().length);
  });

  await step('duplicate job warning', async () => {
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), 'Twice Inc'); setv(inp('Role'), 'Clicker');
    click(btn('Save job', dlg())); await sleep(600);
    T.notes.push('same company and role again: ' + (dlg() ? txt($('[role=alert], .callout', dlg())) : 'saved without asking (by design: only same job ID or posting URL counts as a duplicate)'));
    await escapeAll(); await sleep(200);
  });

  await step('save and add another', async () => {
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), 'Another One'); setv(inp('Role'), 'First');
    click(btn('Save and add another', dlg())); await sleep(800);
    check('form stays open and empty', dlg() && inp('Company').value === '', dlg() && inp('Company').value);
    esc(); await sleep(200);
    check('cleared form closes without asking', !dlg());
    check('first saved', rowWith('Another One'));
  });

  await step('open, edit, status, export menu', async () => {
    click(rowWith('Twice Inc')); const p = await until(dlg); await sleep(150);
    check('panel opens', p && /Clicker/.test(txt(p)));
    click(btn('Edit', p)); await sleep(300);
    const d = dlg(); check('edit form open', d && /Edit J/.test(txt($('h2', d))));
    setv(inp('Role'), 'Clicker Senior'); await save('Save changes');
    check('edit saved', rowWith('Clicker Senior'));
    await escapeAll();
    const st = $$('button[aria-haspopup]', rowWith('Clicker Senior')).find(b => /Applied|Interview|Saved/.test(txt(b))); click(st, 'row status');
    const o = await until(() => $$('.popover [role=option]').find(x => txt(x) === 'Offer')); click(o, 'Offer'); await sleep(500);
    check('status changed in row', /Offer/.test(txt(rowWith('Clicker Senior'))));
  });

  await step('trash, undo, restore, delete forever', async () => {
    const r = rowWith('Another One'); click($('td.actions button[aria-haspopup]', r), 'row menu');
    click(await until(() => $$('.popover [role=menuitem]').find(x => txt(x) === 'Move to trash')), 'trash'); await sleep(500);
    check('trashed row gone', !rowWith('Another One'));
    const undo = btn('Undo'); if (undo) { click(undo); await sleep(500); check('undo brings it back', rowWith('Another One')); }
    else T.notes.push('no undo after trash');
    if (rowWith('Another One')) { click($('td.actions button[aria-haspopup]', rowWith('Another One'))); click(await until(() => $$('.popover [role=menuitem]').find(x => txt(x) === 'Move to trash'))); await sleep(500); }
    go('Trash'); await sleep(400);
    check('trash lists it', /Another One/.test(txt($('main') || document.body)));
    const tr = $$('tr, li, article').find(x => /Another One/.test(txt(x)) && $('button', x));
    const restore = tr && $$('button', tr).find(b => /Restore/.test(txt(b)));
    check('restore button', restore); if (restore) { click(restore); await sleep(500); }
    go('Applications'); await sleep(300);
    check('restored', rowWith('Another One'));
  });

  await step('keyword filter and reload persistence', async () => {
    const s = $('#page-search'); setv(s, 'twice');
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await sleep(200);
    check('filter narrows', rows().length === 2, rows().length);
    const emptyCheck = rows().length;
    setv($('#page-search'), 'zzzz-nothing'); await sleep(200);
    check('no match message', rows().length === 0 && /No /.test(txt($('main') || document.body)));
    $('#page-search').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(200);
    check('Escape clears search', rows().length >= 3, rows().length);
  });

  await step('select all and bulk', async () => {
    const all = $('table.records thead input[type=checkbox]');
    if (all) { all.click(); await sleep(200); check('bulk bar shows', /selected/i.test(txt(document.body))); all.click(); await sleep(200); }
  });

  /* ---------- CV drops ---------- */
  await step('cv drops', async () => {
    radio('Professional records', 'CV drops'); await sleep(300);
    click(btn('Drop a CV')); await until(dlg); await sleep(150);
    click(btn('Save drop', dlg())); await sleep(400);
    check('empty drop refused', dlg() && ($('[role=alert]', dlg()) || $$(':invalid', dlg()).length));
    setv(inp('Company'), 'Drop & Co'); setv(inp('Where you dropped it'), 'not a link');
    await save('Save drop');
    if (dlg()) { T.notes.push('drop with plain-text "where": ' + txt($('[role=alert]', dlg()))); setv(inp('Where you dropped it'), 'hr@drop.test'); await save('Save drop'); }
    check('drop accepts an email address', !dlg()); if (dlg()) { T.fails.push('drop refuses an email address in "Where you dropped it" (its hint says email is fine): ' + txt($('[role=alert]', dlg()))); setv(inp('Where you dropped it'), 'https://drop.example.test'); await save('Save drop'); }
    check('drop saved', !dlg() && /Drop & Co/.test(txt($('main') || document.body)));
    await escapeAll();
    const card = $$('article').find(a => /Drop & Co/.test(txt(a)));
    click(btn('Drop again', card)); await until(dlg); await sleep(150);
    check('drop again prefilled', inp('Company').value === 'Drop & Co');
    await save('Save drop'); await escapeAll(); await sleep(300);
    const card2 = $$('article').find(a => /Drop & Co/.test(txt(a)));
    check('earlier drops listed', card2 && /Earlier drops/.test(txt(card2)));
    radio('Professional records', 'Jobs'); await sleep(200);
  });

  /* ---------- academics ---------- */
  await step('university and program', async () => {
    go('Organizations'); await sleep(200); show('Academics'); await sleep(200);
    click($('#add-record')); await until(dlg); await sleep(150);
    setv(inp('University name'), 'Uni ' + WEIRD); await choose('Country', 'Germany');
    await save('Save university'); await escapeAll();
    check('university card', /Uni <b>Bold/.test(txt($('main') || document.body)));
    go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', 'Programs'); await sleep(200);
    click($('#add-record')); await until(dlg); await sleep(150);
    setv(inp('Program name'), 'MSc Test Program'); await choose('University', 'Uni');
    click(btn('Add checklist item', dlg())); await sleep(100);
    await save('Save program');
    check('empty checklist item explained', dlg() && /Fill in/.test(txt($('.modalproblem', dlg()))), dlg() ? txt($('.modalproblem', dlg())) : 'saved');
    if (dlg()) { setv($$('input', dlg()).find(i => i.getAttribute('aria-label') === 'Item 1'), 'Ask for fee waiver'); await save('Save program'); }
    await escapeAll();
    check('program row', rowWith('MSc Test Program'), $('[role=alert]', dlg() || document) && txt($('[role=alert]', dlg() || document)));
    if (rowWith('MSc Test Program')) {
      click(rowWith('MSc Test Program')); const p = await until(dlg); await sleep(150);
      click(btn('Archive', p)); await sleep(500); await escapeAll();
      check('archived program hidden', !rowWith('MSc Test Program'));
      go('Trash'); await sleep(300); show('Academics'); await sleep(300);
      const it = $$('tr, li, article').find(x => /MSc Test Program/.test(txt(x)) && $('button', x));
      check('archive lists program', it);
      const rs = it && $$('button', it).find(b => /Restore|Unarchive|Bring back/.test(txt(b)));
      if (rs) { click(rs); await sleep(400); }
    }
  });

  await step('professor contact log', async () => {
    go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', 'Professors'); await sleep(200);
    click($('#add-record')); await until(dlg); await sleep(150);
    setv(inp('Professor name'), 'Dr. Test'); setv(inp('Email addresses'), 'not-an-email');
    click(btn('Log an email or meeting', dlg())); await sleep(150);
    await save('Save professor');
    if (dlg()) T.notes.push('professor save message: ' + txt($('[role=alert]', dlg())));
    await escapeAll();
  });

  /* ---------- calendar ---------- */
  await step('calendar item', async () => {
    go('Calendar'); await sleep(300);
    click(btn('Add to calendar')); await until(dlg); await sleep(150);
    click(btn('Save', dlg())); await sleep(300);
    check('empty calendar item refused', dlg() && ($('[role=alert]', dlg()) || $$(':invalid', dlg()).length));
    setv(inp('Title'), 'Test ' + WEIRD); await save('Save'); await escapeAll();
    for (const v of ['Day', 'Week', 'Month', 'Year', 'Agenda']) { const b = $$('[role=radio]').find(x => txt(x) === v); if (b) { click(b); await sleep(250); check('calendar ' + v + ' no overflow', !overflowX()); } }
    check('agenda lists item', /Test <b>Bold/.test(txt($('main') || document.body)));
  });

  /* ---------- settings ---------- */
  await step('settings countries', async () => {
    go('Settings'); await sleep(300);
    const box = $('input[aria-label="Country to add"]');
    setv(box, '   '); click(btn('Add country')); await sleep(200);
    check('blank country not added', !$$('ul.countrylist li').some(li => !txt(li)));
    setv(box, 'germany'); click(btn('Add country')); await sleep(300);
    check('duplicate country refused', $$('ul.countrylist li').filter(li => /Germany/i.test(txt(li))).length === 1);
    setv(box, 'X'.repeat(120)); click(btn('Add country')); await sleep(300);
    check('long country handled', !$$('ul.countrylist li').some(li => txt(li).length > 100) || $('[role=alert]'), $$('ul.countrylist li').map(txt).join(','));
  });

  /* ---------- every page renders, no overflow ---------- */
  for (const p of ['Dashboard', 'Applications', 'Calendar', 'Documents', 'Insights', 'Organizations', 'Import', 'Trash', 'Settings']) {
    await step('page ' + p, async () => { go(p); await sleep(350); check(p + ' no overflow', !overflowX()); check(p + ' has heading', $('h1')); });
  }
  await step('gmail hidden', async () => {
    const nav = $$('nav button, nav a').map(txt).join('|');
    check('no Gmail or Privacy in sidebar', !/Gmail|Privacy/.test(nav), nav);
    go('Insights'); await sleep(300);
    check('no Gmail reply tile', !/Days to first email reply|Gmail/.test(txt($('main') || document.body)));
  });
  window.__e2e.shots.push('end');
  await finish();
})();
