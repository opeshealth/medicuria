/** The nurse, ward, emergency and theatre pages: what they read, what they send, and what happens when the hospital says no. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/ward.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const { stepKey } = await app('src/drawn/wire/util.ts');
const P = '11111111-1111-4111-8111-111111111111', C = '22222222-2222-4222-8222-222222222222', E = '33333333-3333-4333-8333-333333333333', X = '44444444-4444-4444-8444-444444444444';
const KEY2 = '9c5b94b1-35ad-49bb-b118-8e8fc24abf80';
const names = { items: [{ patientId: P, legalName: 'Test Person', dateOfBirth: '1990-01-01', administrativeSex: 'female' }] };
const NAMES = { 'GET clinical/clinical/patients/names': names };
const posts = (calls) => calls.filter((c) => c.method === 'POST');
const send = (form, values, row, key = KEY, desk = 'nurse') => form.submit({ values, row, key, ctx: ctx(desk) });
const is = (status) => (e) => e.status === status;

test('every page, button and choice of this group fits the drawing', () => {
  const en = (s) => s.split('|')[0];
  for (const [k, w] of Object.entries(SCREENS)) {
    const pages = Object.entries(SPEC.screens).filter(([id]) => id === k || (!k.includes(':') && id.endsWith(`:${k}`))).map(([, s]) => s);
    assert.ok(pages.length, k);
    assert.ok(w.list?.empty?.includes('|'), `${k}: words for an empty list`);
    for (const [of, map] of [['buttons', w.actions], ['rowButtons', w.rowActions]]) for (const [label, a] of Object.entries(map ?? {})) {
      assert.ok(label.includes('|') || pages.some((s) => s[of].some((b) => en(b.label) === label)), `${k}: ${label}`);
      for (const f of a.fields ?? []) if (/^sex/i.test(f.l)) assert.deepEqual(f.o.map(en).sort(), ['Female', 'Male']);
    }
  }
  const drawn = ['nurse:search', 'nurse:walkin', 'vitals', 'nurse:flags', 'nurse:w-room-balance', 'w-doctor-s-orders', 'w-awaiting-my-witness', 'ward_nurse:px-nr', 'w-samples', 'w-vitals-due', 'w-medication-round', 'w-ward-beds',
    'w-waiting-casualties', 'w-resuscitation', 'w-triage-queue', 'w-er-patients', 'w-er-observation', 'w-er-mass', 'w-theatre-list', 'w-sterilisation', 'w-anaesthesia-records', 'w-th-booking', 'w-th-sets'];
  for (const s of drawn) assert.ok(SCREENS[s], s);
});

// ---------------------------------------------------------------- vital signs at triage

const triage = (stage, o = {}) => ({ patientId: P, caseId: C, stage, revision: 4, station: null, arrivedAt: '2026-12-23T08:00:00Z', emergency: false, safetyHold: false, manualEscalation: false, firstLook: null, priorityCode: null, visitReason: 'Fever', ...o });
const V = `clinical/triage/patients/${P}/cases/${C}`;
const vitals = { 0: '38,5', 1: '120', 2: '80', 3: '90', 4: '18', 5: '97', 7: 'Oxygen', 8: 'Alert', 11: 'No emergency signs' };
/** A triage service that keeps what it is sent, and refuses a stale revision as the real one does. */
function triageService(stage, { failAt, how, ...row } = {}) {
  const s = { stage, revision: 4, observations: [], n: 0 };
  const routes = {
    ...NAMES, 'GET clinical/triage/facility-queue': () => ({ items: [triage(s.stage, { revision: s.revision, ...row })] }),
    [`GET ${V}/assessment`]: () => ({ caseId: C, patientId: P, stage: s.stage, revision: s.revision, narrative: s.narrative ?? null, priorityCode: s.priority ?? null, observations: s.observations }),
    [`POST ${V}/commands`]: ({ body: b }) => {
      s.n++;
      if (s.n === failAt && how !== 'lost') return how;
      if (b.expectedRevision !== s.revision) return [412, { code: 'stale_revision' }];
      s.revision++;
      if (b.action === 'QUEUE_ENQUEUE') s.stage = 'WAITING'; if (b.action === 'QUEUE_CALL') s.stage = 'CALLED'; if (b.action === 'ASSESSMENT_BEGIN') s.stage = 'ASSESSING';
      if (b.action === 'ASSESSMENT_ATTEST') s.stage = 'ASSESSED'; if (b.action === 'CLINICIAN_PRIORITY_SET') { s.stage = 'PRIORITIZED'; s.priority = b.text; }
      if (b.action === 'ASSESSMENT_NARRATIVE') s.narrative = b.text;
      if (b.action === 'OBSERVATION_RECORD') s.observations.push(b.observation);
      return s.n === failAt ? 'no answer' : { revision: s.revision, replay: false };
    },
  };
  return { s, routes };
}
const vitalsRow = (stage, o) => ({ id: C, title: 'Test Person', raw: triage(stage, o) });

test('vital signs: the list shows who is waiting, by name', async () => {
  hospital({ ...NAMES, 'GET clinical/triage/facility-queue': { items: [triage('WAITING'), triage('ASSIGNED', { caseId: X })] } });
  const rows = await SCREENS.vitals.list.load(ctx('nurse'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, 'Test Person');
  assert.match(rows[0].sub, /Fever/);
});
test('vital signs: opens the assessment, then sends one reading at a time', async () => {
  const { s, routes } = triageService('ARRIVED');
  const calls = hospital(routes);
  await send(SCREENS.vitals.rowActions['Save readings'], vitals, vitalsRow('ARRIVED'));
  const sent = posts(calls);
  assert.deepEqual(sent.slice(0, 4).map((c) => c.body.action), ['FIRST_LOOK', 'QUEUE_ENQUEUE', 'QUEUE_CALL', 'ASSESSMENT_BEGIN']);
  assert.deepEqual(s.observations.map((o) => [o.code, o.value, o.unit]), [['BODY_TEMPERATURE', '38.5', '°C'], ['BP_SYSTOLIC', '120', 'mmHg'], ['BP_DIASTOLIC', '80', 'mmHg'], ['HEART_RATE', '90', '/min'], ['RESPIRATORY_RATE', '18', '/min'], ['SPO2_ON_OXYGEN', '97', '%'], ['AVPU', 'A', 'AVPU']]);
  for (const c of sent) assert.equal(c.key, c.body.commandId);
  assert.ok(!JSON.stringify(sent).includes('NEWS'), 'no score is sent');
});
test('vital signs: a lost answer, then the same entry again: nothing is recorded twice', async () => {
  const { s, routes } = triageService('ASSESSING', { failAt: 3, how: 'lost', firstLook: 'NO_EMERGENCY_SIGNS' });
  hospital(routes);
  const form = SCREENS.vitals.rowActions['Save readings'], row = vitalsRow('ASSESSING');
  await assert.rejects(send(form, vitals, row), is(0));
  await send(form, vitals, row);
  assert.equal(s.observations.length, 7);
  assert.equal(new Set(s.observations.map((o) => o.id)).size, 7);
});
test('vital signs: refused half way, the corrected entry sends only the rest', async () => {
  const { s, routes } = triageService('ASSESSING', { failAt: 3, how: [422, { code: 'invalid_request' }], firstLook: 'NO_EMERGENCY_SIGNS' });
  hospital(routes);
  const form = SCREENS.vitals.rowActions['Save readings'], row = vitalsRow('ASSESSING');
  await assert.rejects(send(form, vitals, row), (e) => e.status === 422 && /2 reading\(s\) are saved/.test(e.message));
  await send(form, { ...vitals, 2: '82' }, row, KEY2);
  assert.deepEqual(s.observations.map((o) => o.code).sort(), ['AVPU', 'BODY_TEMPERATURE', 'BP_DIASTOLIC', 'BP_SYSTOLIC', 'HEART_RATE', 'RESPIRATORY_RATE', 'SPO2_ON_OXYGEN']);
});
test('vital signs: new confusion is never turned into "alert"', async () => {
  const { s, routes } = triageService('ASSESSING', { firstLook: 'NO_EMERGENCY_SIGNS' });
  hospital(routes);
  await send(SCREENS.vitals.rowActions['Save readings'], { ...vitals, 8: 'New confusion' }, vitalsRow('ASSESSING'));
  assert.ok(!s.observations.some((o) => o.code === 'AVPU'));
  assert.match(s.narrative, /New confusion/);
});
test('vital signs: impossible numbers are caught before sending', () => {
  assert.ok(SCREENS.vitals.rowActions['Save readings'].check({ ...vitals, 0: '385' }, ctx('nurse'), null).length);
  assert.ok(SCREENS.vitals.rowActions['Save readings'].check({ ...vitals, 2: '130' }, ctx('nurse'), null).length);
  assert.deepEqual(SCREENS.vitals.rowActions['Save readings'].check(vitals, ctx('nurse'), null), []);
});
test('emergency "Assess now": readings, signature, then the hospital’s own category', async () => {
  const { s, routes } = triageService('CALLED', { emergency: true });
  const calls = hospital({ ...routes, 'GET clinical/triage/acuity-policy': { active: { labels: [{ code: 'RED', rank: 1, labelEn: 'Red', labelFr: 'Rouge' }] } } });
  const form = SCREENS['w-waiting-casualties'].rowActions['Assess now'];
  assert.deepEqual(await form.fields[0].options(ctx('emergency', 'fr'), null), [{ value: 'RED', label: 'Rouge' }]);
  await send(form, { 0: 'RED', 1: '90', 2: '130', 3: '30', 4: '88', 5: 'Room air', 6: 'Voice', 7: 'yes' }, vitalsRow('CALLED', { emergency: true }), KEY, 'emergency');
  const acts = posts(calls).map((c) => c.body.action);
  assert.equal(acts[0], 'ASSESSMENT_BEGIN');
  assert.deepEqual(acts.slice(-2), ['ASSESSMENT_ATTEST', 'CLINICIAN_PRIORITY_SET']);
  assert.equal(s.priority, 'RED');
});

// ---------------------------------------------------------------- red flags, search, rooms

test('red flag: acknowledged, then closed only when the danger is over', async () => {
  const row = vitalsRow('ASSESSING', { manualEscalation: true }), form = SCREENS['nurse:flags'].rowActions.Acknowledge;
  let calls = hospital({ [`POST ${V}/commands`]: ({ body }) => ({ revision: body.expectedRevision + 1 }) });
  await send(form, { 0: '88 %', 1: 'Oxygen given', 2: 'No' }, row);
  assert.deepEqual(posts(calls).map((c) => c.body.action), ['ESCALATION_ACKNOWLEDGED']);
  calls = hospital({ [`POST ${V}/commands`]: ({ body }) => ({ revision: body.expectedRevision + 1 }) });
  await send(form, { 0: '88 %', 1: 'Oxygen given', 2: 'Yes' }, row);
  assert.deepEqual(posts(calls).map((c) => [c.body.action, c.body.expectedRevision, c.key]), [['ESCALATION_ACKNOWLEDGED', 4, KEY], ['ESCALATION_RESOLVED', 5, stepKey(KEY, 1)]]);
  assert.equal(posts(calls)[1].body.rationale, '88 % · Oxygen given');
  hospital({ [`POST ${V}/commands`]: [403, {}] });
  await assert.rejects(send(form, { 0: 'x', 1: 'y', 2: 'Yes' }, row), is(403));
});
test('tell the doctor: patient and words, once', async () => {
  const calls = hospital({ 'POST clinical/clinical/nursing/doctor-reports': [201, { reportId: X }] });
  await send(SCREENS['w-vitals-due'].actions['Tell the doctor'], { 0: `${P}~${E}`, 1: 'Very pale' }, null, KEY, 'ward_nurse');
  assert.deepEqual(posts(calls)[0].body, { commandId: KEY, patientId: P, kind: 'WARD_CONCERN', encounterId: E, note: 'Very pale' });
  assert.equal(posts(calls)[0].key, KEY);
});
test('search: a date, a phone or a name each ask their own question', async () => {
  const calls = hospital({ ...NAMES, 'POST clinical/clinical/patients/search': { items: [{ patientId: P, identityStatus: 'VERIFIED', revision: 1 }] } });
  const go = (t) => SCREENS['nurse:search'].list.search.load(ctx('nurse'), t);
  assert.equal((await go('Test Person'))[0].title, 'Test Person');
  await go('01/01/1990'); await go('677 00 00 00'); await go('1a2b3c4d');
  assert.deepEqual(posts(calls).map((c) => c.body), [{ legalName: 'Test Person' }, { dateOfBirth: '1990-01-01' }, { phone: '677 00 00 00' }, { recordPrefix: '1a2b3c4d' }]);
});
test('room balance: one call moves the live ticket', async () => {
  const calls = hospital({ 'POST clinical/triage/consultation-queue': { moved: true } });
  await send(SCREENS['nurse:w-room-balance'].rowActions['Move a patient here'], { 0: `${P}~${C}~` }, { id: X, title: 'Room 2' });
  assert.deepEqual(posts(calls).map((c) => c.body), [{ patientId: P, source: 'TRIAGE', pointId: X, triageCaseId: C }]);
  hospital({ 'POST clinical/triage/consultation-queue': [409, { code: 'in_consultation' }] });
  await assert.rejects(send(SCREENS['nurse:w-room-balance'].rowActions['Move a patient here'], { 0: `${P}~${C}~` }, { id: X, title: 'Room 2' }), is(409));
});

// ---------------------------------------------------------------- ward

const W = '55555555-5555-4555-8555-555555555555', B = '66666666-6666-4666-8666-666666666666';
const WARDS = { ...NAMES, 'GET clinical/clinical/wards/occupancy': { wards: [{ wardId: W, ward: 'MED', name: 'Medicine', free: 1, occupied: 1 }] },
  [`GET clinical/clinical/wards/${W}/beds`]: { beds: [{ bedId: B, bed: '4', status: 'IN_SERVICE', assignmentId: X, encounterId: E, patientId: P, assignedAt: '2026-12-22T08:00:00Z' }, { bedId: X, bed: '5', status: 'IN_SERVICE', assignmentId: null, encounterId: null, patientId: null, assignedAt: null }] } };
const bedRow = { id: E, title: 'Test Person', raw: { patientId: P, encounterId: E } };
const VISIT = `clinical/clinical/patients/${P}/encounters/${E}`;
function visitService({ failAt, how } = {}) {
  const s = { revision: 7, obs: [], n: 0 };
  return { s, routes: {
    [`GET ${VISIT}/summary`]: () => ({ revision: s.revision, stage: 'ACTIVE' }),
    [`GET ${VISIT}/observations`]: ({ query }) => ({ observations: s.obs.filter((o) => o.code === query.code) }),
    [`POST ${VISIT}/commands`]: ({ body: b }) => {
      s.n++;
      if (s.n === failAt && how !== 'lost') return how;
      if (b.expectedRevision !== s.revision) return [409, { code: 'stale_revision' }];
      const o = s.obs.find((x) => x.id === b.inputs.observationId);
      if (/capture/.test(b.operation)) { if (o) return [409, {}]; s.obs.push({ id: b.inputs.observationId, code: b.inputs.code, value: b.inputs.value, unit: b.inputs.unit, status: 'CAPTURED', sourceType: null }); }
      else if (/attach/.test(b.operation)) o.sourceType = b.inputs.source; else o.status = 'VERIFICATION_REQUESTED';
      s.revision++;
      return s.n === failAt ? 'no answer' : { revision: s.revision };
    } } };
}
test('ward readings: captured, sourced and sent to be checked, without any score', async () => {
  const { s, routes } = visitService(), calls = hospital(routes), form = SCREENS['w-vitals-due'].actions['Record readings'];
  await send(form, { 0: `${P}~${E}`, 1: '37', 3: '120/80', 8: 'New confusion' }, null, KEY, 'ward_nurse');
  assert.deepEqual(s.obs.map((o) => [o.code, o.value, o.sourceType, o.status]), [['BODY_TEMPERATURE', '37', 'MANUAL_ENTRY', 'VERIFICATION_REQUESTED'], ['BP_SYSTOLIC', '120', 'MANUAL_ENTRY', 'VERIFICATION_REQUESTED'], ['BP_DIASTOLIC', '80', 'MANUAL_ENTRY', 'VERIFICATION_REQUESTED'], ['CONSCIOUSNESS_AVPU', 'C', 'MANUAL_ENTRY', 'VERIFICATION_REQUESTED']]);
  assert.equal(posts(calls).length, 12);
  assert.ok(form.check({}, ctx('ward_nurse'), null).length, 'an empty form is not sent');
  assert.ok(form.check({ 3: '80/120' }, ctx('ward_nurse'), null).length);
});
for (const [how, key, status] of [['lost', KEY, 0], [[409, {}], KEY2, 422]]) test(`ward readings: ${how === 'lost' ? 'answer lost' : 'refused'} between two steps, the second send finishes it`, async () => {
  const { s, routes } = visitService({ failAt: 5, how });
  hospital(routes);
  const form = SCREENS['w-vitals-due'].actions['Record readings'], v = { 0: `${P}~${E}`, 1: '37', 2: '80' };
  await assert.rejects(send(form, v, null), is(status));
  await send(form, v, null, key);
  assert.equal(s.obs.length, 2);
  assert.ok(s.obs.every((o) => o.status === 'VERIFICATION_REQUESTED'));
});
test('medicine round: each dose stands under the tab of its route, and a cream under All only', async () => {
  const dose = (n, route) => ({ doseId: `d${n}`, patientId: P, encounterId: E, medicationDisplay: `M${n}`, doseValue: '1', unit: { system: '', code: 'mg' }, route: route && { system: '', code: route }, scheduledAt: '2026-12-23T07:00:00Z', overdue: false });
  hospital({ ...WARDS, 'GET clinical/clinical/medication-administration-worklist': { items: ['IV', 'im', 'PO', 'TOPICAL', null].map((r, i) => dose(i, r)), total: 5, overdue: 0, truncated: false } });
  const list = await SCREENS['w-medication-round'].list.load(ctx('ward_nurse'));
  assert.deepEqual(list.map((r) => r.tags), [['Drips'], ['Injections'], ['Pills'], [], []]);
});

test('vital signs due: overdue first, only patients with a check due', async () => {
  hospital({ ...WARDS, 'GET clinical/clinical/nursing/ward-checks': { items: [{ encounterId: E, wardChecks: { checks: [{ kind: 'VITALS', source: 'DOCTOR', dueAt: '2020-01-01T00:00:00Z', reason: null }] }, code: null }] } });
  const [r] = await SCREENS['w-vitals-due'].list.load(ctx('ward_nurse'));
  assert.deepEqual([r.title, r.tags], ['Test Person', ['Overdue']]);
  assert.match(r.sub, /Medicine · bed 4/);
});
test('nursing round: doses and checks per bed; a part that cannot be read is never "nothing due"', async () => {
  hospital({ ...WARDS, 'GET clinical/clinical/nursing/ward-checks': [403, {}], 'GET clinical/clinical/medication-administration-worklist': { items: [], total: 0, overdue: 0, truncated: false } });
  const [r] = await SCREENS['ward_nurse:px-nr'].list.load(ctx('ward_nurse'));
  assert.match(r.title, /Bed 4/);
  assert.notEqual(r.status.tone, 'ok');
  const calls = hospital({ [`POST clinical/clinical/nursing/encounters/${E}/ward-check-entries`]: [201, {}] });
  const form = SCREENS['ward_nurse:px-nr'].rowActions['Drip line|Perfusion'], v = { 0: 'Left hand', 1: 'Red', 2: 'Yes', 3: 'Flushed' };
  await send(form, v, bedRow); await send(form, v, bedRow);
  assert.deepEqual(posts(calls)[0].body.answers, { site: 'LEFT_HAND', look: 'RED', running: 'YES', action: 'FLUSHED' });
  assert.deepEqual(posts(calls)[0], posts(calls)[1], 'a repeat is the same in every word');
});
test('medication round: every dose is given at the bedside screen', async () => {
  hospital({ ...WARDS, 'GET clinical/clinical/medication-administration-worklist': { items: [{ doseId: X, patientId: P, orderId: C, medicationDisplay: 'Paracetamol 1 g', scheduledAt: '2026-12-23T08:00:00Z', overdue: true }], total: 1, overdue: 1 } });
  const [r] = await SCREENS['w-medication-round'].list.load(ctx('ward_nurse'));
  for (const b of ['Give dose', 'Give with witness', 'Not given']) assert.equal(SCREENS['w-medication-round'].rowActions[b].href(r, ctx('ward_nurse')), `/(staff)/ward/${E}?patient=${P}`);
});
test('witness: only a dose that was seen, and the refusal is shown', async () => {
  const item = { checkId: X, doseId: C, patientId: P, orderVersion: 1, checkedBy: W, checkedAt: '2026-12-23T08:00:00Z', validUntil: '2026-12-23T08:10:00Z', medicationDisplay: 'Morphine', doseValue: '5', unit: { system: 'u', code: 'mg' }, scheduledAt: null };
  const form = SCREENS['w-awaiting-my-witness'].rowActions['Confirm as witness'];
  assert.ok(form.check({ 0: 'No' }, ctx('ward_nurse'), null).length);
  const calls = hospital({ ...NAMES, 'GET clinical/clinical/medication-witness-requests': { items: [item], total: 1, more: false }, 'POST clinical/clinical/medication-dose-witnesses': { attestationId: X } });
  const [r] = await SCREENS['w-awaiting-my-witness'].list.load(ctx('ward_nurse'));
  assert.match(r.sub, /Morphine · 5 mg/);
  await send(form, { 0: 'Yes' }, r);
  assert.deepEqual([posts(calls)[0].body, posts(calls)[0].key], [{ commandId: KEY, doseId: C, patientId: P, purpose: 'ADMINISTRATION', checkId: X }, KEY]);
  hospital({ 'POST clinical/clinical/medication-dose-witnesses': [409, { code: 'conflict' }] });
  await assert.rejects(send(form, { 0: 'Yes' }, r), is(409));
});
test('doctor’s orders: accepted once, then carried out, each with its own key', async () => {
  const row = { id: X, title: 'Dress the wound', raw: { task: { taskId: X, version: 2, acceptedAt: null } } }, T = `clinical/clinical/nursing/tasks/${X}`;
  const calls = hospital({ [`POST ${T}/accept`]: {}, [`POST ${T}/perform`]: {} });
  await send(SCREENS['w-doctor-s-orders'].rowActions['Mark carried out'], { 0: 'Done, clean' }, row);
  assert.deepEqual(posts(calls).map((c) => [c.path, c.body, c.key]), [[`${T}/accept`, { commandId: KEY, expectedVersion: 2 }, KEY], [`${T}/perform`, { commandId: stepKey(KEY, 1), expectedVersion: 3, note: 'Done, clean' }, stepKey(KEY, 1)]]);
});
test('samples: the list, and collecting with the label read from the tube', async () => {
  const order = (status) => ({ orderId: C, patientId: P, priority: 'ROUTINE', indication: null, status, version: 1, requestedAt: '2026-12-23T07:00:00Z', testCodes: ['FBC'] });
  const S = 'clinical/clinical/lab';
  const calls = hospital({ ...WARDS, [`GET ${S}/orders/status/REQUESTED`]: { orders: [] }, [`GET ${S}/orders/status/ACCEPTED`]: { orders: [order('ACCEPTED')] }, [`GET ${S}/orders/status/RECOLLECT_REQUIRED`]: { orders: [] }, [`GET ${S}/orders/status/COLLECTED`]: { orders: [] },
    [`GET ${S}/config/TEST`]: { versions: [{ testCode: 'FBC', display: 'Full blood count', status: 'ACTIVE' }] }, [`GET ${S}/orders/${C}`]: { ...order('ACCEPTED'), tests: ['FBC'], specimens: [{ specimenId: X, status: 'AWAITING_COLLECTION', version: 3, specimenTypeCode: 'BLOOD' }] }, [`POST ${S}/specimens/${X}/collect`]: { id: X } });
  const [r] = await SCREENS['w-samples'].list.load(ctx('ward_nurse'));
  assert.deepEqual([r.title, r.tags], ['Test Person', ['Requested']]);
  assert.match(r.sub, /Full blood count/);
  const form = SCREENS['w-samples'].rowActions['Collect sample|Prélever'], [o] = await form.fields[0].options(ctx('ward_nurse'), r);
  assert.equal(o.value, `${X}~3`);
  assert.equal(form.check({ 1: 'No', 3: 'LABABCDEFGHJK' }, ctx('ward_nurse'), r).length, 1);
  await send(form, { 0: o.value, 1: 'Yes', 2: 'EDTA', 3: 'labABCDEFGHJK', 4: '08:15', 5: '' }, r);
  const { collectedAt, ...b } = posts(calls)[0].body;
  assert.deepEqual(b, { commandId: KEY, identifiersVerified: ['NAME', 'HOSPITAL_NUMBER'], labelReadback: 'LABABCDEFGHJK', containerCode: 'EDTA', expectedVersion: 3 });
  assert.match(collectedAt, /T07:15:00/);
});
test('wards and beds: a free bed takes a waiting patient', async () => {
  const calls = hospital({ ...WARDS, 'GET clinical/clinical/adt/admission-requests': { items: [{ encounterId: E, patientId: P, state: 'WAITING_FOR_BED', wardAsked: 'Medicine', reason: 'Malaria' }, { encounterId: C, patientId: P, state: 'AWAITING_APPROVAL' }] }, [`POST clinical/clinical/beds/${X}/assignments`]: [201, {}] });
  const rows = await SCREENS['w-ward-beds'].list.load(ctx('doctor')), form = SCREENS['w-ward-beds'].rowActions['Admit to this ward'];
  assert.deepEqual(rows.map((r) => form.when(r)), [false, true]);
  const options = await form.fields[0].options(ctx('doctor'), rows[1]);
  assert.equal(options.length, 2);
  await send(form, { 0: options[0].value }, rows[1]);
  assert.deepEqual(posts(calls)[0].body, { commandId: KEY, encounterId: E, patientId: P });
});

// ---------------------------------------------------------------- emergency

test('arrival: registered once even when the note is refused', async () => {
  const form = SCREENS['w-er-patients'].actions['Register arrival'], v = { 0: '', 1: 'Male', 2: '40', 3: 'Ambulance', 4: 'Road accident' };
  let calls = hospital({ 'POST clinical/triage/emergency-intake': [201, { patientId: P, caseId: C, stage: 'ARRIVED', revision: 1 }], [`POST clinical/triage/emergency/cases/${C}/events`]: [201, {}] });
  await send(form, v, null);
  assert.deepEqual(posts(calls).map((c) => c.body), [{ commandId: KEY, arrivalMode: 'AMBULANCE', language: 'en', birthInformation: 'ESTIMATED_AGE', estimatedAgeYears: 40, sex: 'male' }, { commandId: stepKey(KEY, 1), patientId: P, kind: 'CARE_NOTE', note: 'Road accident' }]);
  hospital({ 'POST clinical/triage/emergency-intake': [201, { patientId: P, caseId: C }], [`POST clinical/triage/emergency/cases/${C}/events`]: [403, {}] });
  assert.match((await send(form, v, null)).message, /not saved/);
  hospital({ 'POST clinical/triage/emergency-intake': 'no answer' });
  await assert.rejects(send(form, v, null), is(0));
  hospital({ 'POST clinical/triage/emergency-intake': [403, {}] });
  await assert.rejects(send(form, v, null), is(403));
});
test('emergency patients: the triage queue and the emergency board make one list', async () => {
  hospital({ ...NAMES, 'GET clinical/triage/facility-queue': { items: [triage('WAITING', { emergency: true }), triage('WAITING', { caseId: E })] }, 'GET clinical/triage/emergency/board': { cases: [{ caseId: X, patientId: P, stage: 'OBSERVATION', observationBed: 'OBS_1', outcome: null, reviewDueAt: '2020-01-01T00:00:00Z' }] } });
  const rows = await SCREENS['w-er-patients'].list.load(ctx('emergency'));
  assert.deepEqual(rows.map((r) => [r.id, r.tags[0]]), [[C, 'To triage'], [X, 'Treatment']]);
  assert.deepEqual((await SCREENS['w-er-observation'].list.load(ctx('emergency'))).map((r) => r.status.tone), ['bad']);
});
test('resuscitation: what was done, then where the patient goes; a repeat does not close it twice', async () => {
  const row = { id: X, title: 'Test Person', raw: { episodeId: X, caseId: C, patientId: P, running: true } }, F = `clinical/triage/emergency/files/${C}/resuscitation`;
  const a = SCREENS['w-resuscitation'].rowActions;
  let running = true, first = true;
  const calls = hospital({ [`POST ${F}/entries`]: [201, {}], [`POST ${F}/end`]: () => { running = false; return [201, {}]; }, 'GET clinical/triage/emergency/resuscitations': () => ({ resuscitations: [{ ...row.raw, running }] }),
    [`POST clinical/triage/emergency/cases/${C}/events`]: () => { if (first) { first = false; return 'no answer'; } return [201, {}]; } });
  await send(a['Record intervention'], { 0: 'Medicine', 1: 'Adrenaline 1 mg', 2: '10:05' }, row);
  assert.deepEqual(posts(calls)[0].body, { commandId: KEY, kind: 'MEDICINE_GIVEN', note: '10:05 · Medicine · Adrenaline 1 mg' });
  await assert.rejects(send(a['Decide where the patient goes'], { 0: 'Theatre', 1: 'Stable' }, row), is(0));
  await send(a['Decide where the patient goes'], { 0: 'Theatre', 1: 'Stable' }, row);
  assert.deepEqual(posts(calls).filter((c) => /end$/.test(c.path)).map((c) => c.body), [{ commandId: KEY, result: 'TRANSFERRED_THEATRE_OR_ICU' }]);
  const ev = posts(calls).filter((c) => /events$/.test(c.path));
  assert.deepEqual(ev[0].body, ev[1].body);
  assert.equal(ev[0].body.code, 'ADMITTED');
});
test('priority: set after the signature, changed with a reason afterwards', async () => {
  const form = SCREENS['w-triage-queue'].rowActions['Set priority'];
  for (const [stage, action] of [['ASSESSED', 'CLINICIAN_PRIORITY_SET'], ['PRIORITIZED', 'CLINICIAN_PRIORITY_REVISED']]) {
    const calls = hospital({ [`POST ${V}/commands`]: { revision: 5 } });
    await send(form, { 0: 'RED', 1: 'Shock' }, vitalsRow(stage));
    assert.deepEqual(posts(calls)[0].body, { commandId: KEY, expectedRevision: 4, action, text: 'RED', rationale: 'Shock' });
  }
});
test('mass casualty: declared on the state just read, and only when confirmed', async () => {
  const form = SCREENS['w-er-mass'].actions['Declare mass casualty'], v = { 0: 'ROAD_TRAFFIC', 1: 'Bus crash', 2: 'Many wounded', 3: '20', 4: 'Yes' };
  assert.ok(form.check({ ...v, 4: 'No' }, ctx('emergency'), null).length);
  const calls = hospital({ 'GET operations/operations/M29/emergency-status': { level: 'NORMAL', version: 3, canDeclare: true }, 'POST operations/operations/M29/emergency-status': { level: 'MASS_CASUALTY', version: 4 } });
  await send(form, v, null).catch((e) => { throw new Error(`${e.message} ${calls.map((c) => c.method + c.path)}`); });
  const { commandId, ...b } = posts(calls)[0].body;
  assert.equal(commandId ?? posts(calls)[0].key, KEY);
  assert.deepEqual(b, { level: 'MASS_CASUALTY', kind: 'ROAD_TRAFFIC', incident: 'Bus crash', expectedCasualties: 20, expectedVersion: 3, reason: 'Many wounded' });
});

// ---------------------------------------------------------------- theatre

const O = 'operations/operations/M14';
test('booking: asked for, then given its time; a refused time never books twice', async () => {
  const form = SCREENS['w-th-booking'].actions['Book a procedure'], v = { 0: P, 1: 'APPENDIX', 2: 'Right', 3: W, 4: '24/12/2099', 5: '09:00', 6: '2 hours', 7: 'OT1', 8: 'Urgent', 9: 'Spinal' };
  const calls = hospital({ [`POST ${O}/cases`]: { caseId: C, state: 'PROPOSED', version: 1 }, [`POST ${O}/cases/${C}/schedule`]: { state: 'BOOKED', version: 2 } });
  await send(form, v, null, KEY, 'theatre');
  assert.deepEqual(posts(calls).map((c) => c.body), [{ commandId: KEY, patientRef: P, procedureCode: 'APPENDIX', laterality: 'RIGHT', priority: 'URGENT', surgeonId: W, resourceNeeds: 'Anaesthesia: Spinal' },
    { commandId: stepKey(KEY, 1), roomCode: 'OT1', scheduledStart: '2099-12-24T08:00:00.000Z', scheduledEnd: '2099-12-24T10:00:00.000Z', expectedVersion: 1 }]);
  for (const status of [409, 503]) {
    hospital({ [`POST ${O}/cases`]: { caseId: C, version: 1 }, [`POST ${O}/cases/${C}/schedule`]: [status, {}] });
    assert.match((await send(form, v, null)).message, /refused/);
  }
  hospital({ [`POST ${O}/cases`]: { caseId: C, version: 1 }, [`POST ${O}/cases/${C}/schedule`]: 'no answer' });
  await assert.rejects(send(form, v, null), is(0));
});
test('instrument sets: the next step only, every piece counted', async () => {
  hospital({ [`GET ${O}/cssd/sets`]: { items: [{ setId: X, code: 'S-1', name: 'Minor set', pieces: 12, state: 'CLEAN', version: 5, reservedCaseId: null }, { setId: C, code: 'S-2', name: 'Other', pieces: 3, state: 'LOADED', version: 1 }] } });
  const form = SCREENS['w-th-sets'].actions['Move a set'], [o, more] = await form.fields[0].options(ctx('theatre'), null);
  assert.equal(more, undefined, 'a loaded set moves with its cycle');
  assert.equal(form.check({ 0: o.value, 1: 'Cleaned' }, ctx('theatre'), null).length, 1);
  assert.equal(form.check({ 0: o.value, 1: 'Packed', 4: '11' }, ctx('theatre'), null).length, 1);
  const calls = hospital({ [`POST ${O}/cssd/sets/${X}/advance`]: { state: 'PACKED', version: 6 } });
  await send(form, { 0: o.value, 1: 'Packed', 4: '12', 5: 'yes' }, null);
  assert.deepEqual(posts(calls)[0].body, { commandId: KEY, to: 'PACKED', countOk: true, piecesCounted: 12, indicatorPlaced: true, expectedVersion: 5 });
});
test('sterilisation: the machine’s readings first, then the decision', async () => {
  const form = SCREENS['w-sterilisation'].rowActions['Record result'], row = (state) => ({ id: X, title: 'Autoclave', raw: { cycleId: X, state } });
  let calls = hospital({ [`POST ${O}/cssd/cycles/${X}/values`]: {} });
  await send(form, { 0: 'Passed', 1: '134', 2: '2,1', 3: '7', 4: '' }, row('RUNNING'));
  assert.deepEqual(posts(calls)[0].body, { commandId: KEY, temperatureC: 134, pressureBar: 2.1, holdingMinutes: 7, indicator: 'PASS' });
  calls = hospital({ [`POST ${O}/cssd/cycles/${X}/release`]: {} });
  await send(form, { 0: 'Failed', 4: 'Indicator did not turn' }, row('CHECK'));
  assert.deepEqual(posts(calls)[0].body, { commandId: KEY, decision: 'FAIL', note: 'Indicator did not turn' });
  hospital({ [`POST ${O}/cssd/cycles/${X}/release`]: [409, { code: 'same_person' }] });
  await assert.rejects(send(form, { 0: 'Passed' }, row('CHECK')), is(409));
});
test('anaesthesia chart: one note with the readings and their time', async () => {
  const calls = hospital({ [`POST ${O}/cases/${C}/anaesthesia`]: {} });
  await send(SCREENS['w-anaesthesia-records'].rowActions['Record observation'], { 0: '110', 1: '70', 2: '80', 3: '99', 4: 'Ephedrine 6 mg', 5: '10:00' }, { id: C, title: 'x' });
  const { observedAt, ...b } = posts(calls)[0].body;
  assert.deepEqual(b, { commandId: KEY, entryKind: 'NOTE', value: 'Pulse 80 /min · BP 110/70 mmHg · SpO₂ 99 % · Ephedrine 6 mg' });
  assert.match(observedAt, /T09:00:00/);
});
test('today’s operations: read by state, so old ones never hide them', async () => {
  const at = new Date().toISOString();
  const calls = hospital({ ...NAMES, [`GET ${O}/cases`]: ({ query }) => (query.state === 'BOOKED' ? [{ caseId: C, patientRef: P, procedureCode: 'APPENDIX', laterality: 'RIGHT', surgeonId: W, priority: 'URGENT', roomCode: 'OT1', scheduledStart: at, scheduledEnd: at, state: 'BOOKED', version: 2, patientDeceased: true }] : []), [`GET ${O}/config`]: [{ kind: 'PROCEDURE', code: 'APPENDIX', labelEn: 'Appendix', labelFr: 'Appendice', status: 'ACTIVE' }, { kind: 'X', code: 'Y', labelEn: '', labelFr: '', status: 'ACTIVE' }, { kind: 'X', code: 'Z', labelEn: '', labelFr: '', status: 'ACTIVE' }], 'GET hr/hr/staff-directory': { items: [] } });
  const [r] = await SCREENS['w-theatre-list'].list.load(ctx('theatre'));
  assert.equal(r.title, 'Test Person');
  assert.match(r.sub, /^Patient deceased · Appendix · Right/);
  assert.ok(calls.filter((c) => c.path === `${O}/cases`).every((c) => c.query.state));
  assert.equal(SCREENS['w-theatre-list'].rowActions['Sign in'].href(r, ctx('theatre')), `/(staff)/theatre/${C}`);
});

// ---------------------------------------------------------------- homes

test('homes: only lines with something to do; a part not allowed is left out; nothing readable is an error', async () => {
  hospital({ 'GET clinical/clinical/medication-witness-requests': [403, {}], 'GET clinical/clinical/medication-administration-worklist': { items: [], total: 3, overdue: 2 }, 'GET clinical/clinical/nursing/my-tasks': { tasks: [] }, 'GET clinical/clinical/lab/orders/status/RECOLLECT_REQUIRED': [403, {}] });
  assert.deepEqual((await HOME.ward_nurse(ctx('ward_nurse'))).map((l) => [l.screen, l.count]), [['w-medication-round', 2]]);
  for (const desk of ['nurse', 'ward_nurse', 'emergency', 'theatre']) { hospital({}); globalThis.fetch = async () => { throw new TypeError('off'); }; await assert.rejects(HOME[desk](ctx(desk)), is(0), desk); }
});

// ---------------------------------------------------------------- the bedside screens (src/ward and its neighbours)

const wardApi = await app('src/ward/api.ts');
const { ApiError } = await app('src/api/client.ts');
const answers = await app('src/ward/answers.ts');
const DOSE = { doseId: X, orderVersion: 2, medication: { system: 's', code: 'AMOX' }, doseValue: '500', unit: { system: 'u', code: 'mg' }, route: { system: 'r', code: 'PO' } };
const CHECK = { checkId: C, orderVersion: 2, safetyRevision: 7, validUntil: '2026-12-26T10:00:00Z', witnessRequired: false };
const later = () => new Promise((r) => setTimeout(r, 15));

test('a dose sent again after a lost reply is the very same command, time included', async () => {
  for (const [path, give] of [
    ['clinical/clinical/medication-administrations', (k) => wardApi.administerDose(P, DOSE, CHECK, {}, k)],
    ['clinical/clinical/medication-dose-outcomes', (k) => wardApi.recordNotGiven(P, DOSE, 'REFUSED', 'PATIENT_REFUSED', undefined, k)],
  ]) {
    let n = 0;
    const calls = hospital({ [`POST ${path}`]: () => (++n === 1 ? 'no answer' : { doseId: X, outcome: 'ok', replay: true }) });
    const key = crypto.randomUUID();
    await assert.rejects(give(key), is(0));
    await later();
    await give(key);
    await later();
    await give(crypto.randomUUID());
    const [a, b, c] = posts(calls);
    assert.deepEqual(a, b);
    assert.notEqual(c.body.occurredAt, a.body.occurredAt);
  }
});

test('a dose not given that must be reported carries who was told and when to look again', async () => {
  const calls = hospital({ 'POST clinical/clinical/medication-dose-outcomes': { doseId: X, outcome: 'HELD', replay: false } });
  await wardApi.recordNotGiven(P, DOSE, 'HELD', 'CLINICAL_HOLD', { told: 'Dr Éyenga, ward 2', reviewAt: '2026-12-26T14:00:00.000Z' }, KEY);
  const { body } = posts(calls)[0];
  assert.match(body.escalationRef, /^[A-Za-z0-9][A-Za-z0-9:/_.-]{5,255}$/);
  assert.equal(body.escalationRef, 'Dr-Eyenga-ward-2');
  assert.equal(body.reviewAt, '2026-12-26T14:00:00.000Z');
  // the hospital's clock (Douala, one hour ahead of UTC); an hour already past means tomorrow
  const now = new Date('2026-12-26T12:00:00Z');
  assert.equal(wardApi.reviewTime('15:00', now), '2026-12-26T14:00:00.000Z');
  assert.equal(wardApi.reviewTime('06:30', now), '2026-12-27T05:30:00.000Z');
  assert.equal(wardApi.reviewTime('soon', now), null);
});

/** An encounter that keeps its commands and answers a repeat only when it is the same command on the same revision, as ClinicalCaseCore does. */
function encounter(how) {
  const s = { revision: 10, seen: new Map(), taken: [], n: 0 };
  const base = `clinical/clinical/patients/${P}/encounters/${E}`;
  const calls = hospital({
    [`GET ${base}/summary`]: () => ({ revision: s.revision }),
    [`POST ${base}/commands`]: ({ body: b }) => {
      const at = how[++s.n], print = JSON.stringify(b);
      if (Array.isArray(at)) return at;
      if (at === 'lost before') return 'no answer';
      const was = s.seen.get(b.commandId);
      if (was) return was.print === print ? { revision: was.revision, replay: true } : [404, { code: 'not_found' }];
      if (b.expectedRevision !== s.revision) return [409, { code: 'state_conflict' }];
      s.seen.set(b.commandId, { print, revision: ++s.revision });
      if (b.inputs.code) s.taken.push(`${b.inputs.code}=${b.inputs.value}`);
      return at === 'lost after' ? 'no answer' : { revision: s.revision, replay: false };
    },
  });
  return { s, calls };
}

test('bedside readings: a lost reply is finished without a double, even when someone else wrote meanwhile', async () => {
  for (const [how, others] of [['lost after', 0], ['lost after', 3], ['lost before', 0], ['lost before', 3]]) {
    const { s } = encounter({ 1: how });
    const draft = wardApi.prepareObservations(P, E, { hr: 80, temp: 37 });
    await assert.rejects(wardApi.sendObservations(draft), is(0));
    s.revision += others;
    await wardApi.sendObservations(wardApi.resumeObservations(draft, { hr: 80, temp: 37 }));
    assert.deepEqual(s.taken, ['HEART_RATE=80', 'BODY_TEMPERATURE=37'], `${how} ${others}`);
    assert.equal(s.seen.size, 6);
  }
});

test('bedside readings: a value corrected after a refusal is the one sent, and the saved one is not written again', async () => {
  const { s } = encounter({ 4: [422, { code: 'invalid_request' }] });
  let draft = wardApi.prepareObservations(P, E, { hr: 80, temp: 370 });
  await assert.rejects(wardApi.sendObservations(draft), is(422));
  draft = wardApi.resumeObservations(draft, { hr: 80, temp: 37 });
  await wardApi.sendObservations(draft);
  assert.deepEqual(s.taken, ['HEART_RATE=80', 'BODY_TEMPERATURE=37']);
});

test('no answer, a broken service and an unknown refusal are said in plain words, in both languages', async () => {
  assert.equal(answers.maybeRecorded(new ApiError(0, 'x')), true);
  assert.equal(answers.maybeRecorded(new ApiError(500, 'x')), true);
  assert.equal(answers.maybeRecorded(new TypeError('x')), true);
  for (const s of [400, 401, 403, 409, 422, 503]) assert.equal(answers.maybeRecorded(new ApiError(s, 'x')), false);
  for (const [file, fn] of [['ward', 'wardError'], ['transfusion', 'txError'], ['bloodBank', 'bbError'], ['theatre', 'theatreError'], ['nutrition', 'nutError']]) {
    const m = await app(`src/${file}/i18n.ts`);
    for (const e of [new ApiError(0, 'Network request failed'), new ApiError(500, 'Request failed (500)'), new ApiError(422, 'some_new_code', { code: 'some_new_code', error: 'some_new_code' })]) {
      const [en, fr] = [m[fn](m.en, e), m[fn](m.fr, e)];
      for (const w of [en, fr]) assert.doesNotMatch(w, /\d|_|Request failed|Network request/, `${file}: ${w}`);
      assert.notEqual(en, fr);
    }
  }
});

test('a patient is shown by name, age and sex; a name that cannot be read is said, never a reference', async () => {
  const { patientLine } = await app('src/ward/i18n.ts');
  const { people } = await app('src/drawn/wire/doctor/common.ts');
  hospital(NAMES);
  const en = ctx('ward_nurse');
  const who = await people([P, C], en);
  assert.match(patientLine(who, P.toUpperCase(), en), /^Test Person · \d+ years · Female$/);
  assert.equal(patientLine(who, C, en), 'Name not read');
  assert.equal(patientLine(null, P, ctx('ward_nurse', 'fr')), 'Nom non lu');
  hospital({ 'GET clinical/clinical/patients/names': [500, {}] });
  assert.equal(patientLine(await people([P], en), P, en), 'Name not read');
});

// ---------------------------------------------------------------- found on the demonstration hospital, December 2026

const E2 = '55555555-5555-4555-8555-555555555555', P2 = '66666666-6666-4666-8666-666666666666', R1 = '77777777-7777-4777-8777-777777777777', R2 = '88888888-8888-4888-8888-888888888888';
const point = (id, name) => ({ pointId: id, nameEn: name, nameFr: name, department: 'OPD', active: true, staff: [] });
const ticket = (o = {}) => ({ entryId: X, patientId: P, pointId: R1, pointNameEn: 'Room 1', pointNameFr: 'Salle 1', state: 'WAITING', triageCaseId: C, encounterId: null, ...o });
/** The service answers a nurse without a room of their own only when the room is named. */
const roomLines = (entries) => ({ 'GET clinical/triage/consultation-points': { points: [point(R1, 'Room 1'), point(R2, 'Room 2')] },
  'GET clinical/triage/consultation-queue': ({ query }) => ({ entries: query.pointId ? entries.filter((e) => e.pointId === query.pointId) : [] }) });

test('checks of several patients: a refused list is asked one visit at a time', async () => {
  const bed = (n, p, e) => ({ bedId: n, bed: n, status: 'IN_SERVICE', assignmentId: n, encounterId: e, patientId: p, assignedAt: '2026-12-23T08:00:00Z' });
  const calls = hospital({ ...NAMES, 'GET clinical/clinical/wards/occupancy': { wards: [{ wardId: X, ward: 'MED', name: 'Medicine' }] }, [`GET clinical/clinical/wards/${X}/beds`]: { beds: [bed('1', P, E), bed('2', P2, E2)] },
    'GET clinical/clinical/nursing/ward-checks': ({ query }) => (query.encounters.includes(',') ? [400, { code: 'invalid_request' }] : { items: [{ encounterId: query.encounters, wardChecks: { checks: [{ kind: 'VITALS', dueAt: null }] } }] }) });
  assert.equal((await SCREENS['w-vitals-due'].list.load(ctx('ward_nurse'))).length, 2);
  assert.equal(calls.filter((c) => c.path.endsWith('ward-checks')).length, 3);
});
test('emergency arrival: a way of arriving the service does not know is sent again as walked in, and written in the note', async () => {
  const calls = hospital({ 'POST clinical/triage/emergency-intake': ({ body }) => (['WALK_IN', 'AMBULANCE', 'REFERRAL'].includes(body.arrivalMode) ? { patientId: P, caseId: C } : [400, { code: 'invalid_request' }]), [`POST clinical/triage/emergency/cases/${C}/events`]: {} });
  await send(SCREENS['w-er-patients'].actions['Register arrival'], { 0: '', 1: '', 2: '', 3: 'Police', 4: 'Road accident' }, null, KEY, 'emergency');
  const [a, b, note] = posts(calls);
  assert.deepEqual([a.body.arrivalMode, b.body.arrivalMode, a.key === b.key], ['POLICE', 'WALK_IN', true]);
  assert.match(note.body.note, /Police.*Road accident/s);
  calls.length = 0;
  await send(SCREENS['w-waiting-casualties'].actions['New casualty'], { 0: '', 1: '', 2: 'Fell' }, null, KEY2, 'emergency');
  assert.equal(posts(calls).at(-1).body.note, 'Fell');
});
test('assess now: who may not give a category still assesses and signs', async () => {
  const { s, routes } = triageService('ASSESSING'), form = SCREENS['w-waiting-casualties'].rowActions['Assess now'], row = vitalsRow('ASSESSING');
  hospital({ ...routes, 'GET clinical/triage/acuity-policy': [403, { code: 'permission_denied' }] });
  const v = await form.initial(ctx('emergency'), row);
  assert.equal(form.fields[0].when(v), false);
  const r = await send(form, { ...v, 0: '', 1: '120', 2: '90', 3: '18', 4: '97', 5: 'Room air', 6: 'Alert', 7: 'yes' }, row, KEY, 'emergency');
  assert.equal(s.stage, 'ASSESSED');
  assert.match(r.message ?? r.text ?? JSON.stringify(r), /doctor/);
});
test('a signed triage stays in the list until the patient is sent to a room', async () => {
  const signed = triage('ASSESSED');
  const routes = (entries) => ({ ...NAMES, ...roomLines(entries), 'GET clinical/triage/facility-queue': ({ query }) => ({ items: query.view === 'AWAITING_PRIORITY' ? [signed] : [] }), 'POST clinical/triage/consultation-queue': { entryId: X, state: 'WAITING', pointId: R1 } });
  let calls = hospital(routes([]));
  for (const [desk, id] of [['nurse', 'vitals'], ['emergency', 'w-triage-queue']]) {
    const rows = await SCREENS[id].list.load(ctx(desk));
    assert.equal(rows.length, 1, id);
    const [, go] = Object.entries(SCREENS[id].rowActions).find(([l]) => l.startsWith('Send to doctor'));
    assert.equal(go.when(rows[0]), true);
    assert.deepEqual((await go.fields[0].options(ctx(desk), rows[0])).map((o) => o.value), [R1, R2]);
    calls.length = 0;
    await send(go, { 0: R1 }, rows[0], KEY, desk);
    assert.deepEqual(posts(calls)[0].body, { patientId: P, source: 'TRIAGE', pointId: R1, triageCaseId: C });
  }
  hospital(routes([ticket()]));
  assert.equal((await SCREENS.vitals.list.load(ctx('nurse'))).length, 0);
});
test('rooms: the line of every room is read by its name', async () => {
  hospital({ ...NAMES, ...roomLines([ticket()]) });
  const page = SCREENS['nurse:w-room-balance'], rows = await page.list.load(ctx('nurse'));
  assert.match(rows[0].status.label, /^1 waiting/);
  assert.equal((await page.rowActions['Move a patient here'].fields[0].options(ctx('nurse'), rows[1])).length, 1);
});
test('find a patient: a job without the search right looks through the last registered patients', async () => {
  hospital({ ...NAMES, 'POST clinical/clinical/patients/search': [403, { code: 'permission_denied' }], 'GET clinical/clinical/patients': { items: [{ patientId: P, legalName: 'Éssai Ngono', phone: '+237 699 00 11 22', dateOfBirth: '1990-01-01' }, { patientId: P2, legalName: 'Other', dateOfBirth: '1980-01-01' }] } });
  const go = async (t) => (await SCREENS['nurse:search'].list.search.load(ctx('nurse'), t)).map((r) => r.id);
  for (const t of ['essai', '699001122', '01/01/1990', P.slice(0, 8)]) assert.deepEqual(await go(t), [P], t);
  await assert.rejects(go('nobody'), /last 100 patients/);
});
test('ask for admission: the visit asks first, then the ward is told which bed is wanted', async () => {
  const base = `clinical/clinical/patients/${P}/encounters/${E}`;
  const calls = hospital({ [`GET ${base}/summary`]: { revision: 3, admissionRequested: false }, [`POST ${base}/commands`]: { revision: 4 }, [`POST clinical/clinical/adt/encounters/${E}/admission-request`]: { revision: 1 } });
  await send(SCREENS['w-ward-beds'].actions['Admit or transfer'], { 0: 'Admit', 1: `${P}~${E}`, 3: X, 5: 'Chest pain' }, null, KEY, 'doctor');
  assert.deepEqual(posts(calls).map((c) => c.body.operation ?? c.body.wardId), ['encounter.request_admission', X]);
});
test('book an operation: a job that may not give the time is told so, and it is asked once', async () => {
  hospital({ 'POST operations/operations/M14/cases': { caseId: C }, [`POST operations/operations/M14/cases/${C}/schedule`]: [403, { code: 'permission_denied' }] });
  const r = await send(SCREENS['w-th-booking'].actions['Book a procedure'], { 0: P, 1: 'X', 2: 'Left', 3: X, 4: '01/01/2030', 5: '09:00', 6: '1 hour', 7: 'R', 8: 'Planned', 9: '' }, null, KEY, 'theatre');
  assert.match(JSON.stringify(r), /theatre team/);
});
test('every page and every working button names the rights it needs', async () => {
  const { mayUse } = await app('src/drawn/access.ts');
  const jobs = JSON.parse((await import('node:fs')).readFileSync(new URL('../src/medicuria/jobRights.generated.json', import.meta.url), 'utf8')), held = (j) => { const r = jobs[j] ?? jobs.jobs?.[j] ?? jobs.rights?.[j]; return Array.isArray(r) ? r : r.rights; };
  for (const [id, s] of Object.entries(SCREENS)) {
    assert.ok(s.needs?.length, id);
    for (const [l, w] of Object.entries({ ...s.actions, ...s.rowActions })) if (w.kind !== 'missing') assert.ok(w.needs?.length, `${id}: ${l}`);
  }
  const may = (job, id, l) => mayUse((l ? { ...SCREENS[id].actions, ...SCREENS[id].rowActions }[l] : SCREENS[id]).needs, held(job));
  // Whoever does the triage sets the priority (22 December 2026); a job without triage:prioritize does not.
  assert.equal(may('jobtriagenurse', 'nurse:flags', 'Acknowledge'), true);
  assert.equal(may('jobwardmanager', 'nurse:flags', 'Acknowledge'), held('jobwardmanager').includes('triage:prioritize'));
  assert.equal(may('jobdoctor', 'nurse:flags', 'Acknowledge'), true);
  assert.equal(may('jobtriagenurse', 'w-triage-queue', 'Set priority'), true);
  assert.equal(may('jobtriagenurse', 'w-waiting-casualties', 'Assess now'), true);
  assert.equal(may('jobwardmanager', 'w-ward-beds', 'Admit to this ward'), true);
  assert.equal(may('jobnurse', 'w-ward-beds', 'Admit to this ward'), false);
  // The ward manager sees which orders are still open before signing a discharge (lab:read, 25 December 2026), and collects nothing.
  assert.equal(may('jobwardmanager', 'w-samples'), true); assert.equal(may('jobwardmanager', 'w-samples', 'Collect sample'), false);
  assert.equal(may('jobanaesthetist', 'w-anaesthesia-records', 'Add a chart note'), true);
});
test('recovery: the score is kept, only while the patient is in recovery', async () => {
  const [, form] = Object.entries(SCREENS['w-anaesthesia-records'].rowActions).find(([l]) => l.startsWith('Recovery score')) ?? [];
  const row = { id: C, title: 'Test Person', raw: { state: 'RECOVERY' } }, calls = hospital({ [`POST operations/operations/M14/cases/${C}/recovery`]: { met: true } });
  assert.deepEqual([form.when(row), form.when({ ...row, raw: { state: 'BOOKED' } })], [true, false]);
  assert.equal(form.check({ 0: '11' }).length, 1);
  await send(form, { 0: '9', 1: 'Yes', 2: 'Awake' }, row, KEY, 'theatre');
  assert.deepEqual(posts(calls)[0].body, { commandId: KEY, criterionCode: 'ALDRETE', met: true, aldreteScore: 9, observation: 'Awake' });
});
test('observation: a patient with a planned review is on the observation page', async () => {
  hospital({ ...NAMES, 'GET clinical/triage/facility-queue': { items: [] }, 'GET clinical/triage/emergency/board': { cases: [{ caseId: C, patientId: P, stage: null, reviewDueAt: '2030-01-01T10:00:00Z' }] } });
  assert.equal((await SCREENS['w-er-observation'].list.load(ctx('emergency'))).length, 1);
});
test('emergency signs: when the service takes no alert from a nurse, the readings are kept and the nurse is told to call', async () => {
  const { s, routes } = triageService('ARRIVED'), take = routes[`POST ${V}/commands`];
  hospital({ ...routes, [`POST ${V}/commands`]: (c) => (c.body.action === 'ESCALATION_RAISED' ? [404, { code: 'not_found' }] : take(c)) });
  const r = await send(SCREENS.vitals.rowActions['Save readings'], { ...vitals, 11: 'Emergency signs', 12: 'Very pale' }, vitalsRow('ARRIVED'));
  assert.ok(s.observations.length >= 6);
  assert.match(JSON.stringify(r), /NO alert went out.*Call the doctor on duty now/);
  await assert.rejects(send(SCREENS['nurse:flags'].actions['Tell the doctor'], { 0: `${P}~${C}~4`, 1: 'Pale' }, null, KEY2), /404|not found|Call/i);
});

// ---------------------------------------------------------------- registered at reception, no triage case yet

const AR = '99999999-9999-4999-8999-999999999999', today = '2026-12-23T09:00:00Z';
const INTAKE = `POST clinical/triage/patients/${P}/cases/${AR}/intake`;
const arrival = (o = {}) => ({ arrivalId: AR, patientId: P, queueNumber: 4, state: 'REGISTERED', admission: 'AWAITING_TRIAGE', queueState: null, awaitingTriage: true, recordedAt: today, bookingReason: 'Cough', ...o });
const front = (arrivals, items = [], more = {}) => ({ ...NAMES, 'GET clinical/triage/consultation-arrivals': { arrivals }, 'GET clinical/triage/facility-queue': ({ query }) => ({ items: query.view === 'FACILITY_QUEUE' ? items : [] }), ...more });
const startOf = (id) => Object.entries(SCREENS[id].rowActions).find(([l]) => l.startsWith('Start triage'))[1];

test('registered at reception: the patient is in the nurse’s lists before anybody opens a triage case', async () => {
  for (const [desk, id] of [['nurse', 'vitals'], ['emergency', 'w-triage-queue']]) {
    hospital(front([arrival()]));
    const rows = await SCREENS[id].list.load(ctx(desk));
    assert.equal(rows.length, 1, id);
    assert.match(rows[0].sub, /Cough/);
    assert.equal(startOf(id).when(rows[0]), true);
    for (const [l, w] of Object.entries(SCREENS[id].rowActions)) if (/^(Vital signs|Send to doctor|Triage again)/.test(l)) assert.equal(w.when(rows[0]), false, l);
    for (const [a, q] of [[[arrival()], [triage('WAITING')]], [[arrival({ awaitingTriage: false })], []], [[arrival({ patientId: null })], []]]) {
      hospital(front(a, q));
      assert.equal((await SCREENS[id].list.load(ctx(desk))).filter((r) => r.raw.arrivalId).length, 0);
    }
    hospital(front([], [triage('WAITING')], { 'GET clinical/triage/consultation-arrivals': [403, {}] }));
    assert.equal((await SCREENS[id].list.load(ctx(desk))).length, 1, 'the queue stays when arrivals may not be read');
  }
  // An old case left open from an earlier visit does not hide today's arrival; an older service without the member is understood.
  hospital(front([arrival({ awaitingTriage: undefined })], [triage('WAITING', { arrivedAt: '2026-12-20T08:00:00Z' })]));
  assert.equal((await SCREENS.vitals.list.load(ctx('nurse'))).filter((r) => r.raw.arrivalId).length, 1);
});
test('registered at reception: the triage case is opened once, under the arrival’s own number, when the nurse starts', async () => {
  hospital(front([arrival()]));
  const [row] = await SCREENS.vitals.list.load(ctx('nurse'));
  let calls = hospital(front([arrival()], [], { [INTAKE]: { caseId: AR } }));
  const r = await send(startOf('vitals'), {}, row);
  assert.deepEqual(posts(calls).map((c) => c.body), [{ commandId: '99999999-9999-8999-8999-999999999999', expectedRevision: 0 }]);
  assert.match(decodeURIComponent(r.open), new RegExp(`vitals/${P}\\|${AR}`));
  // A colleague pressed first: their case is used.
  let n = 0;
  hospital(front([], [], { 'GET clinical/triage/facility-queue': () => ({ items: n++ ? [triage('WAITING', { arrivedAt: today })] : [] }), [INTAKE]: [409, {}] }));
  assert.match(decodeURIComponent((await send(startOf('vitals'), {}, row)).open), new RegExp(C));
  hospital(front([], [], { [INTAKE]: [403, {}] }));
  await assert.rejects(send(startOf('vitals'), {}, row), is(403));
});
test('registered at reception: readings typed at once open the case first', async () => {
  const { s, routes } = triageService('ARRIVED', { caseId: AR, arrivedAt: today });
  let open = false;
  const swap = Object.fromEntries(Object.entries(routes).map(([k, v]) => [k.replace(C, AR), v]));
  const q = swap['GET clinical/triage/facility-queue'];
  hospital({ ...swap, 'GET clinical/triage/facility-queue': (c) => (open ? q(c) : { items: [] }), [INTAKE]: () => { open = true; return { caseId: AR }; } });
  await send(SCREENS.vitals.rowActions['Save readings'], vitals, { id: AR, title: 'Test Person', raw: { arrivalId: AR, patientId: P, caseId: AR, stage: 'ARRIVED', arrivedAt: today } });
  assert.ok(open && s.observations.length >= 6);
});
test('registered at reception: the older triage page lists them too, and opening one starts the triage', async () => {
  const g5 = await app('src/triage/api.ts');
  let open = false;
  const calls = hospital(front([arrival()], [], { 'GET clinical/triage/facility-queue': ({ query }) => ({ items: open && query.view === 'FACILITY_QUEUE' ? [triage('ARRIVED', { arrivedAt: today })] : [] }),
    [INTAKE]: () => { open = true; return [409, {}]; } }));
  const [w] = await g5.getWorklist();
  assert.equal(w.id, `${P}|${AR}`);
  assert.equal(posts(calls).filter((c) => c.path.endsWith('intake')).length, 0, 'looking at the list opens nothing');
  assert.equal((await g5.getItem(w.id)).id, `${P}|${C}`);
  assert.equal((await g5.getItem(w.id)).id, `${P}|${C}`, 'read again after a save');
  await assert.rejects(g5.getItem(`${P}|${X}`), is(404));
});

test('wards and beds: an admission not approved yet is shown, and approved with the bed only by someone who may', async () => {
  const visit = `clinical/clinical/patients/${P}/encounters/${E}`;
  const world = (approve) => hospital({ ...WARDS, [`GET ${visit}/summary`]: { revision: 3, admissionRequested: true, admissionApproved: false }, [`POST ${visit}/commands`]: approve,
    [`POST clinical/clinical/beds/${X}/assignments`]: [201, {}], 'GET clinical/clinical/adt/admission-requests': { items: [{ encounterId: E, patientId: P, state: 'AWAITING_APPROVAL', wardAsked: 'Medicine' }] } });
  const form = SCREENS['w-ward-beds'].rowActions['Admit to this ward'];
  let calls = world({ revision: 4 });
  const row = (await SCREENS['w-ward-beds'].list.load(ctx('doctor')))[1], [option] = await form.fields[0].options(ctx('doctor'), row);
  assert.match(option.label, /not approved yet/);
  await send(form, { 0: option.value }, row);
  assert.deepEqual(posts(calls).map((c) => c.body.operation ?? 'bed'), ['encounter.approve_admission', 'bed']);
  calls = world([403, { code: 'capability_denied' }]);
  await assert.rejects(send(form, { 0: option.value }, row, KEY2), /doctor must approve/);
  assert.equal(posts(calls).length, 1, 'no bed is given');
});

// ---------------------------------------------------------------- found by running every button on the demonstration hospital

test('steriliser cycle: the programmes are read by their code and shown by their name, in both languages', async () => {
  hospital({ [`GET ${O}/cssd/cycles`]: { items: [], programmes: [{ code: 'PREVAC_134', en: 'Prevacuum 134 °C', fr: 'Prévide 134 °C' }, 'GRAVITY_121'] } });
  const f = SCREENS['w-th-sets'].actions['Start a cycle'].fields[1];
  assert.deepEqual(await f.options(ctx('theatre'), null), [{ value: 'PREVAC_134', label: 'Prevacuum 134 °C' }, { value: 'GRAVITY_121', label: '121 °C, gravity' }]);
  assert.equal((await f.options(ctx('theatre', 'fr'), null))[0].label, 'Prévide 134 °C');
});
test('theatre: a refusal and an empty list are said in plain words', async () => {
  hospital({ [`POST ${O}/cssd/cycles/${X}/release`]: [422, { error: 'm14_cssd_second_person_required' }], [`GET ${O}/config`]: [], [`GET ${O}/cssd/sterilisers`]: { items: [] } });
  await assert.rejects(send(SCREENS['w-sterilisation'].rowActions['Record result'], { 0: 'Passed' }, { id: X, title: 'Autoclave', raw: { state: 'CHECK' } }), /Another person/);
  const book = SCREENS['w-th-booking'].actions['Book a procedure'];
  await assert.rejects(book.fields[1].options(ctx('theatre'), null), /No operation is set up/);
  await assert.rejects(book.fields[7].options(ctx('theatre'), null), /No theatre room is set up/);
  await assert.rejects(SCREENS['w-th-sets'].actions['Record a test'].fields[0].options(ctx('theatre'), null), /No steriliser is set up/);
});
test('a patient who has a priority stays in the lists until sent to a room, and can still be sent', async () => {
  const ranked = (standing) => triage('PRIORITIZED', { priorityCode: 'P2', standing });
  const routes = (x) => ({ ...NAMES, ...roomLines([]), 'GET clinical/triage/facility-queue': ({ query }) => ({ items: query.view === 'AWAITING_ASSIGNMENT' ? [x] : [] }) });
  hospital(routes(ranked({ handoff: { outcome: 'NONE' }, ticketState: null })));
  for (const [desk, id] of [['nurse', 'vitals'], ['emergency', 'w-triage-queue']]) {
    const rows = await SCREENS[id].list.load(ctx(desk));
    assert.equal(rows.length, 1, id);
    assert.equal(Object.entries(SCREENS[id].rowActions).find(([l]) => l.startsWith('Send to doctor'))[1].when(rows[0]), true);
  }
  hospital(routes(ranked({ handoff: { outcome: 'CONSULTED' }, ticketState: null })));
  assert.equal((await SCREENS['w-triage-queue'].list.load(ctx('emergency'))).length, 0, 'the doctor has already seen them');
});
test('repeat observations: the patient is put under observation once, so the next review is on the page', async () => {
  let stage = null;
  const EV = `POST clinical/triage/emergency/cases/${C}/events`;
  const calls = hospital({ 'GET clinical/triage/emergency/board': () => ({ cases: [{ caseId: C, patientId: P, stage }] }), [EV]: ({ body }) => { if (body.kind === 'STAGE') stage = body.code; return [201, {}]; } });
  const form = SCREENS['w-er-observation'].actions['Repeat observations'], v = { 0: `${P}~${C}`, 1: '88', 2: '', 3: '', 4: '', 5: 'In 15 minutes' };
  await send(form, v, null, KEY, 'emergency'); await send(form, v, null, KEY, 'emergency');
  assert.deepEqual(posts(calls).map((c) => c.body.kind), ['STAGE', 'OBS_REVIEW', 'OBS_REVIEW']);
  assert.equal(posts(calls)[0].body.code, 'OBSERVATION');
  assert.deepEqual(posts(calls)[1].body, posts(calls)[2].body);
});
test('emergency lists: who has left is no longer waiting', async () => {
  hospital({ ...NAMES, 'GET clinical/triage/facility-queue': ({ query }) => ({ items: query.view === 'FACILITY_QUEUE' ? [triage('ARRIVED', { emergency: true })] : [] }), 'GET clinical/triage/emergency/board': { cases: [{ caseId: C, patientId: P, outcome: 'DISCHARGED' }] } });
  for (const id of ['w-waiting-casualties', 'w-triage-queue']) assert.equal((await SCREENS[id].list.load(ctx('emergency'))).length, 0, id);
});
test('triage again: asked for, started, measured, written and closed, then the new priority; an open request is continued', async () => {
  const form = SCREENS['w-triage-queue'].rowActions['Triage again'], v = { 0: 'P1', 1: 'Worse', 2: '39', 5: '120' };
  for (const pending of [false, true]) {
    let rev = 4;
    const calls = hospital({ [`POST ${V}/commands`]: ({ body }) => { if (pending && body.action === 'REASSESSMENT_REQUESTED') return [409, { code: 'conflict' }]; if (body.expectedRevision !== rev) return [412, { code: 'stale' }]; return { revision: ++rev }; } });
    await send(form, v, vitalsRow('PRIORITIZED', { priorityCode: 'P2' }), KEY, 'emergency');
    assert.deepEqual(posts(calls).map((c) => c.body.action), ['REASSESSMENT_REQUESTED', 'REASSESSMENT_STARTED', 'OBSERVATION_RECORD', 'OBSERVATION_RECORD', 'REASSESSMENT_DOCUMENTED', 'REASSESSMENT_COMPLETED', 'CLINICIAN_PRIORITY_REVISED']);
    assert.match(posts(calls)[4].body.text, /Worse/);
  }
  const calls = hospital({ [`POST ${V}/commands`]: { revision: 5 } });
  await send(form, { 0: 'P2', 1: 'Looked again' }, vitalsRow('PRIORITIZED', { priorityCode: 'P2' }), KEY, 'emergency');
  assert.deepEqual(posts(calls).map((c) => c.body.action), ['REASSESSMENT_REQUESTED', 'REASSESSMENT_STARTED', 'REASSESSMENT_DOCUMENTED', 'REASSESSMENT_COMPLETED'], 'the same priority is kept');
});
test('emergency signs: the same entry sent again after a lost answer still says that no alert went out, and is not an error', async () => {
  const { s, routes } = triageService('ARRIVED'), take = routes[`POST ${V}/commands`];
  hospital({ ...routes, [`POST ${V}/commands`]: (c) => (c.body.action === 'ESCALATION_RAISED' ? [404, { code: 'not_found' }] : take(c)) });
  const v = { ...vitals, 11: 'Emergency signs', 12: 'Very pale' };
  await send(SCREENS.vitals.rowActions['Save readings'], v, vitalsRow('ARRIVED'));
  const n = s.observations.length;
  assert.match((await send(SCREENS.vitals.rowActions['Save readings'], v, vitalsRow('ARRIVED'))).message, /NO alert went out/);
  assert.equal(s.observations.length, n);
});
test('samples and orders: a step someone else already did is said as such, not as an order to stop', async () => {
  const order = { id: X, title: 'Awa', raw: { orderId: X, status: 'REQUESTED', version: 1 } }, task = { id: X, title: 'Dress the wound', raw: { task: { taskId: X, version: 7, acceptedAt: null } } };
  const v = Object.keys(SCREENS).find((k) => /(^|:)px-nr$/.test(k));
  hospital({ [`POST clinical/clinical/lab/orders/${X}/accept`]: [409, { code: 'order_state' }], [`POST clinical/clinical/nursing/tasks/${X}/accept`]: [409, { code: 'task_state' }], [`POST clinical/clinical/nursing/encounters/${E}/ward-check-entries`]: [409, { code: 'encounter_not_in_bed' }] });
  const label = Object.keys(SCREENS['w-samples'].rowActions).find((k) => k.startsWith('Prepare'));
  await assert.rejects(send(SCREENS['w-samples'].rowActions[label], {}, order, KEY, 'ward_nurse'), /already moved on/);
  await assert.rejects(send(SCREENS['w-doctor-s-orders'].rowActions['Acknowledge order'], { 0: 'Yes' }, task, KEY, 'ward_nurse'), /already moved on/);
  await assert.rejects(send(Object.entries(SCREENS[v].rowActions).find(([k]) => k.startsWith('Drip'))[1], { 0: 'Left hand', 1: 'Healthy', 2: 'Yes', 3: 'Nothing' }, { id: E, title: 'Awa', raw: { patientId: P, encounterId: E } }, KEY, 'ward_nurse'), /no longer in a bed/);
});

// ---------------------------------------------------------------- the medicine service writes a code as "list | code"

const DOSE_TEXT = { doseId: X, patientId: P, encounterId: E, orderId: C, medicationDisplay: 'Morphine', doseValue: '5', unit: 'ucum | mg', route: 'route | IV', scheduledAt: '2026-12-23T08:00:00Z', overdue: false, witnessRequired: true };
const WL = 'GET clinical/clinical/medication-administration-worklist';

test('a dose read from the service goes back to it with the medicine, unit and route it asks for', async () => {
  const calls = hospital({
    [`GET clinical/clinical/patients/${P}/medication-administration-record`]: { patientId: P, doses: [{ doseId: X, orderId: C, orderVersion: 2, orderStatus: 'ACTIVE', medication: 'form | MORPH-5', medicationDisplay: 'Morphine', doseValue: '5', unit: 'ucum | mg', route: 'route | IV', status: 'DUE', late: false, record: null }], safety: {} },
    'POST clinical/clinical/medication-dose-checks': CHECK,
  });
  const [d] = (await wardApi.getMar(P)).doses;
  await wardApi.checkDose(P, d, 'WRISTBAND', { scanRef: 'abc' }, KEY);
  const { medication, unit, route } = posts(calls)[0].body;
  assert.deepEqual({ medication, unit, route }, { medication: { system: 'form', code: 'MORPH-5' }, unit: { system: 'ucum', code: 'mg' }, route: { system: 'route', code: 'IV' } });
});
test('medication round: the dose with its unit, the route in words, and the witness button only when a witness is needed', async () => {
  hospital({ ...WARDS, [WL]: { items: [DOSE_TEXT, { ...DOSE_TEXT, doseId: C, witnessRequired: false }], total: 2, overdue: 0, truncated: false } });
  const page = SCREENS['w-medication-round'], [a, b] = await page.list.load(ctx('ward_nurse', 'fr'));
  assert.match(a.sub, /Morphine · 5 mg · par voie intraveineuse/);
  const shown = (r) => ['Give dose', 'Give with witness', 'Not given'].filter((k) => page.rowActions[k].when?.(r) ?? true);
  assert.deepEqual(shown(a), ['Give with witness', 'Not given']);
  assert.deepEqual(shown(b), ['Give dose', 'Not given']);
  assert.deepEqual(shown({ raw: {} }), ['Give dose', 'Give with witness', 'Not given']);
});
test('nursing round: a dose beyond the first hundred is never "nothing due"', async () => {
  const other = Array.from({ length: 100 }, (_, i) => ({ ...DOSE_TEXT, doseId: `d${i}`, patientId: C }));
  hospital({ ...WARDS, 'GET clinical/clinical/nursing/ward-checks': { items: [{ encounterId: E, wardChecks: { checks: [] } }] },
    [WL]: ({ query }) => ({ items: query.page === '1' ? [{ ...DOSE_TEXT, overdue: true }] : other, total: 101, overdue: 1, truncated: false }) });
  const [r] = await SCREENS['ward_nurse:px-nr'].list.load(ctx('ward_nurse'));
  assert.match(r.status.label, /^Late/);
  assert.equal((await SCREENS['w-medication-round'].list.load(ctx('ward_nurse'))).length, 101);
});
test('witness: the unit and route are shown, and a dose the service cannot describe is said so', async () => {
  const item = { checkId: X, doseId: C, patientId: P, orderVersion: 1, checkedBy: W, checkedAt: '2026-12-23T08:00:00Z', validUntil: '2026-12-23T08:10:00Z', medicationDisplay: 'Morphine', doseValue: '5', unit: 'ucum | mg', route: 'route | IV', scheduledAt: null, orderDescribed: true, scanUnavailableReason: 'WRISTBAND_UNREADABLE' };
  hospital({ ...WARDS, 'GET clinical/clinical/medication-witness-requests': { items: [item, { ...item, checkId: C, medicationDisplay: null, doseValue: null, unit: null, route: null, orderDescribed: false }], total: 2, more: false } });
  const [a, b] = await SCREENS['w-awaiting-my-witness'].list.load(ctx('ward_nurse'));
  assert.match(a.sub, /Morphine · 5 mg · into a vein/);
  assert.ok(a.facts.some(([l, v]) => /^No scan/.test(l) && v === 'Wristband unreadable'));
  assert.ok(!a.facts.some(([l, v]) => /^Attention/.test(l) && v));
  assert.ok(b.facts.some(([l, v]) => /^Attention/.test(l) && /check it on the chart/.test(v)));
});
test('samples: every drawn tab filters, and the nurse can compare the record number', async () => {
  const { buttonsOf } = await app('src/drawn/buttons.ts');
  const page = buttonsOf('ward_nurse', 'w-samples', SPEC.screens['ward_nurse:w-samples'], 'page');
  assert.deepEqual(page.filter((b) => b.target.kind === 'filter').map((b) => b.key), ['All', 'Requested', 'Collect again', 'Sent']);
  const again = page.find((b) => b.key === 'Collect sample again');
  assert.equal(again.target.kind, 'form');
  assert.deepEqual(again.target.wire.needs, ['lab:specimen']);
  const S = 'clinical/clinical/lab', o = { orderId: C, patientId: P, status: 'ACCEPTED', version: 1, requestedAt: '2026-12-23T07:00:00Z', testCodes: ['FBC'] };
  hospital({ ...NAMES, [`GET ${S}/orders/${C}`]: { ...o, tests: ['FBC'], specimens: [{ specimenId: X, status: 'AWAITING_COLLECTION', version: 3 }] } });
  const [opt] = await SCREENS['w-samples'].actions['Collect sample'].fields[0].options(ctx('ward_nurse'), { id: C, title: '', raw: o });
  assert.match(opt.label, /Test Person · 11111111/);
});

test('triage: somebody who arrived another day is shown with the date, somebody of today with the hour', async () => {
  const at = (arrivedAt, caseId) => ({ caseId, patientId: P, stage: 'WAITING', arrivedAt });
  hospital(NAMES);
  const { caseRows } = await app('src/drawn/wire/ward/nurse.ts');
  const [old, now] = await caseRows([at('2026-01-05T08:20:00Z', C), at(new Date().toISOString(), X)], ctx('nurse', 'fr'));
  assert.match(old.sub, /arrivé le 05\/01\/2026/);
  assert.match(now.sub, /arrivé à \d\d:\d\d/);
});
test('rooms: the department is said in the language of the page; a name of the hospital’s own stays', async () => {
  const room = (pointId, department) => ({ pointId, code: 'R', nameEn: 'Room', nameFr: 'Salle', department, active: true, revision: 1, mine: false, staff: [] });
  const lines = roomLines([]), key = Object.keys(lines).find((k) => /points/.test(k));
  hospital({ ...NAMES, ...lines, [key]: { ...(Array.isArray(lines[key]) ? {} : lines[key]), points: [room(R1, 'Outpatients'), room(R2, 'Pavillon Est')], items: [room(R1, 'Outpatients'), room(R2, 'Pavillon Est')] } });
  const load = async (l) => (await SCREENS['nurse:w-room-balance'].list.load(ctx('nurse', l))).map((r) => r.sub);
  assert.deepEqual(await load('fr'), ['Consultations externes', 'Pavillon Est']);
  assert.deepEqual(await load('en'), ['Outpatients', 'Pavillon Est']);
});
test('walk-in: one button for one screen', async () => {
  const { buttonsOf } = await app('src/drawn/buttons.ts');
  const to = buttonsOf('nurse', 'walkin', SPEC.screens['nurse:walkin'], 'page').filter((b) => b.target.kind === 'open').map((b) => b.target.wire.href(null, ctx('nurse')));
  assert.deepEqual(to, ['/(staff)/walk-in']);
});

test('transfusion page: the number is read from the bag again before the start, and the product is said in words', async () => {
  const { readFileSync } = await import('node:fs'), src = (f) => readFileSync(new URL(`../app/(staff)/${f}.tsx`, import.meta.url), 'utf8');
  const page = src('transfusion-unit'), start = page.slice(page.indexOf('const startTx'), page.indexOf('const observe'));
  const guard = start.search(/readBackProblem\(startRef, unit\.unitRef\)/);
  assert.ok(guard > 0 && guard < start.indexOf('confirm(') && guard < start.indexOf("action: 'ADMINISTER'"));
  assert.match(start.slice(guard, start.indexOf('confirm(')), /if \(wrongBag\) \{.*return; \}/);
  assert.match(page, /label=\{say\(READ_BACK, language\)\} value=\{startRef\}/);
  for (const f of ['transfusion', 'transfusion-unit']) assert.ok(!/\$\{\w+\.productCode\}/.test(src(f)), f);
  const { productName } = await app('src/drawn/wire/lab/blood.ts');
  assert.deepEqual([productName('PACKED_RED_CELLS', 'en'), productName('PACKED_RED_CELLS', 'fr')], ['Red cells', 'Concentré globulaire']);
});
