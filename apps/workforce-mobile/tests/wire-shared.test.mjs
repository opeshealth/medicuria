import test from 'node:test';
import assert from 'node:assert/strict';
import { app, hospital, ctx, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/shared.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const { stepKey, hospitalToday, typedDate } = await app('src/drawn/wire/util.ts');
const { buttonsOf } = await app('src/drawn/buttons.ts');
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const send = (a, values, row = null, c = ctx('nurse')) => a.submit({ values, row, key: KEY, ctx: c });
const row = (raw) => ({ id: 'x', title: 'x', raw });
const today = hospitalToday();
const far = '24/12/2030';
const refused = (status) => (e) => e.status === status;
const directory = { items: [{ id: U(1), userRef: 'staff-1', displayName: 'Me' }, { id: U(2), userRef: U(20), displayName: 'Other Nurse', department: 'Ward A' }, { id: U(3), userRef: null, displayName: 'No sign-in' }] };
const profile = { linked: true, employment: { id: U(1), staffNumber: 'S1', givenName: 'A', familyName: 'B' }, credentials: [] };

test('every shared page is wired or opens an existing screen, and homes stay with the desks', () => {
  const pages = ['w-patients', 'w-messages', 'w-my-workday', 'w-tasks', 'w-handover', 'w-incidents', 'w-team-roster', 'w-reports', 'w-stock-requests', 'w-help', 'w-emergency-status', 'w-emergency-access', 'w-casualty-board', 'w-staff-directory', 'w-gate-attendance', 'w-offline-sync', 'w-user-manual', 'w-about', 'w-my-shifts', 'w-my-leave', 'w-language-and-accessibility', 'px-consent', 'px-slips', 'w-print-documents', 'w-supplier360', 'w-gate-code', 'w-attendance', 'w-colours', 'perf', 'cert', 'w-report-a-fault', 'w-patient360', 'w-staff360'];
  for (const p of pages) { const w = SCREENS[p]; assert.ok(w, p); assert.ok(w.list || w.noList || w.page, `${p}: a list, a reason or a page`); }
  assert.deepEqual(HOME, {});
});
test('names and sample text of the drawing are never a working button', () => {
  for (const id of ['w-gate-attendance', 'w-about', 'w-staff-directory', 'w-gate-code', 'w-attendance'])
    for (const desk of Object.keys(SPEC.desks)) { const s = SPEC.screens[`${desk}:${id}`]; if (s) for (const b of buttonsOf(desk, id, s, 'page')) if (/Essomba|Ngo\b|Ndi|Fouda|preview$|Not yet provided|· \d/.test(b.label) && b.target.kind !== 'doc') assert.equal(b.target.kind, 'filter', b.label); }
});
test('rows of pages whose tabs hold sample text carry no tags, so the tabs stay hidden', async () => {
  hospital({ 'GET hr/hr/staff-directory': directory });
  assert.ok((await SCREENS['w-staff-directory'].list.load(ctx('nurse'))).every((r) => !r.tags));
});

test('my workday shows shifts and check-ins of today', async () => {
  hospital({ 'GET hr/hr/me/workday': { staffNumber: 'S1', date: today, shifts: [{ startsAt: `${today}T06:00:00Z`, endsAt: `${today}T14:00:00Z` }], attendance: [{ startsAt: `${today}T06:02:00Z`, endsAt: null }], onCall: [], lastGate: null } });
  const rows = await SCREENS['w-my-workday'].list.load(ctx('nurse', 'fr'));
  assert.equal(rows.length, 2);
  assert.match(rows[0].title, /07:00 – 15:00/);
  assert.equal(rows[1].status.label, 'At work|Au travail');
});
test('explaining a missed badge sends the corrected times to human resources', async () => {
  const calls = hospital({ 'POST hr/hr/me/requests': { id: U(9) } });
  const a = SCREENS['w-attendance'].actions['Explain a day or a missed badge'];
  await send(a, { 0: '01/12/2026', 1: 'Forgot to badge', 2: 'Rushed\nin', 3: '07:00', 4: '' });
  assert.deepEqual(calls[0].body, { kind: 'ATTENDANCE_CORRECTION', reason: 'Forgot to badge: Rushed in', workDate: '2026-12-01', clockIn: '07:00' });
  assert.equal(calls[0].key, KEY);
  assert.equal(a.check({ 0: far, 2: 'x' }, ctx('nurse')).length, 1);
});
test('asking to swap a shift sends my shift and the colleague; a refusal is thrown', async () => {
  const routes = { 'GET hr/hr/me/profile': profile, 'POST hr/hr/roster-swaps': { id: U(9) } }, calls = hospital(routes);
  const a = SCREENS['w-my-shifts'].rowActions['Ask to swap'], r = row({ id: U(5), startsAt: '2099-01-01T00:00:00Z' });
  await send(a, { 0: U(2), 1: 'Family event' }, r); await send(a, { 0: U(2), 1: 'Family event' }, r);
  const posts = calls.filter((c) => c.method === 'POST');
  assert.deepEqual(posts[0].body, { staffId: U(1), shiftId: U(5), colleagueStaffId: U(2), reason: 'Family event' });
  assert.deepEqual(posts[0], posts[1]);
  routes['POST hr/hr/roster-swaps'] = [409, { code: 'overlap' }];
  await assert.rejects(send(a, { 0: U(2), 1: 'Family event' }, r), refused(409));
});
test('from the team roster, the swap finds my own shift of that day, or says there is none', async () => {
  const day = '2026-12-30', routes = { 'GET hr/hr/me/profile': profile, [`GET hr/hr/staff/${U(1)}/work`]: { shifts: [{ id: U(6), startsAt: `${day}T07:00:00Z`, endsAt: `${day}T15:00:00Z` }], attendance: [], absences: [], totals: {} }, 'POST hr/hr/roster-swaps': {} };
  const calls = hospital(routes), a = SCREENS['w-team-roster'].rowActions['Ask to swap a shift'];
  await send(a, { 0: '30/12/2026', 1: 'Exam day' }, row({ staffId: U(2) }));
  assert.equal(calls.at(-1).body.shiftId, U(6));
  await assert.rejects(send(a, { 0: '31/12/2026', 1: 'Exam day' }, row({ staffId: U(2) })), refused(422));
});
test('leave: request, words for the status, and withdrawal only while waiting', async () => {
  const w = SCREENS['w-my-leave'], waiting = { id: U(7), leaveType: 'ANNUAL', fromDate: '2027-01-04', toDate: '2027-01-08', days: '5', status: 'SUBMITTED', version: 3 };
  const calls = hospital({ 'GET hr/hr/me/leave': { linked: true, leaveTypes: [{ id: U(8), code: 'ANNUAL', paid: true }], balances: [{ leaveType: 'ANNUAL', paid: true, balance: '18.0' }], requests: [waiting, { ...waiting, id: U(77), status: 'APPROVED' }] }, 'POST hr/hr/me/leave-requests': {}, [`POST hr/hr/me/leave-requests/${U(7)}/withdraw`]: {} });
  const rows = await w.list.load(ctx('nurse')), cancel = w.rowActions['Withdraw the request|Retirer la demande'];
  assert.equal(rows[0].title, 'Annual leave');
  assert.deepEqual(rows.map((r) => cancel.when(r)), [true, false]);
  assert.equal((await w.figures(ctx('nurse')))[0].value, '18');
  await send(w.actions['Request leave'], { 0: '04/01/2027', 1: '08/01/2027', 2: U(8) });
  assert.deepEqual(calls.at(-1).body, { leaveTypeId: U(8), fromDate: '2027-01-04', toDate: '2027-01-08' });
  assert.equal(w.actions['Request leave'].check({ 0: '08/01/2027', 1: '04/01/2027' }).length, 1);
  await send(cancel, { 0: 'Plans changed' }, rows[0]);
  assert.deepEqual(calls.at(-1).body, { expectedVersion: 3, reason: 'Plans changed' });
});
test('a sign-in without a staff record is told so', async () => {
  hospital({ 'GET hr/hr/me/leave': { linked: false } });
  await assert.rejects(SCREENS['w-my-leave'].list.load(ctx('nurse')), (e) => e.status === 422 && /not linked/.test(e.message));
});
test('payslips show FCFA and print their lines', async () => {
  hospital({ 'GET hr/hr/me/payslips': { linked: true, staff: { staffNumber: 'S1', givenName: 'A', familyName: 'B' }, items: [{ id: U(4), periodStart: '2026-11-01', periodEnd: '2026-11-30', currency: 'XAF', gross: '200000', totalDeductions: '20000', net: '180000', breakdown: [{ code: 'BASE_PAY', kind: 'EARNING', amount: '200000' }] }] } });
  const [r] = await SCREENS['px-slips'].list.load(ctx('nurse'));
  assert.match(r.sub, /180,000 FCFA/);
  const d = await SCREENS['px-slips'].rowActions['Preview and print payslip'].load(ctx('nurse'), r);
  assert.deepEqual(d.lines, [['Base pay', '200,000 FCFA']]);
});

const task = (o) => ({ taskId: U(30), description: 'Turn the patient', priority: 'ROUTINE', status: 'ASSIGNED', dueAt: '2026-12-24T08:00:00Z', version: 2, ...o });
test('tasks: my own, my department’s and those I gave are one list; a job without one of them still sees the rest', async () => {
  hospital({ 'GET clinical/clinical/nursing/my-tasks': { tasks: [task()] }, 'GET clinical/clinical/nursing/my-department-tasks': [403, {}], 'GET clinical/clinical/nursing/tasks-created-by-me': { tasks: [task(), task({ taskId: U(31), overdue: true })] }, 'GET hr/hr/staff-directory': directory });
  const rows = await SCREENS['w-tasks'].list.load(ctx('nurse')), done = SCREENS['w-tasks'].rowActions['Mark done'];
  assert.deepEqual(rows.map((r) => r.id), [U(30), U(31)]);
  assert.deepEqual(rows.map((r) => done.when(r)), [true, false]);
  assert.equal(rows[1].status.label, 'Overdue|En retard');
});
test('tasks: when every read is refused or one fails, it is not shown as empty', async () => {
  hospital({ 'GET clinical/clinical/nursing/my-tasks': [403, {}], 'GET clinical/clinical/nursing/my-department-tasks': [403, {}], 'GET clinical/clinical/nursing/tasks-created-by-me': [403, {}] });
  await assert.rejects(SCREENS['w-tasks'].list.load(ctx('hr')), refused(403));
  hospital({ 'GET clinical/clinical/nursing/my-tasks': { tasks: [] }, 'GET clinical/clinical/nursing/my-department-tasks': [500, {}], 'GET clinical/clinical/nursing/tasks-created-by-me': { tasks: [] } });
  await assert.rejects(SCREENS['w-tasks'].list.load(ctx('nurse')), refused(500));
});
test('mark done goes to the ward or the department service, with the version', async () => {
  const calls = hospital({ [`POST clinical/clinical/nursing/tasks/${U(30)}/perform`]: {}, [`POST clinical/clinical/nursing/department-tasks/${U(30)}/complete`]: [409, {}] });
  const a = SCREENS['w-tasks'].rowActions['Mark done'];
  await send(a, { 0: 'Done well' }, row(task({ from: 'mine' })));
  assert.deepEqual(calls[0].body, { commandId: KEY, expectedVersion: 2, note: 'Done well' });
  assert.equal(calls[0].key, KEY);
  await assert.rejects(send(a, { 0: 'Done' }, row(task({ from: 'dept' }))), refused(409));
});
test('stop repeating keeps the reason as a comment under its own key', async () => {
  const calls = hospital({ [`POST clinical/clinical/nursing/tasks/${U(30)}/stop-repeating`]: {}, [`POST clinical/clinical/nursing/tasks/${U(30)}/comments`]: {} });
  await send(SCREENS['w-tasks'].rowActions['Stop repeating'], { 0: 'Went home' }, row(task({ from: 'mine', repeatInterval: 'DAILY' })));
  assert.deepEqual(calls.map((c) => c.key), [KEY, stepKey(KEY, 1)]);
  assert.deepEqual(calls[1].body, { commandId: stepKey(KEY, 1), body: 'Went home' });
});
test('a new ward task and a new department task carry what each service needs', async () => {
  const calls = hospital({ [`POST clinical/clinical/nursing/wards/${U(40)}/tasks`]: {}, [`POST clinical/clinical/nursing/departments/${U(41)}/tasks`]: {} });
  const a = SCREENS['w-tasks'].actions['New task'], base = { 0: 'Check drip', 1: '24/12/2026', 2: 'Every 8 hours', 3: '08:00', 4: `ward:${U(40)}`, 5: 'urn:x|TURN', 6: `${U(2)}|${U(20)}`, 7: 'Urgent', 8: '3' };
  await send(a, base);
  assert.deepEqual(calls[0].body, { commandId: KEY, description: 'Check drip', priority: 'URGENT', dueAt: '2026-12-24T07:00:00.000Z', repeatInterval: 'EVERY_8H', repeatTotal: 3, categorySystem: 'urn:x', categoryCode: 'TURN', categoryDisplay: 'Check drip', assigneeId: U(20) });
  await send(a, { ...base, 2: 'Once', 4: `dept:${U(41)}`, 5: '', 8: '' });
  assert.deepEqual(calls[1].body, { commandId: KEY, description: 'Check drip', priority: 'URGENT', dueAt: '2026-12-24T07:00:00.000Z', assigneeStaffId: U(2) });
  assert.equal(a.check({ ...base, 4: `dept:${U(41)}` }).length, 1);
  assert.equal(a.check({ ...base, 8: '1' }).length, 1);
});

test('handover: a note to a named colleague; accepting needs "Yes"', async () => {
  const note = { noteId: U(50), toRole: 'COLLEAGUE', toUserId: 'staff-1', senderId: U(20), body: 'Bed 4 waits for blood', status: 'OPEN', createdAt: '2026-12-23T06:00:00Z', acknowledgedAt: null };
  const calls = hospital({ 'GET clinical/clinical/nursing/my-handovers': [403, {}], 'GET clinical/clinical/nursing/handover-notes': (c) => ({ notes: c.query.scope === 'inbox' ? [note] : [] }), 'GET hr/hr/staff-directory': directory, 'POST clinical/clinical/nursing/handover-notes': {}, [`POST clinical/clinical/nursing/handover-notes/${U(50)}/acknowledge`]: {} });
  const w = SCREENS['w-handover'], [r] = await w.list.load(ctx('nurse')), accept = w.rowActions['Accept handover'];
  assert.match(r.sub, /Other Nurse/);
  assert.equal(accept.when(r), true);
  assert.equal(accept.check({ 0: 'No' }).length, 1);
  await send(accept, { 0: 'Yes' }, r);
  assert.deepEqual(calls.at(-1).body, { commandId: KEY });
  await send(w.actions['Write handover'], { 0: 'Line one\nline two', 1: U(20) });
  assert.deepEqual(calls.at(-1).body, { commandId: KEY, toRole: 'COLLEAGUE', toUserId: U(20), body: 'Line one line two' });
});
test('the whole ward is offered only where there is a ward', async () => {
  const label = 'Hand over the whole ward|Transmettre tout le service';
  assert.ok(SCREENS['w-handover'].actions[label] && !SCREENS['reception:w-handover'].actions[label]);
  const calls = hospital({ 'POST clinical/clinical/nursing/handovers/ward': {} });
  await send(SCREENS['w-handover'].actions[label], { 0: U(40), 1: 'Quiet night', 2: 'Repeat vitals', 3: U(20) });
  assert.deepEqual(calls[0].body, { commandId: KEY, wardId: U(40), receiverId: U(20), generalMessage: 'Quiet night', situation: 'Quiet night', recommendation: 'Repeat vitals' });
});

const incident = (o) => ({ incidentId: U(60), number: 'INC-1', category: 'PATIENT_FALL', severity: 'MINOR', description: 'Slipped', reportedAt: '2026-12-23T06:00:00Z', reportedByMe: false, status: 'REPORTED', version: 1, ...o });
test('incidents: the unit’s when allowed, else my own; a report uses the service’s words', async () => {
  const calls = hospital({ 'GET clinical/clinical/incidents': (c) => (c.query.scope === 'unit' ? [403, {}] : { incidents: [incident()] }), 'POST clinical/clinical/incidents': {} });
  const w = SCREENS['w-incidents'], [r] = await w.list.load(ctx('nurse', 'fr'));
  assert.equal(r.title, 'Chute d’un patient · INC-1');
  await send(w.actions['Report an incident'], { 0: 'Medication error', 1: 'Wrong\ndose', 2: 'Tired', 3: 'No harm' });
  assert.deepEqual(calls.at(-1).body, { commandId: KEY, category: 'MEDICATION_ERROR', severity: 'NO_HARM', description: 'Wrong dose', whyItHappened: 'Tired' });
});
test('nobody closes the incident they reported, nor a closed one; a refusal is thrown', async () => {
  const a = SCREENS['w-incidents'].rowActions['Close after review'];
  assert.deepEqual([incident(), incident({ reportedByMe: true }), incident({ status: 'CLOSED' })].map((x) => a.when(row(x))), [true, false, false]);
  hospital({ [`POST clinical/clinical/incidents/${U(60)}/close`]: [403, {}] });
  await assert.rejects(send(a, { 0: 'Wet floor', 1: 'Signs' }, row(incident())), refused(403));
});
test('a fault is an equipment failure and says whether a patient is at risk', async () => {
  const calls = hospital({ 'POST clinical/clinical/incidents': {} });
  await send(SCREENS['w-report-a-fault'].actions['Report a fault|Signaler une panne'], { 0: 'Monitor off', 1: 'Yes', 2: 'No harm' });
  assert.deepEqual(calls[0].body, { commandId: KEY, category: 'EQUIPMENT_FAILURE', severity: 'NO_HARM', description: 'Monitor off (Can harm a patient: yes)' });
});

test('patient search takes a record number, a name, a birth date or a phone', async () => {
  const { searchBody } = await app('src/drawn/wire/shared/patients.ts');
  assert.deepEqual(['0A1B2C3D', 'Ngono Marie', 'Ngono 02/03/1990', '2/3/1990', '+237 677 00 11 22', '12', '45/45/1990'].map(searchBody),
    [{ recordPrefix: '0a1b2c3d' }, { legalName: 'Ngono Marie' }, { legalName: 'Ngono', dateOfBirth: '1990-03-02' }, { dateOfBirth: '1990-03-02' }, { phone: '+237677001122' }, null, null]);
  const calls = hospital({ 'POST clinical/clinical/patients/search': { items: [{ patientId: U(70), identityStatus: 'PROVISIONAL', revision: 1 }] }, 'GET clinical/clinical/patients/names': { items: [{ patientId: U(70), legalName: 'Test Person', dateOfBirth: null, estimatedAgeYears: 40, administrativeSex: null }] } });
  const [r] = await SCREENS['w-patients'].list.search.load(ctx('reception'), 'Test');
  assert.equal(r.title, 'Test Person');
  assert.deepEqual(r.tags, ['Provisional']);
  assert.match(r.sub, /Not recorded/);
  assert.equal(calls[1].query.ids, U(70));
});
test('a visit today sends the chosen place and says the number in the line', async () => {
  const calls = hospital({ 'POST clinical/triage/consultation-arrivals': { queueNumber: 12 } });
  const out = await send(SCREENS['w-patients'].rowActions['Start a visit today'], { 0: U(80) }, row({ patientId: U(70) }));
  assert.deepEqual(calls[0].body, { commandId: KEY, pointId: U(80), patientId: U(70) });
  assert.match(out.message, /12/);
});
test('the record opens for care staff only from this page', () => {
  const r = row({ patientId: U(70) });
  assert.equal(SCREENS['doctor:w-patients'].rowActions['Open the record'].href(r), `/(staff)/chart/${U(70)}`);
  assert.equal(SCREENS['w-patients'].rowActions['Open the record'].kind, 'missing');
});
test('consent is what the person answered; the relative is named only when a relative decides', async () => {
  const calls = hospital({ 'POST privacy/privacy/care-consents': {} }), a = SCREENS['px-consent'].rowActions['Patient consent'];
  await send(a, { 0: 'Agrees to care', 1: 'The patient', 2: '', 3: '' }, row({ patientId: U(70) }));
  await send(a, { 0: 'Refuses care', 1: 'A relative', 2: 'Test Relative', 3: 'Mother' }, row({ patientId: U(70) }));
  assert.deepEqual(calls[0].body, { subjectRef: U(70), decision: 'GIVEN', givenBy: 'PATIENT', language: 'en' });
  assert.deepEqual(calls[1].body, { subjectRef: U(70), decision: 'REFUSED', givenBy: 'RELATIVE', giverName: 'Test Relative', giverRelationship: 'Mother', language: 'en' });
});

const mail = (o) => ({ item_id: U(90), title: 'Hello', body: 'Hello there', sender_ref: `staff:${U(20)}`, state: 'DELIVERED', created_at: '2026-12-23T06:00:00Z', read_at: null, ...o });
test('messages: unread, read and sent; a job without the sent list still sees the inbox', async () => {
  const routes = { 'GET operations/operations/connectors/M37/inbox': [mail(), mail({ item_id: U(91), read_at: '2026-12-23T07:00:00Z', created_at: '2026-12-22T06:00:00Z' })], 'GET operations/operations/connectors/M37/sent': [200, [mail({ item_id: U(92), created_at: '2026-12-21T06:00:00Z', recipient_ref: `staff:${U(20)}` })]], 'GET hr/hr/staff-directory': directory };
  hospital(routes);
  assert.deepEqual((await SCREENS['w-messages'].list.load(ctx('doctor'))).map((r) => r.tags[0]), ['Unread', 'Read', 'Sent']);
  routes['GET operations/operations/connectors/M37/sent'] = [403, {}];
  assert.equal((await SCREENS['w-messages'].list.load(ctx('hr'))).length, 2);
});
test('a message and a reply go to the person, with the key; a refusal is thrown', async () => {
  const routes = { 'POST operations/operations/connectors/M37/compose': {} }, calls = hospital(routes), w = SCREENS['w-messages'];
  await send(w.actions['New message'], { 0: U(20), 1: 'Please come' });
  await send(w.rowActions.Reply, { 0: 'On my way' }, row(mail({ sent: false })));
  assert.deepEqual(calls[0].body, { recipientRef: `staff:${U(20)}`, title: 'Please come', body: 'Please come', severity: 'MEDIUM', locale: 'en', commandId: KEY });
  assert.equal(calls[1].body.recipientRef, `staff:${U(20)}`);
  routes['POST operations/operations/connectors/M37/compose'] = [403, {}];
  await assert.rejects(send(w.actions['New message'], { 0: U(20), 1: 'x' }), refused(403));
});

const B = 'operations/operations/M22/stores/requests';
const req = (o) => ({ requestNo: 'SR-1', unitCode: 'WARD', status: 'ISSUED', priority: 'ROUTINE', neededBy: '2026-12-24', createdAt: '2026-12-23T06:00:00Z', lineCount: 2, firstTitle: 'Gloves', version: 4, ...o });
const lines = [{ lineNo: 1, stockItemId: U(1), title: 'Gloves', quantityRequested: 10, quantityIssued: 10 }, { lineNo: 2, stockItemId: U(2), title: 'Syringes', quantityRequested: 5, quantityIssued: 5 }];
test('a stock request is created and submitted in one go', async () => {
  const calls = hospital({ [`POST ${B}`]: {} });
  await send(SCREENS['w-stock-requests'].actions['New request'], { 0: U(1), 1: '10', 2: 'Urgent', 3: 'WARD', 4: '24/12/2026', 5: 'Low stock' });
  assert.deepEqual(calls[0].body, { unitCode: 'WARD', neededBy: '2026-12-24', priority: 'URGENT', reason: 'Low stock', lines: [{ stockItemId: U(1), quantity: 10 }], submit: true, commandId: KEY });
});
test('receipt sends every line, so an item that arrived is never counted as missing', async () => {
  const calls = hospital({ [`GET ${B}/SR-1`]: { ...req(), lines }, [`POST ${B}/SR-1/receipt`]: {} }), a = SCREENS['w-stock-requests'].rowActions['Confirm receipt'];
  await send(a, { 0: 'Everything that was sent' }, row(req()));
  assert.deepEqual(calls.at(-1).body, { lines: [{ lineNo: 1, quantityReceived: 10 }, { lineNo: 2, quantityReceived: 5 }], shortReason: null, expectedVersion: 4, commandId: KEY });
  await send(a, { 0: 'Less than was sent', 1: '2', 2: '3', 3: 'Two broken' }, row(req()));
  assert.deepEqual(calls.at(-1).body.lines, [{ lineNo: 1, quantityReceived: 10 }, { lineNo: 2, quantityReceived: 3 }]);
  assert.equal(calls.at(-1).body.shortReason, 'Two broken');
  assert.equal(a.when(row(req({ status: 'RECEIVED' }))), false);
});
test('sending a draft again after a lost answer repeats exactly the same command', async () => {
  let now = { ...req({ status: 'DRAFT', version: 1 }), reason: 'Old reason', lines };
  const calls = hospital({ [`GET ${B}/SR-1`]: () => now, [`POST ${B}/SR-1/draft`]: () => { now = { ...now, version: 2, reason: 'New reason' }; return {}; }, [`POST ${B}/SR-1/submit`]: () => { now = { ...now, version: 3, status: 'SUBMITTED' }; return {}; } });
  const a = SCREENS['w-stock-requests'].rowActions.Submit, r = row(req({ status: 'DRAFT', version: 1 }));
  await send(a, { 0: 'New reason' }, r); await send(a, { 0: 'New reason' }, r);
  const sent = calls.filter((c) => c.path.endsWith('/submit'));
  assert.deepEqual(sent[0].body, { expectedVersion: 2, commandId: KEY });
  assert.deepEqual(sent[1], sent[0]);
  assert.equal(calls.filter((c) => c.path.endsWith('/draft')).length, 1);
});

test('a draft whose sending was refused keeps a reason corrected afterwards', async () => {
  let now = { ...req({ status: 'DRAFT', version: 1 }), reason: 'Old reason', lines }, refused = true;
  const calls = hospital({ [`GET ${B}/SR-1`]: () => now, [`POST ${B}/SR-1/draft`]: (c) => { now = { ...now, version: now.version + 1, reason: c.body.reason }; return {}; }, [`POST ${B}/SR-1/submit`]: () => { if (refused) { refused = false; return [409, { error: 'invalid_transition' }]; } return {}; } });
  const a = SCREENS['w-stock-requests'].rowActions.Submit, r = row(req({ status: 'DRAFT', version: 1 }));
  await assert.rejects(send(a, { 0: 'New reason' }, r));
  await send(a, { 0: 'Better reason' }, r);
  assert.equal(now.reason, 'Better reason');
  assert.deepEqual(calls.filter((c) => c.path.endsWith('/submit')).map((c) => c.body.expectedVersion), [2, 3]);
});

test('reporting a problem sends the words and gives the number back', async () => {
  const calls = hospital({ 'POST reliability/reliability/support-requests': { number: 'S-7' } });
  assert.match((await send(SCREENS['w-help'].actions['Report a problem|Signaler un problème'], { 0: 'The page is blank' })).message, /S-7/);
  assert.deepEqual([calls[0].body, calls[0].key], [{ description: 'The page is blank' }, KEY]);
});
test('declaring an incident: fire is an alert, mass casualty the highest level; the colour of a casualty is changed with its version', async () => {
  const calls = hospital({ 'POST operations/operations/M29/emergency-status': {}, [`POST operations/operations/M29/casualties/${U(95)}/commands`]: {} }), a = SCREENS['w-emergency-status'].rowActions['Declare an incident'];
  await send(a, { 0: 'Fire', 1: 'Kitchen fire' }, row({ version: 2, level: 'NORMAL' }));
  assert.deepEqual(calls[0].body, { level: 'ALERT', kind: 'FIRE', incident: 'Kitchen fire', expectedVersion: 2, reason: 'Kitchen fire', commandId: KEY });
  await send(a, { 0: 'Mass casualty', 1: 'Bus crash' }, row({ version: 2, level: 'NORMAL' }));
  assert.equal(calls[1].body.level, 'MASS_CASUALTY');
  await send(SCREENS['w-casualty-board'].rowActions['Update casualty'], { 0: 'Black' }, row({ casualtyId: U(95), version: 1 }));
  assert.deepEqual(calls[2].body, { action: 'TRIAGE', triageTag: 'DEAD', expectedVersion: 1, commandId: KEY });
});
test('a certificate is sent for checking and can be withdrawn', async () => {
  const calls = hospital({ 'POST hr/hr/me/credentials': {}, [`POST hr/hr/me/credentials/${U(96)}/withdraw`]: {} });
  await send(SCREENS.cert.actions['Add a certificate'], { 0: 'First aid', 1: '24/12/2027', 2: 'Certificate', 3: 'Red Cross', 4: '' });
  assert.deepEqual(calls[0].body, { kind: 'CERTIFICATE', title: 'First aid', issuer: 'Red Cross', expiresOn: '2027-12-24' });
  await send(SCREENS.cert.rowActions['Withdraw it|Le retirer'], {}, row({ id: U(96), version: 1, status: 'PENDING' }));
  assert.deepEqual(calls[1].body, { expectedVersion: 1 });
});
test('attendance puts the month in days: late, missing check-in, absent', async () => {
  const { attendance } = await app('src/drawn/wire/shared/work.ts');
  hospital({ 'GET hr/hr/me/profile': profile, [`GET hr/hr/staff/${U(1)}/work`]: { shifts: [{ id: 'a', startsAt: `${today}T07:00:00Z`, endsAt: `${today}T15:00:00Z`, minutesLate: 12, withoutClockRecord: false }], attendance: [{ id: 'b', workDate: today, clockIn: `${today}T07:12:00Z`, clockOut: null, status: 'OPEN' }], absences: [], totals: { minutesWorked: 125, lateArrivals: 1 } } });
  const v = await attendance(ctx('nurse'));
  assert.deepEqual([v.days[0].state, v.days[0].late, v.figures[0].value], ['Late|En retard', 12, '2 h 05']);
  assert.ok(typedDate(v.from).startsWith('01/'));
});
test('the poster has a line for each colour of the guide, in both languages', async () => {
  const a = SCREENS['w-colours'].actions['Preview and print poster'];
  const [e, f] = [await a.load(ctx('nurse')), await a.load(ctx('nurse', 'fr'))];
  assert.equal(e.lines.length, 13); assert.equal(e.lines[0][1], 'Red'); assert.equal(f.lines[0][1], 'Rouge');
});
test('entries waiting on the phone: a word for each, a refused one stands out, and sending says what is left', async () => {
  const real = globalThis.setInterval;
  globalThis.setInterval = (...a) => { const t = real(...a); t.unref(); return t; }; // the resend timer must not keep this test running
  try {
    const offline = await app('src/api/offline.ts');
    (await app('src/shell/session.ts')).setStaffSession(null, null, 'staff-1');
    await offline.enqueue({ cid: KEY, method: 'POST', path: `queue/${U(1)}/vitals`, body: {}, born_at: Date.now() });
    const [r] = await SCREENS['w-offline-sync'].list.load(ctx('nurse'));
    assert.deepEqual([r.title, r.status.label], ['Vital signs', 'Waiting to be sent|En attente d’envoi']);
    const out = await send(SCREENS['w-offline-sync'].rowActions['Send now'], {}, r);
    assert.equal(out.kind, 'queued'); // nothing can send here, so it must not claim to be sent
  } finally { globalThis.setInterval = real; }
});
test('patient names: the ids go with plain commas, the only form the registry reads', async () => {
  const { patientNames } = await app('src/drawn/wire/shared/common.ts');
  hospital({ 'GET clinical/clinical/patients/names': { items: [] } });
  const real = globalThis.fetch; let url = '';
  globalThis.fetch = (u, i) => { url = String(u); return real(u, i); };
  await patientNames([U(1), U(2)]);
  assert.ok(url.includes(`ids=${U(1)},${U(2)}`), url);
});
