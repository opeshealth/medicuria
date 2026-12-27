/** The doctor's drawn pages with the hospital's services. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/doctor.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const { stepKey } = await app('src/drawn/wire/util.ts');
const { prescribeMedication, INTERACTION_ACK, dispenseUnitNeeded } = await app('src/consult/orders.ts');
const { findDiagnoses } = await app('src/consult/diagnoses.ts').catch(() => ({}));
const P1 = '11111111-1111-4111-8111-111111111111', E1 = '22222222-2222-4222-8222-222222222222', X = '33333333-3333-4333-8333-333333333333';
const NAMES = { items: [{ patientId: P1, legalName: 'TEST PATIENT ONE', dateOfBirth: null, estimatedAgeYears: 30, administrativeSex: 'female' }] };
const names = { 'GET clinical/clinical/patients/names': NAMES };
const c = ctx('doctor');
const send = (screen, label, { values = {}, row = null, key = KEY, desk = c, page = false } = {}) => {
  const w = SCREENS[screen], b = (page ? w.actions : w.rowActions)[label];
  return b.submit({ values, row: row && { id: 'r', title: 't', raw: row }, key, ctx: desk });
};
const writes = (calls) => calls.filter((x) => x.method !== 'GET');
const refused = (status) => (e) => e.status === status;
const en = (s) => s.split('|')[0];

// ---- coverage

test('every page of the group is wired, and every drawn button works or says why not', () => {
  const pages = ['consult', 'chart', 'w-patient-queue', 'w-results-inbox', 'w-follow-ups', 'w-inpatients', 'w-ward-round', 'w-ward-beds', 'w-orders-prescriptions', 'w-referrals', 'w-theatre-today', 'w-in-theatre-now', 'w-blood-transfusion',
    'w-diet-orders', 'w-medication-round', 'w-ped-growth', 'w-ped-sick', 'w-antenatal-anc-', 'w-labour-ward', 'w-obs-risk', 'w-obs-after', 'w-births', 'w-mat-admissions', 'w-mat-newborns', 'w-programme-reports', 'w-vaccination-sessions', 'w-prg-malaria',
    'w-prg-surveillance', 'w-prg-community'];
  const gaps = [];
  for (const p of pages) {
    assert.ok(SCREENS[p], p);
    for (const [k, s] of Object.entries(SPEC.screens).filter(([k]) => k.endsWith(`:${p}`))) {
      const w = SCREENS[k] ?? SCREENS[p];
      assert.ok(w.list || w.noList, `${k}: neither a list nor a reason`);
      const keys = (m) => new Set(Object.keys(m ?? {}).map(en));
      const [page, row] = [keys(w.actions), keys(w.rowActions)];
      for (const b of s.buttons) if ((b.form || (b.doc && b.doc !== 'gp')) && !page.has(en(b.label))) gaps.push(`${k}: ${en(b.label)}`);
      for (const b of s.rowButtons) if ((b.form || (b.doc && b.doc !== 'gp')) && !row.has(en(b.label))) gaps.push(`${k} row: ${en(b.label)}`);
    }
  }
  assert.deepEqual(gaps, []);
});
test('labels are bilingual and only male or female is offered', () => {
  for (const [k, w] of Object.entries(SCREENS)) for (const [of, map] of [['buttons', w.actions], ['rowButtons', w.rowActions]]) for (const label of Object.keys(map ?? {})) {
    const drawn = Object.entries(SPEC.screens).some(([id, x]) => (id === k || (!k.includes(':') && id.endsWith(`:${k}`))) && x[of].some((b) => en(b.label) === label));
    assert.ok(drawn || label.includes('|'), `${k}: ${label}`);
  }
  for (const [k, w] of Object.entries(SCREENS)) for (const a of [...Object.values(w.actions ?? {}), ...Object.values(w.rowActions ?? {})]) {
    if (a.kind === 'missing') assert.match(a.why, /^[^|]+\|[^|]+$/, k);
    for (const f of a.fields ?? []) { assert.match(f.l, /^[^|]+\|[^|]+$/, k); assert.ok(f.ty); if (/^sex/i.test(f.l)) assert.deepEqual(f.o.map(en).sort(), ['Female', 'Male']); }
  }
});

// ---- patients in line and consultation

const entry = { entryId: X, patientId: P1, pointNameEn: 'Room 1', pointNameFr: 'Salle 1', state: 'WAITING', revision: 4, queueNumber: 7, emergency: false, waitedMinutes: 12, ageYears: 30, administrativeSex: 'female', queuedAt: '2026-12-23T08:00:00Z' };
test('the line shows names, number and state', async () => {
  hospital({ ...names, 'GET clinical/triage/consultation-queue': { entries: [entry] } });
  const [r] = await SCREENS['w-patient-queue'].list.load(c);
  assert.equal(r.title, 'TEST PATIENT ONE'); assert.match(r.sub, /No\. 7 · Room 1/); assert.equal(r.status.label, 'Waiting|En attente');
});
test('the line still shows when names may not be read, without a full id', async () => {
  hospital({ 'GET clinical/triage/consultation-queue': { entries: [entry] }, 'GET clinical/clinical/patients/names': [403, {}] });
  const [r] = await SCREENS['w-patient-queue'].list.load(c);
  assert.match(r.title, /ref\. 11111111$/);
});
test('when the list of names is refused as a whole, the names are read one by one', async () => {
  const P2 = '44444444-4444-4444-8444-444444444444', one = { ...NAMES.items[0], patientId: P2, legalName: 'TEST PATIENT TWO' };
  hospital({ 'GET clinical/triage/consultation-queue': { entries: [entry, { ...entry, entryId: E1, patientId: P2 }] }, 'GET clinical/clinical/patients/names': (x) => (x.query.ids.includes(',') ? [400, { code: 'invalid_request' }] : { items: [x.query.ids === P2 ? one : NAMES.items[0]] }) });
  assert.deepEqual((await SCREENS['w-patient-queue'].list.load(c)).map((r) => r.title), ['TEST PATIENT ONE', 'TEST PATIENT TWO']);
});
test('the ward round works at a hospital whose worklist does not know the inpatient filter', async () => {
  const calls = hospital({ ...names, 'GET clinical/clinical/encounters/worklist': (x) => ('inpatient' in x.query ? [400, { code: 'invalid_request' }] : { items: [{ patientId: P1, encounterId: E1 }] }), 'GET clinical/clinical/wards/occupancy': { wards: [] }, 'GET clinical/clinical/adt/doctor-rounds': { items: [] } });
  assert.deepEqual(await SCREENS['w-ward-round'].list.load(c), []); assert.ok(calls.some((x) => x.path.endsWith('encounters/worklist')));
});
test('calling a patient sends the revision and the key, the same on a retry, and a refusal is thrown', async () => {
  const route = `POST clinical/triage/consultation-queue/${X}`;
  let n = 0;
  const calls = hospital({ [route]: () => (n++ ? { revision: 5 } : 'no answer') });
  await assert.rejects(send('w-patient-queue', 'Call patient', { row: entry }));
  await send('w-patient-queue', 'Call patient', { row: entry });
  assert.deepEqual(calls[0].body, { action: 'CALL', expectedRevision: 4, commandId: KEY });
  assert.deepEqual(calls[1].body, calls[0].body); assert.equal(calls[1].key, KEY);
  hospital({ [route]: [409, { code: 'stale_revision' }] });
  await assert.rejects(send('w-patient-queue', 'Call patient', { row: entry }), (e) => e.status === 409 && /refresh/.test(e.message));
});
test('starting opens the consultation; its buttons open the working screen on the right panel', async () => {
  hospital({ [`POST clinical/triage/consultation-queue/${X}`]: { revision: 5 } });
  const o = await send('w-patient-queue', 'Start consultation|Commencer la consultation', { row: entry });
  assert.equal(o.open, `/(staff)/consult/${X}`);
  const seen = { id: X, title: '', raw: { ...entry, state: 'IN_CONSULTATION' } }, b = SCREENS.consult.rowActions;
  assert.equal(b.Prescribe.href(seen, c), `/(staff)/consult/${X}?focus=rx`);
  assert.equal(b.Prescribe.when(seen), true); assert.equal(b.Prescribe.when({ ...seen, raw: entry }), false);
});

// ---- HAZ-04: the program never answers a safety question for the prescriber

const order = { entry: { id: X, versionNo: 1 }, priority: 'routine', dose: {}, route: {}, frequency: {}, asNeeded: false, dispenseQuantity: {} };
const rx = (screen) => ({
  'POST clinical/medication/orders': { orderId: X }, [`GET clinical/medication/orders/${X}`]: { status: 'DRAFT', version: 1, currentRevision: 1 },
  [`GET clinical/medication/orders/${X}/interaction-screen`]: screen, [`POST clinical/medication/orders/${X}/authorize`]: {},
});
test('without the doctor’s tick the prescription stays a draft and nothing says interactions were checked', async () => {
  const calls = hospital(rx({ acknowledgementRequired: true }));
  const r = await prescribeMedication({ patientId: P1, encounterId: E1 }, order, KEY, {});
  assert.equal(r.sent, false); assert.equal(r.reason, 'interaction_not_acknowledged');
  assert.ok(!calls.some((x) => x.path.endsWith('/authorize'))); assert.ok(!JSON.stringify(calls).includes(INTERACTION_ACK));
});
test('with the tick the acknowledgement is sent; when none is needed none is claimed', async () => {
  let calls = hospital(rx({ acknowledgementRequired: true }));
  assert.equal((await prescribeMedication({ patientId: P1, encounterId: E1 }, order, KEY, { interactionsChecked: true })).sent, true);
  assert.equal(calls.at(-1).body.interactionAcknowledgement, INTERACTION_ACK);
  calls = hospital(rx({}));
  await prescribeMedication({ patientId: P1, encounterId: E1 }, order, KEY, { interactionsChecked: true });
  assert.ok(!('interactionAcknowledgement' in calls.at(-1).body));
});

test('a safety rule that asks for a reason is answered by the doctor on the phone, never by the program', async () => {
  const r0 = rx({ ruleOverrideReasonCodes: ['BENEFIT_OUTWEIGHS_RISK'] });
  r0[`POST clinical/medication/orders/${X}/authorize`] = (x) => (x.body.overrideReasonCode ? {} : [409, { code: 'review_required' }]);
  r0[`POST clinical/medication/orders/${X}/assessments`] = { unknownInputs: [] };
  let calls = hospital(r0);
  const r = await prescribeMedication({ patientId: P1, encounterId: E1 }, order, KEY, {});
  assert.equal(r.sent, false); assert.equal(r.reason, 'rule_reason_needed'); assert.deepEqual(r.reasons, ['BENEFIT_OUTWEIGHS_RISK']);
  assert.ok(!JSON.stringify(calls.filter((x) => x.method === 'POST')).includes('overrideReasonCode'));
  calls = hospital(r0);
  assert.equal((await prescribeMedication({ patientId: P1, encounterId: E1 }, order, KEY, { draftId: X, ruleReason: 'BENEFIT_OUTWEIGHS_RISK' })).sent, true);
  assert.equal(calls.at(-1).body.overrideReasonCode, 'BENEFIT_OUTWEIGHS_RISK'); assert.ok(!calls.some((x) => x.path === 'clinical/medication/orders'));
});
test('a dose in mg or ml is never sent as the unit the pharmacy hands over', () => {
  for (const u of ['MG', 'ml', 'G']) assert.equal(dispenseUnitNeeded(u), true); assert.equal(dispenseUnitNeeded('UNIT'), false);
});
test('a hospital without a diagnosis list still offers the common diagnoses, in both languages', async () => {
  hospital({ 'GET content/content/concepts': { items: [] } });
  assert.deepEqual((await findDiagnoses('paludisme', 'fr')).map((d) => d.code), ['B50.9']); assert.equal((await findDiagnoses('malaria', 'en'))[0].system, 'ICD-10');
  assert.deepEqual(await findDiagnoses('zzz', 'en'), []);
});

// ---- results

test('results: critical first, my validated ones, not those already read or of a colleague', async () => {
  const lab = (orderId, orderedBy, status = 'VERIFIED') => ({ kind: 'lab', orderId, patientId: P1, status, code: 'FBC', display: 'Full blood count', orderedAt: '2026-12-22T08:00:00Z', orderedBy });
  hospital({
    ...names, 'GET clinical/clinical/lab/critical/open': { notifications: [{ notificationId: X, orderId: 'o9', patientId: P1, analyteCode: 'POTASSIUM', value: '6.8', unit: 'mmol/L', createdAt: '2026-12-23T08:00:00Z' }] },
    'GET clinical/imaging/worklists/results': [403, {}], 'GET clinical/clinical/orders/search': { items: [lab('o1', 'staff-1'), lab('o2', 'other'), lab('o3', 'staff-1'), lab('o4', 'staff-1', 'COLLECTED')] },
    'GET clinical/clinical/orders/result-reviews': { items: [{ source: 'LAB', sourceId: 'o3', versionRef: E1, unchangedReportRef: null }] }, 'GET clinical/clinical/lab/orders/status/WITH_RESULTS': { orders: [{ orderId: 'o3', latestReportId: E1 }] },
  });
  const r = await SCREENS['w-results-inbox'].list.load(c);
  assert.deepEqual(r.map((x) => x.raw.sourceId), ['o9', 'o1']); assert.equal(r[0].status.label, 'Critical|Critique');
});
test('a report corrected after the doctor read it comes back; one released unchanged does not', async () => {
  const V1 = '44444444-4444-4444-8444-444444444441', V2 = '44444444-4444-4444-8444-444444444442', at = '2026-12-22T10:00:00Z', later = '2026-12-22T12:00:00Z', before = '2026-12-22T09:00:00Z';
  const shown = async (review, order, reports) => {
    hospital({
      ...names, 'GET clinical/clinical/lab/critical/open': { notifications: [] }, 'GET clinical/imaging/worklists/results': { items: [] },
      'GET clinical/clinical/orders/search': { items: [{ kind: 'lab', orderId: 'o1', patientId: P1, status: 'VERIFIED', code: 'FBC', orderedAt: before, orderedBy: 'staff-1' }] },
      'GET clinical/clinical/orders/result-reviews': { items: [].concat(review).map((x) => ({ source: 'LAB', sourceId: 'O1', reviewedAt: at, ...x })) },
      'GET clinical/clinical/lab/orders/status/WITH_RESULTS': order ? { orders: [{ orderId: 'o1', ...order }] } : [503, {}], 'GET clinical/clinical/lab/orders/o1/reports': reports ? { reports } : [503, {}],
    });
    return (await SCREENS['w-results-inbox'].list.load(c)).length;
  };
  const latest = { latestReportId: V2, newestUnreported: null };
  // The server that says whether anything changed.
  assert.equal(await shown({ versionRef: V2, unchangedReportRef: null }, latest), 0, 'read in this version');
  assert.equal(await shown({ versionRef: V1, unchangedReportRef: null }, latest), 1, 'corrected since');
  assert.equal(await shown({ versionRef: null, unchangedReportRef: V2 }, latest), 0, 'released as it was read');
  assert.equal(await shown([{ versionRef: V1, unchangedReportRef: null }, { versionRef: V2, unchangedReportRef: null }], latest), 0, 'the correction was read too');
  // The server that does not say it yet: the time of the newest report decides.
  const reports = (t) => [{ reportId: V1, reportVersion: 1, releasedAt: before }, { reportId: V2, reportVersion: 2, releasedAt: t }];
  assert.equal(await shown({ versionRef: V1 }, latest, reports(later)), 1, 'newer than the reading');
  assert.equal(await shown({ versionRef: null }, latest, reports(before)), 0, 'older than the reading');
  assert.equal(await shown({ versionRef: V1 }, { latestReportId: V1, newestUnreported: X }, reports(before)), 1, 'a value no report holds yet');
  // What cannot be read is shown, never hidden.
  assert.equal(await shown({ versionRef: V1, unchangedReportRef: null }, null, reports(later)), 1);
  assert.equal(await shown({ versionRef: V1, unchangedReportRef: null }, null, null), 1);
});
test('a value read before any report is kept with its own version, so it does not come back by itself', async () => {
  const calls = hospital({ 'GET clinical/clinical/lab/orders/o1/reports': { reports: [] }, 'POST clinical/clinical/orders/result-reviews': {} });
  await send('w-results-inbox', 'Mark read and act', { row: { source: 'LAB', sourceId: 'o1', patientId: P1, name: 'FBC', critical: false, unreported: X }, values: { 0: 'NO_ACTION', 1: '', 2: '' } });
  assert.equal(writes(calls).at(-1).body.versionRef, X);
});
test('a failing results service is an error, never an empty inbox', async () => {
  hospital({ ...names, 'GET clinical/clinical/lab/critical/open': [500, {}], 'GET clinical/imaging/worklists/results': { items: [] }, 'GET clinical/clinical/orders/search': { items: [] }, 'GET clinical/clinical/orders/result-reviews': { items: [] } });
  await assert.rejects(SCREENS['w-results-inbox'].list.load(c));
});
test('a critical result needs the read-back tick, then is acknowledged and reviewed', async () => {
  const raw = { source: 'LAB_CRITICAL', sourceId: 'o9', notificationId: X, patientId: P1, name: 'Potassium', critical: true }, b = SCREENS['w-results-inbox'].rowActions['Mark read and act'];
  assert.equal(b.check({ 0: 'A', 2: '' }, c, { id: 'r', title: '', raw }).length, 1);
  const calls = hospital({ [`POST clinical/clinical/lab/critical/${X}/acknowledge`]: {}, 'POST clinical/clinical/orders/result-reviews': {} });
  await send('w-results-inbox', 'Mark read and act', { row: raw, values: { 0: 'TREATMENT_STARTED', 1: 'Called', 2: 'yes' } });
  assert.deepEqual(calls[0].body, { commandId: KEY, readBackConfirmed: true, note: 'Called' });
  assert.deepEqual(calls[1].body, { commandId: stepKey(KEY, 1), source: 'LAB_CRITICAL', sourceId: 'o9', patientId: P1, resultName: 'Potassium', critical: true, actionCode: 'TREATMENT_STARTED' });
});

// ---- the visit: ward round, discharge

const visit = `clinical/clinical/patients/${P1}/encounters/${E1}`;
const commands = (rev = 10) => { let r = rev; const seen = new Map(); return (call) => { if (!seen.has(call.key)) { assert.equal(call.body.expectedRevision, r); seen.set(call.key, ++r); } return { revision: seen.get(call.key) }; }; };
const stay = { patientId: P1, encounterId: E1 };
test('a ward round writes the note, then marks the patient as seen; a retry repeats the same commands', async () => {
  let lost = true;
  const calls = hospital({ [`GET ${visit}/summary`]: { revision: 10, stage: 'ACTIVE' }, [`POST ${visit}/commands`]: commands(), [`POST clinical/clinical/adt/encounters/${E1}/doctor-round`]: () => { if (lost) { lost = false; return 'no answer'; } return {}; } });
  const go = () => send('w-ward-round', 'Record the round', { row: stay, values: { 0: 'Better', 1: 'Go on' } });
  await assert.rejects(go()); const first = writes(calls).map((x) => [x.path, x.key, x.body]); calls.length = 0;
  await go();
  assert.deepEqual(writes(calls).map((x) => [x.path, x.key, x.body]), first);
  assert.deepEqual(first.map((x) => x[2].operation), ['note.create_draft', 'note.write_draft', undefined]);
  assert.equal(first[2][2].noteId, first[0][2].inputs.noteId); assert.match(first[1][2].inputs.body, /Better\n.*Go on/);
});
test('discharge: plan, signature, outcome, and a waiting cashier is said, not hidden', async () => {
  const key = '3b241101-e2bb-4255-8caf-4136c5660100';
  const strict = commands();
  const calls = hospital({
    [`GET ${visit}/summary`]: { revision: 10, stage: 'ACTIVE' }, [`POST ${visit}/commands`]: (x) => (x.body.operation === 'encounter.assign_clinician' ? [409, { code: 'state_conflict' }] : strict(x)), [`POST clinical/clinical/adt/encounters/${E1}/outcome`]: { outcomeId: X, status: 'PROPOSED' },
    [`POST clinical/clinical/adt/outcomes/${X}/confirm`]: [409, { code: 'waiting_for_cashier' }],
  });
  const o = await send('w-inpatients', 'Discharge', { row: stay, key, values: { 0: 'Home', 1: '', 2: 'Healed' } });
  assert.match(o.message, /not free yet/);
  assert.deepEqual(writes(calls).slice(0, 3).map((x) => x.body.operation), ['encounter.assign_clinician', 'encounter.submit_discharge_plan', 'encounter.authorize_discharge']);
  assert.equal(writes(calls)[3].body.outcome, 'DISCHARGED');
});
test('a visit nobody is responsible for can be discharged: the doctor who signs takes it, and somebody already responsible stays', async () => {
  const routes = (answer) => ({ [`GET ${visit}/summary`]: { revision: 10, stage: 'ACTIVE' }, [`POST ${visit}/commands`]: (x) => (x.body.operation === 'encounter.assign_clinician' ? answer : { revision: x.body.expectedRevision + 1 }), [`POST clinical/clinical/adt/encounters/${E1}/outcome`]: { outcomeId: X }, [`POST clinical/clinical/adt/outcomes/${X}/confirm`]: {} });
  for (const [i, answer] of [{ revision: 11 }, [409, { code: 'state_conflict' }]].entries()) {
    hospital(routes(answer));
    assert.match((await send('w-inpatients', 'Discharge', { row: stay, key: `3b241101-e2bb-4255-8caf-4136c566020${i}`, values: { 0: 'Home', 1: '', 2: 'Healed' } })).message, /bed is free/);
  }
});
test('a note refused by the hospital is thrown', async () => {
  hospital({ [`GET ${visit}/summary`]: { revision: 1 }, [`POST ${visit}/commands`]: [422, { code: 'x' }] });
  await assert.rejects(send('w-inpatients', 'Ward round note', { row: stay, key: X, values: { 0: 'a' } }), refused(422));
});
test('death: the three findings are the doctor’s own ticks', async () => {
  const calls = hospital({ 'POST clinical/clinical/death-confirmations': {} });
  await send('w-inpatients', 'Confirm death', { row: stay, values: { 0: 'yes', 1: 'yes', 2: '', 3: 'Sepsis', 4: 'Natural', 5: 'Colleague' } });
  assert.equal(calls[0].body.noSignsOfLife, false); assert.equal(calls[0].body.manner, 'NATURAL');
  assert.ok(SCREENS['w-inpatients'].rowActions['Confirm death'].fields.slice(0, 3).every((f) => f.ty === 'checkbox' && f.req));
});
test('a bed not proposed yet is proposed, then given', async () => {
  let n = 0;
  const calls = hospital({ [`POST clinical/clinical/beds/${X}/assignments`]: () => (n++ ? {} : [409, { code: 'bed_not_proposed' }]), [`GET ${visit}/summary`]: { revision: 10 }, [`POST ${visit}/commands`]: commands() });
  await send('w-ward-beds', 'Admit to this ward', { row: { wardId: X, free: 1 }, key: stepKey(KEY, 900), values: { 0: `${P1}~${E1}`, 1: X } });
  assert.deepEqual(writes(calls).map((x) => x.body.operation ?? 'assign'), ['assign', 'encounter.propose_bed', 'assign']);
});

// ---- orders and referrals

test('a laboratory order carries the visit, test, priority and key', async () => {
  const calls = hospital({ 'POST clinical/clinical/lab/orders': { id: X } });
  await send('w-orders-prescriptions', 'New laboratory order', { page: true, values: { 0: `${P1}~${E1}`, 1: 'FBC', 2: 'Urgent', 3: 'Fever' } });
  assert.deepEqual(calls[0].body, { commandId: KEY, patientId: P1, encounterId: E1, priority: 'URGENT', tests: ['FBC'], indication: 'Fever' }); assert.equal(calls[0].key, KEY);
});
test('blood: consent is the doctor’s own answer, never assumed', async () => {
  const calls = hospital({ 'POST operations/operations/M15/requests': {} });
  await send('w-orders-prescriptions', 'Transfusion request', { page: true, values: { 0: P1, 1: 'Red cells', 2: '2', 3: 'Routine', 4: 'Anaemia', 5: 'No', 6: '' } });
  assert.equal(calls[0].body.consentRecorded, false); assert.equal(calls[0].body.product, 'PACKED_RED_CELLS'); assert.equal(calls[0].body.units, 2);
});
test('blood: the products and the largest number of units are the hospital’s own', async () => {
  const f = SCREENS['w-orders-prescriptions'].actions['Transfusion request'], c = ctx('doctor');
  hospital({ 'GET operations/operations/M15/requests/options': { products: [{ code: 'CRYO', en: 'Cryoprecipitate', fr: 'Cryoprécipité' }], maxUnits: 4, sampleValidityDays: 3 } });
  assert.deepEqual(await f.fields[1].options(c, null), [{ value: 'CRYO', label: 'Cryoprecipitate' }]);
  assert.equal(f.check({ 2: '4' }, c, null).length, 0); assert.match(f.check({ 2: '5' }, c, null)[0], /between 1 and 4/);
  hospital({}); assert.equal((await f.fields[1].options(c, null)).length, 4); assert.equal(f.check({ 2: '20' }, c, null).length, 0);
});
test('stopping: the right route per kind, only while it can be stopped, refusal thrown', async () => {
  const stop = SCREENS['w-orders-prescriptions'].rowActions['Stop this order'], raw = { kind: 'lab', id: X, status: 'REQUESTED', patientId: P1 };
  assert.equal(stop.when({ raw }), true); assert.equal(stop.when({ raw: { ...raw, status: 'VERIFIED' } }), false);
  hospital({ [`GET clinical/clinical/lab/orders/${X}`]: { version: 3 }, [`POST clinical/clinical/lab/orders/${X}/cancel`]: [409, { code: 'order_state' }] });
  await assert.rejects(send('w-orders-prescriptions', 'Stop this order', { row: raw, values: { 0: 'Patient refuses' } }), (e) => e.status === 409 && /laboratory/.test(e.message));
});
test('a referral is signed and sent in two steps; a refusing patient closes it', async () => {
  const path = `POST referrals/referrals/registers/cases/${X}/step`, raw = { id: X, status: 'NEW', version: 1, form: {} };
  let calls = hospital({ [path]: {} });
  await send('w-referrals', 'Send referral', { row: raw, values: { 0: 'Yes', 1: '' } });
  assert.deepEqual(calls.map((x) => [x.body.step, x.body.expectedVersion]), [['a0', 1], ['a1', 2]]); assert.notEqual(calls[0].key, calls[1].key);
  calls = hospital({ [path]: {} });
  await send('w-referrals', 'Send referral', { row: raw, values: { 0: 'No', 1: 'Prefers to stay' } });
  assert.deepEqual(calls.map((x) => x.body), [{ expectedVersion: 1, step: 'a2', note: 'Prefers to stay' }]);
});

// ---- maternity

const mat = ctx('maternity');
test('partograph: values reach the labour as numbers, a refusal is thrown', async () => {
  const path = `POST clinical/clinical/maternity/labours/${X}/readings`, values = { 0: '140', 1: '6', 2: '3', 3: '120', 4: '80', 5: 'Clear' };
  let calls = hospital({ [path]: { alert: null } });
  await send('w-labour-ward', 'Record partograph', { row: { labourId: X }, values, desk: mat });
  assert.deepEqual(calls[0].body, { commandId: KEY, dilationCm: 6, fetalHeartRate: 140, contractionsPer10Min: 3, bloodPressure: '120/80', note: 'Waters: Clear' });
  calls = hospital({ [path]: [409, { code: 'labour_closed' }] });
  await assert.rejects(send('w-labour-ward', 'Record partograph', { row: { labourId: X }, values, desk: mat }), (e) => /already closed/.test(e.message));
});
test('birth: grams, sex and outcome as typed', async () => {
  const calls = hospital({ [`POST clinical/clinical/maternity/labours/${X}/birth`]: {} });
  await send('w-labour-ward', 'Record the birth', { row: { labourId: X }, desk: mat, values: { 0: 'Vacuum', 1: 'Born alive', 2: 'Female', 3: '3,2', 4: '8', 5: '9', 6: '300', 7: 'Yes', 8: '00:01', 9: 'No' } });
  const b = calls[0].body;
  assert.equal(b.weightGrams, 3200); assert.equal(b.babySex, 'F'); assert.equal(b.mode, 'ASSISTED'); assert.equal(b.lastBaby, true); assert.ok(Date.parse(b.bornAt) <= Date.now());
});
test('a caesarean decision calls theatre at once', async () => {
  const calls = hospital({ [`POST clinical/clinical/maternity/labours/${X}/caesarean`]: {} });
  await send('w-labour-ward', 'Decide delivery', { row: { labourId: X, patientId: P1 }, values: { 0: 'Caesarean section', 1: 'Fetal distress', 2: 'yes' } });
  assert.equal(calls[0].body.indication, 'Fetal distress');
});
test('pregnancy: this one counts, due date from the last period, HIV as answered', async () => {
  const calls = hospital({ 'POST clinical/clinical/maternity/pregnancies': { pregnancyId: X }, [`POST clinical/clinical/maternity/pregnancies/${X}/background`]: {} });
  await send('w-antenatal-anc-', 'Register a pregnancy', { page: true, desk: mat, values: { 0: P1, 1: '01/11/2026', 2: '2', 3: '1', 4: 'O+', 5: 'Not tested', 6: 'Low', 7: '' } });
  assert.equal(calls[0].body.gravida, 3); assert.equal(calls[0].body.para, 1); assert.equal(calls[0].body.dueDate, '2027-08-08'); assert.equal(calls[1].body.hivStatus, 'NOT_TESTED'); assert.ok(!('risk' in calls[1].body));
  assert.ok(!('dueDate' in calls[1].body) && !('bloodGroup' in calls[1].body), 'already kept with the pregnancy; the second answer does not repeat them');
});

// ---- programmes

const prg = ctx('programmes');
test('fever then test, and no test line when none was done', async () => {
  const routes = { 'POST programmes/programmes/registers/fever': { id: X }, 'POST programmes/programmes/registers/mtest': { id: X } }, values = { 0: P1, 1: '38,6', 2: '3', 3: 'Rapid test', 4: 'Positive', 5: 'None', 6: '', 7: 'Low' };
  let calls = hospital(routes);
  await send('w-prg-malaria', 'Fever screening and test', { page: true, desk: prg, values });
  assert.deepEqual(calls.map((x) => x.body.values), [{ patientRef: P1, temperature: 38.6, feverDays: 3, risk: 'LOW' }, { patientRef: P1, test: 'RAPID_TEST', result: 'POSITIVE' }]);
  calls = hospital(routes);
  await send('w-prg-malaria', 'Fever screening and test', { page: true, desk: prg, values: { ...values, 3: 'Not done', 4: '' } });
  assert.equal(calls.length, 1);
});
test('a notifiable case is recorded and passed on for approval; a refusal is thrown', async () => {
  const path = 'POST programmes/programmes/registers/notify', values = { 0: 'Cholera', 1: P1, 2: '20/12/2026', 3: 'Suspected', 4: 'Village', 5: 'Yes' };
  const calls = hospital({ [path]: { id: X, version: 1 }, [`POST programmes/programmes/registers/notify/${X}/a0`]: {} });
  await send('w-prg-surveillance', 'Report a notifiable case', { page: true, desk: prg, values });
  assert.equal(calls[0].body.values.onset, '2026-12-20'); assert.deepEqual(calls[1].body, { expectedVersion: 1, reason: null });
  hospital({ [path]: [403, { error: 'forbidden' }] });
  await assert.rejects(send('w-prg-surveillance', 'Report a notifiable case', { page: true, desk: prg, values }), refused(403));
});
test('a zero week must be said to be zero', () => {
  const check = SCREENS['w-prg-surveillance'].actions['Weekly report'].check;
  assert.equal(check({ 1: '0', 2: '0', 3: 'No' }).length, 1); assert.equal(check({ 1: '0', 2: '0', 3: 'Yes' }).length, 0); assert.equal(check({ 1: '2', 2: '0', 3: 'Yes' }).length, 1);
});

// ---- home

test('home shows only what needs doing, skips what may not be seen, and says when nothing could be read', async () => {
  hospital({ 'GET clinical/triage/consultation-queue': { entries: [entry] }, 'GET clinical/clinical/lab/critical/open': [403, {}], 'GET clinical/imaging/worklists/results': { items: [] }, 'GET scheduling/scheduling/follow-ups': [] });
  assert.deepEqual((await HOME.doctor(c)).map((l) => [l.screen, l.count]), [['w-patient-queue', 1]]);
  hospital({ 'GET clinical/triage/consultation-queue': [500, {}], 'GET clinical/clinical/lab/critical/open': [500, {}], 'GET clinical/imaging/worklists/results': [500, {}], 'GET scheduling/scheduling/follow-ups': [500, {}] });
  await assert.rejects(HOME.doctor(c));
});

// ---- a retry after a lost answer is the same command

const lostOnce = (answer) => { let n = 0; return () => (n++ ? answer : 'no answer'); };
test('stopping a medicine again after a lost answer sends the very same command', async () => {
  let version = 3;
  const list = `GET clinical/medication/patients/${P1}/orders`, path = `POST clinical/medication/orders/${X}/transition`, again = lostOnce({});
  const calls = hospital({ [list]: () => ({ items: [{ orderId: X, version }] }), [path]: (c1) => { version = 4; return again(c1); } });
  const key = 'a1b241101-stop', go = () => send('w-orders-prescriptions', 'Stop this order', { row: { kind: 'medication', id: X, patientId: P1, status: 'AUTHORIZED' }, values: { 0: 'Patient refuses' }, key });
  await assert.rejects(go()); await go();
  const [a, b] = writes(calls);
  assert.equal(a.body.ifVersion, 3); assert.deepEqual(b.body, a.body); assert.equal(b.key, a.key);
});
test('a programme visit recorded again after a lost answer does not close the visit it has just planned', async () => {
  let planned = ['f1'], lose = true;
  const calls = hospital({
    'GET specialty/specialty/episodes/e1': () => ({ followups: planned.map((id) => ({ id, status: 'SCHEDULED' })) }),
    'POST specialty/specialty/followups/f1/resolve': () => { planned = planned.filter((x) => x !== 'f1'); return {}; },
    'POST specialty/specialty/episodes/e1/followups': () => { planned = ['f2']; if (lose) { lose = false; return 'no answer'; } return {}; },
  });
  const go = () => send('programmes:w-follow-ups', 'Record the visit', { row: { id: 'e1', status: 'TREATMENT_FOLLOWUP' }, values: { 0: 'Seen, continues', 1: '24/01/2027' }, key: 'b2b24110-visit' });
  await assert.rejects(go()); await go();
  assert.ok(!calls.some((x) => x.path.includes('/followups/f2/')));
  const [r1, p1, r2, p2] = writes(calls);
  assert.deepEqual([r2.path, r2.key, r2.body], [r1.path, r1.key, r1.body]); assert.deepEqual([p2.key, p2.body], [p1.key, p1.body]);
});
test('two critical imaging alerts keep their own command ids when the send is repeated', async () => {
  const alerts = [{ alertId: 'a1', status: 'OPEN', canAcknowledge: true, version: 1 }, { alertId: 'a2', status: 'OPEN', canAcknowledge: true, version: 1 }], again = lostOnce({});
  const calls = hospital({
    'GET clinical/imaging/requests/r1': () => ({ criticalAlerts: alerts.map((x) => ({ ...x })) }),
    'POST clinical/imaging/critical-alerts/a1/acknowledge': () => { alerts[0].status = 'ACKNOWLEDGED'; return {}; }, 'POST clinical/imaging/critical-alerts/a2/acknowledge': again,
    'POST clinical/imaging/reports/v1/acknowledge': {}, 'POST clinical/clinical/orders/result-reviews': {},
  });
  const go = () => send('w-results-inbox', 'Mark read and act', { row: { source: 'IMAGING', sourceId: 'r1', versionId: 'v1', patientId: P1, name: 'CT', critical: true }, values: { 0: 'SEEN', 1: '', 2: 'yes' }, key: KEY });
  await assert.rejects(go()); await go();
  const [first, second] = calls.filter((x) => x.path.includes('/a2/'));
  assert.equal(second.key, first.key);
});
test('hold or stop from the consultation: a retry has the same body', async () => {
  const { transition } = await app('src/medOrders/api.ts');
  const calls = hospital({ [`POST clinical/medication/orders/${X}/transition`]: lostOnce({}) }), o = { orderId: X, version: 2 };
  await assert.rejects(transition(o, 'HOLD', 'CLINICAL_DECISION'));
  await new Promise((r) => setTimeout(r, 5));
  await transition({ ...o, version: 3 }, 'HOLD', 'CLINICAL_DECISION');
  assert.deepEqual(calls[1].body, calls[0].body);
});
test('a note saved again after a lost answer stays one note', async () => {
  const { createNote } = await app('src/notes/api.ts');
  let revision = 1, lose = true; const seen = new Set();
  const calls = hospital({
    [`GET ${visit}/summary`]: () => ({ revision }),
    [`POST ${visit}/commands`]: (x) => {
      if (x.body.operation === 'note.create_draft' && seen.has(x.body.inputs.noteId) && !seen.has(x.key)) return [409, { code: 'conflict' }];
      if (!seen.has(x.key)) { revision += 1; seen.add(x.key); seen.add(x.body.inputs.noteId); }
      if (x.body.operation === 'note.write_draft' && lose) { lose = false; return 'no answer'; }
      return { revision };
    },
  });
  await assert.rejects(createNote(P1, E1, 'Round', 'Better', 'entry-1'));
  const id = await createNote(P1, E1, 'Round', 'Better', 'entry-1');
  assert.deepEqual([...new Set(writes(calls).map((x) => x.body.inputs.noteId))], [id]);
  assert.equal(writes(calls).filter((x) => x.body.operation === 'note.create_draft').length, 1);
  assert.notEqual(await createNote(P1, E1, 'Round', 'Better', 'entry-2'), id);
});

// ---- plain words, allergies and results

test('a refusal or a failing server never shows a code or a raw message, in English and French', async () => {
  const { ApiError } = await app('src/api/client.ts');
  const { errorText, codeText } = await app('src/consult/text.ts'), { referralError } = await app('src/referrals/text.ts');
  for (const lang of ['en', 'fr']) for (const status of [0, 400, 403, 404, 409, 412, 422, 429, 500, 503]) for (const say of [errorText, referralError]) {
    const text = say(new ApiError(status, `Request failed (${status})`, { status, code: 'some_new_code', error: 'some_new_code' }), lang);
    assert.ok(text.length > 10); assert.doesNotMatch(text, /Request failed|some_new_code|_/, `${lang} ${status}`);
  }
  assert.doesNotMatch(codeText('some_new_code', 'fr'), /_/);
  assert.doesNotMatch(errorText(new TypeError('undefined is not a function'), 'fr'), /undefined/);
  assert.match(errorText(new ApiError(409, 'Request failed (409)', { code: 'duplicate_active_entry' }), 'en'), /already/);
});
test('refuted, wrong and resolved allergies are not shown as live; an active one always is', async () => {
  const { liveAllergies } = await app('src/consult/orders.ts');
  const e = (allergyId, clinicalStatus, verificationStatus) => ({ allergyId, clinicalStatus, verificationStatus });
  const list = [e('1', 'active', 'confirmed'), e('2', 'resolved', 'confirmed'), e('3', 'active', 'refuted'), e('4', null, 'entered-in-error'), e('5', 'inactive', 'confirmed'), e('6', null, null)];
  assert.deepEqual(liveAllergies(list).map((x) => x.allergyId), ['1', '6']);
});
test('a decimal comma is a number; anything else is not', async () => {
  const { decimal } = await app('src/consult/orders.ts');
  assert.equal(decimal('2,5'), '2.5'); assert.equal(decimal(' 10 '), '10'); assert.equal(decimal('1,2,3'), null); assert.equal(decimal('two'), null); assert.equal(decimal(''), null);
});
test('a result outside the normal values, or not evaluated, is never called normal', async () => {
  const { flagText } = await app('src/consult/text.ts');
  assert.equal(flagText('within_reference', 'en'), 'Normal');
  for (const f of ['outside_reference', 'critical_high', undefined, 'not_evaluated']) assert.doesNotMatch(flagText(f, 'en'), /^Normal$/);
  assert.equal(flagText('critical_low', 'fr'), 'CRITIQUE');
  const { getLabOrder } = await app('src/orders/api.ts');
  hospital({ 'GET clinical/clinical/lab/orders/o1': { orderId: 'o1', patientId: P1, priority: 'ROUTINE', status: 'PROCESSED', testCodes: ['FBC'] },
    'GET clinical/clinical/lab/orders/o1/results': { results: [['HB', 'OUTSIDE_REFERENCE'], ['WBC', 'WITHIN_REFERENCE'], ['PLT', 'NOT_EVALUATED']].map(([analyteCode, interpretation]) => ({ resultId: analyteCode, testCode: 'FBC', analyteCode, valueNumeric: 5, interpretation, status: 'ENTERED' })) } });
  assert.deepEqual((await getLabOrder('o1')).items.map((i) => i.flags?.[Object.keys(i.result)[0]] ?? null), ['A', 'N', null]);
});
test('an answer without any code gets the words for its status', async () => {
  const { ApiError } = await app('src/api/client.ts'), { errorText } = await app('src/consult/text.ts');
  assert.match(errorText(new ApiError(404, 'Request failed (404)', {}), 'en'), /Not found/);
});
test('the refusal reason is read from {code} and from {error}', async () => {
  const { ApiError } = await app('src/api/client.ts'), { codeOf } = await app('src/consult/orders.ts'), { errorText } = await app('src/consult/text.ts');
  assert.equal(codeOf(new ApiError(409, '', { code: 'stale_version' })), 'stale_version');
  assert.equal(codeOf(new ApiError(409, '', { error: 'stale_version' })), 'stale_version');
  assert.equal(codeOf(new ApiError(409, '', { error: { message: 'x' } })), 'unavailable');
  assert.match(errorText(new ApiError(409, 'Request failed (409)', { error: 'stale_version' }), 'en'), /Reload and try again/);
});

test('giving a bed approves the admission that was asked first, and only when it is not approved yet', async () => {
  for (const [admissionApproved, ops] of [[false, ['assign', 'encounter.approve_admission', 'encounter.propose_bed', 'assign']], [true, ['assign', 'encounter.propose_bed', 'assign']]]) {
    let n = 0;
    const calls = hospital({
      [`POST clinical/clinical/beds/${X}/assignments`]: () => (n++ ? {} : [409, { code: 'bed_not_proposed' }]), [`GET clinical/clinical/patients/${P1}/encounters/${E1}/summary`]: { revision: 3, admissionRequested: true, admissionApproved },
      [`POST clinical/clinical/patients/${P1}/encounters/${E1}/commands`]: (x) => ({ revision: x.body.expectedRevision + 1 }),
    });
    await SCREENS['w-ward-beds'].rowActions['Admit to this ward'].submit({ values: { 0: `${P1}~${E1}`, 1: X }, row: { id: 'w', title: '', raw: {} }, key: `${KEY.slice(0, -1)}${admissionApproved ? 1 : 2}`, ctx: c });
    assert.deepEqual(writes(calls).map((x) => x.body.operation ?? 'assign'), ops);
  }
});

// ---- rights: a job is offered only what the services accept from it

test('every page and button of the group names the right its service asks for', () => {
  const none = [];
  for (const [k, w] of Object.entries(SCREENS)) {
    if (!w.needs?.length) none.push(k);
    for (const [l, a] of Object.entries({ ...w.actions, ...w.rowActions })) if (a.kind !== 'missing' && !a.needs?.length) none.push(`${k}: ${en(l)}`);
  }
  assert.deepEqual(none, []);
});
test('a job never sees a page or a button its service refuses', async () => {
  const { mayUse } = await app('src/drawn/access.ts');
  const { default: JOBS } = await import('../src/medicuria/jobRights.generated.json', { with: { type: 'json' } });
  const sees = (job, k, label, of = 'actions') => { const w = SCREENS[k], held = JOBS[job].rights; if (!mayUse(w.needs, held)) return false; return !label || mayUse(Object.entries(w[of]).find(([l]) => en(l) === label)[1].needs, held); };
  for (const k of ['w-theatre-today', 'w-in-theatre-now']) assert.equal(sees('jobdoctor', k), JOBS.jobdoctor.rights.includes('m14:read'), k);
  assert.equal(sees('jobdoctor', 'w-diet-orders'), false);
  assert.equal(sees('jobdoctor', 'w-inpatients', 'Theatre list'), JOBS.jobdoctor.rights.includes('m14:read')); assert.equal(sees('jobnurse', 'w-theatre-today'), true);
  assert.equal(sees('jobdoctor', 'w-inpatients', 'Discharge', 'rowActions'), true); assert.equal(sees('jobdoctor', 'w-inpatients', 'Move to another bed', 'rowActions'), JOBS.jobdoctor.rights.includes('bed:assign'));
  assert.equal(sees('jobinsuranceofficer', 'w-referrals'), JOBS.jobinsuranceofficer.rights.includes('m16:read'));
  assert.equal(sees('programmelead', 'w-prg-malaria'), true); assert.equal(sees('programmelead', 'w-prg-malaria', 'Fever screening and test'), false); assert.equal(sees('programmelead', 'programmes:w-follow-ups'), false);
  assert.equal(sees('midwife', 'w-labour-ward', 'Record the birth', 'rowActions'), true); assert.equal(sees('midwife', 'w-labour-ward', 'Call the doctor', 'rowActions'), JOBS.midwife.rights.includes('nursing_task:perform'));
});
test('a midwife who may not open the patient register still chooses among the women with an open visit', async () => {
  hospital({ ...names, 'GET clinical/clinical/patients': [403, {}], 'GET clinical/clinical/encounters/worklist': (x) => ({ items: x.query.assigned ? [] : [{ patientId: P1, encounterId: E1 }] }) });
  const f = SCREENS['w-antenatal-anc-'].actions['Register a pregnancy'].fields[0];
  assert.match((await f.options(ctx('maternity')))[0].label, /TEST PATIENT ONE/);
});

// ---- second round: found by running every button on the demonstration hospital

test('the doctor who starts a consultation answers for the visit, so the patient is in their own lists; a refusal of that does not undo the start', async () => {
  for (const assign of [{ revision: 9 }, [409, { code: 'state_conflict' }], [500, {}]]) {
    const calls = hospital({
      [`POST clinical/triage/consultation-queue/${X}`]: {}, 'GET clinical/triage/consultation-queue': { entries: [{ ...entry, state: 'IN_CONSULTATION', encounterId: E1 }] },
      [`GET clinical/clinical/patients/${P1}/encounters/${E1}/summary`]: { stage: 'ACTIVE', revision: 8 }, [`POST clinical/clinical/patients/${P1}/encounters/${E1}/commands`]: assign,
    });
    const o = await send('w-patient-queue', 'Start consultation|Commencer la consultation', { row: entry });
    assert.equal(o.kind, 'sent'); assert.equal(o.open, `/(staff)/consult/${X}`);
    const w = writes(calls); assert.equal(w[0].body.action, 'START'); assert.equal(w[1].body.operation, 'encounter.assign_clinician'); assert.equal(w[1].body.inputs.clinicianId, 'staff-1');
  }
});
test('previous medicines with different decisions go in one list: the hospital keeps one open list per patient', async () => {
  const calls = hospital({ [`POST clinical/medication/patients/${P1}/reconciliations`]: {} });
  await send('w-orders-prescriptions', 'Medicines reconciliation', { page: true, values: { 0: `${P1}~${E1}`, 1: 'Tablet A\nTablet B', 2: 'Continue', 3: '', 4: 'Tablet C', 5: ' Tablet D ' } });
  assert.deepEqual(writes(calls)[0].body.lines.map((l) => [l.reportedText, l.disposition]), [['Tablet A', 'CONTINUE'], ['Tablet B', 'CONTINUE'], ['Tablet C', 'CHANGE'], ['Tablet D', 'STOP']]);
  const f = SCREENS['w-orders-prescriptions'].actions['Medicines reconciliation'];
  assert.doesNotMatch(f.note ?? '', /Send again/);
  assert.deepEqual([3, 4, 5].filter((i) => f.fields[i].when({ 2: 'Change' })), [3, 5], 'only the other decisions are asked');
});
test('a discharge from the consultation is confirmed by the doctor; it waits only where the service refuses that', async () => {
  const { discharge } = await app('src/doctor/consultEncounter.ts');
  for (const [n, answer, ok] of [[1, {}, true], [2, [403, { code: 'maker_checker_required' }], true], [3, [500, {}], false]]) {
    const visit = E1.slice(0, -1) + n, O = '66666666-6666-4666-8666-66666666666' + n;
    const routes = { [`POST clinical/clinical/patients/${P1}/encounters/${visit}/commands`]: (x) => ({ revision: x.body.expectedRevision + 1 }), [`POST clinical/clinical/adt/encounters/${visit}/outcome`]: { outcomeId: O }, [`POST clinical/clinical/adt/outcomes/${O}/confirm`]: answer };
    const calls = hospital(routes), run = () => discharge({ patientId: P1, encounterId: visit }, 4, 'Rest at home');
    if (ok) await run(); else { await assert.rejects(run(), refused(500)); routes[`POST clinical/clinical/adt/outcomes/${O}/confirm`] = {}; await run(); }
    const w = writes(calls); assert.ok(w.at(-1).path.endsWith(`outcomes/${O}/confirm`));
    assert.equal(w.filter((x) => x.path.endsWith('/outcome')).length, 1, 'the outcome is written once');
  }
});
test('results and orders go back as many days as the hospital chose, and 30 when the setting cannot be read', async () => {
  for (const [setting, days] of [[{ orderLookback: 60 }, 60], [[403, {}], 30]]) {
    const calls = hospital({ ...names, 'GET clinical/triage/consultation-queue/home-settings': setting, 'GET clinical/clinical/lab/critical/open': { notifications: [] }, 'GET clinical/imaging/worklists/results': { items: [] },
      'GET clinical/clinical/orders/search': { items: [] }, 'GET clinical/clinical/orders/result-reviews': { items: [] } });
    await SCREENS['w-results-inbox'].list.load(c); await SCREENS['w-orders-prescriptions'].list.load(c).catch(() => null);
    const from = calls.filter((x) => x.path.endsWith('orders/search')).map((x) => Math.round((Date.now() - Date.parse(x.query.from)) / 86_400_000));
    assert.equal(from.length, 4); assert.ok(from.every((n) => Math.abs(n - days) <= 1), `${from}`);
  }
});
test('with no measure in the visit, the correction says so instead of an empty choice', async () => {
  hospital({ [`GET clinical/clinical/patients/${P1}/encounters/${E1}/observations`]: { observations: [] } });
  const row = { id: 'r', title: 't', raw: { patientId: P1, encounterId: E1 } };
  await assert.rejects(SCREENS.chart.rowActions['Correct intake answers'].fields[0].options(c, row), /No measure is written in this visit/);
});
test('a corrected measure is confirmed by its author, and waits for another person only where the service refuses that', async () => {
  const path = `clinical/clinical/patients/${P1}/encounters/${E1}`, prior = { id: X, code: 'HEART_RATE', unit: '/min', value: '800', measuredAt: '2030-01-01T08:00:00Z' };
  const run = async (refusal) => {
    const key = `${KEY.slice(0, -1)}${refusal ? refusal % 10 : 9}`;
    const calls = hospital({
      [`GET ${path}/summary`]: { stage: 'ACTIVE', revision: 8 }, [`GET ${path}/observations`]: (x) => ({ observations: x.query.code === 'HEART_RATE' ? [prior] : [] }),
      [`POST ${path}/commands`]: (x) => (refusal && x.body.operation === 'observation.verify_correction' ? [refusal, { code: 'refused' }] : { revision: x.body.expectedRevision + 1 }),
    });
    return { calls, done: send('chart', 'Correct intake answers', { values: { 0: X, 1: '80', 2: 'Typing error' }, row: { patientId: P1, encounterId: E1 }, key }) };
  };
  let r = await run(0); assert.match((await r.done).message, /recorded and confirmed/);
  const last = writes(r.calls).at(-1).body; assert.equal(last.operation, 'observation.verify_correction'); assert.equal(last.expectedRevision, 12);
  r = await run(403); assert.match((await r.done).message, /Another person still has to confirm/);
  r = await run(500); await assert.rejects(r.done, refused(500), 'a lost answer is not called a refusal');
});
test('an early antenatal visit needs no fundal height, and figures are sent as the service takes them', async () => {
  const path = `POST clinical/clinical/maternity/pregnancies/${X}/visits`, f = SCREENS['w-antenatal-anc-'].rowActions['Record visit'], calls = hospital({ [path]: {} });
  const v = { 0: '64.25', 1: '', 2: '120/80', 3: '', 4: '31/12/2030', 5: '' };
  assert.ok(!f.fields[1].req); assert.deepEqual(f.check(v), []);
  assert.equal(f.check({ ...v, 1: '12.5' }).length, 1); assert.equal(f.check({ ...v, 3: '140.5' }).length, 1); assert.equal(f.check({ ...v, 3: '300' }).length, 1); assert.equal(f.check({ ...v, 2: '120/10' }).length, 1);
  await send('w-antenatal-anc-', 'Record visit', { values: v, row: { pregnancyId: X }, desk: mat });
  const b = writes(calls)[0].body; assert.equal(b.weightKg, 64.3); assert.ok(!('fundalHeightCm' in b) && !('fetalHeartRate' in b));
});
test('the labour and after-birth figures the service would refuse are stopped or rounded on the phone', async () => {
  const lab = `POST clinical/clinical/maternity/labours/${X}/readings`, chk = `POST clinical/clinical/maternity/births/${X}/checks`, calls = hospital({ [lab]: {}, [chk]: {} });
  await send('w-labour-ward', 'Record partograph', { values: { 0: '140', 1: '4.25', 2: '3', 3: '120', 4: '80', 5: 'Clear' }, row: { labourId: X }, desk: mat });
  assert.equal(writes(calls)[0].body.dilationCm, 4.3);
  const f = SCREENS['w-births'].rowActions['Postnatal check|Contrôle après la naissance'], v = { 0: '', 1: '120/80', 2: '80', 3: 'Firm', 4: 'Started', 5: 'Breathing well, warm' };
  assert.deepEqual(f.check(v), []); assert.equal(f.check({ ...v, 0: '200.5' }).length, 1); assert.equal(f.check({ ...v, 0: '20000' }).length, 1); assert.deepEqual(f.check({ ...v, 0: '200' }), []);
});
const DIET = 'nutrition/nutrition/orders', P2 = '44444444-4444-4444-8444-444444444444', diets = (pending) => ({
  'GET nutrition/nutrition/worklist': { items: [{ patientRef: P1, patientLabel: 'TEST ONE', orderId: E1, orderStatus: 'APPROVED', orderVersion: 2, dietCategory: 'REGULAR' }, { patientRef: P2, patientLabel: 'TEST TWO', orderId: null }] },
  [`GET ${DIET}`]: pending,
});
test('a diet order that waits for approval is in the list, and is approved by another person than the one who wrote it', async () => {
  const w = SCREENS['w-diet-orders'], order = (prescriberId, patientRef = P2) => ({ items: [{ id: X, patientRef, status: 'PRESCRIBED', version: 1, dietCategory: 'DIABETIC', texture: 'NORMAL', prescriberId }] });
  let calls = hospital(diets(order('staff-2'))), all = await w.list.load(c), row = all.find((r) => r.raw.orderId === X);
  assert.equal(calls.find((x) => x.path === DIET).query.status, 'PRESCRIBED');
  assert.equal(all.length, 2); assert.equal(row.title, 'TEST TWO'); assert.match(row.status.label, /confirm/);
  const approve = w.rowActions['Approve|Approuver'];
  assert.equal(approve.when(row), true); assert.equal(approve.when(all.find((r) => r.raw.orderId === E1)), false);
  calls = hospital({ [`POST ${DIET}/${X}/approve`]: {} });
  await approve.submit({ values: {}, row, key: KEY, ctx: c });
  assert.deepEqual(calls[0].body, { expectedVersion: 1 }); assert.equal(calls[0].key, KEY);
  hospital(diets(order('staff-1'))); row = (await w.list.load(c)).find((r) => r.raw.orderId === X); assert.equal(approve.when(row), false);
  // A patient whose diet in force is being changed has both lines, and is offered once in the form.
  hospital(diets(order('staff-2', P1))); all = await w.list.load(c); assert.equal(all.length, 3); assert.equal(new Set(all.map((r) => r.id)).size, 3);
  assert.deepEqual((await w.actions['New diet order'].fields[0].options(c)).map((o) => o.value), [P1, P2]);
  // Without the right to read orders the list still opens.
  hospital(diets([403, {}])); assert.equal((await w.list.load(c)).length, 2);
  hospital({ [`POST ${DIET}/${X}/approve`]: [409, { error: 'approved_order_exists' }] });
  await assert.rejects(approve.submit({ values: {}, row, key: KEY, ctx: c }), /already has a diet/);
});
test('a diet order is recorded, not sent to the kitchen, and is always stopped with cancel', async () => {
  let calls = hospital({ ...diets({ items: [] }), [`POST ${DIET}`]: {} });
  const o = await send('w-diet-orders', 'New diet order', { page: true, values: { 0: P2, 1: 'Normal', 2: 'none' } });
  assert.equal(o.message, 'Recorded. It waits for approval.|Enregistré. En attente d’approbation.');
  for (const orderStatus of ['PRESCRIBED', 'APPROVED']) {
    calls = hospital({ [`POST ${DIET}/${X}/cancel`]: {} });
    await send('w-diet-orders', 'Stop the order', { values: { 0: 'Eats normally' }, row: { orderId: X, orderStatus, orderVersion: 2 } });
    assert.equal(calls[0].path, `${DIET}/${X}/cancel`); assert.deepEqual(calls[0].body, { expectedVersion: 2, reason: 'Eats normally' });
  }
  const { mayUse } = await app('src/drawn/access.ts'), { default: JOBS } = await import('../src/medicuria/jobRights.generated.json', { with: { type: 'json' } }), w = SCREENS['w-diet-orders'];
  const may = (job, a) => mayUse(a.needs, JOBS[job].rights);
  // The dietitian puts a diet order in force; whether the author may do it alone is the hospital's setting diet_order_people, kept by the service.
  assert.equal(may('jobdietitian', w.rowActions['Approve|Approuver']), true); assert.equal(may('jobdietitian2', w.rowActions['Approve|Approuver']), true);
  assert.equal(may('jobdietitian', w.rowActions['Stop the order']), true); assert.equal(may('jobkitchenstaff', w.actions['New diet order']), false);
});
test('a patient without a bed is said in plain words, not as a failed request', async () => {
  const row = { patientId: P1, encounterId: E1 }, say = (code, status = 409) => hospital({ [`POST clinical/clinical/encounters/${E1}/bed-transfer`]: [status, { code }], [`POST clinical/clinical/nursing/encounters/${E1}/care-plans`]: [status, { code }] });
  say('not_placed'); await assert.rejects(send('w-inpatients', 'Move to another bed', { row, values: { 0: X, 1: 'Needs another ward' } }), /has no bed yet/);
  say('encounter_not_in_bed'); await assert.rejects(send('w-ward-round', 'Write care plan', { row, values: { 0: 'a', 1: 'b', 2: '31/12/2030' } }), /no longer in a bed/);
});
test('a caesarean call shows on the labour list, and an older service that wants the measures says so', async () => {
  hospital({ 'GET clinical/clinical/maternity/labours': { items: [{ labourId: X, patientId: P1, state: 'ACTIVE', theatreCalledAt: '2026-12-23T23:39:39Z', theatreIndication: 'why' }] } });
  assert.match((await SCREENS['w-labour-ward'].list.load(mat))[0].status.label, /Caesarean called/);
  hospital({ [`POST clinical/clinical/maternity/pregnancies/${X}/visits`]: [400, { code: 'invalid_request' }] });
  const v = { 0: '60', 1: '', 2: '110/70', 3: '', 4: '31/12/2030', 5: '' };
  await assert.rejects(send('w-antenatal-anc-', 'Record visit', { values: v, row: { pregnancyId: X }, desk: mat }), /fundal height/);
  await assert.rejects(send('w-antenatal-anc-', 'Record visit', { values: { ...v, 1: '20', 3: '140' }, row: { pregnancyId: X }, desk: mat }), (e) => e.status === 400);
});

// ---- results: what the doctor reads before marking a result as read

const inbox = SCREENS['w-results-inbox'];
test('results: a critical value says when it is not validated yet or was corrected since, and is not offered to someone who may not answer it', async () => {
  const n = (more) => ({ notificationId: X, orderId: 'o9', patientId: P1, analyteCode: 'POTASSIUM', value: '7.1', unit: 'mmol/L', createdAt: '2026-12-24T08:00:00Z', ...more });
  hospital({ ...names, 'GET clinical/clinical/lab/critical/open': { notifications: [n({ interpretation: 'CRITICAL_HIGH', resultState: 'NOT_VALIDATED' }), n({ notificationId: 'n2', resultState: 'REPLACED', replacedByValue: '4.1', replacedByUnit: 'mmol/L', canAcknowledge: false })] } });
  const [a, b] = await inbox.list.load(c), value = (r) => r.facts.find(([l]) => en(l) === 'Value')[1];
  assert.match(value(a), /7.1 mmol\/L.*critically high.*not yet validated/); assert.match(value(b), /corrected to 4.1 mmol\/L/);
  const mark = inbox.rowActions['Mark read and act'];
  assert.equal(mark.when(a), true); assert.equal(mark.when(b), false);
});
test('results: the text of an imaging report can be read before it is marked as read', async () => {
  const report = (versionId, findings) => ({ versionId, versionNo: 1, status: 'VERIFIED', findings, impression: 'Pneumonia', comparison: null, verifiedAt: '2026-12-24T08:00:00Z' });
  hospital({ ...names, 'GET clinical/imaging/requests/r1': { reports: [report('v0', 'Old text'), report('v1', 'Right lower lobe opacity')] } });
  const row = { id: 'r', title: 't', raw: { source: 'IMAGING', sourceId: 'r1', versionId: 'v1', patientId: P1, name: 'Chest X-ray' } }, b = inbox.rowActions['Imaging report|Compte rendu d’imagerie'];
  assert.equal(b.when(row), true); assert.equal(b.when({ raw: { source: 'LAB' } }), false);
  const d = await b.load(c, row);
  assert.ok(d.text.some((x) => x.includes('Right lower lobe opacity')) && d.text.some((x) => x.includes('Pneumonia')) && !d.text.some((x) => x.includes('Old text')));
  assert.ok(d.facts.some(([, v]) => v === 'TEST PATIENT ONE'));
});
test('laboratory report: a reference with one limit says which one', async () => {
  const line = (analyteCode, more) => ({ analyteCode, status: 'VERIFIED', valueNumeric: '5', unit: 'g/L', verifiedAt: '2026-12-24T08:00:00Z', ...more });
  hospital({ ...names, 'GET clinical/clinical/lab/orders/o1/results': { results: [line('A', { referenceLower: '1', referenceUpper: '4' }), line('B', { referenceUpper: '4' }), line('C', { referenceLower: '1' }), line('D', {})] } });
  const d = await inbox.rowActions['Laboratory report'].load(c, { id: 'r', title: 't', raw: { source: 'LAB', sourceId: 'o1', patientId: P1 } });
  assert.deepEqual(d.lines.map((l) => l[3]), ['1 – 4', '≤ 4', '≥ 1', '']);
});

// ---- words seen wrong in the pictures

test('the pages say the same in both languages, and never name a page the desk calls otherwise', async () => {
  const keys = Object.keys(SCREENS['w-blood-transfusion'].rowActions);
  assert.ok(keys.includes('Complete|Terminer') && !keys.includes('Complete'));
  // The paediatrician's page is called "Children in line".
  assert.doesNotMatch(SCREENS.consult.list.empty, /Patients in line|Patients en file/);
  hospital({ 'GET referrals/referrals/registers/hospitals': [] });
  const to = SCREENS['w-referrals'].actions['New referral'].fields[1], last = async (lang) => (await to.options({ ...c, lang }, null)).at(-1);
  assert.deepEqual([await last('en'), await last('fr')], [{ value: 'OTHER', label: 'Other hospital' }, { value: 'OTHER', label: 'Autre hôpital' }]);
  hospital({ ...names, 'GET referrals/referrals/registers/rprep': [{ id: 'r1', status: 'REJECTED', version: 1, patient_ref: P1, fields: {} }], 'GET referrals/referrals/page': { items: [] }, 'GET referrals/referrals/registers/hospitals': [] });
  assert.equal((await SCREENS['w-referrals'].list.load(c))[0].status.label, 'Refused|Refusée');
});
test('an operation whose room an emergency took needs a new time: neither the list nor the paper gives its old time and room', async () => {
  const op = (more) => ({ caseId: X, patientRef: P1, procedureCode: 'HERNIA', laterality: 'LEFT', priority: 'ELECTIVE', roomCode: 'ROOM_1', scheduledStart: '2026-12-24T08:00:00Z', scheduledEnd: null, state: 'BOOKED', version: 2, ...more });
  const at = '2026-12-24T07:00:00Z', load = async (...list) => { hospital({ ...names, 'GET operations/operations/M14/cases': list }); return SCREENS['w-theatre-today'].list.load(c); };
  for (const more of [{}, { state: 'PRE_OP_VERIFIED' }, { priority: 'EMERGENCY' }]) {
    const [r] = await load(op({ displacedAt: at, ...more }));
    assert.equal(r.status.label, 'Needs a new time|À reprogrammer'); assert.equal(r.status.tone, 'bad');
    assert.doesNotMatch(JSON.stringify([r.sub, r.facts]), /\d\d:\d\d|Room 1/);
  }
  // A case that keeps its room, or is already under way, reads as before.
  for (const more of [{ displacedAt: null }, { displacedAt: at, state: 'IN_PROCEDURE' }]) {
    const [r] = await load(op(more));
    assert.notEqual(r.status.label, 'Needs a new time|À reprogrammer'); assert.match(r.sub, /\d\d:\d\d.*Room 1/);
  }
  hospital({ ...names, 'GET operations/operations/M14/cases': [op({ displacedAt: at })] });
  const paper = await SCREENS['w-inpatients'].actions['Theatre list'].load(c, null);
  assert.deepEqual([paper.lines[0][0], paper.lines[0][3]], ['', 'Needs a new time']);
});
