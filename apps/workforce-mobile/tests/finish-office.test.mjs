/** Office desks: papers offered on "Print documents", the staff directory of human resources, and the search of the audit trail. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SPEC } = await app('src/drawn/spec.ts');
const { buttonsOf } = await app('src/drawn/buttons.ts');
const { shownButtons } = await app('src/drawn/access.ts');
const { wireOf } = await app('src/drawn/wire/index.ts');
const page = (items) => ({ items, page: 0, size: 100, total: items.length });
const kinds = (desk, id, of = 'page') => Object.fromEntries(buttonsOf(desk, id, SPEC.screens[`${desk}:${id}`], of).map((b) => [b.key, b.target.kind]));
/** "Language and accessibility" is every desk's own and needs no office right. */
const shown = (desk, id, held, of = 'page') => shownButtons(desk, id, SPEC.screens[`${desk}:${id}`], of, { desk, role: null, held }).map((b) => b.key).filter((k) => !k.startsWith('Language and'));

test('Print documents: each office paper that can be read is made or its page is opened', () => {
  const hr = kinds('hr', 'w-print-documents');
  assert.deepEqual([hr['Staff register · A4'], hr['Leave register · A4'], hr['Licence register · A4']], ['doc', 'doc', 'doc']);
  assert.deepEqual([hr['Employment certificate · A4'], hr['Leave approval · A5'], hr['Duty roster · A4']], ['open', 'open', 'open']);
  const pay = kinds('payroll', 'w-print-documents');
  assert.deepEqual([pay['Payroll journal · A4'], pay['CNPS declaration · A4'], pay['Salary grid · A4']], ['doc', 'doc', 'doc']);
  assert.deepEqual([pay['Payslip · A5'], pay['Salary transfer list · A4']], ['open', 'open']);
  const dir = kinds('director', 'w-print-documents');
  for (const k of ['Management report · A4', 'Daily report · A4', 'Finance summary · A4', 'Staff summary · A4']) assert.equal(dir[k], 'doc', k);
  assert.equal(dir['Incident report · A4'], 'open');
  const admin = kinds('admin', 'w-print-documents');
  assert.deepEqual([admin['Service interruption log · A4'], admin['Management report · A4']], ['doc', 'doc']);
  // These papers need the sign-in service: they are not made up.
  assert.deepEqual([admin['Accounts and jobs list · A4'], admin['Emergency access register · A4']], ['missing', 'missing']);
});
test('a paper is offered only with the right its data needs', () => {
  assert.deepEqual(shown('hr', 'w-print-documents', []), []);
  assert.deepEqual(shown('hr', 'w-print-documents', ['m24:leave_read']), ['Leave approval · A5', 'Leave register · A4']);
  assert.ok(!shown('admin', 'w-print-documents', ['m40:health_read']).includes('Management report · A4'));
  assert.deepEqual(shown('payroll', 'w-print-documents', ['m24:staff_read']), []);
});
test('every office page and button names a right a job holds, and is drawn or named in both languages', async () => {
  const { SCREENS } = await app('src/drawn/wire/office.ts');
  const known = new Set(readFileSync(new URL('../src/medicuria/jobRights.generated.json', import.meta.url), 'utf8').match(/"[a-z0-9]+:[a-z_]+"/g).map((x) => x.slice(1, -1)));
  const heldByNobody = ['m24:attendance_read', 'm24:overtime_authorize', 'm24:confidential_read'], bad = [];
  for (const [k, w] of Object.entries(SCREENS)) {
    const drawn = Object.entries(SPEC.screens).filter(([id]) => id === k || (!k.includes(':') && id.endsWith(`:${k}`))).map(([, x]) => x);
    if ((w.list || w.page || w.figures) && !w.needs?.length) bad.push(k);
    for (const [part, map] of [['buttons', w.actions], ['rowButtons', w.rowActions]]) for (const [label, a] of Object.entries(map ?? {})) {
      if (!label.includes('|') && !drawn.some((x) => x[part].some((b) => b.label.split('|')[0] === label))) bad.push(`${k} ${label}: not drawn`);
      if (a.kind !== 'missing' && !a.needs?.length) bad.push(`${k} ${label}: no right`);
      for (const n of (a.needs ?? []).flatMap((x) => x.split('+'))) if (!n.startsWith('service:') && !known.has(n) && !heldByNobody.includes(n)) bad.push(`${k} ${label}: ${n}`);
      for (const f of a.fields ?? []) if (!/^[^|]+\|[^|]+$/.test(f.l)) bad.push(`${k} ${label}: ${f.l}`);
    }
  }
  assert.deepEqual(bad, []);
});
test('the staff register prints the lines the service sent', async () => {
  hospital({ 'GET hr/hr/staff': page([{ id: 'a', staffNumber: 'S-1', givenName: 'Test', familyName: 'Person', positionTitle: 'Nurse', departmentCode: 'W', status: 'ACTIVE' }]), 'GET hr/hr/organisation': { departments: [{ code: 'W', name: 'Ward' }] } });
  const d = await wireOf('hr', 'w-print-documents').actions['Staff register · A4'].load(ctx('hr'), null);
  assert.deepEqual(d.lines, [['S-1', 'Test Person', 'Nurse', 'Ward']]);
});
test('human resources works from the staff directory; the director only prints the certificate', async () => {
  const hr = kinds('hr', 'w-staff-directory', 'record');
  assert.deepEqual([hr['Employment certificate'], hr['Print work certificate'], hr['Update contact details'], hr['Record a certificate'], hr['End employment']], ['doc', 'doc', 'form', 'form', 'form']);
  assert.equal(kinds('hr', 'w-staff-directory')['New staff member'], 'form');
  assert.ok(!shown('hr', 'w-staff-directory', ['m24:staff_read'], 'record').includes('End employment'));
  assert.deepEqual(shown('director', 'w-staff-directory', ['m24:staff_read'], 'record'), ['Print work certificate']);
  const calls = hospital({ 'POST hr/hr/staff/p-1/leaving': { id: 'x' } });
  await wireOf('hr', 'w-staff-directory').rowActions['End employment'].submit({ values: { 0: '31/12/2026', 1: 'Retirement', 2: 'Reached the age' }, row: { id: 'p-1', title: 'Test Person', raw: { id: 'p-1' } }, key: KEY, ctx: ctx('hr') });
  assert.equal(calls[0].path, 'hr/hr/staff/p-1/leaving'); assert.equal(calls[0].body.kind, 'RETIREMENT');
});
test('my leave: the decision can be printed only once it is approved, with the person’s own name', async () => {
  const w = wireOf('hr', 'w-my-leave').rowActions['Leave approval'], r = { id: 'l', title: 'Annual leave', status: { label: 'Approved|Approuvé' }, raw: { status: 'APPROVED', fromDate: '2027-01-04', toDate: '2027-01-08', days: '5' } };
  assert.equal(w.when(r), true); assert.equal(w.when({ ...r, raw: { ...r.raw, status: 'SUBMITTED' } }), false);
  assert.ok(wireOf('hr', 'w-my-leave').rowActions['Withdraw the request|Retirer la demande'], 'what the page had stays');
  hospital({ 'GET hr/hr/me/profile': { linked: true, employment: { id: 'a', staffNumber: 'S-1', givenName: 'Test', familyName: 'Person' } } });
  const d = await w.load(ctx('hr'), r);
  assert.deepEqual(d.facts.slice(0, 3).map((x) => x[1]), ['Test Person', 'S-1', 'Annual leave']);
});
test('reports of the director carry the management report', () => {
  assert.equal(kinds('director', 'w-reports', 'record')['Management report'], 'doc');
  assert.ok(wireOf('director', 'w-reports').rowActions['See the report|Voir le rapport'], 'what the page had stays');
});

const U = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const event = { eventId: U(5), occurredAt: '2026-12-23T09:00:00Z', actorRef: U(1), departmentCode: 'W', action: 'PATIENT_READ', outcome: 'DENIED', subjectRef: U(9), source: 'clinical.read' };
const NAMED = { items: [{ id: 's', userRef: U(1), displayName: 'Test Person' }] };
test('audit search: person and date are sent to the service, and the page then lists the answer', async () => {
  const w = wireOf('admin', 'w-audit-search'), find = w.actions['Search the audit trail'];
  assert.deepEqual(find.needs, ['m34:search']);
  const calls = hospital({ 'GET audit/audit/activity': { items: [event], nextCursor: 'more' }, 'GET hr/hr/staff-directory': NAMED, 'GET audit/audit/events': [] });
  const out = await find.submit({ values: { 0: U(1), 1: '20/12/2026', 2: '21/12/2026', 3: 'Refused' }, row: null, key: KEY, ctx: ctx('admin') });
  assert.equal(out.open, '/(staff)/desk/w-audit-search');
  const rows = await w.list.load(ctx('admin')), q = calls.find((c) => c.path === 'audit/audit/activity').query;
  assert.deepEqual([q.staff, q.outcome, q.limit], [U(1), 'DENIED', '100']);
  // The hospital's own days: midnight in Douala; the last day is included.
  assert.deepEqual([q.from, q.to], ['2026-12-19T23:00:00.000Z', '2026-12-21T23:00:00.000Z']);
  assert.equal(rows[0].notice, true); assert.match(rows[0].title, /Test Person/); assert.match(rows[0].sub, /100/);
  assert.equal(calls.filter((c) => c.path === 'audit/audit/activity').length, 1, 'one search is one reading in the trail');
  await w.list.load(ctx('admin'));
  assert.equal(calls.filter((c) => c.path === 'audit/audit/activity').length, 2, 'refreshed when asked again');
  assert.match(rows[1].sub, /Test Person/); assert.equal(rows[1].status.tone, 'bad');
  assert.doesNotMatch(JSON.stringify({ ...rows[1], raw: 0, id: 0 }), new RegExp(U(9)), 'no patient reference on the screen');
});
test('audit search: another person on the same phone does not see the last search, and the latest events come back', async () => {
  const w = wireOf('admin', 'w-audit-search');
  let calls = hospital({ 'GET audit/audit/events': [] });
  await w.list.load({ ...ctx('admin'), userId: 'staff-2' });
  assert.deepEqual(calls.map((c) => c.path), ['audit/audit/events']);
  await w.actions['Show the latest|Voir les derniers'].submit({ values: {}, row: null, key: KEY, ctx: ctx('admin') });
  calls = hospital({ 'GET audit/audit/events': [] });
  await w.list.load(ctx('admin'));
  assert.deepEqual(calls.map((c) => c.path), ['audit/audit/events']);
});
test('audit search: a refusal is said in the form and the page keeps its latest events', async () => {
  const w = wireOf('admin', 'w-audit-search');
  const calls = hospital({ 'GET audit/audit/activity': [403, { error: 'permission_denied' }], 'GET audit/audit/events': [] });
  await assert.rejects(w.actions['Search the audit trail'].submit({ values: { 0: '', 1: '20/12/2026', 2: '', 3: '' }, row: null, key: KEY, ctx: ctx('admin') }), (e) => e.status === 422 && /not search/.test(e.message));
  await w.list.load(ctx('admin'));
  assert.equal(calls.at(-1).path, 'audit/audit/events');
});
test('audit search: a last day before the first is stopped', () => {
  const { check } = wireOf('admin', 'w-audit-search').actions['Search the audit trail'];
  assert.equal(check({ 0: '', 1: '20/12/2026', 2: '19/12/2026', 3: '' }).length, 1);
  assert.equal(check({ 0: '', 1: '20/12/2026', 2: '', 3: '' }).length, 0);
});
test('the emergency access review opens the access page of the app', () => {
  const b = wireOf('admin', 'w-adm-access').actions['Review an emergency access'];
  assert.equal(b.href(null, ctx('admin')), '/(staff)/admin-sessions'); assert.deepEqual(b.needs, ['m33:read']);
});
