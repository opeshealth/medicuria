/** The director's decisions follow the rights the hospital gives, and the entries of Billing setup and of a month carry what the billing service asks for. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/money.ts');
const { forgetMoney } = await app('src/drawn/wire/money/kit.ts');
const { pageAllowed } = await app('src/drawn/access.ts');
beforeEach(() => forgetMoney());
const B = 'operations/operations/M19/billing', [ONE, TWO, THREE, FOUR, FIVE, SIX, PAY] = [1, 2, 3, 4, 5, 6, 7].map((x) => `b000000${x}-0000-4000-8000-000000000001`);
const money = { [`GET ${B}/config/currencies`]: [{ code: 'XAF', minor_digits: 0, status: 'ACTIVE' }] };
const DIRECTOR = ['m19:read', 'm19:config_read', 'm19:cash_bank_read', 'm19:closings_read'], DECIDES = ['m19:refund_approve', 'm19:discount_approve', 'm19:coverage_approve'];
const common = { currency: 'XAF', version: 3, reason: 'x' };
const waiting = {
  ...money,
  [`GET ${B}/worklists/discount-requests`]: [{ ...common, chargeId: ONE, discountRequestedMinor: 500 }],
  [`GET ${B}/worklists/coverage-requests`]: [{ ...common, coverageId: TWO, kind: 'EXEMPTION', limitMinor: 900 }],
  [`GET ${B}/worklists/correction-requests`]: [{ ...common, requestId: THREE, kind: 'CREDIT_NOTE', amountMinor: 10 }],
  [`GET ${B}/refunds`]: [{ ...common, refundId: FOUR, paymentId: PAY, amountMinor: 10, requestedBy: 'staff-2' }],
  [`GET ${B}/deposit-refunds`]: [{ ...common, refundId: FIVE, depositId: PAY, amountMinor: 10 }],
  [`GET ${B}/worklists/cancellation-requests`]: [{ ...common, requestId: SIX }],
  [`GET ${B}/expenses`]: [], [`GET ${B}/payments`]: [], [`GET ${B}/deposits`]: { items: [] },
};
const PATHS = { discount: `charges/${ONE}/discount/decision`, coverage: `coverages/${TWO}/decision`, correction: `correction-requests/${THREE}/decision`, refund: `refunds/${FOUR}/decision`, deposit: `deposit-refunds/${FIVE}/decision`, cancel: `cancellation-requests/${SIX}/decision` };
const page = SCREENS['w-director-approvals'], acts = page.rowActions, d = ctx('director');
const me = (rights) => ({ [`GET ${B}/me`]: { permissions: rights } });
const posts = (calls) => calls.filter((c) => c.method === 'POST');
const kind = (r) => r.id.split(':')[0];

test('the approvals page opens for the director as soon as the job holds one of the three rights, and not before', () => {
  assert.equal(pageAllowed('director', 'w-director-approvals', DIRECTOR), false);
  for (const r of DECIDES) assert.equal(pageAllowed('director', 'w-director-approvals', [...DIRECTOR, r]), true);
});
test('the director decides all six kinds of request, each at its own address, with the version that was read', async () => {
  const answers = Object.fromEntries(Object.values(PATHS).map((p) => [`POST ${B}/${p}`, {}])), calls = hospital({ ...waiting, ...me([...DIRECTOR, ...DECIDES]), ...answers });
  const list = await page.list.load(d);
  assert.deepEqual(list.map(kind).sort(), Object.keys(PATHS).sort());
  for (const row of list) {
    assert.equal(acts.Approve.when(row) && acts.Refuse.when(row), true, row.id);
    await acts.Approve.submit({ values: { 0: 'Yes' }, row, key: KEY, ctx: d });
    await acts.Refuse.submit({ values: { 0: ' Not agreed ' }, row, key: KEY, ctx: d });
    const [yes, no] = posts(calls).slice(-2);
    assert.equal(yes.path, `${B}/${PATHS[kind(row)]}`);
    assert.deepEqual([yes.body, no.body], [{ decision: 'APPROVE', expectedVersion: 3 }, { decision: 'REJECT', note: 'Not agreed', expectedVersion: 3 }]);
  }
});
test('the director’s own request is left to another person, for every kind', async () => {
  const own = Object.fromEntries(Object.entries(waiting).map(([k, v]) => [k, Array.isArray(v) && !k.endsWith('currencies') ? v.map((r) => ({ ...r, requestedByMe: true, ...(r.requestedBy ? { requestedBy: d.userId } : {}) })) : v]));
  hospital({ ...own, ...me([...DIRECTOR, ...DECIDES]) });
  const list = await page.list.load(d);
  assert.equal(list.length, 6);
  for (const row of list) { assert.equal(acts.Approve.when(row) || acts.Refuse.when(row), false, row.id); assert.match(row.status.label, /Another person/); }
});
test('a right the administrator took away: that kind of request is shown, not offered', async () => {
  hospital({ ...waiting, ...me([...DIRECTOR, 'm19:discount_approve']) });
  const list = await page.list.load(d);
  assert.deepEqual(list.filter((r) => acts.Approve.when(r)).map(kind), ['discount']);
});

const setup = SCREENS['w-billing-setup'], propose = setup.actions['Propose a change'], f = ctx('finance');
const ACCOUNTS = [['4011', 'Suppliers', 'LIABILITY'], ['4111', 'Patients owe', 'ASSET'], ['7061', 'Care income', 'REVENUE']].map(([code, name, account_type]) => ({ code, name, account_type, status: 'ACTIVE' }));
const lists = { ...money, [`GET ${B}/config/ledger-accounts`]: ACCOUNTS, [`GET ${B}/config/system-accounts`]: [{ role: 'PATIENT_RECEIVABLE', account_code: '4111', status: 'ACTIVE' }] };
test('the missing supplier account is proposed on the phone: only roles not set yet, only an account of the right type', async () => {
  const calls = hospital({ ...lists, [`POST ${B}/config/system-accounts`]: {} }), roles = await propose.fields[10].options(f, null);
  assert.ok(roles.some((o) => o.value === 'SUPPLIER_PAYABLE'));
  assert.ok(!roles.some((o) => o.value === 'PATIENT_RECEIVABLE'));
  assert.deepEqual((await propose.fields[11].options(f, null)).map((o) => o.value), ['4011', '4111']);
  await assert.rejects(propose.submit({ values: { 0: 'System account', 10: 'SUPPLIER_PAYABLE', 11: '4111' }, row: null, key: KEY, ctx: f }), (e) => e.status === 422 && /liability/.test(e.message));
  assert.equal(posts(calls).length, 0);
  await propose.submit({ values: { 0: 'System account', 10: 'SUPPLIER_PAYABLE', 11: '4011' }, row: null, key: KEY, ctx: f });
  assert.deepEqual(posts(calls).map((c) => [c.path, c.body, c.key]), [[`${B}/config/system-accounts`, { role: 'SUPPLIER_PAYABLE', accountCode: '4011' }, KEY]]);
});
test('the other five kinds of setup change send the fields the service asks for', async () => {
  const cases = [
    [{ 0: 'Charge code', 1: 'x ray', 2: 'X-ray', 3: '7061' }, 'charge-codes', { code: 'X_RAY', description: 'X-ray', currency: 'XAF', revenueAccountCode: '7061' }],
    [{ 0: 'Way of paying', 1: 'bank', 4: 'Bank transfer', 5: '4111' }, 'tender-types', { code: 'BANK', kind: 'BANK_TRANSFER', ledgerAccountCode: '4111' }],
    [{ 0: 'Tax rate', 1: 'vat', 6: '19,25', 9: 'New law' }, 'tax-rates', { code: 'VAT', rateBp: 1925, basisRef: 'New law' }],
    [{ 0: 'Ledger account', 1: '4011', 2: 'Suppliers', 7: 'Liability' }, 'ledger-accounts', { code: '4011', name: 'Suppliers', accountType: 'LIABILITY', normalSide: 'CREDIT' }],
    [{ 0: 'Clearance rule', 8: '30', 9: 'Policy' }, 'clearance-policies', { maxCoverageDays: 30, basisRef: 'Policy' }],
  ];
  for (const [values, to, body] of cases) {
    const calls = hospital({ ...lists, [`GET ${B}/config/clearance-policies`]: [], [`POST ${B}/config/${to}`]: {} });
    await propose.submit({ values, row: null, key: KEY, ctx: f });
    assert.deepEqual(posts(calls).map((c) => [c.path, c.body]), [[`${B}/config/${to}`, body]]);
  }
});
test('a proposed change is approved or refused at its own address, never by the person who proposed it', async () => {
  const draft = (mine) => ({ [`GET ${B}/config/system-accounts/page`]: { items: [{ role: 'SUPPLIER_PAYABLE', account_code: '4011', status: 'DRAFT', proposedByMe: mine }] } });
  const calls = hospital({ ...draft(false), [`POST ${B}/config/system-accounts/SUPPLIER_PAYABLE/approve`]: {}, [`POST ${B}/config/system-accounts/SUPPLIER_PAYABLE/retire`]: {} });
  const row = (await setup.list.load(f)).find((r) => r.id.startsWith('system-accounts:')), yes = setup.rowActions['Approve|Accorder'], no = setup.rowActions['Refuse|Refuser'];
  assert.match(row.title, /System account · Owed to suppliers/);
  assert.equal(yes.when(row) && no.when(row), true);
  await yes.submit({ values: {}, row, key: KEY, ctx: f }); await no.submit({ values: {}, row, key: KEY, ctx: f });
  assert.deepEqual(posts(calls).map((c) => c.path.split('/').at(-1)), ['approve', 'retire']);
  hospital(draft(true));
  const own = (await setup.list.load(f)).find((r) => r.id.startsWith('system-accounts:'));
  assert.equal(yes.when(own) || no.when(own), false);
});
test('a month is closed only after the shifts are, and the answer of a closed month is said in words', async () => {
  const close = SCREENS['w-months'].actions['Ask to close a month'], values = { 0: '11/2026', 1: 'Yes', 2: ' Checked ' };
  assert.equal(close.check({ ...values, 1: 'No' }).length, 1);
  let calls = hospital({ [`POST ${B}/ledger/periods`]: {} });
  await close.submit({ values, row: null, key: KEY, ctx: f });
  assert.deepEqual(posts(calls)[0].body, { period: '2026-11', note: 'Checked' });
  hospital({ [`POST ${B}/ledger/periods`]: [409, { error: 'period_already_locked' }] });
  await assert.rejects(close.submit({ values, row: null, key: KEY, ctx: f }), (e) => /already closed/.test(e.message));
});

test('a new clearance rule keeps the other choices of the rule in force, and is not sent when that rule cannot be read', async () => {
  const values = { 0: 'Clearance rule', 8: '30', 9: 'Policy' }, now = { status: 'ACTIVE', routine_check: true, accept_insurance: true, accept_credit: false, accept_exemption: false, credit_currency: 'XAF', max_credit_minor: 50000, max_coverage_days: 90 };
  let calls = hospital({ ...lists, [`GET ${B}/config/clearance-policies`]: [{ status: 'RETIRED', accept_credit: true }, now], [`POST ${B}/config/clearance-policies`]: {} });
  await propose.submit({ values, row: null, key: KEY, ctx: f });
  assert.deepEqual(posts(calls)[0].body, { routineCheck: true, acceptInsurance: true, acceptCredit: false, acceptExemption: false, creditCurrency: 'XAF', maxCreditMinor: 50000, maxCoverageDays: 30, basisRef: 'Policy' });
  calls = hospital({ ...lists, [`POST ${B}/config/clearance-policies`]: {} });
  await assert.rejects(propose.submit({ values, row: null, key: KEY, ctx: f }));
  assert.equal(posts(calls).length, 0);
});
test('where the hospital lets one person decide, the phone offers the own discount and the own proposal as the computer does', async () => {
  hospital({ ...waiting, [`GET ${B}/worklists/discount-requests`]: [{ ...common, chargeId: ONE, discountRequestedMinor: 500, requestedByMe: true, ownDecisionAllowed: true }], ...me([...DIRECTOR, ...DECIDES]) });
  assert.equal(acts.Approve.when((await page.list.load(d)).find((r) => kind(r) === 'discount')), true);
  hospital({ [`GET ${B}/config/charge-codes/page`]: { items: [{ code: 'X', status: 'DRAFT', proposedByMe: true, ownDecisionAllowed: true }] } });
  const row = (await setup.list.load(f)).find((r) => r.id === 'charge-codes:X');
  assert.equal(setup.rowActions['Approve|Accorder'].when(row), true);
  assert.match(row.status.label, /Waiting for approval/);
});
test('the phone follows the cashier’s settings: end date, reasons of a discount, currency name, shortest number, lists of codes', async () => {
  const bill = { id: 'x', title: 'x', raw: { accountId: ONE, patientDueMinor: 900, currency: 'XAF' } }, c = ctx('cashier');
  const own = [{ key: 'coverage_ask_limit_and_end_date', value: 0 }, { key: 'discount_reasons', value: [{ code: 'STAFF', en: 'Staff', fr: 'Personnel' }] }, { key: 'currency_display_names', value: [{ code: 'XAF', en: 'CFA', fr: 'CFA' }] },
    { key: 'transaction_number_min_length', value: 3 }, { key: 'insurance_code_systems', value: [{ code: 'LOCAL', en: 'Local', fr: 'Locale' }] }];
  const defer = SCREENS.invoice.rowActions['Defer payment'], discount = SCREENS.invoice.rowActions['Ask for a discount'];
  const codes = Object.values(SCREENS).map((x) => x.rowActions?.['Add a code|Ajouter un code']).find(Boolean).fields[1];
  const say = { [`POST ${B}/accounts/${ONE}/coverages`]: {}, [`POST ${B}/accounts/${ONE}/discount-requests`]: {} };
  const { money: show, reference } = await app('src/drawn/wire/money/kit.ts');
  // Settings that cannot be read: what the phone always did.
  hospital({ ...money, ...say });
  await defer.initial(c, bill);
  assert.equal(defer.fields[1].when({}), true); assert.equal(discount.fields[2].when({}), false);
  assert.match((await show(c)).show(900, 'XAF'), /FCFA/); assert.throws(() => reference(c, { kind: 'CARD' }, '12345'), /6/);
  assert.deepEqual((await codes.options(c, null)).map((x) => x.value), ['ICD-10', 'Tariff', 'None']);
  forgetMoney();
  const calls = hospital({ ...money, ...say, 'GET operations/operations/M19/facility-settings': { settings: own } });
  await defer.initial(c, bill);
  assert.equal(defer.fields[1].when({}), false);
  await defer.submit({ values: { 0: 'Pays on Friday', 1: '' }, row: bill, key: KEY, ctx: c });
  assert.deepEqual(posts(calls)[0].body, { kind: 'CREDIT', limitMinor: 900, basisRef: 'Pays on Friday' });
  assert.deepEqual([discount.fields[2].when({}), await discount.fields[2].options(c, bill)], [true, [{ value: 'STAFF', label: 'Staff' }]]);
  await discount.submit({ values: { 0: '100', 1: 'Nurse here', 2: 'STAFF' }, row: bill, key: KEY, ctx: c });
  assert.deepEqual(posts(calls)[1].body, { discountMinor: 100, basisRef: 'Nurse here', reasonCode: 'STAFF' });
  assert.match((await show(c)).show(900, 'XAF'), /900.CFA/); assert.equal(reference(c, { kind: 'CARD' }, '123'), '123');
  assert.deepEqual(await codes.options(c, null), [{ value: 'Local', label: 'Local' }]);
});
