/** Laboratory and echography buttons the hospital's system had stopped, or that were never tried: who may press them, what is sent, what is said. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/lab.ts');
const { orderImaging, offeredImaging } = await app('src/consult/orders.ts');
const { stepKey } = await app('src/drawn/wire/util.ts');
const lab = ctx('lab'), echo = ctx('sonographer');
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
const L = 'clinical/clinical/lab', I = 'clinical/imaging', ST = 'operations/operations/M22/stores';
const row = (raw, id = A) => ({ id, title: 'Analyser one', raw });
const sent = (calls) => calls.filter((c) => c.method !== 'GET').map((c) => [c.path, c.body, c.key]);
const message = (r) => JSON.stringify(r);

test('a request waiting for the laboratory is accepted, or returned to the doctor with a reason', async () => {
  const a = SCREENS.collect.rowActions, yes = a['Accept the request|Accepter la demande'], no = a['Return to the doctor|Renvoyer au médecin'];
  for (const f of [yes, no]) {
    assert.deepEqual(f.needs, ['lab:specimen']);
    assert.equal(f.when(row({ status: 'REQUESTED' })), true);
    assert.equal(f.when(row({ status: 'ACCEPTED' })), false);
  }
  const calls = hospital({ [`POST ${L}/orders/${A}/accept`]: [201, { id: A }], [`POST ${L}/orders/${A}/return`]: [201, { id: A }] });
  await yes.submit({ values: {}, row: row({ version: 1 }), key: KEY, ctx: lab });
  await no.submit({ values: { 0: 'Information missing', 1: 'No age' }, row: row({ version: 1 }), key: KEY, ctx: lab });
  assert.deepEqual(sent(calls), [
    [`${L}/orders/${A}/accept`, { commandId: KEY, expectedVersion: 1 }, KEY],
    [`${L}/orders/${A}/return`, { commandId: KEY, reasonCode: 'INFORMATION_MISSING', note: 'No age', expectedVersion: 1 }, KEY],
  ]);
  hospital({ [`POST ${L}/orders/${A}/accept`]: [409, { code: 'order_state' }] });
  await assert.rejects(() => yes.submit({ values: {}, row: row({ version: 1 }), key: KEY, ctx: lab }), (e) => /not in a state/.test(e.message));
});

test('an analyser: maintenance and return go to the machine itself; one blocked by a failed control is never called usable', async () => {
  const a = SCREENS['w-equipment'].rowActions, back = a['Back in service|Remettre en service'];
  const calls = hospital({ [`POST ${L}/analyzers/${A}/service`]: [201, { id: B }], [`POST ${L}/analyzers/${A}/return`]: [201, { id: B }] });
  await a['Log maintenance'].submit({ values: { 0: '24/12/2026', 1: 'Filter changed', 2: '24/03/2027' }, row: row({}), key: KEY, ctx: lab });
  assert.equal(back.when(row({ status: 'ONLINE' })), false);
  assert.equal(back.when(row({ status: 'OUT_OF_SERVICE' })), true);
  const ok = await back.submit({ values: { 0: 'Pump replaced' }, row: row({ status: 'OUT_OF_SERVICE', qcFailed: false }), key: KEY, ctx: lab });
  const blocked = await back.submit({ values: { 0: 'Pump replaced' }, row: row({ status: 'OUT_OF_SERVICE', qcFailed: true }), key: KEY, ctx: lab });
  assert.deepEqual(sent(calls).map((c) => c.slice(0, 2)), [
    [`${L}/analyzers/${A}/service`, { commandId: KEY, note: '24/12/2026: Filter changed', nextServiceOn: '2027-03-24' }],
    [`${L}/analyzers/${A}/return`, { commandId: KEY, note: 'Pump replaced' }], [`${L}/analyzers/${A}/return`, { commandId: KEY, note: 'Pump replaced' }],
  ]);
  assert.match(message(ok), /back in service/);
  assert.match(message(blocked), /stays blocked until a control passes/);
  assert.doesNotMatch(message(blocked), /is back in service/);
});

test('the laboratory asks the store: its own unit is filled in, and the request is sent once', async () => {
  const f = SCREENS['w-reagents-inventory'].actions['Request from store'];
  assert.deepEqual(f.needs, ['m22:request']);
  const calls = hospital({ [`GET ${ST}/request-units`]: [{ unitCode: 'LABORATORY', en: 'Laboratory', fr: 'Laboratoire', roles: ['REQUESTER'] }], [`POST ${ST}/requests`]: [201, { requestNo: 'REQ-0001' }] });
  assert.deepEqual(await f.initial(lab, null), { 3: 'LABORATORY' });
  await f.submit({ values: { 0: A, 1: '5', 2: '31/12/2026', 3: 'LABORATORY', 4: 'Low stock' }, row: null, key: KEY, ctx: lab });
  assert.deepEqual(sent(calls), [[`${ST}/requests`, { unitCode: 'LABORATORY', neededBy: '2026-12-31', priority: 'ROUTINE', reason: 'Low stock', lines: [{ stockItemId: A, quantity: 5 }], submit: true, commandId: KEY }, KEY]]);
  hospital({ [`GET ${ST}/request-units`]: [] });
  assert.deepEqual(await f.initial(lab, null), {});
});

test('echography: booking, fault, maintenance and consumables send what the service takes', async () => {
  const book = SCREENS['sonographer:w-schedule'].actions['Book appointment'];
  const faults = ['w-rooms-and-machines', 'w-maintenance-and-qc'].map((k) => SCREENS[k].rowActions['Report a fault']), log = SCREENS['w-maintenance-and-qc'].rowActions['Log maintenance'];
  const stock = SCREENS['w-contrast-and-consumables'], use = stock.rowActions['Record use|Noter la consommation'], count = stock.actions['Record use or count|Saisir consommation ou inventaire'];
  const calls = hospital({
    [`POST ${I}/requests/${A}/book`]: [201, { requestId: A }], [`POST ${I}/maintenance`]: [201, { recordId: B }], [`POST ${I}/maintenance/${B}/update`]: [201, { recordId: B }], [`POST ${I}/stock-items/${A}/movements`]: [201, { movementId: B }],
  });
  const go = (f, values, r) => f.submit({ values, row: r, key: KEY, ctx: echo });
  await go(book, { 0: JSON.stringify([A, '2', B]) }, null);
  for (const f of faults) await go(f, { 0: 'Probe is cracked', 1: 'No' }, row({ machineId: A }));
  await go(log, { 0: '24/12/2026', 1: 'Probe replaced', 2: 'Yes' }, row({ machineId: A }));
  await go(log, { 0: '24/12/2026', 1: 'Probe replaced', 2: 'No' }, row({ machineId: A, recordId: B, kind: 'WORK_ORDER', stateCode: 'OPEN' }, B));
  await go(use, { 0: '2' }, row({}));
  await go(count, { 0: A, 1: 'Used', 2: '3', 3: '1' }, null);
  await go(count, { 0: A, 1: 'Counted', 2: '10', 3: '' }, null);
  const next = stepKey(KEY, 1), fault = { commandId: KEY, machineId: A, kind: 'WORK_ORDER', title: 'Probe is cracked', note: 'Probe is cracked', machineStateCode: 'OUT_OF_SERVICE' };
  assert.deepEqual(sent(calls), [
    [`${I}/requests/${A}/book`, { commandId: KEY, appointmentRef: B, expectedVersion: 2 }, KEY],
    [`${I}/maintenance`, fault, KEY], [`${I}/maintenance`, fault, KEY],
    [`${I}/maintenance`, { commandId: KEY, machineId: A, kind: 'WORK_ORDER', title: 'Probe replaced' }, KEY],
    [`${I}/maintenance/${B}/update`, { commandId: next, state: 'CLOSED', note: '24/12/2026: Probe replaced', returnToService: true }, next],
    [`${I}/maintenance/${B}/update`, { commandId: next, state: 'CLOSED', note: '24/12/2026: Probe replaced' }, next],
    [`${I}/stock-items/${A}/movements`, { commandId: KEY, movementKind: 'USED', quantity: 2 }, KEY],
    [`${I}/stock-items/${A}/movements`, { commandId: KEY, movementKind: 'USED', quantity: 3 }, KEY], [`${I}/stock-items/${A}/movements`, { commandId: next, movementKind: 'WASTED', quantity: 1 }, next],
    [`${I}/stock-items/${A}/movements`, { commandId: KEY, movementKind: 'COUNTED', quantity: 10 }, KEY],
  ]);
});

test('a doctor orders an examination the hospital offers', async () => {
  const exam = { refCode: 'IMG-1', examEn: 'Chest X-ray', examFr: null, modality: 'Radiography', modalityCode: 'DX' };
  const calls = hospital({ 'GET content/content/stock-list/imaging/offered': { items: [exam] }, [`POST ${I}/requests`]: [201, { requestId: B }] });
  const [e] = await offeredImaging();
  await orderImaging({ patientId: A, encounterId: B }, { exam: e, display: e.examEn, priority: 'ROUTINE', indication: 'Cough', contrastRequired: false, screeningOutcome: 'CLEARED', screeningAnswers: { PREGNANCY: 'NO' } }, KEY);
  const [[, body]] = sent(calls);
  assert.deepEqual([body.procedureSystem, body.procedureCode, body.modalityCode], ['LOCAL', 'IMG-1', 'DX']);
});
