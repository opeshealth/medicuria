/** The doctor's pages against the hospital's services as they are read in services/clinical-core. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/doctor.ts');
const { settleDiagnoses } = await app('src/doctor/consultEncounter.ts');
const P1 = '11111111-1111-4111-8111-111111111111', E1 = '22222222-2222-4222-8222-222222222222', X = '33333333-3333-4333-8333-333333333333';
const D1 = '44444444-4444-4444-8444-444444444444', D2 = '55555555-5555-4555-8555-555555555555', D3 = '66666666-6666-4666-8666-666666666666';
const c = ctx('doctor'), source = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const writes = (calls) => calls.filter((x) => x.method !== 'GET');
const send = (screen, label, { values = {}, row, key = KEY }) => SCREENS[screen].rowActions[label].submit({ values, row: { id: 'r', title: 't', raw: row }, key, ctx: c });

// ---- diagnoses already recorded

const line = { entries: [{ entryId: X, patientId: P1, encounterId: E1, state: 'IN_CONSULTATION', revision: 2 }] };
const row = (diagnosisId, code, role, more = {}) => ({ diagnosisId, codeSystem: 'ICD-10', code, display: `Name ${code}`, certainty: 'CONFIRMED', role, status: 'ACTIVE', ...more });
const dx = (code, primary) => ({ code, title: code, primary, system: 'ICD-10' });
const LIST = `clinical/clinical/encounters/${E1}/diagnoses`;
const visit = (diagnoses, more = {}) => hospital({ 'GET clinical/triage/consultation-queue': line, [`GET ${LIST}`]: { diagnoses }, ...more });

test('a recorded diagnosis the doctor removed is marked as entered in error, with a reason', async () => {
  const calls = visit([row(D1, 'B54', 'PRIMARY'), row(D2, 'I10', 'SECONDARY')], { [`POST clinical/clinical/diagnoses/${D2}/error`]: { status: 'ENTERED_IN_ERROR' } });
  await settleDiagnoses(X, [dx('B54', true), dx('I10', false)], [dx('B54', true)]);
  const w = writes(calls);
  assert.equal(w.length, 1); assert.equal(w[0].path, `clinical/clinical/diagnoses/${D2}/error`);
  assert.deepEqual(Object.keys(w[0].body), ['reasonCode']); assert.match(w[0].body.reasonCode, /^[A-Z][A-Z0-9_]{2,63}$/);
});
test('a new main diagnosis: the old one steps down first, and nothing else about them changes', async () => {
  const ok = { diagnosisId: D3, replay: false };
  const calls = visit([row(D1, 'B54', 'PRIMARY'), row(D2, 'I10', 'SECONDARY', { certainty: 'SUSPECTED', onsetOn: '2026-12-01', codeVersion: '2019' })],
    { [`POST clinical/clinical/diagnoses/${D1}/correction`]: ok, [`POST clinical/clinical/diagnoses/${D2}/correction`]: ok });
  await settleDiagnoses(X, [dx('B54', true), dx('I10', false)], [dx('B54', false), dx('I10', true)]);
  const w = writes(calls);
  assert.deepEqual(w.map((x) => [x.path.split('/')[3], x.body.role]), [[D1, 'SECONDARY'], [D2, 'PRIMARY']]);
  const { commandId, ...rest } = w[1].body;
  assert.equal(commandId, w[1].key);
  assert.deepEqual(rest, { codeSystem: 'ICD-10', code: 'I10', display: 'Name I10', certainty: 'SUSPECTED', role: 'PRIMARY', onsetOn: '2026-12-01', codeVersion: '2019' });
});
test('what a colleague recorded meanwhile, or already changed, is left alone; no change sends nothing', async () => {
  let calls = visit([row(D1, 'B54', 'PRIMARY'), row(D3, 'J18', 'SECONDARY')]);
  await settleDiagnoses(X, [dx('B54', true), dx('I10', false)], [dx('B54', true)]);
  assert.deepEqual(writes(calls), []);
  calls = visit([row(D1, 'B54', 'PRIMARY')]);
  await settleDiagnoses(X, [dx('B54', true)], [dx('B54', true), dx('I10', false)]);
  assert.deepEqual(calls, []);
});
test('a refused removal is not passed off as saved', async () => {
  visit([row(D1, 'B54', 'PRIMARY')], { [`POST clinical/clinical/diagnoses/${D1}/error`]: [403, { code: 'permission_denied' }] });
  await assert.rejects(settleDiagnoses(X, [dx('B54', true)], []), (e) => e.status === 403);
});
test('the consultation settles recorded diagnoses before it saves the note or finishes', () => {
  const s = source('app/(staff)/consult/[id].tsx');
  assert.match(s, /settleDiagnoses\(id, recorded, diagnoses\);\s*const n = await saveNote\(/);
  assert.match(s, /settleDiagnoses\(id, recorded, diagnoses\);\s*await complete\(/);
});

// ---- the interactions tick

test('the interactions tick belongs to one medicine and route, never to the next', async () => {
  const { tickedFor } = await app('src/consult/orders.ts');
  const a = { id: 'a', versionNo: 1 }, oral = { system: 's', code: 'PO' };
  const key = tickedFor(a, oral);
  assert.equal(tickedFor(a, oral), key);
  for (const other of [tickedFor({ id: 'b', versionNo: 1 }, oral), tickedFor({ id: 'a', versionNo: 2 }, oral), tickedFor(a, { system: 's', code: 'IV' })]) assert.notEqual(other, key);
  assert.equal(tickedFor(null, oral), '');
  const s = source('src/consult/OrderPanels.tsx');
  assert.match(s, /const ixTicked = !!ixFor && ixFor === tickedFor\(entry, route\)/);
  assert.match(s, /const forget = \(\) => \{[^}]*setIxFor\(''\)[^}]*setUnknown\(\[\]\)[^}]*setUnknownTicked\(false\)/);
});

// ---- death

const stay = { patientId: P1, encounterId: E1 };
const found = { 0: 'yes', 1: 'yes', 2: 'yes', 3: 'Sepsis', 4: 'Natural', 5: 'Colleague' };
const DEATH = 'POST clinical/clinical/death-confirmations';
test('death: the mortuary is told only when the doctor says the body goes there, and the message says which', async () => {
  let calls = hospital({ [DEATH]: { confirmationId: D1, encounterId: E1, status: 'RECORDED', replay: false } });
  let r = await send('w-inpatients', 'Confirm death', { row: stay, values: { ...found, 6: 'yes' } });
  assert.equal(writes(calls)[0].body.sentToMortuary, true); assert.match(r.message, /mortuary’s list/);
  calls = hospital({ [DEATH]: { confirmationId: D1, encounterId: E1, status: 'RECORDED', replay: false } });
  r = await send('w-inpatients', 'Confirm death', { row: stay, values: found });
  assert.equal(writes(calls)[0].body.sentToMortuary, false); assert.match(r.message, /mortuary has not been told/);
});
test('death: one already recorded is said in plain words', async () => {
  hospital({ [DEATH]: [409, { code: 'death_already_recorded' }] });
  await assert.rejects(send('w-inpatients', 'Confirm death', { row: stay, values: found }), (e) => e.status === 409 && /already/.test(e.message) && !/_/.test(e.message));
});

// ---- imaging for a patient who is or may be pregnant

const { orderImaging } = await app('src/consult/orders.ts');
const { codeText } = await app('src/consult/text.ts');
const scan = { exam: { refCode: 'CT1', modalityCode: 'CT' }, display: 'CT', priority: 'ROUTINE', indication: 'Pain', contrastRequired: false, screeningOutcome: 'CLEARED', screeningAnswers: { PREGNANT: 'YES' } };
test('imaging: the reason for clearing a possible pregnancy is sent only when the doctor wrote one', async () => {
  const routes = { 'POST clinical/imaging/requests': { requestId: X }, [`GET clinical/imaging/requests/${X}`]: { accessionNumber: '7' } };
  let calls = hospital(routes);
  await orderImaging({ patientId: P1, encounterId: E1 }, scan, KEY);
  assert.equal('screeningConfirmReason' in writes(calls)[0].body, false);
  calls = hospital(routes);
  await orderImaging({ patientId: P1, encounterId: E1 }, { ...scan, confirmReason: ' Emergency ' }, KEY);
  assert.equal(writes(calls)[0].body.screeningConfirmReason, 'Emergency');
  const panel = source('src/consult/OrderPanels.tsx');
  assert.match(panel, /codeOf\(e\) === 'screening_reason_required'\) setClearedWhy/); assert.match(panel, /label=\{t\.clearedWhy\}/);
});
test('new refusals have their own words in both languages', () => {
  for (const code of ['screening_reason_required', 'screening_protocol_not_configured', 'patient_deceased'])
    for (const lang of ['en', 'fr']) assert.notEqual(codeText(code, lang), codeText('zzz', lang), code);
});
for (const code of ['patient_deceased', 'already_consulted', 'point_inactive'])
  test(`a page of the doctor says ${code} in plain words`, async () => {
    hospital({ [DEATH]: [409, { code }] });
    await assert.rejects(send('w-inpatients', 'Confirm death', { row: stay, values: found }), (e) => e.status === 409 && !e.message.includes(code) && /patient/.test(e.message));
  });

// ---- a nurse's report of a death

test('death report: whether a colleague was there is sent as words, as the service reads it', async () => {
  for (const [answer, word] of [['Yes', 'Yes / Oui'], ['No', 'No / Non']]) {
    const calls = hospital({ 'POST clinical/clinical/nursing/death-reports': { reportId: D1, replay: false } });
    await send('ward_nurse:w-inpatients', 'Report a death to the doctor', { row: stay, values: { 0: '00:00', 1: 'No pulse', 2: answer } });
    assert.equal(writes(calls)[0].body.colleaguePresent, word);
  }
});

// ---- the note the consultation writes in

const { draftNote } = await app('src/doctor/consultEncounter.ts');
const { setStaffSession } = await app('src/shell/session.ts');
const N = (n) => `${String(n).repeat(8)}-7777-4777-8777-777777777777`, notesAt = `clinical/clinical/patients/${P1}/encounters/${E1}`;
const notes = (...list) => { setStaffSession('doctor', 'Test', 'doc-1', 'jobdoctor'); return hospital({ [`GET ${notesAt}/note-index`]: { notes: list.map((n) => ({ id: n.id, status: n.status ?? 'DRAFT', title: null, confidential: false, parent: null })) },
  ...Object.fromEntries(list.map((n) => [`GET ${notesAt}/notes/${n.id}`, n.refused ? [403, { code: 'permission_denied' }] : { status: 'DRAFT', author: 'DOC-1', title: 'Untitled draft', body: '', sections: {}, ...n }])) }); };

test('the consultation never opens or writes in the draft of someone else', async () => {
  notes({ id: N(1), sections: { plan: 'mine' } }, { id: N(2), author: 'nurse-9', sections: { plan: 'hers' } });
  assert.equal((await draftNote(P1, E1)).id, N(1));
  notes({ id: N(2), author: 'nurse-9', sections: { plan: 'hers' } }, { id: N(3), refused: true });
  assert.equal(await draftNote(P1, E1), null);
});
test('a free note written in the notes panel is not taken for the consultation note', async () => {
  notes({ id: N(1), sections: { plan: 'mine' } }, { id: N(2), title: 'Call to family', body: 'Called at 10' });
  assert.equal((await draftNote(P1, E1)).id, N(1));
  notes({ id: N(2), title: 'Call to family', body: 'Called at 10' });
  assert.equal(await draftNote(P1, E1), null);
  notes({ id: N(3) });
  assert.equal((await draftNote(P1, E1)).id, N(3));
});
test('with two own drafts, the one with sections is opened, not the untouched one', async () => {
  notes({ id: N(1), sections: { plan: 'mine' } }, { id: N(9) });
  assert.equal((await draftNote(P1, E1)).id, N(1));
});
const { requestAdmission } = await app('src/doctor/consultEncounter.ts');
const W = '88888888-8888-4888-8888-888888888888';
test('an admission from the consultation names the ward to the bed service, and a retry does not ask twice', async () => {
  const cmd = `POST ${notesAt}/commands`, adt = `POST clinical/clinical/adt/encounters/${E1}/admission-request`;
  let calls = hospital({ [`GET ${notesAt}/summary`]: { revision: 5 }, [cmd]: { revision: 6 }, [adt]: {} });
  await requestAdmission({ patientId: P1, encounterId: E1 }, 5, 'Severe malaria', 'Medicine', W);
  let w = writes(calls);
  assert.deepEqual(w.map((x) => x.body.operation ?? 'adt'), ['encounter.request_admission', 'adt']);
  assert.equal(w[1].body.wardId, W); assert.equal(w[1].body.patientId, P1); assert.equal(w[1].body.commandId, w[1].key);
  calls = hospital({ [`GET ${notesAt}/summary`]: { revision: 6, admissionRequested: true }, [adt]: {} });
  await requestAdmission({ patientId: P1, encounterId: E1 }, 6, 'Severe malaria', 'Medicine', W);
  assert.deepEqual(writes(calls).map((x) => x.body.operation ?? 'adt'), ['adt']);
});

// ---- what the doctor sees of the triage, and starting from the queue

const { getVisit } = await app('src/doctor/api.ts');
const { fromObservations, vitalFlag } = await app('src/doctor/vitals.ts');
const { setRequestLanguage } = await app('src/api/client.ts');
const TRIAGE = `GET clinical/triage/consultation-queue/${X}/triage`;
const taken = (code, value, unit, takenAt = '2026-12-24T08:00:00Z') => ({ code, value, unit, takenAt });

test('the vital signs taken at triage reach the consultation, as numbers under the names the page looks for', async () => {
  hospital({ 'GET clinical/triage/consultation-queue': line, [TRIAGE]: { arrivalReason: 'Fever', observations: [
    taken('BODY_TEMPERATURE', '37.0', '°C'), taken('BODY_TEMPERATURE', '39.2', '°C', '2026-12-24T09:00:00Z'), taken('HEART_RATE', '118', '/min'), taken('BP_SYSTOLIC', '90', 'mmHg'), taken('BP_DIASTOLIC', '60', 'mmHg'),
    taken('SPO2_ON_OXYGEN', '88', '%'), taken('RESPIRATORY_RATE', '28', '/min'), taken('BODY_WEIGHT', '62.5', 'kg'), taken('AVPU', 'A', 'AVPU')] } });
  const v = await getVisit(X);
  assert.deepEqual(v.vitals, { temp: '39.2', pulse: '118', bp_sys: '90', bp_dia: '60', spo2: '88', rr: '28', weight: '62.5' });
});
test('no usable measure is no vital signs, never an empty panel', () => {
  assert.equal(fromObservations([]), null); assert.equal(fromObservations(undefined), null); assert.equal(fromObservations([taken('AVPU', 'A', 'AVPU')]), null);
});
test('a low oxygen is called low, not high; the adult limits of pulse and breathing are not used for a small child', () => {
  assert.equal(vitalFlag('spo2', '88', 40), 'low'); assert.equal(vitalFlag('spo2', '97', 40), null);
  assert.equal(vitalFlag('temp', '39.2', 3), 'high'); assert.equal(vitalFlag('bp', '150', 40), 'high'); assert.equal(vitalFlag('temp', null, 3), null);
  assert.equal(vitalFlag('hr', '130', 40), 'high'); assert.equal(vitalFlag('hr', '130', 1), null); assert.equal(vitalFlag('rr', '35', 1), null); assert.equal(vitalFlag('hr', '130', null), 'high');
});
test('the priority of the patient is in the language of the reader', async () => {
  const q = { entries: [{ ...line.entries[0], priorityCode: 'RED', priorityLabelEn: 'Emergency', priorityLabelFr: 'Urgence vitale' }] };
  hospital({ 'GET clinical/triage/consultation-queue': q });
  try { setRequestLanguage('fr'); assert.equal((await getVisit(X)).acuity.label, 'Urgence vitale'); } finally { setRequestLanguage('en'); }
  assert.match(source('src/doctor/patientView.tsx'), /acuityInWords\(acuity\)/); assert.doesNotMatch(source('src/doctor/patientView.tsx'), /acuity\.toUpperCase\(\)/);
});

const { beginOrContinue, startWords } = await app('src/doctor/queueStart.ts');
const { ApiError } = await app('src/api/client.ts');
test('a patient already in consultation is opened again, not started a second time', async () => {
  const calls = hospital({});
  await beginOrContinue({ id: X, status: 'in_consultation' });
  assert.deepEqual(calls, []);
  const go = hospital({ 'GET clinical/triage/consultation-queue': { entries: [{ ...line.entries[0], state: 'WAITING' }] }, [`POST clinical/triage/consultation-queue/${X}`]: { entryId: X, state: 'IN_CONSULTATION', revision: 3 } });
  await beginOrContinue({ id: X, status: 'waiting' });
  assert.equal(writes(go)[0].body.action, 'START');
});
test('a refused start says why', () => {
  const e = new ApiError(409, 'in_consultation', { code: 'in_consultation' });
  assert.match(startWords(e, 'en'), /already have a patient/); assert.match(startWords(e, 'fr'), /déjà un patient/);
  assert.doesNotMatch(startWords(new ApiError(503, 'x', {}), 'fr'), /_/);
});
test('the queue page offers no attendance button that the hospital cannot take, and my results name the patient', () => {
  assert.doesNotMatch(source('app/(staff)/doctor-queue.tsx'), /setSeat\(|toggleSeat/);
  const s = source('app/(staff)/my-results.tsx');
  assert.doesNotMatch(s, /id\.slice\(0, 8\)/); assert.match(s, /usePatientNumbers\(/);
});
