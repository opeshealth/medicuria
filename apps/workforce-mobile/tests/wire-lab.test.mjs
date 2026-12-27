/** Laboratory, imaging and blood bank pages against pretend answers shaped like the services' own records. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/lab.ts');
const P1 = '11111111-1111-4111-8111-111111111111', O1 = '22222222-2222-4222-8222-222222222222', S1 = '33333333-3333-4333-8333-333333333333', X1 = '44444444-4444-4444-8444-444444444444', U1 = '55555555-5555-4555-8555-555555555555';
const lab = ctx('lab', 'en'), rad = ctx('radiologist', 'en'), echo = ctx('sonographer', 'en'), blood = ctx('bloodbank', 'en');
const names = { 'GET clinical/clinical/patients/names': { items: [{ patientId: P1, legalName: 'Test Patient' }] } };
const pack = (...v) => JSON.stringify(v.map(String));
const posts = (calls) => calls.filter((c) => c.method !== 'GET');
const row = (raw, id = 'r') => ({ id, title: 't', raw });
/** The same send twice (the answer to the first was lost) must be the same command with the same key. */
async function twice(calls, form, args) {
  await form.submit(args); const a = posts(calls).map((c) => ({ ...c })); calls.length = 0;
  await form.submit(args); assert.deepEqual(posts(calls), a);
  return a;
}
/** A refusal stays a refusal. One with a known code is said in words, as a 422: the only refusal whose own sentence the form shows alone. */
async function refused(routes, form, args, status, words) {
  hospital(routes);
  await assert.rejects(() => form.submit(args), (e) => (words ? e.status === 422 && words.test(e.message) : e.status === status));
}
const NOW = '20/12/2026 10:00', NOW_ISO = '2026-12-20T09:00:00.000Z';

test('collect: the list holds requests to accept and to collect, urgent first, with names', async () => {
  const order = (x) => ({ orderId: O1, patientId: P1, priority: 'ROUTINE', status: 'ACCEPTED', version: 2, testNames: ['Full blood count'], testCodes: ['FBC'], requestedAt: NOW_ISO, ...x });
  hospital({ ...names, 'GET clinical/clinical/lab/orders/status/RECOLLECT_REQUIRED': { orders: [] }, 'GET clinical/clinical/lab/orders/status/ACCEPTED': { orders: [order({})] }, 'GET clinical/clinical/lab/orders/status/REQUESTED': { orders: [order({ orderId: 'b', status: 'REQUESTED', priority: 'STAT' })] } });
  const rows = await SCREENS.collect.list.load(lab);
  assert.deepEqual(rows.map((r) => r.id), ['b', O1]);
  assert.equal(rows[1].title, 'Test Patient');
  assert.match(rows[1].sub, /Full blood count/);
  assert.equal(rows[1].status.label, 'To collect|À prélever');
  const a = SCREENS.collect.rowActions;
  assert.equal(a['Confirm collection'].when(rows[0]), false);
  assert.equal(a['Accept the request|Accepter la demande'].when(rows[0]), true);
});

test('collect: sends only the identifiers that were ticked, and repeats the same command', async () => {
  const path = `clinical/clinical/lab/specimens/${S1}/collect`, form = SCREENS.collect.rowActions['Confirm collection'];
  const values = { 0: pack(S1, 3), 1: 'yes', 2: '', 3: 'yes', 4: '', 5: 'lababcdefghjk', 6: 'EDTA', 7: NOW, 8: '' };
  assert.deepEqual(form.check(values, lab, null), []);
  assert.equal(form.check({ ...values, 3: '' }, lab, null).length, 1);
  const calls = hospital({ [`POST ${path}`]: { id: S1 } });
  const [c] = await twice(calls, form, { values, row: row({}), key: KEY, ctx: lab });
  assert.equal(c.path, path); assert.equal(c.key, KEY);
  assert.deepEqual(c.body, { commandId: KEY, identifiersVerified: ['NAME', 'HOSPITAL_NUMBER'], labelReadback: 'LABABCDEFGHJK', containerCode: 'EDTA', collectedAt: NOW_ISO, expectedVersion: 3 });
  await refused({ [`POST ${path}`]: [409, { code: 'stale_version' }] }, form, { values, row: row({}), key: KEY, ctx: lab }, 409);
});

test('result: a number goes with its unit, a test not done without one', async () => {
  const path = `clinical/clinical/lab/specimens/${S1}/results`, form = SCREENS.result.rowActions['Save result'];
  const calls = hospital({ [`POST ${path}`]: { id: X1 } }), r = row({ specimenId: S1, orderId: O1 });
  const [c] = await twice(calls, form, { values: { 0: pack('FBC', 'HGB', 'g/dL'), 1: 'A number', 2: '11,2', 3: '', 4: NOW }, row: r, key: KEY, ctx: lab });
  assert.deepEqual(c.body, { commandId: KEY, testCode: 'FBC', analyteCode: 'HGB', valueKind: 'QUANTITY', value: '11.2', observedAt: NOW_ISO, unit: 'g/dL' });
  calls.length = 0;
  await form.submit({ values: { 0: pack('FBC', 'HGB', 'g/dL'), 1: 'Not done', 2: 'Sample clotted', 3: '', 4: NOW }, row: r, key: KEY, ctx: lab });
  assert.equal(calls[0].body.valueKind, 'NOT_PERFORMED'); assert.equal('unit' in calls[0].body, false);
  assert.equal(calls[0].body.value, 'SAMPLE_CLOTTED'); // the service keeps the reason of a test not done as a code
  assert.ok(form.check({ 0: pack('A', 'B', ''), 1: 'A number', 2: 'high', 3: '', 4: NOW }, lab, r).length >= 1);
  await refused({ [`POST ${path}`]: [422, { code: 'invalid_result' }] }, form, { values: { 0: pack('FBC', 'HGB', 'g/dL'), 1: 'A number', 2: '1', 3: '', 4: NOW }, row: r, key: KEY, ctx: lab }, 422, /value/);
});

test('results to validate: rows, then validation and release with two keys', async () => {
  const pend = { resultId: X1, orderId: O1, patientId: P1, testCode: 'FBC', analyteCode: 'HGB', valueKind: 'QUANTITY', valueNumeric: '4.1', unit: 'g/dL', interpretation: 'CRITICAL_LOW', waitingFor: 'VALIDATION', criticalCheck: 'CHECKED' };
  const V = `POST clinical/clinical/lab/results/${X1}/verifications`, RP = `POST clinical/clinical/lab/orders/${O1}/report`, G = `GET clinical/clinical/lab/orders/${O1}`;
  let calls = hospital({ ...names, 'GET clinical/clinical/lab/results/pending': { results: [pend] }, 'GET clinical/clinical/lab/config/TEST': { versions: [] } });
  const [r] = await SCREENS['w-results-to-validate'].list.load(lab);
  assert.match(r.sub, /4\.1 g\/dL/); assert.equal(r.status.tone, 'bad');
  const form = SCREENS['w-results-to-validate'].rowActions['Validate and release'];
  assert.equal(form.when(r), true);
  calls = hospital({ [V]: { id: X1 }, [G]: { orderId: O1, status: 'VERIFIED' }, [RP]: { id: 'rep' } });
  const sentOut = await twice(calls, form, { values: { 0: 'Yes' }, row: r, key: KEY, ctx: lab });
  assert.deepEqual(sentOut.map((c) => c.body.decision ?? 'report'), ['VERIFIED', 'report']);
  assert.notEqual(sentOut[0].key, sentOut[1].key);
  assert.equal(sentOut[1].body.commandId, sentOut[1].key);
  // Other results still wait: nothing is released.
  calls = hospital({ [V]: { id: X1 }, [G]: { orderId: O1, status: 'PROCESSED' } });
  await form.submit({ values: { 0: 'Yes' }, row: r, key: KEY, ctx: lab });
  assert.equal(posts(calls).length, 1);
  // A corrected value waits for its corrected report.
  calls = hospital({ [V]: { id: X1 } });
  const done = await form.submit({ values: { 0: 'Yes' }, row: row({ ...pend, amendsResultId: 'old' }), key: KEY, ctx: lab });
  assert.equal(calls.length, 1); assert.match(done.message, /corrected report/);
  await refused({ [V]: [403, { code: 'separation_of_duties' }] }, form, { values: { 0: 'Yes' }, row: r, key: KEY, ctx: lab }, 403, /Another person/);
  assert.equal(form.check({ 0: 'No' }, lab, r).length, 1);
});

test('critical result: the value read back must be the value on the record', async () => {
  const form = SCREENS['w-critical-results'].rowActions['Record the phone call'], raw = { notificationId: X1, value: '4.1', canRecordCall: true, canRecordPhoneAcknowledgement: true };
  const v = { 0: 'Reached', 1: U1, 2: 'Telephone', 3: '4,1' };
  assert.deepEqual(form.check(v, lab, row(raw)), []); assert.equal(form.check({ ...v, 3: '14' }, lab, row(raw)).length, 1);
  let calls = hospital({ [`POST clinical/clinical/lab/critical/${X1}/acknowledge`]: { id: 'a' } });
  const [c] = await twice(calls, form, { values: v, row: row(raw), key: KEY, ctx: lab });
  assert.deepEqual(c.body, { commandId: KEY, readBackConfirmed: true, methodCode: 'PHONE', reachedStaffId: U1 });
  calls = hospital({ [`POST clinical/clinical/lab/critical/${X1}/attempts`]: { id: 'a' } });
  await form.submit({ values: { 0: 'No answer', 1: '', 2: 'Telephone', 3: '' }, row: row(raw), key: KEY, ctx: lab });
  assert.deepEqual(calls[0].body, { commandId: KEY, methodCode: 'PHONE', outcomeCode: 'NO_ANSWER' });
});

test('a released result is corrected by a new result, never edited', async () => {
  const form = SCREENS['w-lab-results'].rowActions['Correct this result|Corriger ce résultat'];
  const calls = hospital({ [`POST clinical/clinical/lab/results/${X1}/amendments`]: { id: 'n' } });
  const [c] = await twice(calls, form, { values: { 0: pack(X1, 'FBC', 'HGB', 'QUANTITY', 'g/dL', '', NOW_ISO), 1: '12', 2: 'Typing error' }, row: row({ orderId: O1 }), key: KEY, ctx: lab });
  assert.equal(c.key, KEY); assert.equal(c.body.commandId, KEY); assert.equal(c.body.value, '12'); assert.match(JSON.stringify(c.body), /TYPING_ERROR/);
});

test('quality control: the outcome must agree with the target', async () => {
  const form = SCREENS['w-quality-control'].rowActions['Record control'], r = row({ analyzerCode: 'XN', controlLevel: 'LOW', targetValue: '5', tolerance: '0.5', unit: 'g/dL' });
  const v = { 0: '5,2', 1: 'L1', 2: 'Pass', 3: '', 4: NOW };
  assert.deepEqual(form.check(v, lab, r), []); assert.equal(form.check({ ...v, 0: '7' }, lab, r).length, 1);
  const calls = hospital({ 'POST clinical/clinical/lab/qc-runs': { id: 'q' } });
  const [c] = await twice(calls, form, { values: v, row: r, key: KEY, ctx: lab });
  assert.deepEqual(c.body, { commandId: KEY, analyzerCode: 'XN', controlLevel: 'LOW', observedAt: NOW_ISO, controlLot: 'L1', measuredValue: '5.2', targetValue: '5', tolerance: '0.5', unit: 'g/dL', qcOutcome: 'PASSED' });
});

const IMG = { requestId: O1, accessionNumber: 'A1', patientId: P1, procedureDisplay: 'Abdominal ultrasound', modalityCode: 'US', priority: 'URGENT', screeningState: 'CLEARED', lifecycleState: 'REQUESTED', vettingState: 'NEW', version: 4 };
test('imaging requests: the row, acceptance and return', async () => {
  hospital({ ...names, 'GET clinical/imaging/worklists/requests': { items: [IMG, { ...IMG, requestId: 'z', cancelledAt: NOW_ISO }] } });
  const rows = await SCREENS['w-request-queue-radiology'].list.load(rad);
  assert.equal(rows.length, 1); assert.equal(rows[0].title, 'Test Patient');
  const a = SCREENS['w-request-queue-radiology'].rowActions, path = `POST clinical/imaging/requests/${O1}/vet`;
  const calls = hospital({ [path]: { requestId: O1 } });
  const [c] = await twice(calls, a['Accept request'], { values: { 0: 'As requested', 1: 'Urgent', 2: 'No' }, row: rows[0], key: KEY, ctx: rad });
  assert.deepEqual(c.body, { commandId: KEY, decision: 'ACCEPT', protocol: 'As requested', priority: 'URGENT', contrastRequired: false });
  await refused({ [path]: [409, { code: 'illegal_state' }] }, a['Return request'], { values: { 0: 'Wrong side' }, row: rows[0], key: KEY, ctx: rad }, 409, /state/);
});

test('imaging: check-in and echo reports follow the hospital settings', async () => {
  const x = (o) => ({ requestId: O1, patientId: P1, modalityCode: 'US', lifecycleState: 'REQUESTED', screeningState: 'CLEARED', vettingState: 'NEW', version: 1, ...o });
  const offered = async (settings, o) => {
    hospital({ ...names, 'GET clinical/imaging/worklists/requests': { items: [x(o)] }, 'GET clinical/imaging/worklists/acquisition': { items: [] }, 'GET clinical/imaging/settings': settings });
    const [r] = await SCREENS['w-arrival-queue'].list.load(echo);
    return SCREENS['w-arrival-queue'].rowActions['Record arrival'].when(r);
  };
  assert.equal(await offered({}, {}), true);
  assert.equal(await offered({ imagingWalkIn: false }, {}), false);
  assert.equal(await offered({ imagingWalkIn: false }, { lifecycleState: 'SCHEDULED' }), true);
  assert.equal(await offered({ vettingRequired: true }, {}), false);
  assert.equal(await offered({ vettingRequired: true }, { vettingState: 'VETTED' }), true);
  const form = Object.values(SCREENS).flatMap((s) => Object.entries(s.actions ?? {})).find(([k]) => k === 'General scan report')[1];
  hospital({ 'GET clinical/imaging/settings': { sonographerPreliminaryReports: false } });
  assert.match(await form.blocked(echo), /only the radiologist/); assert.equal(await form.blocked(rad), null);
  hospital({ 'GET clinical/imaging/settings': {} }); assert.equal(await form.blocked(echo), null);
});

test('echography lists hold ultrasound only', async () => {
  hospital({ ...names, 'GET clinical/imaging/worklists/requests': { items: [IMG, { ...IMG, requestId: 'ct', modalityCode: 'CT' }] } });
  assert.deepEqual((await SCREENS['w-arrival-queue'].list.load(echo)).map((r) => r.id), [O1]);
});

test('arrival and scan carry the version read with the row', async () => {
  const a = SCREENS['w-arrival-queue'].rowActions['Record arrival'], r = row(IMG, O1);
  assert.ok(a.check({ 0: 'No', 1: 'Yes', 2: 'Yes', 3: 'Yes' }, echo, r).length);
  let calls = hospital({ [`POST clinical/imaging/requests/${O1}/check-in`]: { requestId: O1 } });
  const [c] = await twice(calls, a, { values: { 0: 'Yes', 1: 'Yes', 2: 'Yes', 3: 'Not needed', 4: '' }, row: r, key: KEY, ctx: echo });
  assert.deepEqual(c.body, { commandId: KEY, expectedVersion: 4, nameConfirmed: true, dobConfirmed: true, examConfirmed: true, preparation: 'NOT_NEEDED' });
  const scan = SCREENS['w-scanning-queue'].rowActions['Record exam'];
  calls = hospital({ [`POST clinical/imaging/requests/${O1}/acquire`]: { requestId: O1 } });
  const [k] = await twice(calls, scan, { values: { 0: pack(O1, 4), 1: 'yes', 2: '', 3: '6', 4: '0', 5: 'No', 6: '', 7: '', 8: 'Yes', 9: NOW }, row: r, key: KEY, ctx: echo });
  assert.deepEqual(k.body, { commandId: KEY, outcome: 'COMPLETED', numberOfSeries: 1, numberOfInstances: 6, performedAt: NOW_ISO, identityConfirmed: true, expectedVersion: 4, contrastGiven: false });
});

test('safety questions: an allergy without a word of explanation cannot be cleared', async () => {
  const f = SCREENS['w-scanning'].rowActions['Safety screening|Questionnaire de sécurité'], v = { 0: pack(O1, 4), 1: 'No', 2: 'No', 3: 'Yes', 4: 'No', 5: 'No', 6: 'Yes', 7: 'Yes', 8: '' };
  assert.equal(f.check(v, rad, null).length, 1);
  const calls = hospital({ [`POST clinical/imaging/requests/${O1}/arrival-screening`]: { requestId: O1 } });
  const [c] = await twice(calls, f, { values: { ...v, 7: 'Ask the radiologist' }, row: null, key: KEY, ctx: rad });
  assert.equal(c.body.outcome, 'REVIEW'); assert.equal(c.body.allergyContrast, true); assert.equal(c.body.expectedVersion, 4);
});

test('a report is drafted then submitted; sent again after a lost answer, nothing is written twice', async () => {
  const f = SCREENS['w-reporting-queue'].rowActions['Write report'], reports = [], G = `GET clinical/imaging/requests/${O1}`;
  let lose = true;
  const routes = {
    [G]: () => ({ ...IMG, reports: reports.map((x) => ({ ...x })) }),
    [`POST clinical/imaging/requests/${O1}/reports`]: (c) => { reports.push({ versionId: X1, versionNo: 1, kind: 'ORIGINAL', status: 'DRAFT', findings: c.body.findings, impression: c.body.impression, criticalFinding: c.body.criticalFinding, authorId: rad.userId, rowVersion: 1 }); return { versionId: X1 }; },
    [`POST clinical/imaging/reports/${X1}/submit`]: (c) => { assert.equal(c.body.expectedRowVersion, 1); reports[0].status = 'SUBMITTED'; if (lose) { lose = false; return [503, {}]; } return { versionId: X1 }; },
  };
  const calls = hospital(routes), args = { values: { 0: 'Liver normal', 1: 'Normal', 2: 'No', 3: '' }, row: row(IMG, O1), key: KEY, ctx: rad };
  await assert.rejects(() => f.submit(args));
  await f.submit(args);
  assert.equal(posts(calls).filter((c) => c.path.endsWith('/reports')).length, 1);
  assert.equal(posts(calls).filter((c) => c.path.endsWith('/submit')).length, 1);
  // A verified report is not written over.
  reports[0].status = 'VERIFIED';
  await assert.rejects(() => f.submit({ ...args, values: { ...args.values, 0: 'Other text' } }), /verified/);
});

test('verification sends the version of the report and shows a refusal', async () => {
  const f = SCREENS['w-verification-queue'].rowActions['Verify and release'], r = row({ versionId: X1, rowVersion: 2, requestId: O1 }), path = `POST clinical/imaging/reports/${X1}/verify`;
  const calls = hospital({ [path]: { versionId: X1 } });
  const [c] = await twice(calls, f, { values: { 0: 'Yes' }, row: r, key: KEY, ctx: rad });
  assert.deepEqual(c.body, { commandId: KEY, expectedRowVersion: 2 });
  await refused({ [path]: [403, { code: 'separation_of_duties' }] }, f, { values: { 0: 'Yes' }, row: r, key: KEY, ctx: rad }, 403, /same person/);
});

test('machine check: a planned check is closed, a new one is opened then closed', async () => {
  const f = SCREENS['w-machines'].actions['Record a quality check'];
  let calls = hospital({ [`POST clinical/imaging/maintenance/${X1}/update`]: { recordId: X1 } });
  await f.submit({ values: { 0: pack(U1, X1), 1: '', 2: 'Fail', 3: 'Artefact' }, row: null, key: KEY, ctx: rad });
  assert.equal(calls.length, 1); assert.deepEqual([calls[0].body.state, calls[0].body.resultValue, calls[0].body.note], ['FAILED', 'Fail', 'Artefact']);
  calls = hospital({ 'POST clinical/imaging/maintenance': { recordId: X1 }, [`POST clinical/imaging/maintenance/${X1}/update`]: { recordId: X1 } });
  const c = await twice(calls, f, { values: { 0: pack(U1, ''), 1: 'Phantom', 2: 'Pass', 3: 'ok' }, row: null, key: KEY, ctx: rad });
  assert.equal(c.length, 2); assert.equal(c[0].body.kind, 'QC_CHECK'); assert.notEqual(c[0].key, c[1].key);
});

const B = 'operations/operations/M15', UNIT = { unitId: U1, unitRef: 'BAG-1', productCode: 'PACKED_RED_CELLS', groupCode: 'O+', state: 'RECEIVED', version: 1, expiresAt: '2027-01-20T00:00:00Z', expired: false, screeningResults: 0, reservation: null };
test('donors and units: the unit row and its screening results use the hospital’s own codes', async () => {
  hospital({ [`GET ${B}/units`]: [UNIT], [`GET ${B}/donors`]: [{ donorId: 'd', donorRef: 'DON-1', name: 'A Donor', sex: 'FEMALE', ageYears: 30, haemoglobinGdl: 13, status: 'ELIGIBLE', version: 2 }] });
  const rows = await SCREENS['w-donors-and-units'].list.load(blood);
  assert.match(rows[0].title, /O\+/); assert.equal(rows[0].status.label, 'To test|À tester'); assert.equal(rows[1].title, 'A Donor');
  const f = SCREENS['w-donors-and-units'].rowActions['Test the unit'], v = { 0: 'O+', 1: 'Negative', 2: 'Negative', 3: 'Positive', 4: 'Negative' };
  assert.equal(f.check({ ...v, 0: 'A+' }, blood, rows[0]).length, 1);
  const calls = hospital({ [`GET ${B}/policies`]: [{ kind: 'SCREENING', policyId: '1', label: 'PACKED_RED_CELLS · HIV = NON_REACTIVE' }, { kind: 'SCREENING', policyId: '2', label: 'PACKED_RED_CELLS · HCV = NON_REACTIVE' }], [`POST ${B}/units/${U1}/actions`]: UNIT });
  const [c] = await twice(calls, f, { values: v, row: rows[0], key: KEY, ctx: blood });
  assert.equal(c.body.action, 'RECORD_SCREENING'); assert.equal(c.body.expectedVersion, 1);
  assert.deepEqual(c.body.results, [{ testCode: 'HIV', resultCode: 'NON_REACTIVE' }, { testCode: 'HBSAG', resultCode: 'NEGATIVE' }, { testCode: 'HCV', resultCode: 'REACTIVE' }, { testCode: 'SYPHILIS', resultCode: 'NEGATIVE' }]);
});

test('blood unit tests: one question for each test this hospital requires, each answer sent for its own test', async () => {
  const f = SCREENS['w-donors-and-units'].rowActions['Test the unit'], row = { id: U1, title: 'Unit', raw: UNIT };
  hospital({ [`GET ${B}/facility-settings`]: { settings: [{ key: 'blood_screening_tests_required', value: [{ code: 'MALARIA', en: 'Malaria', fr: 'Paludisme' }, { code: 'HIV', en: 'HIV', fr: 'VIH' }] }] } });
  const fields = await f.fieldsRead(blood, row);
  assert.deepEqual(fields.map((x) => x.l), ['Blood group|Groupe', 'Malaria|Paludisme', 'HIV|VIH']);
  const [no] = await fields[1].options(blood, row), [, yes] = await fields[2].options(blood, row);
  const calls = hospital({ [`GET ${B}/policies`]: [{ kind: 'SCREENING', policyId: '1', label: 'PACKED_RED_CELLS · HIV = NON_REACTIVE' }], [`POST ${B}/units/${U1}/actions`]: UNIT });
  await f.submit({ values: { 0: 'O+', 1: no.value, 2: yes.value }, row, key: KEY, ctx: blood });
  assert.deepEqual(calls.at(-1).body.results, [{ testCode: 'MALARIA', resultCode: 'NEGATIVE' }, { testCode: 'HIV', resultCode: 'REACTIVE' }]);
  hospital({});
  assert.equal((await f.fieldsRead(blood, row)).length, 5, 'not readable: the four starting tests');
});
test('blood reservation: ended is said and one button frees the unit; before the end there is none', async () => {
  const free = SCREENS['bloodbank:w-blood-bank'].rowActions['Free this unit|Libérer cette poche'], at = (holdEnded) => ({ ...UNIT, state: 'RESERVED', version: 3, reservation: { patientRef: P1, holdEnded } });
  for (const [ended, words] of [[true, /^Reservation ended/], [false, /^Set aside/]]) {
    hospital({ ...names, [`GET ${B}/units`]: [at(ended)] });
    const [row] = await SCREENS['bloodbank:w-blood-bank'].list.load(blood);
    assert.match(row.status.label, words); assert.equal(free.when(row), ended);
    if (!ended) continue;
    const calls = hospital({ [`POST ${B}/units/${U1}/actions`]: UNIT });
    await free.submit({ values: { 0: 'yes' }, row, key: KEY, ctx: blood });
    assert.equal(calls[0].body.action, 'RELEASE_RESERVATION'); assert.equal(calls[0].body.expectedVersion, 3);
  }
});
test('a scan names its room only where the hospital requires the machine', async () => {
  const f = SCREENS['w-scanning'].actions['Record the scan'];
  for (const machineRequired of [true, false]) { hospital({ 'GET clinical/imaging/settings': { machineRequired } }); assert.equal((await f.fieldsRead(rad, null))[2].req === true, machineRequired); }
});

test('crossmatch: the group once, then the crossmatch; another group stops it', async () => {
  const f = SCREENS['w-grouping-and-crossmatch'].rowActions['Record crossmatch'], done = [];
  const routes = { [`GET ${B}/lab-results`]: () => done, [`GET ${B}/policies`]: [], [`POST ${B}/lab-results`]: (c) => { if (c.body.kind === 'GROUPING') done.push({ kind: 'GROUPING', patientRef: P1, groupCode: c.body.groupCode, status: 'RECORDED', validUntil: '2099-01-01T00:00:00Z' }); return { resultId: X1 }; } };
  const calls = hospital(routes), args = { values: { 0: pack(U1, 1, 'BAG-1', 'O+', 'x'), 1: 'O+', 2: 'Compatible', 3: 'S 1', 4: '20/12/2099 10:00' }, row: row({ patientId: P1, requestId: O1 }, O1), key: KEY, ctx: blood };
  await f.submit(args); await f.submit(args);
  const p = posts(calls);
  assert.deepEqual(p.map((c) => c.body.kind), ['GROUPING', 'CROSSMATCH', 'CROSSMATCH']); assert.deepEqual(p[1], p[2]);
  assert.equal(p[1].body.sampleRef, 'S-1'); assert.equal(p[1].key, KEY);
  await assert.rejects(() => f.submit({ ...args, values: { ...args.values, 1: 'A+' } }), /Another group/);
});

test('crossmatch: a sample used longer than the hospital’s days asks why, an emergency request never, and the reason is sent with the result', async () => {
  const f = SCREENS['w-grouping-and-crossmatch'].rowActions['Record crossmatch'];
  const values = { 0: pack(U1, 1, 'BAG-1', 'O+', 'x'), 1: 'O+', 2: 'Compatible', 3: 'S 1', 4: '20/12/2099 10:00' };
  const ask = (v, r = row({ patientId: P1, requestId: O1 }, O1)) => f.check(v, blood, r).length;
  assert.equal(ask(values), 1); assert.equal(ask({ ...values, 5: 'No new sample possible' }), 0);
  assert.equal(ask(values, row({ patientId: P1, requestId: O1, urgency: 'EMERGENCY' }, O1)), 0);
  const calls = hospital({ [`GET ${B}/lab-results`]: [], [`GET ${B}/policies`]: [], [`POST ${B}/lab-results`]: { resultId: X1 } });
  await f.submit({ values: { ...values, 5: 'No new sample possible' }, row: row({ patientId: P1, requestId: O1 }, O1), key: KEY, ctx: blood });
  assert.deepEqual(posts(calls).map((c) => c.body.pastValidityReason), ['No new sample possible', 'No new sample possible']);
});

test('issue: the number read back must be the unit’s, and a refusal is shown', async () => {
  const f = SCREENS['w-grouping-and-crossmatch'].rowActions['Issue the unit|Délivrer la poche'], r = row({ ...UNIT, state: 'RESERVED', version: 5 }, U1), v = { 0: 'bag-1', 1: X1, 2: 'BOX 2' };
  assert.deepEqual(f.check(v, blood, r), []); assert.equal(f.check({ ...v, 0: 'BAG-9' }, blood, r).length, 1);
  const path = `POST ${B}/units/${U1}/actions`, calls = hospital({ [path]: UNIT });
  const [c] = await twice(calls, f, { values: v, row: r, key: KEY, ctx: blood });
  assert.deepEqual(c.body, { action: 'ISSUE', receiverId: X1, transportRef: 'BOX-2', expectedVersion: 5, commandId: KEY });
  await refused({ [path]: [409, { error: 'unit_expired' }] }, f, { values: v, row: r, key: KEY, ctx: blood }, 409, /expired/);
});

test('every button the drawing does not have is worded in both languages on each desk', async () => {
  const { SPEC } = await app('src/drawn/spec.ts'), en = (x) => x.split('|')[0];
  for (const [id, page] of Object.entries(SPEC.screens)) {
    const [desk, screen] = id.split(':');
    if (!['lab', 'radiologist', 'sonographer', 'bloodbank'].includes(desk)) continue;
    const w = SCREENS[id] ?? SCREENS[screen];
    for (const [of, map] of [['buttons', w?.actions], ['rowButtons', w?.rowActions]]) for (const [label, a] of Object.entries(map ?? {}))
      if (a.kind !== 'missing' && !page[of].some((b) => en(b.label) === en(label))) { assert.ok(label.includes('|'), `${id}: ${label}`); if (a.submit) assert.ok(a.title, `${id}: ${label} has no title`); }
  }
});

test('home: lines with nothing to do are left out, a refused read is skipped, all refused is thrown', async () => {
  hospital({ 'GET clinical/clinical/lab/critical/open': [403, {}], 'GET clinical/clinical/lab/results/pending': { results: [{}, {}] }, 'GET clinical/clinical/lab/orders/status/ACCEPTED': { orders: [] }, 'GET clinical/clinical/lab/worklist': { specimens: [] } });
  const lines = await HOME.lab(lab);
  assert.deepEqual(lines.map((l) => [l.screen, l.count]), [['w-results-to-validate', 2]]);
  hospital({ [`GET ${B}/units`]: [403, {}], [`GET ${B}/requests`]: [403, {}], [`GET ${B}/open-reactions`]: [403, {}], [`GET ${B}/lab-results`]: [403, {}] });
  await assert.rejects(() => HOME.bloodbank(blood), (e) => e.status === 403);
});

test('biomedical equipment: a fault that can harm a patient is serious', async () => {
  const f = SCREENS['biomedical:w-equipment'].rowActions['Report a fault'], bio = ctx('biomedical', 'en');
  const calls = hospital({ 'POST operations/operations/M23/items': { id: X1 } });
  const [c] = await twice(calls, f, { values: { 0: 'No power', 1: 'Yes' }, row: row({}, U1), key: KEY, ctx: bio });
  assert.equal(c.key, KEY); assert.equal(c.body.recordType, 'WORK_ORDER'); assert.deepEqual([c.body.fields.severity, c.body.fields.assetRef], ['HIGH', U1]);
});

const C = 'clinical/clinical/lab', fr = ctx('lab', 'fr');
test('a refusal is said in words in both languages; a lost answer passes through untouched', async () => {
  const form = SCREENS.collect.rowActions['Confirm collection'], path = `POST ${C}/specimens/${S1}/collect`;
  const args = { values: { 0: pack(S1, 3), 1: 'yes', 2: 'yes', 5: 'LABABCDEFGHJK', 6: 'EDTA', 7: NOW, 8: '' }, row: row({}), key: KEY };
  await refused({ [path]: [409, { code: 'payment_required' }] }, form, { ...args, ctx: lab }, 409, /cashier/);
  await refused({ [path]: [409, { code: 'payment_required' }] }, form, { ...args, ctx: fr }, 409, /caisse/);
  hospital({ [path]: 'no answer' });
  await assert.rejects(() => form.submit({ ...args, ctx: lab }), (e) => e.status === 0 || !e.status);
  hospital({ [path]: [500, { code: 'payment_required' }] });
  await assert.rejects(() => form.submit({ ...args, ctx: lab }), (e) => e.status === 500);
  const scan = SCREENS['w-scanning-queue'].rowActions['Record exam'];
  await refused({ [`POST clinical/imaging/requests/${O1}/acquire`]: [409, { code: 'payment_required' }] }, scan, { values: { 0: pack(O1, 4), 3: '6', 4: '0', 5: 'No', 8: 'Yes', 9: NOW }, row: row({}), key: KEY, ctx: rad }, 409, /cashier/);
});

test('lab and imaging refusal words exist in both languages', async () => {
  const { labCodes } = await app('src/lab/i18n.ts'), { imagingCodes } = await app('src/imaging/i18n.ts');
  for (const t of [labCodes, imagingCodes]) { assert.deepEqual(Object.keys(t.en).sort(), Object.keys(t.fr).sort()); assert.ok(t.en.payment_required && t.fr.payment_price_missing); }
});

test('an unknown refusal and a device error never show technical words', async () => {
  const { ApiError } = await app('src/api/client.ts');
  const lab18 = await app('src/lab/i18n.ts'), img18 = await app('src/imaging/i18n.ts');
  for (const [f, t] of [[lab18.labError, lab18.labStrings], [img18.imagingError, img18.imagingStrings]]) for (const lang of ['en', 'fr'])
    for (const e of [new ApiError(409, 'Request failed (409)', { code: 'odd_code' }), new ApiError(0, 'Network request failed'), new ApiError(500, 'Request failed (500)'), new TypeError('undefined is not a function')])
      assert.doesNotMatch(f(t[lang], e), /odd_code|Request failed|undefined|Network request|\(\d{3}/);
});

test('collect: a long comment on several lines is sent as the service takes it', async () => {
  const form = SCREENS.collect.rowActions['Confirm collection'], calls = hospital({ [`POST ${C}/specimens/${S1}/collect`]: { id: S1 } });
  await form.submit({ values: { 0: pack(S1, 3), 1: 'yes', 2: 'yes', 5: 'LABABCDEFGHJK', 6: 'EDTA', 7: NOW, 8: `Hard vein\n${'x'.repeat(600)}` }, row: row({}), key: KEY, ctx: lab });
  assert.ok(calls[0].body.comment.length <= 400); assert.match(calls[0].body.comment, /^Hard vein x/);
});

test('collect: a patient who has to pay first is shown as waiting for payment', async () => {
  const o = { orderId: O1, patientId: P1, priority: 'ROUTINE', status: 'ACCEPTED', version: 1, testNames: ['FBC'] };
  hospital({ ...names, [`GET ${C}/orders/status/RECOLLECT_REQUIRED`]: { orders: [] }, [`GET ${C}/orders/status/ACCEPTED`]: { orders: [{ ...o, paymentHolds: true }, { ...o, orderId: 'b', paymentHolds: false }] }, [`GET ${C}/orders/status/REQUESTED`]: { orders: [] } });
  assert.deepEqual((await SCREENS.collect.list.load(lab)).map((r) => r.status.label), ['Waits for payment|Attend le paiement', 'To collect|À prélever']);
});

test('result: a test not done needs a reason, words stay under 400 letters', () => {
  const form = SCREENS.result.rowActions['Save result'], r = row({ specimenId: S1, orderId: O1 }), v = { 0: pack('FBC', 'HGB', ''), 1: 'Not done', 2: '--', 3: '', 4: NOW };
  assert.equal(form.check(v, lab, r).length, 1); assert.deepEqual(form.check({ ...v, 2: 'Caillot' }, lab, r), []);
  assert.equal(form.check({ ...v, 1: 'Words', 2: 'x'.repeat(401) }, lab, r).length, 1);
});

test('result: only the lines of this tube that nobody entered yet are offered', async () => {
  const form = SCREENS.result.rowActions['Save result'];
  hospital({
    [`GET ${C}/orders/${O1}`]: { orderId: O1, panels: [{ testCode: 'FBC', requiredAnalytes: ['HGB', 'WBC'], missingAnalytes: ['HGB', 'WBC'] }, { testCode: 'URINE', requiredAnalytes: ['PH'], missingAnalytes: ['PH'] }], specimens: [] },
    [`GET ${C}/orders/${O1}/results`]: { results: [{ testCode: 'FBC', analyteCode: 'WBC', status: 'ENTERED' }] },
    [`GET ${C}/config/TEST`]: { versions: [{ testCode: 'FBC', status: 'ACTIVE', specimenTypeCode: 'BLOOD', display: 'Blood count' }, { testCode: 'URINE', status: 'ACTIVE', specimenTypeCode: 'URINE' }] },
    [`GET ${C}/config/REFERENCE_INTERVAL`]: { versions: [] },
  });
  const o = await form.fields[0].options(lab, row({ specimenId: S1, orderId: O1, specimenTypeCode: 'BLOOD', testCodes: ['FBC', 'URINE'] }));
  assert.deepEqual(o.map((x) => JSON.parse(x.value).slice(0, 2)), [['FBC', 'HGB']]);
});

test('results to validate: the service’s own words for the usual values are read in both languages', async () => {
  const base = { orderId: O1, patientId: P1, testCode: 'FBC', analyteCode: 'HGB', valueKind: 'QUANTITY', valueNumeric: '9', unit: 'g/dL', waitingFor: 'VALIDATION' };
  hospital({ ...names, [`GET ${C}/results/pending`]: { results: [{ ...base, resultId: 'a', interpretation: 'OUTSIDE_REFERENCE' }, { ...base, resultId: 'b', interpretation: 'WITHIN_REFERENCE' }, { ...base, resultId: 'c', valueKind: 'NOT_PERFORMED', valueNumeric: null, unit: null, valueText: 'SAMPLE_CLOTTED' }] }, [`GET ${C}/config/TEST`]: { versions: [] } });
  const [a, b, c] = await SCREENS['w-results-to-validate'].list.load(fr);
  assert.match(a.sub, /Hors des valeurs usuelles/); assert.match(b.sub, /Dans les valeurs usuelles/); assert.match(c.sub, /Sample clotted/);
});

test('correction: a value marked as not done is sent as a reason code', async () => {
  const form = SCREENS['w-lab-results'].rowActions['Correct this result|Corriger ce résultat'], calls = hospital({ [`POST ${C}/results/${X1}/amendments`]: { id: 'n' } });
  await form.submit({ values: { 0: pack(X1, 'FBC', 'HGB', 'NOT_PERFORMED', '', '', NOW_ISO), 1: 'Not enough blood', 2: 'Wrong reason' }, row: row({ orderId: O1 }), key: KEY, ctx: lab });
  assert.equal(calls[0].body.value, 'NOT_ENOUGH_BLOOD');
});

test('critical result: a value replaced since is shown with its own unit and said to be replaced', async () => {
  const x = { notificationId: X1, patientId: P1, testCode: 'K', analyteCode: 'K', value: '7.1', unit: 'mmol/L', interpretation: 'CRITICAL_HIGH' };
  hospital({ ...names, [`GET ${C}/critical/open`]: { notifications: [{ ...x, resultState: 'REPLACED', replacedByValue: '4', replacedByUnit: 'mEq/L', replacedByKind: 'QUANTITY' }, { ...x, notificationId: 'w', resultState: 'REPLACED', replacedByValue: 'WRONG_TUBE', replacedByKind: 'NOT_PERFORMED' }, { ...x, notificationId: 'v', resultState: 'VALIDATED' }] }, [`GET ${C}/config/TEST`]: { versions: [] } });
  const rows = await SCREENS['w-critical-results'].list.load(lab), fact = (r, k) => r.facts.find(([l]) => l.startsWith(k))[1];
  assert.equal(fact(rows[0], 'Result'), '4 mEq/L'); assert.match(fact(rows[0], 'Validated'), /replaced/);
  assert.equal(fact(rows[1], 'Result'), 'Not done · Wrong tube'); assert.equal(fact(rows[2], 'Result'), '7.1 mmol/L'); assert.equal(fact(rows[2], 'Validated'), 'Yes');
});

test('analyser result: the person told is kept by name, not by account number', async () => {
  const { toldName } = await app('src/drawn/wire/lab/bench.ts');
  assert.deepEqual(toldName([{ value: U1, label: 'Dr Test · Doctor' }]), [{ value: 'Dr Test · Doctor', label: 'Dr Test · Doctor' }]);
});

test('sent out: the last answer is the one shown, and one sent back is no longer the result', async () => {
  const ev = [{ courierName: 'First', performedAt: NOW_ISO }, { resultText: 'Wrong patient' }, { courierName: 'Second', performedAt: NOW_ISO }, { resultText: 'Negative', theirReportNo: 'R2' }];
  hospital({ ...names, [`GET ${C}/sendouts`]: { sendouts: [{ sendoutId: 'a', patientId: P1, status: 'RESULT_RECEIVED', events: ev }, { sendoutId: 'b', patientId: P1, status: 'SENT', events: ev.slice(0, 2) }] } });
  const [a, b] = await SCREENS['w-sendouts'].list.load(lab), fact = (r, k) => r.facts.find(([l]) => l.startsWith(k))[1];
  assert.equal(fact(a, 'Outside result'), 'Negative'); assert.equal(fact(a, 'Courier'), 'Second'); assert.equal(fact(b, 'Outside result'), '');
  const form = SCREENS['w-sendouts'].actions['Hand to courier'];
  assert.equal(form.check({ 3: '100' }, lab, null).length, 1); assert.deepEqual(form.check({ 3: '99' }, lab, null), []);
  assert.equal(SCREENS['w-sendouts'].actions['Record the outside result'].check({ 1: 'x'.repeat(401) }, lab, null).length, 1);
});

test('quality control: a value exactly on the limit passes', () => {
  const form = SCREENS['w-quality-control'].rowActions['Record control'], r = row({ targetValue: '1', tolerance: '0.1' });
  assert.deepEqual(form.check({ 0: '1.1', 1: 'L', 2: 'Pass', 4: NOW }, lab, r), []);
});

test('stopped on the phone: the sentence is kept for the reader', async () => {
  const { stop } = await app('src/drawn/wire/lab/common.ts');
  assert.throws(() => stop('No.|Non.', 'fr'), (e) => e.status === 422 && e.message === 'Non.');
});

test('one command at a time: a double tap sends once, a retry after a lost answer repeats key and time, a refusal starts afresh', async () => {
  const { keptCommand } = await app('src/lab/useCommand.ts'), { ApiError } = await app('src/api/client.ts');
  const states = [], cmd = keptCommand((x) => states.push(x)), seen = [];
  let answer = () => { throw new ApiError(0, 'lost'); };
  const go = async (k, at) => { seen.push([k, at.getTime()]); await null; return answer(); };
  const first = cmd.run(go); cmd.run(go);
  await assert.rejects(first); assert.equal(seen.length, 1); assert.deepEqual(states.at(-1), { busy: false, pending: true });
  await new Promise((r) => setTimeout(r, 5));
  answer = () => { throw new ApiError(422, 'no'); };
  await assert.rejects(cmd.run(go)); assert.deepEqual(seen[1], seen[0]);
  answer = () => 'done';
  assert.equal(await cmd.run(go), 'done'); assert.notEqual(seen[2][0], seen[0][0]); assert.deepEqual(states.at(-1), { busy: false, pending: false });
});

test('order panel and board: verify and release keep their key after a lost answer', async () => {
  const g6 = await app('src/orders/api.ts'); let answer = 'no answer';
  const routes = { [`GET ${C}/results/${X1}`]: { orderId: O1 }, [`POST ${C}/results/${X1}/verifications`]: () => answer, [`POST ${C}/orders/${O1}/report`]: () => answer };
  for (const send of [g6.verifyResult, g6.releaseResult]) {
    answer = 'no answer'; const calls = hospital(routes);
    await assert.rejects(send(X1)); answer = [201, { id: 'x' }];
    await send(X1); // saved is saved: a list that cannot be read again afterwards is not a failed command
    const [a, b] = posts(calls); assert.deepEqual(b, a); assert.equal(a.body.commandId, a.key);
  }
});

test('board: validated but the release lost: the next press only releases, with the same key', async () => {
  const g6 = await app('src/orders/api.ts'); let answer = 'no answer';
  const calls = hospital({ [`GET ${C}/results/${X1}`]: { orderId: O1 }, [`POST ${C}/results/${X1}/verifications`]: [201, { id: 'x' }], [`POST ${C}/orders/${O1}/report`]: () => answer });
  await assert.rejects(g6.verifyAndReleaseResult(X1)); answer = [201, { id: 'x' }];
  await g6.verifyAndReleaseResult(X1);
  const [v, r1, r2, ...more] = posts(calls);
  assert.match(v.path, /verifications$/); assert.match(r1.path, /report$/); assert.deepEqual(r2, r1); assert.notEqual(r1.key, v.key); assert.equal(more.length, 0);
});

test('sent out: an answer that does not match goes back to "Sent", with the reason', async () => {
  const form = SCREENS['w-sendouts'].rowActions['Check the outside result|Vérifier le résultat extérieur'], calls = hospital({ [`POST ${C}/sendouts/${S1}/return`]: [201, { id: 'x' }], [`POST ${C}/sendouts/${S1}/review`]: [201, { id: 'x' }] });
  assert.equal(form.check({ 0: 'No', 1: '' }, lab, null).length, 1); assert.deepEqual(form.check({ 0: 'No', 1: 'Other patient' }, lab, null), []); assert.deepEqual(form.check({ 0: 'Yes', 1: '' }, lab, null), []);
  const [no] = await twice(calls, form, { values: { 0: 'No', 1: 'Other patient' }, row: row({}, S1), key: KEY, ctx: lab });
  assert.match(no.path, /return$/); assert.deepEqual(no.body, { commandId: KEY, note: 'Other patient' });
  calls.length = 0; await form.submit({ values: { 0: 'Yes', 1: '' }, row: row({}, S1), key: KEY, ctx: lab });
  assert.match(calls[0].path, /review$/); assert.deepEqual(calls[0].body, { commandId: KEY, reportMatches: true });
});

test('chart: diagnoses or notes that could not be read are told, never shown as none', async () => {
  const { getChart } = await app('src/doctor/api.ts');
  const visit = { encounterId: S1, patientId: P1, stage: 'IN_CONSULTATION', updatedAt: NOW_ISO };
  const real = globalThis.fetch;
  const answers = (dx, notes) => { globalThis.fetch = async (url, init) => { const u = String(url); const [status, body] = /diagnoses/.test(u) ? dx : /note-index/.test(u) ? notes : /worklist/.test(u) ? [200, { items: [visit], encounters: [visit] }] : [404, {}]; return { ok: status < 400, status, text: async () => JSON.stringify(body) }; }; };
  answers([500, {}], [200, { notes: [{ id: 'n', title: 'Fever' }] }]);
  let chart = await getChart(P1); assert.deepEqual(chart.visits[0].notRead, ['diagnoses']); assert.equal(chart.visits[0].chief_complaint, 'Fever'); assert.equal('medicines' in chart, false);
  answers([200, { diagnoses: [] }], [500, {}]);
  chart = await getChart(P1); assert.deepEqual(chart.visits[0].notRead, ['notes']);
  answers([200, { diagnoses: [] }], [200, { notes: [] }]);
  chart = await getChart(P1); assert.deepEqual(chart.visits[0].notRead, []);
  globalThis.fetch = real;
});

// ---------------------------------------------------------------- walked on the demo, December 2026
const { default: RIGHTS } = await import('../src/medicuria/jobRights.generated.json', { with: { type: 'json' } });
const held = (job) => (RIGHTS.jobs ?? RIGHTS)[job].rights;
const may = (needs, job) => needs.some((x) => x.split('+').every((r) => held(job).includes(r)));

test('every page and every working button says which right opens it', () => {
  const without = [];
  for (const [id, w] of Object.entries(SCREENS)) {
    if (!w.needs?.length) without.push(id);
    for (const [k, a] of [...Object.entries(w.actions ?? {}), ...Object.entries(w.rowActions ?? {})]) if (a.kind !== 'missing' && !a.needs?.length) without.push(`${id} · ${k}`);
  }
  assert.deepEqual(without, []);
});

test('each job is offered what its services allow, and nothing else', () => {
  const page = (id, job) => may(SCREENS[id].needs, job), button = (id, k, job) => { const w = SCREENS[id]; return may((w.rowActions?.[k] ?? w.actions?.[k]).needs, job); };
  for (const id of ['lab:w-blood-bank', 'w-grouping-and-crossmatch']) for (const j of ['joblaboratoryscientist', 'joblaboratorymanager']) assert.equal(page(id, j), false, id);
  for (const id of ['collect', 'result', 'w-results-to-validate', 'w-worklist', 'w-critical-results', 'w-quality-control', 'w-equipment', 'w-reagents-inventory', 'w-team-tasks', 'w-test-catalog', 'w-settings']) assert.equal(page(id, 'joblaboratoryscientist'), true, id);
  assert.equal(button('w-reagents-inventory', 'Request from store', 'joblaboratoryscientist'), true);
  for (const k of ['Stock count', 'Receive delivery', 'Discard a lot']) assert.equal(button('w-reagents-inventory', k, 'joblaboratoryscientist'), false, k);
  // A qualified colleague may do the second check (m15:second_check); the service refuses it where the hospital switched that off.
  assert.equal(button('w-bb-requests', 'Second check', 'jobbloodbankscientist'), true); assert.equal(button('w-bb-requests', 'Second check', 'joblaboratoryscientist'), false); assert.equal(button('w-bb-requests', 'Second check', 'jobbloodbankscientist2'), true);
  assert.equal(button('w-bb-units', 'Receive a unit', 'jobbloodbankscientist'), true);
  for (const id of ['w-reporting-queue', 'w-verification-queue', 'w-screening-review']) { assert.equal(page(id, 'jobradiographer'), false, id); assert.equal(page(id, 'jobradiologist'), true, id); }
  assert.equal(button('w-scanning', 'Record the scan', 'jobradiographer'), true); assert.equal(button('w-scanning', 'Vet and set protocol', 'jobradiographer'), false);
  // The radiographer books and moves the time of an examination (m02:book, 25 December 2026); cancelling an appointment stays with reception.
  assert.equal(button('radiologist:w-schedule', 'Reschedule', 'jobradiographer'), true); assert.equal(button('radiologist:w-schedule', 'Cancel appointment', 'jobradiographer'), false);
  assert.equal(button('w-badges', 'Enter a reading', 'jobradiologist'), false); assert.equal(button('w-badges', 'Enter a reading', 'jobradiologist2'), true);
});

test('laboratory report: a released report says so and carries its number', async () => {
  hospital({
    ...names, 'GET clinical/clinical/lab/config/TEST': { versions: [] }, [`GET clinical/clinical/lab/orders/${O1}`]: { orderId: O1, patientId: P1, requestedAt: NOW_ISO, specimens: [{ accessionNo: 'LABAAAAAAAAAA', status: 'REJECTED' }, { accessionNo: 'LABBBBBBBBBBB', status: 'RECEIVED' }], panels: [] },
    [`GET clinical/clinical/lab/orders/${O1}/results`]: { results: [{ testCode: 'FBC', analyteCode: 'HB', valueNumeric: '8.1', unit: 'g/dL', status: 'VERIFIED', valueKind: 'QUANTITY' }] },
    [`GET clinical/clinical/lab/orders/${O1}/reports`]: { reports: [{ reportId: 'r1', reportVersion: 1, releasedAt: NOW_ISO }, { reportId: 'r2', reportVersion: 2, releasedAt: NOW_ISO }] },
  });
  const d = await SCREENS['w-lab-results'].rowActions['Laboratory report|Compte rendu d’analyses'].load(lab, row({ orderId: O1, patientId: P1 }));
  assert.equal(d.number, 'LABBBBBBBBBBB'); assert.deepEqual(d.text, []);
  assert.ok(d.facts.find(([k]) => k.startsWith('Report released'))[1]);
});

test('equipment: when the service does not keep the state of the analyser, the fault becomes a task and nobody is told it was reported', async () => {
  const at = `clinical/clinical/lab/analyzers/${X1}/fault`, form = SCREENS['w-equipment'].rowActions['Report a fault'], r = { id: X1, title: 'Analyser 1', raw: {} };
  const calls = hospital({ [`POST ${at}`]: [404, { code: 'not_found' }], 'POST clinical/clinical/lab/tasks': { id: 't' } });
  const a = await twice(calls, form, { values: { 0: 'Leak', 1: 'No' }, row: r, key: KEY, ctx: lab });
  assert.equal(a[1].path, 'clinical/clinical/lab/tasks'); assert.equal(a[1].body.taskKind, 'EQUIPMENT'); assert.notEqual(a[1].key, a[0].key);
  const said = (await form.submit({ values: { 0: 'Leak', 1: 'No' }, row: r, key: KEY, ctx: lab })).message;
  assert.match(said, /task/); assert.doesNotMatch(said, /Fault reported/);
});

test('imaging: a request sent back to the doctor is no longer expected in the room', async () => {
  const x = { requestId: O1, patientId: P1, lifecycleState: 'REQUESTED', screeningState: 'CLEARED', vettingState: 'RETURNED', modalityCode: 'DX', version: 2 };
  hospital({ ...names, 'GET clinical/imaging/worklists/requests': { items: [x] } });
  assert.deepEqual(await SCREENS['w-scanning'].list.load(rad), []);
  assert.deepEqual(await SCREENS['w-arrival-queue'].list.load(rad), []);
});

test('imaging: only an appointment that reception confirmed can be given to an examination', async () => {
  const x = { requestId: O1, patientId: P1, lifecycleState: 'REQUESTED', screeningState: 'CLEARED', vettingState: 'VETTED', modalityCode: 'DX', version: 2 };
  const a = (status, resourceType = 'IMAGING') => ({ appointmentId: resourceType === 'IMAGING' ? status : resourceType, patientRef: P1, status, resourceType, startsAt: NOW_ISO });
  hospital({ ...names, 'GET clinical/imaging/worklists/schedule': { items: [x, { ...x, requestId: X1, vettingState: 'RETURNED' }] }, 'GET scheduling/scheduling/appointments/day': { items: [a('REQUESTED'), a('CONFIRMED'), a('ARRIVED'), a('CONFIRMED', 'PROVIDER')] } });
  const o = await SCREENS['radiologist:w-schedule'].actions['Book appointment'].fields[0].options(rad, null);
  assert.ok(o.length > 0); assert.ok(o.every((k) => JSON.parse(k.value)[0] === O1 && ['CONFIRMED', 'ARRIVED'].includes(JSON.parse(k.value)[2])));
});

test('imaging: maintenance can put a machine back in service', async () => {
  const form = SCREENS['w-maintenance-and-qc'].rowActions['Log maintenance'];
  const calls = hospital({ [`POST clinical/imaging/maintenance/${X1}/update`]: {} });
  await form.submit({ values: { 0: '20/12/2026', 1: 'Cleaned', 2: 'Yes' }, row: row({ machineId: O1, recordId: X1, kind: 'WORK_ORDER', stateCode: 'OPEN' }), key: KEY, ctx: rad });
  assert.equal(calls[0].body.returnToService, true);
  await form.submit({ values: { 0: '20/12/2026', 1: 'Cleaned', 2: 'No' }, row: row({ machineId: O1, recordId: X1, kind: 'WORK_ORDER', stateCode: 'OPEN' }), key: KEY, ctx: rad });
  assert.equal('returnToService' in calls[1].body, false);
});

test('blood: the group alone can be recorded before any unit is in stock', async () => {
  const form = SCREENS['w-grouping-and-crossmatch'].rowActions['Record crossmatch'], v = { 0: '', 1: 'O+', 2: '', 3: 'S-1', 4: '28/12/2026 10:00' };
  assert.deepEqual(form.fields[0].req ?? false, false);
  const calls = hospital({ 'GET operations/operations/M15/lab-results': [], 'GET operations/operations/M15/policies': [], 'POST operations/operations/M15/lab-results': {} });
  const out = await form.submit({ values: v, row: row({ patientId: P1 }), key: KEY, ctx: blood });
  assert.deepEqual(posts(calls).map((c) => c.body.kind), ['GROUPING']); assert.match(out.message, /group/i);
});

test('blood: a tested unit waits to be approved, and a reaction is never said to have reached a doctor', async () => {
  const u = { unitId: U1, unitRef: 'B1', state: 'RECEIVED', groupCode: 'O+', productCode: 'PLASMA', version: 2, screeningResults: 4 };
  hospital({ ...names, 'GET operations/operations/M15/units': [u] });
  const [r] = await SCREENS['w-bb-units'].list.load(blood);
  assert.match(r.status.label, /approve/i);
  hospital({ [`POST operations/operations/M15/units/${U1}/actions`]: {} });
  const out = await SCREENS['w-grouping-and-crossmatch'].rowActions['Report a reaction|Signaler une réaction'].submit({ values: { 0: 'Fever', 1: 'x', 2: 'Serious', 3: NOW, 4: 'Yes' }, row: { ...r, id: U1 }, key: KEY, ctx: blood });
  assert.doesNotMatch(out.message, /to the doctors/);
});

test('equipment: an analyser whose last control failed is never shown in service', async () => {
  hospital({ [`GET ${C}/analyzers`]: { analyzers: [{ analyzerId: X1, display: 'A', status: 'ONLINE', qcFailed: false, lastQcOutcome: 'FAILED' }, { analyzerId: U1, display: 'B', status: 'ONLINE', qcFailed: false, lastQcOutcome: 'PASSED' }] } });
  const [a, b] = await SCREENS['w-equipment'].list.load(lab);
  assert.equal(a.status.tone, 'bad'); assert.match(a.status.label, /Control failed/); assert.equal(b.status.tone, 'ok');
});

test('team tasks: the technician and the asker are named from the staff list when the service gives only their accounts', async () => {
  hospital({ [`GET ${C}/tasks`]: { tasks: [{ taskId: 't', what: 'Clean', status: 'ASSIGNED', assigneeId: U1, createdBy: X1 }] }, 'GET hr/hr/staff-directory': { items: [{ userRef: U1, displayName: 'Tech One' }, { userRef: X1, displayName: 'Boss Two' }] } });
  const [r] = await SCREENS['w-team-tasks'].list.load(lab), fact = (k) => r.facts.find(([l]) => l.startsWith(k))[1];
  assert.equal(fact('Technician'), 'Tech One'); assert.equal(fact('Asked by'), 'Boss Two'); assert.match(r.sub, /Tech One/);
});

test('a wish written as a task is not said to have reached the manager, and a rejected analyser result is not said to be run again', async () => {
  hospital({ [`POST ${C}/tasks`]: { id: 't' }, [`POST ${C}/analyser-messages/${X1}/reject`]: { id: X1 } });
  const said = (await SCREENS['w-test-catalog'].rowActions['Propose a change'].submit({ values: { 0: 'More' }, row: row({}, X1), key: KEY, ctx: lab })).message;
  assert.doesNotMatch(said, /Sent|Envoyé/); assert.match(said, /task/);
  const no = (await SCREENS['w-analyser'].actions['Review a result'].submit({ values: { 0: pack('MESSAGE', X1), 1: 'Reject', 2: '', 3: '', 4: 'Clot' }, row: null, key: KEY, ctx: lab })).message;
  assert.doesNotMatch(no, /is run again|est refait/);
});

test('sent out: a service that cannot send an answer back says so, and nobody reads that the record is gone', async () => {
  const form = SCREENS['w-sendouts'].rowActions['Check the outside result|Vérifier le résultat extérieur'];
  await refused({ [`POST ${C}/sendouts/${S1}/return`]: [404, { code: 'not_found' }] }, form, { values: { 0: 'No', 1: 'Other patient' }, row: row({}, S1), key: KEY, ctx: lab }, 422, /not checked/);
});

test('a short laboratory code keeps its capitals', async () => {
  hospital({ ...names, [`GET ${C}/results/pending`]: { results: [{ resultId: X1, patientId: P1, testCode: 'FBC', analyteCode: 'HB', valueKind: 'QUANTITY', valueNumeric: '11', unit: 'g/dL' }] }, [`GET ${C}/config/TEST`]: { versions: [] } });
  assert.match((await SCREENS['w-results-to-validate'].list.load(lab))[0].sub, /FBC · HB: 11/);
});

test('imaging: an absence before the time, and a second call the service cannot keep, are said plainly', async () => {
  await refused({ [`POST clinical/imaging/requests/${O1}/no-show`]: [409, { code: 'illegal_state' }] }, SCREENS['w-scanning'].actions['Patient did not come'], { values: { 0: pack(O1, 2), 1: '' }, row: null, key: KEY, ctx: rad }, 422, /time of the appointment/);
  const call = SCREENS['w-critical-findings'].rowActions['Record the phone call'], values = { 0: 'Reached', 1: U1, 2: 'Telephone', 3: 'yes' }, no = { [`POST clinical/imaging/critical-alerts/${X1}/attempts`]: [409, { code: 'conflict' }] };
  await refused(no, call, { values, row: row({ attempts: [{ outcomeCode: 'NO_ANSWER' }] }, X1), key: KEY, ctx: rad }, 422, /not recorded.*doctor/);
  await refused(no, call, { values, row: row({ attempts: [] }, X1), key: KEY, ctx: rad }, 409);
});

test('imaging: a report sent back to its author is not shown as waiting for verification', async () => {
  const x = { requestId: O1, patientId: P1, lifecycleState: 'REPORTED', reportStatus: 'RETURNED', modalityCode: 'US', version: 2 };
  hospital({ ...names, 'GET clinical/imaging/worklists/requests': { items: [x] }, 'GET clinical/imaging/worklists/reporting': { items: [x] }, 'GET clinical/imaging/worklists/verification': { items: [] }, 'GET clinical/imaging/worklists/acquisition': { items: [] } });
  for (const id of ['w-so-report', 'w-scanning-queue']) for (const r of await SCREENS[id].list.load(echo)) assert.equal(r.status.label, 'Sent back|Renvoyé');
  assert.equal((await SCREENS['w-so-report'].list.load(echo)).length, 1);
});
test('an imaging patient who did not come stays on the page until booked again', async () => {
  hospital({ ...names, 'GET clinical/imaging/worklists/requests': { items: [{ ...IMG, lifecycleState: 'SCHEDULED', noShowAt: '2026-12-23T09:00:00Z' }] } });
  const rows = await SCREENS['w-scanning'].list.load(rad);
  assert.equal(rows.length, 1);
  assert.match(rows[0].status.label, /^Did not come/);
});

// ---------------------------------------------------------------- pages looked at one by one, 24 December 2026
test('home: samples to collect counts every line of its page, the ones to collect again too', async () => {
  const o = (id) => ({ orderId: id, patientId: P1, status: 'x' });
  hospital({ [`GET ${C}/orders/status/RECOLLECT_REQUIRED`]: { orders: [o('a')] }, [`GET ${C}/orders/status/ACCEPTED`]: { orders: [o('b')] }, [`GET ${C}/orders/status/REQUESTED`]: { orders: [o('c')] } });
  assert.equal((await HOME.lab(lab)).find((l) => l.screen === 'collect').count, 3);
});

test('test catalogue: the sample and the section are read in French, a short code keeps its capitals', async () => {
  hospital({ [`GET ${C}/config/TEST`]: { versions: [{ configId: 'c', status: 'ACTIVE', testCode: 'FBC', display: 'Numération', specimenTypeCode: 'BLOOD', sectionCode: 'HAEMATOLOGY', requiredAnalytes: ['HB', 'WHITE_CELLS'] }] } });
  const [r] = await SCREENS['w-test-catalog'].list.load(ctx('lab', 'fr')), fact = (k) => r.facts.find(([l]) => l.startsWith(k))[1];
  assert.equal(r.sub, 'Sang · Hématologie'); assert.equal(fact('Sample'), 'Sang'); assert.equal(fact('Measured'), 'HB, White cells');
});

test('overdue critical from the page: only alerts that take a call, and the outside doctor of that same alert', async () => {
  const x = { patientId: P1, testCode: 'K', analyteCode: 'K', value: '7.1', unit: 'mmol/L', recipientId: U1 }, f = SCREENS['w-lab-results'].actions['Escalate overdue critical'];
  hospital({ ...names, 'GET hr/hr/staff-directory': { items: [{ userRef: S1, displayName: 'Dr Inside' }] }, [`GET ${C}/critical/open`]: { notifications: [{ ...x, notificationId: X1, canRecordCall: true, outsideDoctorName: 'Dr Outside', outsideDoctorPhone: '600' }, { ...x, notificationId: 'closed', canRecordCall: false }, { ...x, notificationId: 'colleague', canRecordCall: true, callNeedsColleague: true, outsideDoctorName: 'Dr Own' }] }, [`GET ${C}/config/TEST`]: { versions: [] } });
  const alerts = await f.fields[0].options(lab, null); assert.equal(alerts.length, 2);
  const people = await f.fields[2].options(lab, null), doctor = people.find((o) => /Dr Outside/.test(o.label));
  assert.ok(doctor); assert.ok(!people.some((o) => /Dr Own/.test(o.label)));
  const v = { 0: alerts[0].value, 1: 'Reached', 2: doctor.value, 3: 'Telephone', 4: '7.1' };
  assert.deepEqual(f.check(v, lab, null), []); assert.equal(f.check({ ...v, 0: alerts[1].value }, lab, null).length, 1);
  const calls = hospital({ [`POST ${C}/critical/${X1}/attempts`]: {} });
  await f.submit({ values: v, row: null, key: KEY, ctx: lab });
  assert.equal(posts(calls)[0].body.reachedStaffId, U1);
});

test('blood unit: waiting for payment and an emergency release are said on the unit, never hidden', async () => {
  const u = { unitId: U1, unitRef: 'B1', state: 'RESERVED', groupCode: 'O-', productCode: 'PACKED_RED_CELLS', version: 2, paymentHolds: true, paymentState: 'NOT_PAID', reservation: { patientRef: P1, emergencyRelease: false } };
  hospital({ ...names, [`GET ${B}/units`]: [u, { ...u, unitId: 'e', paymentHolds: false, paymentState: null, reservation: { patientRef: P1, emergencyRelease: true } }] });
  const [a, b] = await SCREENS['w-bb-units'].list.load(blood), fact = (r, k) => r.facts.find(([l]) => l.startsWith(k))[1];
  assert.match(a.status.label, /^Waits for payment/); assert.match(fact(a, 'Payment'), /cashier/); assert.equal(fact(a, 'Emergency release'), '');
  assert.equal(b.status.label, 'Set aside|Réservée'); assert.match(fact(b, 'Emergency release'), /not known/);
});

test('blood unit and blood request: a recorded death is said on the line, in both languages', async () => {
  const u = { unitId: U1, unitRef: 'B1', state: 'RESERVED', groupCode: 'O-', productCode: 'PACKED_RED_CELLS', version: 2, reservation: { patientRef: P1, patientDeceased: true } };
  hospital({ ...names, [`GET ${B}/units`]: [u, { ...u, unitId: 'e', reservation: { patientRef: P1, patientDeceased: false } }], [`GET ${B}/requests`]: [{ requestId: 'r', patientRef: P1, product: 'PACKED_RED_CELLS', units: 1, urgency: 'ROUTINE', status: 'REQUESTED', version: 1, patientDeceased: true }] });
  const [a, b] = await SCREENS['w-bb-units'].list.load(blood); assert.match(a.sub, /^Patient deceased/); assert.doesNotMatch(b.sub, /deceased/);
  const [fr] = await SCREENS['w-bb-units'].list.load({ ...blood, lang: 'fr' }); assert.match(fr.sub, /^Patient décédé/);
  const asked = await SCREENS['w-bb-requests'].list.load(blood); assert.match(asked.find((r) => r.id === 'r').sub, /^Patient deceased/);
});

test('blood home: a tested unit is counted as one to approve, not as one to test', async () => {
  (await app('src/shell/session.ts')).setStaffSession('bloodbank', 'Test', 'staff-1', 'jobbloodbankscientist2');
  const u = { state: 'RECEIVED', groupCode: 'O+', productCode: 'PLASMA' };
  hospital({ [`GET ${B}/units`]: [{ ...u, unitId: 'a', screeningResults: 0 }, { ...u, unitId: 'b', screeningResults: 4 }, { ...u, unitId: 'c', screeningResults: 4 }] });
  assert.deepEqual((await HOME.bloodbank(blood)).map((l) => [l.label.split('|')[0], l.count]), [['Units to test', 1], ['Units to approve', 2]]);
});

test('sent out tests and equipment, as seen on the pictures: a finished send-out is no longer due; working equipment fills its tab', async () => {
  const o = { patientId: P1, testText: 'CRP', outsideLabName: 'Lab X', resultDueOn: '2026-12-30' };
  hospital({ ...names, [`GET ${C}/sendouts`]: { sendouts: [{ ...o, sendoutId: 'a', status: 'REVIEWED' }, { ...o, sendoutId: 'b', status: 'SENT' }] }, 'GET operations/operations/M23/items': [{ id: X1, recordType: 'ASSET', status: 'ACTIVE', fields: {} }, { id: U1, recordType: 'ASSET', status: 'MAINTENANCE', fields: {} }] });
  const [a, b] = await SCREENS['w-sendouts'].list.load(lab);
  assert.equal(a.sub, 'CRP · Lab X'); assert.match(b.sub, /due 30\/12\/2026/); assert.equal(a.facts.find(([l]) => l.startsWith('Result due'))[1], '30/12/2026');
  const [on, off] = await SCREENS['biomedical:w-equipment'].list.load(ctx('biomedical', 'en'));
  assert.deepEqual(on.tags, ['Working']); assert.deepEqual(off.tags ?? [], []);
});

test('blood unit number read back: one check for the drawn page and the older one, and it never passes an empty or different number', async () => {
  const { readBackProblem } = await app('src/drawn/wire/lab/blood.ts'), issue = SCREENS['w-grouping-and-crossmatch'].rowActions['Issue the unit|Délivrer la poche'], unit = row({ unitRef: 'BAG-1', version: 1 }, U1);
  for (const good of ['BAG-1', ' bag-1 ', 'BAG 1']) { assert.equal(readBackProblem(good, 'BAG-1'), null, good); assert.deepEqual(issue.check({ 0: good, 1: S1, 2: 'BOX-1' }, blood, unit), []); }
  for (const wrong of ['', '  ', 'BAG-2', 'BAG-11', 'BAG', undefined]) { const p = readBackProblem(wrong, 'BAG-1'); assert.match(p, /not the number of this unit.*\|.*poche/, String(wrong)); assert.deepEqual(issue.check({ 0: wrong, 1: S1, 2: 'BOX-1' }, blood, unit), [p]); }
  for (const none of ['', undefined, null]) assert.ok(readBackProblem('', none), 'a unit without a number is never confirmed by an empty field');
  // The older page asks for the number and stops before the unit is sent.
  const page = readFileSync(new URL('../app/(staff)/blood-bank-unit.tsx', import.meta.url), 'utf8'), step = page.slice(page.indexOf('const issue = async'), page.indexOf('const ret = async'));
  assert.ok(step.indexOf('readBackProblem(readBack, u.unitRef)') > 0 && step.indexOf('readBackProblem(') < step.indexOf("action: 'ISSUE'"));
});

test('blood home: results to check and units to approve only for somebody who may do it; reactions for everybody; a refusal is still said', async () => {
  const { setStaffSession } = await app('src/shell/session.ts');
  const u = { state: 'RECEIVED', groupCode: 'O+', productCode: 'PLASMA', unitId: 'a', screeningResults: 4 };
  const answers = { [`GET ${B}/units`]: [u], [`GET ${B}/requests`]: [], [`GET ${B}/open-reactions`]: [{ unitId: 'r' }], [`GET ${B}/lab-results`]: [{ status: 'RECORDED' }] };
  const linesFor = async (job) => { setStaffSession('bloodbank', 'Test', 'staff-1', job); const calls = hospital(answers), lines = (await HOME.bloodbank(blood)).map((l) => l.label.split('|')[0]); return [lines, calls.some((c) => c.path.endsWith('/lab-results'))]; };
  assert.deepEqual(await linesFor('joblaboratoryscientist'), [['Reactions to review'], false]);
  assert.deepEqual(await linesFor('jobbloodbankscientist'), [['Reactions to review', 'Units to approve', 'Results to check'], true]);
  assert.deepEqual(await linesFor('jobbloodbankscientist2'), [['Reactions to review', 'Units to approve', 'Results to check'], true]);
  setStaffSession('bloodbank', 'Test', 'staff-1', 'jobbloodbankscientist');
  hospital({ [`GET ${B}/units`]: [403, {}], [`GET ${B}/requests`]: [403, {}], [`GET ${B}/open-reactions`]: [403, {}], [`GET ${B}/lab-results`]: [403, {}] });
  await assert.rejects(() => HOME.bloodbank(blood), (e) => e.status === 403);
});

test('second check of a group or crossmatch: what is read must be what was recorded, on the drawn page and on the older one', async () => {
  const { checkedReadBack } = await app('src/drawn/wire/lab/blood.ts');
  assert.equal(checkedReadBack('GROUPING', 'o +', 'O+'), null); assert.equal(checkedReadBack('CROSSMATCH', 'bag-1', 'BAG-1'), null);
  for (const [kind, read, want] of [['GROUPING', 'A+', 'O+'], ['GROUPING', '', 'O+'], ['GROUPING', '', ''], ['CROSSMATCH', 'BAG-2', 'BAG-1'], ['CROSSMATCH', '', 'BAG-1'], ['CROSSMATCH', '', null]]) assert.match(checkedReadBack(kind, read, want), /not what was recorded.*\|/);
  const page = readFileSync(new URL('../app/(staff)/blood-bank-lab.tsx', import.meta.url), 'utf8'), step = page.slice(page.indexOf('const verify = async'), page.indexOf('const reject = '));
  assert.ok(step.indexOf('checkedReadBack(') > 0 && step.indexOf('checkedReadBack(') < step.indexOf("decision: 'VERIFY'"));
});
test('an urgent or emergency blood request stays marked until the blood is handed over; a routine one never is', async () => {
  const load = async (urgency, status) => {
    hospital({ ...names, [`GET ${B}/requests`]: [{ requestId: O1, patientRef: P1, product: 'PACKED_RED_CELLS', units: 1, urgency, status }] });
    return (await SCREENS['w-bb-requests'].list.load(blood))[0].urgent;
  };
  for (const u of ['URGENT', 'EMERGENCY']) {
    for (const st of ['REQUESTED', 'ACKNOWLEDGED', 'CROSSMATCHED', 'RESERVED']) assert.equal(await load(u, st), true, `${u} ${st}`);
    assert.equal(await load(u, 'ISSUED'), false);
  }
  assert.equal(await load('ROUTINE', 'ACKNOWLEDGED'), false);
});
