// Runs in the page: see scripts/check-webkit-e2e.sh. Synthetic data only.
window.__e2e = { state: 'running', shots: [] };
var T = { fails: [], ok: 0, errors: [], notes: [] };
window.addEventListener('error', e => T.errors.push('error ' + e.message));
window.addEventListener('unhandledrejection', e => T.errors.push('rejection ' + String(e.reason && (e.reason.message || JSON.stringify(e.reason)) || e.reason).slice(0, 200)));
(() => { const oe = console.error; console.error = (...a) => { T.errors.push('console ' + a.map(x => String(x && x.message || x)).join(' ').slice(0, 240)); oe(...a); }; })();
var sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 3000) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = fn(); if (v) return v; } catch (e) {} await sleep(40); } return null; }
var $ = (s, r = document) => r.querySelector(s);
var $$ = (s, r = document) => [...r.querySelectorAll(s)];
var txt = el => (el && el.textContent || '').replace(/\s+/g, ' ').trim();
var btn = (t, r = document) => $$('button', r).find(b => txt(b) === t || b.getAttribute('aria-label') === t) || $$('button', r).find(b => txt(b).startsWith(t));
function click(el, what) { if (!el) throw new Error('missing ' + (what || 'element')); el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); el.click(); }
function setv(el, v) { if (!el) throw new Error('missing input'); el.focus(); const p = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
var dlg = () => $$('dialog[open]').pop();
var fld = (label, r = dlg() || document) => $$('.field', r).find(f => txt($('.flabel', f)) === label);
var inp = (label, r) => { const f = fld(label, r); return f && $('input:not([type=file]):not([type=checkbox]),textarea', f); };
async function choose(label, option, r) {
  const f = fld(label, r); const b = f && $('button[aria-haspopup]', f); click(b, 'select ' + label); await sleep(200);
  const o = await until(() => $$('.popover [role=option], .popover button').find(x => txt(x) === option || txt(x).startsWith(option)));
  click(o, 'option ' + option + ' in ' + label + ' [' + $$('.popover').map(p => txt(p).slice(0, 60)).join(' | ') + '] dlg=' + txt($('h2', dlg() || document))); await sleep(60);
}
function check(name, cond, info) { if (cond) T.ok++; else T.fails.push(name + (info !== undefined ? ' :: ' + String(info).slice(0, 200) : '')); }
async function step(name, fn) { T.notes.push('> ' + name + ' @ ' + txt($('h1')) + ' rows=' + $$('table.records tbody tr').length + (dlg() ? ' DIALOG ' + txt($('h2', dlg())) : '')); try { await fn(); } catch (e) { T.fails.push('CRASH ' + name + ': ' + e.message); window.__e2e.shots.push('crash-' + name.replace(/\W+/g, '-')); await sleep(400); try { await escapeAll(); } catch (e2) {} } }
function esc(d = dlg()) { d && d.dispatchEvent(new Event('cancel', { cancelable: true })); }
async function escapeAll() { for (let i = 0; i < 6; i++) { const d = dlg(); if (!d) break; const disc = $('.discard button.primary', d); if (disc) click(disc); else esc(d); await sleep(150); } }
var go = n => click($$('nav[aria-label=Main] button').find(b => txt(b).startsWith(n) || (b.getAttribute('aria-label') || '').startsWith(n)), 'nav ' + n);
var show = n => { const r = $$('[aria-label=Show] [role=radio]').find(b => txt(b) === n); if (r) click(r); };
var radio = (g, n) => click($$('[aria-label="' + g + '"] [role=radio]').find(b => txt(b).startsWith(n)), g + ' ' + n);
var overflowX = () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 || $$('main, .main').some(m => m.scrollWidth > m.clientWidth + 1);
async function finish() { window.__e2e.result = T; window.__e2e.state = 'done'; }
