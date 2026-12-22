// Runs in the page: see scripts/check-webkit-e2e.sh. Synthetic data only.
// Local time (university, professor, program, Write email, the zone picker, a
// reminder at a good hour) and the small things that once went wrong: messages
// behind a window, a university still in use, bulk trash, wrong dates.
(async () => {
  const main = () => $('main') || document.body;
  const rows = () => $$('table.records tbody tr');
  const rowWith = t => rows().find(r => txt(r).includes(t));
  const save = async (label) => { const d = dlg(); click(btn(label, d), label); await until(() => !dlg() || dlg() !== d || $('[role=alert]', d), 6000); await sleep(300); };
  const menuItem = async (t) => click(await until(() => $$('.popover [role=menuitem]').find(x => txt(x).startsWith(t))), 'menu ' + t);
  const records = async (k) => { go('Applications'); await sleep(200); show('Academics'); await sleep(200); radio('Academic records', k); await sleep(300); };
  const unis = async () => { go('Organizations'); await sleep(200); show('Academics'); await sleep(300); };
  const add = async (label, name, more) => { click($('#add-record')); await until(dlg); await sleep(150); setv(inp(label), name); await more(); };
  const clockIn = zone => new Date().toLocaleTimeString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ');
  const showsNow = (el, zone) => { const t = txt(el).replace(/\u202f/g, ' '); return [0, -60000].some(d => t.includes(new Date(Date.now() + d).toLocaleTimeString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' '))); };
  const uniName = 'Clock State University';

  await step('local time: universities', async () => {
    await unis();
    await add('University name', uniName, async () => {
      await choose('Country', 'United States'); await sleep(150);
      check('asks for a city', /Austin, TX/.test(txt(fld('Time zone'))), txt(fld('Time zone')));
      setv(inp('City'), 'Madison, WI'); await sleep(200);
      check('zone found from the city', /Automatic: Chicago time/.test(txt(fld('Time zone'))), txt(fld('Time zone')));
      window.__e2e.shots.push('university-form'); await sleep(1200);
    });
    await save('Save university'); await escapeAll();
    await add('University name', 'Uhr Universität', async () => { await choose('Country', 'Germany'); });
    await save('Save university'); await escapeAll();
    await add('University name', 'Unknown Place College', async () => { await choose('Country', 'United States'); });
    await save('Save university'); await escapeAll();
    window.__e2e.shots.push('universities'); await sleep(1200);
    const card = n => $$('article, li, .card, tr').filter(c => txt(c).includes(n) && $('.localclock', c)).pop();
    check('clock on the American card', showsNow(card(uniName), 'America/Chicago'), txt(card(uniName)));
    check('clock on the German card', showsNow(card('Uhr Universität'), 'Europe/Berlin'));
    check('no clock without a city', !card('Unknown Place College') || !txt($('.localclock', card('Unknown Place College'))) || !txt(card('Unknown Place College')).startsWith('Unknown'));
  });

  await step('local time: professors', async () => {
    await records('Professors');
    await add('Professor name', 'Dr. Tick Tock', async () => { setv(inp('Email addresses'), 'tick@example.edu'); await choose('University (optional)', uniName); });
    await save('Save professor'); await escapeAll();
    await add('Professor name', 'Dr. Paris Based', async () => {
      setv(inp('Email addresses'), 'paris@example.edu'); await choose('University (optional)', uniName); await sleep(150);
      await choose('Time zone', 'Europe/Paris');
    });
    await save('Save professor'); await escapeAll();
    await add('Professor name', 'Dr. No Place', async () => { setv(inp('Email addresses'), 'none@example.edu'); });
    await save('Save professor'); await escapeAll();
    check('list shows local time', showsNow(rowWith('Tick Tock'), 'America/Chicago'), txt(rowWith('Tick Tock')));
    check('own zone wins', showsNow(rowWith('Paris Based'), 'Europe/Paris'), txt(rowWith('Paris Based')));
    window.__e2e.shots.push('professors'); await sleep(1200);
    click(rowWith('No Place')); await until(dlg); await sleep(250);
    check('says what is missing', /Link the professor's university/.test(txt($('.localtime.ask', dlg()))));
    await escapeAll();
    click(rowWith('Tick Tock')); await until(dlg); await sleep(300);
    const box = $('.localtime', dlg());
    check('panel says time and place', box && showsNow(box, 'America/Chicago') && /in Madison/.test(txt(box)), box && txt(box));
    check('panel says when to email', /office hours there end at|next good time/.test(txt(box)), txt(box));
    window.__e2e.shots.push('professor-panel'); await sleep(1200);
    const remind = btn('Remind me then', box);
    check('reminder offered only outside office hours', !!remind === !/good/.test(box.className));
    if (remind) {
      click(remind); await until(() => $$('dialog[open]').some(d => /calendar/i.test(txt($('h2', d))))); await sleep(250);
      check('reminder is filled in', inp('Title').value === 'Email Dr. Tick Tock' || $$('input', dlg()).some(i => i.value === 'Email Dr. Tick Tock'), txt(dlg()).slice(0, 150));
      window.__e2e.shots.push('reminder'); await sleep(1200);
      click($('footer button.primary, .formfoot button.primary, button.primary[type=submit]', dlg())); await sleep(700);
      check('reminder saved', !$$('dialog[open]').some(d => /Add to calendar/.test(txt($('h2', d)))), txt($('[role=alert]', dlg())));
    }
    await escapeAll();
  });

  await step('local time: write email', async () => {
    await records('Professors'); click(rowWith('Tick Tock')); const p = await until(dlg); await sleep(200);
    click(btn('Write email', p)); await sleep(600);
    const box = $('.localtime', dlg());
    check('time shown while writing', box && showsNow(box, 'America/Chicago'), box ? txt(box) : txt(dlg()).slice(0, 150));
    window.__e2e.shots.push('write-email'); await sleep(1200);
    await escapeAll();
  });

  await step('local time: program and job', async () => {
    await records('Programs');
    await add('Program name', 'PhD in Clocks', async () => { await choose('University', uniName); });
    await save('Save program'); await escapeAll();
    click(rowWith('PhD in Clocks')); await until(dlg); await sleep(250);
    check('program panel', showsNow($('.localtime', dlg()), 'America/Chicago'));
    await escapeAll();
    show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(200);
    for (const [c, r, l] of [['Timely GmbH', 'Clockmaker', 'Berlin, Germany'], ['Anywhere Inc', 'Remote clockmaker', 'Remote']]) {
      click(btn('Add job')); await until(dlg); await sleep(150);
      setv(inp('Company'), c); setv(inp('Role'), r); setv(inp('Location'), l); await save('Save job'); await escapeAll();
    }
    click(rowWith('Timely GmbH')); await until(dlg); await sleep(250);
    check('job panel', $('.localtime', dlg()) && showsNow($('.localtime', dlg()), 'Europe/Berlin'));
    await escapeAll();
    click(rowWith('Anywhere Inc')); await until(dlg); await sleep(250);
    check('remote job has no local time', !$('.localtime', dlg()));
    await escapeAll();
  });

  await step('a university still in use is not deleted', async () => {
    await unis();
    const c = $$('button').find(b => (b.getAttribute('aria-label') || '').includes(uniName) && b.hasAttribute('aria-haspopup'));
    T.notes.push('university menu: ' + !!c);
    if (c) { click(c); await sleep(200); T.notes.push($$('.popover [role=menuitem]').map(txt).join(' | ')); const del = $$('.popover [role=menuitem]').find(x => /Archive|Delete/.test(txt(x))); if (del) click(del); await sleep(500); }
    go('Trash'); await sleep(400);
    const row = $$('tr, li, article').filter(x => txt(x).includes(uniName) && $('button', x)).pop();
    check('archived university listed', row, txt(main()).slice(0, 200));
    if (row) {
      click($$('button', row).find(b => /Delete forever/.test(txt(b))), 'Delete forever'); await sleep(400);
      check('refused in plain words', /still the university of “PhD in Clocks”/.test($$('.toast').map(txt).join(' ')), $$('.toast').map(txt).join(' ') + txt(dlg()));
      await escapeAll();
      click($$('button', row).find(b => /Restore/.test(txt(b)))); await sleep(500);
    }
    await records('Programs'); check('program still there', rowWith('PhD in Clocks'));
  });

  await step('wrong date is explained and kept', async () => {
    go('Applications'); await sleep(200); show('Professional'); await sleep(200); radio('Professional records', 'Jobs'); await sleep(200);
    click(btn('Add job')); await until(dlg); await sleep(150);
    setv(inp('Company'), 'Date Co'); setv(inp('Role'), 'Dater');
    const d = $$('.datefield input, .date input', dlg())[0] || $$('input[placeholder*="20"]', dlg())[0];
    d.focus(); setv(d, '20 Dec'); d.blur(); await sleep(200);
    check('says it wants a full date', /full date/.test(txt($('.fhint.bad', dlg()))) && d.value === '20 Dec', d.value);
    window.__e2e.shots.push('bad-date'); await sleep(1200);
    click(btn('Save job', dlg())); await sleep(500);
    check('not saved with a wrong date', dlg() && inp('Company').value === 'Date Co');
    d.focus(); setv(d, '20 Dec 2026'); d.blur(); await sleep(200);
    await save('Save job'); await escapeAll();
    check('saved with the right date', rowWith('Date Co') && /20 Dec|2026-12-20|Dec 20/.test(txt(rowWith('Date Co'))), txt(rowWith('Date Co')));
  });

  await step('bulk trash with one undo', async () => {
    const boxes = $$('table.records tbody input[type=checkbox]'); const n = rows().length;
    click(boxes[0]); click(boxes[1]); await sleep(200);
    click(btn('Move to trash', $('.bulkbar'))); await sleep(700);
    check('two gone', rows().length === n - 2, rows().length);
    check('one undo', $$('.toast button').filter(b => /^Undo/.test(txt(b))).length === 1);
    click(btn('Undo')); await sleep(700);
    check('both back', rows().length === n, rows().length);
  });

  await step('messages are on top of an open window', async () => {
    click(rowWith('Date Co')); const p = await until(dlg); await sleep(200);
    const st = $$('button[aria-haspopup]', p).find(b => /^Status/.test(b.getAttribute('aria-label') || '')); click(st, 'status');
    click(await until(() => $$('.popover [role=option]').find(x => /^Interview/.test(txt(x)))), 'Interview'); await sleep(700);
    const t = $$('.toast').pop();
    if (t) { const r = t.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); check('message can be clicked', t.contains(at) || at === t, at && at.className); }
    else T.notes.push('no message after a status change');
    await escapeAll();
  });

  await step('local time: every width', async () => { await unis(); check('no sideways scroll', !overflowX()); await records('Professors'); check('no sideways scroll in the list', !overflowX()); });
  await finish();
})();
