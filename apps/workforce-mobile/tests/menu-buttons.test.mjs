/** The menu of every job: complete, short and within its rights. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { app } from './bench.mjs';

const { SPEC, sid } = await app('src/drawn/spec.ts');
const { buttonsOf } = await app('src/drawn/buttons.ts');
const { SCREENS, wireOf } = await app('src/drawn/wire/index.ts');
const { mayUse, shownButtons, pageShown, pageUseful } = await app('src/drawn/access.ts');
const { sideMenu, MENU_MAX } = await app('src/drawn/menu.ts');
const { shortLabel, menuLabel, fitsButton, shortest, MENU_CHARS } = await app('src/drawn/words.ts');
const { OPEN, WORK, routesFor } = await app('src/drawn/links.ts');
const { REG20, REG20_STAFF, REG20_ADMIN } = await app('src/drawn/register20.tsx');
const { staffMenu } = await app('src/shell/routes.ts');
const { P } = await app('src/medicuria/permissions.ts');
const { asStaffRole } = await app('src/shell/session.ts');
const { desksOf } = await app('src/medicuria/jobs.ts');
const JOBS = JSON.parse(readFileSync(new URL('../src/medicuria/jobRights.generated.json', import.meta.url), 'utf8'));

const DESKS = Object.keys(SPEC.desks);
const everyNeed = Object.values(SCREENS).flatMap((s) => [s, ...Object.values(s.actions ?? {}), ...Object.values(s.rowActions ?? {})]).flatMap((x) => x.needs ?? []).flatMap((n) => n.split('+'));
const ALL = [...new Set([...Object.values(P), ...everyNeed])];
const person = (desk, held = ALL, job = null) => ({ desk, role: asStaffRole(desk), job, held });
/** Every real job at each of its desks, and somebody with every right at each desk. */
const PEOPLE = [...DESKS.map((d) => [`all rights at ${d}`, person(d)]),
  ...Object.entries(JOBS).flatMap(([k, j]) => (j.desk ? desksOf(k) : [null]).map((d) => [`${k} at ${d}`, person(d, j.rights, k)]))];
const opened = (m) => [m.home, ...m.main, ...m.mine, ...(m.more.length ? [{ key: 'more' }] : []), ...m.foot];
const all = (m) => [m.home, ...m.main, ...m.mine, ...m.more.flatMap((s) => s.entries), ...m.foot];

test('any one right is enough, "a+b" asks for both, no needs means everybody', () => {
  assert.deepEqual([mayUse(undefined, []), mayUse([], []), mayUse(['a', 'b'], ['b']), mayUse(['a+b'], ['a']), mayUse(['a+b', 'c'], ['b', 'a']), mayUse(['service:nutrition'], ['nutrition'])], [true, true, true, false, true, false]);
});

test('the opened menu has at most twelve entries for every desk and every job, each with an icon and once only', () => {
  for (const [who, w] of PEOPLE) {
    const m = sideMenu(w), n = opened(m).length;
    assert.ok(n <= MENU_MAX, `${who}: ${n}`);
    assert.equal(m.home.key, 'home');
    assert.deepEqual(m.foot.slice(-2).map((e) => e.key), ['settings', 'w-sign-out'], who);
    const entries = all(m);
    assert.equal(new Set(entries.map((e) => e.key)).size, entries.length, `${who}: an entry twice`);
    for (const e of entries) assert.ok(e.icon, `${who}: ${e.key} without icon`);
    for (const lang of [0, 1]) {
      const names = opened(m).slice(0, -m.foot.length).filter((e) => e.label).map((e) => e.label.split('|')[lang] ?? e.label);
      assert.equal(new Set(names).size, names.length, `${who}: two entries of one name: ${names}`);
      for (const e of entries) assert.ok((e.label.split('|')[lang] ?? '').length <= MENU_CHARS, `${who}: long: ${e.label}`);
    }
  }
});

test('nothing that existed is lost: every page of the drawing, of drawing 20 and of the older app is in the menu, or one press behind a page that is', () => {
  for (const [who, w] of PEOPLE) {
    if (w.desk === 'kiosk') continue;
    const keys = new Set(all(sideMenu(w)).map((e) => e.key)), hrefs = new Set(all(sideMenu(w)).map((e) => e.href)), allowed = routesFor(w.role, w.held);
    for (const id of keys) for (const to of [OPEN[id], w.desk && !wireOf(w.desk, id)?.page ? WORK[id] : null]) if (to && allowed(to)) hrefs.add(to);
    for (const id of keys) hrefs.add(`/(staff)/desk/${id}`);
    if (w.desk) {
      const d = SPEC.desks[w.desk];
      const drawn = [...d.bar, ...d.more.flatMap(([, l]) => l), ...d.settings, ...d.every.flatMap(([, l]) => l), ...d.mine].map(sid);
      for (const id of drawn) if (SPEC.screens[`${w.desk}:${id}`] && pageShown(w.desk, id, w)) assert.ok(keys.has(id) || hrefs.has(OPEN[id]), `${who}: ${id}`);
      for (const id of [...REG20_STAFF, ...(w.role === 'admin' ? REG20_ADMIN : [])]) if (pageShownReg(id, w)) assert.ok(keys.has(id) || hrefs.has(REG20[id].route), `${who}: ${id}`);
    }
    for (const i of staffMenu(w.role, w.held)) if (i.key !== 'desk') assert.ok(hrefs.has(i.href), `${who}: ${i.href}`);
  }
});
const pageShownReg = (id, w) => ({ 'r20-tasks': ['nursing_task:read'], 'r20-rounds': ['encounter.worklist'], 'r20-myresults': ['lab:order', 'lab:critical_ack', 'imaging:read'] }[id] ?? []).some((n) => w.held.includes(n)) || !['r20-tasks', 'r20-rounds', 'r20-myresults'].includes(id);

test('"Change desk" stands only in the menu of a job with several desks', () => {
  const has = (job) => sideMenu(person(JOBS[job].desk, JOBS[job].rights, job)).foot.some((e) => e.key === 'change-desk');
  assert.deepEqual([has('jobcashier'), has('jobspecialistdoctor')], [false, true]);
});

test('everybody can lock the app and change their PIN from the menu', () => {
  for (const [who, w] of PEOPLE) if (w.desk !== 'kiosk') for (const id of ['w-lock-now', 'w-change-pin']) assert.ok(all(sideMenu(w)).some((e) => e.key === id), `${who}: ${id}`);
  assert.match(readFileSync(new URL('../src/drawn/useOpenDrawn.ts', import.meta.url), 'utf8'), /change-pin/);
});

test('a job without a drawn desk opens on its own page and gets its working pages', () => {
  const m = sideMenu(person(null, JOBS.jobtransportofficer.rights, 'jobtransportofficer'));
  assert.equal(m.home.href, '/(staff)/transport');
  assert.ok(m.mine.some((e) => e.key === 'my-leave') && m.mine.some((e) => e.key === 'alerts'));
  assert.ok(!m.main.some((e) => e.href === m.home.href), 'home is not listed twice');
  assert.equal(sideMenu(person(null, JOBS.jobstatistician.rights, 'jobstatistician')).main[0].key, 'director', 'the support pages come before those of other desks');
});

test('a page of another job leaves the menu, and a button of another job is not shown', () => {
  const id = 'w-test-access', key = `reception:${id}`, send = { submit: async () => ({ kind: 'sent' }) };
  const spec = { title: 'Test page|Page', sub: '', steps: [], tabs: [], listed: true, rowButtons: [], buttons: [{ label: 'Open to all' }, { label: 'Only money', form: { title: 'x', submit: 'x', fields: [] } }, { label: 'Not yet', form: { title: 'x', submit: 'x', fields: [] } }] };
  SPEC.screens[key] = spec; SPEC.desks.reception.more[0][1].push(id);
  SCREENS[key] = { needs: ['test:page'], list: { load: async () => [] }, actions: { 'Open to all': send, 'Only money': { ...send, needs: ['test:money'] } } };
  try {
    const keys = (held) => all(sideMenu(person('reception', held))).map((e) => e.key);
    assert.ok(keys(['test:page']).includes(id));
    assert.ok(!keys(['test:money']).includes(id));
    const shown = (held) => shownButtons('reception', id, spec, 'page', person('reception', held)).map((b) => b.key);
    assert.deepEqual(shown(['test:page']), ['Open to all']);
    assert.deepEqual(shown(['test:page', 'test:money']), ['Open to all', 'Only money']);
    assert.equal(buttonsOf('reception', id, spec, 'page').find((b) => b.key === 'Not yet').target.kind, 'missing', 'the sweep still sees it, with the reason');
  } finally { delete SPEC.screens[key]; delete SCREENS[key]; SPEC.desks.reception.more[0][1].pop(); }
});

test('a button that cannot work on the phone is never shown, and a page with nothing else leaves the menu', () => {
  for (const [who, w] of PEOPLE) {
    if (!w.desk) continue;
    for (const e of all(sideMenu(w))) if (e.page && !REG20[e.page] && !['w-lock-now', 'w-change-pin', 'w-sign-out'].includes(e.page)) assert.ok(pageUseful(w.desk, e.page, w), `${who}: ${e.page}`);
    for (const k of Object.keys(SPEC.screens).filter((x) => x.startsWith(`${w.desk}:`))) for (const of of ['page', 'record']) {
      for (const b of shownButtons(w.desk, k.slice(w.desk.length + 1), SPEC.screens[k], of, w)) assert.ok(!['missing', 'filter'].includes(b.target.kind), `${k} ${b.key}`);
    }
  }
  assert.ok(!all(sideMenu(person('doctor'))).some((e) => e.key === 'perf'));
  assert.doesNotMatch(readFileSync(new URL('../src/drawn/ScreenBody.tsx', import.meta.url), 'utf8'), /Elsewhere|target\.why/);
});

test('a button has at most 3 words and 22 characters in both languages, and two buttons of one page never read the same', () => {
  const wrong = [];
  for (const [k, s] of Object.entries(SPEC.screens)) {
    const desk = k.split(':')[0], id = k.slice(desk.length + 1);
    for (const of of ['page', 'record']) {
      const seen = [new Map(), new Map()];
      for (const b of buttonsOf(desk, id, s, of)) {
        if (b.target.kind === 'filter') continue;
        const send = b.target.kind === 'form' ? shortLabel(b.target.wire.submitLabel || b.drawn?.form?.submit || b.label).split('|') : [];
        shortLabel(b.label).split('|').forEach((words, l) => {
          if (!fitsButton(words)) wrong.push(`${k}: "${words}"`);
          if (seen[l].has(words)) wrong.push(`${k}: "${words}" is both "${seen[l].get(words)}" and "${b.label}"`);
          seen[l].set(words, b.label);
        });
        for (const words of send) if (!fitsButton(words)) wrong.push(`${k}: send button "${words}"`);
      }
    }
  }
  assert.deepEqual([...new Set(wrong)], []);
});

test('short words keep the wiring key, the danger and the paper size apart', () => {
  assert.equal(shortLabel('Preview and print this list|Aperçu et impression de la liste'), 'Print list|Imprimer la liste');
  assert.equal(shortLabel('Emergency: skip payment|Urgence : sans paiement'), 'Emergency: no payment|Urgence: sans payer');
  assert.equal(shortLabel('Cash book · A4|Brouillard de caisse · A4'), 'Cash book|Brouillard de caisse');
  assert.equal(shortLabel('Save|Enregistrer'), 'Save|Enregistrer');
  assert.equal(menuLabel('Tasks|Tâches'), 'Tasks|Tâches');
});

test('the side menu, the bar and the pages load', async () => {
  for (const f of ['src/shell/StaffMenu.tsx', 'src/drawn/DeskNav.tsx', 'src/drawn/ScreenBody.tsx', 'app/(staff)/desk/[screen].tsx', 'app/(staff)/desk/form.tsx', 'app/(staff)/desk/doc.tsx']) assert.ok(await app(f), f);
});
test('Switch role stands in the menu of a reviewer, whichever job is open, and of nobody else', () => {
  for (const job of ['hospitalreviewer', 'hospitalreviewer2', 'jobnurse']) {
    const w = { ...person(JOBS[job].desk, JOBS[job].rights, job), switches: true }, m = sideMenu(w);
    assert.ok(m.foot.some((e) => e.key === 'switch-role'), job); assert.ok(opened(m).length <= MENU_MAX, job);
  }
  for (const [who, w] of PEOPLE) assert.ok(!sideMenu(w).foot.some((e) => e.key === 'switch-role'), who);
});

test('buttons that stand together: one word where it is clear, never two alike, never a sentence', () => {
  assert.deepEqual(shortest([{ label: 'Print this list', print: true }], 'en'), ['Print']);
  assert.deepEqual(shortest([{ label: 'Approve a count' }, { label: 'Move stock' }], 'en'), ['Approve', 'Move stock']);
  assert.deepEqual(shortest([{ label: 'Approve a count' }, { label: 'Approve a transfer' }], 'en'), ['Approve count', 'Approve transfer']);
  assert.deepEqual(shortest([{ label: 'Imprimer la liste', print: true }, { label: 'Reçu', print: true }], 'fr'), ['Liste', 'Reçu']);
  assert.deepEqual(shortest([{ label: 'Send to doctor' }, { label: 'Give dose' }, { label: 'Refuse this equipment', danger: true }], 'en'), ['Send to doctor', 'Give dose', 'Refuse equipment']);
  const wrong = new Set();
  for (const [k, s] of Object.entries(SPEC.screens)) {
    const desk = k.split(':')[0], id = k.slice(desk.length + 1);
    for (const of of ['page', 'record']) {
      const list = buttonsOf(desk, id, s, of).filter((b) => !['filter', 'missing'].includes(b.target.kind));
      const groups = of === 'page' ? [list] : [list.filter((b) => b.target.kind !== 'doc'), list.filter((b) => b.target.kind === 'doc')];
      for (const g of groups) for (const [l, lang] of ['en', 'fr'].entries()) {
        const words = shortest(g.map((b) => ({ label: shortLabel(b.label).split('|')[l] ?? shortLabel(b.label), print: b.target.kind === 'doc', danger: !!b.drawn?.danger })), lang);
        words.forEach((w, i) => { if (!fitsButton(w)) wrong.add(`${k} "${w}"`); if (words.indexOf(w) !== i) wrong.add(`${k} two "${w}"`); });
      }
    }
  }
  assert.deepEqual([...wrong], []);
});

test('no button of any other page carries a sentence, in either language', () => {
  const root = new URL('../', import.meta.url), files = ['app', 'src'].flatMap((d) => readdirSync(new URL(d, root), { recursive: true }).map((f) => `${d}/${String(f).replaceAll('\\', '/')}`)).filter((f) => /\.tsx?$/.test(f) && !/generated/.test(f));
  const code = new Map(files.map((f) => [f, readFileSync(new URL(f, root), 'utf8')])), wrong = [], tooLong = (w) => w.length > 22 || w.trim().split(/\s+/).length > 3;
  const local = (f, from) => (from.startsWith('.') ? [`${f.split('/').slice(0, -1).join('/')}/${from}`].map((p) => p.split('/').reduce((o, x) => (x === '..' ? o.slice(0, -1) : x === '.' ? o : [...o, x]), []).join('/')) : []).flatMap((p) => ['.ts', '.tsx', '/index.ts'].map((e) => p + e)).filter((p) => code.has(p));
  let seen = 0;
  for (const [f, t] of code) for (const m of t.matchAll(/<(?:Button|ActionButton|Vb|KButton|RowAction)\b/g)) {
    const label = /\blabel=(?:"([^"]*)"|\{((?:[^{}]|\{[^{}]*\})*)\})/.exec(t.slice(m.index, m.index + 700)); if (!label) continue;
    seen++;
    const said = label[1] ? [label[1]] : [...label[2].matchAll(/'([^']*)'/g)].map((x) => x[1]);
    // The words come from the texts of this page or from those it imports.
    const texts = [f, ...[...t.matchAll(/from '([^']+)'/g)].flatMap((x) => local(f, x[1]))].flatMap((p) => [p, ...[...code.get(p).matchAll(/from '([^']+)'/g)].flatMap((x) => local(p, x[1]))]).filter((p) => p === f || /i18n|text|words/.test(p));
    for (const [, key] of (label[2] ?? '').matchAll(/\b(?:t|s|x|w|d|bt|ct|c|dr|words|labels)\.(\w+)\b(?!\.|\(|\[)/g)) for (const p of new Set(texts)) for (const v of code.get(p).matchAll(new RegExp(`(?<![\\w.?])${key}: *(['"\`])((?:(?!\\1).)*)\\1`, 'g'))) said.push(v[2]);
    for (const w of new Set(said)) if (tooLong(w)) wrong.push(`${f}:${t.slice(0, m.index).split('\n').length} "${w}"`);
  }
  assert.ok(seen > 200, String(seen)); assert.deepEqual([...new Set(wrong)], []);
});
