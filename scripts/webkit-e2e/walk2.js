// Runs in the page: see scripts/check-webkit-e2e.sh. Synthetic data only.
(async () => {
  const main = () => $('main') || document.body;
  const rows = () => $$('table.records tbody tr');
  const rowWith = t => rows().find(r => txt(r).includes(t));
  const save = async (label) => { const d = dlg(); click(btn(label, d), label); await until(() => !dlg() || dlg() !== d || $('[role=alert]', d), 4000); await sleep(300); };
  const menuItem = async (t) => click(await until(() => $$('.popover [role=menuitem]').find(x => txt(x) === t || txt(x).startsWith(t))), 'menu ' + t);

  await step('interview prompt after status change', async () => {
    go('Applications'); await sleep(200); show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(200);
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), 'Prompt Labs'); setv(inp('Role'), 'Analyst');
    await save('Save job'); await sleep(300);
    check('job saved', rowWith('Prompt Labs'));
    const st = $$('button[aria-haspopup]', rowWith('Prompt Labs')).find(b => /Applied/.test(txt(b))); click(st, 'status');
    click(await until(() => $$('.popover [role=option]').find(x => txt(x) === 'Interview')), 'Interview'); await sleep(600);
    const d = dlg(); check('interview prompt opens', d && /interview/i.test(txt($('h2', d))), d && txt($('h2', d)));
    if (d) { esc(d); await sleep(300); check('untouched interview prompt closes', !dlg()); }
    check('status kept after closing the prompt', /Interview/.test(txt(rowWith('Prompt Labs'))));
  });

  await step('calendar add, edit, done, delete', async () => {
    go('Calendar'); await sleep(300);
    click(btn('Add to calendar')); await until(dlg); await sleep(150);
    setv(inp('Title'), 'Call the embassy'); await save('Save');
    check('item added', !dlg());
    const ag = $$('[role=radio]').find(x => txt(x) === 'Agenda'); click(ag); await sleep(400);
    const item = $$('button, li, .eventrow, article').find(x => txt(x).includes('Call the embassy'));
    check('agenda shows item', item);
    if (!item) return;
    click(item); const d = await until(dlg); await sleep(200);
    check('item details open', d);
    const edit = btn('Edit', d); if (edit) { click(edit); await sleep(300); setv(inp('Title'), 'Call the embassy again'); await save('Save'); }
    check('edited title shows', /Call the embassy again/.test(txt(main())), txt(main()).slice(0, 120));
    await escapeAll();
    const it2 = $$('button, li, .eventrow, article').find(x => txt(x).includes('Call the embassy again'));
    if (it2) { click(it2); const d2 = await until(dlg); await sleep(200);
      const done = btn('Mark done', d2) || btn('Done', d2); if (done) { click(done); await sleep(400); } else T.notes.push('no done button in item details: ' + $$('button', d2).map(txt).join(','));
      await escapeAll(); }
    const it3 = $$('button, li, .eventrow, article').find(x => txt(x).includes('Call the embassy again'));
    if (it3) { click(it3); const d3 = await until(dlg); await sleep(200);
      const del = btn('Delete', d3) || btn('Remove', d3); if (del) { click(del); await sleep(300); const conf = dlg() && (btn('Delete', $('.discard') || dlg())); T.notes.push('after delete: ' + (dlg() ? txt(dlg()).slice(0, 80) : 'closed')); if (dlg()) { const yes = $$('button', dlg()).find(b => /^Delete/.test(txt(b)) && b !== del); if (yes) click(yes); await sleep(400); } }
      else T.notes.push('no delete in item details: ' + $$('button', d3).map(txt).join(','));
      await escapeAll(); }
    check('item gone after delete', !/Call the embassy again/.test(txt(main())));
  });

  await step('add a document with a real file', async () => {
    go('Documents'); await sleep(300);
    click($('#add-record')); await until(dlg); await sleep(150);
    const f = $('input[type=file]', dlg());
    const dt = new DataTransfer(); dt.items.add(new File(['%PDF-1.4 synthetic'], 'Synthetic_CV.pdf', { type: 'application/pdf' })); f.files = dt.files;
    f.dispatchEvent(new Event('change', { bubbles: true })); await sleep(300);
    await save('Save document'); await sleep(500);
    check('document listed', /Synthetic_CV\.pdf/.test(txt(main())), dlg() ? txt($('[role=alert]', dlg())) : '');
    await escapeAll();
    const s = $('#page-search'); setv(s, 'nothing-like-this'); await sleep(200);
    check('documents empty search message', /No documents match/.test(txt(main())));
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(200);
  });

  await step('delete forever with undo', async () => {
    go('Applications'); await sleep(200); show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(200);
    click($('td.actions button[aria-haspopup]', rowWith('Prompt Labs'))); await menuItem('Move to trash'); await sleep(400);
    const u = btn('Undo'); check('undo offered after trash', u);
    go('Trash'); await sleep(400);
    const it = $$('tr, li, article').find(x => /Prompt Labs/.test(txt(x)) && $('button', x));
    const del = it && $$('button', it).find(b => /Delete forever/.test(txt(b)));
    check('delete forever button', del); if (!del) return;
    click(del); await until(dlg); await sleep(150);
    click($$('button', dlg()).find(b => /Delete forever/.test(txt(b)))); await sleep(400);
    check('gone from trash', !/Prompt Labs/.test(txt(main()).replace(txt($('.toast')), '')));
    const undo = $$('button').find(b => /^Undo/.test(txt(b))); check('undo for delete forever', undo);
    if (undo) { click(undo); await sleep(500); check('back after undo', /Prompt Labs/.test(txt(main()))); }
  });

  await step('insights periods', async () => {
    go('Insights'); await sleep(300);
    for (const p of ['Last 30 days', 'Last 90 days', 'This year', 'All time']) { const b = $$('[role=radio]').find(x => txt(x) === p); if (b) { click(b); await sleep(250); check('insights ' + p + ' renders', $$('.card, section').length > 2 && !overflowX()); } }
    const c = $$('[role=radio]').find(x => txt(x) === 'Custom'); if (c) { click(c); await sleep(300); check('custom period shows dates', $$('.datefield, input[type=date]').length > 0); }
  });

  await step('organizations rename and search', async () => {
    go('Organizations'); await sleep(300); show('Professional'); await sleep(300);
    const card = $$('article, .orgcard').find(x => /Twice|Picker|Another|Bold/.test(txt(x)));
    check('company cards', card);
    const s = $('#page-search'); setv(s, 'zzzz'); await sleep(200);
    check('no matching companies', /No matching companies/.test(txt(main())));
    setv(s, ''); await sleep(200);
  });

  await step('settings remove country and theme', async () => {
    go('Settings'); await sleep(300);
    const before = $$('ul.countrylist li').length;
    const rm = $$('ul.countrylist button').pop(); if (rm) { click(rm); await sleep(300); check('country removed', $$('ul.countrylist li').length === before - 1); }
    for (const t of ['Light', 'Dark']) { const b = $$('[role=radio]').find(x => txt(x) === t); if (b) { click(b); await sleep(200); } }
    check('theme applied', $('.shell[data-theme="Dark"]'));
  });

  await step('rapid page switching', async () => {
    for (let i = 0; i < 3; i++) for (const p of ['Dashboard', 'Applications', 'Calendar', 'Documents', 'Insights']) { go(p); await sleep(30); }
    await sleep(500); check('still renders after rapid switching', $('h1') && !T.errors.length);
  });

  await finish();
})();
