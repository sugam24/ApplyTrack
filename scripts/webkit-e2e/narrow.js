// Runs in the page: see scripts/check-webkit-e2e.sh. Synthetic data only.
(async () => { try {
  const sizes = [];
  const pageCheck = async (label) => {
    check(label + ' no sideways scroll', !overflowX(), document.documentElement.scrollWidth + '>' + document.documentElement.clientWidth);
    const d = dlg();
    if (d) {
      const r = d.getBoundingClientRect();
      check(label + ' dialog fits', r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.left >= -1, JSON.stringify([r.left | 0, r.top | 0, r.right | 0, r.bottom | 0, innerWidth, innerHeight]));
      const foot = $('.formfoot, .modalfoot', d);
      if (foot) { const f = foot.getBoundingClientRect(); check(label + ' save buttons visible', f.bottom <= innerHeight + 1, f.bottom | 0); }
      check(label + ' dialog no sideways scroll', $$('.modalbody', d).every(b => b.scrollWidth <= b.clientWidth + 1));
    }
    const clipped = $$('button, h1, h2').filter(b => !b.classList.contains('chip') && b.offsetParent && b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).overflow !== 'visible').map(txt).slice(0, 5);
    check(label + ' no clipped buttons', !clipped.length, clipped.join(' / '));
  };
  for (const p of ['Dashboard', 'Weekly summary', 'Applications', 'Saved links', 'Company watch', 'Templates', 'Calendar', 'Documents', 'Insights', 'Organizations', 'Import', 'Trash', 'Settings']) {
    go(p); await sleep(400); await pageCheck(p);
  }
  go('Applications'); await sleep(200); show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(300);
  click(btn('Add job')); await until(dlg); await sleep(200); await pageCheck('Add job'); await escapeAll();
  radio('Professional records', 'CV drops'); await sleep(300); await pageCheck('CV drops');
  click(btn('Drop a CV')); await until(dlg); await sleep(200); await pageCheck('Drop a CV'); await escapeAll();
  show('Academics'); await sleep(300);
  for (const k of ['Programs', 'Scholarships', 'Professors']) { radio('Academic records', k); await sleep(300); await pageCheck(k); click($('#add-record')); await until(dlg); await sleep(200); await pageCheck('Add ' + k); await escapeAll(); }
  const prof = $('table.records tbody tr');
  if (prof) { click(prof); await until(dlg); await sleep(300); await pageCheck('Professor panel with papers'); await escapeAll(); }
  radio('Academic records', 'Papers'); await sleep(300); await pageCheck('Papers');
  click($('#add-record')); await until(dlg); await sleep(200); await pageCheck('Add paper'); await escapeAll();
  radio('Academic records', 'Letters'); await sleep(300); await pageCheck('Letters');
  const lr = $('.letterrow button.title');
  if (lr) { click(lr); await until(dlg); await sleep(300); await pageCheck('Letter form'); await escapeAll(); }
  radio('Academic records', 'Programs'); await sleep(300);
  const pr = $('table.records tbody tr');
  if (pr) { click(pr); const p = await until(dlg); await sleep(300); await pageCheck('Program panel with letters'); const add = btn('Add letter', p); if (add) { click(add); await until(() => dlg() !== p); await sleep(250); await pageCheck('Add letter'); } await escapeAll(); }
  go('Weekly summary'); await sleep(300); click($$('.toolbar button').find(b => /eminder/.test(txt(b)))); await until(dlg); await sleep(200); await pageCheck('Weekly settings'); await escapeAll();
  go('Company watch'); await sleep(300);
  const cw = $$('[aria-label="Show in company watch"] button');
  for (const b of cw) { click(b); await sleep(250); await pageCheck('Company watch ' + txt(b)); }
  click(btn('Watch a company')); await until(dlg); await sleep(200); await pageCheck('Watch a company'); await escapeAll();
  go('Applications'); await sleep(200); show('Academics'); await sleep(200);
  radio('Academic records', 'Programs'); await sleep(300); click(btn('Add from link')); await until(dlg); await sleep(200); await pageCheck('Program from link'); await escapeAll();
  go('Templates'); await sleep(300); show('Academics'); await sleep(300);
  if (!$('.catlist')) { click(btn('Add category')); await until(dlg); await sleep(150); setv(inp('Name'), 'Narrow check'); click($('footer button.primary', dlg())); await until(() => !dlg(), 3000); await sleep(300); }
  await pageCheck('Templates with a category');
  click(btn('Add template')); await until(dlg); await sleep(200); await pageCheck('Add template'); await escapeAll();
  click(btn('Your details')); await until(dlg); await sleep(200); await pageCheck('Your details'); await escapeAll();
  go('Documents'); await sleep(300);
  click(btn('Add a CV')); await until(dlg); await sleep(200); await pageCheck('Add a CV'); await escapeAll();
  go('Saved links'); await sleep(300);
  click(btn('Save a link')); await until(dlg); await sleep(200); await pageCheck('Save a link'); await escapeAll();
  go('Applications'); await sleep(200); show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(300);
  click(btn('Add from link')); await until(dlg); await sleep(200); await pageCheck('Job from link'); await escapeAll();
  const r = $('table.records tbody tr');
  if (r) { click(r); const p = await until(dlg); await sleep(200); click(btn('Write email', p)); await sleep(400); await pageCheck('Write email'); await escapeAll(); }
  go('Calendar'); await sleep(300);
  for (const v of ['Day', 'Week', 'Month', 'Year', 'Agenda']) { const b = $$('[role=radio]').find(x => txt(x) === v); if (b) { click(b); await sleep(300); await pageCheck('Calendar ' + v); } }
  click(btn('Add to calendar')); await until(dlg); await sleep(200); await pageCheck('Add to calendar'); await escapeAll();
  window.__e2e.shots.push('narrow-end');
  } catch (e) { T.fails.push('TOP ' + e.message + ' at ' + txt($('h1')) + ' dlg=' + txt($('h2', dlg() || document)) + ' w=' + innerWidth); window.__e2e.shots.push('top-fail'); await sleep(500); } await finish();
})();
