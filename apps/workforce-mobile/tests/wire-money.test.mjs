import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/money.ts');
const { forgetMoney, minorOf } = await app('src/drawn/wire/money/kit.ts');
const { stepKey } = await app('src/drawn/wire/util.ts');
const { SPEC } = await app('src/drawn/spec.ts');
beforeEach(() => forgetMoney());

const B = 'operations/operations/M19/billing', I = 'insurance/insurance', NAMES = 'GET clinical/clinical/patients/names', FIND = 'POST clinical/clinical/patients/search';
const [P1, INV, ACC, SHIFT, PAY, OTHER] = [1, 2, 3, 4, 5, 6].map((n) => `a000000${n}-0000-4000-8000-000000000001`);
const desk = ctx('cashier');
/* Field names as the Java services give them (BillingConfigService: snake_case; the rest: camelCase). */
const base = {
  [`GET ${B}/config/currencies`]: [{ code: 'XAF', minor_digits: 0, status: 'ACTIVE' }],
  [`GET ${B}/config/tender-types`]: [{ code: 'CASH', kind: 'CASH', requires_gateway: false, status: 'ACTIVE' }, { code: 'MTN_MOMO', kind: 'MOBILE_MONEY', requires_gateway: false, status: 'ACTIVE' }],
  [NAMES]: { items: [{ patientId: P1, legalName: 'Test Person', dateOfBirth: '1990-02-01', administrativeSex: 'female' }] },
  [FIND]: { items: [{ patientId: P1, identityStatus: 'VERIFIED' }] },
};
const bill = (x) => ({ rowId: `row-${x?.invoiceId ?? 'new'}`, billState: 'ISSUED', invoiceId: INV, accountId: ACC, patientRef: P1, patientName: 'Test Person', invoiceNumber: '310', currency: 'XAF', totalMinor: 20000, patientDueMinor: 15000, emergency: false, categories: [{ category: 'LAB_TEST', amountMinor: 15000 }], ...x });
const receipt = { receiptNumber: '1024', paymentId: PAY, invoiceId: INV, invoiceNumber: '310', amountMinor: 15000, currency: 'XAF', tenderCode: 'CASH', receivedMinor: 20000, changeMinor: 5000, balanceAfterMinor: 0 };
const cash = { ...base, [`GET ${B}/worklists/unpaid`]: { total: 1, emergencyTotal: 0, items: [bill()] }, [`POST ${B}/payments`]: { paymentId: PAY, status: 'CONFIRMED' }, [`GET ${B}/payments/${PAY}/receipt`]: receipt };
const sent = (calls) => calls.filter((c) => c.method !== 'GET' && !c.path.endsWith('/search'));
const status = (n) => (e) => e.status === n;
const go = (w, values, row, d = desk, key = KEY) => w.submit({ values, row, key, ctx: d });
const first = async (screen, routes, d = desk) => { hospital(routes); return (await SCREENS[screen].list.load(d))[0]; };
const path = (p) => `${B}/${p}`;

test('whole francs stay whole: grouped digits are thousands, and decimals come only from the hospital', () => {
  for (const t of ['25000', '25 000', '25,000', '25.000', '25\u202f000']) assert.equal(minorOf(t, 0), 25000, t);
  assert.equal(minorOf('12.5', 0), null);
  assert.equal(minorOf('12.5', 2), 1250);
  assert.equal(minorOf('-5', 0), null);
});
test('bills to pay: name, balance as the hospital gives it, and the tabs', async () => {
  const r = await first('w-cash-queue', cash);
  assert.equal(r.title, 'Test Person');
  assert.match(r.sub, /15,000 FCFA · INV-310/);
  assert.deepEqual(r.tags, ['Laboratory']);
});
test('cash payment: balance paid, cash received told, change and receipt from the service; the same key and business key again', async () => {
  const w = SCREENS['w-take-payment'].rowActions['Take payment'], row = await first('w-take-payment', cash), calls = hospital(cash);
  const r = await go(w, { 0: 'CASH', 1: '20 000' }, row);
  await go(w, { 0: 'CASH', 1: '20 000' }, row);
  const [one, two] = sent(calls);
  assert.equal(one.path, path('payments'));
  assert.deepEqual(one.body, { invoiceId: INV, tenderCode: 'CASH', amountMinor: 15000, businessKey: `phone-${KEY}`, receivedMinor: 20000 });
  assert.equal(one.key, KEY);
  assert.deepEqual(two, one);
  assert.match(r.message, /RC-1024.*Change to give 5,000 FCFA/);
});
test('mobile money: needs its number, never more than the balance, and is not called paid before the operator says so', async () => {
  const w = SCREENS.invoice.rowActions['Take payment'], row = await first('invoice', cash);
  let calls = hospital(cash);
  await assert.rejects(go(w, { 0: 'MTN_MOMO', 1: '15000' }, row), status(422));
  await assert.rejects(go(w, { 0: 'MTN_MOMO', 1: '15001', 2: 'TX123456' }, row), status(422));
  assert.equal(sent(calls).length, 0);
  calls = hospital({ ...cash, [`POST ${B}/payments`]: { paymentId: PAY, status: 'UNKNOWN_PENDING_LOOKUP' } });
  assert.match((await go(w, { 0: 'MTN_MOMO', 1: '15000', 2: 'TX123456' }, row)).message, /Not confirmed yet/);
  assert.equal(sent(calls)[0].body.externalRef, 'TX123456');
  assert.ok(!('receivedMinor' in sent(calls)[0].body));
  hospital({ ...cash, [`POST ${B}/payments`]: { paymentId: PAY, status: 'FAILED' } });
  await assert.rejects(go(w, { 0: 'MTN_MOMO', 1: '15000', 2: 'TX123456' }, row), status(422));
});
test('a bill not issued yet is issued once, then paid; a refused payment tried again pays the same invoice', async () => {
  const routes = { ...cash, [`GET ${B}/worklists/unpaid`]: { items: [bill({ rowId: 'to-issue', billState: 'TO_ISSUE', invoiceId: null, invoiceNumber: null })] }, [`POST ${B}/accounts/${ACC}/payable-invoice`]: { invoiceId: INV, invoiceNumber: '311', totalMinor: 15000 }, [`POST ${B}/payments`]: [409, { error: 'open_shift_required' }] };
  const w = SCREENS.invoice.rowActions['Take payment'], row = await first('invoice', routes), calls = hospital(routes);
  await assert.rejects(go(w, { 0: 'CASH', 1: '15000' }, row), (e) => e.status === 422 && /Open your shift first/.test(e.message));
  await assert.rejects(go(w, { 0: 'CASH', 1: '15000' }, row, desk, stepKey(KEY, 9)), status(422));
  assert.deepEqual(sent(calls).map((c) => c.path), [path(`accounts/${ACC}/payable-invoice`), path('payments'), path('payments')]);
  assert.deepEqual(sent(calls)[0].body, { expectedMinor: 15000 });
  assert.equal(sent(calls)[0].key, stepKey(KEY, 1));
});
test('an account billed and settled before is billed again for its new charges, never on the old invoice', async () => {
  const open = (due) => ({ items: [bill({ rowId: 'again', billState: 'TO_ISSUE', invoiceId: null, invoiceNumber: null, patientDueMinor: due })] });
  const routes = { ...cash, [`GET ${B}/worklists/unpaid`]: open(15000), [`POST ${B}/accounts/${ACC}/payable-invoice`]: { invoiceId: INV } };
  const w = SCREENS.invoice.rowActions['Take payment'];
  let row = await first('invoice', routes);
  await go(w, { 0: 'CASH', 1: '15000' }, row);
  routes[`GET ${B}/worklists/unpaid`] = open(4000); routes[`POST ${B}/accounts/${ACC}/payable-invoice`] = { invoiceId: OTHER };
  row = await first('invoice', routes);
  const calls = hospital(routes);
  await go(w, { 0: 'CASH', 1: '4000' }, row, desk, stepKey(KEY, 8));
  assert.equal(sent(calls).find((c) => c.path.endsWith('/payments')).body.invoiceId, OTHER);
});
test('a payment whose answer is lost is thrown on; a receipt that cannot be read is not a failed payment', async () => {
  const w = SCREENS.invoice.rowActions['Take payment'], row = await first('invoice', cash);
  hospital({ ...cash, [`POST ${B}/payments`]: 'no answer' });
  await assert.rejects(go(w, { 0: 'CASH', 1: '15000' }, row), status(0));
  hospital({ ...cash, [`GET ${B}/payments/${PAY}/receipt`]: [500, {}] });
  assert.match((await go(w, { 0: 'CASH', 1: '15000' }, row)).message, /Payment recorded/);
});
test('without the hospital’s own currency list nothing is sent', async () => {
  const w = SCREENS.invoice.rowActions['Take payment'], row = await first('invoice', cash);
  forgetMoney();
  const calls = hospital({ ...cash, [`GET ${B}/config/currencies`]: [] });
  await assert.rejects(go(w, { 0: 'CASH', 1: '15000' }, row));
  assert.equal(sent(calls).length, 0);
});
test('part payment and paying later', async () => {
  const row = await first('w-take-payment', cash), routes = { ...cash, [`POST ${B}/accounts/${ACC}/coverages`]: { status: 'REQUESTED' } }, calls = hospital(routes);
  await assert.rejects(go(SCREENS['w-take-payment'].rowActions['Part payment'], { 0: 'CASH', 1: '15000' }, row), status(422));
  await go(SCREENS['w-take-payment'].rowActions['Part payment'], { 0: 'CASH', 1: '5000' }, row);
  await go(SCREENS.invoice.rowActions['Defer payment'], { 0: 'Paid at month end', 1: '31/12/2026' }, row);
  assert.equal(sent(calls)[0].body.amountMinor, 5000);
  assert.deepEqual(sent(calls)[1].body, { kind: 'CREDIT', limitMinor: 15000, basisRef: 'Paid at month end', validUntil: '2026-12-31T22:59:00.000Z' });
});
const shift = { shiftId: SHIFT, shiftNumber: 'CS-12', currency: 'XAF', openingFloatMinor: 10000, status: 'OPEN', openedAt: '2026-12-24T07:00:00Z', expectedCashMinor: 25000, version: 3, mine: true, canClose: true, takenByTender: [{ tenderCode: 'CASH', amountMinor: 15000 }], receiptsCount: 1 };
test('my shift: only mine; open with a zero float; count and close, a difference must be explained', async () => {
  const routes = { ...base, [`GET ${B}/shifts`]: [shift, { ...shift, shiftId: OTHER, mine: false }], [`POST ${B}/shifts`]: { shiftId: SHIFT }, [`POST ${B}/shifts/${SHIFT}/close`]: (c) => (c.body.varianceReason ? { varianceMinor: -500 } : [409, { error: 'variance_reason_required' }]) };
  const calls = hospital(routes), list = await SCREENS['w-my-shift'].list.load(desk);
  assert.equal(list.length, 1);
  await go(SCREENS['w-my-shift'].actions['Open shift'], { 0: '0', 1: 'yes' }, null);
  const close = SCREENS['w-my-shift'].rowActions['Cash up and close'];
  await assert.rejects(go(close, { 0: '24500' }, list[0]), (e) => /Explain the difference/.test(e.message));
  const r = await go(close, { 0: '24500', 1: 'Coin missing' }, list[0]);
  assert.deepEqual(sent(calls)[0].body, { currency: 'XAF', openingFloatMinor: 0 });
  assert.deepEqual(sent(calls)[2].body, { countedCashMinor: 24500, varianceReason: 'Coin missing', expectedVersion: 3 });
  assert.match(r.message, /-500 FCFA/);
});
test('direct payment: one known patient, kept as an advance; nobody or several is refused before money is recorded', async () => {
  const w = SCREENS['w-direct-payment'].actions['Take a direct payment'], v = { 0: 'Test Person', 1: 'Pharmacy', 2: '3000', 3: 'CASH' };
  const routes = { ...base, [`POST ${B}/payments/manual`]: { accountId: ACC, deposit: { receiptNumber: '7' } } }, calls = hospital(routes);
  assert.match((await go(w, v, null)).message, /DEP-7/);
  assert.deepEqual(sent(calls)[0].body, { patientRef: P1, currency: 'XAF', amountMinor: 3000, tenderCode: 'CASH', description: 'Pharmacy', receivedMinor: 3000, businessKey: `phone-${KEY}` });
  const none = hospital({ ...routes, [FIND]: { items: [] } });
  await assert.rejects(go(w, v, null), status(422));
  assert.equal(sent(none).length, 0);
});
test('refunds: asked from a payment, never above it; paid out only when approved; a receipt is never cancelled', async () => {
  const refund = { refundId: OTHER, paymentId: PAY, invoiceId: INV, amountMinor: 5000, currency: 'XAF', reason: 'Test not done', status: 'APPROVED', version: 2 };
  const pay = { paymentId: PAY, invoiceId: INV, tenderCode: 'CASH', amountMinor: 15000, currency: 'XAF', status: 'CONFIRMED', receiptNumber: '1024', patientRef: P1, patientName: 'Test Person', categories: [] };
  const routes = { ...base, [`GET ${B}/payments`]: [pay], [`GET ${B}/refunds`]: [], [`POST ${B}/payments/${PAY}/refunds`]: { status: 'REQUESTED' }, [`POST ${B}/refunds/${OTHER}/settle`]: { status: 'SETTLED' } };
  const page = SCREENS['w-receipts-refunds'], row = await first('w-receipts-refunds', routes), calls = hospital(routes);
  await assert.rejects(go(page.rowActions['Ask for a refund'], { 0: '16000', 1: 'x', 2: 'Yes' }, row), status(422));
  await go(page.rowActions['Ask for a refund'], { 0: '5000', 1: 'Test not done', 2: 'Yes' }, row);
  assert.deepEqual(sent(calls)[0].body, { amountMinor: 5000, reason: 'Test not done', correctBill: true });
  assert.equal(page.rowActions['Cancel receipt'].kind, 'missing');
  const due = await first('w-refunds', { ...routes, [`GET ${B}/refunds`]: [refund] }), again = hospital(routes);
  assert.ok(SCREENS['w-refunds'].rowActions['Pay the refund'].when(due));
  await go(SCREENS['w-refunds'].rowActions['Pay the refund'], { 0: 'Test Person' }, due);
  assert.deepEqual(sent(again)[0].body, { settlementRef: 'Test Person' });
});
test('check a document: genuine, unknown and altered papers', async () => {
  const w = SCREENS['w-check-a-document'].actions.Check;
  const calls = hospital({ ...base, [`GET ${B}/verify`]: { status: 'VALID', amountMinor: 15000, currency: 'XAF', patientName: 'Test Person' } });
  assert.match((await go(w, { 0: 'https://h.test/verify?doc=RC-1024&sig=abcdef0123456789' }, null)).message, /Genuine/);
  assert.deepEqual(calls.find((c) => c.path.endsWith('/verify')).query, { doc: 'RC-1024', sig: 'abcdef0123456789' });
  for (const st of ['NOT_FOUND', 'MISMATCH']) { hospital({ ...base, [`GET ${B}/verify`]: { status: st } }); await assert.rejects(go(w, { 0: 'RC-9' }, null), status(422)); }
});
test('billing: charge from the price list, reversal, dispute, issue', async () => {
  const item = { priceId: OTHER, chargeCode: 'LAB_FBC', description: 'Full blood count', group: 'LABORATORY', currency: 'XAF', unitPriceMinor: 5000, status: 'ACTIVE' };
  const inv = { invoiceId: INV, accountId: ACC, patientRef: P1, status: 'DRAFT', currency: 'XAF', totalMinor: 15000, version: 4 };
  const routes = { ...base, [`GET ${B}/price-list`]: { items: [item], total: 1 }, [`POST ${B}/charges`]: { chargeId: OTHER }, [`POST ${B}/charges/${OTHER}/reverse`]: { status: 'REQUESTED' }, [`GET ${B}/invoices`]: [inv], [`POST ${B}/invoices/${INV}/issue`]: { invoiceNumber: '312' }, [`POST ${B}/config/tariff-prices`]: {} };
  const d = ctx('billing'), row = await first('w-invoices', routes, d), price = await first('w-price-list', routes, d), calls = hospital(routes);
  assert.equal(row.title, 'Test Person');
  await go(SCREENS['w-charges'].actions['Add a charge'], { 0: ACC, 1: 'full blood count', 2: '2' }, null, d);
  assert.match((await go(SCREENS['w-charges'].actions['Reverse a charge'], { 0: OTHER, 1: 'Twice' }, null, d)).message, /Another person/);
  await go(SCREENS['w-invoices'].rowActions['Issue invoice|Émettre la facture'], {}, row, d);
  await go(SCREENS['w-price-list'].rowActions['Ask to change a price'], { 0: '6000', 1: 'New tariff' }, price, d);
  await go(SCREENS['w-price-list'].rowActions['Ask to change a price'], { 0: '6000', 1: 'New tariff' }, price, d);
  const s = sent(calls);
  assert.deepEqual(s[0].body, { accountId: ACC, chargeCode: 'LAB_FBC', quantity: 2, sourceKind: 'LAB_TEST', sourceRef: `PHONE-${KEY}` });
  assert.deepEqual(s[2].body, { expectedVersion: 4 });
  assert.equal(s[3].body.unitPriceMinor, 6000);
  assert.deepEqual(s[4], s[3]);
});
test('billing: more than fifty charges are all listed, and counted from the hospital’s own total', async () => {
  const many = (c) => ({ total: 240, items: Array.from({ length: Math.min(240, Number(c.query.limit ?? 50)) }, (_, i) => ({ chargeId: `c${i}`, accountId: ACC, patientRef: P1, description: 'Test', quantity: 1, currency: 'XAF', amountMinor: 100, status: 'POSTED' })) });
  const routes = { ...base, [`GET ${B}/worklists/uninvoiced`]: many }, d = ctx('billing');
  hospital(routes);
  assert.equal((await SCREENS['w-charges'].list.load(d)).length, 200);
  assert.equal((await HOME.billing(d)).find((x) => x.screen === 'w-charges').count, 240);
});
test('decisions: each request goes to its own service step; my own request is not mine to approve; a list I may not read is left out', async () => {
  const discount = { chargeId: OTHER, patientRef: P1, description: 'Ultrasound', currency: 'XAF', discountRequestedMinor: 2000, discountRequestBasis: 'Staff', version: 5, requestedByMe: false, capturedByMe: false };
  const cover = { coverageId: SHIFT, patientRef: P1, kind: 'CREDIT', limitMinor: 9000, currency: 'XAF', basisRef: 'Later', version: 1, requestedByMe: true };
  const routes = { ...base, [`GET ${B}/worklists/discount-requests`]: [discount], [`GET ${B}/worklists/coverage-requests`]: [cover], [`GET ${B}/worklists/correction-requests`]: [], [`GET ${B}/refunds`]: [], [`GET ${B}/deposit-refunds`]: [403, {}], [`GET ${B}/worklists/cancellation-requests`]: [], [`GET ${B}/expenses`]: [403, {}], [`POST ${B}/charges/${OTHER}/discount/decision`]: {} };
  const d = ctx('director'), calls = hospital(routes), [a, b] = await SCREENS['w-director-approvals'].list.load(d), acts = SCREENS['w-director-approvals'].rowActions;
  assert.equal(acts.Approve.when(b), false);
  assert.equal(acts.Approve.check({ 0: 'No' }).length, 1);
  await go(acts.Approve, { 0: 'Yes' }, a, d);
  await go(acts.Refuse, { 0: 'Too much' }, a, d);
  assert.deepEqual(sent(calls).map((c) => c.body), [{ decision: 'APPROVE', expectedVersion: 5 }, { decision: 'REJECT', note: 'Too much', expectedVersion: 5 }]);
});
test('finance: a balanced entry, a supplier bill, a reconciliation and a closed month', async () => {
  const routes = { ...base, [`POST ${B}/ledger/journals`]: {}, [`POST ${B}/expenses`]: {}, [`POST ${B}/reconciliations`]: {}, [`POST ${B}/ledger/periods`]: {} }, calls = hospital(routes), d = ctx('finance');
  const journal = SCREENS['w-ledger-entries'].actions['New journal entry'];
  assert.equal(journal.check({ 1: '571', 2: '571', 3: '10', 4: '20' }).length, 2);
  assert.equal(journal.check({ 1: '571', 2: '521', 3: '25.000', 4: '25000' }).length, 0);
  assert.equal(journal.check({ 1: '571', 2: '521', 3: '25.000', 4: '25' }).length, 1);
  await go(journal, { 0: 'Bank fee', 1: '631', 2: '521', 3: '2000', 4: '2000' }, null, d);
  await go(SCREENS['w-expenses'].actions['New bill'], { 0: 'Supplier', 1: 'F-9', 2: '602', 3: 'Paper', 4: '10000', 5: '1925', 6: '01/12/2026', 7: '31/12/2026' }, null, d);
  await go(SCREENS['w-bank-reconciliation'].actions['New reconciliation'], { 0: '521', 1: '30/11/2026', 2: '0' }, null, d);
  await go(SCREENS['w-months'].actions['Ask to close a month'], { 0: '11/2026', 1: 'Yes' }, null, d);
  const s = sent(calls).map((c) => c.body);
  assert.deepEqual(s[0], { label: 'Bank fee', currency: 'XAF', lines: [{ accountCode: '631', debitMinor: 2000 }, { accountCode: '521', creditMinor: 2000 }] });
  assert.deepEqual(s[1], { vendorName: 'Supplier', billNumber: 'F-9', categoryCode: '602', description: 'Paper', billDate: '2026-12-01T11:00:00.000Z', dueDate: '2026-12-31T11:00:00.000Z', netMinor: 10000, taxMinor: 1925, vatMode: 'CUSTOM', currency: 'XAF' });
  assert.deepEqual(s[2], { accountCode: '521', periodLabel: '2026-11-30', statementEndingMinor: 0 });
  assert.deepEqual(s[3], { period: '2026-11' });
});
const kase = (x) => ({ id: OTHER, screen: 'eligibility', status: 'NEW', fields: { f0: 'Test Person', f1: 'Payer A', f2: 'P-1' }, patient_ref: P1, version: 1, created_at: '2026-12-20T08:00:00Z', ...x });
test('insurance: a cover check and its answer; the service says whether the cover can be used', async () => {
  const d = ctx('insurance'), routes = { ...base, [`GET ${I}/registers/eligibility`]: [kase()], [`GET ${I}/registers/preauth`]: [], [`POST ${I}/registers/cases`]: [201, {}], [`POST ${I}/registers/cases/${OTHER}/step`]: { status: 'OK', coverage: 'PAYER_NOT_ACTIVE' } };
  const row = await first('w-cover-checks', routes, d), calls = hospital(routes);
  await go(SCREENS['w-cover-checks'].actions['New cover check'], { 0: 'Test Person', 1: 'Payer A', 2: 'P-1', 3: '01/01/2026', 4: '31/12/2026', 5: 'Test Person' }, null, d);
  const r = await go(SCREENS['w-cover-checks'].rowActions['Record cover'], { 0: 'Covered', 1: '80', 2: 'Agent' }, row, d);
  const s = sent(calls);
  assert.equal(s[0].body.screen, 'eligibility');
  assert.deepEqual([s[0].body.patientRef, s[0].body.fields.f1, s[0].body.fields.f4, s[0].body.fields.f5], [P1, 'Payer A', '2026-01-01', '2026-12-31']);
  assert.deepEqual(s[1].body, { expectedVersion: 1, step: 'a0', note: 'Insurer pays 80 % · Confirmed by Agent' });
  assert.match(r.message, /not active yet/);
});
test('insurance: a claim is checked, approved, marked as sent once, then answered; a retry names the same version', async () => {
  const d = ctx('insurance'), claim = (st) => kase({ screen: 'claims', status: st, amount_minor: 40000, currency: 'XAF', version: 3 });
  const sub = kase({ id: SHIFT, screen: 'submissions', status: 'SENT', fields: { f0: OTHER.slice(0, 8).toUpperCase(), f1: '3', f2: '2026-12-21' }, version: 1 });
  let subs = [];
  const routes = (st) => ({ ...base, [`GET ${I}/registers/claims`]: [claim(st)], [`GET ${I}/registers/submissions`]: () => subs, [`GET ${I}/claims`]: [], [`GET ${I}/payers`]: [], [`POST ${I}/registers/cases`]: [201, {}], [`POST ${I}/registers/cases/${OTHER}/step`]: {}, [`POST ${I}/registers/cases/${SHIFT}/step`]: {} });
  const send = SCREENS['w-claims-and-shift-report'].rowActions['Send claim'];
  for (const [st, want] of [['NEW', 'a0'], ['PENDING', 'a1']]) { const row = await first('w-claims-and-shift-report', routes(st), d), calls = hospital(routes(st)); await go(send, { 0: 'Yes' }, row, d); assert.equal(sent(calls)[0].body.step, want); }
  let row = await first('w-claims-and-shift-report', routes('OK'), d), calls = hospital(routes('OK'));
  await go(send, { 0: 'Yes' }, row, d);
  assert.equal(sent(calls)[0].body.fields.f0, OTHER.slice(0, 8).toUpperCase());
  subs = [sub];
  row = await first('w-claims-and-shift-report', routes('OK'), d);
  assert.equal(send.when(row), false);
  const answer = SCREENS['w-ins-money'].actions['Record a payment answer'], v = { 0: OTHER, 1: '30000', 2: '10000', 3: 'Not covered' };
  calls = hospital(routes('OK'));
  await go(answer, v, null, d, stepKey(KEY, 77));
  subs = [{ ...sub, version: 2, status: 'ALERT' }];
  await go(answer, v, null, d, stepKey(KEY, 77));
  const s = sent(calls);
  assert.deepEqual(s[0].body, { expectedVersion: 1, step: 'a1', note: 'Paid 30,000 FCFA · Refused 10,000 FCFA · Not covered' });
  assert.deepEqual(s[1], s[0]);
});
test('a refusal is always thrown: no permission, changed meanwhile, not acceptable', async () => {
  const row = await first('invoice', cash);
  for (const [n, error] of [[403, 'forbidden'], [409, 'stale_version'], [422, 'invalid']]) { hospital({ ...cash, [`POST ${B}/payments`]: [n, { error }] }); await assert.rejects(go(SCREENS.invoice.rowActions['Take payment'], { 0: 'CASH', 1: '15000' }, row), status(n)); }
});
test('homes: only lines with something to do; no right to read is left out; nothing readable is an error', async () => {
  hospital({ ...cash, [`GET ${B}/worklists/unpaid`]: { total: 4, emergencyTotal: 1, items: [] }, [`GET ${B}/shifts`]: [], [`GET ${B}/refunds`]: [403, {}] });
  assert.deepEqual((await HOME.cashier(desk)).map((l) => [l.screen, l.count]), [['w-my-shift', 1], ['w-cash-queue', 1], ['invoice', 4]]);
  for (const k of ['cashier', 'billing', 'finance', 'insurance']) { hospital({}); await assert.rejects(HOME[k](ctx(k)), k); }
});
test('every drawn button of these pages is joined, opens a page, or says why not in both languages', () => {
  const generic = [], en = (l) => l.split('|')[0];
  for (const [k, w] of Object.entries(SCREENS)) for (const [id, page] of Object.entries(SPEC.screens).filter(([i]) => i.endsWith(`:${k}`))) {
    assert.ok(w.list || w.noList, k);
    for (const [of, map] of [['buttons', w.actions], ['rowButtons', w.rowActions]]) for (const b of page[of]) if ((b.form || (b.doc && b.doc !== 'gp') || b.docTitle) && !Object.keys(map ?? {}).some((l) => en(l) === en(b.label))) generic.push(`${id} ${b.label}`);
    for (const map of [w.actions, w.rowActions]) for (const [label, a] of Object.entries(map ?? {})) {
      assert.ok(label.includes('|') || page.buttons.concat(page.rowButtons).some((b) => en(b.label) === label) || Object.entries(SPEC.screens).some(([i, p]) => i.endsWith(`:${k}`) && p.buttons.concat(p.rowButtons).some((b) => en(b.label) === label)), `${k}: ${label}`);
      if (a.kind === 'missing') assert.match(a.why, /^[^|]+\|[^|]+$/, label);
      for (const f of a.fields ?? []) { assert.match(f.l, /^[^|]+\|[^|]+$/, `${k} ${f.l}`); assert.ok(f.ty); }
    }
  }
  assert.deepEqual(generic, []);
});
