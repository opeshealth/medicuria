/** Medicine labels carry the doctor's own directions, or are not printed. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/pharmacy.ts');
const { forgetMedicines } = await app('src/drawn/wire/pharmacy/kit.ts');
const { directions } = await app('src/drawn/wire/pharmacy/label.ts');
const { buttonsOf } = await app('src/drawn/buttons.ts');
const { SPEC } = await app('src/drawn/spec.ts');
beforeEach(() => forgetMedicines());

const P = 'pharmacy/pharmacy', EN = ctx('pharmacist'), FR = ctx('pharmacist', 'fr');
const [P1, ORDER, DISP, BATCH, MED, MED2] = [1, 2, 3, 4, 5, 6].map((n) => `b000000${n}-0000-4000-8000-000000000001`);
const drug = (id, code, name, form) => ({ id, status: 'APPROVED', productCode: code, productDisplayEn: name, productDisplayFr: `${name} FR`, formulation: form });
/* Field names as DispenseService.detail and MedicationJdbc.detail give them. */
const dispense = (x) => ({ dispenseId: DISP, orderRef: ORDER, orderVersion: 2, patientRef: P1, productCode: MED.toUpperCase(), batchId: BATCH, batchNo: 'L-1', expiryDate: '2099-01-31', quantity: '21.0000', unit: 'Capsule', substitutionId: null, status: 'PREPARED', stopRequested: false, prescriptionNumber: 'RX-5', holds: [], givenInError: [], ...x });
const rx = (x) => ({ orderId: ORDER, patientId: P1, status: 'AUTHORIZED', version: 2, formularyEntryId: MED, dose: { value: '500', unitCode: 'MG' }, route: { code: 'ORAL' }, frequency: { code: 'THREE_TIMES_DAILY' }, duration: { value: '7', unitCode: 'DAY' }, asNeeded: false, ...x });
const routes = (d = {}, o = {}, more = {}) => ({
  'GET content/content/formulary': { items: [drug(MED, 'AMOX500', 'Amoxicillin', 'capsule'), drug(MED2, 'WARF5', 'Warfarin', 'tablet')], total: 2 },
  'GET clinical/clinical/patients/names': { items: [{ patientId: P1, legalName: 'Test Person', patientNumber: 'SPH-0000001', dateOfBirth: '1990-02-01', administrativeSex: 'female' }] },
  [`GET ${P}/stock`]: [{ batchId: BATCH, status: 'ACTIVE' }], [`GET ${P}/dispenses/${DISP}`]: dispense(d), [`GET clinical/medication/orders/${ORDER}`]: rx(o), ...more,
});
const row = (x) => ({ id: 'x', title: 'Test Person', raw: { orderRef: ORDER.toUpperCase(), patientRef: P1, orderVersion: 2, latestDispenseId: DISP, stopRequested: false, ...x } });
const label = SCREENS.dispense.rowActions['Medicine label'];
const fact = (d, l) => d.facts.find(([k]) => k.startsWith(l))?.[1];
const refused = async (d, o, more, r = row()) => { forgetMedicines(); const calls = hospital(routes(d, o, more)); await assert.rejects(label.load(EN, r)); return calls; };

test('the label carries the doctor’s own directions, in the reader’s language and in the other one', async () => {
  hospital(routes());
  const d = await label.load(EN, row());
  assert.equal(fact(d, 'Medicine'), 'Amoxicillin · capsule');
  assert.equal(fact(d, 'Patient'), 'Test Person · SPH-0000001');
  assert.equal(fact(d, 'Take'), '500 mg, by mouth, three times a day, for 7 days');
  assert.equal(fact(d, 'Lot'), 'L-1 · 31/01/2099');
  assert.equal(fact(d, 'Quantity'), '21 capsule');
  assert.deepEqual(d.text, ['Prendre : 500 mg, par voie orale, 3 fois par jour, pendant 7 jours', 'NOT YET HANDED OVER']);
  hospital(routes({ status: 'HANDED_OVER' }));
  const f = await label.load(FR, row());
  assert.equal(fact(f, 'Take'), '500 mg, par voie orale, 3 fois par jour, pendant 7 jours');
  assert.deepEqual(f.text, ['Take: 500 mg, by mouth, three times a day, for 7 days']);
});
test('one missing or unknown direction: no label', async () => {
  for (const o of [{ dose: null }, { dose: { value: '500', unitCode: 'XX' } }, { dose: { value: '0', unitCode: 'MG' } }, { dose: { value: '500' } }, { route: null }, { route: { code: 'TO_CONFIRM' } }, { route: { code: 'SOMEWHERE' } }, { frequency: null }, { frequency: { code: 'Q36H' } },
    { duration: null }, { duration: { value: '7', unitCode: '??' } }, { asNeeded: undefined }, { asNeeded: null }]) await refused({}, o);
});
test('directions of another version, patient, medicine or prescription no longer signed: no label', async () => {
  for (const o of [{ version: 3 }, { version: undefined }, { patientId: MED2 }, { orderId: MED2 }, { formularyEntryId: MED2 }, { formularyEntryId: null }, { status: 'DRAFT' }, { status: 'HELD' }, { status: 'DISCONTINUED' }]) await refused({}, o);
});
test('stopped, on hold, replaced, refused, returned, given in error or a batch that must not be given: no label', async () => {
  for (const d of [{ stopRequested: true }, { stopRequested: undefined }, { holds: [{ status: 'ACTIVE' }] }, { substitutionId: MED2 }, { status: 'DENIED' }, { status: 'CONSUME_PENDING' }, { status: 'RESERVATION_RELEASED' }, { givenInError: [{ reason: 'x' }] }, { batchNo: '' }, { expiryDate: null }, { expiryDate: '2020-01-01' }, { productCode: MED2 }]) await refused(d);
  await refused({}, {}, { [`GET ${P}/stock`]: [{ batchId: BATCH, status: 'RECALLED' }] });
});
test('what cannot be read is never filled in: no label', async () => {
  await refused({}, {}, { [`GET clinical/medication/orders/${ORDER}`]: [403, {}] });
  await refused({}, {}, { 'GET clinical/clinical/patients/names': [403, {}] });
  await refused({}, {}, { [`GET ${P}/stock`]: [500, {}] });
  assert.equal((await refused({}, {}, {}, row({ latestDispenseId: null }))).length, 0);
});
test('a single dose needs no number of days; a dose as needed says so', () => {
  assert.equal(directions(rx({ frequency: { code: 'STAT' }, duration: null }), 'en'), '500 mg, by mouth, at once, a single dose');
  assert.equal(directions(rx({ frequency: { code: 'STAT' }, duration: { value: '1', unitCode: '??' } }), 'en'), null);
  assert.equal(directions(rx({ asNeeded: true, dose: { value: '0.5', unitCode: 'TABLET' } }), 'fr'), '0,5 comprimé, par voie orale, 3 fois par jour si besoin, pendant 7 jours');
});
test('counselling prints the label of its own dispensing', async () => {
  hospital(routes({ status: 'HANDED_OVER' }));
  assert.match(fact(await SCREENS['w-counselling'].rowActions['Medicine label'].load(EN, { id: 'c', title: '', raw: { dispenseId: DISP, orderRef: ORDER, patientRef: P1 } }), 'Take'), /three times a day/);
});
test('the prescription shows the directions, or points to the signed one when they are not complete', async () => {
  const w = SCREENS['w-prescription-queue'].rowActions.Prescription;
  hospital(routes());
  assert.equal(fact(await w.load(EN, row()), 'Directions'), '500 mg, by mouth, three times a day, for 7 days');
  hospital(routes({}, { duration: null }));
  const d = await w.load(EN, row());
  assert.ok(!fact(d, 'Directions'));
  assert.match(d.text[0], /signed prescription/);
});
test('the full profile: who, allergies and prescriptions of this patient only; allergies that cannot be read are never called none', async () => {
  const w = SCREENS['w-medication-review'].rowActions['Open full profile'], A = `GET clinical/clinical/patients/${P1}/allergies`, q = { [`GET ${P}/queue`]: [{ patientRef: P1, productCode: MED, quantity: '21', unit: 'Capsule', suppliedQuantity: '0' }, { patientRef: MED2, productCode: MED2, quantity: '9', unit: 'Tablet' }] };
  hospital(routes({}, {}, { ...q, [A]: { assessmentState: 'HAS_ALLERGIES', entries: [{ substance: { display: 'Penicillin' }, criticality: 'high' }] } }));
  const d = await w.load(EN, row());
  assert.equal(fact(d, 'Allergies'), 'Penicillin (high risk)');
  assert.equal(d.lines.length, 1);
  assert.match(d.lines[0][0], /^Amoxicillin/);
  hospital(routes({}, {}, { ...q, [A]: [403, {}] }));
  assert.match(fact(await w.load(EN, row()), 'Allergies'), /^Could not be read/);
  hospital(routes({}, {}, { ...q, [A]: { assessmentState: 'NOT_ASSESSED', entries: [] } }));
  assert.match(fact(await w.load(EN, row()), 'Allergies'), /^Not asked yet/);
  hospital(routes({}, {}, { ...q, [A]: { assessmentState: 'NO_KNOWN_ALLERGIES', entries: [] } }));
  assert.equal(fact(await w.load(EN, row()), 'Allergies'), 'No known allergy');
});
test('on every pharmacy page the drawn buttons are joined, and the label asks for the right to read the prescription', () => {
  for (const id of ['dispense', 'w-prescription-queue', 'w-patient-medications', 'w-medication-review', 'w-counselling'])
    for (const b of buttonsOf('pharmacist', id, SPEC.screens[`pharmacist:${id}`], 'record')) {
      assert.notEqual(b.target.kind, 'missing', `${id}: ${b.key}`);
      if (/medicine label/i.test(b.key)) assert.deepEqual(b.target.wire.needs, ['pharmacy.read+medication:read']);
      if (b.key === 'Open full profile') assert.deepEqual(b.target.wire.needs, ['pharmacy.read+patient:read']);
    }
});
