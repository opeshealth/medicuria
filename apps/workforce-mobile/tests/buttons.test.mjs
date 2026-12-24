/** Buttons of the drawn pages: which work, their words and their icons. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from './bench.mjs';

const { buttonsOf } = await app('src/drawn/buttons.ts');
const { SCREENS } = await app('src/drawn/wire/index.ts');
const { documentHtml } = await app('src/drawn/printHtml.ts');
const b = (label, more = {}) => ({ label, ...more });
const page = { title: 'T', sub: '', steps: [], tabs: [], listed: true, rowButtons: [], buttons: [b('All|Tous'), b('Save|Garder', { form: { title: 'S', submit: 'S', fields: [] } }), b('Preview and print this list|Aperçu', { doc: 'gp' })] };

test('a drawn form without a service is named as not on the phone, never opened', () => {
  assert.deepEqual(buttonsOf('reception', 'test-page', page, 'page').map((x) => x.target.kind), ['filter', 'missing', 'doc']);
});
test('a wired button works, and one that does not fit the record is left out', () => {
  SCREENS['test-page'] = { actions: { Save: { submit: async () => ({ kind: 'sent' }) } }, rowActions: { 'Close|Fermer': { submit: async () => ({ kind: 'sent' }), when: (r) => r.raw.open } } };
  assert.equal(buttonsOf('reception', 'test-page', page, 'page')[1].target.kind, 'form');
  assert.equal(buttonsOf('reception', 'test-page', page, 'record', { id: '1', title: 'a', raw: { open: false } }).length, 0);
  assert.equal(buttonsOf('reception', 'test-page', page, 'record', { id: '1', title: 'a', raw: { open: true } })[0].label, 'Close|Fermer');
  delete SCREENS['test-page'];
});
test('a printed page never carries typed code', () => {
  const h = documentHtml({ title: '<script>x</script>', paper: 'A4', facts: [['a', '<b>']], head: [], lines: [['"&']], totals: [], text: [], signs: [], footer: '' }, { name: '<i>', address: null, city: null, phone: null, email: null, sealUri: null }, 'en');
  assert.ok(!/<script|<b>&|<i>/.test(h.replace(/<b>/, '').replace(/<b>/, '')) && h.includes('&#60;script&#62;'));
});

test('the main button is the one drawn navy, else the first action that is not a danger, and icons are those drawn', async () => {
  const { mainButton } = await app('src/drawn/buttons.ts');
  const { SPEC } = await app('src/drawn/spec.ts');
  const b = (label, drawn) => ({ label, key: label, drawn, target: { kind: 'form' } });
  const list = [b('Print', { doc: 'gp' }), b('Write handover', { act: 0 }), b('Hand over the ward', { act: 1 })];
  assert.equal(mainButton(list).key, 'Write handover');
  assert.equal(mainButton([b('Void', { act: 0, danger: true }), list[1]]), null);
  assert.equal(mainButton([list[0]]), null);
  assert.equal(mainButton([b('Report an incident', { act: 0 })]), null, 'drawn white');
  const walkIn = SPEC.screens['reception:arrivals'].buttons.find((x) => x.label.startsWith('Add walk-in'));
  assert.deepEqual([walkIn.main, walkIn.icon], [true, 'plus']);
});

test('no page or button carries an icon that means something else, on any desk', async () => {
  const { buttonIcon, iconFor, fieldIconFor } = await app('src/drawn/icons.ts');
  const { SPEC } = await app('src/drawn/spec.ts');
  // The word of the title or button, and the icons that fit it. An icon drawn on the button itself is the drawing's own choice.
  const FIT = [
    [/\bfault/i, ['wrench']], [/^print\b/i, ['note', 'file', 'folder']], [/^(add|new|create|register) (?!code)/i, ['plus', 'user']], [/^(search|find)\b/i, ['search']],
    [/^call the doctor|phone call/i, ['phone']], [/^(delete|discard|destroy)\b/i, ['bin']], [/^report an? (?!fault)/i, ['alert']], [/^(cancel|refuse|reject|withdraw)\b(?!.*fault)/i, ['close']],
    [/^(edit|correct|change) (?!pin|job)/i, ['edit', 'money']], [/^send (?!back|as)/i, ['send']], [/^(approve|confirm) (?!repair|as)/i, ['check']], [/pin$/i, ['lock']],
  ];
  const wrong = new Set();
  const look = (what, label, icon) => { for (const [re, fit] of FIT) if (re.test(label) && !fit.includes(icon)) { wrong.add(`${what}: ${label} = ${icon}`); return; } };
  for (const [k, s] of Object.entries(SPEC.screens)) {
    const [desk, id] = k.split(':');
    if (!/^(changes|add|new|create)\b/i.test(s.title)) look('page', s.title.split('|')[0], iconFor(s.title));
    for (const of of ['page', 'record']) for (const x of buttonsOf(desk, id, s, of)) if (x.target.kind !== 'filter' && !x.drawn?.icon) look('button', x.key, buttonIcon(x));
  }
  assert.deepEqual([...wrong], []);
  // Drawn with an icon of another meaning: an "undo" on a new code, a bell on a fault.
  assert.deepEqual(['New code', 'Report a fault'].map((label) => buttonIcon({ key: label, label, target: { kind: 'form' }, drawn: { icon: 'undo' } })), ['refresh', 'wrench']);
  assert.deepEqual(['Report a fault', 'Emergency status', 'Critical findings', 'Clinical documents', 'Restore'].map(iconFor), ['wrench', 'alert', 'alert', 'folder', 'file']);
  assert.deepEqual(['Telephone', 'Discount (%), 0 if none', 'Weight (kg)', 'Quantity'].map((l) => fieldIconFor(l)), ['phone', 'cash', 'scale', 'box']);
  assert.deepEqual(['Policy or member number', 'Claim number', 'Diagnosis code', 'Medical reason', 'Card valid until', 'Refused (FCFA)'].map((l) => fieldIconFor(l)), ['note', 'note', 'note', 'note', 'cal', 'cash']);
  assert.deepEqual([fieldIconFor('To', 'date'), fieldIconFor('To', 'select')], ['cal', 'go']);
});

test('the line under a page name never carries a figure or a place of the drawing', async () => {
  const { pageSub } = await app('src/drawn/words.ts');
  const { SPEC } = await app('src/drawn/spec.ts');
  for (const [k, s] of Object.entries(SPEC.screens)) {
    const sub = pageSub(s.sub ?? '');
    assert.doesNotMatch(sub, /\d|Medical ward A|Main gate|December/, k);
    if (sub && s.sub.includes('|')) assert.equal(sub.split('|').length, 2, k);
  }
  assert.equal(pageSub('12 doses due now · bed by bed|12 doses à donner · lit par lit'), 'Bed by bed|Lit par lit');
  assert.equal(pageSub('Today 16/12 · 3 in, 2 expected, 1 absent|Aujourd’hui 16/12 · présents : 3, attendus : 2, absents : 1'), '');
  assert.equal(pageSub('Only you can see these|Visibles par vous seul'), 'Only you can see these|Visibles par vous seul');
});

test('an appointment only asked for is confirmed first, then the person is marked as arrived', async () => {
  const { hospital } = await import('./bench.mjs');
  const { allowedAppt, appointmentAction } = await app('src/clinic/api.ts');
  const now = Date.parse('2026-12-24T08:00:00Z'), at = (status, startsAt) => allowedAppt(status, startsAt, now);
  const today = '2026-12-24T12:00:00Z', tomorrow = '2026-12-25T09:00:00Z', yesterday = '2026-12-23T09:00:00Z';
  assert.deepEqual(['REQUESTED', 'CONFIRMED', 'NO_SHOW', 'ARRIVED', 'FULFILLED'].map((s) => at(s, today)), [['arrive', 'no-show'], ['arrive', 'no-show'], ['arrive'], ['fulfil'], []]);
  assert.deepEqual([at('REQUESTED', tomorrow), at('CONFIRMED', tomorrow)], [[], []]);
  assert.deepEqual([at('CONFIRMED', yesterday), at('NO_SHOW', yesterday)], [['no-show'], []]);
  const base = 'scheduling/scheduling/appointments/a1';
  const calls = hospital({ [`POST ${base}/confirm`]: { version: 4 }, [`POST ${base}/arrive`]: { id: 'a1', status: 'ARRIVED', version: 5 } });
  await appointmentAction('a1', 'arrive', 3, null, '00000000-0000-4000-8000-000000000001', 'REQUESTED');
  assert.deepEqual(calls.map((c) => [c.path.split('/').pop(), c.body.expectedVersion]), [['confirm', 3], ['arrive', 4]]);
  assert.notEqual(calls[0].key, calls[1].key);
});

test('no figure of the drawing reaches a page as a fact: every title, line, tab, button, step, note, hint and paper heading of every desk', async () => {
  const { SPEC } = await app('src/drawn/spec.ts');
  const { buttonsOf, tabsOf } = await app('src/drawn/buttons.ts');
  const { pageSub, shortLabel } = await app('src/drawn/words.ts');
  // Figures that belong to the words themselves: paper sizes, codes of a form, a scale, an age, an example said to be one.
  const real = (x) => x.replace(/\bA[45]\b|80 mm|(P|DOC-M)\d+(-\d+)?/g, '');
  const bad = [], look = (at, x) => { if (/\d/.test(real(x ?? ''))) bad.push(`${at}: ${x}`); };
  let screens = 0, tabs = 0;
  for (const [k, s] of Object.entries(SPEC.screens)) {
    const [desk, id] = k.split(':'); screens += 1;
    look(`${k} title`, s.title); look(`${k} sub`, pageSub(s.sub ?? ''));
    for (const t of tabsOf(desk, id, s)) { tabs += 1; look(`${k} tab`, t); assert.ok(t.split('|').every(Boolean), `${k}: empty tab`); }
    for (const step of s.steps) look(`${k} step`, step.split('|').map((x) => x.replace(/^\d+\.\s*/, '')).join('|'));
    for (const of of ['page', 'record']) for (const b of buttonsOf(desk, id, s, of)) {
      if (b.target.kind === 'filter') continue;
      look(`${k} button`, shortLabel(b.label));
      if (b.target.kind !== 'form' || b.target.wire.fields) continue;
      // Drawn choices are offered only when the form has no list of its own.
      for (const f of b.drawn?.form?.fields ?? []) for (const o of f.o ?? []) look(`${k} ${b.key} choice`, o);
    }
  }
  assert.deepEqual([...new Set(bad)], []);
  assert.ok(screens > 1000 && tabs > 100, `${screens} screens, ${tabs} tabs`);
  assert.deepEqual(tabsOf('ward_nurse', 'w-medication-round', SPEC.screens['ward_nurse:w-medication-round']).map((x) => x.split('|')[0]).sort(), ['All', 'Drips', 'Injections', 'Pills']);
});

test('a button wired at a desk whose drawing lacks it still has its French name', async () => {
  const { SPEC } = await app('src/drawn/spec.ts'); const { buttonsOf } = await app('src/drawn/buttons.ts');
  const drawn = new Set(Object.values(SPEC.screens).flatMap((s) => [...s.buttons, ...s.rowButtons]).filter((b) => b.label.includes('|')).map((b) => b.label.split('|')[0]));
  const bad = [];
  for (const [k, s] of Object.entries(SPEC.screens)) for (const of of ['page', 'record']) for (const b of buttonsOf(...k.split(':'), s, of)) if (!b.drawn && !b.label.includes('|') && drawn.has(b.key)) bad.push(`${k}: ${b.key}`);
  assert.deepEqual(bad, []);
});
