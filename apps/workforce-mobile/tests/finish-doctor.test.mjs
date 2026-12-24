/** The doctor's answers to the pharmacy, children's growth and orders. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/doctor.ts');
const { rowById } = await app('src/drawn/wire/rows.ts');
const { buttonOf, buttonsOf } = await app('src/drawn/buttons.ts');
const { screenOf } = await app('src/drawn/spec.ts');
const { hospitalToday } = await app('src/drawn/wire/util.ts');
const P1 = '11111111-1111-4111-8111-111111111111', E1 = '22222222-2222-4222-8222-222222222222', X = '33333333-3333-4333-8333-333333333333', Q = '44444444-4444-4444-8444-444444444444', S1 = '55555555-5555-4555-8555-555555555555', W = '66666666-6666-4666-8666-666666666666';
const SEND = `${KEY.slice(0, -1)}9`;
const c = ctx('doctor'), fr = ctx('doctor', 'fr');
const names = { 'GET clinical/clinical/patients/names': { items: [{ patientId: P1, legalName: 'TEST PATIENT ONE', dateOfBirth: '2025-12-16', administrativeSex: 'female' }] } };
const staff = { 'GET hr/hr/staff-directory': { items: [{ id: '1', userRef: S1, displayName: 'TEST SURGEON', role: '', department: '' }, { id: '2', userRef: W, displayName: 'TEST NURSE', role: '', department: 'Ward' }] } };
const row = (raw, id = 'r') => ({ id, title: 'TEST PATIENT ONE', raw });
const en = (s) => String(s).split('|')[0];
const fact = (d, l) => en(d.facts.find(([k]) => en(k) === l)?.[1] ?? '');
const all = (d) => JSON.stringify(d);
const writes = (calls) => calls.filter((x) => x.method !== 'GET');
const paperOf = (screen, key) => { const w = SCREENS[screen].rowActions; return w[Object.keys(w).find((k) => en(k) === key)]; };

// ---- answering the pharmacy

const ORDERS = {
  ...names, 'GET clinical/clinical/orders/search': (x) => ({ items: x.query.kind === 'medication' ? [{ kind: 'medication', orderId: X, patientId: P1, status: 'AUTHORIZED', display: 'Amoxicillin', orderedAt: '2026-12-23T08:00:00Z' }, { kind: 'medication', orderId: E1, patientId: P1, status: 'AUTHORIZED', display: 'Paracetamol', orderedAt: '2026-12-22T08:00:00Z' }] : [] }),
  'GET operations/operations/M15/requests': [], 'GET pharmacy/pharmacy/questions/open': [{ questionId: Q, orderRef: X, askedAt: '2026-12-23T09:00:00Z' }],
  [`GET pharmacy/pharmacy/orders/${X}/questions`]: [{ questionId: Q, status: 'OPEN', reasonCode: 'DOSE', message: 'Is it 500 mg?', askedAt: '2026-12-23T09:00:00Z' }],
};
test('a prescription the pharmacy asks about says so with the question, and only that one can be answered', async () => {
  hospital(ORDERS);
  const [asked, other] = await SCREENS['w-orders-prescriptions'].list.load(c), b = SCREENS['w-orders-prescriptions'].rowActions['Answer pharmacy'];
  assert.equal(fact(asked, 'Question of the pharmacy'), 'Is it 500 mg?'); assert.match(asked.status.label, /Pharmacy/);
  assert.equal(b.when(asked), true); assert.equal(b.when(other), false);
});
test('the answer goes to that question, with the same key when it is sent again', async () => {
  let lost = true;
  const calls = hospital({ ...ORDERS, [`POST pharmacy/pharmacy/questions/${Q}/reply`]: () => { if (lost) { lost = false; return 'no answer'; } return { status: 'REPLIED' }; } });
  const [asked] = await SCREENS['w-orders-prescriptions'].list.load(c), b = SCREENS['w-orders-prescriptions'].rowActions['Answer pharmacy'];
  assert.equal(b.check({ 0: 'ok' }, c, asked).length, 1); assert.equal(b.check({ 0: 'Yes, 500 mg' }, c, asked).length, 0);
  const go = () => b.submit({ values: { 0: ' Yes, 500 mg ' }, row: asked, key: KEY, ctx: c });
  await assert.rejects(go()); await go();
  const w = writes(calls);
  assert.deepEqual(w.map((x) => [x.key, x.body]), [[KEY, { reply: 'Yes, 500 mg' }], [KEY, { reply: 'Yes, 500 mg' }]]);
});
test('a question somebody else already answered is refused in plain words', async () => {
  hospital({ [`POST pharmacy/pharmacy/questions/${Q}/reply`]: [409, { code: 'invalid_transition' }] });
  await assert.rejects(SCREENS['w-orders-prescriptions'].rowActions['Answer pharmacy'].submit({ values: { 0: 'Yes, 500 mg' }, row: row({ questionId: Q }), key: KEY, ctx: c }), /already/);
});
test('orders still show when the pharmacy does not answer', async () => {
  hospital({ ...ORDERS, 'GET pharmacy/pharmacy/questions/open': [503, {}] });
  assert.equal((await SCREENS['w-orders-prescriptions'].list.load(c)).length, 2);
});

// ---- children

const CHILD = `clinical/clinical/maternity/children/${P1}`;
test('growth is written in the child’s own measures, with arm band and swelling in the note', async () => {
  const f = SCREENS['w-ped-growth'].actions['Growth and nutrition'], calls = hospital({ [`POST ${CHILD}/measurements`]: { recordId: X } });
  const v = { 0: P1, 1: '9,1', 2: '74', 3: '', 4: '112', 5: 'Yes' };
  assert.deepEqual(f.check(v, c, null), []);
  assert.equal(f.check({ ...v, 1: '', 2: '', 3: '' }, c, null).length, 1); assert.equal(f.check({ ...v, 1: '900' }, c, null).length, 1);
  await f.submit({ values: v, row: null, key: KEY, ctx: c });
  assert.deepEqual(writes(calls)[0].body, { commandId: KEY, measuredOn: hospitalToday(), weightKg: 9.1, heightCm: 74, note: 'Arm band (mm): 112; Swelling of both feet: Yes' });
});
test('the children page lists who is due, one line per child, and finds any other child', async () => {
  hospital({ ...names, 'GET clinical/clinical/maternity/vaccines-due': { items: [{ recordId: 'a', patientId: P1, vaccine: 'Penta', nextDueOn: '2026-01-10' }, { recordId: 'b', patientId: P1, vaccine: 'Polio', nextDueOn: '2026-01-10' }], truncated: false } });
  const l = SCREENS['w-ped-growth'].list, got = await l.load(c);
  assert.equal(got.length, 1); assert.match(got[0].sub, /Penta, Polio/); assert.ok(l.search);
});
test('growth record: age on the day, and a measure entered by mistake is left out', async () => {
  hospital({ ...names, [`GET ${CHILD}/measurements`]: { items: [{ recordId: 'b', measuredOn: '2026-12-16', weightKg: 9.1, heightCm: 74, errorReason: null }, { recordId: 'x', measuredOn: '2026-11-01', weightKg: 91, errorReason: 'Wrong child' }, { recordId: 'a', measuredOn: '2026-09-16', weightKg: 8.4, heightCm: 70, errorReason: null }] } });
  const d = await paperOf('w-ped-growth', 'Growth record').load(c, row({ patientId: P1 }));
  assert.deepEqual(d.lines, [['16/09/2026', '9 months', '8.4 kg', '70 cm', ''], ['16/12/2026', '12 months', '9.1 kg', '74 cm', '']]); assert.doesNotMatch(all(d), /91 kg/);
});
test('vaccination card: doses, those at birth, the next date and the reaction; mistakes left out', async () => {
  hospital({ ...names, [`GET ${CHILD}/vaccines`]: { atBirth: [{ care: 'BCG', doneAt: '2025-12-16T08:00:00Z' }], items: [{ recordId: 'a', vaccine: 'Penta', doseNumber: 3, givenOn: '2026-03-18', nextDueOn: '2026-09-18', reaction: 'Fever', errorReason: null }, { recordId: 'b', vaccine: 'Rota', doseNumber: 1, givenOn: '2026-03-18', errorReason: 'Mistake' }] } });
  const d = await paperOf('w-ped-growth', 'Vaccination card').load(c, row({ patientId: P1 }));
  assert.deepEqual(d.lines, [['BCG', 'At birth', '16/12/2025', ''], ['Penta', '3', '18/03/2026', '18/09/2026']]); assert.match(all(d), /Fever/); assert.doesNotMatch(all(d), /Rota/);
});
test('the page buttons choose the child, then open that child’s paper by a button that exists', async () => {
  hospital(names);
  for (const [b, key] of [['Print growth record', 'Growth record'], ['Print vaccination card', 'Vaccination card']]) {
    const o = await SCREENS['w-ped-growth'].actions[b].submit({ values: { 0: P1 }, row: null, key: KEY, ctx: c }), q = new URL(o.open, 'https://x.test').searchParams;
    assert.equal(q.get('a'), key); assert.equal(rowById(q.get('row')).raw.patientId, P1);
    assert.equal(buttonOf('pediatrician', 'w-ped-growth', screenOf('pediatrician', 'w-ped-growth'), 'record', key).target.kind, 'doc');
  }
});

// ---- death and discharge

const DEATH = { confirmationId: X, patientId: P1, encounterId: E1, confirmedBy: S1, confirmedAt: '2026-12-23T08:00:00Z', causeDirect: 'Septic shock', causeDueTo: null, causeUnderlying: 'Pneumonia', manner: 'NATURAL', corrected: false };
test('death record: only a confirmed death can be chosen, and it prints what the doctor wrote', async () => {
  hospital({ ...names, ...staff, 'GET clinical/clinical/death-confirmations': { items: [DEATH], notShown: 0, truncated: false } });
  const f = SCREENS['w-inpatients'].actions['Death record'], [o] = await f.fields[0].options(c, null), r = await f.submit({ values: { 0: o.value }, row: null, key: KEY, ctx: c });
  const chosen = rowById(new URL(r.open, 'https://x.test').searchParams.get('row')), b = paperOf('w-inpatients', 'Death record'), d = await b.load(c, chosen);
  assert.equal(fact(d, 'Manner of death'), 'Natural'); assert.equal(fact(d, 'Confirmed by'), 'TEST SURGEON'); assert.match(all(d), /Septic shock.*Pneumonia/);
  assert.equal(b.when(row({ patientId: P1 })), false); assert.equal(b.when(chosen), true);
  hospital({ ...names, 'GET clinical/clinical/death-confirmations': { items: [], notShown: 0, truncated: false } });
  await assert.rejects(f.fields[0].options(c, null), /No confirmed death/);
});
const stay = `GET clinical/clinical/adt/encounters/${E1}`, inBed = row({ patientId: P1, encounterId: E1, admittedAt: '2026-12-20T08:00:00Z' });
test('discharge letter: this visit’s diagnoses, a suspected one said so, and the plan', async () => {
  hospital({ ...names, [`GET clinical/clinical/diagnoses/patients/${P1}`]: { diagnoses: [{ encounterId: E1, display: 'Pneumonia', certainty: 'SUSPECTED' }, { encounterId: X, display: 'Old fracture', certainty: 'CONFIRMED' }] }, [`${stay}/discharge-plan`]: { plan: { plannedDate: '2026-12-24', goingTo: 'Home', medicines: 'Finish the antibiotic', followUp: 'In 7 days', awaitedResults: '' } } });
  const d = await paperOf('w-ward-round', 'Discharge letter').load(c, inBed);
  assert.match(all(d), /Pneumonia · suspected/); assert.match(all(d), /Finish the antibiotic/); assert.doesNotMatch(all(d), /fracture/); assert.equal(fact(d, 'Going to'), 'Home');
});
test('no letter without a plan, and a plan that could not be read is not called missing', async () => {
  const base = { ...names, [`GET clinical/clinical/diagnoses/patients/${P1}`]: { diagnoses: [] } };
  hospital({ ...base, [`${stay}/discharge-plan`]: { plan: null } });
  await assert.rejects(paperOf('w-ward-round', 'Discharge letter').load(c, inBed), /Nothing is written yet/);
  hospital({ ...base, [`${stay}/discharge-plan`]: [503, {}] });
  await assert.rejects(paperOf('w-ward-round', 'Discharge letter').load(c, inBed), (e) => e.status === 503);
});

// ---- theatre

const CASE = { caseId: X, patientRef: P1, procedureCode: 'APPENDICECTOMY', laterality: 'RIGHT', surgeonId: S1, priority: 'ELECTIVE', scheduledStart: '2026-12-24T08:00:00Z', state: 'RECOVERY', version: 6 };
const M14 = 'operations/operations/M14', config = [{ kind: 'PROCEDURE', code: 'APPENDICECTOMY', labelEn: 'Appendix removed', labelFr: 'Appendicectomie', status: 'ACTIVE' }, { kind: 'DESTINATION', code: 'SURG', labelEn: 'Surgery', labelFr: 'Chirurgie', status: 'ACTIVE' }, { kind: 'CHECKLIST_ITEM', phase: 'SIGN_IN', code: 'ID', labelEn: 'Identity', labelFr: 'Identité', status: 'ACTIVE' }];
const details = { case: CASE, readiness: [], consentProofs: [], checklist: [{ phase: 'SIGN_IN', itemCode: 'ID', result: 'CONFIRMED', recordedAt: '2026-12-24T08:02:00Z' }], phaseStatus: { SIGN_IN: 'COMPLETE', TIME_OUT: 'MISSING' }, anaesthesia: [{ entryId: 'a', entryKind: 'NOTE', value: 'wrong', observedAt: '2026-12-24T08:10:00Z' }, { entryId: 'b', entryKind: 'NOTE', value: 'stable', observedAt: '2026-12-24T08:10:00Z', correctsEntryId: 'a' }], wardPreparation: [], handoverRequest: null, outcome: null };
const THEATRE = { ...names, ...staff, [`GET ${M14}/config`]: config, [`GET ${M14}/cases/${X}`]: details, [`GET ${M14}/cases/${X}/preop-assessments`]: { items: [] }, [`GET ${M14}/cases/${X}/medications`]: { items: [] }, [`GET ${M14}/cases/${X}/times`]: { current: null } };
test('consent form: the patient, the operation and the side, with nothing ticked', async () => {
  hospital(THEATRE);
  const d = await paperOf('w-theatre-today', 'Consent form').load(fr, row(CASE));
  assert.match(all(d), /Appendicectomie/); assert.match(all(d), /☐ J’accepte/);
});
test('operation record: a corrected note prints alone, unsigned is said, a phase not done is not shown as done', async () => {
  hospital({ ...THEATRE, [`GET ${M14}/cases/${X}/operative-notes`]: { items: [{ noteId: 'n2', correctsId: 'n1', procedureDone: 'Appendix removed whole', findings: 'Inflamed', bloodLossMl: 50, postOpOrders: 'Fluids', countedAtClosing: true, signedAt: null }, { noteId: 'n1', procedureDone: 'Old words', findings: 'x' }] } });
  const b = paperOf('w-theatre-today', 'Operation and anaesthesia record'), d = await b.load(c, row(CASE));
  assert.match(all(d), /removed whole/); assert.doesNotMatch(all(d), /Old words|wrong/); assert.equal(fact(d, 'Signed'), 'Not signed yet');
  const step = (l) => d.lines.find(([x]) => en(x) === l); assert.deepEqual(step('Sign in').map(en), ['Sign in', 'Yes', '09:02']); assert.equal(en(step('Time out')[1]), 'Not complete');
  assert.equal(b.when(row({ ...CASE, state: 'BOOKED' })), false);
});
test('pre-theatre checklist: nothing is said to be done when the ward has checked nothing, the answers when it has', async () => {
  hospital(THEATRE);
  const b = paperOf('w-theatre-today', 'Pre-theatre checklist');
  let d = await b.load(c, row(CASE));
  assert.ok(d.lines.slice(0, 8).every(([, v]) => en(v) === 'Not recorded'));
  hospital({ ...THEATRE, [`GET ${M14}/cases/${X}`]: { ...details, wardPreparation: [{ nameBand: true, consentSigned: true, siteMarked: true, allergiesWritten: true, jewelleryRemoved: true, vitalsTaken: true, lastFoodAt: '2026-12-23T19:00:00Z', recordedAt: '2026-12-24T06:00:00Z' }] } });
  d = await b.load(c, row(CASE));
  assert.equal(en(d.lines[0][1]), 'Yes'); assert.equal(en(d.lines[7][1]), 'Not recorded');
});
test('send to the ward: only from recovery, to somebody on shift, and a repeat sends the same words', async () => {
  let lost = true, version = 6;
  const calls = hospital({ ...THEATRE, [`GET ${M14}/handovers/receivers`]: [{ receiverId: W, shiftUntil: '2026-12-24T18:00:00Z' }], [`GET ${M14}/cases/${X}`]: () => ({ ...details, case: { ...CASE, version } }), [`POST ${M14}/cases/${X}/handover`]: () => { if (lost) { lost = false; version = 7; return 'no answer'; } return { requestId: Q }; } });
  const b = SCREENS['w-in-theatre-now'].rowActions['Send to the ward'];
  assert.equal(b.when(row(CASE)), true); assert.equal(b.when(row({ ...CASE, state: 'IN_PROCEDURE' })), false);
  assert.deepEqual((await b.fields[0].options(c, row(CASE))), [{ value: 'SURG', label: 'Surgery' }]);
  const [to] = await b.fields[1].options(c, row(CASE)); assert.match(to.label, /TEST NURSE/);
  const go = () => b.submit({ values: { 0: 'SURG', 1: to.value, 2: 'Appendix removed', 3: 'No allergy', 4: 'Stable', 5: 'Fluids', 6: '' }, row: row(CASE), key: SEND, ctx: c });
  await assert.rejects(go()); await go();
  const [a, again] = writes(calls);
  assert.deepEqual(again.body, a.body); assert.equal(again.key, a.key);
  assert.deepEqual(a.body, { commandId: SEND, expectedVersion: 6, receiverId: W, receiverName: 'TEST NURSE', destinationCode: 'SURG', situation: 'Appendix removed', background: 'No allergy', assessment: 'Stable', recommendation: 'Fluids' });
});
test('sending again to somebody else needs the reason; a missing recovery score is said plainly', async () => {
  const b = SCREENS['w-in-theatre-now'].rowActions['Send to the ward'], v = { 0: 'SURG', 1: `${W}~TEST NURSE`, 2: 'a', 3: 'b', 4: 'c', 5: 'd', 6: '' };
  const routes = { ...THEATRE, [`GET ${M14}/handovers/receivers`]: [{ receiverId: W }], [`GET ${M14}/cases/${X}`]: { ...details, handoverRequest: { requestId: Q } }, [`POST ${M14}/cases/${X}/handover`]: [409, { code: 'm14_recovery_score_missing' }] };
  let calls = hospital(routes);
  await assert.rejects(b.submit({ values: v, row: row(CASE), key: `${KEY.slice(0, -1)}1`, ctx: c }), /say why/); assert.equal(writes(calls).length, 0);
  calls = hospital(routes);
  await assert.rejects(b.submit({ values: { ...v, 6: 'Shift has ended' }, row: row(CASE), key: `${KEY.slice(0, -1)}2`, ctx: c }), (e) => e.status === 409 && !/m14_/.test(e.message));
  assert.equal(writes(calls)[0].body.previousRequestId, Q); assert.equal(writes(calls)[0].body.reassignReason, 'Shift has ended');
});

// ---- blood, labour, ultrasound

test('transfusion record: start, observations and reaction as recorded, and a line to fill in for what has not happened', async () => {
  hospital({ ...names, ...staff, [`GET operations/operations/M15/units/${X}/transfusion`]: [{ kind: 'START', recordedAt: '2026-12-24T08:00:00Z', actorId: W }, { kind: 'REACTION', recordedAt: '2026-12-24T08:20:00Z', actorId: W, reactionSeverity: 'SEVERE', reactionSigns: ['FEVER'], transfusionStopped: true, note: 'Shaking' }] });
  const d = await paperOf('w-blood-transfusion', 'Transfusion record').load(c, row({ unitId: X, unitRef: 'BB-1', productCode: 'PLASMA', groupCode: 'O+', patientRef: P1, reservation: { bedsideChecksPassed: 2 } }));
  const at = Object.fromEntries(d.lines);
  assert.match(at.Start, /09:00.*TEST NURSE/); assert.match(at.End, /^…+$/); assert.match(at.Reaction, /Shaking.*stopped/); assert.equal(at['Unit number'], 'BB-1');
});
test('ward round sheet of the labour ward lists every woman in labour', async () => {
  hospital({ ...names, 'GET clinical/clinical/maternity/labours': { items: [{ labourId: X, patientId: P1, bed: 'L1', startedAt: '2026-12-24T06:00:00Z', state: 'ACTIVE', lastAlert: true }] } });
  const d = await paperOf('w-labour-ward', 'Ward round sheet').load(c, row({ labourId: X }));
  assert.equal(d.lines.length, 1); assert.deepEqual(d.lines[0].slice(0, 2), ['L1', 'TEST PATIENT ONE']); assert.match(d.lines[0][3], /Check now/);
});
test('ultrasound report: the newest validated ultrasound, never an X-ray or a draft', async () => {
  const o = (orderId, orderedAt) => ({ kind: 'imaging', orderId, patientId: P1, status: 'VERIFIED', orderedAt });
  const routes = { ...names, 'GET clinical/clinical/orders/search': { items: [o('i1', '2026-12-01T08:00:00Z'), o('i2', '2026-12-02T08:00:00Z')] }, 'GET clinical/imaging/requests/i2': { modalityCode: 'DX', reports: [{ versionNo: 1, verifiedAt: 'x', findings: 'Chest' }] },
    'GET clinical/imaging/requests/i1': { modalityCode: 'US', procedureDisplay: 'Obstetric ultrasound', reports: [{ versionNo: 1, verifiedAt: '2026-12-01T10:00:00Z', findings: 'One living fetus', impression: 'Normal' }, { versionNo: 2, verifiedAt: null, findings: 'Draft words' }] } };
  hospital(routes);
  const b = paperOf('w-antenatal-anc-', 'Ultrasound report'), d = await b.load(c, row({ patientId: P1 }));
  assert.match(all(d), /One living fetus/); assert.doesNotMatch(all(d), /Chest|Draft/);
  hospital({ ...routes, 'GET clinical/clinical/orders/search': { items: [] } });
  await assert.rejects(b.load(c, row({ patientId: P1 })), /No validated ultrasound/);
});

// ---- rights and languages

test('each new button asks for the right its service checks', () => {
  const need = (s, k, of = 'rowActions') => SCREENS[s][of][Object.keys(SCREENS[s][of]).find((x) => en(x) === k)].needs;
  assert.deepEqual(need('w-orders-prescriptions', 'Answer pharmacy'), ['pharmacy.question.reply']);
  assert.deepEqual(need('w-in-theatre-now', 'Send to the ward'), ['m14:handover']);
  assert.deepEqual(need('w-ped-growth', 'Growth and nutrition', 'actions'), ['maternity:write']);
  assert.deepEqual(need('w-inpatients', 'Death record', 'actions'), ['triage:read', 'encounter.discharge.authorize']);
  assert.ok(need('w-ward-round', 'Discharge letter').every((x) => x.includes('diagnosis:read')));
  assert.deepEqual(need('w-antenatal-anc-', 'Ultrasound report'), ['imaging:read']);
});
test('every new button has both languages', () => {
  for (const [desk, s] of [['pediatrician', 'w-ped-growth'], ['doctor', 'w-inpatients'], ['theatre', 'w-in-theatre-now'], ['maternity', 'w-labour-ward']]) for (const of of ['page', 'record'])
    for (const b of buttonsOf(desk, s, screenOf(desk, s), of)) if (!['missing', 'filter'].includes(b.target.kind)) assert.match(b.label, /\|./, `${s}: ${b.label}`);
});
