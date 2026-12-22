// Runs in the page: see scripts/check-webkit-e2e.sh. Synthetic data only.
// Local time in the light theme and the smallest window.
(async () => {
  const shot = async n => { window.__e2e.shots.push(n); await sleep(1300); };
  const fits = n => { check(n + ' no sideways scroll', !overflowX()); const d = dlg(); if (d) check(n + ' window fits', d.getBoundingClientRect().right <= innerWidth + 1 && $$('.modalbody', d).every(b => b.scrollWidth <= b.clientWidth + 1)); };
  const add = async (label, name, button, more) => {
    click($('#add-record')); await until(dlg); await sleep(150); setv(inp(label), name); await more(); click(btn(button, dlg())); await sleep(900); await escapeAll();
  };
  await step('light theme, small window', async () => {
    go('Settings'); await sleep(300); click($$('[role=radio]').find(b => txt(b) === 'Light')); await sleep(300);
    go('Organizations'); await sleep(200); show('Academics'); await sleep(200);
    await add('University name', 'Example Tech Berlin', 'Save university', async () => { await choose('Country', 'Germany'); });
    go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', 'Professors'); await sleep(300);
    await add('Professor name', 'Dr. Light Mode', 'Save professor', async () => {
      setv(inp('Email addresses'), 'light@example.edu'); await choose('University (optional)', 'Example Tech Berlin'); await sleep(200);
      fld('Time zone').scrollIntoView({ block: 'center' }); fits('professor form'); await shot('light-form');
    });
    fits('professor list'); await shot('light-list');
    click($$('table.records tbody tr').find(r => /Light Mode/.test(txt(r)))); await until(dlg); await sleep(300);
    check('local time in the panel', $('.localtime', dlg())); fits('professor panel'); await shot('light-panel');
    click(btn('Write email', dlg())); await sleep(600);
    check('local time in Write email', $('.localtime', dlg())); fits('write email'); await shot('light-mail');
    await escapeAll();
  });
  await finish();
})();
