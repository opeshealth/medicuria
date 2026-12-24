/** The maternity route as today's clinical service takes it: closed bodies (MaternityHttpHandler) and limits (MaternityRules, V524, V1242). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/doctor.ts');
const P = '11111111-1111-4111-8111-111111111111', X = '33333333-3333-4333-8333-333333333333', M = 'clinical/clinical/maternity', mat = ctx('maternity');
const CHECK = 'Postnatal check|Contrôle après la naissance';
/** Required and optional fields of each route, copied from MaternityHttpHandler. */
const FIELDS = {
  pregnancies: ['commandId patientId gravida para', 'dueDate bloodGroup'], background: ['commandId expectedVersion hivStatus', 'risk dueDate bloodGroup'],
  visits: ['commandId bloodPressure weightKg nextVisitOn', 'fundalHeightCm fetalHeartRate note'], labours: ['commandId pregnancyId bed membranes', ''],
  readings: ['commandId dilationCm fetalHeartRate contractionsPer10Min bloodPressure', 'note takenAt'],
  birth: ['commandId mode outcome babySex weightGrams apgar1 apgar5 bloodLossMl placentaComplete', 'perineum bornAt lastBaby additionalBaby'],
  checks: ['commandId mother baby', 'bloodLossMl bloodPressure pulse temperatureC'], notification: ['commandId', ''], 'tag-check': ['commandId motherChecked tagApplied', ''], care: ['commandId care', ''],
};
async function sendTo(path, screen, label, values, raw = {}, desk = mat, of = 'rowActions') {
  const calls = hospital({ [`POST ${M}/${path}`]: { pregnancyId: X }, [`POST ${M}/pregnancies/${X}/background`]: {}, [`POST ${M}/births/${X}/care`]: {}, [`GET ${M}/newborns`]: { items: [{ newbornId: X, birthId: X }] } });
  const f = SCREENS[screen][of][label], row = of === 'rowActions' ? { id: X, title: 't', raw } : null;
  assert.deepEqual(f.check?.(values, desk, row) ?? [], [], `${label}: the phone stops it`);
  await f.submit({ values, row, key: KEY, ctx: desk });
  const posts = calls.filter((c) => c.method === 'POST');
  for (const c of posts) {
    const [need, may] = FIELDS[c.path.split('/').at(-1)].map((s) => s.split(' ').filter(Boolean)), sent = Object.keys(c.body);
    assert.deepEqual(need.filter((k) => !sent.includes(k)), [], `${label}: missing`); assert.deepEqual(sent.filter((k) => ![...need, ...may].includes(k)), [], `${label}: not taken`);
  }
  return posts[0].body;
}

test('every step from the pregnancy to the check after birth sends only what the service takes', async () => {
  await sendTo('pregnancies', 'w-antenatal-anc-', 'Register a pregnancy', { 0: P, 1: '', 2: '1', 3: '1', 4: 'O+', 5: 'Not tested', 6: 'High', 7: 'Twins' }, {}, mat, 'actions');
  await sendTo(`pregnancies/${X}/visits`, 'w-antenatal-anc-', 'Record visit', { 0: '64', 1: '24', 2: '120/80', 3: '140', 4: '01/01/2099', 5: 'Rest' }, { pregnancyId: X });
  await sendTo('labours', 'w-antenatal-anc-', 'Admit to labour|Entrée en travail', { 0: '3', 1: 'Broken, clear' }, { pregnancyId: X });
  await sendTo(`labours/${X}/readings`, 'w-labour-ward', 'Record partograph', { 0: '140', 1: '6', 2: '3', 3: '120', 4: '80', 5: 'Clear' }, { labourId: X });
  const birth = { 0: 'Normal birth', 1: 'Born alive', 2: 'Male', 3: '3,2', 4: '8', 5: '9', 6: '300', 7: 'Yes', 8: '00:01', 9: 'No' };
  const b = await sendTo(`labours/${X}/birth`, 'w-labour-ward', 'Record the birth', birth, { labourId: X, babies: 0 });
  assert.equal(b.weightGrams, 3200); assert.equal(b.lastBaby, true); assert.ok(Date.parse(b.bornAt) <= Date.now());
  assert.equal((await sendTo(`labours/${X}/birth`, 'w-labour-ward', 'Record the birth', birth, { labourId: X, babies: 1 })).additionalBaby, true);
  await sendTo(`newborns/${X}/tag-check`, 'w-mat-newborns', 'Check mother and tags', { 0: X, 1: 'yes', 2: 'yes' }, {}, mat, 'actions');
  await sendTo(`births/${X}/notification`, 'w-births', 'Register birth', { 0: 'Baby', 1: 'yes' }, { birthId: X, babyName: 'Baby' });
  await sendTo(`births/${X}/checks`, 'w-mat-newborns', 'Newborn check', { 0: X, 1: '3200', 2: '36.8', 3: 'Breast', 4: 'Yes', 5: 'Well' }, {}, mat, 'actions');
  await sendTo(`births/${X}/checks`, 'w-births', CHECK, { 0: '200', 1: '110/70', 2: '80', 3: 'Firm', 4: 'Started', 5: 'Breathing well, warm' }, { birthId: X });
  const r = await sendTo(`births/${X}/checks`, 'w-obs-after', 'Postnatal review', { 0: X, 1: 'Normal', 2: '120/80', 3: '37.25', 4: 'Yes', 5: 'Well', 6: 'Home\ntomorrow' }, {}, ctx('obstetrician'), 'actions');
  assert.equal(r.temperatureC, 37.3); assert.equal(r.bloodPressure, '120/80');
});
test('a mother in shock can be written down: the phone takes every figure the service takes', async () => {
  const check = (bp) => SCREENS['w-births'].rowActions[CHECK].check({ 0: '1500', 1: bp, 2: '140', 3: 'Soft', 4: 'Not breastfeeding', 5: 'Breathing well, warm' }, mat, null).length;
  assert.equal(check('45/25'), 0); assert.equal(check('39/20'), 1); assert.equal(check('80/80'), 1);
  const reading = (fhr) => SCREENS['w-labour-ward'].rowActions['Record partograph'].check({ 0: fhr, 1: '6', 2: '3', 3: '120', 4: '80', 5: 'Clear' }).length;
  assert.equal(reading('260'), 0); assert.equal(reading('261'), 1);
});
test('an admission from the consultation carries the ward asked, and a reason no longer than the bed service takes', async () => {
  const { requestAdmission } = await app('src/doctor/consultEncounter.ts'), path = `clinical/clinical/adt/encounters/${X}/admission-request`;
  const calls = hospital({ [`GET clinical/clinical/patients/${P}/encounters/${X}/summary`]: { admissionRequested: true, revision: 3 }, [`POST ${path}`]: {} });
  await requestAdmission({ patientId: P, encounterId: X }, 3, 'a'.repeat(1500), 'Maternity', X);
  const b = calls.find((c) => c.path === path).body;
  assert.equal(b.wardId, X); assert.ok(b.reason.length <= 1000); assert.match(b.reason, / — Maternity$/);
});
