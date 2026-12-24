/** Contract checks of agent 3 (23 December): what the phone sends against what the nursing, triage and ward services accept. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, hospital, KEY } from './bench.mjs';

const flow = await app('src/triage/triageFlow.ts');
const g5 = await app('src/triage/api.ts');
const CASE = 'POST clinical/triage/patients/p/cases/c/commands';
const names = (steps) => steps.map((s) => s.action);
const temp = { action: 'OBSERVATION_RECORD', observation: { id: 'o1', code: 'BODY_TEMPERATURE', value: '37', unit: '°C', takenAt: '2026-12-23T08:00:00Z' } };

test('RC-P6: an emergency ticked once the assessment has begun is raised to the doctor, with its reason', () => {
  const steps = flow.emergencySteps('ASSESSING', false, 'Heavy bleeding');
  assert.deepEqual(steps, [{ action: 'ESCALATION_RAISED', rationale: 'Heavy bleeding' }]);
});
test('RC-P6: an emergency at first look is raised too, before anything that may be refused', () => {
  const all = [...flow.emergencySteps('ARRIVED', false, 'Convulsions'), ...flow.openingSteps('ARRIVED', true, 'Convulsions')];
  assert.deepEqual(names(all), ['ESCALATION_RAISED', 'FIRST_LOOK', 'QUEUE_ENQUEUE', 'QUEUE_CALL', 'ASSESSMENT_BEGIN']);
});
test('RC-P6: an emergency already raised is not raised again, nor on a case that is over', () => {
  assert.deepEqual(flow.emergencySteps('ASSESSING', true, 'x'), []);
  for (const s of ['CLOSED', 'HANDED_OVER']) assert.deepEqual(flow.emergencySteps(s, false, 'x'), []);
});
test('RC-P6: after a lost answer the same alert goes out, and once recorded it is not sent again', async () => {
  const ids = new Map();
  let n = 0;
  const calls = hospital({ [CASE]: () => (++n === 1 ? 'no answer' : { revision: 6, replay: true }) });
  const go = () => flow.runSteps({ patientId: 'p', caseId: 'c', revision: 5 }, [...flow.emergencySteps('ASSESSING', false, 'Bleeding'), temp], ids);
  await assert.rejects(go());
  assert.equal(flow.alertRecorded(ids), false);
  await go();
  assert.equal(flow.alertRecorded(ids), true);
  await go();
  const alerts = calls.filter((c) => c.body.action === 'ESCALATION_RAISED');
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].body.commandId, alerts[1].body.commandId);
});
test('RC-P6: the list says whether an emergency is already raised', async () => {
  hospital({ 'GET clinical/triage/facility-queue': (c) => ({ items: c.query.view === 'FACILITY_QUEUE' ? [{ patientId: 'p', caseId: 'c', stage: 'ASSESSING', revision: 3, arrivedAt: '2026-12-23T08:00:00Z', manualEscalation: true }] : [] }) });
  assert.equal((await g5.getItem('p|c')).escalated, true);
});
test('a signed case is not begun again: a repeat triage only adds its readings', () => {
  for (const s of ['ASSESSING', 'ASSESSED', 'PRIORITIZED', 'ASSIGNED']) assert.deepEqual(flow.openingSteps(s, false, ''), []);
});
test('RC-P7: an emergency without a reading may be saved; nothing at all may not', () => {
  assert.equal(flow.somethingToSave(0, true), true);
  assert.equal(flow.somethingToSave(1, false), true);
  assert.equal(flow.somethingToSave(0, false), false);
});
test('RC-P8: danger signs on a patient on file open the emergency in that file, not in a new one', async () => {
  const calls = hospital({ 'POST clinical/triage/emergency-intake': (c) => ({ patientId: c.body.patientId, caseId: c.body.caseId, identityStatus: 'ON_FILE', stage: 'ARRIVED', revision: 1, replay: false }) });
  const r = await flow.knownEmergency('patient-1', KEY);
  await flow.knownEmergency('patient-1', KEY);
  assert.deepEqual(calls[0].body, { commandId: KEY, arrivalMode: 'WALK_IN', patientId: 'patient-1', caseId: KEY });
  assert.deepEqual(calls[1].body, calls[0].body);
  assert.equal(calls[0].key, KEY);
  assert.equal(r.patientId, 'patient-1');
});

// ---------------------------------------------------------------- the drawn nurse and ward pages

const { SCREENS } = await app('src/drawn/wire/ward.ts');
const common = await app('src/drawn/wire/ward/common.ts');
const nurse = await app('src/drawn/wire/ward/nurse.ts');
const wardWords = await app('src/ward/i18n.ts');
const theatreWords = await app('src/theatre/i18n.ts');
const { ApiError } = await app('src/api/client.ts');
const me = { desk: 'nurse', lang: 'en', userId: 'me' };
const caseService = (stage, escalated, answer) => hospital({
  'GET clinical/triage/patients/p/cases/c/assessment': { stage, revision: 4, observations: [] },
  'GET clinical/triage/facility-queue': { items: [{ patientId: 'p', caseId: 'c', stage, revision: 4, manualEscalation: escalated }] },
  [CASE]: answer ?? (({ body }) => ({ revision: body.expectedRevision + 1 })),
});
const sentBy = (calls) => calls.filter((c) => c.method === 'POST').map((c) => c.body.action);
const danger = { look: { signs: true, what: 'Convulsions' }, readings: [] };

test('RC-P6 on the drawn vital signs page: danger signs reach the doctor at any stage, once', async () => {
  const at = async (stage, escalated) => { const calls = caseService(stage, escalated); await common.assess(me, { patientId: 'p', caseId: 'c' }, KEY, danger); return sentBy(calls); };
  assert.deepEqual(await at('ASSESSING', false), ['ESCALATION_RAISED']);
  assert.deepEqual(await at('ASSESSING', true), []);
  assert.deepEqual(await at('CALLED', false), ['ESCALATION_RAISED', 'FIRST_LOOK', 'ASSESSMENT_BEGIN']);
});
test('a card number is looked up as such; a service that does not know it does not stop the search', async () => {
  assert.deepEqual(nurse.searchBodies('SPH-0000123')[0], { patientNumber: 'SPH-0000123' });
  assert.deepEqual(nurse.searchBodies('Ngo Bassa'), [{ legalName: 'Ngo Bassa' }]);
  const calls = hospital({ 'POST clinical/clinical/patients/search': ({ body }) => (body.patientNumber ? [400, { code: 'invalid_request' }] : { items: [] }) });
  await SCREENS['nurse:search'].list.search.load(me, 'SPH-0000123');
  assert.deepEqual(calls.map((c) => Object.keys(c.body)[0]), ['patientNumber', 'fileNumber']);
});
test('an unpaid sample says to go to the cashier, not that someone changed the record', async () => {
  hospital({ 'POST clinical/clinical/lab/x': [409, { code: 'payment_required' }] });
  await assert.rejects(common.post(me, 'clinical/lab/x', {}, KEY), (e) => e.status === 409 && /cashier/.test(e.message));
});
test('a dose past its time, or given a new one, is said in both languages', () => {
  for (const code of ['dose_too_late', 'dose_replaced', 'handover_needs_shift', 'withheld_by_hr'])
    for (const t of [wardWords.en, wardWords.fr]) assert.equal(wardWords.wardError(t, new ApiError(409, '', { code })), t.codes[code]);
  assert.equal(wardWords.en.status.REPLACED && wardWords.fr.status.REPLACED, 'Nouvelle heure donnée');
  for (const t of [theatreWords.en, theatreWords.fr]) assert.ok(t.codes.payment_required);
});

// ---------------------------------------------------------------- second round

test('an emergency ticked after the signature still goes out as an alert; only a finished triage refuses it', () => {
  for (const s of ['ASSESSED', 'PRIORITIZED', 'ASSIGNED']) {
    assert.equal(flow.canStillRaise(s), true);
    assert.deepEqual(names([...flow.emergencySteps(s, false, 'Bleeding'), ...flow.openingSteps(s, true, 'Bleeding')]), ['ESCALATION_RAISED']);
  }
  for (const s of ['HANDED_OVER', 'closed']) assert.equal(flow.canStillRaise(s), false);
});
test('on the drawn page a danger sign on a finished triage is refused in words and nothing is sent', async () => {
  for (const [lang, word] of [['en', /NOT saved.*Call the doctor/], ['fr', /NON enregistré.*Appelez le médecin/]]) {
    const calls = caseService('HANDED_OVER', false);
    await assert.rejects(common.assess({ ...me, lang }, { patientId: 'p', caseId: 'c' }, KEY, danger), (e) => word.test(e.message));
    assert.deepEqual(sentBy(calls), []);
  }
});
test('the danger signs ticked at the door go on the new case, and a refusal is not called saved', async () => {
  const ref = { patientId: 'p', caseId: 'c', revision: 1 };
  const calls = hospital({ [CASE]: () => ({ revision: 2, replay: false }) });
  assert.equal(await flow.recordDangerSigns(ref, ['Convulsions', 'Heavy bleeding'], 'en', new Map()), true);
  const { commandId, ...body } = calls[0].body;
  assert.ok(commandId);
  assert.deepEqual(body, { expectedRevision: 1, action: 'ARRIVAL_REASON', text: 'Danger signs seen on arrival: Convulsions, Heavy bleeding' });
  hospital({ [CASE]: [403, { code: 'permission_denied' }] });
  assert.equal(await flow.recordDangerSigns(ref, ['Convulsions'], 'fr', new Map()), false);
});
test('a patient held for payment is not said to be moved to the room', async () => {
  const move = SCREENS['nurse:w-room-balance'].rowActions['Move a patient here'];
  const go = (answer) => { hospital({ 'POST clinical/triage/consultation-queue': answer }); return move.submit({ values: ['p~c~'], row: { id: 'room' }, key: KEY, ctx: me }); };
  assert.match(JSON.stringify(await go({ entryId: null, state: 'AWAITING_PAYMENT', revision: 0 })), /Not in this room.*the payment.*le paiement/);
  assert.match(JSON.stringify(await go({ entryId: 'e', state: 'WAITING', revision: 1 })), /is moved to this room/);
});
test('the triage list shows the patient number, else 8 characters, from one names request', async () => {
  const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002';
  const item = (patientId, caseId) => ({ patientId, caseId, stage: 'ARRIVED', revision: 1, emergency: true, arrivedAt: '2026-12-23T08:00:00Z' });
  const calls = hospital({
    'GET clinical/triage/facility-queue': { items: [item(A, 'c1'), item(B, 'c2')] },
    'GET clinical/clinical/patients/names': { items: [{ patientId: A, legalName: 'Ngo Bassa', patientNumber: 'PPH-0000012' }, { patientId: B, legalName: 'Eto Paul' }] },
  });
  const list = await SCREENS['w-waiting-casualties'].list.load(me);
  const number = (id) => list.find((r) => r.raw.patientId === id).facts.find((f) => /Record number/.test(f[0]))[1];
  assert.equal(number(A), 'PPH-0000012');
  assert.equal(number(B), 'BBBBBBBB');
  assert.equal(calls.filter((c) => c.path.includes('patients/names')).length, 1);
});
