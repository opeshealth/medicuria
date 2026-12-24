/** Pharmacy: refusals, repeated sending and batches. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { pharmacyError } = await app('src/pharmacy/text.ts');
const rx = await app('src/pharmacy/api.ts');
const { ApiError } = await app('src/api/client.ts');
const { SCREENS } = await app('src/drawn/wire/money.ts');
const { forgetMoney } = await app('src/drawn/wire/money/kit.ts');
beforeEach(() => forgetMoney());

const [ORDER, P1, SUB, DISP, PAY, INV, REF] = [1, 2, 3, 4, 5, 6, 7].map((n) => `c000000${n}-0000-4000-8000-000000000001`);
const D = 'pharmacy/pharmacy/dispenses', B = 'operations/operations/M19/billing';
const refusal = (status, error) => new ApiError(status, 'You do not have permission to do this.', { error, details: [] });
const row = (x) => ({ orderRef: ORDER, patientRef: P1, productCode: 'AMOX500', quantity: '21', unit: 'Capsule', ...x });
const handover = () => rx.handover(DISP, { recipientRef: 'Test Person', recipientCheckCode: 'ID', quantity: '21', instructionsAcknowledged: true });

test('an unpaid medicine: the refusal says where the patient goes, in both languages, and never as a code', async () => {
  hospital({ [`POST ${D}/${DISP}/handover`]: [409, { error: 'payment_required', details: [] }] });
  const e = await handover().then(() => assert.fail('must be refused'), (x) => x);
  assert.match(pharmacyError(e, 'en'), /has not paid .* cash desk/);
  assert.match(pharmacyError(e, 'fr'), /pas encore payé .* caisse/);
  assert.match(pharmacyError(refusal(409, 'payment_price_missing'), 'en'), /no price/);
  for (const c of ['payment_required', 'payment_price_missing', 'counselling_waiting', 'order_on_hold']) assert.doesNotMatch(pharmacyError(refusal(409, c), 'en'), /Refused by the service/);
});
test('a known 403 or 503 refusal says what to do; an unknown one keeps the general words', () => {
  assert.match(pharmacyError(refusal(403, 'witness_not_confirmed'), 'en'), /witness must confirm/);
  assert.match(pharmacyError(refusal(403, 'release_approver_must_be_independent'), 'en'), /different person/);
  assert.match(pharmacyError(refusal(503, 'release_outcome_unknown'), 'en'), /did not answer/);
  assert.equal(pharmacyError(refusal(403, 'missing_permission'), 'en'), 'You do not have permission to do this.');
});
test('a hand-over whose answer was lost is sent again under the same key', async () => {
  let n = 0;
  const calls = hospital({ [`POST ${D}/${DISP}/handover`]: () => (n++ ? { status: 'HANDED_OVER' } : 'no answer') });
  await assert.rejects(handover());
  await handover();
  const keys = calls.filter((c) => c.method === 'POST').map((c) => c.key);
  assert.ok(keys.length >= 2 && keys[0]);
  assert.equal(new Set(keys).size, 1);
});
test('a prescription whose medicine was changed is never prepared with the first medicine', async () => {
  const calls = hospital({ [`POST ${D}`]: { dispenseId: DISP, status: 'RESERVED' } });
  const e = await rx.reserve(row({ approvedSubstitutionId: SUB }), '21', 'MAIN_SHELVES').then(() => assert.fail('must be refused'), (x) => x);
  assert.match(pharmacyError(e, 'en'), /pharmacy computer/);
  assert.equal(calls.length, 0);
  await rx.reserve(row(), '21', 'MAIN_SHELVES');
  assert.equal(calls[0].body.productCode, 'AMOX500');
});
test('a batch saved under the medicine’s other code is found', () => {
  assert.equal(rx.sameMedicine({ productCode: 'AMOX500', medicineCodes: ['AMOX500', 'C-9'] }, 'c-9'), true);
  assert.equal(rx.sameMedicine({ productCode: 'WARF5' }, 'AMOX500'), false);
});
test('money that never arrived is not shown as paid back', async () => {
  const refund = { refundId: REF, paymentId: PAY, invoiceId: INV, amountMinor: 5000, currency: 'XAF', reason: 'No transfer', status: 'SETTLED', settlementRef: 'NOT_RECEIVED', kind: 'NOT_RECEIVED', version: 2 };
  const routes = (r) => ({
    [`GET ${B}/config/currencies`]: [{ code: 'XAF', minor_digits: 0, status: 'ACTIVE' }], [`GET ${B}/config/tender-types`]: [],
    [`GET ${B}/refunds`]: [r], [`GET ${B}/payments`]: [{ paymentId: PAY, invoiceId: INV, patientName: 'Test Person', amountMinor: 5000, currency: 'XAF', status: 'CONFIRMED', tenderCode: 'BANK' }],
  });
  for (const screen of ['w-refunds', 'w-receipts-refunds']) {
    hospital(routes(refund));
    const [bad] = await SCREENS[screen].list.load(ctx('cashier'));
    assert.match(bad.status.label, /^Money never received/, screen);
    assert.ok(!JSON.stringify(bad.facts).includes('NOT_RECEIVED'), screen);
    assert.equal(SCREENS[screen].rowActions['Cash payment authorization'].when(bad), false);
    hospital(routes({ ...refund, kind: 'REFUND', settlementRef: 'R-1' }));
    const [paid] = await SCREENS[screen].list.load(ctx('cashier'));
    assert.match(paid.status.label, /^Refunded/, screen);
  }
});
test('a billing refusal the cashier can act on is said in words', async () => {
  hospital({ [`POST ${B}/refunds/${REF}/settle`]: [422, { error: 'gateway_refund_not_configured' }] });
  const w = SCREENS['w-refunds'].rowActions['Pay the refund'];
  await assert.rejects(w.submit({ values: ['R-1'], row: { id: REF, title: 'x', raw: { refundId: REF, status: 'APPROVED' } }, key: KEY, ctx: ctx('cashier') }), /cannot go through the operator/);
});
