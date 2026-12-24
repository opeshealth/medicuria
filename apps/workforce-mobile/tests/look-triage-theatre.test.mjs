/** Emergency and theatre pages, looked at one by one against the drawing (24 December 2026). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/ward.ts');
const P = '11111111-1111-4111-8111-111111111111', C = '22222222-2222-4222-8222-222222222222', X = '44444444-4444-4444-8444-444444444444', W = '55555555-5555-4555-8555-555555555555';
const O = 'operations/operations/M14', B = 'clinical/triage/emergency';
const NAMES = { 'GET clinical/clinical/patients/names': { items: [{ patientId: P, legalName: 'Test Person', dateOfBirth: '1990-01-01', administrativeSex: 'female' }] } };
const posts = (calls) => calls.filter((c) => c.method === 'POST');
const triage = (stage, o = {}) => ({ patientId: P, caseId: C, stage, revision: 4, arrivedAt: '2026-01-05T21:20:00Z', emergency: true, priorityCode: null, visitReason: null, ...o });
const queue = (items) => ({ 'GET clinical/triage/facility-queue': ({ query }) => ({ items: query.view === 'FACILITY_QUEUE' ? items : [] }) });

test('emergency patients: somebody who arrived on another day is shown with the date, today only the hour', async () => {
  hospital({ ...NAMES, ...queue([triage('WAITING'), triage('WAITING', { caseId: X, arrivedAt: new Date().toISOString() })]) });
  const [old, now] = await SCREENS['w-er-patients'].list.load(ctx('emergency', 'fr'));
  assert.match(old.sub, /arrivé le 05\/01\/2026 22:20/);
  assert.match(now.sub, /arrivé à \d\d:\d\d/);
});
test('emergency patients: who is expected by ambulance is on the page the home line opens, and is nobody’s record yet', async () => {
  hospital({ ...NAMES, ...queue([]), [`GET ${B}/pre-alerts`]: { preAlerts: [{ alertId: X, what: 'Road accident, two people', from: 'Fire service', expectedAt: '2026-12-24T10:00:00Z', outcome: null }, { alertId: C, what: 'Old', from: 'x', expectedAt: '2026-12-24T10:00:00Z', outcome: 'ARRIVED' }] } });
  const page = SCREENS['w-er-patients'], list = await page.list.load(ctx('emergency'));
  assert.deepEqual(list.map((r) => [r.id, r.title, r.status.label]), [[X, 'Road accident, two people', 'Expected|Attendu']]);
  assert.match(list[0].sub, /Fire service/);
  assert.equal(Object.entries(page.rowActions).find(([l]) => l.startsWith('Open full profile'))[1].when(list[0]), false);
  assert.equal((await page.actions['Leaving the department'].fields[0].options(ctx('emergency'), null)).length, 0, 'an expected person cannot leave');
  assert.equal((await SCREENS['w-er-observation'].list.load(ctx('emergency'))).length, 0);
});
test('emergency patients: a confirmed departure leaves the list even while the triage case is open', async () => {
  const at = (o) => ({ ...NAMES, ...queue([triage('ASSESSED')]), [`GET ${B}/board`]: { cases: [{ caseId: C, patientId: P, outcome: 'DISCHARGED', ...o }] } });
  hospital(at({ outcomeConfirmedAt: null }));
  assert.deepEqual((await SCREENS['w-er-patients'].list.load(ctx('emergency'))).map((r) => r.tags), [['Leaving']]);
  hospital(at({ outcomeConfirmedAt: '2026-12-24T10:00:00Z' }));
  assert.equal((await SCREENS['w-er-patients'].list.load(ctx('emergency'))).length, 0);
});
test('a declaration never says that everybody saw it', async () => {
  hospital({ 'GET operations/operations/M29/emergency-status': { level: 'NORMAL', version: 3, canDeclare: true }, 'POST operations/operations/M29/emergency-status': { level: 'ALERT', version: 4 } });
  const r = await SCREENS['w-er-mass'].actions['Declare incident alert'].submit({ values: { 0: 'ROAD_TRAFFIC', 1: 'Bus crash', 2: '', 3: '' }, row: null, key: KEY, ctx: ctx('emergency') });
  assert.doesNotMatch(r.message, /everyone|tout le monde/i);
  assert.match(r.message, /Call|Appelez/);
});
test('casualty list paper: the columns of the drawing', async () => {
  const { casualtyBoard, TAG_TEXT, DISPOSITION_TEXT } = await app('src/emergency/api.ts');
  const calls = hospital({});
  await casualtyBoard().catch(() => null);
  const disposition = Object.keys(DISPOSITION_TEXT.en)[0];
  hospital({ [`GET ${calls[0].path}`]: { casualties: [{ casualtyId: X, tag: 'T-001', triageTag: 'IMMEDIATE', sex: 'MALE', estimatedAge: 40, description: 'Leg wound', disposition, registeredAt: '2026-12-24T08:00:00Z' }] } });
  const d = await SCREENS['w-er-mass'].actions['Print casualty list'].load(ctx('emergency'), null);
  assert.deepEqual(d.head.slice(0, 4).map((h) => h.split('|')[0]), ['Tag', 'Sex', 'Priority', 'Place']);
  assert.deepEqual(d.lines, [['T-001', 'Male', TAG_TEXT.en.IMMEDIATE, DISPOSITION_TEXT.en[disposition], 'Leg wound']]);
});

const op = (o = {}) => ({ caseId: C, patientRef: P, procedureCode: 'APPENDIX', laterality: 'RIGHT', surgeonId: W, priority: 'URGENT', roomCode: 'OT1', scheduledStart: new Date().toISOString(), scheduledEnd: new Date().toISOString(), state: 'BOOKED', version: 2, readinessConfirmed: false, ...o });
const world = (...list) => ({ ...NAMES, [`GET ${O}/cases`]: ({ query }) => list.filter((c) => c.state === query.state), [`GET ${O}/config`]: [{ kind: 'PROCEDURE', code: 'APPENDIX', labelEn: 'Appendix', labelFr: 'Appendice', status: 'ACTIVE' }, { kind: 'ROOM', code: 'OT1', labelEn: 'Theatre 1', labelFr: 'Bloc 1', status: 'ACTIVE' }, { kind: 'X', code: 'Z', labelEn: '', labelFr: '', status: 'ACTIVE' }], 'GET hr/hr/staff-directory': { items: [{ userRef: W, displayName: 'Dr Test', role: 'Surgeon' }] } });

test('booking: a patient already in theatre is not "not ready"', async () => {
  hospital(world(op({ state: 'IN_PROCEDURE' }), op({ caseId: X })));
  const rows = await SCREENS['w-th-booking'].list.load(ctx('theatre'));
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.tags])), { [C]: ['Booked', 'Ready'], [X]: ['Booked', 'Not ready'] });
});
test('an operation whose room an emergency took waits for a new time: its old time is not shown as if it stood', async () => {
  hospital(world(op({ state: 'PRE_OP_VERIFIED', displacedAt: '2026-12-24T08:00:00Z' })));
  const [r] = await SCREENS['w-theatre-list'].list.load(ctx('theatre'));
  assert.equal(r.status.label.split('|')[0], 'Needs a new time');
  assert.equal(r.status.tone, 'bad');
  assert.doesNotMatch(r.sub, /\d\d:\d\d|Theatre 1/);
  assert.ok(!r.tags.includes('Booked'));
});
test('theatre list: sign-in is offered before the operation, not during or after it', () => {
  const { when } = SCREENS['w-theatre-list'].rowActions['Sign in'];
  assert.deepEqual(['BOOKED', 'PRE_OP_VERIFIED', 'IN_PROCEDURE', 'RECOVERY'].map((state) => when({ id: C, title: '', raw: { state } })), [true, true, false, false]);
});
test('theatre list paper: time, patient, procedure and surgeon, as drawn', async () => {
  hospital(world(op()));
  const d = await SCREENS['w-th-booking'].actions['Print theatre list'].load(ctx('theatre'), null);
  assert.deepEqual(d.head.slice(0, 4).map((h) => h.split('|')[0]), ['Time', 'Patient', 'Procedure', 'Surgeon']);
  assert.deepEqual(d.lines[0].slice(1, 4), ['Test Person', 'Appendix · Right · Theatre 1', 'Dr Test']);
  assert.equal(d.lines[0].length, d.head.length);
});
test('theatre home: "In theatre now" opens the page of that name', async () => {
  hospital({ [`GET ${O}/cases`]: [op({ state: 'IN_PROCEDURE' })], [`GET ${O}/cssd/cycles`]: { items: [] }, [`GET ${O}/cssd/sets`]: { items: [] } });
  assert.deepEqual((await HOME.theatre(ctx('theatre'))).map((l) => l.screen), ['w-in-theatre-now']);
});
test('anaesthesia chart: top above bottom, and never a time that is still to come', () => {
  const { check } = SCREENS['w-anaesthesia-records'].rowActions['Record observation'], v = { 0: '110', 1: '70', 2: '80', 3: '99', 4: '', 5: '00:00' };
  assert.deepEqual(check(v, ctx('theatre'), null), []);
  assert.equal(check({ ...v, 0: '70', 1: '110' }, ctx('theatre'), null).length, 1);
});
test('anaesthesia chart: 23:50 written just after midnight is yesterday’s; 15:00 written in the morning is refused', async () => {
  const { chartTime } = await app('src/drawn/wire/ward/theatre.ts');
  assert.equal(chartTime('23:50', new Date('2026-12-23T23:10:00Z')), '2026-12-23T22:50:00.000Z');
  assert.equal(chartTime('15:00', new Date('2026-12-24T08:00:00Z')), null);
  assert.equal(chartTime('09:00', new Date('2026-12-24T08:01:00Z')), '2026-12-24T08:00:00.000Z');
});

const set = (o) => ({ setId: X, code: 'S-1', name: 'Minor set', pieces: 12, version: 5, reservedCaseId: null, ...o });
test('instrument sets: a set past its date is not shown as sterile, and it and a set aside can go back to cleaning', async () => {
  const past = set({ state: 'STERILE', sterileUntil: '2020-01-01' });
  for (const s of [past, set({ state: 'QUARANTINE', sterileUntil: null })]) {
    const calls = hospital({ [`GET ${O}/cssd/sets`]: { items: [s] }, [`POST ${O}/cssd/sets/${X}/advance`]: { state: 'DIRTY' } });
    const page = SCREENS['w-th-sets'], form = page.actions['Move a set'], [r] = await page.list.load(ctx('theatre')), [o] = await form.fields[0].options(ctx('theatre'), null);
    assert.deepEqual([r.status.tone, r.tags], ['bad', []]);
    assert.deepEqual(form.check({ 0: o.value, 1: 'Used', 7: 'Complete' }, ctx('theatre'), null), []);
    assert.equal(form.check({ 0: o.value, 1: 'Issued to theatre' }, ctx('theatre'), null).length, 1);
    await form.submit({ values: { 0: o.value, 1: 'Used', 7: 'Complete' }, row: null, key: KEY, ctx: ctx('theatre') });
    assert.equal(posts(calls)[0].body.to, 'DIRTY');
  }
  hospital({ [`GET ${O}/cssd/sets`]: { items: [set({ state: 'STERILE', sterileUntil: '2099-01-01' })] } });
  assert.deepEqual((await SCREENS['w-th-sets'].list.load(ctx('theatre')))[0].tags, ['Sterile']);
});
test('sterilisers: one out of service is not offered for a cycle, and says so for a test', async () => {
  const a = SCREENS['w-th-sets'].actions, field = (l) => a[l].fields[0].options(ctx('theatre'), null);
  hospital({ [`GET ${O}/cssd/sterilisers`]: { items: [{ sterilizerId: X, name: 'Autoclave 1', state: 'IN_SERVICE' }, { sterilizerId: C, name: 'Autoclave 2', state: 'OUT_OF_SERVICE' }] } });
  assert.deepEqual((await field('Start a cycle')).map((o) => o.value), [X]);
  assert.deepEqual((await field('Take out of service')).map((o) => o.value), [X]);
  assert.match((await field('Record a test'))[1].label, /out of service/);
  hospital({ [`GET ${O}/cssd/sterilisers`]: { items: [{ sterilizerId: C, name: 'Autoclave 2', state: 'OUT_OF_SERVICE' }] } });
  await assert.rejects(field('Start a cycle'), /Every steriliser is out of service/);
});
test('refusals of these desks are said in plain words', async () => {
  hospital({ [`POST ${B}/pre-alerts`]: [409, { code: 'over_setting' }], [`POST ${O}/cssd/sets/${X}/advance`]: [409, { error: 'm14_cssd_invalid_set_transition' }] });
  await assert.rejects(SCREENS['w-er-patients'].actions['Record a pre-alert'].submit({ values: { 0: 'a', 1: '900', 2: 'b' }, row: null, key: KEY, ctx: ctx('emergency') }), /minutes/);
  await assert.rejects(SCREENS['w-th-sets'].actions['Move a set'].submit({ values: { 0: `${X}~5~12~DIRTY~`, 1: 'Cleaned', 2: 'By hand' }, row: null, key: KEY, ctx: ctx('theatre') }), /already moved on/);
  assert.equal(SCREENS['w-th-sets'].actions['New set'].check({ 0: 'a', 1: '900' }).length, 1);
});

// ---- the full pages of the theatre: an operation whose room an emergency took
const source = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
test('the rule for a displaced operation exists once', () => {
  assert.doesNotMatch(source('src/drawn/wire/ward/theatre.ts'), /displacedAt/);
  assert.match(source('src/drawn/wire/ward/theatre.ts'), /needsNewTime/);
});
test('the operation’s own page and today’s list say that a new time is needed, not the old time and room', async () => {
  const { en, fr } = await app('src/theatre/i18n.ts');
  assert.deepEqual([en.needsNewTime, fr.needsNewTime], ['Needs a new time', 'À reprogrammer']);
  const list = source('app/(staff)/theatre.tsx'), page = source('app/(staff)/theatre/[id].tsx');
  for (const s of [list, page]) {
    assert.match(s, /const waits = needsNewTime\(c\)/);
    assert.match(s, /label: t\.time, value: waits \? t\.needsNewTime :/);
    assert.match(s, /label: t\.room, value: waits \? '—' :/);
  }
  assert.match(list, /today\?\.filter\(\(c\) => !needsNewTime\(c\)\)/, 'not under "Scheduled today"');
  assert.match(list, /today\?\.filter\(needsNewTime\)/, 'under "Waiting for a room and time"');
});
test('sign-in stays on a displaced operation: the service keeps and accepts its checks, only the start is refused', () => {
  const c = { state: 'BOOKED', displacedAt: '2026-12-24T08:00:00Z' };
  assert.equal(SCREENS['w-theatre-list'].rowActions['Sign in'].when({ id: C, title: '', raw: c }), true);
});

test('the first triage priority is red at every step, in both languages; the next ones are not', async () => {
  const { rowTone } = await app('src/drawn/icons.ts');
  const labels = [{ code: 'P1', rank: 1, labelEn: 'Red', labelFr: 'Rouge' }, { code: 'P2', rank: 2, labelEn: 'Orange', labelFr: 'Orange' }];
  const one = (caseId, o) => triage('ASSESSED', { caseId, emergency: false, ...o });
  for (const lang of ['en', 'fr']) {
    hospital({ ...NAMES, 'GET clinical/triage/acuity-policy': { active: { labels } } });
    const { caseRows } = await app('src/drawn/wire/ward/nurse.ts');
    const list = await caseRows([one(C, { priorityCode: 'P1' }), one(X, { priorityCode: 'P2' }), one(W, { manualEscalation: true })], ctx('nurse', lang));
    assert.deepEqual(list.map((r) => !!r.urgent), [true, false, true], lang);
    assert.equal(rowTone(list[0]), 'bad');
  }
});

test('an urgent laboratory request is red in both languages until its result is out; a routine one is not', async () => {
  const { SCREENS: LAB } = await app('src/drawn/wire/lab.ts'), S = 'GET clinical/clinical/lab/orders/status/';
  const o = (orderId, priority) => ({ orderId, patientId: P, status: 'ACCEPTED', priority, version: 1, requestedAt: '2026-12-23T07:00:00Z', testCodes: ['FBC'] });
  for (const lang of ['en', 'fr']) {
    hospital({ ...NAMES, [`${S}RECOLLECT_REQUIRED`]: { orders: [] }, [`${S}ACCEPTED`]: { orders: [o('a', 'ROUTINE'), o('b', 'URGENT')] }, [`${S}REQUESTED`]: { orders: [] } });
    assert.deepEqual((await LAB.collect.list.load(ctx('lab', lang))).map((r) => [r.id, r.urgent]), [['b', true], ['a', false]], lang);
  }
});
