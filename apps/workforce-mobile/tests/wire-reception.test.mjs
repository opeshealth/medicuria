/** The reception, gate and appointment drawn pages with the hospital's services. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/reception.ts');
const { stepKey, hospitalToday, typedDate } = await app('src/drawn/wire/util.ts');
const { buttonsOf } = await app('src/drawn/buttons.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const desk = ctx('reception');
const [P1, P2, POINT, A1, A2, E2] = ['a1b2c3d4-0000-4000-8000-000000000001', 'b1b2c3d4-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000006'];
const ARR = 'clinical/triage/consultation-arrivals', QUEUE = 'clinical/triage/reception-queue', PAT = 'clinical/clinical/patients';

/* Field names as ConsultationArrivalHttpHandler and the reception queue give them. */
const arrival = (x) => ({
  arrivalId: A1, pointId: POINT, pointCode: 'OPD', pointNameEn: 'General medicine', pointNameFr: 'Médecine générale', serviceDay: '2026-12-24', queueNumber: 12, channel: 'SELF', identified: false, patientId: null,
  declaredName: 'Test Person', declaredPhone: '600000000', language: 'fr', answers: [], state: 'AWAITING_IDENTITY', admission: null, queueState: null, revision: 3, recordedAt: '2026-12-24T08:00:00Z', visitType: null, paymentIntent: null,
  payLaterReason: null, paymentState: null, paymentDeferred: false, removalReasonCode: null, removalReason: null, appointmentId: null, appointmentPatientId: null, bookingReason: null, awaitingTriage: false, ...x,
});
const waiting = arrival({ arrivalId: A2, queueNumber: 7, identified: true, patientId: P1, state: 'REGISTERED', admission: 'QUEUED', queueState: 'WAITING', visitType: 'EMERGENCY', revision: 5 });
const day = (arrivals) => ({ serviceDay: '2026-12-24', arrivals, truncated: false, points: [{ pointId: POINT, nameEn: 'General medicine', nameFr: 'Médecine générale', department: 'OPD' }], counts: { byStage: { TO_CONFIRM: 1, WAITING: 1, AT_CASHIER: 0 } }, canRegister: true, canIdentify: true });
const entry = { entryId: E2, arrivalId: A2, state: 'WAITING', revision: 2, calledCount: 0, calledAt: null, sentInAt: null };
const person = (id, name = 'Test Person', dob = '1990-02-01') => ({ patientId: id, legalName: name, dateOfBirth: dob, estimatedAgeYears: null, administrativeSex: 'female' });
const base = { [`GET ${ARR}`]: day([arrival(), waiting]), [`GET ${QUEUE}`]: { serviceDay: '2026-12-24', entries: [entry], truncated: false }, [`GET ${PAT}/names`]: { items: [person(P1)] } };
const sent = (calls) => calls.filter((c) => c.method !== 'GET' && !c.path.endsWith('/search'));
const status = (n) => (e) => e.status === n;
const rows = async (screen, routes = base, d = desk) => { hospital(routes); return SCREENS[screen].list.load(d); };

test('arrivals: each person once, with the ticket, the step and the emergency', async () => {
  const [a, b] = await rows('arrivals');
  assert.equal(a.title, 'Test Person');
  assert.match(a.sub, /^G-012 · General medicine/);
  assert.deepEqual(a.tags, ['New']);
  assert.deepEqual(b.tags, ['Waiting', 'Urgent']);
  assert.equal(b.status.tone, 'bad');
  const names = (r) => buttonsOf('reception', 'arrivals', SPEC.screens['reception:arrivals'], 'record', r).filter((x) => x.target.kind === 'form').map((x) => x.key);
  assert.deepEqual(names(a).sort(), ['Confirm arrival', 'Emergency: skip payment', 'New record', 'Remove from the queue']);
  assert.deepEqual(names(b).sort(), ['Call patient', 'Remove from the queue']);
});
test('arrivals: a job without the queue right still sees the arrivals; any other failure is shown', async () => {
  assert.equal((await rows('arrivals', { ...base, [`GET ${QUEUE}`]: [403, {}] })).length, 2);
  await assert.rejects(rows('arrivals', { ...base, [`GET ${QUEUE}`]: 'no answer' }), status(0));
  await assert.rejects(rows('arrivals', { ...base, [`GET ${ARR}`]: [403, {}] }), status(403));
});
test('walk-in: a ticket for the point, the reason kept only in the hospital’s own question, the same key again', async () => {
  const q = { questionId: 'f0000000-0000-4000-8000-000000000009', pointId: null, promptEn: 'Reason for the visit', promptFr: 'Motif de la visite', answerKind: 'TEXT', active: true };
  const routes = { ...base, [`GET ${ARR}/questions`]: { questions: [q] }, [`POST ${ARR}`]: [201, { arrivalId: A1, queueNumber: 13, created: true, state: 'AWAITING_IDENTITY' }] };
  const values = { 0: 'Person', 1: 'Test', 2: '+237 600-000-000', 3: POINT, 4: 'Fever' }, w = SCREENS.arrivals.actions['Add walk-in'];
  const calls = hospital(routes);
  const r = await w.submit({ values, row: null, key: KEY, ctx: desk });
  await w.submit({ values, row: null, key: KEY, ctx: desk });
  const [one, two] = sent(calls);
  assert.deepEqual(one.body, { commandId: KEY, pointId: POINT, name: 'Person Test', language: 'en', phone: '+237 600 000 000', answers: [{ questionId: q.questionId, value: 'Fever' }] });
  assert.equal(one.key, KEY);
  assert.deepEqual(two, one);
  assert.match(r.message, /G-013/);
  hospital({ ...routes, [`GET ${ARR}/questions`]: { questions: [] } });
  assert.match((await w.submit({ values, row: null, key: stepKey(KEY, 40), ctx: desk })).message, /reason was not kept/);
});
test('confirm arrival: records to choose from, then the patient and the revision; a refusal is thrown', async () => {
  const w = SCREENS.arrivals.rowActions['Confirm arrival'], [row] = await rows('arrivals');
  hospital({ ...base, [`POST ${PAT}/search`]: { items: [{ patientId: P1 }] } });
  const o = await w.fields[0].options(desk, row);
  assert.equal(o[0].value, P1);
  assert.match(o[0].label, /Test Person · 01\/02\/1990 · Female · A1B2C3D4/);
  assert.equal(o.at(-1).value, 'other');
  const values = { 0: P1, 3: 'Identity card', 4: POINT, 5: 'New problem', 6: 'Goes to the cashier' };
  const calls = hospital({ ...base, [`POST ${ARR}/${A1}/identify`]: { arrivalId: A1, queueNumber: 12, state: 'REGISTERED', revision: 4, entryId: null, queueState: 'AWAITING_PAYMENT' } });
  const r = await w.submit({ values, row, key: KEY, ctx: desk });
  assert.deepEqual(sent(calls)[0].body, { expectedRevision: 3, patientId: P1, visitType: 'NEW_PROBLEM', paymentIntent: 'SEND_TO_CASHIER' });
  assert.match(r.message, /cashier/);
  for (const s of [403, 409, 422]) { hospital({ ...base, [`POST ${ARR}/${A1}/identify`]: [s, { error: 'x' }] }); await assert.rejects(w.submit({ values, row, key: KEY, ctx: desk }), status(s)); }
});
test('confirm arrival sent twice: already done with this patient counts as sent, with another patient it does not', async () => {
  const w = SCREENS.arrivals.rowActions['Confirm arrival'], [row] = await rows('arrivals'), values = { 0: P1, 3: 'Identity card', 4: POINT };
  const done = (patientId) => ({ ...base, [`GET ${ARR}`]: day([arrival({ state: 'REGISTERED', patientId, queueState: 'WAITING' })]), [`POST ${ARR}/${A1}/identify`]: [409, { error: 'state_conflict' }] });
  hospital(done(P1));
  assert.equal((await w.submit({ values, row, key: KEY, ctx: desk })).kind, 'sent');
  hospital(done(P2));
  await assert.rejects(w.submit({ values, row, key: KEY, ctx: desk }), status(409));
});
test('another record needs its number and the right date of birth', async () => {
  const w = SCREENS.arrivals.rowActions['Emergency: skip payment'], [row] = await rows('arrivals');
  const routes = { ...base, [`POST ${PAT}/search`]: { items: [{ patientId: P1 }] }, [`POST ${ARR}/${A1}/identify`]: { arrivalId: A1, queueNumber: 12, state: 'REGISTERED', revision: 4, queueState: 'WAITING' } };
  let calls = hospital(routes);
  await assert.rejects(w.submit({ values: { 0: 'other', 1: 'A1B2C3D4', 2: '02/02/1990', 3: 'Known relative', 4: 'Bleeding' }, row, key: KEY, ctx: desk }), status(422));
  assert.equal(sent(calls).length, 0);
  calls = hospital(routes);
  await w.submit({ values: { 0: 'other', 1: 'A1B2 C3D4', 2: '01/02/1990', 3: 'Known relative', 4: 'Bleeding' }, row, key: KEY, ctx: desk });
  assert.deepEqual(calls[0].body, { recordPrefix: 'a1b2c3d4' });
  assert.deepEqual(sent(calls)[0].body, { expectedRevision: 3, patientId: P1, visitType: 'EMERGENCY', paymentIntent: 'EMERGENCY_PAY_LATER', payLaterReason: 'Bleeding' });
});
test('call and remove work on the place in the queue; without one the arrival is closed', async () => {
  const [a, b] = await rows('arrivals'), t = SCREENS['w-today-s-queue'].rowActions;
  const routes = { ...base, [`POST ${QUEUE}/${E2}`]: { entryId: E2, state: 'CALLED', revision: 3 }, [`POST ${ARR}/${A1}/cancel`]: { arrivalId: A1, revision: 4 } };
  let calls = hospital(routes);
  await t['Call patient'].submit({ values: {}, row: b, key: KEY, ctx: desk });
  assert.deepEqual(calls[0].body, { commandId: KEY, action: 'CALL', expectedRevision: 2 });
  calls = hospital(routes);
  const rm = SCREENS.arrivals.rowActions['Remove from the queue|Retirer de la file'];
  await rm.submit({ values: { 0: 'Registered twice' }, row: b, key: KEY, ctx: desk });
  await rm.submit({ values: { 0: 'Left', 1: 'Went home' }, row: a, key: KEY, ctx: desk });
  assert.deepEqual(calls.map((c) => c.body), [{ commandId: KEY, action: 'REMOVE', expectedRevision: 2, reasonCode: 'REGISTERED_TWICE' }, { expectedRevision: 3, reason: 'Left · Went home' }]);
  hospital({ ...base, [`POST ${QUEUE}/${E2}`]: [409, { error: 'stale_revision' }] });
  await assert.rejects(t['Call patient'].submit({ values: {}, row: b, key: KEY, ctx: desk }), status(409));
});

const newPerson = { 0: 'Person', 1: 'Test', 2: '01/02/1990', 4: 'Female', 5: '600000000', 6: 'No document presented', 14: 'No visit today' };
test('register: the record, then its details with their own keys', async () => {
  const w = SCREENS['reception:register'].actions.Register;
  const calls = hospital({ [`POST ${PAT}/search`]: { items: [] }, [`POST ${PAT}`]: [201, { patientId: P1, identityStatus: 'PROVISIONAL', revision: 1 }], [`POST ${PAT}/${P1}/attributes`]: [201, {}] });
  const r = await w.submit({ values: newPerson, row: null, key: KEY, ctx: desk });
  const [made, phone] = sent(calls);
  assert.deepEqual(made.body, { commandId: KEY, legalName: 'Person Test', dateOfBirth: '1990-02-01', birthInformation: 'KNOWN', language: 'en', administrativeSex: 'female', identityDocumentType: 'NONE', duplicateReviewCleared: true });
  assert.deepEqual(phone.body, { commandId: stepKey(KEY, 1), kind: 'CONTACT', code: 'PHONE', value: '600000000' });
  assert.equal(phone.key, stepKey(KEY, 1));
  assert.match(r.message, /A1B2C3D4/);
});
test('register: the same name stops until it was looked at; a lost answer is sent again with the same body; a refusal is thrown', async () => {
  const w = SCREENS['reception:register'].actions.Register, k = stepKey(KEY, 60), k2 = stepKey(KEY, 70);
  let calls = hospital({ [`POST ${PAT}/search`]: { items: [{ patientId: P2 }] }, [`GET ${PAT}/names`]: { items: [person(P2)] } });
  await assert.rejects(w.submit({ values: newPerson, row: null, key: k, ctx: desk }), (e) => e.status === 422 && /B1B2C3D4/.test(e.message));
  assert.equal(sent(calls).length, 0);
  let made = false;
  calls = hospital({ [`POST ${PAT}/search`]: () => ({ items: made ? [{ patientId: P1 }] : [] }), [`POST ${PAT}`]: () => { if (made) return { patientId: P1, replay: true }; made = true; return 'no answer'; }, [`POST ${PAT}/${P1}/attributes`]: {} });
  await assert.rejects(w.submit({ values: newPerson, row: null, key: k2, ctx: desk }), status(0));
  assert.equal((await w.submit({ values: newPerson, row: null, key: k2, ctx: desk })).kind, 'sent');
  assert.deepEqual(sent(calls)[0], sent(calls)[1]);
  hospital({ [`POST ${PAT}/search`]: { items: [] }, [`POST ${PAT}`]: [403, { error: 'registration_refused' }] });
  await assert.rejects(w.submit({ values: newPerson, row: null, key: KEY, ctx: desk }), status(403));
});
test('register an emergency: ticket and pay later in the same send', async () => {
  const calls = hospital({ ...base, [`POST ${PAT}/search`]: { items: [] }, [`POST ${PAT}`]: { patientId: P1 }, [`POST ${ARR}`]: { arrivalId: A1, queueNumber: 20, state: 'AWAITING_IDENTITY' }, [`POST ${ARR}/${A1}/identify`]: { arrivalId: A1, queueNumber: 20, state: 'REGISTERED', queueState: 'AWAITING_TRIAGE' } });
  const r = await SCREENS['reception:register'].actions.Register.submit({ values: { ...newPerson, 5: '', 14: 'Emergency', 15: POINT, 16: 'Bleeding' }, row: null, key: stepKey(KEY, 80), ctx: desk });
  assert.deepEqual(sent(calls).at(-1).body, { expectedRevision: 1, patientId: P1, visitType: 'EMERGENCY', paymentIntent: 'EMERGENCY_PAY_LATER', payLaterReason: 'Bleeding' });
  assert.match(r.message, /G-020.*triage/);
});

const APPT = 'f1000000-0000-4000-8000-000000000001', SLOT = 'f2000000-0000-4000-8000-000000000002', RES = 'f3000000-0000-4000-8000-000000000003', S = 'scheduling/scheduling';
const startsAt = `${hospitalToday()}T12:00:00Z`;
const appointment = { appointmentId: APPT, status: 'REQUESTED', version: 1, patientRef: P1, startsAt, endsAt: `${hospitalToday()}T12:30:00Z`, resourceCode: 'GENERAL_MEDICINE', resourceType: 'SERVICE', resourceNameEn: 'General medicine', resourceNameFr: 'Médecine générale' };
const dayOnce = () => { let n = 0; return () => ({ items: n++ ? [] : [appointment], hasMore: false, total: 1 }); };
test('appointments: today’s list; arrived confirms first, then asks for the ticket', async () => {
  const routes = { ...base, [`GET ${S}/appointments/day`]: dayOnce(), [`GET ${S}/waitlist/page`]: [403, {}], [`GET ${S}/slots/page`]: [422, { error: 'invalid_collection' }], [`GET ${S}/resources`]: [{ id: RES, resource_code: 'GENERAL_MEDICINE', status: 'ACTIVE', name_en: 'General medicine', name_fr: 'Médecine générale' }], [`GET ${S}/resources/${RES}/availability`]: { slots: [{ slotId: SLOT, startsAt, endsAt: startsAt }] } };
  const [row, slot] = await rows('w-appointments', routes);
  // SchedulingStore.appointmentRange refuses slots/page with a window, so the free times come from each service's availability.
  assert.deepEqual([slot.id, slot.sub, slot.tags, slot.status.tone], [SLOT, 'General medicine', ['Clinic slots'], 'ok']);
  assert.equal(row.title, 'Test Person');
  assert.deepEqual(row.tags, ['Today', 'Calendar']);
  const arrived = SCREENS['w-appointments'].rowActions['Patient has arrived'], ok = { [`POST ${S}/appointments/${APPT}/confirm`]: {}, [`POST ${S}/appointments/${APPT}/arrive`]: {} };
  const calls = hospital({ ...ok, [`POST ${ARR}/from-appointment`]: { arrivalId: A1, queueNumber: 9 } });
  assert.match((await arrived.submit({ values: { 0: 'Identity card' }, row, key: KEY, ctx: desk })).message, /G-009/);
  assert.deepEqual(calls.map((c) => [c.path.split('/').pop(), c.body, c.key]), [['confirm', { expectedVersion: 1 }, stepKey(KEY, 1)], ['arrive', { expectedVersion: 2 }, KEY], ['from-appointment', { commandId: stepKey(KEY, 2), appointmentId: APPT, language: 'en' }, stepKey(KEY, 2)]]);
  hospital({ ...ok, [`POST ${ARR}/from-appointment`]: [409, { error: 'point_required' }] });
  assert.match((await arrived.submit({ values: {}, row, key: KEY, ctx: desk })).message, /no ticket was given/);
  hospital({ ...ok, [`POST ${S}/appointments/${APPT}/arrive`]: [409, {}] });
  await assert.rejects(arrived.submit({ values: {}, row, key: KEY, ctx: desk }), status(409));
});
test('book: identity proof, its receipt, then the free time; the same time when sent again', async () => {
  let free = [{ slotId: SLOT, startsAt, endsAt: startsAt }], lost = true;
  const next = new Date(Date.now() + 86_400_000 * 2).toISOString().slice(0, 10), values = { 0: 'A1B2C3D4', 1: '01/02/1990', 2: typedDate(next), 3: '', 4: RES, 5: 'Control' };
  const calls = hospital({ [`POST ${PAT}/search`]: { items: [{ patientId: P1 }] }, [`GET ${PAT}/names`]: { items: [person(P1)] }, [`GET ${S}/resources/${RES}/availability`]: () => ({ slots: free }), [`POST ${PAT}/${P1}/identity-proofs`]: { proofId: 'x', token: 'signed' },
    [`POST ${S}/patient-proofs`]: { proofId: 'pr', patientRef: P1 }, [`POST ${S}/appointments`]: () => { if (!lost) return { id: APPT, status: 'REQUESTED', version: 1 }; lost = false; free = []; return 'no answer'; } });
  const w = SCREENS['w-appointments'].actions['Book appointment'];
  await assert.rejects(w.submit({ values, row: null, key: KEY, ctx: desk }), status(0));
  await w.submit({ values, row: null, key: KEY, ctx: desk });
  const booked = sent(calls).filter((c) => c.path === `${S}/appointments`);
  assert.deepEqual(booked[0], booked[1]);
  assert.deepEqual(booked[0].body, { patientRef: P1, proofId: 'pr', slotId: SLOT, reason: 'Control' });
  assert.deepEqual(sent(calls)[0].body, { commandId: KEY, purpose: 'BOOK', evidenceKind: 'DEMOGRAPHICS', legalName: 'Test Person', dateOfBirth: '1990-02-01' });
  await assert.rejects(w.submit({ values, row: null, key: stepKey(KEY, 9), ctx: desk }), status(422));
});

test('check-in points: a new point gets a valid code and its door; an edit already made counts as sent', async () => {
  const PT = 'clinical/triage/consultation-points', D = 'clinical/triage/queue-calls/points', point = { pointId: POINT, code: 'OPD', nameEn: 'General medicine', nameFr: 'Médecine générale', department: 'OPD', active: true, revision: 4, mine: false, staff: [] };
  const calls = hospital({ [`POST ${PT}`]: [201, { pointId: POINT, revision: 1 }], [`POST ${D}/${POINT}/door`]: {} });
  await SCREENS['w-check-in-points'].actions['New point'].submit({ values: { 0: 'Maternité 2', 1: 'Maternité 2', 2: 'Antenatal', 3: '3B' }, row: null, key: KEY, ctx: desk });
  assert.match(calls[0].body.code, /^[A-Z][A-Z0-9_]{1,39}$/);
  assert.deepEqual(calls[1].body, { expectedRevision: 1, door: '3B' });
  const read = { [`GET ${PT}`]: { canManage: true, points: [point] }, [`GET ${D}`]: { points: [{ pointId: POINT, door: '1', block: null, floor: null }] } };
  const [row] = await rows('w-check-in-points', read), edit = SCREENS['w-check-in-points'].rowActions['Edit point|Modifier'];
  assert.deepEqual(edit.initial(desk, row), { 0: 'General medicine', 1: 'Médecine générale', 2: 'OPD', 3: '1' });
  const values = { 0: 'Outpatients', 1: 'Consultations', 2: 'OPD', 3: '1' };
  hospital({ [`POST ${PT}/${POINT}`]: [409, {}], [`GET ${PT}`]: { points: [{ ...point, nameEn: 'Outpatients', nameFr: 'Consultations', revision: 5 }] } });
  assert.equal((await edit.submit({ values, row, key: KEY, ctx: desk })).kind, 'sent');
  hospital({ [`POST ${PT}/${POINT}`]: [409, {}], ...read });
  await assert.rejects(edit.submit({ values, row, key: KEY, ctx: desk }), status(409));
});

test('kiosk: a ticket by name for reception to check, never a record number or a name on the screen', async () => {
  const k = ctx('kiosk'), a = SCREENS['kiosk:ticket'].actions;
  const calls = hospital({ ...base, [`POST ${PAT}/search`]: { items: [{ patientId: P1 }] }, [`POST ${ARR}`]: { arrivalId: A1, queueNumber: 30, state: 'AWAITING_IDENTITY' } });
  const r = await a['Get my ticket'].submit({ values: { 0: 'A1B2C3D4', 1: '01/02/1990', 2: POINT }, row: null, key: KEY, ctx: k });
  assert.deepEqual(sent(calls)[0].body, { commandId: KEY, pointId: POINT, name: 'Test Person', language: 'en' });
  assert.doesNotMatch(r.message, /Test Person|A1B2/);
  assert.match((await a['Where am I in the line?'].submit({ values: { 0: 'G-007' }, row: null, key: KEY, ctx: k })).message, /^0 waiting/);
  await assert.rejects(a['Where am I in the line?'].submit({ values: { 0: 'G-099' }, row: null, key: KEY, ctx: k }), status(422));
  assert.equal(a['Urgent help'].kind, 'missing');
  assert.equal(a['I am new'].check({ 4: 'No' }).length, 1);
});

test('visitors: pass then entry; without the gate right the guard lets them in; leaving uses the code', async () => {
  const V = 'hr/hr/visitors', pass = { id: 'v1', code: 'ABCD2345', visitorName: 'Test Visitor', phone: null, patientRef: 'Test Person', wardLabel: 'Ward A', validFrom: startsAt, validUntil: '2099-01-01T00:00:00Z', status: 'CHECKED_IN', checkedInAt: startsAt, checkedOutAt: null };
  const [row] = await rows('w-visitors', { [`GET ${V}/passes`]: { items: [pass] }, [`GET ${V}/on-site`]: { items: [pass] } });
  assert.match(row.sub, /Test Person · Ward A/);
  const w = SCREENS['w-visitors'], values = { 0: 'Test Visitor', 1: 'Test Person', 2: 'Ward A' }, ok = { [`POST ${V}/passes`]: [201, { ...pass, status: 'ISSUED' }], [`POST ${V}/passes/ABCD2345/check-in`]: pass, [`POST ${V}/passes/ABCD2345/check-out`]: pass };
  let calls = hospital(ok);
  await w.actions['Sign a visitor in'].submit({ values, row: null, key: KEY, ctx: desk });
  await w.actions['Sign a visitor in'].submit({ values, row: null, key: KEY, ctx: desk });
  // The longest validity is read once per entry (gate-pass-hours.test.mjs); what is sent is the same twice.
  assert.equal(calls.filter((c) => c.method === 'GET').length, 1);
  calls = calls.filter((c) => c.method !== 'GET');
  assert.deepEqual(calls.slice(0, 2), calls.slice(2));
  assert.deepEqual({ ...calls[0].body, validUntil: '' }, { visitorName: 'Test Visitor', phone: null, patientRef: 'Test Person', wardLabel: 'Ward A', validFrom: null, validUntil: '' });
  assert.equal(calls[1].key, stepKey(KEY, 1));
  hospital({ ...ok, [`POST ${V}/passes/ABCD2345/check-in`]: [403, {}] });
  assert.match((await w.actions['Sign a visitor in'].submit({ values, row: null, key: KEY, ctx: desk })).message, /guard lets/);
  calls = hospital(ok);
  await w.rowActions['Sign visitor out'].submit({ values: { 0: 'Returned' }, row, key: KEY, ctx: desk });
  assert.deepEqual([calls[0].path, calls[0].key], [`${V}/passes/ABCD2345/check-out`, KEY]);
  hospital({ [`POST ${V}/passes`]: [409, { error: 'visitor_blocked' }] });
  await assert.rejects(w.actions['Sign a visitor in'].submit({ values, row: null, key: KEY, ctx: desk }), (e) => e.status === 422 && /not allowed in/i.test(e.message));
  // The gate must read why the pass does not open, not "someone changed this record".
  hospital({ [`POST ${V}/passes/ABCD2345/check-in`]: [409, { error: 'invalid_transition', details: ['EXPIRED'] }] });
  const check = SCREENS['w-visitor-check'].actions['Check visitor'].submit;
  await assert.rejects(check({ values: { 0: 'ABCD2345', 1: 'Let in' }, row: null, key: KEY, ctx: desk }), (e) => e.status === 422 && /out of date/i.test(e.message));
  await assert.rejects(check({ values: { 0: 'ABCD2345', 1: 'Let in' }, row: null, key: KEY, ctx: ctx('reception', 'fr') }), (e) => /périmé/i.test(e.message));
  hospital({ [`POST ${V}/passes/ABCD2345/check-in`]: 'no answer' });
  await assert.rejects(check({ values: { 0: 'ABCD2345', 1: 'Let in' }, row: null, key: KEY, ctx: desk }), status(0));
});
test('visitors: someone inside past their time stays on the list, is flagged and can be signed out', async () => {
  const V = 'hr/hr/visitors', p = { id: 'v1', code: 'ABCD2345', visitorName: 'Test Visitor', phone: null, patientRef: null, wardLabel: 'Ward A', validUntil: '2026-01-01T00:00:00Z', status: 'CHECKED_IN', checkedInAt: '2025-12-31T20:00:00Z', checkedOutAt: null };
  const now = { ...p, id: 'v2', validUntil: '2099-01-01T00:00:00Z' }, read = { [`GET ${V}/passes`]: { items: [now] }, [`GET ${V}/on-site`]: { items: [p, now] } };
  const x = await rows('w-visitors', read);
  assert.deepEqual(x.map((r) => [r.id, r.status.tone]), [['v1', 'bad'], ['v2', 'ok']]);
  assert.ok(SCREENS['w-visitors'].rowActions['Sign visitor out'].when(x[0]));
});
test('names: the ids go with plain commas, which is the only form the registry reads', async () => {
  let url = '';
  hospital({ ...base, [`GET ${ARR}`]: day([waiting, arrival({ identified: true, patientId: P2, state: 'REGISTERED' })]) });
  const real = globalThis.fetch;
  globalThis.fetch = (u, i) => { if (String(u).includes('/names')) url = String(u); return real(u, i); };
  await SCREENS.arrivals.list.load(desk);
  assert.ok(url.includes(`${P1},${P2}`) || url.includes(`${P2},${P1}`), url);
});
test('new record for someone waiting: a refused ticket never asks for the record twice', async () => {
  const [row] = await rows('arrivals'), w = SCREENS.arrivals.rowActions['New record'] ?? SCREENS.arrivals.rowActions['New record|Nouveau dossier'];
  const values = { 0: 'Person', 1: 'Test', 2: 'Female', 3: '01/02/1990', 6: 'No document presented' }, made = { ...base, [`POST ${PAT}/search`]: { items: [] }, [`POST ${PAT}`]: { patientId: P2 } };
  hospital({ ...made, [`POST ${ARR}/${A1}/identify`]: [409, { code: 'stale_revision' }] });
  const r = await w.submit({ values, row, key: stepKey(KEY, 90), ctx: desk });
  assert.match(r.message, /B1B2C3D4.*not confirmed/);
  hospital({ ...made, [`POST ${ARR}/${A1}/identify`]: 'no answer' });
  await assert.rejects(w.submit({ values, row, key: stepKey(KEY, 91), ctx: desk }), status(0));
});
test('roll call: departments when allowed, otherwise the person’s own', async () => {
  const shift = { staffId: 's1', staffNumber: 'T-1', displayName: 'Test Nurse', role: 'Nurse', shiftId: 'h1', startsAt, endsAt: startsAt, state: 'DUE' }, unit = { unit: { code: 'A', name: 'Ward A' }, items: [shift] };
  const [, r] = await rows('w-gate-roll', { 'GET hr/hr/staff-figures': [403, {}], 'GET hr/hr/rosters/shifts': unit });
  assert.deepEqual(r.tags, ['Absent']);
  assert.equal((await rows('w-gate-roll', { 'GET hr/hr/staff-figures': { byDepartment: [{ code: 'A', active: 3 }, { code: 'B', active: 1 }, { code: 'C', active: 0 }] }, 'GET hr/hr/rosters/shifts': (c) => (c.query.unit === 'A' ? unit : { ...unit, items: [] }) })).length, 1);
});
test('security incident: the hospital’s kinds, the facts and the key', async () => {
  const calls = hospital({ 'POST clinical/clinical/incidents': [201, { number: 4 }] });
  const r = await SCREENS['w-sec-rounds'].actions['Report an incident'].submit({ values: { 0: 'Theft', 1: 'Car park', 2: 'A bag is gone', 3: 'No harm', 4: 'Yes' }, row: null, key: KEY, ctx: ctx('security') });
  const { occurredAt, ...body } = calls[0].body;
  assert.ok(occurredAt);
  assert.deepEqual(body, { commandId: KEY, category: 'OTHER', severity: 'NO_HARM', description: 'Theft : A bag is gone', place: 'Car park', whoWasTold: 'Police called' });
  assert.match(r.message, /IN-4/);
});

test('record correction: compared with the record first, then the whole record at its revision', async () => {
  const w = SCREENS['w-record-corrections'].actions['New correction request'], records = ctx('records');
  const routes = { [`POST ${PAT}/search`]: { items: [{ patientId: P1 }] }, [`GET ${PAT}/${P1}`]: { ...person(P1), revision: 6, birthInformation: 'KNOWN', language: 'fr' }, [`POST ${PAT}/${P1}/demographics`]: { patientId: P1, revision: 7 } };
  let calls = hospital(routes);
  await assert.rejects(w.submit({ values: { 0: 'A1B2C3D4', 1: 'Date of birth', 2: '05/05/1955', 4: '03/02/1990', 6: 'Passport' }, row: null, key: KEY, ctx: records }), status(422));
  assert.equal(sent(calls).length, 0);
  calls = hospital(routes);
  await w.submit({ values: { 0: 'A1B2C3D4', 1: 'Date of birth', 2: '01/02/1990', 4: '03/02/1990', 6: 'Passport' }, row: null, key: stepKey(KEY, 5), ctx: records });
  assert.deepEqual(sent(calls)[0].body, { commandId: stepKey(KEY, 5), expectedRevision: 6, correction: true, reasonCode: 'DOB_CORRECTION', legalName: 'Test Person', dateOfBirth: '1990-02-03', birthInformation: 'KNOWN', language: 'fr', administrativeSex: 'female' });
});
test('duplicates: pairs and merges by right; the kept record is the one chosen; open work must be seen', async () => {
  const records = ctx('records'), pairs = { pairs: [{ firstPatientId: P1, secondPatientId: P2, candidateRevision: 1, basis: 'KEYED_NAME_DOB_MATCH' }] }, REQ = 'f5000000-0000-4000-8000-000000000005';
  const merges = { merges: [{ requestId: REQ, sourcePatientId: P2, targetPatientId: P1, evidenceRef: 'PASSPORT:X1234567', requestedAt: startsAt, openWork: { ORDERS: 2 } }], unmerges: [] }, names = { [`GET ${PAT}/names`]: { items: [person(P1), person(P2)] } };
  const load = (a, b) => rows('w-duplicate-records', { ...names, [`GET ${PAT}/duplicate-pairs`]: a, [`GET ${PAT}/merge-queue`]: b }, records);
  assert.equal((await load(pairs, [403, {}])).length, 1);
  await assert.rejects(load([403, {}], [403, {}]), status(403));
  const [merge, pair] = await load(pairs, merges), a = SCREENS['w-duplicate-records'].rowActions;
  const calls = hospital({ [`POST ${PAT}/merge-requests`]: { requestId: REQ, status: 'PENDING' }, [`POST ${PAT}/merge-requests/${REQ}/decision`]: {} });
  await a['Send for merge'].submit({ values: { 0: P2, 1: 'Passport', 2: 'X 1234567' }, row: pair, key: KEY, ctx: records });
  assert.deepEqual(calls[0].body, { commandId: KEY, sourcePatientId: P1, targetPatientId: P2, evidenceRef: 'PASSPORT:X-1234567' });
  assert.equal(a['Approve the merge'].check({ 0: 'Yes' }, records, merge).length, 1);
  assert.equal(a['Approve the merge'].check({ 0: 'Yes', 1: 'yes' }, records, merge).length, 0);
  await a['Approve the merge'].submit({ values: { 0: 'Yes', 1: 'yes' }, row: merge, key: KEY, ctx: records });
  await a['Not the same person'].submit({ values: { 0: 'Not the same person' }, row: merge, key: KEY, ctx: records });
  assert.deepEqual(calls.slice(1).map((c) => c.body), [{ commandId: KEY, approve: true, reasonCode: 'SAME_PERSON_CONFIRMED', openWorkSeen: true }, { commandId: KEY, approve: false, reasonCode: 'NOT_SAME_PERSON' }]);
  hospital({ [`POST ${PAT}/merge-requests/${REQ}/decision`]: [409, { error: 'maker_checker_same_person' }] });
  await assert.rejects(a['Approve the merge'].submit({ values: { 0: 'Yes', 1: 'yes' }, row: merge, key: KEY, ctx: records }), (e) => e.status === 422 && /another person must decide/.test(e.message));
});
test('documents: the archive by state', async () => {
  const doc = { itemId: 'd1', title: 'Referral letter', status: 'DOCUMENT_DRAFT', itemVersion: 1, documentVersion: null, signedAt: null, printCount: 0, lastPrintedAt: null, language: 'en' };
  const x = await rows('w-rec-documents', { 'GET operations/operations/M31/documents': [doc, { ...doc, itemId: 'd2', status: 'DOCUMENT_SIGNED' }] }, ctx('records'));
  assert.deepEqual(x.map((r) => r.tags), [['To sign'], ['Filed']]);
});
test('home: only lines with something to do; one refusal is left out, all refused is said', async () => {
  hospital({ ...base, [`GET ${S}/appointments/day`]: [403, {}] });
  assert.deepEqual((await HOME.reception(desk)).map((x) => [x.screen, x.count]), [['arrivals', 1], ['w-today-s-queue', 1]]);
  hospital({ [`GET ${ARR}`]: [403, {}], [`GET ${S}/appointments/day`]: [403, {}] });
  await assert.rejects(HOME.reception(desk), status(403));
});
test('every drawn button of these pages works or says why, in both languages', () => {
  const pages = Object.keys(SCREENS).flatMap((k) => (k.includes(':') ? [k] : Object.keys(SPEC.screens).filter((s) => s.endsWith(`:${k}`))));
  for (const p of pages) { const [d, id] = p.split(':'); for (const of of ['page', 'record']) for (const b of buttonsOf(d, id, SPEC.screens[p], of)) if (b.target.kind === 'missing') assert.ok(b.target.why.includes('|'), `${p} ${b.key}`); }
});
test('clinic day and booking: the hospital’s day, plain words in both languages, never a code or "Request failed"', async () => {
  const { dayWindow } = await app('src/clinic/api.ts'), { clinicError } = await app('src/clinic/text.ts'), { receptionError } = await app('src/reception/text.ts'), { ApiError } = await app('src/api/client.ts');
  assert.deepEqual(dayWindow(0), { from: new Date(`${hospitalToday()}T00:00:00+01:00`).toISOString(), to: new Date(Date.parse(`${hospitalToday()}T00:00:00+01:00`) + 86_400_000).toISOString() });
  for (const lang of ['en', 'fr']) for (const [s, code] of [[500], [409, 'roster_unavailable'], [409, 'booking_conflict'], [422, 'invalid_booking'], [409, 'patient_mismatch'], [0]])
    for (const say of [clinicError, receptionError]) assert.doesNotMatch(say(new ApiError(s, `Request failed (${s})`, code && { error: code }), lang), /_|Request failed/, `${s} ${code}`);
});
test('my leave: the precise reason of the HR service ({error}) is read', async () => {
  const { codeOf } = await app('src/self/api.ts'), { ApiError } = await app('src/api/client.ts');
  assert.equal(codeOf(new ApiError(409, '', { error: 'insufficient_leave' })), 'insufficient_leave');
  assert.equal(codeOf(new ApiError(409, '', { code: 'not_found' })), 'not_found');
});
test('visitor desk: a try whose answer was lost is sent again with the same key and body; a new entry gets its own', async () => {
  const g7 = await app('src/console/api.ts'), V = 'hr/hr/visitors', p = { id: 'v1', code: 'ABCD2345', visitorName: 'Test Visitor', phone: null, patientRef: null, wardLabel: null, validUntil: '2099-01-01T00:00:00Z', status: 'ISSUED', checkedInAt: null, checkedOutAt: null };
  const pass = { id: 'v1', pass_code: 'ABCD2345' }, block = { id: 'b1', name: 'Test', phone: '1', reason: 'x', status: 'ACTIVE', blockedAt: startsAt };
  for (const [path, answer, go] of [[`${V}/passes`, p, () => g7.issuePass({ visitorName: 'Test Visitor', hours: 4 })], [`${V}/blocked`, block, () => g7.blockVisitor({ phone: '1', reason: 'x' })],
    [`${V}/passes/ABCD2345/check-in`, p, () => g7.checkIn(pass)], [`${V}/passes/ABCD2345/check-out`, p, () => g7.checkOut(pass)], [`${V}/blocked/b1/remove`, block, () => g7.unblockVisitor('b1')]]) {
    let n = 0;
    const all = hospital({ [`POST ${path}`]: () => (n++ ? answer : 'no answer') });
    await assert.rejects(go(), status(0));
    await new Promise((r) => setTimeout(r, 5));
    await go(); await go();
    const calls = sent(all);
    assert.deepEqual(calls[1], calls[0], path);
    assert.notEqual(calls[2].key, calls[0].key, path);
  }
});
test('refusal codes are read by one function, whichever way the service spells them', async () => {
  const { serviceCode } = await app('src/drawn/wire/util.ts'), { ApiError } = await app('src/api/client.ts');
  assert.deepEqual([serviceCode(new ApiError(409, '', { error: 'a_b' })), serviceCode(new ApiError(409, '', { code: 'c_d' })), serviceCode(new ApiError(500, '')), serviceCode(new Error('x'))], ['a_b', 'c_d', 'unavailable', 'unavailable']);
  for (const [f, name] of [['src/self/api.ts', 'codeOf'], ['src/referrals/text.ts', 'serviceCode'], ['src/consult/orders.ts', 'codeOf']]) assert.equal((await app(f))[name], serviceCode, f);
});

/* ---- rights: names as the services check them ---- */
const JOBS = (await import('node:module')).createRequire(import.meta.url)('../src/medicuria/jobRights.generated.json');
const heldBy = (job) => { const j = (JOBS.jobs ?? JOBS)[job]; return Array.isArray(j) ? j : j.rights ?? j.permissions; };
const { mayUse } = await app('src/drawn/access.ts');
const { wireOf } = await app('src/drawn/wire/index.ts');
const mine = (deskId, screen, of, job) => Object.entries(wireOf(deskId, screen)[of] ?? {}).filter(([, w]) => w.kind !== 'missing' && mayUse(w.needs, heldBy(job))).map(([k]) => k.split('|')[0]);

test('rights: every page and every working button of these pages names the rights its service checks', () => {
  for (const [id, s] of Object.entries(SCREENS).filter(([k]) => k !== 'reception:w-patients')) { // that page is the shared one with two buttons added
    const works = [...Object.entries(s.actions ?? {}), ...Object.entries(s.rowActions ?? {})].filter(([, w]) => w.kind !== 'missing');
    if (s.list || works.length) assert.ok(s.needs?.length, `${id} has no needs`);
    for (const [k, w] of works) assert.ok(w.needs?.length, `${id}: ${k} has no needs`);
  }
});
test('rights: reception, the guard and the records officer are offered what their services accept, and nothing else', () => {
  const open = (d, id, job) => mayUse(wireOf(d, id).needs, heldBy(job));
  for (const id of ['arrivals', 'register', 'w-appointments', 'w-today-s-queue', 'w-check-in-points', 'w-patient-documents']) assert.equal(open('reception', id, 'jobreceptionist'), true, id);
  // Reception reads and gives visitor passes; letting the visitor in or out stays with the guard (m24:gate_record).
  assert.equal(open('reception', 'w-visitors', 'jobreceptionist'), true);
  assert.deepEqual(mine('reception', 'w-visitors', 'actions', 'jobreceptionist'), ['Sign a visitor in']);
  assert.deepEqual(mine('reception', 'w-visitors', 'rowActions', 'jobreceptionist'), ['Visitor pass']);
  assert.equal(open('reception', 'w-visitors', 'jobcashier'), false);
  assert.equal(open('security', 'w-visitors', 'jobgateattendant'), true);
  assert.equal(open('security', 'w-gate-roll', 'jobgateattendant'), true);
  // A round is recorded as an incident report, which the guard may write.
  assert.equal(open('security', 'w-sec-rounds', 'jobgateattendant'), true);
  assert.deepEqual(mine('security', 'w-visitors', 'actions', 'jobgateattendant'), ['Sign a visitor in']);
  assert.deepEqual(mine('security', 'w-visitors', 'rowActions', 'jobgateattendant'), ['Visitor pass', 'Let in', 'Sign visitor out']);
  assert.equal(open('records', 'w-duplicate-records', 'jobmedicalrecordsofficer'), true);
  // The records officer may ask for a merge and a correction too; the service refuses the same person as the one who decides.
  assert.equal(open('records', 'w-request-a-merge', 'jobmedicalrecordsofficer'), true);
  assert.equal(open('records', 'w-record-corrections', 'jobmedicalrecordsofficer'), true);
  assert.ok(mine('records', 'w-duplicate-records', 'rowActions', 'jobmedicalrecordsofficer').includes('Send for merge'));
  assert.ok(mine('reception', 'w-patients', 'actions', 'jobreceptionist').includes('Request merge'));
  assert.ok(mine('reception', 'arrivals', 'rowActions', 'jobreceptionist').includes('Confirm arrival'));
});

/* ---- faults found on the demo, 23 December ---- */
test('names: a gateway that writes the commas as %2C makes the registry refuse the list; the names are then read one by one', async () => {
  const get = (path, q) => { const ids = String(q?.ids ?? '').split(','); return ids.length > 1 ? [400, { code: 'invalid_request' }] : { items: [person(ids[0], ids[0] === P1 ? 'First Person' : 'Second Person')] }; };
  const { people } = await app('src/drawn/wire/reception/common.ts'), real = globalThis.fetch;
  globalThis.fetch = async (u) => { const r = get('', { ids: decodeURIComponent(String(u).split('ids=')[1]) }), bad = Array.isArray(r); return { ok: !bad, status: bad ? 400 : 200, text: async () => JSON.stringify(bad ? r[1] : r) }; };
  try { assert.deepEqual([...(await people([P1, P2])).values()].map((p) => p.legalName), ['First Person', 'Second Person']); } finally { globalThis.fetch = real; }
});
test('register: the check for a record of the same name must be answered before a record is made', async () => {
  const w = SCREENS['reception:register'].actions.Register, k = stepKey(KEY, 81);
  const calls = hospital({ [`POST ${PAT}/search`]: [503, {}], [`POST ${PAT}`]: [201, { patientId: P1 }] });
  await assert.rejects(w.submit({ values: { ...newPerson, 0: 'Unread' }, row: null, key: k, ctx: desk }), status(503));
  assert.equal(sent(calls).length, 0);
});
test('details of a record not yet verified: reception corrects them at the record’s revision; a verified one is explained', async () => {
  const w = SCREENS['reception:w-patients'].actions['Correct details|Corriger les données'], record = { ...person(P1), revision: 4, birthInformation: 'KNOWN', language: 'fr' };
  const routes = { [`POST ${PAT}/search`]: { items: [{ patientId: P1 }] }, [`GET ${PAT}/${P1}`]: record, [`GET ${PAT}/names`]: { items: [person(P1)] }, [`POST ${PAT}/${P1}/demographics`]: { revision: 5 } };
  const values = { 0: 'A1B2C3D4', 1: 'Name', 2: 'test person', 3: 'Test  Persone', 6: 'Passport' };
  const calls = hospital(routes);
  await w.submit({ values, row: null, key: stepKey(KEY, 82), ctx: desk });
  const { correction, legalName, expectedRevision } = sent(calls)[0].body;
  assert.deepEqual({ correction, legalName, expectedRevision }, { correction: false, legalName: 'Test Persone', expectedRevision: 4 });
  hospital({ ...routes, [`POST ${PAT}/${P1}/demographics`]: [409, { code: 'verified_requires_correction' }] });
  await assert.rejects(w.submit({ values, row: null, key: stepKey(KEY, 83), ctx: desk }), (e) => /verified/.test(e.message));
});
test('staff entry by hand: the person is chosen from the directory and the time in is recorded for human resources', async () => {
  const w = SCREENS['w-scan-staff-badges'].actions['Enter the staff ID by hand'], staffId = 'f1000000-0000-4000-8000-000000000001';
  const calls = hospital({ 'GET hr/hr/staff-directory': { items: [{ id: staffId, displayName: 'Test Staff', role: 'Nurse', department: 'Ward' }] }, 'POST hr/hr/attendance': [201, { id: 'x', status: 'CAPTURED' }] });
  assert.deepEqual(await w.fields[0].options(desk, null), [{ value: staffId, label: 'Test Staff · Nurse · Ward' }]);
  await w.submit({ values: { 0: staffId, 1: '00:00' }, row: null, key: KEY, ctx: desk });
  const { body, key } = sent(calls)[0];
  assert.equal(key, KEY);
  assert.equal(body.source, 'MANUAL'); assert.equal(body.staffId, staffId); assert.equal(body.workDate, hospitalToday()); assert.equal(body.clockOut, null);
  assert.match(body.clockIn, /T23:00:00/);
});
test('emergency: when the reason cannot be stored the visit still goes on as an emergency, and the answer says so', async () => {
  const w = SCREENS.arrivals.rowActions['Emergency: skip payment'], [row] = await rows('arrivals');
  const calls = hospital({ ...base, [`POST ${ARR}/${A1}/identify`]: (q) => ((q?.body ?? q)?.payLaterReason ? [503, { code: 'unavailable' }] : { arrivalId: A1, queueNumber: 12, state: 'REGISTERED', revision: 4, queueState: 'AWAITING_TRIAGE' }), [`GET ${PAT}/names`]: { items: [person(P1)] } });
  const r = await w.submit({ values: { 0: P1, 4: 'Bleeding' }, row, key: stepKey(KEY, 84), ctx: desk });
  assert.deepEqual(sent(calls).map((c) => [c.body.visitType, c.body.payLaterReason]), [['EMERGENCY', 'Bleeding'], ['EMERGENCY', undefined]]);
  assert.match(r.message, /reason was not kept/);
});
test('emergency: when the session could not be read, nothing is sent again without its reason', async () => {
  const w = SCREENS.arrivals.rowActions['Emergency: skip payment'], [row] = await rows('arrivals');
  for (const body of [{ error: 'identity_unavailable' }, { code: 'identity_unavailable' }, { code: 'service_unavailable' }]) {
    const calls = hospital({ ...base, [`POST ${ARR}/${A1}/identify`]: [503, body], [`GET ${PAT}/names`]: { items: [person(P1)] } });
    await assert.rejects(w.submit({ values: { 0: P1, 4: 'Bleeding' }, row, key: stepKey(KEY, 84), ctx: desk }), status(503));
    assert.deepEqual([...new Set(sent(calls).map((c) => c.body.payLaterReason))], ['Bleeding']);
  }
});
test('confirm arrival: a second ticket for the same patient is explained', async () => {
  const w = SCREENS.arrivals.rowActions['Confirm arrival'], [row] = await rows('arrivals');
  hospital({ ...base, [`POST ${ARR}/${A1}/identify`]: [409, { code: 'already_arrived' }] });
  await assert.rejects(w.submit({ values: { 0: P1 }, row, key: stepKey(KEY, 85), ctx: desk }), (e) => /already has a ticket/.test(e.message));
});
test('clinic times: reception opens the times of a day, each once and with its own key', async () => {
  const w = SCREENS['w-appointments'].actions['Open clinic times|Ouvrir des créneaux'], values = { 0: 'aa000000-0000-4000-8000-000000000001', 1: '05/01/2099', 2: '09:00', 3: '10:00', 4: '20' };
  const calls = hospital({ 'POST scheduling/scheduling/slots': [201, { id: 'x', status: 'OPEN', version: 1 }] });
  const r = await w.submit({ values, row: null, key: KEY, ctx: desk });
  assert.deepEqual(sent(calls).map((c) => [c.body.startsAt, c.body.endsAt]), [['2099-01-05T08:00:00.000Z', '2099-01-05T08:20:00.000Z'], ['2099-01-05T08:20:00.000Z', '2099-01-05T08:40:00.000Z'], ['2099-01-05T08:40:00.000Z', '2099-01-05T09:00:00.000Z']]);
  assert.equal(new Set(sent(calls).map((c) => c.key)).size, 3);
  assert.match(r.message, /^3 times are open/);
  await assert.rejects(w.submit({ values: { ...values, 3: '08:30' }, row: null, key: stepKey(KEY, 86), ctx: desk }), status(422));
});
test('send to triage: a registered arrival nobody has triaged yet gets one case, with the arrival’s own id', async () => {
  const w = SCREENS.arrivals.rowActions['Send to triage|Envoyer au triage'], a = arrival({ identified: true, patientId: P1, state: 'REGISTERED', admission: 'AWAITING_TRIAGE', awaitingTriage: true });
  const [row] = await rows('arrivals', { ...base, [`GET ${ARR}`]: day([a]), [`GET ${QUEUE}`]: { entries: [] } });
  assert.equal(row.status.label.split('|')[0], 'Go to triage');
  assert.equal(w.when(row), true);
  const calls = hospital({ [`POST clinical/triage/patients/${P1}/cases/${A1}/intake`]: { revision: 1 } });
  await w.submit({ values: {}, row, key: KEY, ctx: desk });
  assert.deepEqual(sent(calls)[0].body, { commandId: 'd0000000-0000-8000-8000-000000000004', expectedRevision: 0 });
  const [done] = await rows('arrivals', { ...base, [`GET ${ARR}`]: day([{ ...a, awaitingTriage: false }]), [`GET ${QUEUE}`]: { entries: [] } });
  assert.equal(w.when(done), false);
});
test('visitor check: an unknown code is said in plain words', async () => {
  hospital({});
  await assert.rejects(SCREENS['w-visitor-check'].actions['Check visitor'].submit({ values: { 0: 'ABCD2345', 1: 'Only check' }, row: null, key: KEY, ctx: desk }), (e) => /No pass has this code/.test(e.message));
});
/* ---- found on the demonstration hospital, second round ---- */
test('register sent twice: the ticket already given is read back, never reported as missing', async () => {
  const w = SCREENS['reception:register'].actions.Register, values = { ...newPerson, 14: 'Consultation', 15: POINT };
  // The registry's ticket carries the patient by now, so the service no longer takes the same command for it.
  const routes = (a) => ({ ...base, [`GET ${ARR}`]: day([a]), [`POST ${PAT}/search`]: { items: [] }, [`POST ${PAT}`]: { patientId: P1 }, [`POST ${PAT}/${P1}/attributes`]: {}, [`POST ${ARR}`]: [409, { code: 'command_id_reused' }] });
  hospital(routes(arrival({ patientId: P1, state: 'REGISTERED', admission: 'AWAITING_TRIAGE' })));
  assert.match((await w.submit({ values, row: null, key: stepKey(KEY, 101), ctx: desk })).message, /Ticket G-012\. Send the person to triage first/);
  hospital(routes(arrival({ patientId: P2, state: 'REGISTERED', admission: 'AWAITING_TRIAGE' })));
  assert.match((await w.submit({ values, row: null, key: stepKey(KEY, 102), ctx: desk })).message, /ticket is not confirmed/);
});
test('removing twice: the service no longer finds the closed arrival, and that counts as removed', async () => {
  const rm = SCREENS.arrivals.rowActions['Remove from the queue|Retirer de la file'], [a] = await rows('arrivals');
  hospital({ ...base, [`GET ${ARR}`]: day([arrival({ state: 'CANCELLED' })]), [`POST ${ARR}/${A1}/cancel`]: [404, { code: 'not_found' }] });
  assert.equal((await rm.submit({ values: { 0: 'Left' }, row: a, key: KEY, ctx: desk })).kind, 'sent');
  hospital({ ...base, [`POST ${ARR}/${A1}/cancel`]: [404, { code: 'not_found' }] });
  await assert.rejects(rm.submit({ values: { 0: 'Left' }, row: a, key: KEY, ctx: desk }), status(404));
});
test('merge request: the answer names both record numbers, since duplicates bear the same name', async () => {
  const w = SCREENS['w-request-a-merge'].actions['Request merge'];
  hospital({ [`POST ${PAT}/search`]: (c) => ({ items: [{ patientId: c.body.recordPrefix === 'a1b2c3d4' ? P1 : P2 }] }), [`GET ${PAT}/names`]: { items: [person(P1), person(P2)] }, [`POST ${PAT}/merge-requests`]: [201, {}] });
  const m = (await w.submit({ values: { 0: 'A1B2C3D4', 1: 'B1B2C3D4', 2: 'Passport', 3: 'X1234567' }, row: null, key: stepKey(KEY, 103), ctx: desk })).message;
  assert.match(m, /Test Person B1B2C3D4 → Test Person A1B2C3D4/);
});

/* ---- faults found page by page, 24 December ---- */
test('roll call: the guard, who may read every timetable but not the staff figures, sees every department on duty today', async () => {
  const shift = (id) => ({ staffId: `s-${id}`, staffNumber: `T-${id}`, displayName: `Test ${id}`, role: 'Nurse', shiftId: `h-${id}`, startsAt, endsAt: startsAt, state: 'UPCOMING' }), today = hospitalToday();
  const roster = (departmentCode, periodStart = today, periodEnd = today) => ({ id: departmentCode + periodStart, departmentCode, periodStart, periodEnd, status: 'PUBLISHED' });
  const read = { 'GET hr/hr/staff-figures': [403, {}], 'GET hr/hr/rosters': { items: [roster('A'), roster('A'), roster('B'), roster('OLD', '2020-01-01', '2020-01-31')] }, 'GET hr/hr/rosters/shifts': (c) => ({ unit: { name: c.query.unit }, items: [shift(c.query.unit)] }) };
  assert.deepEqual((await rows('w-gate-roll', read, ctx('security'))).map((r) => r.title), ['Test A', 'Test B']);
  // Every timetable could be read and none is for today: the list is empty, and no line pretends to be a person.
  assert.deepEqual(await rows('w-gate-roll', { ...read, 'GET hr/hr/rosters': { items: [] } }, ctx('security')), []);
});
test('did not come: an appointment only asked for is confirmed first, and one still to come is never offered', async () => {
  const w = SCREENS['w-appointments'].rowActions['Did not come|Patient absent'], asRow = (appt, tags) => ({ id: APPT, title: 'Test Person', tags, raw: { kind: 'appointment', appt } });
  const row = asRow(appointment, ['Today', 'Calendar']);
  assert.equal(w.when(row), true);
  assert.equal(w.when(asRow({ ...appointment, status: 'CONFIRMED', startsAt: '2099-01-01T09:00:00Z' }, ['Calendar'])), false);
  assert.equal(w.when(asRow({ ...appointment, status: 'ARRIVED' }, ['Today'])), false);
  const ok = { [`POST ${S}/appointments/${APPT}/confirm`]: {}, [`POST ${S}/appointments/${APPT}/no-show`]: {} };
  let calls = hospital(ok);
  await w.submit({ values: {}, row, key: KEY, ctx: desk });
  assert.deepEqual(calls.map((c) => [c.path.split('/').pop(), c.body, c.key]), [['confirm', { expectedVersion: 1 }, stepKey(KEY, 1)], ['no-show', { expectedVersion: 2, reasonCode: 'PATIENT_DID_NOT_ATTEND' }, KEY]]);
  calls = hospital(ok);
  await w.submit({ values: {}, row: asRow({ ...appointment, status: 'CONFIRMED', version: 4 }, ['Today']), key: KEY, ctx: desk });
  assert.deepEqual(calls.map((c) => [c.path.split('/').pop(), c.body.expectedVersion]), [['no-show', 4]]);
});
test('check-in points: a door already written with its word is not named twice', async () => {
  const PT = 'clinical/triage/consultation-points', D = 'clinical/triage/queue-calls/points', point = { pointId: POINT, code: 'OPD', nameEn: 'OPD', nameFr: 'OPD', department: 'Ward', active: true, revision: 4, staff: [] };
  const sub = async (door, d) => (await rows('w-check-in-points', { [`GET ${PT}`]: { canManage: true, points: [point] }, [`GET ${D}`]: { points: [{ pointId: POINT, door, block: null, floor: null }] } }, d))[0].sub;
  assert.equal(await sub('Porte 10', ctx('reception', 'fr')), 'Ward · Porte 10');
  assert.equal(await sub('Room 4', desk), 'Ward · Room 4');
  assert.equal(await sub('3B', desk), 'Ward · Door 3B');
});
test('waiting room: the ticket printed there does not give its number as the person’s name', async () => {
  const [row] = await rows('w-waiting-room-screen'), doc = await SCREENS['w-waiting-room-screen'].rowActions['Queue ticket'].load(desk, row);
  assert.equal(doc.number, 'G-007');
  assert.equal(doc.facts.find(([l]) => l.startsWith('Name|'))?.[1] ?? null, null);
  const [, named] = await rows('arrivals');
  assert.equal((await SCREENS.arrivals.rowActions['Queue ticket'].load(desk, named)).facts[0][1], 'Test Person');
});
test('visitors at the gate: the drawn question about the identity card is asked, and only there', async () => {
  const { wireOf: at } = await app('src/drawn/wire/index.ts');
  const last = (d) => at(d, 'w-visitors').actions['Sign a visitor in'].fields.at(-1);
  assert.match(last('security').l, /^Identity card seen\|/);
  assert.equal(last('security').req, true);
  assert.match(last('reception').l, /^Leaves before\|/);
});
test('records office: a tab the system can never fill is left out, and an empty page says why', () => {
  assert.deepEqual(SCREENS['w-rec-documents'].list.noTabs, ['To file']);
  assert.match(SCREENS['w-rec-release'].noList, /\w.*\|\w/);
});
test('register: starts with the hospital’s own language and document rule; unread settings change nothing', async () => {
  const w = SCREENS['reception:register'].actions.Register, S = `GET ${PAT}/reception-settings`, set = (language, doc) => ({ [S]: { settings: [{ key: 'm01.reception.defaultRegistrationLanguage', value: language }, { key: 'm01.reception.identityDocumentType', value: doc }] } });
  hospital(set('fr', 'OPTIONAL'));
  assert.deepEqual(await w.initial(desk, null), { 9: 'French', 6: 'No document presented' });
  hospital(set('en', 'REQUIRED'));
  assert.deepEqual(await w.initial(desk, null), { 9: 'English' });
  hospital({ [S]: [403, {}] });
  assert.deepEqual(await w.initial(desk, null), {});
});
test('no answer: the button stands on a called ticket only where the hospital shows it', async () => {
  const called = { ...base, [`GET ${QUEUE}`]: { entries: [{ ...entry, state: 'CALLED', calledCount: 1, calledAt: '2026-12-24T09:00:00Z' }] } };
  const w = SCREENS.arrivals.rowActions['No answer|Pas de réponse'];
  const shown = async (settings) => w.when((await rows('arrivals', { ...called, ...(settings ? { [`GET ${PAT}/reception-settings`]: { settings } } : {}) })).find((r) => r.id === A2));
  const key = 'm01.reception.noAnswerButton';
  assert.equal(await shown([{ key, value: 'SHOWN' }]), true);
  assert.equal(await shown([{ key, value: 'HIDDEN' }]), false);
  assert.equal(await shown(null), false);
});
test('clinic times: the button goes where the hospital does not let this job open them', async () => {
  const w = SCREENS['w-appointments'], open = w.actions['Open clinic times|Ouvrir des créneaux'], S = 'scheduling/scheduling';
  const load = async (answer) => { hospital({ ...base, [`GET ${S}/appointments/day`]: { items: [] }, [`GET ${S}/reception-publish-settings`]: answer }); await w.list.load(desk); return open.offered(); };
  assert.equal(await load({ viewerMayPublish: false }), false);
  assert.equal(await load({ viewerMayPublish: true }), true);
  assert.equal(await load([503, {}]), true); // not read: the service decides
});
test('identity documents: the hospital’s own list with its words, else the built-in one', async () => {
  const f = SCREENS['reception:register'].actions.Register.fields, doc = f[6], issuer = f[18];
  const code = (c, en, fr, x) => ({ codeId: c, codeKind: 'IDENTIFIER_SYSTEM', code: c, labelEn: en, labelFr: fr, issuerRequired: false, status: 'ACTIVE', ...x });
  const ask = async (answer) => { hospital({ ...base, [`GET ${PAT}/attribute-codes`]: answer }); return doc.options(desk, null); };
  const own = await ask({ items: [code('PASSPORT', 'Travel passport', 'Passeport'), code('REFUGEE_CARD', 'Refugee card', 'Carte de réfugié', { issuerRequired: true }), code('OLD', 'Old', 'Ancien', { status: 'PROPOSED' }), code('PHONE', 'Phone', 'Téléphone', { codeKind: 'CONTACT_USE' })] });
  assert.deepEqual(own.map((o) => [o.value, o.label]), [['Passport', 'Travel passport'], ['REFUGEE_CARD', 'Refugee card'], ['No document presented', 'No document presented']]);
  assert.equal(issuer.when({ 6: 'REFUGEE_CARD' }), true);
  assert.equal(issuer.when({ 6: 'Passport' }), false);
  const calls = hospital({ ...base, [`POST ${PAT}/search`]: { items: [] }, [`POST ${PAT}`]: [201, { patientId: P2 }] });
  await SCREENS['reception:register'].actions.Register.submit({ values: { ...newPerson, 6: 'REFUGEE_CARD', 7: 'R-1', 18: 'UNHCR' }, row: null, key: stepKey(KEY, 91), ctx: desk });
  const made = sent(calls).find((c) => c.path === PAT).body;
  assert.deepEqual([made.identityDocumentType, made.identityDocumentNumber, made.identityDocumentIssuer], ['REFUGEE_CARD', 'R-1', 'UNHCR']);
  for (const none of [[403, {}], { items: [] }]) assert.equal((await ask(none)).length, 6);
  assert.equal(issuer.when({ 6: 'REFUGEE_CARD' }), false);
});
