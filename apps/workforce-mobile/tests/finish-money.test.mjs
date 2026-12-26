/** The papers of the cash desk that the hospital numbers itself, and the buttons that lead to where a thing is really done. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/money.ts');
const { forgetMoney } = await app('src/drawn/wire/money/kit.ts');
const { printer } = await app('src/drawn/wire/money/print.ts');
const { shownButtons } = await app('src/drawn/access.ts');
const { buttonsOf } = await app('src/drawn/buttons.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const { fitsButton, shortest, shortLabel } = await app('src/drawn/words.ts');
const { hospitalToday, typedDate } = await app('src/drawn/wire/util.ts');
const { jobOf } = await app('src/medicuria/jobs.ts');

const B = 'operations/operations/M19/billing', [SHIFT, PAY, DEP, ACC, INV] = [1, 2, 3, 4, 5].map((x) => `c000000${x}-0000-4000-8000-000000000001`);
const desk = ctx('cashier'), money = { [`GET ${B}/config/currencies`]: [{ code: 'XAF', minor_digits: 0, status: 'ACTIVE' }] };
const copy = (x = {}) => ({ copyNo: 1, duplicate: false, official: true, html: '<p>paper</p>', ...x });
const sent = (calls) => calls.filter((c) => c.method === 'POST');
const at = (p) => `${B}/print/${p}`;
const row = (raw, id = SHIFT) => ({ id, title: 'Test Person', raw });
const go = (w, values, r, key = KEY, d = desk) => w.submit({ values, row: r, key, ctx: d });
let printed;
beforeEach(() => { forgetMoney(); printed = []; printer.print = async (h) => { printed.push(h); }; });
const till = SCREENS['w-my-shift'].rowActions, receipts = SCREENS['w-receipts-refunds'];

test('a till paper is the hospital’s own numbered copy, printed exactly as it came', async () => {
  for (const [label, p] of [['Denomination count sheet', `billetage/${SHIFT}`], ['Bank or mobile money deposit slip', `deposit-slips/${SHIFT}`]]) {
    const calls = hospital({ [`POST ${at(p)}`]: copy() }); printed = [];
    const r = await go(till[label], {}, row({ status: 'CLOSED' }));
    assert.deepEqual(sent(calls).map((c) => [c.path, c.body, c.key]), [[at(p), { locale: 'en' }, KEY]]);
    assert.deepEqual(printed, ['<p>paper</p>']);
    assert.equal(r.message, 'Copy 1 opened for printing.|Exemplaire 1 ouvert pour l’impression.');
  }
  assert.equal(till['Denomination count sheet'].when(row({ status: 'CLOSED' })), false);
  assert.equal(till['Bank or mobile money deposit slip'].when(row({ status: 'OPEN' })), false);
});
test('a further copy and a copy without an approved model say so', async () => {
  hospital({ [`POST ${at(`receipts/${PAY}`)}`]: copy({ copyNo: 2, duplicate: true, official: false }) });
  const r = await go(receipts.rowActions['Print receipt'], {}, row({ paymentId: PAY, status: 'CONFIRMED' }, PAY));
  assert.match(r.message, /^Copy 2 opened for printing · marked as a duplicate · not official.*\|Exemplaire 2 .*duplicata · non officiel/);
});
test('when the printer fails the entry keeps its key, so the same copy is printed and no other is counted', async () => {
  const calls = hospital({ [`POST ${at(`receipts/${PAY}`)}`]: copy() }), w = receipts.rowActions['Print receipt'], r = row({ paymentId: PAY, status: 'CONFIRMED' }, PAY);
  printer.print = async () => { throw new Error('no printer'); };
  await assert.rejects(go(w, {}, r), (e) => e.status === 0);
  printer.print = async (h) => { printed.push(h); };
  await go(w, {}, r);
  assert.deepEqual(sent(calls).map((c) => c.key), [KEY, KEY]);
  assert.equal(printed.length, 1);
});
test('the cash book asks for one day, and the same entry sent again names the same hours', async () => {
  const calls = hospital({ [`POST ${at('cash-book')}`]: copy() }), w = till['Cash book'];
  await go(w, { 0: '01/12/2026' });
  const { from, until } = sent(calls)[0].body;
  assert.equal(Date.parse(until) - Date.parse(from), 86_400_000);
  const today = { 0: typedDate(hospitalToday()) };
  await go(w, today, null, 'k-2'); await new Promise((ok) => setTimeout(ok, 5)); await go(w, today, null, 'k-2');
  assert.deepEqual(sent(calls)[1].body, sent(calls)[2].body);
  assert.ok(Date.parse(sent(calls)[1].body.until) <= Date.now());
  assert.equal(w.check({ 0: '01/01/2099' }).length, 1);
  assert.deepEqual(w.check(today), []);
});
test('a receipt is chosen from the list and printed again; an advance has its own receipt', async () => {
  const calls = hospital({
    ...money, [`GET ${B}/refunds`]: [], [`GET ${B}/deposit-refunds`]: [],
    [`GET ${B}/payments`]: [{ paymentId: PAY, status: 'CONFIRMED', receiptNumber: 7, patientName: 'Test Person', amountMinor: 500, currency: 'XAF', createdAt: '2026-12-01T08:00:00Z' }, { paymentId: INV, status: 'FAILED', patientName: 'Test Person', amountMinor: 9, currency: 'XAF', createdAt: '2026-12-01T08:00:00Z' }],
    [`GET ${B}/deposits`]: { items: [{ depositId: DEP, receiptNumber: 3, patientName: 'Test Person', amountMinor: 900, availableMinor: 900, currency: 'XAF', issuedAt: '2026-12-02T08:00:00Z' }] },
    [`POST ${at(`receipts/${PAY}`)}`]: copy({ copyNo: 2, duplicate: true }), [`POST ${at(`deposits/${DEP}`)}`]: copy(),
  });
  const w = receipts.actions['Reprint a receipt'], options = await w.fields[0].options(desk, null);
  assert.deepEqual(options, [{ value: DEP, label: 'DEP-3 · Test Person · 900 FCFA' }, { value: PAY, label: 'RC-7 · Test Person · 500 FCFA' }]);
  await go(w, { 0: PAY }, null); await go(w, { 0: DEP }, null, 'k-3');
  assert.deepEqual(sent(calls).map((c) => c.path), [at(`receipts/${PAY}`), at(`deposits/${DEP}`)]);
});
test('an exit pass is numbered only for an account the hospital calls settled', async () => {
  const w = receipts.rowActions['Print exit pass|Imprimer le quitus'], r = row({ paymentId: PAY, invoiceId: INV, status: 'CONFIRMED' }, PAY);
  const routes = { ...money, [`GET ${B}/invoices/${INV}`]: { accountId: ACC }, [`POST ${at(`exit-passes/${ACC}`)}`]: copy() };
  let calls = hospital({ ...routes, [`GET ${B}/accounts/${ACC}/clearance`]: { cleared: false, outstandingMinor: 400, currency: 'XAF' } });
  await assert.rejects(go(w, {}, r), /Still to pay: 400 FCFA/);
  assert.equal(sent(calls).length, 0);
  calls = hospital({ ...routes, [`GET ${B}/accounts/${ACC}/clearance`]: { cleared: true, currency: 'XAF' } });
  await go(w, {}, r);
  assert.equal(sent(calls)[0].path, at(`exit-passes/${ACC}`));
  assert.equal(printed.length, 1);
});
test('a missing model is said in words, in the language of the person', async () => {
  hospital({ [`POST ${at('cash-book')}`]: [422, { error: 'print_template_not_configured:DOC-M19-20:fr' }] });
  await assert.rejects(go(till['Cash book'], { 0: '01/12/2026' }, null, KEY, ctx('cashier', 'fr')), /pas encore approuvé le modèle/);
  assert.equal(printed.length, 0);
});
test('billing prints a proforma of an account; insurers are named as the accounts name them', async () => {
  const calls = hospital({
    ...money, [`GET ${B}/worklists/patient-debt`]: { items: [{ accountId: ACC, patientName: 'Test Person', netPayableMinor: 700, currency: 'XAF' }] }, [`POST ${at(`proformas/${ACC}`)}`]: copy(),
    [`GET ${B}/ledger/subledger`]: { currency: 'XAF', items: [{ payerRef: 'Insurer A', settledMinor: 100 }, { payerRef: 'Insurer B', settledMinor: 0 }] }, [`POST ${at('remittances')}`]: copy(),
  });
  const p = SCREENS['w-price-list'].rowActions['Proforma estimate'];
  assert.deepEqual(await p.fields[0].options(desk, null), [{ value: ACC, label: 'Test Person · 700 FCFA' }]);
  await go(p, { 0: ACC }, null);
  const m = SCREENS['w-claims-and-shift-report'].rowActions['Insurer remittance'];
  assert.deepEqual(await m.fields[0].options(desk, null), [{ value: 'Insurer A', label: 'Insurer A · 100 FCFA' }]);
  await go(m, { 0: 'Insurer A' }, null, 'k-4');
  assert.deepEqual(sent(calls).map((c) => [c.path, c.body]), [[at(`proformas/${ACC}`), { locale: 'en' }], [at('remittances'), { locale: 'en', payerRef: 'Insurer A' }]]);
});
test('each job sees the papers its rights allow, and no others', () => {
  const see = (job, d, screen, of, held = jobOf(job).rights) => shownButtons(d, screen, SPEC.screens[`${d}:${screen}`], of, { desk: d, role: null, held }).map((b) => b.key);
  const has = (list, ...k) => { for (const x of k) assert.ok(list.includes(x), x); };
  has(see('jobcashier', 'cashier', 'w-my-shift', 'record'), 'Cash book', 'Denomination count sheet', 'Bank or mobile money deposit slip');
  has(see('jobcashier', 'cashier', 'w-receipts-refunds', 'page'), 'Reprint a receipt');
  has(see('jobcashier', 'cashier', 'w-my-shifts', 'record'), 'Cash book', 'Cashier shift report', 'Ask to swap');
  has(see('jobbillingandinsuranceofficer', 'billing', 'w-price-list', 'page'), 'Preview quotation');
  has(see('jobbillingandinsuranceofficer', 'insurance', 'w-claims-and-shift-report', 'record'), 'Insurer remittance', 'Prior authorization request');
  has(see('jobcashier', 'cashier', 'w-price-list', 'record'), 'Price list', 'Ask to change a price');
  assert.ok(!see('jobcashier', 'cashier', 'w-price-list', 'page').includes('Preview quotation'));
  // The finance manager prints the books since 25 December (m19:print, job_roles_added_rights_v2.sql); the same job without that right does not.
  has(see('jobfinancemanager', 'finance', 'w-receipts-refunds', 'record'), 'Print receipt');
  const noPrint = jobOf('jobfinancemanager').rights.filter((r) => r !== 'm19:print');
  assert.ok(!see('jobfinancemanager', 'finance', 'w-receipts-refunds', 'record', noPrint).includes('Print receipt'));
  has(see('jobfinancemanager', 'finance', 'w-receipts-refunds', 'record'), 'Payment receipt');
});
test('every button here names its rights, speaks French and stays short', () => {
  const wrong = [];
  for (const [k, w] of Object.entries(SCREENS)) for (const map of [w.actions, w.rowActions]) for (const [l, a] of Object.entries(map ?? {})) {
    if (a.kind === 'missing' ? !/^[^|]+\|[^|]+$/.test(a.why) : !a.needs?.length) wrong.push(`${k} ${l}`);
    for (const t of [a.note, a.title, a.submitLabel]) if (t && !t.includes('|')) wrong.push(`${k} ${l} "${t}"`);
  }
  for (const [k, s] of Object.entries(SPEC.screens)) {
    const d = k.split(':')[0], id = k.slice(d.length + 1);
    if (!['cashier', 'billing', 'finance', 'insurance'].includes(d)) continue;
    for (const of of ['page', 'record']) {
      const list = buttonsOf(d, id, s, of).filter((b) => !['filter', 'missing'].includes(b.target.kind)), groups = of === 'page' ? [list] : [list.filter((b) => b.target.kind !== 'doc'), list.filter((b) => b.target.kind === 'doc')];
      for (const g of groups) for (const [i, lang] of ['en', 'fr'].entries()) {
        const words = shortest(g.map((b) => ({ label: shortLabel(b.label).split('|')[i] ?? shortLabel(b.label), print: b.target.kind === 'doc', danger: !!b.drawn?.danger })), lang);
        words.forEach((x, n) => { if (!fitsButton(x)) wrong.push(`${k} "${x}"`); if (words.indexOf(x) !== n) wrong.push(`${k} two "${x}"`); });
      }
    }
  }
  assert.deepEqual(wrong, []);
});
test('the camera reads the QR code of a paper and asks for the same check as the typed number', async () => {
  const w = SCREENS['w-check-a-document'].actions, asked = async (work) => { const calls = hospital({}); await work().catch(() => {}); return calls.map((c) => [c.method, c.path, c.query]); };
  assert.equal(w['Use camera or QR picture'].fields[0].ty, 'scan');
  const scanned = await asked(() => go(w['Use camera or QR picture'], ['https://hospital.test/verify?doc=RC-1024&sig=ab%2B1']));
  assert.ok(scanned.length > 0 && scanned.some(([, , q]) => q.doc === 'RC-1024' && q.sig === 'ab+1'), JSON.stringify(scanned));
  assert.deepEqual(scanned, await asked(() => go(w.Check, ['RC-1024', 'ab+1'])));
});
