/** Ward, emergency and theatre: the papers made from what is recorded, and the handover from recovery to the ward. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/ward.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const { buttonOf } = await app('src/drawn/buttons.ts');
const P = '11111111-1111-4111-8111-111111111111', C = '22222222-2222-4222-8222-222222222222', S1 = '55555555-5555-4555-8555-555555555555', S2 = '66666666-6666-4666-8666-666666666666', R = '77777777-7777-4777-8777-777777777777';
const COMMON = {
  'GET clinical/clinical/patients/names': { items: [{ patientId: P, legalName: 'Test Person', dateOfBirth: '1990-01-01', administrativeSex: 'female' }] },
  'GET hr/hr/staff-directory': { items: [{ id: '1', userRef: S1, displayName: 'Surgeon One', role: 'Surgeon', department: 'Theatre' }, { id: '2', userRef: S2, displayName: 'Nurse Two', role: 'Nurse', department: 'Surgery' }] },
  'GET operations/operations/M14/config': [
    { kind: 'PROCEDURE', code: 'APP', phase: null, labelEn: 'Appendicectomy', labelFr: 'Appendicectomie', status: 'ACTIVE' }, { kind: 'CHECKLIST_ITEM', code: 'ID', phase: 'SIGN_IN', labelEn: 'Identity checked', labelFr: 'Identité vérifiée', status: 'ACTIVE' },
    { kind: 'DESTINATION', code: 'SURG', phase: null, labelEn: 'Surgery ward', labelFr: 'Chirurgie', status: 'ACTIVE' }],
};
const M = `GET operations/operations/M14/cases/${C}`;
const theCase = (o = {}) => ({ case: { caseId: C, patientRef: P, procedureCode: 'APP', laterality: 'RIGHT', surgeonId: S1, priority: 'URGENT', roomCode: null, scheduledStart: '2026-12-24T08:00:00Z', scheduledEnd: null, state: 'RECOVERY', version: 5 },
  checklist: [], phaseStatus: { SIGN_IN: 'INCOMPLETE', TIME_OUT: 'INCOMPLETE', SIGN_OUT: 'INCOMPLETE' }, consentProofs: [], exceptions: [], readiness: [], outcome: null, anaesthesia: [], wardPreparation: [], handoverRequest: null, ...o });
const row = { id: C, title: 'Test Person', raw: { caseId: C, patientRef: P, patientId: P, state: 'RECOVERY', version: 5 } };
const text = (d) => JSON.stringify(d);
const theatre = (label, page = 'w-theatre-list') => SCREENS[page].rowActions[label];

test('the drawn papers of these pages open, for each desk that draws them', () => {
  for (const [desk, page, of, keys] of [['theatre', 'w-theatre-list', 'record', ['Consent form', 'Operation and anaesthesia record', 'Pre-theatre checklist']], ['theatre', 'w-anaesthesia-records', 'record', ['Operation and anaesthesia record']],
    ['emergency', 'w-waiting-casualties', 'record', ['Resuscitation record']], ['emergency', 'w-er-mass', 'page', ['Print incident report']], ...['doctor', 'obstetrician', 'pediatrician'].map((d) => [d, 'w-ward-beds', 'page', ['Theatre list']])])
    for (const k of keys) assert.equal(buttonOf(desk, page, SPEC.screens[`${desk}:${page}`], of, k).target.kind, 'doc', `${desk} ${page} ${k}`);
});
test('the theatre list asks for the theatre right, and is not added to the ward nurse’s page', () => {
  assert.deepEqual(SCREENS['doctor:w-ward-beds'].actions['Theatre list'].needs, ['m14:read']);
  assert.deepEqual(SCREENS['doctor:w-ward-beds'].actions['Admit or transfer'].needs, SCREENS['w-ward-beds'].actions['Admit or transfer'].needs);
  assert.equal(SCREENS['w-ward-beds'].actions['Theatre list'], undefined);
});
test('what still cannot be done says why and what to do instead, in both languages', () => {
  for (const w of [SCREENS['w-waiting-casualties'].rowActions['Wristband label'], SCREENS['w-waiting-casualties'].rowActions['Transfer note'], SCREENS['w-medication-round'].actions['Print controlled drug register'], SCREENS['doctor:w-ward-beds'].actions['Death record']]) {
    assert.equal(w.kind, 'missing'); assert.match(w.why, /.+\|.+/);
  }
});

test('pre-theatre checklist: ticks of the ward, and "Not recorded" where nobody recorded', async () => {
  const items = `${M}/preop-assessments`;
  hospital({ ...COMMON, [M]: theCase(), [items]: { items: [] } });
  let d = await theatre('Pre-theatre checklist').load(ctx('theatre'), row);
  assert.match(d.lines.find(([l]) => l.startsWith('Name band'))[1], /^Not recorded\|/);
  assert.match(text(d.lines), /No signed consent recorded/);
  hospital({ ...COMMON, [M]: theCase({ wardPreparation: [{ nameBand: true, consentSigned: true, siteMarked: true, allergiesWritten: true, jewelleryRemoved: true, vitalsTaken: true, lastFoodAt: '2026-12-23T18:00:00Z', lastDrinkAt: '2026-12-23T20:00:00Z', recordedBy: S2, recordedAt: '2026-12-24T07:00:00Z' }] }),
    [items]: { items: [{ asaClass: 2, emergency: true, airway: 'Easy', plannedAnaesthesia: 'SPINAL', bloodReserved: false, resultsSeen: true, recordedBy: S1 }] } });
  d = await theatre('Pre-theatre checklist').load(ctx('theatre', 'fr'), row);
  assert.match(d.lines.find(([l]) => l.startsWith('Name band'))[1], /^Yes/);
  assert.match(text(d.lines), /Nurse Two/); assert.match(text(d.lines), /ASA 2E · Rachianesthésie/);
});
const RECORD = { [`${M}/operative-notes`]: { items: [] }, [`${M}/medications`]: { items: [] }, [`${M}/times`]: { current: null, history: [] } };
test('operation record: corrected entries are left out, an unsigned record says so', async () => {
  hospital({ ...COMMON, ...RECORD,
    [M]: theCase({ phaseStatus: { SIGN_IN: 'OK', TIME_OUT: 'INCOMPLETE', SIGN_OUT: 'INCOMPLETE' }, checklist: [{ phase: 'SIGN_IN', itemCode: 'ID', result: 'CONFIRMED', note: null, recordedBy: S2, recordedAt: '2026-12-24T08:02:00Z' }],
      anaesthesia: [{ entryId: 'a', entryKind: 'NOTE', value: 'Pulse 800', observedAt: '2026-12-24T08:10:00Z' }, { entryId: 'b', entryKind: 'NOTE', value: 'Pulse 80', observedAt: '2026-12-24T08:10:00Z', correctsEntryId: 'a' }] }),
    [`${M}/operative-notes`]: { items: [{ noteId: 'n2', correctsId: 'n1', procedureDone: 'Second text', findings: 'F', bloodLossMl: 50, postOpOrders: 'Rest', countedAtClosing: true, recordedBy: S1, recordedAt: '2026-12-24T09:00:00Z', signedAt: null }, { noteId: 'n1', procedureDone: 'First text' }] },
    [`${M}/medications`]: { items: [{ entryId: 'm1', name: 'Wrong drug' }, { entryId: 'm2', correctsId: 'm1', name: 'Ketamine', dose: '50 mg', route: 'IV', givenAt: '2026-12-24T08:12:00Z', givenBy: S1 }] },
    [`${M}/times`]: { current: { incision: '2026-12-24T08:20:00Z' }, history: [] } });
  for (const page of ['w-theatre-list', 'w-anaesthesia-records']) {
    const d = await theatre('Operation and anaesthesia record', page).load(ctx('theatre'), row), all = text(d);
    assert.match(all, /Second text/); assert.doesNotMatch(all, /First text|Pulse 800|Wrong drug/); assert.match(all, /Pulse 80/); assert.match(all, /Ketamine · 50 mg · IV · Surgeon One/);
    assert.match(all, /Not signed yet/); assert.match(d.lines[0][1], /^Yes/); assert.match(d.lines.find(([l]) => l.startsWith('Time out'))[1], /^Not complete/);
  }
});
test('operation record: a part that cannot be read stops the paper', async () => {
  hospital({ ...COMMON, ...RECORD, [M]: theCase(), [`${M}/medications`]: [503, {}] });
  await assert.rejects(theatre('Operation and anaesthesia record').load(ctx('theatre'), row), (e) => e.status === 503);
});
test('consent form: a revoked consent is not shown as signed', async () => {
  const proof = { proofId: 'p', externalRef: 'F', issuerRef: 'I', validFrom: '2026-12-20T08:00:00Z', validUntil: null, givenBy: 'NEXT_OF_KIN', givenByName: 'Kin Person', givenByRelationship: 'Sister' };
  hospital({ ...COMMON, [M]: theCase({ consentProofs: [{ ...proof, revokedAt: '2026-12-21T08:00:00Z' }] }) });
  assert.match(text(await theatre('Consent form').load(ctx('theatre'), row)), /No signed consent recorded/);
  hospital({ ...COMMON, [M]: theCase({ consentProofs: [{ ...proof, revokedAt: null }] }) });
  assert.match(text(await theatre('Consent form').load(ctx('theatre'), row)), /Signed consent recorded.*Kin Person · Sister/);
});

test('resuscitation record of a waiting casualty: read when printed; none recorded is said', async () => {
  const w = SCREENS['w-waiting-casualties'].rowActions['Resuscitation record'], path = `GET clinical/triage/emergency/files/${C}/resuscitation`, r = { id: C, title: 'Test Person', raw: { caseId: C, patientId: P } };
  hospital({ ...COMMON, [path]: { record: null } });
  await assert.rejects(w.load(ctx('emergency', 'fr'), r), /Aucune réanimation/);
  hospital({ ...COMMON, [path]: { record: { caseId: C, patientId: P, episodeId: R, running: true, startedAt: '2026-12-24T08:00:00Z', leaderStaffId: S1, endedAt: null, result: null, earlierEpisodes: 0, entries: [{ at: '2026-12-24T08:01:00Z', by: S2, note: 'CPR' }] } } });
  const d = await w.load(ctx('emergency'), r);
  assert.deepEqual(d.lines.map((l) => l.slice(1)), [['CPR', 'Nurse Two']]); assert.match(text(d.facts), /Surgeon One/);
});
test('incident report: this incident only, never one when none is declared', async () => {
  const w = SCREENS['w-er-mass'].actions['Print incident report'], B = 'GET operations/operations/M29/emergency-status';
  hospital({ ...COMMON, [B]: { level: 'NORMAL', version: 1, canDeclare: true } });
  await assert.rejects(w.load(ctx('emergency'), null), /No incident is declared/);
  const now = { level: 'MASS_CASUALTY', kind: 'ROAD_TRAFFIC', incident: 'Road crash', version: 9, canDeclare: true, changedAt: '2026-12-24T09:00:00Z', expectedCasualties: 6 };
  const change = (level, reason, recordedAt) => ({ level, reason, recordedAt, actorId: S1, version: 1 });
  const routes = { ...COMMON, [B]: now, [`${B}/history`]: { changes: [change('MASS_CASUALTY', 'Six hurt', '2026-12-24T09:00:00Z'), change('ALERT', 'Crash', '2026-12-24T08:30:00Z'), change('NORMAL', 'Over', '2026-12-01T08:00:00Z'), change('ALERT', 'Old fire', '2026-11-30T08:00:00Z')] } };
  hospital({ ...routes, 'GET operations/operations/M29/casualties': { casualties: [{ triageTag: 'IMMEDIATE', disposition: 'THEATRE' }, { triageTag: 'IMMEDIATE', disposition: 'IN_DEPARTMENT' }] } });
  const d = await w.load(ctx('emergency'), null), of = (l) => d.lines.find(([x]) => x.startsWith(`${l}|`))?.[1];
  assert.equal(of('What'), 'Road crash'); assert.match(of('Declared'), /24\/12\/2026.*Surgeon One/); assert.equal(of('Reason'), 'Six hurt'); assert.equal(of('Casualties recorded'), '2'); assert.match(of('By priority'), /Immediate \(red\): 2/);
  assert.doesNotMatch(text(d), /Old fire/);
  hospital({ ...routes, 'GET operations/operations/M29/casualties': [403, {}] });
  assert.match(text(await w.load(ctx('emergency'), null)), /Your job cannot read them/);
});

const HAND = `operations/operations/M14/cases/${C}/handover`;
/** As the form does: only the fields travel, never what `initial` noted beside them. */
const clean = (f, v) => Object.fromEntries(f.fields.map((x, i) => [i, !x.when || x.when(v) ? (v[i] ?? '').trim() : '']));
const typed = { 0: 'SURG', 1: `${S2}~Nurse Two`, 2: 'Awake', 3: 'No allergy', 4: 'Bleeding', 5: 'Rest', 6: '' };
test('send to the ward: only from recovery, with the right to hand over', () => {
  const f = theatre('Send to the ward|Transférer en salle', 'w-anaesthesia-records');
  assert.deepEqual(f.needs, ['m14:handover']);
  assert.equal(f.when(row), true); assert.equal(f.when({ ...row, raw: { ...row.raw, state: 'IN_PROCEDURE' } }), false);
});
test('send to the ward: colleagues on duty by name; the same send twice says the same thing', async () => {
  const f = theatre('Send to the ward|Transférer en salle', 'w-anaesthesia-records'), RC = 'GET operations/operations/M14/handovers/receivers';
  hospital({ ...COMMON, [RC]: [] });
  await assert.rejects(f.fields[1].options(ctx('theatre'), row), /on duty/);
  let n = 0;
  const calls = hospital({ ...COMMON, [M]: theCase(), [RC]: [{ receiverId: S2, shiftUntil: '2026-12-24T18:00:00Z' }], [`POST ${HAND}`]: () => (n++ ? { requestId: R, state: 'RECOVERY', version: 5 } : 'no answer') });
  const [o] = await f.fields[1].options(ctx('theatre'), row);
  assert.equal(o.value, typed[1]); assert.match(o.label, /Nurse Two/);
  assert.deepEqual(await f.fields[0].options(ctx('theatre', 'fr'), row), [{ value: 'SURG', label: 'Chirurgie' }]);
  const values = { ...(await f.initial(ctx('theatre'), row)), ...typed };
  assert.deepEqual(f.check(values, ctx('theatre'), row), []);
  await assert.rejects(f.submit({ values: clean(f, values), row, key: KEY, ctx: ctx('theatre') }), (e) => e.status === 0);
  assert.equal((await f.submit({ values: clean(f, values), row, key: KEY, ctx: ctx('theatre') })).kind, 'sent');
  const posts = calls.filter((c) => c.method === 'POST');
  assert.deepEqual(posts[0].body, posts[1].body);
  assert.deepEqual(posts[0].body, { commandId: KEY, expectedVersion: 5, receiverId: S2, receiverName: 'Nurse Two', destinationCode: 'SURG', situation: 'Awake', background: 'No allergy', assessment: 'Bleeding', recommendation: 'Rest' });
});
test('send to the ward: a second colleague needs a reason; a low recovery score is explained', async () => {
  const f = theatre('Send to the ward|Transférer en salle', 'w-anaesthesia-records');
  const calls = hospital({ ...COMMON, [M]: theCase({ handoverRequest: { requestId: R } }), [`POST ${HAND}`]: [422, { error: 'm14_recovery_score_too_low' }] });
  const values = { ...(await f.initial(ctx('theatre'), row)), ...typed };
  assert.equal(f.fields[6].when(values), true);
  assert.equal(f.check(values, ctx('theatre'), row).length, 1);
  await assert.rejects(f.submit({ values: clean(f, { ...values, 6: 'Went off duty' }), row, key: P, ctx: ctx('theatre') }), /score/i);
  const b = calls.find((c) => c.method === 'POST').body;
  assert.equal(b.previousRequestId, R); assert.equal(b.reassignReason, 'Went off duty');
});
test('send to the ward: the phone restarted after a lost answer: the handover already there is not sent again', async () => {
  const f = theatre('Send to the ward|Transférer en salle', 'w-anaesthesia-records');
  const calls = hospital({ ...COMMON, [M]: theCase({ handoverRequest: { requestId: R, receiverId: S2, situation: 'Awake', background: 'No allergy', assessment: 'Bleeding', recommendation: 'Rest' } }) });
  assert.equal((await f.submit({ values: clean(f, typed), row, key: R, ctx: ctx('theatre') })).kind, 'sent');
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
});
