/** The shared pages against the hospital's services as they are read in services/**: numbers, refusals and times. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/shared.ts');
const { searchBody } = await app('src/drawn/wire/shared/registry.ts');
const { ageYears } = await app('src/drawn/wire/shared/patients.ts');
const { utcTime } = await app('src/drawn/wire/shared/office.ts');
const { hospitalInstant, hospitalToday, showDateTime, showTime } = await app('src/drawn/wire/util.ts');
const { runCreate, loadRows } = await app('src/drawn/register20-api.ts');
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const c = ctx('nurse'), send = (a, values, raw, x = c) => a.submit({ values, row: raw && { id: 'r', title: 't', raw }, key: KEY, ctx: x });
const said = (words) => (e) => e.status === 422 && words.test(e.message);
const directory = { items: [{ id: U(2), userRef: U(20), displayName: 'Other Nurse', department: 'Ward A' }] };
const person = (o) => ({ patientId: U(1), legalName: 'Awa', dateOfBirth: '2019-05-02', estimatedAgeYears: null, administrativeSex: 'FEMALE', identityStatus: 'VERIFIED', patientNumber: 'SPH-0000123', ...o });

test('the number on the card finds the patient; the older reference, telephone and name still do', () => {
  for (const q of ['SPH-0000123', 'sph 123', 'SPH123', '0000123', '123']) assert.deepEqual(searchBody(q), { patientNumber: q });
  assert.deepEqual(searchBody('3F2A9C1D'), { recordPrefix: '3f2a9c1d' });
  assert.deepEqual(searchBody('677 12 34 56'), { phone: '677123456' });
  assert.deepEqual(searchBody('677123456'), { phone: '677123456' });
  assert.deepEqual(searchBody('Awa Ngo'), { legalName: 'Awa Ngo' });
  assert.deepEqual(searchBody('24/12/1990'), { dateOfBirth: '1990-12-24' });
  assert.equal(searchBody('000'), null);
});
test('lists and the card show the number of the hospital, and the short reference only without one', async () => {
  hospital({ 'GET clinical/clinical/patients': { items: [person(), person({ patientId: U(3).replace('00000000', 'abcdef12'), patientNumber: null })] } });
  const w = SCREENS['w-patients'], rows = await w.list.load(c);
  assert.match(rows[0].sub, /SPH-0000123/); assert.match(rows[1].sub, /ABCDEF12/);
  assert.equal((await w.rowActions['Patient card'].load(c, rows[0])).number, 'SPH-0000123');
});
test('consent carries the age, and a child’s consent without a guardian is explained', async () => {
  const routes = { 'POST privacy/privacy/care-consents': {} }, calls = hospital(routes), a = SCREENS['px-consent'].rowActions['Patient consent'];
  await send(a, { 0: 'Agrees to care', 1: 'The patient' }, person({ dateOfBirth: '1980-01-01' }));
  assert.ok(calls[0].body.subjectAgeYears >= 46);
  await send(a, { 0: 'Agrees to care', 1: 'The patient' }, person({ dateOfBirth: null }));
  assert.equal('subjectAgeYears' in calls[1].body, false);
  routes['POST privacy/privacy/care-consents'] = [400, { error: 'guardian_required' }];
  await assert.rejects(send(a, { 0: 'Agrees to care', 1: 'The patient' }, person()), said(/child/));
  assert.equal(ageYears({ dateOfBirth: '2008-12-24', estimatedAgeYears: null }, '2026-12-23'), 17);
  assert.equal(ageYears({ dateOfBirth: '2008-12-23', estimatedAgeYears: null }, '2026-12-23'), 18);
});
test('a visit for a patient recorded as deceased is refused in plain words', async () => {
  hospital({ 'POST clinical/triage/consultation-arrivals': [409, { status: 409, code: 'patient_deceased' }] });
  await assert.rejects(send(SCREENS['w-patients'].rowActions['Start a visit today'], { 0: U(5) }, person(), ctx('reception', 'fr')), said(/décédé/));
});
test('a message from a colleague can be answered; one from a service of the hospital cannot', async () => {
  const mail = (o) => ({ item_id: U(90), title: 'Hello', body: 'Hello', state: 'DELIVERED', created_at: '2026-12-23T06:00:00Z', ...o });
  const calls = hospital({ 'GET hr/hr/staff-directory': directory, 'GET operations/operations/connectors/M37/sent': [], 'POST operations/operations/connectors/M37/compose': {},
    'GET operations/operations/connectors/M37/inbox': [mail({ sender_ref: U(20) }), mail({ item_id: U(91), sender_ref: U(99) })] });
  const w = SCREENS['w-messages'], rows = await w.list.load(ctx('reception')), reply = w.rowActions.Reply;
  const [known, service] = [U(90), U(91)].map((id) => rows.find((r) => r.raw.item_id === id));
  assert.match(known.sub, /Other Nurse/);
  assert.deepEqual([reply.when(known), reply.when(service)], [true, false]);
  await reply.submit({ values: { 0: 'Yes' }, row: known, key: KEY, ctx: ctx('reception') });
  assert.equal(calls.at(-1).body.recipientRef, `staff:${U(20)}`);
});
test('leave and swap refusals say the reason', async () => {
  const routes = { 'POST hr/hr/me/leave-requests': [409, { error: 'insufficient_leave' }], 'GET hr/hr/me/profile': { linked: true, employment: { id: U(1) } }, 'POST hr/hr/roster-swaps': [409, { error: 'roster_conflict' }] };
  hospital(routes);
  const ask = SCREENS['w-my-leave'].actions['Request leave'], days = { 0: '04/01/2027', 1: '08/01/2027', 2: U(8) };
  await assert.rejects(send(ask, days), said(/enough days/));
  await assert.rejects(send(SCREENS['w-my-shifts'].rowActions['Ask to swap'], { 0: U(2), 1: 'Family event' }, { id: U(5) }), said(/on leave/));
  routes['POST hr/hr/me/leave-requests'] = [409, { error: 'something_else' }];
  await assert.rejects(send(ask, days), (e) => e.status === 409);
});
test('family leave is found under the name the hospital gave it', async () => {
  const calls = hospital({ 'POST hr/hr/me/leave-requests': { id: U(7) } });
  await runCreate('r20-leave', ['', '2027-01-04', '2027-01-05'], [2], KEY, 'en', { leaveTypes: [{ id: U(8), code: 'ANNUAL' }, { id: U(9), code: 'COMPASSIONATE' }] });
  assert.equal(calls.at(-1).body.leaveTypeId, U(9));
});
test('a handover stopped by human resources or by the roster rule says so', async () => {
  const path = `POST clinical/clinical/nursing/handovers/${U(6)}/acknowledge`, routes = { [path]: [403, { code: 'withheld_by_hr' }] };
  hospital(routes);
  const go = () => send(SCREENS['w-handover'].rowActions['Accept handover'], { 0: 'Yes' }, { kind: 'patient', h: { handoverId: U(6), status: 'SUBMITTED' } });
  await assert.rejects(go(), said(/Human resources/));
  routes[path] = [403, { code: 'handover_needs_shift' }];
  await assert.rejects(go(), said(/published shift/));
});
test('only a person who may declare an emergency gets the button', () => {
  const { when } = SCREENS['w-emergency-status'].rowActions['Declare an incident'], now = (canDeclare) => ({ id: 'now', raw: { level: 'NORMAL', canDeclare } });
  assert.deepEqual([when(now(true)), when(now(false))], [true, false]);
});
test('hospital time and UTC, both ways, also around midnight', () => {
  assert.equal(hospitalInstant('24/12/2026', '00:30'), '2026-12-23T23:30:00.000Z');
  assert.match(showTime('2026-12-23T23:30:00Z', 'fr'), /^00[:h ]+30/);
  assert.equal(hospitalToday(new Date('2026-12-23T23:30:00Z')), '2026-12-24');
  assert.equal(hospitalToday(new Date('2026-12-23T22:59:00Z')), '2026-12-23');
  assert.equal(utcTime('2026-12-23 23:30:00.123'), '2026-12-23T23:30:00.123Z');
  assert.equal(utcTime('2026-12-24T00:30:00+01:00'), '2026-12-24T00:30:00+01:00');
  assert.equal(showDateTime(utcTime('2026-12-23 23:30:00.123'), 'en'), showDateTime('2026-12-24T00:30:00+01:00', 'en'));
});
test('the waiting-room page reads the points under the name the service gives them', async () => {
  const point = { pointId: U(5), nameEn: 'General medicine', nameFr: 'Médecine générale', door: '3B' };
  hospital({ 'GET clinical/triage/queue-calls/points': { points: [point] }, [`GET clinical/triage/queue-calls/display/${U(5)}`]: { point, called: [{ callId: U(6), queueNumber: 'A-12', door: '3B', outcome: null, stage: 'CONSULTATION' }], waiting: 4 } });
  const rows = await loadRows('r20-queuedisplay', 'en');
  assert.deepEqual(rows.map((r) => r.cells[0]), ['A-12', '4']);
});

const { criticalValue } = await app('src/consult/results.ts');
const { P, deskDefaults, roleDefaults } = await app('src/medicuria/permissions.ts');
const { CODES } = await app('src/stores/codes.ts');
test('a critical value says when it is not validated, corrected or withdrawn', () => {
  const n = { notificationId: U(3), value: '7.1', unit: 'mmol/L' };
  assert.equal(criticalValue(n, 'en'), '7.1 mmol/L');
  assert.match(criticalValue({ ...n, resultState: 'NOT_VALIDATED' }, 'en'), /not yet validated/);
  assert.match(criticalValue({ ...n, resultState: 'NOT_VALIDATED' }, 'fr'), /pas encore validé/);
  assert.match(criticalValue({ ...n, resultState: 'REPLACED', replacedByValue: '4.1', replacedByUnit: 'mmol/L' }, 'en'), /corrected to 4\.1 mmol\/L/);
  assert.match(criticalValue({ ...n, resultState: 'REPLACED', replacedByKind: 'NOT_PERFORMED' }, 'en'), /withdrawn/);
});
test('a desk is offered only what its job may do', () => {
  assert.ok(!roleDefaults('nurse').includes(P.noteSign) && !roleDefaults('ward_nurse').includes(P.noteSign));
  assert.ok(!roleDefaults('doctor').includes(P.apptArrive) && roleDefaults('doctor').includes(P.referralAttend) && roleDefaults('doctor').includes(P.labCriticalAck));
  assert.ok(roleDefaults('lab').includes(P.labCriticalCall) && !roleDefaults('lab').includes(P.labCriticalAck));
  assert.ok(deskDefaults('reception').includes(P.apptArrive) && !deskDefaults('buyer').includes(P.procApprove));
  for (const role of ['doctor', 'nurse', 'ward_nurse', 'lab', 'admin']) assert.ok(roleDefaults(role).every(Boolean), role);
});
test('the transport refusals are said in both languages', () => {
  for (const code of ['cancellation_approval_required', 'vehicle_not_qualified', 'driver_shift_not_authorized', 'patient_transfer_consent_required']) assert.ok(CODES[code]?.en && CODES[code]?.fr, code);
  assert.match(CODES.cancellation_approval_required.fr, /Retards et incidents/);
});
const insurance = (await app('src/drawn/wire/money.ts')).SCREENS;
test('an insurance record written without a zone is shown on the hospital clock', async () => {
  hospital({ 'GET insurance/insurance/registers/eligibility': [{ id: U(4), screen: 'eligibility', status: 'NEW', fields: { f0: 'Test Person', f1: 'Payer A', f2: 'P-1' }, version: 1, created_at: '2026-12-23 23:30:00.1' }], 'GET insurance/insurance/registers/preauth': [], 'GET operations/operations/M19/billing/config/currencies': [] });
  const rows = await insurance['w-cover-checks'].list.load(ctx('insurance'));
  const asked = rows[0].facts.find(([label]) => label.startsWith('Asked'))[1];
  assert.match(asked, /24\/12\/2026.*00:30/);
});
