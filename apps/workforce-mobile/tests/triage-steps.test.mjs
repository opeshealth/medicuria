/** The triage steps in order, also after a lost answer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, hospital } from './bench.mjs';

const { openingSteps, runSteps, needsFirstLook } = await app('src/triage/triageFlow.ts');
const actions = (stage) => openingSteps(stage, false, '').map((s) => s.action);

test('an arrival is looked at, queued and called before the assessment begins', () => {
  assert.deepEqual(actions('ARRIVED'), ['FIRST_LOOK', 'QUEUE_ENQUEUE', 'QUEUE_CALL', 'ASSESSMENT_BEGIN']);
  assert.deepEqual(actions('waiting'), ['FIRST_LOOK', 'QUEUE_CALL', 'ASSESSMENT_BEGIN']);
  assert.deepEqual(actions('CALLED'), ['FIRST_LOOK', 'ASSESSMENT_BEGIN']);
  assert.deepEqual(actions('ASSESSING'), []);
  assert.deepEqual(['ARRIVED', 'ASSESSING'].map(needsFirstLook), [true, false]);
});
test('the queue step carries the station, and each step the revision the last one returned', async () => {
  let rev = 1;
  const calls = hospital({ 'POST clinical/triage/patients/p/cases/c/commands': () => ({ revision: ++rev, replay: false }) });
  await runSteps({ patientId: 'p', caseId: 'c', revision: 1 }, openingSteps('ARRIVED', false, '', 'st-1'), new Map());
  assert.equal(calls[1].body.reference, 'st-1');
  assert.deepEqual(calls.map((c) => c.body.expectedRevision), [1, 2, 3, 4]);
});

const CASE = 'POST clinical/triage/patients/p/cases/c/commands';
const at = (revision) => ({ patientId: 'p', caseId: 'c', revision });
const temp = { action: 'OBSERVATION_RECORD', observation: { id: 'o1', code: 'BODY_TEMPERATURE', value: '37', unit: '°C', takenAt: '2026-12-23T08:00:00Z' } };
const pulse = { action: 'OBSERVATION_RECORD', observation: { id: 'o2', code: 'HEART_RATE', value: '80', unit: '/min', takenAt: '2026-12-23T08:00:00Z' } };
const { refusal } = await app('src/triage/triageFlow.ts');
const g5 = await app('src/triage/api.ts');
const { ApiError } = await app('src/api/client.ts');

test('after a lost answer the same command goes out: same id, same revision, even if the case was read again', async () => {
  const ids = new Map();
  let first = true;
  const calls = hospital({ [CASE]: () => { if (first) { first = false; return 'no answer'; } return { revision: 6, replay: true }; } });
  await assert.rejects(runSteps(at(5), [temp], ids));
  assert.equal(await runSteps(at(9), [temp], ids), 9);
  assert.equal(calls[1].body.commandId, calls[0].body.commandId);
  assert.equal(calls[1].body.expectedRevision, 5);
});
test('a refused command is a new command next time, and signs already recorded are not sent again', async () => {
  const ids = new Map();
  let n = 0;
  const calls = hospital({ [CASE]: () => (++n === 2 ? [409, { code: 'stale_revision' }] : { revision: 10 + n, replay: false }) });
  await assert.rejects(runSteps(at(1), [temp, pulse], ids), (e) => e.name === 'PartialSave');
  await runSteps(at(20), [temp, pulse], ids);
  assert.deepEqual(calls.map((c) => c.body.observation.code), ['BODY_TEMPERATURE', 'HEART_RATE', 'HEART_RATE']);
  assert.notEqual(calls[2].body.commandId, calls[1].body.commandId);
  assert.equal(calls[2].body.expectedRevision, 20);
});
test('triage refusals are plain words in both languages, never a code', () => {
  for (const code of ['first_look_required', 'payment_not_cleared', 'service_unavailable', 'something_new']) for (const lang of ['en', 'fr']) {
    const words = refusal(new ApiError(code === 'service_unavailable' ? 503 : 409, 'Request failed (409)', { code }), lang);
    assert.ok(!/_|Request failed|not enabled/.test(words), `${code} ${lang}: ${words}`);
  }
  assert.match(refusal(new ApiError(409, '', { code: 'first_look_required' }), 'fr'), /premier regard/i);
  assert.notEqual(refusal(new ApiError(404, 'x', { code: 'not_found' }), 'en'), refusal(new ApiError(404, 'x', { code: 'not_found' }), 'fr'));
});
test('the vital-signs list is the patients still to be seen; an emergency shows, a missing priority is not "normal"', async () => {
  const row = (caseId, more) => ({ patientId: `p${caseId}`, caseId, stage: 'WAITING', revision: 1, arrivedAt: '2026-12-23T08:00:00Z', priorityCode: null, emergency: false, firstLook: null, visitReason: null, ...more });
  const calls = hospital({
    'GET clinical/triage/facility-queue': (c) => ({ items: c.query.view === 'FACILITY_QUEUE' ? [row('1'), row('2', { emergency: true }), row('3', { firstLook: 'EMERGENCY' }), row('4', { priorityCode: 'ORANGE', visitReason: 'Fever' })] : [] }),
    'GET clinical/clinical/patients/names': { items: [{ patientId: 'p1', legalName: 'Ama Mensah', administrativeSex: 'FEMALE' }] },
  });
  const list = await g5.getWorklist();
  assert.equal(calls[0].query.view, 'FACILITY_QUEUE');
  assert.deepEqual(list.map((w) => w.priority), [null, 'emergency', 'emergency', 'very_urgent']);
  assert.equal(list[3].chief_complaint, 'Fever');
  assert.equal(list[0].patient_name, 'Ama Mensah');
  assert.match(list[1].patient_name, /^Arrived /);
});
test('the preview never shows green while signs are missing', () => {
  assert.equal(g5.tewsShown(g5.localTews({})).colour, null);
  assert.equal(g5.tewsShown(g5.localTews({ temp: 37 })).complete, false);
  assert.equal(g5.tewsShown(g5.localTews({ spo2: 85 })).colour, 'red');
  const all = g5.tewsShown(g5.localTews({ temp: 37, pulse: 80, rr: 12, bp_sys: 120, mobility: 'walking', avpu: 'alert', trauma: false }));
  assert.deepEqual([all.colour, all.complete], ['green', true]);
});
test('a figure is a whole figure: letters or two commas are refused, a comma is a decimal', async () => {
  const { num } = await app('src/triage/ui.tsx');
  assert.deepEqual(['37,5', ' 80 ', '12abc', '37.5.2', '', '.', '-3'].map(num), [37.5, 80, undefined, undefined, undefined, undefined, undefined]);
});
test('emergency refusals of the operations service are plain words in both languages', async () => {
  const { emergencyRefusal } = await app('src/emergency/api.ts');
  for (const code of ['no_active_incident', 'incident_closed', 'stale_version', 'idempotency_collision', 'invalid_casualty', 'something_new']) {
    const [en, fr] = ['en', 'fr'].map((l) => emergencyRefusal(new ApiError(409, 'Request failed (409)', { error: code }), l));
    assert.ok(!/_|Request failed/.test(en + fr), en);
    assert.notEqual(en, fr);
  }
});
test('a half-finished correction is finished on the retry, never started a second time', async () => {
  const { correctReading } = await app('src/vitalsFix/api.ts');
  const V = 'clinical/clinical/patients/p/encounters/e';
  let rev = 1, n = 0;
  const calls = hospital({ [`GET ${V}/summary`]: () => ({ revision: rev }), [`POST ${V}/commands`]: () => (++n === 2 ? 'no answer' : { revision: ++rev }) });
  const prior = { id: 'r1', code: 'BODY_TEMPERATURE', unit: '°C', value: '39', measuredAt: '2026-12-23T08:00:00Z' };
  const go = () => correctReading('p', 'e', prior, '37', 'typing error', prior.measuredAt);
  await assert.rejects(go());
  await go();
  const sent = calls.filter((c) => c.method === 'POST').map((c) => c.body);
  assert.deepEqual(sent.map((b) => b.operation.split('.')[1]), ['capture_correction', 'add_metadata', 'add_metadata', 'attach_source', 'request_verification']);
  assert.equal(new Set(sent.map((b) => b.inputs.observationId)).size, 1);
  assert.equal(sent[1].commandId, sent[2].commandId);
});
test('oxygen readings are among the signs that can be read and corrected', async () => {
  const { VITAL_CODES } = await app('src/vitalsFix/api.ts');
  assert.ok(VITAL_CODES.includes('SPO2_ROOM_AIR') && VITAL_CODES.includes('SPO2_ON_OXYGEN'));
});
test('a triage refusal is never a raw code or a technical message, in either language', async () => {
  const { refusal } = await app('src/triage/triageFlow.ts'), { ApiError } = await app('src/api/client.ts');
  for (const lang of ['en', 'fr']) {
    for (const code of ['already_arrived', 'point_required', 'case_closed', 'second_person_required', 'made_up']) assert.doesNotMatch(refusal(new ApiError(409, 'Request failed (409)', { code }), lang), /_|Request failed/, code);
    assert.doesNotMatch(refusal(new TypeError('undefined is not a function'), lang), /undefined/);
  }
  assert.match(refusal(new ApiError(409, 'Request failed (409)', { code: 'point_required' }), 'en'), /point/i);
});
test('an alert the service does not take from a nurse holds nothing back: the rest is saved, and the refusal is still reported', async () => {
  const { emergencySteps } = await app('src/triage/triageFlow.ts'), sent = [];
  globalThis.fetch = async (_u, init) => { const b = JSON.parse(init.body); sent.push(b.action); const no = b.action === 'ESCALATION_RAISED'; return { ok: !no, status: no ? 404 : 200, text: async () => JSON.stringify(no ? { code: 'not_found' } : { revision: b.expectedRevision + 1 }) }; };
  await assert.rejects(runSteps({ patientId: 'p', caseId: 'c', revision: 1 }, [...emergencySteps('CALLED', false, 'Pale'), ...openingSteps('CALLED', true, 'Pale')], new Map()), (e) => e.name === 'AlertRefused');
  assert.deepEqual(sent, ['ESCALATION_RAISED', 'FIRST_LOOK', 'ASSESSMENT_BEGIN']);
});
