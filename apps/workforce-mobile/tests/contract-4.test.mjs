/** Laboratory, imaging and blood against the services of 23 December: the payment hold, paper requests and the new refusals. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/lab.ts');
const P1 = '11111111-1111-4111-8111-111111111111', O1 = '22222222-2222-4222-8222-222222222222', X1 = '44444444-4444-4444-8444-444444444444', ME = '66666666-6666-4666-8666-666666666666';
const names = { 'GET clinical/clinical/patients/names': { items: [{ patientId: P1, legalName: 'Test Patient' }] } };
const fact = (r, k) => r.facts.find(([l]) => l.startsWith(k))?.[1];
const held = { paymentState: 'NOT_PAID', paysLater: false, paymentHolds: true }, later = { paymentState: 'NOT_PAID', paysLater: true, paymentHolds: false };

const IMG = { requestId: O1, patientId: P1, priority: 'ROUTINE', modalityCode: 'US', lifecycleState: 'SCHEDULED', vettingState: 'VETTED', screeningState: 'CLEARED', version: 4 };
const arrivals = async (x, lang = 'en') => {
  hospital({ ...names, 'GET clinical/imaging/worklists/requests': { items: [{ ...IMG, ...x }] } });
  return (await SCREENS['w-arrival-queue'].list.load(ctx('sonographer', lang)))[0];
};
test('imaging: an unpaid outpatient waits and the reason is written, in both languages', async () => {
  const r = await arrivals(held);
  assert.match(r.status.label, /^Waits for payment/); assert.match(fact(r, 'Payment'), /cashier/);
  assert.match(fact(await arrivals(held, 'fr'), 'Payment'), /caisse/);
  assert.match(fact(await arrivals({ ...held, paymentState: 'NO_PRICE' }), 'Payment'), /No price/);
});
test('imaging: admitted and emergency patients are never shown as waiting, nor anyone once arrived', async () => {
  const r = await arrivals(later);
  assert.match(r.status.label, /^Expected/); assert.match(fact(r, 'Payment'), /Pays later/);
  assert.match((await arrivals({ ...held, arrivedAt: '2026-12-23T08:00:00Z' })).status.label, /^Arrived/);
});
test('imaging: the scanning list shows the hold, and an older service without payment facts changes nothing', async () => {
  const load = async (x) => {
    hospital({ ...names, 'GET clinical/imaging/worklists/acquisition': { items: [{ ...IMG, readyToScan: true, ...x }] }, 'GET clinical/imaging/worklists/requests': { items: [] } });
    return (await SCREENS['w-scanning-queue'].list.load(ctx('sonographer', 'en')))[0];
  };
  assert.match((await load(held)).status.label, /^Waits for payment/);
  assert.match((await load(later)).status.label, /^Ready/);
  const old = await load({}); assert.match(old.status.label, /^Ready/); assert.equal(fact(old, 'Payment'), '');
});

test('laboratory: the sample list says why a test waits, and lets an admitted patient through', async () => {
  const ORDER = { orderId: O1, patientId: P1, priority: 'ROUTINE', status: 'ACCEPTED', testCodes: ['FBC'], requestedAt: '2026-12-23T08:00:00Z' };
  const load = async (x) => {
    const o = { ...ORDER, ...x };
    hospital({ ...names, 'GET clinical/clinical/lab/orders/status/ACCEPTED': { orders: [o] }, 'GET clinical/clinical/lab/orders/status/RECOLLECT_REQUIRED': { orders: [] }, 'GET clinical/clinical/lab/orders/status/REQUESTED': { orders: [] }, 'GET clinical/clinical/lab/orders': { orders: [o] } });
    return (await SCREENS.collect.list.load(ctx('lab', 'en')))[0];
  };
  const r = await load({ ...held, paymentState: 'PART_PAID' });
  assert.match(r.status.label, /^Waits for payment/); assert.match(fact(r, 'Payment'), /in part/);
  const free = await load(later);
  assert.doesNotMatch(free.status.label, /payment/); assert.match(fact(free, 'Payment'), /Pays later/);
});

test('laboratory board: unpaid only while the service holds the sample', async () => {
  const { getLabOrder } = await app('src/orders/api.ts');
  const read = async (x) => { hospital({ [`GET clinical/clinical/lab/orders/${O1}`]: { orderId: O1, patientId: P1, priority: 'ROUTINE', status: 'ACCEPTED', testCodes: ['FBC'], ...x } }); return (await getLabOrder(O1)).payment_status; };
  assert.equal(await read(held), 'unpaid'); assert.equal(await read(later), null); assert.equal(await read({ paymentState: 'PAID', paymentHolds: false }), 'paid'); assert.equal(await read({}), null);
});

test('critical result of a paper request: the outside doctor is named and can be recorded as told', async () => {
  const x = { notificationId: X1, patientId: P1, recipientId: ME, value: '4.1', canRecordCall: true, canRecordPhoneAcknowledgement: true, outsideDoctorName: 'Dr Outside', outsideDoctorPhone: '600000000', callNeedsColleague: false };
  hospital({ ...names, 'GET hr/hr/staff-directory': { items: [{ id: 'd', userRef: X1, displayName: 'Other Doctor' }, { id: 'e', userRef: ME, displayName: 'Entered By' }] }, 'GET clinical/clinical/lab/critical/open': { notifications: [x] } });
  const me = { ...ctx('lab', 'en'), userId: ME }, page = SCREENS['w-critical-results'], [r] = await page.list.load(me);
  assert.match(fact(r, 'Doctor to tell'), /Dr Outside.*600000000/);
  const form = page.rowActions['Record the phone call'], who = form.fields[1];
  const [first] = await who.options(me, r);
  assert.equal(first.value, ME); assert.match(first.label, /Dr Outside/);
  assert.ok(!(await who.options(me, { ...r, raw: { ...x, callNeedsColleague: true } })).some((o) => o.value === ME));
  const calls = hospital({ [`POST clinical/clinical/lab/critical/${X1}/acknowledge`]: { id: 'a' } });
  await form.submit({ values: { 0: 'Reached', 1: ME, 2: 'Telephone', 3: '4.1' }, row: r, key: KEY, ctx: me });
  assert.equal(calls[0].body.reachedStaffId, ME);
});

test('the new refusals are said in words, in both languages', async () => {
  const { bloodRefusals, imagingRefusals, labRefusals } = await app('src/drawn/wire/lab/refusals.ts');
  const { en, fr } = await app('src/bloodBank/i18n.ts'), tx = await app('src/transfusion/i18n.ts');
  for (const lang of ['en', 'fr']) {
    for (const c of ['payment_required', 'payment_price_missing', 'emergency_unit_not_allowed', 'emergency_units_not_configured', 'emergency_release_used', 'second_check_not_needed']) {
      assert.ok(bloodRefusals(c, lang), c); assert.ok((lang === 'fr' ? fr : en).codes[c], c);
    }
    assert.ok(imagingRefusals('machine_required', lang)); assert.ok(labRefusals('specimen_exists', lang)); assert.ok(labRefusals('payment_required', lang)); assert.equal(labRefusals('toString_', lang), undefined);
    assert.ok(tx[lang].codes.incompatible_unit);
  }
});
