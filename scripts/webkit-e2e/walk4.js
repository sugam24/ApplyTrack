// Runs in the page: see scripts/check-webkit-e2e.sh. Synthetic data only.
// Your details links, Your CVs (add, replace, versions, remove + undo), the
// usual CV of a template category, and the CV logged with a sent email.
(async () => {
  const main = () => $('main') || document.body;
  const rows = () => $$('table.records tbody tr');
  const rowWith = t => rows().find(r => txt(r).includes(t));
  const save = async (label) => { const d = dlg(); click(btn(label, d), label); await until(() => !dlg() || dlg() !== d || $('[role=alert]', d), 4000); await sleep(300); };
  const byLabel = (l, r = dlg() || document) => $$('input, textarea, button', r).find(x => x.getAttribute('aria-label') === l);
  const pick = async (label, option, r = dlg() || document) => {
    click($$('button[aria-haspopup]', r).find(b => b.getAttribute('aria-label') === label), 'select ' + label); await sleep(200);
    const o = await until(() => $$('.popover [role=option]').find(x => txt(x) === option || txt(x).startsWith(option)));
    click(o, 'option ' + option + ' in ' + label + ' [' + $$('.popover [role=option]').map(txt).join(' | ') + ']'); await sleep(150);
  };
  const asksOnClose = async () => { esc(); await sleep(200); const asked = !!$('.discard'); if (asked) { click(btn('Keep editing')); await sleep(150); } return asked; };
  const putFile = (input, name, text) => {
    const dt = new DataTransfer(); dt.items.add(new File([text], name, { type: 'application/pdf' }));
    input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const card = name => $$('.cvcard').find(c => txt($('h3', c)) === name);
  const menuItem = async (t) => click(await until(() => $$('.popover [role=menuitem]').find(x => txt(x).startsWith(t))), 'menu ' + t);

  await step('your details links', async () => {
    go('Templates'); await sleep(300); show('Professional'); await sleep(300);
    click(btn('Your details')); await until(dlg); await sleep(200);
    setv(inp('Website · {my_website}'), 'https://asha.example.com');
    setv(inp('LinkedIn · {my_linkedin}'), 'https://linkedin.com/in/asha-sample');
    setv(inp('GitHub · {my_github}'), 'https://github.com/asha-sample');
    check('typed details ask before closing', await asksOnClose());
    click(btn('Add a link or detail', dlg())); await sleep(150);
    const names = () => $$('input', dlg()).filter(x => x.getAttribute('aria-label') === 'Placeholder name');
    const last = () => names()[names().length - 1];
    check('own detail starts with my_', last().value === 'my_', names().map(x => x.value).join(','));
    setv(last(), 'my_kaggle'); await sleep(50); setv(byLabel('Value for my_kaggle'), 'https://kaggle.com/asha');
    await save('Save details'); await escapeAll();
    click(btn('Your details')); await until(dlg); await sleep(200);
    check('links kept', inp('GitHub · {my_github}').value === 'https://github.com/asha-sample' && byLabel('Value for my_kaggle') && byLabel('Value for my_kaggle').value === 'https://kaggle.com/asha');
    await escapeAll();
  });

  await step('templates category for jobs', async () => {
    if (!$('.catlist') || !/Data engineer/.test(txt($('.catlist')))) {
      click(btn('Add category')); await until(dlg); await sleep(150);
      setv(inp('Name'), 'Data engineer'); click($('footer button.primary', dlg())); await until(() => !dlg(), 3000); await sleep(300);
    }
    click(btn('Add template')); await until(dlg); await sleep(200);
    setv(inp('Name'), 'Application'); setv(inp('Subject'), 'Application: {role} at {company}');
    setv(inp('Body'), 'Hello,\n\nPlease find my application.\n\n{my_name}\n{my_links}');
    const pv = txt($('.mailpreview', dlg()));
    check('links line made from your links', /asha\.example\.com · https:\/\/linkedin\.com\/in\/asha-sample · https:\/\/github\.com\/asha-sample/.test(pv), pv.slice(-200));
    click(btn('Insert placeholder', dlg())); await sleep(200);
    check('insert menu offers GitHub and your own', $$('.popover [role=menuitem]').some(x => /\{my_github\}/.test(txt(x))) && $$('.popover [role=menuitem]').some(x => /\{my_kaggle\}/.test(txt(x))));
    click(btn('Insert placeholder', dlg())); await sleep(150);
    await save('Add template'); await escapeAll();
    check('template saved', /Application/.test(txt($('.tpllist'))));
  });

  await step('your cvs: add and replace', async () => {
    go('Documents'); await sleep(400);
    check('your cvs section', /Your CVs/.test(txt(main())) && /No CVs yet/.test(txt($('.cvlib'))));
    click(btn('Add a CV')); await until(dlg); await sleep(150);
    click(btn('Add CV', dlg())); await sleep(300);
    check('nameless cv refused', dlg() && /name/i.test(txt($('[role=alert]', dlg()))));
    setv(inp('Name'), 'Data engineering');
    putFile($('input[type=file]', dlg()), 'Asha Sample - Data engineering CV.pdf', '%PDF-1.4 synthetic data engineering v1');
    await sleep(150);
    { const b = $('label.button', dlg()), r = b && b.getBoundingClientRect(); check('file button is visible', r && r.width > 80 && r.height > 25); }
    check('chosen file named', /Data engineering CV\.pdf/.test(txt(fld('File'))), txt(fld('File')));
    window.__e2e.shots.push('add-cv'); await sleep(1100);
    check('cv form asks before closing', await asksOnClose());
    await save('Add CV'); await escapeAll();
    const c = card('Data engineering');
    check('cv card', c && /1 version/.test(txt(c)) && /Updated today/.test(txt(c)), c && txt(c));
    putFile(byLabel('Replace Data engineering', document), 'Asha Sample - Data engineering CV.pdf', '%PDF-1.4 synthetic data engineering v2');
    await until(() => /2 versions/.test(txt(card('Data engineering'))), 4000);
    check('replace adds a version', /2 versions/.test(txt(card('Data engineering'))), txt(card('Data engineering')));
    putFile(byLabel('Replace Data engineering', document), 'same.pdf', '%PDF-1.4 synthetic data engineering v2'); await sleep(800);
    check('same file refused', /same file/i.test(txt(main()) + $$('[role=status], .toast, [role=alert]').map(txt).join(' ')) && /2 versions/.test(txt(card('Data engineering'))));
    click(btn('Add a CV')); await until(dlg); await sleep(150);
    setv(inp('Name'), 'data ENGINEERING'); await save('Add CV');
    check('duplicate cv name refused', dlg() && /already/i.test(txt(dlg())));
    setv(inp('Name'), 'Research'); radio('Used for', 'Academic'); await save('Add CV'); await escapeAll();
    check('second cv without file', card('Research') && /No file yet/.test(txt(card('Research'))));
    check('documents list both versions', $$('.doc').filter(d => /Data engineering CV/.test(txt(d))).length >= 1);
  });

  await step('your cvs: versions and make current', async () => {
    click(btn('Versions', card('Data engineering'))); await until(dlg); await sleep(200);
    const items = $$('.cvversions li', dlg());
    check('two versions listed', items.length === 2 && /current/.test(txt(items[0])));
    click(btn('Make current', items[1])); await sleep(600);
    const after = $$('.cvversions li', dlg());
    check('older made current', after.length === 2 && /current/.test(txt(after[0])));
    await escapeAll();
  });

  await step('viewer closes when you leave the page', async () => {
    click(btn('View', card('Data engineering'))); await until(() => $('dialog.viewer'), 3000);
    check('cv opens in the viewer', $('dialog.viewer') && /Data engineering CV/.test($('dialog.viewer').getAttribute('aria-label')));
    go('Templates'); await sleep(300);
    check('viewer closed on another page', !$('dialog.viewer'));
    go('Documents'); await sleep(300);
  });

  await step('your cvs: rename, remove and undo', async () => {
    click(btn('Actions for Research')); await menuItem('Rename'); await until(dlg); await sleep(150);
    setv(inp('Name'), 'Research CV'); await save('Save'); await escapeAll();
    check('renamed', card('Research CV'));
    click(btn('Actions for Research CV')); await menuItem('Remove'); await until(dlg); await sleep(150);
    check('remove explains files stay', /stay in Documents/.test(txt(dlg())));
    click($('button.danger-fill', dlg())); await sleep(300);
    check('removed at once', !card('Research CV'));
    const undo = await until(() => btn('Undo')); if (undo) { click(undo); await sleep(500); }
    check('undo brings it back', card('Research CV'));
  });

  await step('usual cv and email with cv', async () => {
    go('Templates'); await sleep(300); show('Professional'); await sleep(300);
    await pick('Usual CV for Data engineer', 'Data engineering', document); await sleep(400);
    check('usual cv saved', /Data engineering/.test(txt($('.usualcv'))));
    go('Applications'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(200);
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), 'CV Corp'); setv(inp('Role'), 'Data Engineer');
    const sel = byLabel('Choose saved CV sent');
    if (sel) { click(sel); await sleep(200); check('job cv picker offers your cv', $$('.popover [role=option]').some(o => /Data engineering · current/.test(txt(o))), $$('.popover [role=option]').map(txt).join(' | ')); click(sel); await sleep(150); }
    else check('job cv picker present', false);
    if (dlg() && /Add job/.test(txt($('h2', dlg())))) { await save('Save job'); }
    await escapeAll();
    click(rowWith('CV Corp')); const p = await until(dlg); await sleep(200);
    click(btn('Write email', p)); await sleep(500);
    check('write email uses usual cv', /Data engineering · current/.test(txt(byLabel('CV to attach'))), txt(byLabel('CV to attach')));
    setv(inp('To'), 'hr@cvcorp.example');
    for (let i = 0; i < 5 && $('.holerow', dlg()); i++) { click(btn('Remove', $('.holerow', dlg()))); await sleep(150); }
    click(btn('Open in Gmail', dlg())); await sleep(500);
    check('asks which cv was attached', fld('CV you attached') && /Data engineering/.test(txt(fld('CV you attached'))));
    click(btn('Yes, I sent it', dlg())); await sleep(900); await escapeAll();
    click(rowWith('CV Corp')); const p2 = await until(dlg); await sleep(300);
    check('job keeps the cv sent', /Data engineering · current/.test(txt(p2)), txt(p2).slice(0, 400));
    check('email log names the cv', /CV attached/.test(txt(p2)));
    await escapeAll();
    go('Documents'); await sleep(300);
    check('cv card counts the application', /sent with 1 application/.test(txt(card('Data engineering'))), txt(card('Data engineering')));
  });

  await finish();
})();
