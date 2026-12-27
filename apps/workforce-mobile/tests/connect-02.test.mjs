/** The phone follows the control panel: batch, expiry and body site of a dose, usual ranges of the vital signs, ways of arriving. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { app, ctx, hospital } from './bench.mjs';

const { batchAsked, doseDetails, routeUse, sitesFor } = await app('src/ward/doseDetails.ts');
const { followVitalRanges, setVitalRanges, vitalFlag } = await app('src/doctor/vitals.ts');
const { SCREENS } = await app('src/drawn/wire/ward.ts');
const ARM = { system: 'urn:s', code: 'ARM_L', en: 'Left arm', fr: 'Bras gauche', uses: ['INJECTION'] }, HAND = { system: 'urn:s', code: 'HAND_R', en: 'Right hand', fr: 'Main droite', uses: ['VEIN'] };
const dose = (code) => ({ route: { system: 'urn:r', code } }), typed = (batch = '', expiry = '', site = '') => ({ batch, expiry, site });
const DAY = '2026-12-27';

test('a dose needs batch and expiry unless the hospital switched them off', () => {
  const on = { administrationSites: [], batchAndExpiryRequired: true }, off = { ...on, batchAndExpiryRequired: false };
  assert.equal(batchAsked({}), true);
  assert.deepEqual(doseDetails(on, dose('PO'), typed(), DAY), { problem: 'batch' });
  assert.deepEqual(doseDetails(on, dose('PO'), typed('L1', '13/2027'), DAY), { problem: 'batch' });
  assert.deepEqual(doseDetails(on, dose('PO'), typed(' L1 ', '12/2026'), DAY), { details: { batchNumber: 'L1', productExpiry: '2026-12' } });
  assert.deepEqual(doseDetails(off, dose('PO'), typed(), DAY), { details: {} });
  assert.deepEqual(doseDetails(off, dose('PO'), typed('L1', '11/2026'), DAY), { problem: 'expired' });
});
test('an injection needs one of the hospital’s places on the body; a tablet none', () => {
  const pick = { administrationSites: [ARM, HAND], batchAndExpiryRequired: false };
  assert.deepEqual(['IV', 'IM', 'PO', 'XX', null].map(routeUse), ['VEIN', 'INJECTION', 'NONE', 'UNKNOWN', 'UNKNOWN']);
  assert.deepEqual(sitesFor(pick, dose('IM')), [ARM]);
  assert.deepEqual(doseDetails(pick, dose('IM'), typed(), DAY), { problem: 'site' });
  assert.deepEqual(doseDetails(pick, dose('IM'), typed('', '', 'HAND_R'), DAY), { problem: 'site' });
  assert.deepEqual(doseDetails(pick, dose('IV'), typed('', '', 'HAND_R'), DAY), { details: { site: { system: 'urn:s', code: 'HAND_R' } } });
  assert.deepEqual(doseDetails(pick, dose('PO'), typed(), DAY), { details: {} });
});
test('vital signs are high or low by the hospital’s own ranges, read once a minute', async () => {
  assert.equal(vitalFlag('hr', 110, 40), 'high');
  const calls = hospital({ 'GET clinical/triage/consultation-arrivals/settings': { vitalRanges: ['HR:156:1800:50:120', 'HR:0:12:100:160', 'HR:PREGNANT:60:110'] } });
  await followVitalRanges(); await followVitalRanges();
  assert.equal(calls.length, 1);
  assert.deepEqual([vitalFlag('hr', 110, 40), vitalFlag('hr', 121, 40), vitalFlag('hr', 45, 40), vitalFlag('hr', 90, 0), vitalFlag('spo2', 88, 40)], [null, 'high', 'low', 'low', 'low']);
  setVitalRanges([]);
  assert.equal(vitalFlag('hr', 110, 40), 'high');
});
test('arrival: the ways the hospital chose are offered, the drawn ones when they cannot be read', async () => {
  const form = SCREENS['w-er-patients'].actions['Register arrival'], field = form.fields.find((f) => String(f.l).startsWith('Came by'));
  const offered = async () => (await field.options(ctx('emergency'), null)).map((o) => o.value);
  hospital({ 'GET clinical/triage/emergency/settings': { settings: { arrivalModes: ['AMBULANCE', 'REFERRAL', 'TAXI'] } } });
  assert.deepEqual(await offered(), ['Ambulance', 'REFERRAL', 'TAXI']);
  hospital({ 'GET clinical/triage/emergency/settings': [403, {}] });
  assert.deepEqual(await offered(), ['Walked', 'Family', 'Ambulance', 'Police']);
});
test('a dose is never impossible: not known, with a reason, goes through', () => {
  const pick = { administrationSites: [ARM], batchAndExpiryRequired: true };
  assert.deepEqual(doseDetails(pick, dose('IM'), typed(), DAY, 'Label torn'), { details: { notKnownReason: 'Label torn' } });
  assert.deepEqual(doseDetails(pick, dose('IM'), typed(), DAY, ' '), { problem: 'reason' });
  assert.deepEqual(doseDetails(pick, dose('IM'), typed('L1', '11/2026'), DAY, 'Label torn'), { problem: 'expired' });
});
const PT = '11111111-1111-4111-8111-111111111111', VISIT = '33333333-3333-4333-8333-333333333333', FROM = '44444444-4444-4444-8444-444444444444', TO = '55555555-5555-4555-8555-555555555555', WARD = '66666666-6666-4666-8666-666666666666';
const ward = (settings = true) => hospital({
  'GET clinical/clinical/wards/occupancy': { wards: [{ wardId: WARD, name: 'Ward', free: 1 }] },
  [`GET clinical/clinical/wards/${WARD}/beds`]: { beds: [{ bedId: FROM, status: 'IN_SERVICE', encounterId: VISIT, assignmentId: PT, meta: { evs: 'CLEAN', iso: 'AIRBORNE', cohort: 'ANY', acuity: 'STANDARD', expectedDischarge: '' }, metaRevision: 2 }, { bedId: TO, status: 'IN_SERVICE', encounterId: null, assignmentId: null, meta: null, metaRevision: 0 }] },
  'GET clinical/clinical/adt/ward-observation-settings': { values: { isolationWarning: settings } },
  [`POST clinical/clinical/encounters/${VISIT}/bed-transfer`]: {}, [`POST clinical/clinical/beds/${TO}/assignments`]: {}, [`POST clinical/clinical/beds/${TO}/meta`]: {},
});
const sentTo = (calls, end) => calls.filter((c) => c.method === 'POST' && c.path.endsWith(end));
const { SCREENS: DOCTOR } = await app('src/drawn/wire/index.ts');
const nurse = DOCTOR['ward_nurse:w-inpatients'];
const press = (form, values, n) => form.submit({ values, row: { id: VISIT, title: '', raw: { patientId: PT, encounterId: VISIT } }, key: `9c5b94b1-35ad-49bb-b118-00000000000${n}`, ctx: ctx('ward_nurse') });
test('leaving an isolation bed for an ordinary one is said first; the second press goes on', async () => {
  const calls = ward(), move = () => press(nurse.rowActions['Move to another bed'], { 0: TO, 1: 'Change of bed only' }, 1);
  await assert.rejects(move(), /isolation bed \(airborne\)/);
  assert.equal(sentTo(calls, '/bed-transfer').length, 0);
  await move();
  assert.equal(sentTo(calls, '/bed-transfer').length, 1);
  const off = ward(false);
  await press(nurse.rowActions['Move to another bed'], { 0: TO, 1: 'Change of bed only' }, 2);
  assert.equal(sentTo(off, '/bed-transfer').length, 1);
});
test('a first bed: the need for isolation is asked, warned about and noted on the bed', async () => {
  const calls = ward(), give = (need) => press(nurse.actions['Give a bed|Donner un lit'], { 0: `${PT}~${VISIT}`, 1: TO, 2: need }, 3);
  await assert.rejects(give('CONTACT'), /needs isolation \(contact\)/);
  await give('CONTACT');
  assert.equal(sentTo(calls, '/assignments').length, 1);
  assert.deepEqual([sentTo(calls, '/meta')[0].body.iso, sentTo(calls, '/meta')[0].body.expectedRevision], ['CONTACT', 0]);
  const plain = ward();
  await give('NONE');
  assert.deepEqual([sentTo(plain, '/assignments').length, sentTo(plain, '/meta').length], [1, 0]);
});
