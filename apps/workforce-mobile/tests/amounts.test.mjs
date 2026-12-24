/** Money: amounts are read, shown and sent without error. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, hospital } from './bench.mjs';

const B = 'operations/operations/M19/billing', list = (rows) => ({ [`GET ${B}/config/currencies`]: rows });
const invoice = { invoiceId: 'a0000000-0000-4000-8000-000000000001', invoiceNumber: 'F-1', status: 'ISSUED', currency: 'XAF', totalMinor: 5000, paidMinor: 0, patientDueMinor: 5000 };
const { getInvoice, recordPayment } = await app('src/console/api.ts');
const { forgetUnits, money, toMinor } = await app('src/money/units.ts');
const plain = (s) => s.replace(/\s/g, ' ');

test('5 000 francs are shown as 5 000 and sent as 5 000, never a hundred times more or less', async () => {
  forgetUnits();
  const calls = hospital({ ...list([{ code: 'XAF', minor_digits: 0, status: 'ACTIVE' }]), [`GET ${B}/invoices/${invoice.invoiceId}`]: invoice, [`GET ${B}/config/tender-types`]: [{ code: 'CASH', kind: 'CASH', status: 'ACTIVE' }],
    [`POST ${B}/payments`]: { paymentId: 'p', invoiceId: invoice.invoiceId, tenderCode: 'CASH', amountMinor: 5000, currency: 'XAF', status: 'CONFIRMED', receiptNumber: 'R-1' } });
  assert.equal(plain((await getInvoice(invoice.invoiceId)).display.total), '5 000 XAF');
  const paid = await recordPayment(invoice.invoiceId, 'cash', toMinor('5 000'));
  assert.equal(calls.find((c) => c.method === 'POST').body.amountMinor, 5000);
  assert.equal(plain(paid.display), '5 000 XAF');
});
test('a currency with cents keeps its cents', async () => {
  forgetUnits();
  hospital({ ...list([{ code: 'XAF', minor_digits: 0, status: 'ACTIVE' }, { code: 'EUR', minor_digits: 2, status: 'ACTIVE' }]), [`GET ${B}/invoices/${invoice.invoiceId}`]: invoice });
  await getInvoice(invoice.invoiceId);
  assert.deepEqual([toMinor('12', false, 'EUR'), plain(money(1250, 'EUR'))], [1200, '12,50 EUR']);
});
test('when the currency list cannot be read, amounts are dashes and nothing can be sent', async () => {
  forgetUnits();
  hospital({ [`GET ${B}/config/currencies`]: [403, {}], [`GET ${B}/invoices/${invoice.invoiceId}`]: invoice });
  assert.equal((await getInvoice(invoice.invoiceId)).display.total, '— XAF');
  assert.equal(toMinor('5000'), null);
});
test('a payment without an answer is repeated as the same payment; the next one is new', async () => {
  let turn = 0;
  const ok = { paymentId: 'p', invoiceId: invoice.invoiceId, tenderCode: 'CASH', amountMinor: 1000, currency: 'XAF', status: 'CONFIRMED' };
  forgetUnits();
  const calls = hospital({ ...list([{ code: 'XAF', minor_digits: 0, status: 'ACTIVE' }]), [`GET ${B}/invoices/${invoice.invoiceId}`]: invoice, [`GET ${B}/config/tender-types`]: [{ code: 'CASH', kind: 'CASH', status: 'ACTIVE' }],
    [`POST ${B}/payments`]: () => (turn++ ? ok : 'no answer') });
  await assert.rejects(recordPayment(invoice.invoiceId, 'cash', 1000));
  await recordPayment(invoice.invoiceId, 'cash', 1000);
  await recordPayment(invoice.invoiceId, 'cash', 1000);
  const keys = calls.filter((c) => c.method === 'POST').map((c) => c.body.businessKey);
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[1], keys[2]);
});

const XAF = list([{ code: 'XAF', minor_digits: 0, status: 'ACTIVE' }]), DRAWER = 'b0000000-0000-4000-8000-000000000001', PAID = 'c0000000-0000-4000-8000-000000000001';
const desk = await app('src/cashier/api.ts'), g7 = await app('src/console/api.ts');
const posts = (calls) => calls.filter((c) => c.method === 'POST');
const lostOnce = (ok) => { let turn = 0; return () => (turn++ ? ok : 'no answer'); };
const tender = (code, kind, gateway = false) => ({ code, kind, requires_gateway: gateway, status: 'ACTIVE' });
const till = (tenders, extra) => ({ ...XAF, [`GET ${B}/invoices/${invoice.invoiceId}`]: invoice, [`GET ${B}/config/tender-types`]: tenders, ...extra });

test('grouped thousands are thousands on the older screens too: 25.000 is never 25', async () => {
  forgetUnits();
  hospital(till([]));
  await getInvoice(invoice.invoiceId);
  for (const t of ['25000', '25 000', '25.000', '25,000', '1.250.000']) assert.equal(toMinor(t), Number(t.replace(/\D/g, '')), t);
  assert.deepEqual([toMinor('12.5'), toMinor('0'), toMinor('0', true), toMinor('-5'), toMinor('')], [null, null, 0, null, null]);
});
test('a full payment whose answer was lost is sent again unchanged, although the bill now shows nothing to pay', async () => {
  forgetUnits();
  let due = 5000;
  const ok = { paymentId: PAID, invoiceId: invoice.invoiceId, tenderCode: 'CASH', amountMinor: 5000, currency: 'XAF', status: 'CONFIRMED', receiptNumber: '7' };
  let turn = 0;
  const calls = hospital({ ...till([tender('CASH', 'CASH')]), [`GET ${B}/invoices/${invoice.invoiceId}`]: () => ({ ...invoice, patientDueMinor: due }), [`POST ${B}/payments`]: () => { due = 0; return turn++ ? ok : 'no answer'; } });
  await assert.rejects(recordPayment(invoice.invoiceId, 'cash'));
  await recordPayment(invoice.invoiceId, 'cash');
  const [a, b] = posts(calls);
  assert.deepEqual(a.body, b.body);
  assert.equal(a.key, b.key);
});
test('a double tap sends one payment', async () => {
  forgetUnits();
  const calls = hospital({ ...till([tender('CASH', 'CASH')]), [`POST ${B}/payments`]: { paymentId: PAID, invoiceId: invoice.invoiceId, tenderCode: 'CASH', amountMinor: 700, currency: 'XAF', status: 'CONFIRMED' } });
  await Promise.all([recordPayment(invoice.invoiceId, 'cash', 700), recordPayment(invoice.invoiceId, 'cash', 700)]);
  assert.equal(new Set(posts(calls).map((c) => c.key)).size, 1);
  assert.equal(posts(calls).length, 1);
});
test('drawer, refund and discount keep their key when the answer is lost, and take a new one after a refusal', async () => {
  const shift = { shiftId: DRAWER, version: 3, currency: 'XAF' };
  const steps = [
    [`shifts`, () => desk.openShift('XAF', 0)], [`shifts/${DRAWER}/submit`, () => desk.submitShift(shift)], [`shifts/${DRAWER}/close`, () => desk.closeShiftCount(shift, 100)],
    [`payments/${PAID}/refunds`, () => desk.requestRefund(PAID, 100, 'Wrong item')], [`refunds/${PAID}/settle`, () => desk.settleRefund(PAID, 'R-1')], [`charges/${PAID}/discount`, () => desk.requestDiscount(PAID, 100, 'Staff')],
  ];
  for (const [path, go] of steps) {
    forgetUnits();
    let calls = hospital({ ...XAF, [`POST ${B}/${path}`]: lostOnce({}) });
    await assert.rejects(go(), (e) => e.status === 0, path);
    await go();
    await go();
    let keys = posts(calls).map((c) => c.key);
    assert.equal(keys[0], keys[1], path);
    assert.notEqual(keys[1], keys[2], path);
    calls = hospital({ ...XAF, [`POST ${B}/${path}`]: [409, { error: 'invalid_state' }] });
    await assert.rejects(go()); await assert.rejects(go());
    keys = posts(calls).map((c) => c.key);
    assert.notEqual(keys[0], keys[1], path);
  }
});
test('an opening whose answer was lost is forgotten once the drawer is seen open: the next day opens a new one', async () => {
  forgetUnits();
  const calls = hospital({ ...XAF, [`POST ${B}/shifts`]: lostOnce({}), [`GET ${B}/shifts`]: [{ shiftId: DRAWER, mine: true, status: 'OPEN', currency: 'XAF' }] });
  await assert.rejects(desk.openShift('XAF', 500));
  await desk.myShift();
  await desk.openShift('XAF', 500);
  const [a, b] = posts(calls);
  assert.notEqual(a.key, b.key);
});
test('mobile money: the chosen operator only, and a phone number is never recorded as a transaction number', async () => {
  const paid = (c) => ({ paymentId: PAID, invoiceId: invoice.invoiceId, tenderCode: c.body.tenderCode, amountMinor: 5000, currency: 'XAF', status: 'CONFIRMED', receiptNumber: '9' });
  const go = async (tenders, ...a) => { forgetUnits(); const calls = hospital({ ...till(tenders), [`POST ${B}/payments`]: paid }); const r = await g7.requestMobileMoney(invoice.invoiceId, ...a).catch((e) => e); return [posts(calls)[0]?.body, r]; };
  // Without an operator connection the transaction number is needed; nothing is sent before it is typed.
  let [body, r] = await go([tender('MOBILE_MONEY', 'MOBILE_MONEY')], '677000000', 'mtn');
  assert.equal(body, undefined); assert.equal(r.status, 422); assert.match(r.message, /transaction number/);
  [body, r] = await go([tender('MOBILE_MONEY', 'MOBILE_MONEY')], '677000000', 'mtn', 'TX123456');
  assert.equal(body.externalRef, 'TX123456'); assert.equal(r.status, 'succeeded');
  [body, r] = await go([tender('MTN_MOMO', 'MOBILE_MONEY', true)], '699000000', 'orange');
  assert.equal(body, undefined); assert.equal(r.status, 422);
  [body] = await go([tender('ORANGE_MONEY', 'MOBILE_MONEY', true), tender('MTN_MOMO', 'MOBILE_MONEY', true)], '677000000', 'mtn');
  assert.deepEqual([body.tenderCode, body.externalRef], ['MTN_MOMO', '677000000']);
});
test('the shift report counts every way of paying, as the hospital adds them up', async () => {
  forgetUnits();
  hospital({ ...XAF, [`GET ${B}/shifts`]: [{ shiftId: DRAWER, mine: true, status: 'OPEN', currency: 'XAF', openedAt: '2026-12-24T07:00:00Z', receiptsCount: 3, takenByTender: [{ tenderCode: 'CASH', amountMinor: 2000 }, { tenderCode: 'MTN_MOMO', amountMinor: 3000 }] }], [`GET ${B}/payments`]: [] });
  assert.deepEqual((await g7.shiftReport()).totals, [{ currency: 'XAF', total: 5000, by_method: { CASH: 2000, MTN_MOMO: 3000 }, count: 3 }]);
});
test('refusals and lost answers are said in plain words, in both languages', async () => {
  const { plain: words } = await app('src/drawn/wire/money/kit.ts'), { ApiError } = await app('src/api/client.ts');
  const code = new ApiError(409, 'Request failed (409)', { error: 'open_shift_required' }), odd = new ApiError(409, 'Request failed (409)', { error: 'some_code' }), lost = new ApiError(0, 'x');
  assert.match(words(code, 'en'), /Open your shift first/); assert.match(words(code, 'fr'), /Ouvrez/);
  for (const lang of ['en', 'fr']) assert.doesNotMatch(words(odd, lang), /Request failed|some_code|409/);
  assert.match(words(lost, 'en', true), /not be counted twice/); assert.match(words(lost, 'fr', true), /deux fois/); assert.doesNotMatch(words(lost, 'en'), /twice/);
  assert.equal(words(new Error('Enter the reason.'), 'en'), 'Enter the reason.');
  assert.doesNotMatch(words(new TypeError('x is undefined'), 'en'), /undefined/);
});
