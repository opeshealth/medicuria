/** Telling the doctor: the sender learns whether the message left. The hospital-wide emergency buttons, which nobody tries on a real hospital. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { ASK_AFTER_MS } = await app('src/drawn/wire/doctor/common.ts');
const { SCREENS: WARD } = await app('src/drawn/wire/ward.ts');
const { SCREENS: DOCTOR } = await app('src/drawn/wire/doctor.ts');
const { SCREENS: SHARED } = await app('src/drawn/wire/shared.ts');
const { mayUse } = await app('src/drawn/access.ts');
ASK_AFTER_MS.splice(0, 3, 1, 1, 1);
const P = '11111111-1111-4111-8111-111111111111', E = '33333333-3333-4333-8333-333333333333', X = '44444444-4444-4444-8444-444444444444';
const SEND = 'POST clinical/clinical/nursing/doctor-reports', SEEN = `GET clinical/clinical/nursing/doctor-reports/${X}`;
const go = (form, values, row = null, lang = 'en') => form.submit({ values, row, key: KEY, ctx: ctx('ward_nurse', lang) });
const ways = {
  'nurse, vital signs': [WARD['w-vitals-due'].actions['Tell the doctor'], { 0: `${P}~${E}`, 1: 'Very pale' }],
  'nurse, in-patients': [DOCTOR['ward_nurse:w-inpatients'].actions['Tell the doctor'], { 0: P, 1: 'Very pale' }],
  'labour ward': [DOCTOR['w-labour-ward'].rowActions['Call the doctor'], { 0: 'Very pale' }, { id: P, title: '', raw: { patientId: P } }],
};

for (const [name, [form, values, row]] of Object.entries(ways)) test(`${name}: sent once; the sender is told whether it left`, async () => {
  let asked = 0;
  let calls = hospital({ [SEND]: [201, { reportId: X, replay: false }], [SEEN]: () => (++asked < 2 ? { reportId: X, deliveredAt: null } : { reportId: X, deliveredAt: '2026-12-24T09:00:00Z' }) });
  assert.match((await go(form, values, row)).message, /^Sent to the doctor on duty/);
  assert.equal(calls.filter((c) => c.method === 'POST').length, 1);
  assert.equal(calls[0].body.kind, 'WARD_CONCERN');
  assert.equal(calls[0].body.note, 'Very pale');
  calls = hospital({ [SEND]: [201, { reportId: X }], [SEEN]: { reportId: X, deliveredAt: null } });
  assert.match((await go(form, values, row)).message, /NOT confirmed.*Call the doctor now.*\|.*NON confirmé.*Appelez le médecin maintenant/);
  assert.equal(calls.filter((c) => c.method === 'GET').length, 3);
  // The answer is lost, or this job may not read it: never "sent".
  for (const answer of ['no answer', [403, {}], [500, {}]]) {
    hospital({ [SEND]: [201, { reportId: X }], [SEEN]: answer });
    assert.match((await go(form, values, row)).message, /NOT confirmed/);
  }
  hospital({ [SEND]: [403, { code: 'permission_denied' }] });
  await assert.rejects(go(form, values, row), (e) => e.status === 403);
});

// ---------------------------------------------------------------- the whole hospital: checked here, never tried on the demonstration

const STATUS = 'operations/operations/M29/emergency-status';
const java = (f) => readFileSync(new URL(`../../../services/operations-core/src/main/java/org/medicuria/operations/${f}.java`, import.meta.url), 'utf8');
const listOf = (src, name) => [...new RegExp(`${name}=(?:List|Set)\\.of\\(([^)]*)\\)`).exec(src)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const record = (src, name) => new RegExp(`record ${name}\\(([^)]*)\\)`).exec(src)[1].split(',').map((x) => x.trim().split(' ').pop());

test('emergency status: every body fits what the service takes', async () => {
  const src = java('EmergencyStatus'), fields = record(src, 'Change'), levels = listOf(src, 'LEVELS'), kinds = listOf(src, 'KINDS');
  const now = { level: 'NORMAL', version: 3, canDeclare: true }, row = { id: 'now', title: '', raw: now };
  const mass = WARD['w-er-mass'].actions, one = SHARED['w-emergency-status'].rowActions['Declare an incident'];
  const sends = [[mass['Declare incident alert'], { 0: 'FIRE', 1: 'Kitchen fire', 2: 'Block B', 3: '4' }, null, 'ALERT'], [mass['Declare mass casualty'], { 0: 'ROAD_TRAFFIC', 1: 'Bus crash', 2: 'Many wounded', 3: '20', 4: 'Yes' }, null, 'MASS_CASUALTY'],
    ...[['Fire', 'ALERT'], ['Outbreak', 'ALERT'], ['Mass casualty', 'MASS_CASUALTY']].map(([k, l]) => [one, { 0: k, 1: 'Something happened' }, row, l])];
  for (const [form, values, r, level] of sends) {
    const calls = hospital({ [`GET ${STATUS}`]: now, [`POST ${STATUS}`]: { ...now, level, version: 4 } });
    await go(form, values, r);
    const [{ body }] = calls.filter((c) => c.method === 'POST');
    assert.deepEqual(Object.keys(body).filter((k) => !fields.includes(k)), []);
    assert.ok(levels.includes(body.level) && kinds.includes(body.kind));
    assert.deepEqual([body.level, body.expectedVersion, body.commandId], [level, 3, KEY]);
    assert.ok(body.reason.length >= 5 && body.reason.length <= 300 && body.incident.length <= 120);
    for (const status of [403, 409]) { hospital({ [`GET ${STATUS}`]: now, [`POST ${STATUS}`]: [status, { error: 'refused' }] }); await assert.rejects(go(form, values, r), (e) => e.status === status); }
    hospital({ [`GET ${STATUS}`]: now, [`POST ${STATUS}`]: 'no answer' });
    await assert.rejects(go(form, values, r), (e) => e.status === 0);
  }
});
test('emergency status: who may start one may also declare a mass casualty; others see neither', () => {
  const { actions } = WARD['w-er-mass'];
  for (const l of ['Declare incident alert', 'Declare mass casualty']) {
    assert.equal(mayUse(actions[l].needs, ['m29:emergency_start']), true, l);
    assert.equal(mayUse(actions[l].needs, ['m29:emergency_declare']), true, l);
    assert.equal(mayUse(actions[l].needs, ['m29:casualty_record']), false, l);
  }
});
test('update casualty: every colour is one the service knows; a refusal is never shown as saved', async () => {
  const src = java('CasualtyBoard'), tags = listOf(src, 'TAGS'), fields = record(src, 'Command'), form = SHARED['w-casualty-board'].rowActions['Update casualty'];
  const row = { id: X, title: '', raw: { casualtyId: X, version: 2 } }, path = `POST operations/operations/M29/casualties/${X}/commands`;
  for (const o of form.fields[0].o) {
    const calls = hospital({ [path]: { casualtyId: X, version: 3 } });
    await go(form, { 0: o.split('|')[0] }, row);
    assert.deepEqual(Object.keys(calls[0].body).filter((k) => !fields.includes(k)), []);
    assert.ok(tags.includes(calls[0].body.triageTag));
    assert.deepEqual([calls[0].body.action, calls[0].body.expectedVersion, calls[0].body.commandId], ['TRIAGE', 2, KEY]);
  }
  for (const status of [403, 409]) { hospital({ [path]: [status, { error: 'incident_closed' }] }); await assert.rejects(go(form, { 0: 'Red' }, row), (e) => e.status === status); }
});
