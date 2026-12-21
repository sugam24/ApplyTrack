// Runs in the page: see scripts/check-webkit-e2e.sh. Synthetic data only.
// Letters per program (add as text, word limit, file version, submitted and
// locked, versions, start from another program's letter, delete with undo,
// combined Letters view) and the weekly summary (sections, settings, adding
// follow-ups to the calendar, Dashboard card).
(async () => {
  const main = () => $('main') || document.body;
  const rows = () => $$('table.records tbody tr');
  const rowWith = t => rows().find(r => txt(r).includes(t));
  const save = async (label) => { const d = dlg(); click(btn(label, d), label); await until(() => !dlg() || dlg() !== d || $('[role=alert]', d), 6000); await sleep(300); };
  const asksOnClose = async () => { esc(); await sleep(200); const asked = !!$('.discard'); if (asked) { click(btn('Keep editing')); await sleep(150); } return asked; };
  const menuItem = async (t) => click(await until(() => $$('.popover [role=menuitem]').find(x => txt(x).startsWith(t))), 'menu ' + t);
  const putFile = (input, name, text) => {
    const dt = new DataTransfer(); dt.items.add(new File([text], name, { type: 'application/pdf' }));
    input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const pick = async (label, option, r = dlg() || document) => {
    click($$('button[aria-haspopup]', r).find(b => b.getAttribute('aria-label') === label), 'select ' + label); await sleep(200);
    const o = await until(() => $$('.popover [role=option]').find(x => txt(x) === option || txt(x).startsWith(option)));
    click(o, 'option ' + option + ' in ' + label + ' [' + $$('.popover [role=option]').map(txt).join(' | ') + ']'); await sleep(150);
  };
  const letters = () => $('[aria-label=Letters]', dlg() || document);
  const openProgram = async (name) => {
    go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', 'Programs'); await sleep(300);
    click(rowWith(name)); const p = await until(dlg); await sleep(300); return p;
  };
  const lorem = n => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');

  await step('letters: seed a university and two programs', async () => {
    go('Organizations'); await sleep(200); show('Academics'); await sleep(200);
    click($('#add-record')); await until(dlg); await sleep(150);
    setv(inp('University name'), 'TU Lettering'); await choose('Country', 'Germany');
    await save('Save university'); await escapeAll();
    for (const n of ['MSc Data Letters', 'MSc AI Letters']) {
      go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', 'Programs'); await sleep(200);
      click($('#add-record')); await until(dlg); await sleep(150);
      setv(inp('Program name'), n); await choose('University', 'TU Lettering');
      await save('Save program'); await escapeAll();
    }
    check('programs there', rowWith('MSc Data Letters') && rowWith('MSc AI Letters'));
  });

  await step('letters: write an SOP with a word limit', async () => {
    const p = await openProgram('MSc Data Letters');
    check('letters section explains', letters() && /No letters yet/.test(txt(letters())));
    check('no start from yet', !btn('Start from another letter', letters()));
    click(btn('Add letter', letters())); await until(() => dlg() !== p); await sleep(250);
    check('first kind offered is SOP', /Statement of purpose/.test(txt($('[aria-label="Kind of letter"]', dlg()))));
    setv(inp('Word limit'), '20');
    setv($('textarea', dlg()), lorem(25)); await sleep(150);
    check('over the limit shown', $('.countrow .wordcount.over', dlg()) && /5 over the 20-word limit/.test(txt($('.countrow', dlg()))), txt($('.countrow', dlg())));
    check('typed letter asks before closing', await asksOnClose());
    setv($('textarea', dlg()), lorem(19)); await sleep(150);
    check('near the limit shown', $('.countrow .wordcount.near', dlg()));
    setv(inp('Word limit'), 'abc'); await save('Add letter');
    check('bad limit explained', dlg() && /word limit as a number/.test(txt($('[role=alert]', dlg()))));
    setv(inp('Word limit'), '20'); await save('Add letter');
    const sec = letters();
    check('letter listed as draft', sec && /Statement of purpose/.test(txt(sec)) && /Draft/.test(txt(sec)) && /19 words of 20/.test(txt(sec)), sec && txt(sec));
    await escapeAll();
  });

  await step('letters: a file makes a new version; submit locks it', async () => {
    const p = await openProgram('MSc Data Letters');
    click($('button.title', letters())); await until(() => dlg() !== p); await sleep(250);
    putFile($('input[type=file]', dlg()), 'sop-data-letters.pdf', '%PDF-1.4 synthetic sop');
    await sleep(150);
    check('file choice asks before closing', /Saves sop-data-letters.pdf/.test(txt(dlg())));
    radio('Letter status', 'Final'); await sleep(150);
    await save('Save letter');
    const sec = letters();
    check('final with file', sec && /Final/.test(txt(sec)) && /2 versions/.test(txt(sec)) && btn('File', sec), sec && txt(sec));
    click(btn('Mark as submitted', sec)); await until(() => $$('dialog[open]').some(d => /Mark as submitted/.test(txt($('h2', d))))); await sleep(200);
    await save('Mark as submitted');
    check('submitted shown', /Submitted/.test(txt(letters())) && !btn('Mark as submitted', letters()));
    click($('button.title', letters())); await until(() => dlg() !== p); await sleep(250);
    check('locked note', /was submitted on/.test(txt(dlg())));
    setv($('textarea', dlg()), lorem(18) + ' edited'); await save('Save letter');
    click($('button.title', letters())); await until(() => dlg() !== p); await sleep(300);
    const vs = $$('.versionlist li', dlg());
    check('three versions, submitted one kept', vs.length === 3 && /Submitted/.test(txt(vs[1])) && /Current/.test(txt(vs[0])), vs.map(txt).join(' | '));
    click(btn('Read', vs[1])); await sleep(300);
    check('submitted text readable', /word18/.test(txt($('.lettertext'))) && !/edited/.test(txt($('.lettertext'))));
    click(btn('Close', dlg())); await sleep(200);
    esc(); await sleep(300);
    check('edited since', /edited since/.test(txt(letters())));
    await escapeAll();
  });

  await step('letters: start from another program', async () => {
    const p = await openProgram('MSc AI Letters');
    click(btn('Start from another letter', letters())); await until(() => dlg() !== p); await sleep(250);
    await pick('Letter to copy', 'Statement of purpose · MSc Data Letters');
    await pick('Kind of the copy', 'Motivation letter');
    await save('Make the draft');
    const f = await until(() => dlg() && /Motivation letter · MSc AI Letters/.test(txt($('h2', dlg()))), 4000);
    check('copy opens as a draft', f && /Started from the Statement of purpose for MSc Data Letters/.test(txt(dlg())) && /edited/.test($('textarea', dlg()).value), dlg() && txt($('h2', dlg())));
    esc(); await sleep(300);
    check('copy listed', /Motivation letter/.test(txt(letters())) && /Draft/.test(txt(letters())));
    await escapeAll();
  });

  await step('letters: combined view, search and delete with undo', async () => {
    go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', 'Letters'); await sleep(300);
    check('two letters listed', $$('.letterrow').length === 2, $$('.letterrow').length);
    click($$('[aria-label="Filter letters by status"] button').find(b => /^Submitted/.test(txt(b)))); await sleep(200);
    check('submitted filter', $$('.letterrow').length === 1 && /MSc Data Letters/.test(txt($('.letterrow'))));
    click($$('[aria-label="Filter letters by status"] button').find(b => /^All/.test(txt(b)))); await sleep(200);
    setv($('input[aria-label="Search letters"]') || $('.toolbar input'), 'MSc AI'); await sleep(300);
    check('search by program', $$('.letterrow').length === 1);
    setv($('input[aria-label="Search letters"]') || $('.toolbar input'), ''); await sleep(300);
    const row = $$('.letterrow').find(r => /Motivation letter/.test(txt(r)));
    click($('button.title', row)); await until(dlg); await sleep(250);
    click($('button[aria-label="More actions for this letter"]', dlg())); await menuItem('Delete letter'); await sleep(250);
    click(btn('Delete', dlg())); await sleep(500);
    check('letter hidden at once', $$('.letterrow').length === 1);
    const undo = await until(() => btn('Undo')); if (undo) { click(undo); await sleep(500); }
    check('undo brings it back', $$('.letterrow').length === 2);
    go('Documents'); await sleep(400);
    check('letter file in Documents', /sop-data-letters\.pdf/.test(txt(main())));
  });

  /* ---------- weekly summary ---------- */
  await step('weekly: sections', async () => {
    go('Weekly summary'); await sleep(400);
    for (const s of ['Sent', 'Replies and changes', 'Coming up', 'Follow up']) check('section ' + s, $('[aria-label="' + s + '"]'));
    check('submitted letter counted as sent', /Statement of purpose submitted/.test(txt($('[aria-label=Sent]'))), txt($('[aria-label=Sent]')).slice(0, 300));
    click(btn('Earlier week')); await sleep(300);
    check('earlier week has nothing of today', !/Statement of purpose submitted/.test(txt($('[aria-label=Sent]'))));
    click(btn('This week')); await sleep(300);
  });

  await step('weekly: follow-ups to the calendar', async () => {
    // The AI program was submitted 20 days ago, with no news since (set through the bridge).
    const sent = new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10);
    const inv = (action) => window.__TAURI_INTERNALS__.invoke('records', { action }).catch(e => T.notes.push('seed ' + JSON.stringify(e)));
    const ws = await inv({ kind: 'Load' });
    const prog = ws.academics.find(x => x.name === 'MSc AI Letters');
    prog.status = 'Submitted'; prog.body.fields['Submitted on'] = sent;
    await inv({ kind: 'Academic', record: prog });
    // Saving the weekly settings unchanged reloads the records.
    go('Weekly summary'); await sleep(300);
    click(btn('Weekly reminder')); await until(dlg); await sleep(200); await save('Save'); await sleep(300);
    const fu = () => txt($('[aria-label="Follow up"]'));
    check('quiet program to follow up', /MSc AI Letters/.test(fu()) && /No reply for 2[01] days/.test(fu()), fu().slice(0, 300));
    const add = $$('button', $('[aria-label="Follow up"]')).find(b => /to calendar/.test(txt(b)));
    if (add) { click(add); await sleep(1500); }
    check('follow-up planned now', /MSc AI Letters/.test(fu()) && !/No reply for 2[01] days/.test(fu()), fu().slice(0, 300));
    go('Calendar'); await sleep(400);
    check('task in the calendar', /Follow up · MSc AI Letters/.test(txt(main())));
  });

  await step('weekly: settings and dashboard card', async () => {
    go('Weekly summary'); await sleep(300);
    click(btn('Weekly reminder')); await until(dlg); await sleep(200);
    click($('input[type=checkbox]', dlg())); await sleep(100);
    check('settings ask before closing', await asksOnClose());
    await pick('Day', 'Friday');
    setv(inp('Follow up after'), '0'); await save('Save');
    check('zero days explained', dlg() && /between 1 and 365/.test(txt($('[role=alert]', dlg()))));
    setv(inp('Follow up after'), '30'); await save('Save');
    check('settings saved', !dlg() && /Reminder: Friday 18:00/.test(txt(main())));
    
    go('Dashboard'); await sleep(400);
    const card = $('[aria-label="This week"]');
    check('dashboard card', card && /Sent in the last 7 days/.test(txt(card)));
    click(btn('Weekly summary →', card)); await sleep(300);
    check('card opens the page', /Weekly summary/.test(txt($('h1'))));
  });

  window.__e2e.shots.push('walk6-end');
  await finish();
})();
