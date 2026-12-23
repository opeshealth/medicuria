/** Reception, records, clinic and referrals against the services as they are in the working files of 23 December 2026, and as they were before (commit 0d88b06f3). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/reception.ts');
const { recordBy, recordByNumber } = await app('src/drawn/wire/reception/common.ts');
const { receptionError } = await app('src/reception/text.ts');
const { clinicError } = await app('src/clinic/text.ts');
const { referralError } = await app('src/referrals/text.ts');
const { hospitalToday } = await app('src/drawn/wire/util.ts');
const desk = ctx('reception'), fr = ctx('reception', 'fr');
const [P1, P2, POINT, A1, A2, M1] = [1, 2, 3, 4, 5, 6].map((n) => `a1b2c3d${n}-0000-4000-8000-00000000000${n}`);
const ARR = 'clinical/triage/consultation-arrivals', QUEUE = 'clinical/triage/reception-queue', PAT = 'clinical/clinical/patients', SCH = 'scheduling/scheduling';
const person = (id, patientNumber) => ({ patientId: id, legalName: 'Test Person', dateOfBirth: '1990-02-01', estimatedAgeYears: null, administrativeSex: 'female', ...(patientNumber ? { patientNumber } : {}) });
const arrival = (x) => ({
  arrivalId: A1, pointId: POINT, pointNameEn: 'General medicine', pointNameFr: 'Médecine générale', serviceDay: '2026-12-23', queueNumber: 12, channel: 'GATE', patientId: null, declaredName: 'Test Person', declaredPhone: null, answers: [],
  state: 'AWAITING_IDENTITY', admission: null, queueState: null, revision: 3, recordedAt: '2026-12-23T08:00:00Z', visitType: null, payLaterReason: null, paymentState: null, removalReasonCode: null, removalReason: null, appointmentId: null, appointmentPatientId: null, bookingReason: null, ...x,
});
const day = (arrivals) => ({ [`GET ${ARR}`]: { serviceDay: '2026-12-23', arrivals, truncated: false, points: [{ pointId: POINT, nameEn: 'General medicine', nameFr: 'Médecine générale' }] }, [`GET ${QUEUE}`]: { entries: [] } });
const says = (re) => (e) => e.status === 422 && re.test(e.message);
/** The search as the service answers: one key at a time; an older service refuses the word patientNumber with 400. */
const finder = (found, old = false) => ({ body }) => (Object.keys(body).length !== 1 || (old && 'patientNumber' in body) ? [400, { code: 'invalid_request' }] : { items: (found[Object.keys(body)[0]] ?? []).map((patientId) => ({ patientId })) });

test('the hospital patient number finds the record, however it is typed; papers with the 8 characters still do', async () => {
  for (const typed of ['SPH-0000123', 'sph 123', '0000123', '123']) {
    const calls = hospital({ [`POST ${PAT}/search`]: finder({ patientNumber: [P1] }), [`GET ${PAT}/names`]: { items: [person(P1, 'SPH-0000123')] } });
    assert.equal((await recordBy(desk, typed, '01/02/1990')).patientId, P1, typed);
    assert.equal(await recordByNumber(desk, typed), P1, typed);
    assert.ok(calls.filter((c) => c.method === 'POST').every((c) => Object.keys(c.body).length === 1));
  }
  hospital({ [`POST ${PAT}/search`]: finder({ recordPrefix: [P1] }) });
  assert.equal(await recordByNumber(desk, 'A1B2C3D1'), P1);
});
test('a service that does not know the number yet: old papers and telephones still work, the number is only not found', async () => {
  hospital({ [`POST ${PAT}/search`]: finder({ recordPrefix: [P1], phone: [P1] }, true), [`GET ${PAT}/names`]: { items: [person(P1)] } });
  assert.equal((await recordBy(desk, '600000000', '01/02/1990')).patientId, P1);
  assert.equal(await recordByNumber(desk, 'a1b2c3d1'), P1);
  await assert.rejects(recordByNumber(desk, 'SPH-0000123'), says(/No single record/));
});
test('a number that fits two records, or the wrong date of birth, is never a guess', async () => {
  hospital({ [`POST ${PAT}/search`]: finder({ recordPrefix: [P1], patientNumber: [P2] }) });
  await assert.rejects(recordByNumber(desk, '00000123'), says(/No single record/));
  hospital({ [`POST ${PAT}/search`]: finder({ patientNumber: [P1] }), [`GET ${PAT}/names`]: { items: [person(P1, 'SPH-0000123')] } });
  await assert.rejects(recordBy(desk, 'SPH-0000123', '02/02/1990'), says(/date of birth/));
  await assert.rejects(recordBy(fr, 'Jean', '01/02/1990'), says(/comme sur la carte/));
});
test('lists, cards and the registration answer show the hospital number; without one, the short reference', async () => {
  const row = async (no) => { hospital({ ...day([arrival({ state: 'REGISTERED', patientId: P1 })]), [`GET ${PAT}/names`]: { items: [person(P1, no)] } }); return (await SCREENS.arrivals.list.load(desk))[0]; };
  const shown = (r) => r.facts.find(([l]) => l.startsWith('Record number'))[1];
  assert.equal(shown(await row('SPH-0000123')), 'SPH-0000123');
  assert.equal(shown(await row()), 'A1B2C3D1');
  const r = await row('SPH-0000123');
  hospital({ [`GET ${PAT}/${P1}`]: person(P1, 'SPH-0000123') });
  assert.equal((await SCREENS.arrivals.rowActions['Patient card'].load(desk, r)).number, 'SPH-0000123');
  hospital({ [`POST ${PAT}/search`]: { items: [] }, [`POST ${PAT}`]: [201, { patientId: P1, patientNumber: 'SPH-0000124', revision: 1 }] });
  const values = { 0: 'Person', 1: 'Test', 2: '01/02/1990', 4: 'Female', 6: 'No document presented', 14: 'No visit today' };
  assert.match((await SCREENS['reception:register'].actions.Register.submit({ values, row: null, key: KEY, ctx: desk })).message, /Record number SPH-0000124\./);
});
test('a record marked as deceased is said in words, in both languages; another conflict is not', async () => {
  const routes = { ...day([arrival()]), [`GET ${PAT}/names`]: { items: [person(P1)] } };
  hospital(routes);
  const [row] = await SCREENS.arrivals.list.load(desk);
  const w = SCREENS.arrivals.rowActions['Emergency: skip payment'], send = (c) => w.submit({ values: { 0: P1, 3: 'Patient card', 4: 'Bleeding' }, row, key: KEY, ctx: c });
  hospital({ ...routes, [`POST ${ARR}/${A1}/identify`]: [409, { code: 'patient_deceased' }] });
  await assert.rejects(send(desk), says(/has died/));
  await assert.rejects(send(fr), says(/décédé/));
  hospital({ ...routes, [`POST ${ARR}/${A1}/identify`]: [409, { code: 'stale_revision' }] });
  await assert.rejects(send(desk), (e) => e.status === 409);
});
test('an appointment marked not come: opened again when the service allows it, else said in words', async () => {
  const appt = { appointmentId: A2, status: 'NO_SHOW', version: 4, patientRef: P1, startsAt: `${hospitalToday()}T09:00:00Z`, endsAt: `${hospitalToday()}T09:30:00Z`, resourceCode: 'GEN' };
  const row = { id: A2, raw: { kind: 'appointment', appt } }, w = SCREENS['w-appointments'].rowActions['Patient has arrived'];
  const send = (routes) => { hospital(routes); return w.submit({ values: { 0: 'Identity card' }, row, key: KEY, ctx: desk }); };
  await assert.rejects(send({ [`POST ${SCH}/appointments/${A2}/arrive`]: [409, { error: 'invalid_transition' }] }), says(/did not come/));
  const arrived = { [`POST ${SCH}/appointments/${A2}/arrive`]: { id: A2, status: 'ARRIVED', version: 5 } };
  assert.match((await send({ ...arrived, [`POST ${ARR}/from-appointment`]: [201, { queueNumber: 9 }] })).message, /G-009/);
  assert.match((await send({ ...arrived, [`POST ${ARR}/from-appointment`]: [409, { code: 'patient_deceased' }] })).message, /has died/);
});
test('ticket numbers start again each day: the kiosk answers for today’s ticket, the list dates the older one', async () => {
  const live = { state: 'REGISTERED', queueState: 'WAITING' };
  const list = [arrival({ ...live, arrivalId: A2, serviceDay: '2026-12-22', recordedAt: '2026-12-22T08:00:00Z', queueState: 'CALLED' }), arrival({ ...live, queueNumber: 11, arrivalId: M1 }), arrival(live)];
  hospital(day(list));
  const r = await SCREENS['kiosk:ticket'].actions['Where am I in the line?'].submit({ values: { 0: 'G-012' }, row: null, key: KEY, ctx: desk });
  assert.match(r.message, /^1 waiting/);
  const rows = await SCREENS.arrivals.list.load(desk);
  assert.match(rows.find((x) => x.id === A2).sub, /22\/12\/2026/);
  assert.doesNotMatch(rows.find((x) => x.id === A1).sub, /2026/);
  hospital(day([arrival({ state: 'REGISTERED', queueState: 'REMOVED', removalReasonCode: 'MOVED' })]));
  assert.match((await SCREENS.arrivals.list.load(desk))[0].facts.find(([l]) => l.startsWith('Why removed'))[1], /Moved to another service/);
});
test('merge: "open work seen" is sent only to a service that lists open work; its refusal is said in words', async () => {
  const PATH = `POST ${PAT}/merge-requests/${M1}/decision`, w = SCREENS['w-duplicate-records'].rowActions['Approve the merge'];
  const send = (openWork, answer = {}) => {
    const calls = hospital({ [PATH]: answer }), merge = { requestId: M1, sourcePatientId: P1, targetPatientId: P2, ...(openWork ? { openWork } : {}) };
    return w.submit({ values: { 0: 'Yes', 1: 'yes' }, row: { id: M1, raw: { kind: 'merge', merge } }, key: KEY, ctx: desk }).then(() => calls[0].body);
  };
  assert.equal('openWorkSeen' in await send(null), false);
  assert.equal((await send({ labOrders: 1 })).openWorkSeen, true);
  await assert.rejects(send({ labOrders: 0 }, [409, { code: 'open_work' }]), says(/still open/));
});
test('merge request: two ways to write one number are one record', async () => {
  const calls = hospital({ [`POST ${PAT}/search`]: finder({ patientNumber: [P1] }) });
  await assert.rejects(SCREENS['w-request-a-merge'].actions['Request merge'].submit({ values: { 0: 'SPH-0000123', 1: '123', 2: 'Passport', 3: 'AB123456' }, row: null, key: KEY, ctx: desk }), says(/same record/));
  assert.equal(calls.some((c) => c.path.endsWith('/merge-requests')), false);
});
test('the refusals added by the services have words on the booking, clinic and referral screens', async () => {
  const { ApiError } = await app('src/api/client.ts');
  assert.match(receptionError(new ApiError(409, 'x', { code: 'patient_deceased' }), 'fr'), /décédé/);
  assert.match(clinicError(new ApiError(403, 'x', { error: 'doctor_appointments_off' }), 'en'), /front desk/);
  assert.match(referralError(new ApiError(403, 'x', { error: 'doctor_referral_right_off' }), 'fr'), /bureau des références/);
});

/* ---- the patient number on the doctor, laboratory, cash and transfusion pages ---- */
const NAMES = `GET ${PAT}/names`, nobody = (id, no) => ({ ...person(id, no), legalName: null });
const nameReads = (calls) => calls.filter((c) => c.path.includes('/patients/names')).length;
test('laboratory: a patient without a name shows the hospital number, else the 8 characters; one read for the list', async () => {
  const { patientNames } = await app('src/drawn/wire/lab/common.ts');
  const calls = hospital({ [NAMES]: { items: [nobody(P1, 'SPH-0000123'), nobody(P2)] } }), name = await patientNames([P1, P2, P1], 'en');
  assert.deepEqual([name(P1), name(P2), nameReads(calls)], ['Patient SPH-0000123', 'Patient A1B2C3D2', 1]);
});
test('doctor: the line’s own number is shown when names are refused; no number leaves the 8 characters', async () => {
  const { SCREENS: doctor } = await app('src/drawn/wire/doctor.ts'), { people, unnamed } = await app('src/drawn/wire/doctor/common.ts'), c = ctx('doctor');
  const [D1, D2] = ['d0000001-0000-4000-8000-000000000001', 'd0000002-0000-4000-8000-000000000002'];
  const entry = (patientId, recordNumber) => ({ entryId: patientId, patientId, recordNumber, state: 'WAITING', revision: 1, queueNumber: 1 });
  hospital({ 'GET clinical/triage/consultation-queue': { entries: [entry(D1, 'SPH-0000777'), entry(D2, null)] }, [NAMES]: [403, {}] });
  const r = await doctor['w-patient-queue'].list.load(c);
  assert.deepEqual(r.map((x) => x.title), ['Patient, ref. SPH-0000777', 'Patient, ref. D0000002']);
  // A bedside page compares with unnamed() to say "Name not read": that must hold when the number arrives later too.
  hospital({ [NAMES]: [403, {}] });
  const who = await people([D2], c);
  hospital({ [NAMES]: { items: [nobody(D2, 'SPH-0000778')] } });
  const later = await people([D2], c);
  assert.equal(who(D2).name, unnamed(D2, c));
  assert.equal(later(D2).name, 'Patient, ref. SPH-0000778');
});
test('cash desk: a bill without a name shows the patient number, invoices keep theirs; named rows ask nothing more', async () => {
  const { SCREENS: cash } = await app('src/drawn/wire/money.ts'), B = 'operations/operations/M19/billing', c = ctx('cashier');
  const bill = (rowId, patientRef, patientName) => ({ rowId, invoiceId: rowId, patientRef, patientName, invoiceNumber: '310', currency: 'XAF', patientDueMinor: 100, categories: [] });
  const load = async (items, names) => { const calls = hospital({ [`GET ${B}/config/currencies`]: [{ code: 'XAF', minor_digits: 0, status: 'ACTIVE' }], [`GET ${B}/worklists/unpaid`]: { items }, [NAMES]: names }); return [await cash['w-cash-queue'].list.load(c), nameReads(calls)]; };
  const [all, one] = await load([bill('1', P1, null), bill('2', P2, 'Test Person'), bill('3', P1, null)], { items: [nobody(P1, 'SPH-0000123')] });
  assert.deepEqual([all.map((x) => x.title), one], [['Patient SPH-0000123', 'Test Person', 'Patient SPH-0000123'], 1]);
  assert.match(all[0].sub, /INV-310/);
  assert.equal((await load([bill('2', P2, 'Test Person')], [403, {}]))[1], 0);
  assert.equal((await load([bill('1', P1, null)], [403, {}]))[0][0].title, 'Patient A1B2C3D1');
});
test('cash desk: the patient number finds the one patient; an older service only says nobody matches', async () => {
  const { onePatient } = await app('src/drawn/wire/money/kit.ts'), c = ctx('cashier');
  const calls = hospital({ [`POST ${PAT}/search`]: finder({ patientNumber: [P1] }), [NAMES]: { items: [person(P1, 'SPH-0000123')] } });
  assert.equal((await onePatient(c, 'SPH-0000123')).id, P1);
  assert.deepEqual(calls[0].body, { patientNumber: 'SPH-0000123' });
  hospital({ [`POST ${PAT}/search`]: finder({ recordPrefix: [P1] }, true), [NAMES]: { items: [] } });
  await assert.rejects(onePatient(c, 'SPH-0000123'), says(/No patient matches/));
  assert.equal((await onePatient(c, 'A1B2C3D1')).id, P1);
});
test('wristband: a whole number names only the patient the registry gave it to; anything else is refused, and another patient stays a mismatch', async () => {
  const { readWristband, compareIdentity } = await app('src/transfusion/api.ts');
  const known = new Map([[P1, 'SPH-0000123'], [P2, 'SPH-0000124']]), read = (t, k = known) => readWristband(t, k);
  for (const t of ['SPH-0000123', 'sph 123', 'SPH123', ' sph\u20130000123 ']) assert.deepEqual(read(t), { kind: 'patient', patientId: P1 }, t);
  const other = read('SPH-0000124');
  assert.equal(compareIdentity(P1, other.patientId), 'mismatch');
  for (const t of ['SPH-0000999', 'ABC-0000123', 'SPH-00001234']) assert.equal(read(t).kind, 'numberNotKnown', t);
  for (const t of ['0000123', '123', 'SPH', 'SPH-0000123 SPH-0000124', 'SPH-12a']) assert.equal(read(t).kind, 'unreadable', t);
  assert.equal(read('SPH-0000123', new Map()).kind, 'numberNotKnown');
  assert.equal(readWristband('SPH-0000123').kind, 'numberNotKnown');
  assert.equal(read('SPH-0000123', new Map([[P1, 'SPH-0000123'], [P2, 'SPH-123']])).kind, 'numberNotKnown');
  // Eight characters that could be an older short reference are never taken for a number.
  assert.equal(read('ABC00123', new Map([[P1, 'ABC-00123']])).kind, 'recordNumberOnly');
  assert.equal(read(P1.slice(0, 8)).kind, 'recordNumberOnly');
  assert.deepEqual(read(`MEDICURIA:PATIENT:${P2.toUpperCase()}`), { kind: 'patient', patientId: P2 });
});
