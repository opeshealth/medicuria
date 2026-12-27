/** The pharmacy's drawn pages with the hospital's services. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/pharmacy.ts');
const { forgetMedicines } = await app('src/drawn/wire/pharmacy/kit.ts');
const { stepKey, hospitalToday, typedDate } = await app('src/drawn/wire/util.ts');
const { isExpired } = await app('src/drawn/wire/pharmacy/stock.ts');
const { SPEC } = await app('src/drawn/spec.ts');
beforeEach(() => forgetMedicines());

const P = 'pharmacy/pharmacy', desk = ctx('pharmacist');
const [P1, ORDER, DISP, BATCH, MED, MED2, HOLD, BATCH2] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `b000000${n}-0000-4000-8000-000000000001`);
const drug = (id, code, name, form) => ({ id, status: 'APPROVED', productCode: code, productDisplayEn: name, productDisplayFr: `${name} FR`, formulation: form });
/* Field names as DispenseService and StockService give them. */
const order = (x) => ({ orderRef: ORDER, patientRef: P1, patientLabel: null, productCode: MED.toUpperCase(), quantity: '21', unit: 'Capsule', priority: 'ROUTINE', prescriptionNumber: 'RX-5', waiting: true, stopRequested: false, suppliedQuantity: '0', latestDispenseId: null, latestDispenseStatus: null, holdStatus: null, holdId: null, allergyState: 'UNKNOWN', receivedAt: '2026-12-24T08:00:00Z', ...x });
const lot = (x) => ({ batchId: BATCH, productCode: MED.toUpperCase(), batchNo: 'L-1', expiryDate: '2028-01-31', unit: 'Capsule', status: 'ACTIVE', useFirst: false, locationCode: 'MAIN_SHELVES', onHand: '40', reserved: '0', available: '40', reorderLevel: '10', ...x });
const reasons = (k, code) => ({ status: 'ACTIVE', configKey: k, body: { codes: [code] } });
const base = {
  'GET content/content/formulary': { items: [drug(MED, 'AMOX500', 'Amoxicillin', 'capsule'), drug(MED2, 'WARF5', 'Warfarin', 'tablet')], total: 2 },
  'GET clinical/clinical/patients/names': { items: [{ patientId: P1, legalName: 'Test Person', dateOfBirth: '1990-02-01', administrativeSex: 'female' }] },
  [`GET ${P}/queue`]: [order(), order({ orderRef: HOLD, waiting: false, suppliedQuantity: '21' })], [`GET ${P}/stock`]: [lot()], [`GET ${P}/low-stock`]: [], [`GET ${P}/movements`]: [], [`GET ${P}/counselling`]: [],
  [`GET ${P}/config/MOVEMENT_REASONS`]: [reasons('RECEIPT', 'SUPPLIER_DELIVERY'), reasons('RETURN', 'UNUSED'), reasons('ADJUST_OUT', 'EXPIRED')],
};
const sent = (calls) => calls.filter((c) => c.method !== 'GET');
const status = (n) => (e) => e.status === n;
const rows = async (screen, routes = base) => { hospital(routes); return SCREENS[screen].list.load(desk); };
const go = (w, values, row = null, key = KEY) => w.submit({ values, row, key, ctx: desk });

test('prescriptions: only those waiting, with the patient, the medicine by name, and the allergies never called clear', async () => {
  const list = await rows('w-prescription-queue');
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Test Person');
  assert.match(list[0].sub, /^Amoxicillin · capsule · 21 capsule/);
  assert.match(list[0].facts.find(([l]) => l.startsWith('Allergies'))[1], /^Not asked yet/);
  assert.equal((await rows('w-patient-medications')).length, 2);
});
test('an unknown medicine code is shown as a short code, never as another medicine', async () => {
  const [r] = await rows('dispense', { ...base, 'GET content/content/formulary': [403, {}] });
  assert.match(r.sub, /^Medicine B0000005/);
});
test('verify must be answered yes; ask, hold and release go to their own steps with the same key', async () => {
  const a = SCREENS['w-prescription-queue'].rowActions, [row] = await rows('w-prescription-queue');
  assert.equal(a.Verify.check({ 0: 'No' }).length, 1);
  const routes = { ...base, ...Object.fromEntries(['reviews', 'questions', 'holds'].map((x) => [`POST ${P}/orders/${ORDER}/${x}`, [201, {}]])), [`POST ${P}/holds/${HOLD}/release`]: {} }, calls = hospital(routes);
  await go(a.Verify, { 0: 'Yes' }, row);
  await go(a['Ask the doctor'], { 0: 'Dose', 1: 'Is 500 mg right?', 2: 'yes' }, row);
  await go(a['Ask the doctor'], { 0: 'Dose', 1: 'Is 500 mg right?', 2: 'yes' }, row);
  await go(a['Put on hold'], { 0: 'Waiting for the doctor' }, row);
  const held = { ...row, raw: { ...row.raw, holdStatus: 'ACTIVE', holdId: HOLD } };
  assert.equal(a['Put on hold'].when(held), false);
  assert.equal(a['Release hold'].when(held), true);
  await go(a['Release hold'], { 0: 'Answered' }, held);
  const s = sent(calls);
  assert.deepEqual(s[0].body, { decision: 'AUTHORIZE' });
  assert.deepEqual(s[1].body, { reasonCode: 'DOSE', message: 'Is 500 mg right?', hold: true });
  assert.deepEqual(s[2], s[1]);
  assert.equal(s[1].key, KEY);
  assert.deepEqual(s[4].body, { reason: 'Answered' });
});
test('a substitute is one medicine of the hospital’s list; an unclear name sends nothing', async () => {
  const w = SCREENS['w-prescription-queue'].rowActions['Propose a substitute'], [row] = await rows('w-prescription-queue');
  const calls = hospital({ ...base, [`POST ${P}/orders/${ORDER}/substitutions`]: [201, {}] });
  await go(w, { 0: 'warfarin', 1: 'Out of stock' }, row);
  assert.deepEqual(sent(calls)[0].body, { substituteProductCode: MED2.toUpperCase(), reason: 'Out of stock' });
  await assert.rejects(go(w, { 0: 'paracetamol', 1: 'Out of stock' }, row), status(422));
  assert.equal(sent(calls).length, 1);
});
test('preparing and handing over open the working screen, where a witnessed hand-over goes to the pharmacy computer', async () => {
  const [row] = await rows('dispense');
  assert.equal(SCREENS.dispense.rowActions.Dispense.href(row, desk), `/(staff)/pharmacy/${ORDER}`);
  for (const b of ['Prepare', 'Second check', 'Hand over']) assert.equal(SCREENS['w-dispensing'].actions[b].href(null, desk), '/(staff)/pharmacy');
});
test('dispensing steps carry the filters of the page', async () => {
  const d = (st, x) => ({ dispenseId: DISP, orderRef: ORDER, patientRef: P1, productCode: MED, quantity: '21', unit: 'Capsule', status: st, batchNo: 'L-1', ...x });
  const list = await rows('w-dispensing', { ...base, [`GET ${P}/dispenses`]: [d('RESERVED'), d('PREPARED'), d('AUTHORIZED', { stopRequested: true }), d('HANDED_OVER')] });
  assert.deepEqual(list.map((r) => r.tags), [['To prepare'], ['Second check'], ['Ready', 'Exceptions'], ['Handed over']]);
});
test('two medicines: the advice of the hospital’s list; no line is never said to be safe', async () => {
  const w = SCREENS['w-drug-interactions'].actions['Check two medicines|Vérifier deux médicaments'], ref = (i) => ({ ...base, [`GET ${P}/medicine-reference/active`]: { references: [], interactions: i } });
  hospital(ref([{ productCode: 'WARF5', otherCode: 'AMOX500', severity: 'MAJOR', action: 'Check INR', advice: 'Bleeding' }]));
  assert.match((await go(w, { 0: 'Amoxicillin', 1: 'Warfarin' })).message, /Major · Check INR · Bleeding\|/);
  hospital(ref([]));
  const m = (await go(w, { 0: 'Amoxicillin', 1: 'Warfarin' })).message;
  assert.match(m, /does not mean they are safe/);
  assert.match(m, /Cela ne veut pas dire/);
});
test('counselling is recorded only when the person ticks that the patient explained it back', async () => {
  const w = SCREENS['w-counselling'].rowActions['Record counselling'], routes = { ...base, [`GET ${P}/counselling`]: [{ recordId: DISP, patientRef: P1, productCode: MED, topic: 'NEW_MEDICINE', status: 'WAITING' }], [`POST ${P}/counselling/${DISP}/done`]: {} };
  const [row] = await rows('w-counselling', routes), calls = hospital(routes);
  await assert.rejects(go(w, { 0: 'Yes', 1: 'Duala' }, row), status(422));
  assert.equal(sent(calls).length, 0);
  await go(w, { 0: 'Yes', 1: 'Duala', 2: 'yes' }, row);
  assert.deepEqual(sent(calls)[0].body, { note: 'Language: Duala', explainedBack: true });
});
test('inventory: an expired or recalled batch is never shown as in stock', async () => {
  const list = await rows('w-inventory', { ...base, [`GET ${P}/stock`]: [lot(), lot({ batchId: BATCH2, expiryDate: '2020-01-31' }), lot({ batchId: HOLD, status: 'RECALLED' })], [`GET ${P}/low-stock`]: [{ productCode: 'OTHER' }] });
  const by = Object.fromEntries(list.map((r) => [r.raw.batchId, r.tags]));
  assert.deepEqual(by, { [BATCH]: ['In stock'], [BATCH2]: ['Expired'], [HOLD]: ['Quarantined'] });
});
test('a delivery: the batch, then the receipt to approve; a refused receipt tried again does not make a second batch', async () => {
  const w = SCREENS['w-inventory'].actions['Receive delivery'], v = { 0: 'amoxicillin capsule', 1: 'L-9', 2: '31/01/2028', 3: 'Capsule', 4: '100', 5: 'Supplier', 6: 'MAIN_SHELVES', 7: 'SUPPLIER_DELIVERY' };
  let ok = false;
  const calls = hospital({ ...base, [`POST ${P}/batches`]: [201, { batchId: BATCH2 }], [`POST ${P}/movements`]: () => (ok ? [201, {}] : [409, { error: 'reason_not_configured' }]) });
  await assert.rejects(go(w, v), (e) => e.status === 422 && /hospital’s list/.test(e.message));
  ok = true;
  await go(w, v, null, stepKey(KEY, 50));
  const s = sent(calls);
  assert.deepEqual(s.map((c) => c.path), [`${P}/batches`, `${P}/movements`, `${P}/movements`]);
  assert.deepEqual(s[0].body, { productCode: MED.toUpperCase(), batchNo: 'L-9', expiryDate: '2028-01-31', unit: 'Capsule' });
  assert.equal(s[0].key, stepKey(KEY, 1));
  assert.deepEqual(s[2].body, { movementType: 'RECEIPT', batchId: BATCH2, locationCode: 'MAIN_SHELVES', quantity: '100', sourceRef: 'Supplier', reasonCode: 'SUPPLIER_DELIVERY' });
});
test('count: one batch in its place is counted; several batches are left to the computer before anything starts', async () => {
  const w = SCREENS['w-stock-expiry'].rowActions['Count this batch'], [row] = await rows('w-stock-expiry');
  let calls = hospital({ ...base, [`POST ${P}/counts`]: [201, { countId: DISP }], [`POST ${P}/counts/${DISP}/submit`]: {} });
  await go(w, { 0: '0' }, row);
  assert.deepEqual(sent(calls).map((c) => c.body), [{ productCode: MED.toUpperCase(), locationCode: 'MAIN_SHELVES' }, { lines: [{ batchId: BATCH, locationCode: 'MAIN_SHELVES', countedQuantity: '0' }] }]);
  calls = hospital({ ...base, [`GET ${P}/stock`]: [lot(), lot({ batchId: BATCH2 })] });
  await assert.rejects(go(w, { 0: '40' }, row), status(422));
  assert.equal(sent(calls).length, 0);
});
test('move, return to supplier, destroy, recall', async () => {
  const [row] = await rows('w-stock-expiry'), calls = hospital({ ...base, [`POST ${P}/transfers`]: [201, {}], [`POST ${P}/batches/${BATCH}/return-to-supplier`]: [201, {}], [`POST ${P}/movements`]: [201, {}], [`POST ${P}/batches/${BATCH}/recall`]: {} });
  await go(SCREENS['w-stock-expiry'].rowActions['Transfer to another point'], { 0: 'FRIDGE', 1: '5', 2: 'Keep cold' }, row);
  await go(SCREENS['w-returns-waste'].rowActions['Return to supplier'], { 0: 'Supplier', 1: '5', 2: 'EXPIRED', 3: 'Short dated' }, row);
  await go(SCREENS['w-returns-waste'].rowActions['Record destruction'], { 0: '5', 1: 'EXPIRED', 2: 'Broken' }, row);
  await go(SCREENS['w-inventory'].actions['Quarantine or recall'], { 0: BATCH, 1: 'Recall', 2: 'Maker recall' });
  assert.deepEqual(sent(calls).map((c) => c.body), [
    { batchId: BATCH, sourceLocationCode: 'MAIN_SHELVES', destinationLocationCode: 'FRIDGE', quantity: '5', reason: 'Keep cold' },
    { quantity: '5', locationCode: 'MAIN_SHELVES', supplierRef: 'Supplier', reasonCode: 'EXPIRED', reason: 'Short dated' },
    { movementType: 'ADJUST_OUT', batchId: BATCH, locationCode: 'MAIN_SHELVES', quantity: '5', sourceRef: 'Destruction: Broken', reasonCode: 'EXPIRED' },
    { reason: 'Maker recall' }]);
});
test('a return names the dispensing, so the service checks batch and quantity', async () => {
  const calls = hospital({ ...base, [`GET ${P}/dispenses/${DISP}`]: { dispenseId: DISP, batchNo: 'L-1', productCode: MED.toUpperCase() }, [`POST ${P}/movements`]: [201, {}] });
  await go(SCREENS['w-returns-waste'].actions['Record a return'], { 0: DISP, 1: '3', 2: 'Opened, destroy', 3: 'MAIN_SHELVES', 4: 'UNUSED' });
  assert.deepEqual(sent(calls)[0].body, { movementType: 'RETURN', batchId: BATCH, locationCode: 'MAIN_SHELVES', quantity: '3', sourceRef: 'Return from the patient', reasonCode: 'UNUSED', dispenseId: DISP, returnOutcome: 'DESTROY' });
});
test('refusals and lost answers are thrown', async () => {
  const [row] = await rows('w-patient-medications'), w = SCREENS['w-patient-medications'].rowActions['Add a pharmacy note'];
  for (const n of [403, 409, 422]) { hospital({ ...base, [`POST ${P}/orders/${ORDER}/notes`]: [n, { error: 'x' }] }); await assert.rejects(go(w, { 0: 'Note' }, row), status(n)); }
  hospital({ ...base, [`POST ${P}/orders/${ORDER}/notes`]: 'no answer' });
  await assert.rejects(go(w, { 0: 'Note' }, row), status(0));
});
test('home: what waits, what has expired; nothing readable is an error', async () => {
  hospital({ ...base, [`GET ${P}/stock`]: [lot({ expiryDate: '2020-01-31' })], [`GET ${P}/low-stock`]: [403, {}] });
  assert.deepEqual((await HOME.pharmacist(desk)).map((l) => [l.screen, l.count]), [['w-prescription-queue', 1], ['w-returns-waste', 1]]);
  hospital({});
  await assert.rejects(HOME.pharmacist(desk));
});
test('every drawn button of these pages is joined or says why not, in both languages', () => {
  const en = (l) => l.split('|')[0], generic = [];
  for (const [k, w] of Object.entries(SCREENS)) for (const [id, page] of Object.entries(SPEC.screens).filter(([i]) => i === `pharmacist:${k}`)) for (const [of, map] of [['buttons', w.actions], ['rowButtons', w.rowActions]]) {
    for (const b of page[of]) if ((b.form || (b.doc && b.doc !== 'gp')) && !Object.keys(map ?? {}).some((l) => en(l) === en(b.label))) generic.push(`${id} ${b.label}`);
    for (const [label, a] of Object.entries(map ?? {})) {
      assert.ok(label.includes('|') || page[of].some((b) => en(b.label) === label), `${k}: ${label}`);
      if (a.kind === 'missing') assert.match(a.why, /^[^|]+\|[^|]+$/, label);
      for (const f of a.fields ?? []) { assert.match(f.l, /^[^|]+\|[^|]+$/, `${k} ${f.l}`); assert.ok(f.ty); }
    }
  }
  assert.deepEqual(generic, []);
});
const DELIVERY = { 0: 'amoxicillin capsule', 1: 'L-1', 2: '31/01/2028', 3: 'Capsule', 4: '100', 5: 'Supplier', 6: 'FRIDGE', 7: 'SUPPLIER_DELIVERY' };
test('a delivery of a batch already on the list goes into that batch; another expiry or unit on the box sends nothing', async () => {
  const w = SCREENS['w-inventory'].actions['Receive delivery'], calls = hospital({ ...base, [`POST ${P}/batches`]: [409, { error: 'duplicate_record' }], [`POST ${P}/movements`]: [201, {}] });
  await go(w, DELIVERY);
  assert.deepEqual(sent(calls).map((c) => [c.path, c.body.batchId, c.key]), [[`${P}/movements`, BATCH, KEY]]);
  await assert.rejects(go(w, { ...DELIVERY, 2: '28/02/2029' }), (e) => e.status === 422 && /31\/01\/2028/.test(e.message));
  await assert.rejects(go(w, { ...DELIVERY, 3: 'Tablet' }), status(422));
  assert.equal(sent(calls).length, 1);
});
test('registering a batch always asks the pharmacy: a second time is refused in plain words, never called registered', async () => {
  const w = SCREENS['w-inventory'].actions['Register a batch'], v = { 0: 'amoxicillin capsule', 1: 'L-77', 2: '31/01/2028', 3: 'Capsule' };
  let first = true;
  const calls = hospital({ ...base, [`POST ${P}/batches`]: () => (first ? ((first = false), [201, { batchId: BATCH2 }]) : [409, { error: 'duplicate_record' }]) });
  await go(w, v);
  await assert.rejects(go(w, v, null, stepKey(KEY, 60)), (e) => e.status === 422 && /already recorded/.test(e.message));
  assert.equal(sent(calls).length, 2);
});
test('a batch whose expiry is today can no longer be given: it is expired, as the pharmacy counts it', async () => {
  const today = hospitalToday(), list = await rows('w-inventory', { ...base, [`GET ${P}/stock`]: [lot({ expiryDate: today })] });
  assert.deepEqual(list[0].tags, ['Expired']);
  assert.equal(isExpired({ expiryDate: today }), true);
  assert.equal(SCREENS['w-inventory'].actions['Receive delivery'].check({ 2: typedDate(today) }).length, 1);
});
test('a count with a difference says the reason is still to be written; a count closed elsewhere is started again', async () => {
  const w = SCREENS['w-stock-expiry'].rowActions['Count this batch'], [row] = await rows('w-stock-expiry');
  hospital({ ...base, [`POST ${P}/counts`]: [201, { countId: DISP }], [`POST ${P}/counts/${DISP}/submit`]: { status: 'NEEDS_REASONS' } });
  assert.match((await go(w, { 0: '38' }, row)).message, /reason.*Explain a count.*\|.*motif/);
  let gone = true;
  const calls = hospital({ ...base, [`POST ${P}/counts`]: () => [201, { countId: gone ? HOLD : DISP }], [`POST ${P}/counts/${HOLD}/submit`]: [409, { error: 'invalid_transition' }], [`POST ${P}/counts/${DISP}/submit`]: { status: 'WAITING_APPROVAL' } });
  await assert.rejects(go(w, { 0: '40' }, row), status(422));
  gone = false;
  await go(w, { 0: '40' }, row);
  assert.deepEqual(sent(calls).map((c) => c.path.split('/').slice(2).join('/')), ['counts', `counts/${HOLD}/submit`, 'counts', `counts/${DISP}/submit`]);
});
test('a quantity that can be read two ways, or is finer than the pharmacy keeps, sends nothing', async () => {
  const w = SCREENS['w-stock-expiry'].rowActions['Transfer to another point'], [row] = await rows('w-stock-expiry'), calls = hospital({ ...base, [`POST ${P}/transfers`]: [201, {}] });
  for (const q of ['1,000', '1.000', '12.345,5', '0.00001', '0']) await assert.rejects(go(w, { 0: 'FRIDGE', 1: q, 2: 'Keep cold' }, row), status(422), q);
  assert.equal(sent(calls).length, 0);
  for (const q of ['1 000', '0,125', '2.50']) await go(w, { 0: 'FRIDGE', 1: q, 2: 'Keep cold' }, row);
  assert.deepEqual(sent(calls).map((c) => c.body.quantity), ['1000', '0.125', '2.5']);
});
test('a released reservation is said in both languages and cannot be reported', async () => {
  const d = (st) => ({ dispenseId: DISP, orderRef: ORDER, patientRef: P1, productCode: MED, quantity: '21', unit: 'Capsule', status: st, batchNo: 'L-1' }), routes = { ...base, [`GET ${P}/dispenses`]: [d('RESERVATION_RELEASED')] };
  const [r] = await rows('w-dispensing', routes);
  assert.match(r.status.label, /\|/);
  assert.deepEqual(await SCREENS['w-dispensing'].actions['Report an exception'].fields[0].options(desk, null), []);
});
test('a reason too short or too long is said, not blamed on the network or on access', async () => {
  const [row] = await rows('w-stock-expiry');
  hospital({ ...base, [`POST ${P}/transfers`]: [422, { error: 'invalid_text' }] });
  await assert.rejects(go(SCREENS['w-stock-expiry'].rowActions['Transfer to another point'], { 0: 'FRIDGE', 1: '1', 2: 'x' }, row), (e) => e.status === 422 && /3 letters/.test(e.message));
});

test('a count that differs is explained by the person who counted and decided by another', async () => {
  const a = SCREENS['w-inventory'].actions, c = (x) => ({ countId: DISP, productCode: MED, status: 'NEEDS_REASONS', startedBy: desk.userId, startedAt: '2026-12-23T08:00:00Z', differenceCount: 1, ...x });
  const routes = { ...base, [`GET ${P}/counts`]: [c(), c({ countId: HOLD, status: 'WAITING_APPROVAL' }), c({ countId: ORDER, status: 'WAITING_APPROVAL', startedBy: P1 })], [`GET ${P}/config/COUNT_REASONS`]: [],
    [`GET ${P}/counts/${DISP}`]: { lines: [{ batchId: BATCH, locationCode: 'MAIN_SHELVES', variance: '-2' }, { batchId: BATCH2, locationCode: 'FRIDGE', variance: '0' }] }, [`POST ${P}/counts/${DISP}/reasons`]: {}, [`POST ${P}/counts/${ORDER}/decision`]: {} };
  const calls = hospital(routes), explain = a['Explain a count|Expliquer comptage'], approve = a['Approve a count|Approuver comptage'];
  assert.deepEqual((await explain.fields[0].options(desk, null)).map((o) => o.value), [DISP]);
  assert.deepEqual((await approve.fields[0].options(desk, null)).map((o) => o.value), [ORDER], 'never one’s own count');
  await go(explain, { 0: DISP, 1: 'DAMAGED', 2: 'Two broken' });
  await go(approve, { 0: ORDER, 1: 'Approve', 2: '' });
  assert.deepEqual(sent(calls).map((x) => x.body), [{ lines: [{ batchId: BATCH, locationCode: 'MAIN_SHELVES', reasonCode: 'DAMAGED', reasonNote: 'Two broken' }] }, { approve: true }]);
});
test('every pharmacy page and button says which right it needs', () => {
  for (const [k, w] of Object.entries(SCREENS)) { assert.ok(w.needs?.length, k); for (const [l, a] of [...Object.entries(w.actions ?? {}), ...Object.entries(w.rowActions ?? {})]) if (a.kind !== 'missing') assert.ok(a.needs?.length, `${k}: ${l}`); }
  assert.deepEqual(SCREENS['w-dispensing'].actions['Report an exception'].needs, ['pharmacy.exception.resolve']);
});
test('a move the pharmacy cannot save is not blamed on another person', async () => {
  const [row] = await rows('w-stock-expiry');
  hospital({ ...base, [`POST ${P}/transfers`]: [409, { error: 'integrity_violation' }] });
  await assert.rejects(go(SCREENS['w-stock-expiry'].rowActions['Transfer to another point'], { 0: 'FRIDGE', 1: '1', 2: 'cold' }, row), (e) => e.status === 422 && /could not save/.test(e.message));
});
test('a question is called sent to the doctor only when the message left', async () => {
  const [row] = await rows('w-prescription-queue'), w = SCREENS['w-prescription-queue'].rowActions['Ask the doctor'];
  const ask = async (doctorTold) => { hospital({ ...base, [`POST ${P}/orders/${ORDER}/questions`]: { questionId: HOLD, status: 'OPEN', doctorTold } }); return (await go(w, { 0: 'Dose', 1: 'Is this dose right?' }, row)).message; };
  assert.match(await ask(true), /^Question sent to the doctor/);
  assert.match(await ask(false), /did not reach the doctor.*Call.*\|.*Appelez/);
});
test('a review that asks the doctor says when the message did not leave', async () => {
  const [row] = await rows('w-medication-review'), w = SCREENS['w-medication-review'].rowActions['Record decision'];
  const decide = async (choice, r) => { hospital({ ...base, [`POST ${P}/orders/${ORDER}/reviews`]: r }); return (await go(w, { 0: choice, 1: 'Dose looks high' }, row)).message; };
  assert.match(await decide('Change', { doctorTold: false }), /did not reach the doctor/);
  assert.match(await decide('Change', { doctorTold: true }), /^Decision recorded/);
  assert.match(await decide('No change', {}), /^Decision recorded/);
});
const FR = ctx('pharmacist', 'fr'), inFrench = (screen, routes) => { hospital(routes); return SCREENS[screen].list.load(FR); };
const fact = (r, l) => r.facts.find(([k]) => k.startsWith(l))?.[1];
test('in French the units, forms, places and reasons are French words, never codes or English', async () => {
  const [o] = await inFrench('w-prescription-queue', { ...base, 'GET content/content/formulary': { items: [drug(MED, 'AMOX500', 'Amoxicillin', 'pack B/30')], total: 1 } });
  assert.match(o.sub, /vendu par boîte de 30 · 21 gélule/);
  assert.equal(fact(o, 'Quantity'), '21 gélule');
  const [b] = await inFrench('w-inventory', base);
  assert.match(b.sub, /40 gélule/);
  const move = { movementId: DISP, movementType: 'ADJUST_OUT', batchNo: 'L-1', productCode: MED, locationCode: 'FRIDGE', quantity: '2', reasonCode: 'RETURN_TO_SUPPLIER', status: 'PROPOSED', proposedBy: P1 };
  const [m] = await inFrench('w-returns-waste', { ...base, [`GET ${P}/movements`]: [move] });
  assert.equal(fact(m, 'Reason'), 'Retourné au fournisseur');
  assert.deepEqual(await SCREENS['w-inventory'].actions['Receive delivery'].fields[7].options(FR), [{ value: 'SUPPLIER_DELIVERY', label: 'Livraison du fournisseur' }]);
});
test('medicine information: a route in words, and no import note shown as the use of a medicine', async () => {
  const item = { ...drug(MED, 'AMOX500', 'Amoxicillin', 'pack not stated'), route: 'ORAL', permittedUse: 'Stocked by this hospital. Category: INJECTIONS. Selling price 1500 FCFA.' };
  const [r] = await inFrench('w-drug-information', { ...base, 'GET content/content/formulary': { items: [item], total: 1 }, [`GET ${P}/medicine-reference/active`]: {} });
  assert.equal(r.title, 'Amoxicillin FR');
  assert.equal(fact(r, 'Route'), 'par voie orale');
  assert.equal(fact(r, 'Use at this hospital'), '');
});
test('stock by category: the drawn categories come from the hospital’s medicine groups; without groups no empty tab is shown', async () => {
  const names = SPEC.screens['pharmacist:stock'].tabs.map((x) => x.split('|')[0].replace(/ · \d+$/, ''));
  assert.deepEqual((await rows('stock')).map((r) => r.tags), [[]]);
  const ref = { references: [{ productCode: 'AMOX500', medicineClass: 'Antibiotic' }, { productCode: MED2, medicineClass: 'Antidiabetic' }], interactions: [] };
  const list = await rows('stock', { ...base, [`GET ${P}/stock`]: [lot(), lot({ batchId: BATCH2, productCode: MED2 })], [`GET ${P}/medicine-reference/active`]: ref });
  assert.deepEqual(list.map((r) => r.tags), [['Antibiotics'], ['Diabetes']]);
  for (const r of list) for (const t of r.tags) assert.ok(names.includes(t), t);
});
test('the person who asked for a stock change is not offered to decide it', async () => {
  const x = { movementId: DISP, movementType: 'RECEIPT', batchNo: 'L-1', productCode: MED, locationCode: 'FRIDGE', quantity: '2', reasonCode: 'SUPPLIER_DELIVERY', status: 'PROPOSED' };
  const list = await rows('w-returns-waste', { ...base, [`GET ${P}/movements`]: [{ ...x, proposedBy: desk.userId }, { ...x, movementId: HOLD, proposedBy: P1 }] }), a = SCREENS['w-returns-waste'].rowActions;
  for (const k of ['Approve|Accorder', 'Refuse|Refuser']) assert.deepEqual(list.map((r) => a[k].when(r)), [false, true], k);
});
test('a batch that may not be given is moved only to quarantine; a good one to any place', async () => {
  const to = SCREENS['w-stock-expiry'].rowActions['Transfer to another point'].fields[0].options;
  const [bad] = await rows('w-stock-expiry', { ...base, [`GET ${P}/stock`]: [lot({ status: 'RECALLED' })], [`GET ${P}/config/DISPENSING`]: [] });
  assert.deepEqual((await to(desk, bad)).map((o) => o.value), ['QUARANTINE']);
  const [own] = await rows('w-stock-expiry', { ...base, [`GET ${P}/config/DISPENSING`]: [{ status: 'ACTIVE', configKey: 'QUARANTINE_PLACES', body: { codes: ['LOCKED_BOX'] } }], [`GET ${P}/stock`]: [lot({ expiryDate: '2020-01-31' })] });
  assert.deepEqual((await to(desk, own)).map((o) => o.value), ['LOCKED_BOX']);
  const [good] = await rows('w-stock-expiry');
  assert.deepEqual((await to(desk, good)).map((o) => o.value), ['MAIN_SHELVES', 'FRIDGE']);
});
test('a prescription says that it waits for payment before the medicine is prepared', async () => {
  const [r] = await rows('w-prescription-queue', { ...base, [`GET ${P}/queue`]: [order({ paymentState: 'NOT_PAID', paymentHolds: true, paysLater: false })] });
  assert.match(fact(r, 'Payment'), /cashier/);
});
test('the working screens say the state of a batch and the danger of an allergy in words', async () => {
  const { pharmacyWord, dangerWord } = await app('src/pharmacy/words.ts');
  assert.deepEqual(['ACTIVE', 'QUARANTINED', 'RECALLED'].map((x) => pharmacyWord(x, 'fr')), ['Utilisable', 'Isolé', 'Rappelé']);
  assert.equal(dangerWord('HIGH', 'fr'), 'risque élevé');
  assert.equal(dangerWord('unable-to-assess', 'en'), 'risk not known');
});
test('a quantity is a plain number: 94, not 94.0000, on lists, forms, papers and movements', async () => {
  const move = { movementId: DISP, movementType: 'ADJUST_OUT', batchNo: 'L-1', productCode: MED, locationCode: 'FRIDGE', quantity: '4.0000', reasonCode: 'DAMAGED', status: 'APPROVED', proposedBy: P1 };
  const held = { ...base, [`GET ${P}/stock`]: [lot({ onHand: '94.0000', available: '90.5000' })], [`GET ${P}/movements`]: [move] };
  const [b] = await rows('w-inventory', held), [m] = await rows('w-returns-waste', held);
  assert.match(b.sub, / · 94 capsule/);
  assert.doesNotMatch(JSON.stringify([b.sub, b.facts, m.sub, m.facts]), /\.\d*0\b/);
  const [f] = await inFrench('w-inventory', held);
  assert.ok(f.facts.some(([, v]) => String(v).includes('90,5')));
});
test('a recalled batch is not offered to be set aside, recalled or released: nothing brings it back', async () => {
  hospital({ ...base, [`GET ${P}/stock`]: [lot(), lot({ batchId: BATCH2, status: 'RECALLED' })] });
  assert.deepEqual((await SCREENS['w-inventory'].actions['Quarantine or recall'].fields[0].options(desk)).length, 1);
});
test('one person is enough for stock: the own movement, count and transfer may be decided, never those of a controlled medicine', async () => {
  const rule = (required) => ({ [`GET ${P}/second-person`]: { stock: { required, version: 1 } }, [`GET ${P}/config/PRODUCT_CONTROL`]: [{ status: 'RETIRED', configKey: 'WARF5', body: { controlled: true } }] });
  const mine = { proposedBy: desk.userId, status: 'PROPOSED', quantity: '2' }, count = { status: 'WAITING_APPROVAL', startedBy: desk.userId };
  const routes = { ...base, [`GET ${P}/movements`]: [{ ...mine, movementId: DISP, productCode: MED }, { ...mine, movementId: HOLD, productCode: MED2.toUpperCase() }],
    [`GET ${P}/counts`]: [{ ...count, countId: DISP, productCode: MED }, { ...count, countId: HOLD, productCode: MED2 }], [`GET ${P}/transfers`]: [{ ...mine, transferId: DISP, productCode: MED }, { ...mine, transferId: HOLD, productCode: MED2 }] };
  const a = SCREENS['w-inventory'].actions, approve = SCREENS['w-returns-waste'].rowActions['Approve|Accorder'];
  const seen = async (more) => {
    const list = await rows('w-returns-waste', { ...routes, ...more }), ids = async (k) => (await a[k].fields[0].options(desk, null)).map((o) => o.value);
    return [list.filter((r) => approve.when(r)).map((r) => r.id), await ids('Approve a count|Approuver comptage'), await ids('Approve a transfer|Approuver transfert')];
  };
  assert.deepEqual(await seen(rule(false)), [[DISP], [DISP], [DISP]]);
  assert.match(await approve.noteRead(), /may also decide, except for a controlled medicine/);
  assert.deepEqual(await seen(rule(true)), [[], [], []]);
  assert.equal(await approve.noteRead(), 'The person who asked cannot decide.|La personne qui a demandé ne peut pas décider.');
  assert.deepEqual(await seen({}), [[], [], []], 'the rule could not be read');
  assert.match(await approve.noteRead(), /unless your hospital lets one person do both/);
  assert.deepEqual(await seen({ ...rule(false), [`GET ${P}/config/PRODUCT_CONTROL`]: [403, {}] }), [[], [], []], 'the controlled medicines could not be read');
});
