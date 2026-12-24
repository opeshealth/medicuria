/**
 * Reads the owner's staff phone drawing (22-staff-phone-app.html) and writes the screen, form and document
 * specification the app renders (src/drawn/spec.generated.json). Sample rows and figures are dropped: only
 * structure (menus, titles, buttons, form fields, choices, messages, documents) is kept, in English and French.
 *   node tools/extract-phone-drawing.cjs <path to 22-staff-phone-app.html>
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const src = process.argv[2];
if (!src) { console.error('usage: node tools/extract-phone-drawing.cjs <22-staff-phone-app.html>'); process.exit(2); }
const html = fs.readFileSync(src, 'utf8');

function boot() {
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/',
    beforeParse(w) {
      w.scrollTo = () => {}; w.print = () => {};
      // The drawing decorates pages from MutationObservers; the extract reads the plain pages, so they are switched off.
      w.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } };
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
      w.speechSynthesis = { speak() {}, cancel() {}, getVoices: () => [] };
      w.SpeechSynthesisUtterance = function () {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.requestAnimationFrame = (f) => setTimeout(f, 0);
    },
  });
  return dom.window;
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const txt = (el) => clean(el && el.textContent);

function crawl(fr) {
  const w = boot();
  const E = (code) => w.eval(code);
  const main = () => w.document.querySelector('#phone > main') || w.document.querySelector('#phone main');
  const desks = E('Object.keys(DESKS)');
  const out = { desks: {}, screens: {}, docs: {} };
  const formOf = (m) => {
    const f = m.querySelector('form'); if (!f) return null;
    const fields = [];
    f.querySelectorAll('input,select,textarea').forEach((c) => {
      if (c.type === 'submit' || c.type === 'hidden') return;
      const lab = (c.id && f.querySelector(`label[for="${c.id}"]`)) || c.closest('label');
      let l = txt(lab); const req = /\*$/.test(l); l = l.replace(/\s*\*$/, '');
      const kind = c.tagName === 'SELECT' ? 'select' : c.tagName === 'TEXTAREA' ? 'textarea' : (c.type || 'text');
      const o = c.tagName === 'SELECT' ? [...c.options].filter((x) => x.value !== '' || txt(x) && !/^(Choose|Choisir)$/.test(txt(x))).map(txt).filter((x) => !/^(Choose|Choisir)$/.test(x)) : undefined;
      fields.push({ l, ty: kind, req, o });
    });
    const submit = f.querySelector('button[type=submit],button:not([type])');
    return { title: txt(m.querySelector('h1')), fields, submit: txt(submit) };
  };
  // Name of the drawn icon a button carries (P holds the drawing's icons by name).
  const names = new Map(Object.entries(JSON.parse(E('JSON.stringify(P)'))).map(([n, d]) => [d, n]));
  const iconOf = (b) => { const g = b.querySelector('svg path'); return g ? names.get(g.getAttribute('d')) || null : null; };
  const btns = (m) => [...m.querySelectorAll('button')];
  const skip = (b) => 'back' in b.dataset || 'chip' in b.dataset || 'tab' in b.dataset || 'kt' in b.dataset || 'wchip' in b.dataset || b.type === 'submit' || b.closest('form');
  for (const k of desks) {
    process.stderr.write(`${fr ? 'fr' : 'en'} ${k}\n`);
    E(`desk=${JSON.stringify(k)};view=[];menu=false;FR=${fr};draw()`);
    const ids = E('screens().map(s=>s.id)');
    const nav = E(`(()=>{const n=NAV[desk];return {name:DESKS[desk][0],bar:n.bar,more:n.more,settings:n.settings||[],every:EVERYK[desk]||{},mine:MINEK[desk]||[]}})()`);
    out.desks[k] = { name: nav.name, bar: nav.bar, more: Object.entries(nav.more), settings: nav.settings, every: Object.entries(nav.every), mine: nav.mine, screens: ids };
    for (const id of ids) {
      const open = (extra) => { E(`view=[{id:${JSON.stringify(id)}}];menu=false;draw()`); if (extra) extra(); return main(); };
      let m;
      try { m = open(); } catch (e) { continue; }
      if (!m) continue;
      const s = { title: E(`(()=>{const s=find(${JSON.stringify(id)});return s?String(s.title):''})()`), h1: txt(m.querySelector('h1')), sub: txt(m.querySelector('.vhead small,.eyebrow')), was: E(`(()=>{const s=find(${JSON.stringify(id)});return s&&s.was||''})()`), steps: [...m.querySelectorAll('ol.steps li')].map(txt), tabs: [...m.querySelectorAll('[data-chip],[data-kt],[data-tab],[data-wchip]')].map(txt), listed: !!m.querySelector('[data-row],.item,.group,.list,.line'), facts: [...m.querySelectorAll('.group .l')].length, buttons: [], rowButtons: [] };
      const visit = (list, reopen) => {
        const n = btns(reopen()).length;
        for (let i = 0; i < n; i++) {
          const mm = reopen(); const b = btns(mm)[i]; if (!b || skip(b)) continue;
          if ('row' in b.dataset || 'r' in b.dataset || b.classList.contains('item') && !b.dataset.act && !b.dataset.kf && !b.dataset.doc && !b.dataset.screen) continue;
          const label = txt(b); const data = { ...b.dataset };
          const main0 = b.classList.contains('go'), danger0 = b.classList.contains('d') || b.classList.contains('gqred'), icon0 = iconOf(b);
          const before = E('JSON.stringify(view)');
          try { b.click(); } catch (e) { continue; }
          const after = main(); const f = after && formOf(after);
          const top = E('(()=>{const v=view[view.length-1];return v?(v.id||v.pro||(v.doc?"doc":"")):""})()');
          const pv = w.document.querySelector('#pv .paper,#pv .dview,.dview,#pv article');
          const entry = { label, data, main: main0, danger: danger0, icon: icon0 };
          if (data.doc) entry.doc = data.doc;
          else if (f && f.fields.length) entry.form = f;
          else if (pv && txt(pv)) entry.docTitle = txt(pv.querySelector('h1,h2,b'));
          else if (E('JSON.stringify(view)') !== before && top && top !== id) entry.screen = top;
          list.push(entry);
          const pvc = w.document.getElementById('pv'); if (pvc) pvc.innerHTML = '';
          [...w.document.body.children].forEach((c) => { if (c.id !== 'phone' && c.id !== 'pv' && c.tagName !== 'SCRIPT' && !c.querySelector('#phone') && !c.contains(w.document.getElementById('desk'))) c.remove(); });
        }
      };
      try { visit(s.buttons, () => open()); } catch (e) { /* keep what was found */ }
      // first record of a list: the actions a record offers
      try {
        const r = open().querySelector('[data-row],[data-r],button.item[data-wd]');
        if (r) {
          const reopenRow = () => { const mm = open(); const rr = mm.querySelector('[data-row],[data-r],button.item[data-wd]'); rr && rr.click(); return main(); };
          visit(s.rowButtons, reopenRow);
        }
      } catch (e) { /* none */ }
      out.screens[k + ':' + id] = s;
    }
  }
  const docs = E('Object.values(DOCKIT.L).map(d=>({id:d.id,title:d.title,paper:d.paper,desks:d.desks,signs:d.signs,head:(()=>{try{return d.body().head}catch(e){return null}})()}))');
  for (const d of docs) out.docs[d.id] = d;
  w.close();
  return out;
}

const en = crawl(false);
const fr = crawl(true);
const pair = (a, b) => (b && b !== a ? `${a}|${b}` : a);
const pairForm = (a, b) => a && ({ title: pair(a.title, b && b.title), submit: pair(a.submit, b && b.submit), fields: a.fields.map((f, i) => { const g = b && b.fields[i]; return { l: pair(f.l, g && g.l), ty: f.ty, req: f.req || undefined, o: f.o && f.o.map((o, j) => pair(o, g && g.o && g.o[j])) }; }) });
const pairBtns = (A, B) => A.map((x, i) => { const y = (B || [])[i] || {}; const e = { label: pair(x.label, y.label) }; if (x.doc) e.doc = x.doc; if (x.screen) e.screen = x.screen; if (x.docTitle) e.docTitle = pair(x.docTitle, y.docTitle); if (x.form) e.form = pairForm(x.form, y.form); if (x.main) e.main = true; if (x.danger) e.danger = true; if (x.icon) e.icon = x.icon; if (x.data && x.data.act != null) e.act = +x.data.act; return e; });
const spec = { source: path.basename(src), desks: {}, screens: {}, docs: en.docs };
for (const [k, d] of Object.entries(en.desks)) spec.desks[k] = { name: d.name, bar: d.bar, more: d.more, settings: d.settings, every: d.every, mine: d.mine, screens: d.screens };
for (const [key, s] of Object.entries(en.screens)) {
  const f = fr.screens[key] || {};
  spec.screens[key] = { title: s.title || pair(s.h1, f.h1), sub: pair(s.sub, f.sub), was: s.was || undefined, steps: s.steps.map((x, i) => pair(x, (f.steps || [])[i])), tabs: s.tabs.map((x, i) => pair(x, (f.tabs || [])[i])), listed: s.listed, buttons: pairBtns(s.buttons, f.buttons), rowButtons: pairBtns(s.rowButtons, f.rowButtons) };
}
const dest = path.join(__dirname, '..', 'src', 'drawn', 'spec.generated.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(spec) + '\n');
const n = Object.values(spec.screens);
console.log('desks', Object.keys(spec.desks).length, 'screens', n.length, 'buttons', n.reduce((a, s) => a + s.buttons.length + s.rowButtons.length, 0), 'forms', n.reduce((a, s) => a + [...s.buttons, ...s.rowButtons].filter((b) => b.form).length, 0), 'docs', Object.keys(spec.docs).length);
