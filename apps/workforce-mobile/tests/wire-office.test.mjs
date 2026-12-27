/** Office desks (administration, human resources, payroll, director): lists read real answers, forms send exactly what the services take. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/office.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const { byPerson } = await app('src/drawn/wire/office/attendance.ts');
const { reasonCode, lasted } = await app('src/drawn/wire/office/admin.ts');
const { monthly } = await app('src/drawn/wire/office/payroll.ts');
const page = (items) => ({ items, page: 0, size: 100, total: items.length });
const row = (raw, title = 'Test Person') => ({ id: raw.id, title, raw });
const send = (wire, values, r = null, key = KEY, desk = 'hr') => wire.submit({ values, row: r, key, ctx: ctx(desk) });
const NAME = { staffNumber: 'S-1', givenName: 'Test', familyName: 'Person' };
/** Every command: exact method, path and body; the same key on a retry; a refusal reaches the person. */
async function command(name, wire, values, r, method, path, body) {
  let calls = hospital({ [`${method} ${path}`]: { id: 'new', version: 1 } });
  await send(wire, values, r); await send(wire, values, r);
  const sent = calls.filter((c) => c.method === method);
  assert.deepEqual(sent.map((c) => `${c.service ?? ''}${c.path}`.endsWith(path) || path.endsWith(c.path)), [true, true], name);
  assert.deepEqual(sent[0].body ?? null, body, name);
  assert.deepEqual(sent[1].body ?? null, body, `${name}: retry`);
  assert.equal(sent[0].key, KEY); assert.equal(sent[1].key, KEY);
  for (const refusal of [[403, { error: 'decider_must_be_independent' }], [409, { error: 'version_conflict' }], [422, { error: 'validation_failed' }]]) {
    calls = hospital({ [`${method} ${path}`]: refusal });
    await assert.rejects(send(wire, values, r), (e) => e.message.length > 0, `${name}: ${refusal[0]} must be shown`);
  }
}

/** The pay registers read by the inbox and by the director's page, all empty. */
const PAYQ = Object.fromEntries(['periods', 'advances', 'payment-account-changes', 'staff-records', 'final-settlements', 'pay-grades', 'part-month-pay', 'declarations'].map((k) => [`GET hr/hr/${k}`, page([])]));
const DESKS = ['admin', 'hr', 'payroll', 'director'];
const en = (x) => x.split('|')[0];
test('every drawn button of an office page works or says why not', () => {
  const left = [];
  for (const desk of DESKS) for (const [id, drawn] of Object.entries(SPEC.screens).filter(([k]) => k.startsWith(`${desk}:`))) {
    const w = SCREENS[id] ?? SCREENS[id.slice(desk.length + 1)];
    if (!w) continue;
    for (const [part, buttons] of [['actions', drawn.buttons], ['rowActions', drawn.rowButtons]]) for (const b of buttons)
      if ((b.form || b.doc || b.docTitle) && b.doc !== 'gp' && !Object.keys(w[part] ?? {}).some((k) => en(k) === en(b.label))) left.push(`${id} ${part} ${b.label}`);
  }
  assert.deepEqual(left, []);
});
test('extra buttons and reasons are in both languages', () => {
  for (const [k, w] of Object.entries(SCREENS)) {
    const drawn = Object.entries(SPEC.screens).filter(([id]) => id === k || (!k.includes(':') && id.endsWith(`:${k}`))).map(([, x]) => x);
    assert.ok(drawn.length, k);
    for (const [part, map] of [['buttons', w.actions], ['rowButtons', w.rowActions]]) for (const [label, a] of Object.entries(map ?? {})) {
      assert.ok(label.includes('|') || drawn.some((x) => x[part].some((b) => en(b.label) === label)), `${k}: ${label}`);
      if (a.kind === 'missing') assert.match(a.why, /^[^|]+\|[^|]+$/, `${k}: ${label}`);
      for (const f of a.fields ?? []) assert.match(f.l, /^[^|]+\|[^|]+$/, `${k}: ${label}: ${f.l}`);
    }
  }
});
test('no example person of the drawing can show', async () => {
  assert.equal(typeof SCREENS['w-attendance-all'].page, 'function');
  assert.equal(SCREENS['w-attendance-all'].list, undefined);
  hospital({ 'GET hr/hr/staff': page([{ id: 'a', ...NAME, status: 'ACTIVE', version: 1 }]) });
  const [r] = await SCREENS['hr:w-staff-records'].list.load(ctx('hr'));
  assert.equal(r.title, 'Test Person'); assert.equal(r.status.tone, 'ok'); assert.deepEqual(r.tags, ['Active']);
});
test('leave: listed, approved and refused', async () => {
  const w = SCREENS['w-leave-requests'], leave = { id: 'l1', ...NAME, leaveType: 'ANNUAL', paid: true, fromDate: '2026-12-01', toDate: '2026-12-04', days: '4', status: 'SUBMITTED', version: 2 };
  hospital({ 'GET hr/hr/leave-requests': (c) => page(c.query?.status === 'APPROVED' ? [] : [leave]) });
  const rows = await w.list.load(ctx('hr'));
  assert.equal(rows[0].title, 'Test Person'); assert.match(rows[0].sub, /Annual leave/); assert.ok(w.rowActions.Approve.when(rows[0]));
  const path = 'hr/hr/leave-requests/l1/decision';
  await command('approve', w.rowActions.Approve, { 0: 'A colleague' }, rows[0], 'POST', path, { expectedVersion: 2, approve: true, note: 'Covered by: A colleague' });
  await command('refuse', w.rowActions.Refuse, { 0: 'Too few staff' }, rows[0], 'POST', path, { expectedVersion: 2, approve: false, note: 'Too few staff' });
});
test('deciding for oneself is refused in plain words', async () => {
  hospital({ 'POST hr/hr/leave-requests/l1/decision': [422, { error: 'decider_is_subject' }] });
  await assert.rejects(send(SCREENS['w-leave-requests'].rowActions.Approve, { 0: 'x' }, row({ id: 'l1', version: 1 })), (e) => /yourself|own/i.test(e.message) && /\s/.test(e.message));
});
test('rosters: a shift is filled, sent, published', async () => {
  const w = SCREENS['w-rosters'].rowActions, r = row({ id: 'r1', version: 3, status: 'DRAFT' });
  await command('shift', w['Fill a shift'], { 0: 's1', 1: '05/01/2027', 2: 't1', 3: '' }, r, 'POST', 'hr/hr/rosters/r1/shifts', { templateId: 't1', staffId: 's1', date: '2027-01-05', overtime: false });
  await command('publish', w['Publish roster'], { 0: 'Checked' }, r, 'POST', 'hr/hr/rosters/r1/review', { expectedVersion: 3, approve: true, note: 'Checked' });
  assert.equal(w['Publish roster'].when(r), false);
});
test('a new staff member: a refused telephone never repeats the record', async () => {
  const v = { 0: 'Person', 1: 'Test', 2: 'Female', 3: 'p1', 4: 'd1', 5: '05/01/2027', 6: '600000000' }, w = SCREENS['hr:w-staff-records'].actions['New staff member'];
  let calls = hospital({ 'POST hr/hr/staff': [201, { id: 'n1', version: 1 }], 'POST hr/hr/staff/n1/details': { version: 2 }, 'POST hr/hr/staff/n1/profile': [422, { error: 'validation_failed' }] });
  const out = await send(w, v);
  assert.match(out.message, /not recorded: telephone/);
  assert.deepEqual(calls[0].body, { givenName: 'Test', familyName: 'Person', departmentId: 'd1', positionId: 'p1', hireDate: '2027-01-05' });
  assert.equal(calls.find((c) => /details/.test(c.path)).body.sex, 'FEMALE'); assert.equal(new Set(calls.map((c) => c.key)).size, 3);
  calls = hospital({ 'POST hr/hr/staff': [422, { error: 'validation_failed' }] });
  await assert.rejects(send(w, v)); assert.equal(calls.length, 1);
});
test('contact details keep what was already recorded', async () => {
  const calls = hospital({ 'GET hr/hr/staff/s1/profile': { profile: { version: 4, workPhone: '611', personalPhone: '600', city: 'Douala', languages: ['fr'], consultationPoints: [] } }, 'POST hr/hr/staff/s1/profile': {} });
  await send(SCREENS['hr:w-staff-records'].rowActions['Update contact details'], { 0: '622', 1: 'New street' }, row({ id: 's1', version: 1 }), 'e3a1f7a2-0b1c-4d2e-8f3a-000000000001');
  const b = calls.find((c) => c.method === 'POST').body;
  assert.equal(b.expectedVersion, 4); assert.equal(b.personalPhone, '622'); assert.equal(b.addressLine, 'New street'); assert.equal(b.workPhone, '611'); assert.equal(b.city, 'Douala'); assert.deepEqual(b.languages, ['fr']);
});
test('approvals: one list, each decision goes to its own register', async () => {
  const w = SCREENS['w-hr-inbox'];
  hospital({ ...PAYQ, 'GET hr/hr/leave-requests': page([{ id: 'l1', ...NAME, leaveType: 'SICK', version: 2 }]), 'GET hr/hr/changes': page([{ id: 'c1', ...NAME, kind: 'TRANSFER', version: 1 }]), 'GET hr/hr/contracts': [403, { error: 'permission_denied' }], 'GET hr/hr/leavings': page([]), 'GET hr/hr/rosters': page([]), 'GET hr/hr/runs': page([]), 'GET hr/hr/profile-reviews': { links: [], credentials: [] } });
  const rows = await w.list.load(ctx('hr'));
  assert.deepEqual(rows.map((r) => r.tags[0]), ['Leave', 'Changes']);
  await command('change', w.actions['Approve or refuse'], { 0: 'change:c1:1', 1: 'Refuse', 2: 'Not this month' }, null, 'POST', 'hr/hr/changes/c1/decision', { expectedVersion: 1, approve: false, note: 'Not this month' });
  assert.equal(w.actions['Approve or refuse'].check({ 0: 'change:c1:1', 1: 'Refuse', 2: '' }, ctx('hr'), null).length, 1);
  const p = SCREENS['w-pay-approvals'].actions['Approve or refuse'];
  await command('advance', p, { 0: 'advance:a1:1', 1: 'Approve', 2: '' }, null, 'POST', 'hr/hr/advances/a1/decision', { expectedVersion: 1, approve: true });
  const calls = hospital({}); await assert.rejects(send(p, { 0: 'overtime:o1:0', 1: 'Refuse', 2: 'No need for it' })); assert.equal(calls.length, 0);
});
test('payroll: calculate, adjust, send, prepare', async () => {
  const w = SCREENS['w-monthly-run'], r = row({ id: 'run1', periodId: 'p1', version: 5, status: 'CALCULATED' });
  await command('calculate', SCREENS['w-pay-changes'].actions['Calculate a month'], { 0: 'p1' }, null, 'POST', 'hr/hr/periods/p1/runs', null);
  await command('adjust', w.rowActions['Add an adjustment'], { 0: 's1', 1: '-5000', 2: 'Paid twice' }, r, 'POST', 'hr/hr/adjustments', { periodId: 'p1', staffId: 's1', kind: 'DEDUCTION', amount: '5000', reason: 'Paid twice' });
  await command('send', w.rowActions['Send for approval'], { 0: 'Yes' }, r, 'POST', 'hr/hr/runs/run1/submit', { expectedVersion: 5 });
  assert.equal(w.rowActions['Send for approval'].check({ 0: 'No' }, ctx('payroll'), r).length, 1);
  await command('file', SCREENS['w-bank-files'].rowActions['Prepare file'], { 0: 'Yes' }, r, 'POST', 'hr/hr/runs/run1/payments', { expectedVersion: 5 });
  await command('advance', SCREENS['w-pay-changes'].actions['Advance or deduction'], { 0: 's1', 1: 'Loan', 2: '100000', 3: '3', 4: '01/2027', 5: '', 6: 'School fees' }, null, 'POST', 'hr/hr/advances', { staffId: 's1', kind: 'LOAN', totalAmount: '100000', monthlyAmount: '33334', firstMonth: '2027-01-01', reason: 'School fees' });
  assert.equal(monthly('100000', '3'), '33334');
});
test('payroll: hours accepted or corrected, a night ends the next morning', async () => {
  const w = SCREENS['w-payroll-exceptions'].rowActions['Accept or correct'], r = row({ id: 't1', version: 1, status: 'CAPTURED', workDate: '2026-12-10' });
  await command('accept', w, { 0: 'Accept as recorded', 3: 'Seen on site' }, r, 'POST', 'hr/hr/attendance/t1/decision', { expectedVersion: 1, approve: true, note: 'Seen on site' });
  const calls = hospital({ 'POST hr/hr/attendance/t1/correction': {} });
  await send(w, { 0: 'Correct the hours', 1: '19:00', 2: '07:00', 3: 'Register' }, r);
  assert.equal(Date.parse(calls[0].body.clockOut) - Date.parse(calls[0].body.clockIn), 12 * 3600e3);
});
test('payroll papers: journal and CNPS from the approved run only', async () => {
  const run = { id: 'run1', periodStart: '2026-11-01', periodEnd: '2026-11-30', currency: 'XAF', totalGross: '100', totalNet: '80' };
  hospital({ 'GET hr/hr/runs': (c) => page(c.query?.status === 'APPROVED' ? [run] : []), 'GET hr/hr/runs/run1/declaration-return': { lines: [{ ...NAME, gross: '100', code: 'A', itemKind: 'DEDUCTION', amount: '4' }, { ...NAME, gross: '100', code: 'B', itemKind: 'EMPLOYER_CONTRIBUTION', amount: '7' }] } });
  const d = await SCREENS['w-pay-declare'].actions['Print CNPS declaration'].load(ctx('payroll'), null);
  assert.equal(d.lines.length, 1); assert.match(d.lines[0][2], /4/); assert.match(d.lines[0][3], /7/);
  hospital({ 'GET hr/hr/runs': page([]) });
  await assert.rejects(SCREENS['w-pay-declare'].actions['Print CNPS declaration'].load(ctx('payroll'), null), /No approved pay run/);
});
test('administration: incidents, backups, privacy, interruptions', async () => {
  await command('resolve', SCREENS['w-it-incidents'].rowActions.Resolve, { 0: 'Printed a test page' }, row({ id: 'i1', version: 4, status: 'MITIGATED' }), 'POST', 'reliability/reliability/incidents/i1/resolution', { expectedVersion: 4, verificationEvidence: 'Printed a test page' });
  assert.equal(SCREENS['w-it-incidents'].rowActions.Resolve.when(row({ id: 'i1', status: 'OPEN' })), false);
  await command('restore', SCREENS['w-backups'].rowActions['Ask for a restore test'], { 0: 'Monthly test' }, row({ id: 'b1', version: 1 }), 'POST', 'reliability/reliability/backups/b1/restore-requests', { reason: 'Monthly test' });
  assert.equal(reasonCode('REFUSED', 'Déjà répondu !'), 'REFUSED_DEJA_REPONDU');
  await command('privacy', SCREENS.privacy.rowActions.Decide, { 0: 'Accept', 1: 'Copy given' }, row({ id: 'c1', version: 1, status: 'OPEN' }), 'POST', 'privacy/privacy/cases/c1/close', { expectedVersion: 1, approve: true, reason: 'ACCEPTED_COPY_GIVEN' });
  assert.equal(lasted('2026-12-01T08:00:00Z', '2026-12-01T10:05:00Z'), '2 h 05'); assert.equal(lasted('2026-12-01T08:00:00Z', null), '');
  assert.match(SCREENS['w-accounts'].actions['New account'].why, /sign-in service/);
});
test('director: actions, announcements, own account', async () => {
  hospital({ 'GET reliability/reliability/incidents': page([]), 'GET operations/operations/governance/actions': { items: [{ actionId: 'x1', title: 'Repair the pump', ownerId: 'u9', dueOn: '2026-12-01', state: 'OPEN', late: true, version: 1 }] }, 'GET hr/hr/staff-directory': page([{ id: 's9', userRef: 'u9', displayName: 'Test Person' }]) });
  const [r] = await SCREENS['w-dir-actions'].list.load(ctx('director'));
  assert.deepEqual(r.tags, ['Open', 'Late']); assert.match(r.sub, /Test Person/);
  await command('done', SCREENS['w-dir-actions'].rowActions['Mark as done|Marquer comme faite'], { 0: '' }, r, 'POST', 'operations/operations/governance/actions/x1/done', { commandId: KEY, expectedVersion: 1 });
  await command('announce', SCREENS['w-dir-announce'].actions['New announcement'], { 0: 'Water', 1: 'No water at noon', 2: 'Wards' }, null, 'POST', 'operations/operations/governance/announcements', { commandId: KEY, title: 'Water', body: 'No water at noon', audience: 'WRD' });
  await command('entry', SCREENS['w-dir-account'].actions['Record an entry'], { 0: 'Fuel', 1: 'Expense', 2: '15000', 3: '05/12/2026' }, null, 'POST', 'operations/operations/governance/account-entries', { commandId: KEY, kind: 'EXPENSE', amountMinor: 15000, currency: 'XAF', entryOn: '2026-12-05', note: 'Fuel' });
  hospital({ 'POST operations/operations/governance/account-entries/e1/confirm': [403, { error: 'self_approval_refused' }] });
  await assert.rejects(send(SCREENS['w-dir-account'].rowActions['Confirm|Confirmer'], {}, row({ id: 'e1', version: 1 })), (e) => /yourself|own|recorded/i.test(e.message));
});
test('home: only what waits; one refused line does not hide the rest', async () => {
  hospital({ 'GET hr/hr/leave-requests': { items: [], total: 3 }, 'GET hr/hr/rosters': [403, { error: 'permission_denied' }], 'GET hr/hr/credentials': page([]), 'GET hr/hr/contracts': { items: [], total: 1 } });
  const lines = await HOME.hr(ctx('hr'));
  assert.deepEqual(lines.map((l) => l.screen), ['w-leave-requests', 'w-hr-contracts']);
});
test('attendance: days, hours and records without a time out, per person', () => {
  const r = (x) => ({ staffId: 's1', staffNumber: 'S-1', familyName: 'Person', status: 'APPROVED', ...x });
  const [p] = byPerson([r({ workDate: '2026-12-01', clockIn: '2026-12-01T07:00:00Z', clockOut: '2026-12-01T15:00:00Z' }), r({ workDate: '2026-12-02', clockIn: '2026-12-02T07:00:00Z', clockOut: null, status: 'CAPTURED' }), r({ workDate: '2026-12-01', status: 'CORRECTED', clockIn: 'x' })]);
  assert.deepEqual([p.days, p.minutes, p.open], [2, 480, 1]);
});

/* ---- audit of 23 December 2026 */
const api = await app('src/admin/api.ts');
const { managerError } = await app('src/manager/text.ts');
const { getTimetable } = await app('src/timetable/api.ts');
const { setWireZone } = await app('src/drawn/wire/util.ts');
const { todayPeriod } = await app('src/director/api.ts');
const { ApiError } = await app('src/api/client.ts');
test('a start date still to confirm is never shown nor printed', async () => {
  const s = { id: 'a', ...NAME, status: 'ACTIVE', version: 1, hireDate: '2020-01-01', hireDateKnown: false };
  hospital({ 'GET hr/hr/staff': page([s]), 'GET hr/hr/staff/a': s });
  const w = SCREENS['hr:w-staff-records'], [r] = await w.list.load(ctx('hr'));
  assert.equal(r.facts.find((f) => /^Start date/.test(f[0]))[1], '');
  await assert.rejects(w.rowActions['Employment certificate'].load(ctx('hr'), r), /start date is not on the staff record/);
});
test('payslips hidden by the service are not said to be missing', async () => {
  hospital({ 'GET hr/hr/staff/a/pay-file': { payslipsShown: false, payslips: [] } });
  await assert.rejects(SCREENS['payroll:w-staff-records'].rowActions.Payslip.load(ctx('payroll'), row({ id: 'a' })), /does not include reading payslips/);
});
test('an amount below zero is stopped, never turned into its opposite', () => {
  const stops = (w, v, name) => assert.equal(w.check?.(v, ctx('hr'), null)?.length > 0, true, name);
  const goes = (w, v, name) => assert.deepEqual(w.check?.(v, ctx('hr'), null) ?? [], [], name);
  const pay = SCREENS['w-pay-changes'].actions, hr = SCREENS['w-hr-pay'].actions;
  const adv = { 0: 's', 1: 'Loan', 2: '1000', 3: '2', 4: '01/2027', 5: '', 6: 'Fees' };
  goes(pay['Advance or deduction'], adv, 'advance'); stops(pay['Advance or deduction'], { ...adv, 2: '-1000' }, 'advance'); stops(pay['Advance or deduction'], { ...adv, 3: '-2' }, 'months');
  goes(pay['Give an allowance'], { 2: '500' }, 'allowance'); stops(pay['Give an allowance'], { 2: '-500' }, 'allowance');
  goes(pay['Add a change'], { 1: 'Bonus', 2: '500', 5: '-1', 9: 'Good work' }, 'a hidden field does not count'); stops(pay['Add a change'], { 1: 'Bonus', 2: '-500', 9: 'Good work' }, 'bonus');
  stops(pay['Add a change'], { 1: 'Part month', 5: '1000', 6: '20', 7: '-3' }, 'days'); stops(pay['Add a change'], { 1: 'Part month', 5: '1000', 6: '20', 7: '25' }, 'more days than the month');
  goes(hr['Pay adjustment'], { 1: 'Deduction', 2: '500', 6: 'Late' }, 'adjustment'); stops(hr['Pay adjustment'], { 1: 'Deduction', 2: '-500', 6: 'Late' }, 'adjustment');
  const grade = { 0: 'A3', 1: 'x', 2: 'y', 3: '1000', 4: '', 5: '' }; goes(SCREENS['w-pay-structures'].actions['Propose a grade'], grade, 'grade'); stops(SCREENS['w-pay-structures'].actions['Propose a grade'], { ...grade, 4: '-1' }, 'step');
  const end = { 3: '1000', 4: '0', 5: '0', 6: '', 7: '2' }; goes(SCREENS['w-pay-final'].actions['New final settlement'], end, 'settlement'); stops(SCREENS['w-pay-final'].actions['New final settlement'], { ...end, 5: '-2' }, 'settlement');
  stops(SCREENS['w-dir-account'].actions['Record an entry'], { 0: 'Fuel', 2: '-5' }, 'account');
  stops(SCREENS['w-hr-recruit'].actions['New vacancy'], { 2: '-1' }, 'posts'); stops(SCREENS['w-hr-contracts'].rowActions['Renew the contract|Renouveler le contrat'], { 1: '-1' }, 'renewal');
});
test('a reason longer than the services keep is said before sending', () => {
  const long = 'a'.repeat(301), stops = (w, v, name) => assert.match((w.check?.(v, ctx('hr'), null) ?? []).join(), /300/, name);
  stops(SCREENS['w-hr-inbox'].actions['Approve or refuse'], { 0: 'leave:l:1', 1: 'Refuse', 2: long }, 'decision');
  stops(SCREENS['w-hr-inbox'].actions['Approve or refuse'], { 0: 'leave:l:1', 1: 'Approve', 2: long }, 'approval');
  stops(SCREENS['w-leave-requests'].rowActions.Refuse, { 0: long }, 'leave'); stops(SCREENS['w-rosters'].rowActions['Send back|Renvoyer'], { 0: long }, 'roster');
  stops(SCREENS['w-pay-changes'].actions['Advance or deduction'], { 2: '1', 3: '1', 6: long }, 'advance'); stops(SCREENS['w-pay-structures'].rowActions['Approve or refuse|Approuver ou refuser'], { 0: 'Send back', 1: long }, 'grade');
  stops(SCREENS['w-payroll-exceptions'].rowActions['Accept or correct'], { 0: 'Accept as recorded', 3: long }, 'hours'); stops(SCREENS['w-it-incidents'].rowActions.Resolve, { 0: long }, 'incident');
});
test('refusals of an exit and of a pay run are said in words', async () => {
  const finish = SCREENS['w-hr-exit'].rowActions['Finish the exit|Terminer le départ'], run = SCREENS['w-monthly-run'].rowActions['Approve or refuse|Approuver ou refuser'];
  for (const [code, words] of [['leaving_steps_open', /clearance/], ['leaving_access_not_closed', /access/], ['leaving_employment_not_ended', /employment/]]) {
    hospital({ 'POST hr/hr/leavings/x/complete': [409, { error: code }] });
    await assert.rejects(send(finish, {}, row({ id: 'x' })), words);
  }
  hospital({ 'POST hr/hr/runs/x/decision': [409, { error: 'invalid_transition', details: ['CHECK_REQUIRED'] }] });
  await assert.rejects(send(run, { 0: 'Approve', 1: '' }, row({ id: 'x', version: 1 })), /checked/);
});
test('only certificates that can be renewed, and overtime that can be allowed, are offered', async () => {
  const calls = hospital({ 'GET hr/hr/credentials': page([]), 'GET hr/hr/overtime': page([{ id: 'o1', ...NAME, rosterStatus: 'SUBMITTED' }, { id: 'o2', ...NAME, rosterStatus: 'PUBLISHED' }]), 'GET hr/hr/periods': page([]), 'GET hr/hr/advances': page([]), 'GET hr/hr/staff-records': page([]), 'GET hr/hr/payment-account-changes': page([]) });
  await SCREENS['hr:w-staff-records'].rowActions['Record a certificate'].fields[0].options(ctx('hr'), row({ id: 'a' }));
  assert.equal(calls[0].query.status, 'VERIFIED');
  assert.deepEqual((await SCREENS['w-pay-approvals'].list.load(ctx('payroll'))).map((r) => r.id), ['overtime:o1']);
});
test('a grade change sent from the pay page is found in its list', async () => {
  hospital({ 'GET hr/hr/staff-records': (c) => page(c.query.kind === 'promotions' ? [{ id: 'p1', ...NAME, kind: 'promotions', status: 'PROPOSED', fields: { grade: 'A3' } }] : []), 'GET hr/hr/periods': page([]), 'GET hr/hr/advances': page([]) });
  assert.deepEqual((await SCREENS['w-hr-pay'].list.load(ctx('hr'))).map((r) => r.id), ['p1']);
});
test('a restore test reason on two lines is sent on one', async () => {
  await command('restore', SCREENS['w-backups'].rowActions['Ask for a restore test'], { 0: 'Monthly\ntest' }, row({ id: 'b1' }), 'POST', 'reliability/reliability/backups/b1/restore-requests', { reason: 'Monthly test' });
});
test('one entry: one key, one send at a time, kept after a lost answer', async () => {
  const send1 = api.oneSend(), keys = []; let free;
  const first = send1('a', (k) => { keys.push(k); return new Promise((r) => { free = r; }); });
  assert.equal(await send1('a', async (k) => keys.push(k)), false); free(); assert.equal(await first, true); assert.equal(keys.length, 1);
  const fail = (status) => async (k) => { keys.push(k); throw new ApiError(status, 'x'); };
  await assert.rejects(send1('b', fail(0))); await assert.rejects(send1('b', fail(500))); await assert.rejects(send1('b', fail(422))); await assert.rejects(send1('b', fail(422)));
  assert.equal(keys[1], keys[2]); assert.equal(keys[2], keys[3]); assert.notEqual(keys[3], keys[4]);
  await assert.rejects(send1('c', fail(0))); assert.notEqual(keys[4], keys[5]);
});
test('codes and refusals of the working screens become words in both languages', () => {
  assert.equal(api.codeWord('ACKNOWLEDGED', 'fr'), 'Pris en charge'); assert.equal(api.codeWord('VERIFIED', 'en'), 'Checked'); assert.equal(api.codeWord('SOME_CODE', 'en'), 'Some code');
  for (const lang of ['en', 'fr']) {
    assert.doesNotMatch(managerError(new ApiError(409, 'Request failed (409)', { error: 'some_code' }), lang), /some_code|Request failed/);
    assert.doesNotMatch(managerError(new ApiError(500, 'Request failed (500)'), lang), /Request failed/);
  }
});
test('timetable: published rosters only, on the hospital’s days', async () => {
  const calls = hospital({ 'GET hr/hr/rosters': page([{ id: 'r', departmentCode: 'OPD', periodStart: '2026-12-01', periodEnd: '2026-12-31', status: 'PUBLISHED' }]), 'GET hr/hr/rosters/r': { id: 'r', departmentCode: 'OPD', shifts: [{ id: 's', staffId: 'a', familyName: 'Person', startsAt: '2026-12-21T23:30:00Z', endsAt: '2026-12-22T07:00:00Z' }, { id: 'o', templateCode: 'NIGHT', startsAt: '2026-12-22T18:00:00Z', endsAt: '2026-12-23T06:00:00Z' }] } });
  const x = await getTimetable('2026-12-21');
  assert.equal(calls[0].query.status, 'PUBLISHED'); assert.equal(x.week_start, '2026-12-21'); assert.equal(x.timezone, 'Africa/Douala');
  assert.equal(x.staff[0].days['2026-12-22'].length, 1); assert.equal(x.staff[0].days['2026-12-21'].length, 0); assert.equal(x.staff[1].days['2026-12-22'][0].night, true);
});
test('the director’s day is the hospital’s day', () => { setWireZone('Pacific/Kiritimati'); try { assert.equal(todayPeriod().zone, 'Pacific/Kiritimati'); } finally { setWireZone('Africa/Douala'); } });
const staffApi = await app('src/staff/api.ts');
const adminApi = await app('src/doctor/adminApi.ts');
const { setRequestLanguage } = await app('src/api/client.ts');
const inFrench = async (work) => { setRequestLanguage('fr'); try { return await work(); } finally { setRequestLanguage('en'); } };
const QUEUE = 'clinical/triage/consultation-queue', POINTS = 'clinical/triage/consultation-points';
const point = (id, nameEn, nameFr) => ({ pointId: id, code: id.toUpperCase(), nameEn, nameFr, department: 'OPD', active: true, revision: 1, mine: false, staff: [] });
const TWO = { points: [point('a', 'Room A', 'Salle A'), point('b', 'Room B', 'Salle B')] };
const waits = { entryId: 'e1', patientId: 'p1', pointId: 'a', state: 'WAITING', revision: 3, triageCaseId: 'c1', encounterId: null, queueNumber: 7, ageYears: 34, administrativeSex: 'FEMALE', priorityCode: 'RED' };
test('a patient is moved in one command; a lost answer is repeated with the same key and never drops the patient', async () => {
  let at = 'a', lost = true;
  const calls = hospital({
    [`GET ${POINTS}`]: TWO, [`GET ${QUEUE}`]: () => ({ entries: at === 'a' ? [waits] : [{ ...waits, entryId: 'e2', pointId: 'b' }] }),
    [`POST ${QUEUE}`]: () => { const moved = at === 'a'; at = 'b'; if (lost) { lost = false; return 'no answer'; } return { entryId: 'e2', created: false, state: 'WAITING', moved, pointId: 'b' }; },
  });
  await assert.rejects(staffApi.transfer('e1', 'b'));
  assert.equal((await staffApi.transfer('e1', 'b')).consult_point.id, 'b');
  const sent = calls.filter((c) => c.method === 'POST');
  assert.deepEqual(sent.map((c) => c.path), [QUEUE, QUEUE]);
  assert.deepEqual(sent[0].body, { patientId: 'p1', source: 'TRIAGE', pointId: 'b', triageCaseId: 'c1' });
  assert.deepEqual(sent[1].body, sent[0].body); assert.equal(sent[0].key, sent[1].key);
});
test('a move the hospital holds or refuses is never shown as done, in both languages', async () => {
  const answer = (post) => hospital({ [`GET ${POINTS}`]: TWO, [`GET ${QUEUE}`]: { entries: [waits] }, [`POST ${QUEUE}`]: post });
  answer({ entryId: null, created: false, state: 'AWAITING_PAYMENT', moved: false, pointId: 'b' });
  await assert.rejects(staffApi.transfer('e1', 'b'), (e) => e.status === 409 && /payment/.test(staffApi.errorMessage(e.data)));
  answer([409, { code: 'in_consultation', title: 'in_consultation' }]);
  await inFrench(() => assert.rejects(staffApi.transfer('e1', 'b'), (e) => e.status === 409 && /en consultation/.test(staffApi.errorMessage(e.data))));
});
test('queue labels and room names follow the language', async () => {
  hospital({ [`GET ${POINTS}`]: TWO, [`GET ${QUEUE}`]: { entries: [waits] } });
  assert.equal(staffApi.rowLabel(waits), 'No. 7 · 34 y · F');
  const { acuityWord } = await app('src/staff/AcuityBadge.tsx');
  assert.equal(acuityWord('red'), 'RED');
  await inFrench(async () => {
    assert.equal(staffApi.rowLabel(waits), 'N° 7 · 34 ans · F'); assert.equal(staffApi.rowLabel({ ...waits, queueNumber: null, ageYears: null, administrativeSex: null }), 'Patient');
    assert.equal((await staffApi.getRooms('OPD'))[0].name, 'Salle A');
    assert.equal(acuityWord('red'), 'ROUGE'); assert.equal(acuityWord(null), 'NON TRIÉ');
    await assert.rejects(staffApi.mxFindEntry('gone'), /n’est plus/);
  });
});
test('the triage header is made from the patient’s line in the list', () => {
  const v = staffApi.triageVisit({ id: 'p1|c1', ticket: '', patient_name: 'Test Person', age: 34, gender: 'Female', status: 'waiting', priority: null, chief_complaint: 'Fever', acuity: 'red', acuity_label: 'Red' });
  assert.equal(v.id, 'p1|c1'); assert.deepEqual(v.patient, { id: 'p1', full_name: 'Test Person', age: 34, gender: 'Female' });
  assert.equal(v.chief_complaint, 'Fever'); assert.deepEqual(v.acuity, { colour: 'red', label: 'Red' }); assert.equal(v.vitals, null);
});
test('setup commands and merge requests carry the key they are given', async () => {
  const M19 = 'operations/operations/M19/billing/config/tariff-prices', cur = { id: 'r1', name: 'A', revision: 2 };
  const cases = [
    [() => adminApi.requestPatientMerge('s', 't', 'ref-12345', KEY), 'clinical/clinical/patients/merge-requests', true],
    [() => adminApi.createDepartment('Test', KEY), 'hr/hr/departments'],
    [() => adminApi.createRoom({ name: 'Test' }, KEY), POINTS, true],
    [() => adminApi.updateRoom('r1', { is_active: false, current: cur }, KEY), `${POINTS}/r1`],
    [() => adminApi.createPayer({ name: 'Test' }, KEY), 'insurance/insurance/payers'],
    [() => adminApi.updatePayer('i1', { is_active: false, version: 1 }, KEY), 'insurance/insurance/payers/i1/status'],
    [() => adminApi.deletePrice('x1', KEY), `${M19}/x1/retire`],
    [() => adminApi.deleteLabTest('l1', KEY), 'clinical/clinical/lab/config/versions/l1/retire', true],
  ];
  for (const [go, path, inBody] of cases) {
    const calls = hospital({ [`POST ${path}`]: { id: 'n', status: 'DRAFT', version: 1, revision: 3 } });
    await go(); await go();
    assert.deepEqual(calls.map((c) => c.key), [KEY, KEY], path);
    if (inBody) assert.equal(calls[1].body.commandId, KEY, path);
  }
});
test('signing off all prices: each price keeps its own key when the rest is sent again', async () => {
  const M19 = 'operations/operations/M19/billing/config', ids = ['00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b'];
  let left = [...ids], lost = true;
  const calls = hospital({
    [`GET ${M19}/tariff-prices`]: () => left.map((price_id) => ({ price_id, charge_code: 'C', currency: 'XAF', unit_price_minor: 1, status: 'DRAFT' })), [`GET ${M19}/charge-codes`]: [],
    [`POST ${M19}/tariff-prices/${ids[0]}/approve`]: () => { left = [ids[1]]; return {}; },
    [`POST ${M19}/tariff-prices/${ids[1]}/approve`]: () => { if (lost) { lost = false; return 'no answer'; } return {}; },
  });
  await assert.rejects(adminApi.signOffPrices(true, undefined, KEY)); await adminApi.signOffPrices(true, undefined, KEY);
  const keys = calls.filter((c) => c.method === 'POST').map((c) => c.key);
  assert.equal(keys.length, 3); assert.notEqual(keys[0], keys[1]); assert.equal(keys[1], keys[2]);
});
test('every page follows the hospital’s zone once it is read; a failed or wrong answer changes nothing', async () => {
  const { refreshHospitalZone } = await app('src/hospital/zone.ts'), { wireZone } = await app('src/drawn/wire/util.ts');
  const path = 'GET scheduling/scheduling/facility/settings';
  try {
    hospital({ [path]: [403, {}] }); await refreshHospitalZone(); assert.equal(wireZone(), 'Africa/Douala');
    hospital({ [path]: { configured: true, timeZone: 'Nowhere/Never' } }); await refreshHospitalZone(); assert.equal(wireZone(), 'Africa/Douala');
    hospital({ [path]: { configured: true, timeZone: 'Africa/Nairobi' } }); await refreshHospitalZone(); assert.equal(wireZone(), 'Africa/Nairobi');
    const calls = hospital({}); await refreshHospitalZone(); assert.equal(calls.length, 0);
    // Changed on the settings page: followed after a minute, without a restart.
    const now = Date.now; Date.now = () => now() + 61_000;
    try { hospital({ [path]: { configured: true, timeZone: 'Africa/Lagos' } }); await refreshHospitalZone(); assert.equal(wireZone(), 'Africa/Lagos'); } finally { Date.now = now; }
  } finally { setWireZone('Africa/Douala'); }
});

/* ---- rights and missing steps, 23 December 2026 (evening) */
const rights = JSON.parse((await import('node:fs')).readFileSync(new URL('../src/medicuria/jobRights.generated.json', import.meta.url), 'utf8'));
const known = new Set(JSON.stringify(rights).match(/"[a-z0-9]+:[a-z_]+"/g).map((x) => x.slice(1, -1)));
test('every office page and every button that sends, opens or prints names the rights its service checks', () => {
  const none = [], odd = [];
  for (const [k, w] of Object.entries(SCREENS)) {
    // Pages that only say why they are empty have no service to ask.
    if (w.list || w.page || w.figures) (w.needs?.length ? null : none.push(k));
    for (const [part, map] of [['page', w.actions], ['row', w.rowActions]]) for (const [label, a] of Object.entries(map ?? {})) if (a.kind !== 'missing' && !a.needs?.length) none.push(`${k} ${part} ${label}`);
    for (const n of [w, ...Object.values(w.actions ?? {}), ...Object.values(w.rowActions ?? {})].flatMap((x) => x.needs ?? [])) for (const one of n.split('+')) if (!one.startsWith('service:') && !known.has(one) && !['m24:attendance_read', 'm24:overtime_authorize', 'm24:confidential_read'].includes(one)) odd.push(`${k}: ${one}`);
  }
  assert.deepEqual(none, []); assert.deepEqual(odd, []);
});
test('a home where every line is refused by the rights says so, not "nothing urgent"; a service that is down is still said', async () => {
  const no = [403, { error: 'capability_denied' }], pay = Object.fromEntries(Object.keys(PAYQ).map((k) => [k, no]));
  hospital({ ...pay, 'GET reliability/reliability/incidents': no, 'GET operations/operations/governance/actions': no, 'GET operations/operations/governance/account-entries': no, 'GET hr/hr/rosters': no, 'GET hr/hr/runs': no });
  assert.deepEqual((await HOME.director(ctx('director'))).map((l) => [l.screen, l.label.split('|')[0]]), [['', 'Your job may not read the lists shown here. Ask your manager.']]);
  hospital({ ...pay, 'GET reliability/reliability/incidents': no, 'GET operations/operations/governance/actions': [503, {}], 'GET operations/operations/governance/account-entries': no, 'GET hr/hr/rosters': no, 'GET hr/hr/runs': no });
  await assert.rejects(HOME.director(ctx('director')));
});
test('a roster can be opened, emptied of a wrong shift and corrected after it was sent back', async () => {
  const w = SCREENS['w-rosters'], day = { 0: 'd1', 1: '04/01/2027', 2: '10/01/2027' }, make = w.actions['New timetable|Nouveau planning'];
  await command('new', make, day, null, 'POST', 'hr/hr/rosters', { departmentId: 'd1', periodStart: '2027-01-04', periodEnd: '2027-01-10' });
  assert.equal(make.check({ ...day, 2: '01/01/2027' }).length, 1); assert.equal(make.check({ ...day, 2: '30/04/2027' }).length, 1); assert.deepEqual(make.check(day), []);
  await command('shift kind', w.actions['New shift|Nouvelle garde'], { 0: 'Night', 1: '19:00', 2: '12' }, null, 'POST', 'hr/hr/shift-templates', { code: 'NIGHT', startTime: '19:00', durationMinutes: 720 });
  await command('remove', w.rowActions['Remove a shift|Retirer une garde'], { 0: 'x1' }, row({ id: 'r1', version: 1, status: 'DRAFT' }), 'POST', 'hr/hr/shifts/x1/remove', null);
  const back = row({ id: 'r1', version: 3, status: 'REJECTED' }), fix = w.rowActions['Correct roster|Corriger le planning'];
  assert.ok(fix.when(back)); await command('correct', fix, {}, back, 'POST', 'hr/hr/rosters/r1/revise', { expectedVersion: 3 });
});
test('a roster the hospital leaves to the director says so to human resources', async () => {
  hospital({ 'POST hr/hr/rosters/r1/review': [403, { error: 'permission_denied' }] });
  await assert.rejects(send(SCREENS['w-rosters'].rowActions['Publish roster'], { 0: 'ok' }, row({ id: 'r1', version: 1 })), /director/);
});
test('the director approves rosters and pay runs from the staff page', async () => {
  const w = SCREENS['w-dir-staff'], no = [403, { error: 'permission_denied' }];
  hospital({ ...PAYQ, 'GET hr/hr/rosters': page([{ id: 'r1', departmentName: 'Wards', periodStart: '2027-01-04', periodEnd: '2027-01-10', status: 'SUBMITTED', version: 2 }]), 'GET hr/hr/runs': page([{ id: 'p1', periodStart: '2026-12-01', periodEnd: '2026-12-31', totalNet: '80', currency: 'XAF', status: 'SUBMITTED', version: 4 }]), 'GET hr/hr/staff-figures': no, 'GET hr/hr/on-duty/now': no });
  const rows = await w.list.load(ctx('director')); assert.equal(rows.length, 2);
  const decide = w.rowActions['Approve or refuse|Approuver ou refuser'];
  assert.ok(rows.every((r) => decide.when(r)));
  await command('roster', decide, { 0: 'Approve', 1: '' }, rows[0], 'POST', 'hr/hr/rosters/r1/review', { expectedVersion: 2, approve: true });
  await command('run', decide, { 0: 'Refuse', 1: 'Wrong total' }, rows[1], 'POST', 'hr/hr/runs/p1/decision', { expectedVersion: 4, approve: false, note: 'Wrong total' });
});
test('human resources: a start of work, a contract, hours and a leave type are recorded', async () => {
  const staff = SCREENS['hr:w-staff-records'].rowActions['Start work|Prise de service'], s = row({ id: 's1', version: 1, status: 'ONBOARDING' });
  assert.ok(staff.when(s)); assert.equal(staff.when(row({ id: 's1', status: 'ACTIVE' })), false);
  await command('start', staff, { 0: '05/01/2027', 1: 'File complete' }, s, 'POST', 'hr/hr/staff/s1/changes', { expectedVersion: 1, kind: 'ACTIVATE', effectiveDate: '2027-01-05', reason: 'File complete' });
  await command('contract', SCREENS['w-hr-contracts'].actions['New contract'], { 0: 's1', 1: 'p1', 2: 'EMP|CM|XAF', 3: 'By the month', 4: '150000', 5: '01/01/2027', 6: '' }, null, 'POST', 'hr/hr/staff/s1/contracts', { employerCode: 'EMP', countryCode: 'CM', currency: 'XAF', payBasis: 'MONTHLY', baseAmount: '150000', positionId: 'p1', effectiveFrom: '2027-01-01' });
  await command('hours', SCREENS['w-hr-time'].actions['Record attendance|Saisir un pointage'], { 0: 's1', 1: '10/12/2026', 2: '19:00', 3: '07:00' }, null, 'POST', 'hr/hr/attendance', { staffId: 's1', workDate: '2026-12-10', clockIn: '2026-12-10T18:00:00.000Z', clockOut: '2026-12-11T06:00:00.000Z', source: 'MANUAL' });
  await command('leave type', SCREENS['w-hr-leave'].actions['New leave type|Type de congé'], { 0: 'Unpaid leave', 1: 'No', 2: '30' }, null, 'POST', 'hr/hr/leave-types', { code: 'UNPAID', paid: false, accrualPerMonth: '0', maxBalance: '30' });
  await command('leaving step', SCREENS['w-hr-exit'].rowActions['Clearance step|Étape du quitus'], { 0: 'Equipment returned', 1: 'Done', 2: '' }, row({ id: 'x1', status: 'APPROVED' }), 'POST', 'hr/hr/leavings/x1/steps/EQUIPMENT', { state: 'DONE' });
});
test('payroll: a month is opened and a declaration prepared; pay rules are chosen, never typed', async () => {
  hospital({ 'GET hr/hr/rule-sets': [{ id: 'a', status: 'APPROVED', employerCode: 'EMP', countryCode: 'CM', currency: 'XAF' }, { id: 'b', status: 'APPROVED', employerCode: 'EMP', countryCode: 'CM', currency: 'XAF' }, { id: 'c', status: 'DRAFT', employerCode: 'NEW', countryCode: 'CM', currency: 'XAF' }] });
  const open = SCREENS['w-pay-changes'].actions['Open a month|Ouvrir un mois'];
  assert.deepEqual((await open.fields[0].options(ctx('payroll'), null)).map((o) => o.value), ['EMP|CM|XAF']);
  await command('open', open, { 0: 'EMP|CM|XAF', 1: '02/2027' }, null, 'POST', 'hr/hr/periods', { employerCode: 'EMP', countryCode: 'CM', currency: 'XAF', periodStart: '2027-02-01', periodEnd: '2027-02-28' });
  await command('declare', SCREENS['w-pay-declare'].actions['New declaration|Nouvelle déclaration'], { 0: 'CNPS', 1: 'run1|2026-12-01|XAF' }, null, 'POST', 'hr/hr/declarations', { kind: 'CNPS', month: '2026-12-01', currency: 'XAF', runId: 'run1' });
});
test('a payslip is read from the approved pay runs when the pay file is not there', async () => {
  const run = { id: 'run1', periodStart: '2026-11-01', periodEnd: '2026-11-30', currency: 'XAF' };
  const routes = (lines) => ({ 'GET hr/hr/runs': (c) => page(c.query?.status === 'APPROVED' ? [run] : []), 'GET hr/hr/runs/run1': { ...run, lines } });
  hospital(routes([{ staffId: 'a', gross: '100', totalDeductions: '4', net: '96', breakdown: [{ code: 'BASIC', kind: 'EARNING', amount: '100' }] }]));
  const w = SCREENS['payroll:w-staff-records'].rowActions.Payslip, d = await w.load(ctx('payroll'), row({ id: 'a' }));
  assert.equal(d.lines.length, 1); assert.match(d.totals[2][1], /96/);
  hospital(routes([])); await assert.rejects(w.load(ctx('payroll'), row({ id: 'a' })), /No approved payslip/);
});
test('administration: an IT incident is declared from the phone', async () => {
  await command('declare', SCREENS['w-it-incidents'].actions['Declare an incident|Déclarer un incident'], { 0: 'Printer stopped', 1: 'Small problem', 2: 'No labels at the desk' }, null, 'POST', 'reliability/reliability/incidents', { title: 'Printer stopped', severity: 'SEV4', impact: 'No labels at the desk' });
});
test('certificates and account links that staff entered wait in the inbox; one’s own is left out', async () => {
  const none = page([]), w = SCREENS['w-hr-inbox'];
  hospital({ ...PAYQ, 'GET hr/hr/leave-requests': none, 'GET hr/hr/changes': none, 'GET hr/hr/contracts': none, 'GET hr/hr/leavings': none, 'GET hr/hr/rosters': none, 'GET hr/hr/runs': none,
    'GET hr/hr/profile-reviews': { links: [{ id: 'k1', ...NAME, version: 1, own: false }, { id: 'k2', ...NAME, version: 1, own: true }], credentials: [{ id: 'c1', ...NAME, kind: 'LICENCE', title: 'Licence', expiresOn: '2027-12-31', version: 1, own: false }] } });
  const rows = await w.list.load(ctx('hr')); assert.deepEqual(rows.map((r) => r.id), ['credential:c1', 'link:k1']);
  const decide = w.rowActions['Approve or refuse|Approuver ou refuser'];
  await command('credential', decide, { 0: 'Approve', 1: '' }, rows[0], 'POST', 'hr/hr/credentials/c1/decision', { expectedVersion: 1, approve: true });
  await command('link', decide, { 0: 'Refuse', 1: 'Wrong person' }, rows[1], 'POST', 'hr/hr/account-links/k1/decision', { expectedVersion: 1, approve: false, note: 'Wrong person' });
});
test('a certificate that was renewed leaves the list of those that expire, and its count', async () => {
  const c = (id, title, expiresOn) => ({ id, staffId: 's1', ...NAME, kind: 'CERTIFICATE', title, expiresOn, status: 'VERIFIED', version: 1 }), old = c('a', 'First aid', '2027-01-20'), other = c('b', 'Fire safety', '2027-01-25');
  hospital({ 'GET hr/hr/credentials': (q) => page(q.query.expiringWithinDays ? [old, other] : [old, other, c('n', 'First aid', '2028-12-20')]), 'GET hr/hr/leave-requests': page([]), 'GET hr/hr/rosters': page([]), 'GET hr/hr/contracts': page([]) });
  assert.deepEqual((await SCREENS['w-expiring-certificates'].list.load(ctx('hr'))).map((r) => r.id), ['b']);
  assert.deepEqual((await HOME.hr(ctx('hr'))).map((l) => l.count), [1]);
});
test('how many days ahead a certificate counts as ending is the hospital\u2019s setting, not a number of the phone', async () => {
  const asked = [], credentials = (q) => { if (q.query.expiringWithinDays) asked.push(q.query.expiringWithinDays); return page([]); };
  hospital({ 'GET hr/hr/facility-settings': { settings: [{ key: 'hr_expiry_warning_days', value: 20 }] }, 'GET hr/hr/credentials': credentials });
  await SCREENS['w-expiring-certificates'].list.load(ctx('hr')); assert.deepEqual(asked, ['20']);
});
test('pay changes, settlements, grades and declarations reach those who may approve them, outside the payroll desk', async () => {
  const none = page([]), one = (x) => page([{ id: 'z', ...NAME, version: 2, ...x }]);
  hospital({ ...PAYQ, ...Object.fromEntries(['leave-requests', 'changes', 'contracts', 'leavings', 'rosters', 'runs'].map((k) => [`GET hr/hr/${k}`, none])), 'GET hr/hr/profile-reviews': {}, 'GET hr/hr/staff-figures': [403, {}], 'GET hr/hr/on-duty/now': [403, {}],
    'GET hr/hr/periods': page([{ id: 'p1', status: 'OPEN', currency: 'XAF' }]), 'GET hr/hr/periods/p1/adjustments': one({ status: 'REQUESTED', kind: 'BONUS', amount: '10' }), 'GET hr/hr/final-settlements': one({ status: 'CHECKED' }), 'GET hr/hr/pay-grades': one({ status: 'PROPOSED', code: 'A3', nameEn: 'Nurse' }), 'GET hr/hr/part-month-pay': one({ status: 'ENTERED' }), 'GET hr/hr/declarations': one({ status: 'PREPARED', kind: 'CNPS' }) });
  const w = SCREENS['w-hr-inbox'], rows = await w.list.load(ctx('hr')), decide = w.rowActions['Approve or refuse|Approuver ou refuser'], file = w.rowActions['Record the filing|Enregistrer le dépôt'];
  assert.deepEqual(rows.map((r) => r.id).sort(), ['adjustment:z', 'declaration:z', 'grade:z', 'partMonth:z', 'settlement:z']);
  assert.deepEqual((await SCREENS['w-dir-staff'].list.load(ctx('director'))).map((r) => r.id).sort(), ['adjustment:z', 'declaration:z', 'grade:z', 'partMonth:z', 'settlement:z']);
  const at = (k) => rows.find((r) => r.id === `${k}:z`), body = { expectedVersion: 2, approve: true };
  await command('settlement', decide, { 0: 'Approve', 1: '' }, at('settlement'), 'POST', 'hr/hr/final-settlements/z/decision', body);
  await command('grade', decide, { 0: 'Approve', 1: '' }, at('grade'), 'POST', 'hr/hr/pay-grades/z/decision', body);
  await command('part month', decide, { 0: 'Approve', 1: '' }, at('partMonth'), 'POST', 'hr/hr/part-month-pay/z/check', body);
  assert.equal(decide.when(at('declaration')), false); assert.ok(file.when(at('declaration')));
  await command('filing', file, { 0: 'R-1', 1: '' }, at('declaration'), 'POST', 'hr/hr/declarations/z/filing', { expectedVersion: 2, filed: true, receiptRef: 'R-1' });
});
test('a missing pay account is not said to be a missing contract', async () => {
  hospital({ 'POST hr/hr/runs/run1/payments': [409, { error: 'contract_missing', details: ['NO_ACCOUNT:S-1'] }] });
  await assert.rejects(send(SCREENS['w-bank-files'].rowActions['Prepare file'], { 0: 'Yes' }, row({ id: 'run1', version: 4 })), /bank or mobile money account/);
});
test('the director confirms a repair the administrator has finished; figures have short names', async () => {
  const w = SCREENS['w-dir-actions'];
  hospital({ 'GET operations/operations/governance/actions': { items: [] }, 'GET hr/hr/staff-directory': page([]), 'GET reliability/reliability/incidents': page([{ id: 'i1', title: 'Printer', status: 'MITIGATED', severity: 'SEV4', version: 4 }]) });
  const [r] = await w.list.load(ctx('director')), confirm = w.rowActions['Confirm repair|Confirmer réparation'];
  assert.ok(confirm.when(r)); assert.equal(w.rowActions['Mark as done|Marquer comme faite'].when(r), false);
  await command('repair', confirm, { 0: 'Printed a test page' }, r, 'POST', 'reliability/reliability/incidents/i1/resolution', { expectedVersion: 4, verificationEvidence: 'Printed a test page' });
  hospital({ 'GET operations/operations/governance/actions': { items: [] }, 'GET hr/hr/staff-directory': page([]), 'GET reliability/reliability/incidents': [403, {}] });
  assert.deepEqual(await w.list.load(ctx('director')), []);
  const { figureName, FIGURE_KEYS } = await app('src/drawn/wire/office/director.ts');
  for (const k of FIGURE_KEYS) assert.ok(figureName(k, 'x'.repeat(99)).split('|').every((x) => x.length <= 34 && x.length > 2), k);
});
test('a driver is chosen by name among the people who can sign in, never by typing a code', async () => {
  const { driverMatches } = await app('src/transport/api.ts');
  const list = [{ id: '1', userRef: 'u1', displayName: 'Hervé Éssomba', role: 'Driver' }, { id: '2', userRef: null, displayName: 'Hervé Nana' }, ...Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, userRef: `x${i}`, displayName: `Person ${i}` }))];
  assert.deepEqual(driverMatches(list, 'herve').map((p) => p.userRef), ['u1']); assert.deepEqual(driverMatches(list, 'essomba').length, 1);
  assert.equal(driverMatches(list, 'p').length, 0); assert.equal(driverMatches(list, 'person').length, 8);
});
test('every kind of privacy request the service keeps has plain words in both languages', async () => {
  const { privacyKind } = await app('src/admin/api.ts');
  for (const k of ['ACCESS', 'CORRECTION', 'COMPLAINT', 'INCIDENT', 'OBJECTION', 'RESTRICTION', 'PORTABILITY']) for (const l of ['en', 'fr']) assert.ok(privacyKind(k, l) && !/^[A-Z_]+$/.test(privacyKind(k, l)), `${k} ${l}`);
});

/* ---- the run through every form on the demo, 23 December 2026 */
test('"The person stays" asks for the right its service checks: only the one who approves', () => {
  assert.deepEqual(SCREENS['w-hr-exit'].rowActions[Object.keys(SCREENS['w-hr-exit'].rowActions).find((k) => en(k) === 'The person stays')].needs, ['m24:staff_approve']);
});
test('a vacancy is named by its job and an application by the person', async () => {
  hospital({ 'GET hr/hr/staff-records': page([
    { id: 'v', kind: 'vacancies', status: 'OPEN', version: 1, fields: { job: 'Night nurse', dept: 'Pharmacy' }, values: { job: 'Night nurse', dept: 'Pharmacy' } },
    { id: 'a', kind: 'applications', status: 'RECEIVED', version: 1, fields: { job: 'Night nurse', name: 'Test Person' }, values: { job: 'Night nurse', name: 'Test Person' } },
  ]) });
  const [v, a] = await SCREENS['w-hr-recruit'].list.load(ctx('hr'));
  assert.equal(v.title, 'Night nurse'); assert.equal(v.sub, 'Vacancy · Pharmacy');
  assert.equal(a.title, 'Test Person'); assert.equal(a.sub, 'Application · Night nurse');
});
test('the words about a month already calculated say how the change can still count', async () => {
  assert.match(SCREENS['w-monthly-run'].rowActions['Add an adjustment'].note, /refused.*\|.*refus/);
  hospital({ 'POST hr/hr/adjustments/x1/decision': [409, { error: 'run_already_live' }] });
  await assert.rejects(send(SCREENS['w-pay-approvals'].actions['Approve or refuse'], { 0: 'adjustment:x1:1', 1: 'Approve', 2: '' }), /refused/);
  assert.match(SCREENS['w-hr-contracts'].rowActions['Renew the contract|Renouveler le contrat'].note, /new dates start.*\|.*nouvelles dates/);
});
test('a refused date says what is wrong with it, not that another change exists', async () => {
  const { refusalFor } = await app('src/drawn/wire/office/base.ts'); const { ApiError } = await app('src/api/client.ts');
  const say = (detail) => refusalFor(new ApiError(409, 'x', { error: 'effective_date_conflict', details: detail ? [detail] : [] }));
  assert.match(say('TOO_FAR_AHEAD'), /than your hospital allows.*\|.*votre hôpital/); assert.match(say('BEFORE_HIRE'), /start.*\|.*début/); assert.match(say('BEFORE_LAST_CHANGE'), /earlier.*\|.*précède/);
  assert.match(say('REHIRE_NOT_AFTER_TERMINATION'), /after.*\|.*après/); assert.match(say(), /^Check the date/);
});

test('staff records: the Active button of the drawing filters, and the list does not stop at one hundred', async () => {
  const all = [...Array(130)].map((_, i) => ({ id: `s${i}`, ...NAME, status: i ? 'ACTIVE' : 'TERMINATED', version: 1 }));
  hospital({ 'GET hr/hr/staff': (c) => { const p = Number(c?.query?.page ?? 0); return { items: all.slice(p * 100, p * 100 + 100), page: p, size: 100, total: 130 }; } });
  const rows = await SCREENS['hr:w-staff-records'].list.load(ctx('hr'));
  assert.equal(rows.length, 130); assert.deepEqual(rows[0].tags, []); assert.deepEqual(rows[1].tags, ['Active']);
});
test('payroll: one payslip button a line, and from the hours of a person it opens that person’s payslip', async () => {
  const run = row({ id: 'r1', version: 1, status: 'APPROVED' }), shown = (id, r) => Object.entries(SCREENS[id].rowActions).filter(([k, w]) => /payslip/i.test(k) && w.kind !== 'missing' && (!w.when || w.when(r))).map(([k]) => en(k));
  assert.deepEqual(shown('w-monthly-run', run), ['Payslip']);
  const line = { id: 'a1', title: 'Person', raw: { id: 'a1', version: 1, staffId: 's1', staffNumber: 'S-1', status: 'DISPUTED' } };
  assert.deepEqual(shown('w-payroll-exceptions', line), ['Payslip']);
  const calls = hospital({ 'GET hr/hr/staff/s1/pay-file': { payslipsShown: true, payslips: [{ periodStart: '2026-11-01', periodEnd: '2026-11-30', gross: '10', totalDeductions: '1', net: '9', currency: 'XAF', breakdown: [] }] } });
  const d = await SCREENS['w-payroll-exceptions'].rowActions['Payslip|Bulletin de paie'].load(ctx('payroll'), line);
  assert.match(calls[0].path, /staff\/s1\/pay-file/); assert.equal(d.facts[1][1], 'S-1');
});
test('payroll home counts what its pages list', async () => {
  hospital({ ...PAYQ, 'GET hr/hr/runs': page([]), 'GET hr/hr/pay-questions': page([]), 'GET hr/hr/overtime': page([]), 'GET hr/hr/attendance': (c) => ({ items: [], total: c?.query?.status === 'CAPTURED' ? 4 : 1 }), 'GET hr/hr/advances': page([{ id: 'v1', ...NAME, kind: 'LOAN', status: 'REQUESTED', version: 1 }]) });
  const lines = await HOME.payroll(ctx('payroll')), of = (s) => String(JSON.stringify(lines.find((l) => l.screen === s)) ?? '');
  assert.match(of('w-payroll-exceptions'), /\b5\b/); assert.match(of('w-pay-approvals'), /\b1\b/);
});
test('a pay month is read as a month, not as its first day', async () => {
  hospital({ 'GET hr/hr/declarations': page([{ id: 'd1', kind: 'CNPS', payMonth: '2026-11-01', amount: '10', currency: 'XAF', status: 'PREPARED', version: 1 }]) });
  const [r] = await SCREENS['w-pay-declare'].list.load(ctx('payroll'));
  assert.match(r.sub, /November 2026/); assert.doesNotMatch(r.sub, /01\/11/);
});
test('nobody is said to have been told when the hospital only keeps the text', async () => {
  const both = async (w, v) => { hospital({ 'POST operations/operations/governance/announcements': {}, 'POST operations/operations/governance/actions': {} }); return (await send(w, v)).message; };
  const a = await both(SCREENS['w-dir-announce'].actions['New announcement'], { 0: 'Water', 1: 'No water', 2: 'Wards' }), b = await both(SCREENS['w-dir-actions'].actions['New action'], { 0: 'Repair', 1: 'u9', 2: '31/12/2026' });
  assert.match(a, /recorded.*\|.*enregistrée/); assert.doesNotMatch(a, /is sent|est envoyée/); assert.match(b, /recorded.*\|.*enregistrée/);
});
test('a grade change can be checked, then approved or refused, by those who approve staff changes', async () => {
  const w = SCREENS['w-hr-pay'].rowActions ?? {}, at = (status) => row({ id: 'g1', kind: 'promotions', status, version: 2 });
  const on = (r) => Object.entries(w).filter(([, x]) => x.when(r)).map(([k]) => en(k));
  assert.deepEqual(on(at('SUBMITTED')), ['Mark as checked']); assert.deepEqual(on(at('CHECKED')), ['Approve', 'Refuse']); assert.deepEqual(on(at('APPROVED')), []);
  assert.deepEqual(w['Approve|Approuver'].needs, ['m24:staff_approve']);
  await command('grade', w['Approve|Approuver'], { 0: '' }, at('CHECKED'), 'POST', 'hr/hr/staff-records/g1/steps', { expectedVersion: 2, action: 'approve', note: null, fields: {} });
});
test('the director is not offered a decision that belongs to those who approve staff changes', () => {
  const decide = SCREENS['w-dir-staff'].rowActions['Approve or refuse|Approuver ou refuser'];
  assert.equal(decide.when(row({ id: 'x', what: 'record' })), false); assert.ok(decide.when(row({ id: 'x', what: 'run' })));
});
test('the attendance of an earlier month can be printed', async () => {
  const w = SCREENS['w-attendance-all'].rowActions['Month attendance|Présence du mois'];
  const calls = hospital({ 'GET hr/hr/attendance': page([{ id: 'a', staffId: 's1', familyName: 'Person', staffNumber: 'S-1', workDate: '2026-11-03', clockIn: '2026-11-03T07:00:00Z', clockOut: '2026-11-03T15:00:00Z', status: 'APPROVED' }]) });
  const d = await w.load(ctx('hr'), row({ id: 'month', version: 0, month: '2026-11' }));
  assert.equal(d.lines.length, 1); assert.match(d.number, /01\/11\/2026/); assert.match(JSON.stringify(calls[0]), /2026-11-01/);
});
test('the director’s home counts every pay decision that waits, not only the pay runs', async () => {
  hospital({ ...PAYQ, 'GET reliability/reliability/incidents': page([]), 'GET operations/operations/governance/actions': { items: [] }, 'GET operations/operations/governance/account-entries': { items: [] }, 'GET hr/hr/rosters': page([]), 'GET hr/hr/runs': page([]),
    'GET hr/hr/final-settlements': page([{ id: 'z', ...NAME, status: 'CHECKED', version: 2 }]) });
  const lines = await HOME.director(ctx('director'));
  assert.deepEqual(lines.map((l) => [l.screen, l.count]), [['w-dir-staff', 1]]);
});
test('a backup says which part of the system it holds, never its long code; French counts and colons read well', async () => {
  hospital({ 'GET reliability/reliability/backups': page([{ id: 'b1', kind: 'FULL', snapshotId: 'human-resources-3b241101-e2bb-4255-8caf-4136c566a0f0', finishedAt: '2026-12-23T12:00:00Z', sizeBytes: 2048, status: 'VERIFIED', version: 1 }, { id: 'b2', kind: 'FULL', snapshotId: 'file-7', finishedAt: '2026-12-23T12:00:00Z', status: 'VERIFIED', version: 1 }]), 'GET hr/hr/runs': page([{ id: 'r', status: 'APPROVED', staffCount: 1, totalNet: '10', currency: 'XAF', version: 1 }]), 'GET reliability/reliability/facility-settings': { settings: [{ key: 'k', type: 'INTEGER', labelFr: 'Seuil', value: 3 }] } });
  const [b, other] = await SCREENS['w-backups'].list.load(ctx('admin'));
  assert.match(b.sub, /^Human resources · Full backup/); assert.doesNotMatch(b.sub, /3b241101/); assert.match(other.sub, /^Full backup/);
  assert.match((await SCREENS['w-monthly-run'].list.load(ctx('payroll', 'fr')))[0].sub, /^1 agent ·/);
  assert.match((await SCREENS['w-facility-setup'].list.load(ctx('admin', 'fr')))[0].sub, /^Actuellement : 3/);
});
