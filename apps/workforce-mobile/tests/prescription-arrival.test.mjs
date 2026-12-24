/** A prescription the doctor signed that did not reach the pharmacy is said on the phone, and the buttons of the page fit what pharmacy-core reads. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/pharmacy.ts');
const { forgetMedicines } = await app('src/drawn/wire/pharmacy/kit.ts');
beforeEach(() => forgetMedicines());
const P = 'pharmacy/pharmacy', desk = ctx('pharmacist');
const [P1, ORDER, DISP, BATCH, MED, MED2, HOLD, LATE] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `c000000${n}-0000-4000-8000-000000000001`);
const drug = (id, code, name) => ({ id, status: 'APPROVED', productCode: code, productDisplayEn: name, productDisplayFr: name, formulation: 'tablet' });
const now = () => new Date().toISOString(), old = '2026-01-02T08:00:00Z';
const link = (x) => ({ lateAfterMinutes: 15, lastCheckedAt: now(), checkError: null, waiting: 0, refused: 0, items: [], quantityMissing: [], ...x });
const order = (x) => ({ orderRef: ORDER, patientRef: P1, productCode: MED, quantity: '21', unit: 'Tablet', priority: 'ROUTINE', waiting: true, stopRequested: false, suppliedQuantity: '0', latestDispenseId: DISP, latestDispenseStatus: 'RESERVED', holdStatus: null, holdId: null, ...x });
const routes = (deliveries, more = {}) => ({
  'GET content/content/formulary': { items: [drug(MED, 'AMOX', 'Amoxicillin'), drug(MED2, 'WARF', 'Warfarin')], total: 2 },
  'GET clinical/clinical/patients/names': { items: [{ patientId: P1, legalName: 'Test Person' }] },
  [`GET ${P}/queue`]: [], [`GET ${P}/stock`]: [], [`GET ${P}/low-stock`]: [], [`GET ${P}/counselling`]: [],
  ...(deliveries === undefined ? {} : { [`GET ${P}/order-deliveries`]: deliveries }), ...more,
});
const list = async (deliveries, c = desk) => { hospital(routes(deliveries)); return SCREENS['w-prescription-queue'].list.load(c); };
const sent = (calls) => calls.filter((x) => x.method !== 'GET');

test('on a normal day, or on a system without that list, nothing is added', async () => {
  assert.deepEqual(await list(link()), []);
  assert.deepEqual(await list(undefined), []);
});
test('a link that stands still, or never ran, is said above the empty list, in both languages', async () => {
  const [a, ...rest] = await list(link({ lastCheckedAt: old }));
  assert.equal(rest.length, 0);
  assert.equal(a.notice, true);
  assert.match(a.title, /^No new prescription has arrived since 02\/01\/2026/);
  assert.match(a.sub, /Call the doctors/);
  assert.match((await list(link({ lastCheckedAt: null })))[0].title, /not arriving/);
  assert.match((await list(link({ lastCheckedAt: old }), ctx('pharmacist', 'fr')))[0].title, /^Aucune nouvelle ordonnance/);
});
test('refused prescriptions and those without a quantity are named; a list that cannot be read is said', async () => {
  const rows = await list(link({ items: [{ deliveryId: LATE, kind: 'ORDER', patientLabel: 'Test Person', productCode: MED, occurredAt: old, status: 'BLOCKED', canSendAgain: true }, { deliveryId: HOLD, kind: 'STOP', patientLabel: null, productCode: null, occurredAt: old, status: 'PENDING', canSendAgain: false }], quantityMissing: [{ deliveryId: DISP, patientLabel: P1, productCode: MED2, occurredAt: old }] }));
  assert.deepEqual(rows.map((r) => r.id), ['arrivals-missing', 'arrivals-quantity']);
  assert.match(rows[0].title, /: 2$/);
  assert.match(rows[0].sub, /Test Person · Amoxicillin/);
  assert.match(rows[0].sub, /asked to stop a medicine/);
  assert.doesNotMatch(rows[1].sub, /c0000001/);
  assert.match((await list([503, { error: 'x' }]))[0].title, /could not be read/);
});
test('only a refused prescription is sent again, with the key it was given', async () => {
  const w = SCREENS['w-prescription-queue'].actions['Resend prescription|Renvoyer l’ordonnance'];
  assert.deepEqual(w.needs, ['pharmacy.reserve']);
  const calls = hospital(routes(link({ items: [{ deliveryId: LATE, patientLabel: 'Test Person', productCode: MED, occurredAt: old, canSendAgain: true }, { deliveryId: HOLD, occurredAt: old, canSendAgain: false }] }), { [`POST ${P}/order-deliveries/${LATE}/send-again`]: {} }));
  assert.deepEqual((await w.fields[0].options(desk, null)).map((o) => o.value), [LATE]);
  await w.submit({ values: { 0: LATE }, row: null, key: KEY, ctx: desk });
  assert.deepEqual(sent(calls).map((x) => [x.path, x.key]), [[`${P}/order-deliveries/${LATE}/send-again`, KEY]]);
});
test('home says that prescriptions do not arrive', async () => {
  hospital(routes(link({ lastCheckedAt: old, items: [{ deliveryId: LATE }] })));
  assert.deepEqual((await HOME.pharmacist(desk)).map((l) => [l.screen, l.count, l.tone]), [['w-prescription-queue', 1, 'bad'], ['w-prescription-queue', 1, 'bad']]);
});

/* The bodies as DispenseService, CountsCounsellingService, StockService and ExceptionService read them (unknown fields are refused there). */
test('the stopped actions: body, key and right of each one', async () => {
  const post = (p) => [`POST ${P}/${p}`, [201, {}]];
  const calls = hospital(routes(link(), {
    [`GET ${P}/dispenses/${DISP}`]: { dispenseId: DISP, batchId: BATCH }, [`GET ${P}/stock`]: [{ batchId: BATCH, onHand: '0' }],
    ...Object.fromEntries([post(`orders/${ORDER}/reviews`), post(`orders/${ORDER}/substitutions`), post(`orders/${ORDER}/holds`), post(`holds/${HOLD}/release`), post(`orders/${ORDER}/notes`), post(`counselling/${DISP}/done`), post('movements'), post('exceptions')]),
  }));
  const row = { id: `${ORDER}:x`, title: 'Test Person', raw: order() }, q = SCREENS['w-prescription-queue'].rowActions, GIVE = ['pharmacy.dispense'], ALONE = ['pharmacy.dispense+pharmacy.substitution.approve'];
  const steps = [
    [q.Verify, { 0: 'Yes', 1: '' }, row, ALONE, { decision: 'AUTHORIZE', dispenseId: DISP }],
    [q['Propose a substitute'], { 0: 'Warfarin', 1: 'Out of stock' }, row, ['pharmacy.reserve'], { substituteProductCode: MED2.toUpperCase(), reason: 'Out of stock' }],
    [q['Put on hold'], { 0: 'Waiting for a result' }, row, GIVE, { reason: 'Waiting for a result', dispenseId: DISP }],
    [q['Release hold'], { 0: 'Result read' }, { ...row, raw: order({ holdStatus: 'ACTIVE', holdId: HOLD }) }, GIVE, { reason: 'Result read' }],
    [SCREENS['w-patient-medications'].rowActions['Add a pharmacy note'], { 0: 'Takes it with food' }, row, GIVE, { note: 'Takes it with food' }],
    [SCREENS['w-counselling'].rowActions['Record counselling'], { 0: 'Yes', 1: 'Ewondo', 2: 'yes' }, { id: DISP, title: '', raw: { status: 'WAITING' } }, ALONE, { note: 'Language: Ewondo', explainedBack: true }],
    [SCREENS['w-returns-waste'].actions['Record a return'], { 0: DISP, 1: '2', 2: 'Opened, destroy', 3: 'MAIN_SHELVES', 4: 'RETURN' }, null, ['pharmacy.stock.propose'], { movementType: 'RETURN', batchId: BATCH, locationCode: 'MAIN_SHELVES', quantity: '2', sourceRef: 'Return from the patient', reasonCode: 'RETURN', dispenseId: DISP, returnOutcome: 'DESTROY' }],
    [SCREENS['w-dispensing'].actions['Report an exception'], { 0: DISP, 1: 'Wrong item', 2: 'Wrong box' }, null, ['pharmacy.exception.resolve'], { dispenseId: DISP, evidence: 'Wrong item: Wrong box' }],
  ];
  for (const [w, values, r, needs, body] of steps) {
    calls.length = 0;
    assert.deepEqual(w.needs, needs);
    assert.equal((await w.submit({ values, row: r, key: KEY, ctx: desk })).kind, 'sent');
    assert.deepEqual(sent(calls).map((x) => [x.body, x.key]), [[body, KEY]]);
  }
});
test('a refusal of the service reaches the person in words', async () => {
  const w = SCREENS['w-prescription-queue'].rowActions['Release hold'], row = { id: 'x', title: '', raw: order({ holdStatus: 'ACTIVE', holdId: HOLD }) };
  hospital(routes(link(), { [`POST ${P}/holds/${HOLD}/release`]: [409, { error: 'pharmacist_required' }] }));
  await assert.rejects(w.submit({ values: { 0: 'Ready' }, row, key: KEY, ctx: desk }), /A pharmacist must do this/);
});
