/** Alerts, the patient list and the person's own profile. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app, hospital, ctx } from './bench.mjs';

test('an alert is read by the names the hospital sends, and reading never acknowledges', async () => {
  const { getAlerts, markRead } = await app('src/profile/api.ts');
  const row = { item_id: 'i1', title: 'Critical result', body: 'Call the ward', severity: 'CRITICAL', reference: null, template_ref: 't', state: 'DELIVERED', local_escalated_at: null, created_at: '2026-12-23T08:00:00Z', read_at: null, acknowledged_at: null };
  const calls = hospital({ 'GET operations/operations/connectors/M37/inbox': [row, { ...row, item_id: 'i2', read_at: '2026-12-23T09:00:00Z' }], 'POST operations/operations/connectors/M37/inbox/read': { read: ['i1'] } });
  const a = await getAlerts();
  assert.deepEqual([a[0].id, a[0].body, a[0].read_at, a[0].created_at], ['i1', 'Call the ward', null, row.created_at]);
  await markRead();
  const sent = calls.filter((c) => c.method === 'POST');
  assert.deepEqual(sent.map((c) => [c.path, c.body]), [['operations/operations/connectors/M37/inbox/read', { itemIds: ['i1'] }]]);
});
test('a form can find any patient of the registry, and only women where a mother is asked for', async () => {
  const { findPatients, findWomen } = await app('src/drawn/wire/doctor/common.ts');
  const names = [{ patientId: 'p1', legalName: 'Patient One', administrativeSex: 'MALE' }, { patientId: 'p2', legalName: 'Patient Two', administrativeSex: 'FEMALE' }];
  const calls = hospital({ 'POST clinical/clinical/patients/search': { items: names.map(({ patientId }) => ({ patientId, identityStatus: 'VERIFIED' })) }, 'GET clinical/clinical/patients/names': { items: names } });
  assert.deepEqual((await findPatients(ctx('doctor'), 'patient')).map((o) => o.value), ['p1', 'p2']);
  assert.deepEqual((await findWomen(ctx('maternity'), 'patient')).map((o) => o.value), ['p2']);
  assert.deepEqual(calls[0].body, { legalName: 'patient' });
});

const source = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const HR = 'GET hr/hr/me/profile';
const person = (profile) => ({ linked: true, employment: { id: 'e1', givenName: 'Ada', familyName: 'One', departmentName: 'Ward', positionTitle: 'Nurse' }, profile });

test('a critical message is urgent and its level is a word in both languages', async () => {
  const { getAlerts, isUrgentAlert } = await app('src/profile/api.ts');
  const { profileWords } = await app('src/i18n/profile.ts');
  const rows = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((severity, i) => ({ item_id: `i${i}`, title: 'x', severity, state: 'DELIVERED' }));
  hospital({ 'GET operations/operations/connectors/M37/inbox': rows });
  const a = await getAlerts();
  assert.deepEqual(a.map(isUrgentAlert), [true, true, false, false]);
  for (const x of a) for (const l of ['en', 'fr']) assert.ok(profileWords[l].priorityWord[x.priority], `${x.priority} ${l}`);
});
test('saving the profile again changes nothing by itself: the address does not grow and the private number stays private', async () => {
  const { getStaffProfile, updateStaffProfile } = await app('src/profile/api.ts');
  const calls = hospital({ [HR]: person({ addressLine: 'Rue 1', city: 'Douala', country: 'Cameroon', workPhone: null, personalPhone: '+237600000000', version: 4 }), 'POST hr/hr/me/profile': {} });
  const p = await getStaffProfile();
  await updateStaffProfile({ name: p.name, phone: p.phone ?? '', address: p.address ?? '' });
  const { body } = calls.find((c) => c.method === 'POST');
  assert.deepEqual([body.addressLine, body.city, body.workPhone, body.personalPhone, body.expectedVersion], ['Rue 1', 'Douala', null, '+237600000000', 4]);
});
test('a first profile can be saved, and an emptied phone number is emptied', async () => {
  const { updateStaffProfile } = await app('src/profile/api.ts');
  const calls = hospital({ [HR]: person(null), 'POST hr/hr/me/profile': {} });
  await updateStaffProfile({ name: 'Ada', phone: '+237611111111' });
  assert.equal(calls.find((c) => c.method === 'POST').body.expectedVersion, 0);
  const again = hospital({ [HR]: person({ workPhone: '+237611111111', version: 1 }), 'POST hr/hr/me/profile': {} });
  await updateStaffProfile({ name: 'Ada', phone: '' });
  assert.equal(again.find((c) => c.method === 'POST').body.workPhone, null);
});
test('an account without a staff record is told so in its own language', async () => {
  const { getStaffProfile, NotLinkedToHr } = await app('src/profile/api.ts');
  hospital({ [HR]: { linked: false } });
  await assert.rejects(getStaffProfile(), (e) => e instanceof NotLinkedToHr);
});
const at = (h) => new Date(Date.now() + h * 3600000).toISOString();
const workday = { shifts: [{ startsAt: at(1), endsAt: at(9) }], attendance: [], lastGate: null };
test('my shifts come from the published roster of the week, and a missing check-in is never called an absence', async () => {
  const { getMyShifts } = await app('src/profile/api.ts');
  const s = (id, a, b, more) => ({ id, startsAt: at(a), endsAt: at(b), departmentName: 'Ward', arrivedAt: null, minutesLate: null, withoutClockRecord: false, ...more });
  const calls = hospital({ 'GET hr/hr/me/workday': workday, [HR]: person(null), 'GET hr/hr/staff/e1/work': { shifts: [s('old', -50, -42, { withoutClockRecord: true }), s('late', -26, -18, { arrivedAt: at(-25.8), minutesLate: 12 }), s('next', 50, 58)] } });
  const r = await getMyShifts();
  assert.equal(r.weekKnown, true);
  assert.deepEqual(r.shifts.map((x) => [x.id, x.department.name]), [['next', 'Ward']]);
  assert.deepEqual(r.recent.map((x) => [x.id, x.attendance?.status ?? null]), [['late', 'late'], ['old', null]]);
  const q = calls.find((c) => c.path.endsWith('/work')).query;
  assert.equal((Date.parse(q.to) - Date.parse(q.from)) / 86400000, 13);
});
test('when only today is known, the other days are not said to be free', async () => {
  const { getMyShifts } = await app('src/profile/api.ts');
  hospital({ 'GET hr/hr/me/workday': workday, [HR]: person(null), 'GET hr/hr/staff/e1/work': [500, {}] });
  const r = await getMyShifts();
  assert.deepEqual([r.weekKnown, r.shifts.length], [false, 1]);
  for (const p of ['app/(staff)/shifts.tsx', 'app/(staff)/shifts/[id].tsx']) { assert.match(source(p), /weekKnown/); assert.doesNotMatch(source(p), /t\.restDay/); }
});
test('error reports leave without addresses that name a patient', async () => {
  const { scrub } = await app('src/release/monitoring.ts');
  const id = '3b241101-e2bb-4255-8caf-4136c566a0f0';
  const out = scrub({ request: { url: `https://h.test/clinical/patients/${id}?name=Ada` }, breadcrumbs: [{ data: { url: `https://h.test/clinical/patients/names?ids=${id}`, method: 'GET' } }, { data: { from: `/chart/${id}`, to: '/desk?row=Ada' } }] });
  assert.doesNotMatch(JSON.stringify(out), /3b241101|Ada/);
  assert.equal(out.breadcrumbs[0].data.method, 'GET');
});
test('the staff pages show no code, no raw error and no manual of another job', () => {
  assert.doesNotMatch(source('app/(staff)/manual.tsx'), /certification exam|examen de certification|\?\? m\.sections\[0\]/);
  assert.doesNotMatch(source('app/(staff)/profile.tsx'), /\[me\.role/);
  assert.doesNotMatch(source('app/(staff)/my-leave.tsx'), /label=\{lt\.code\}|title=\{r\.leaveType\}|title=\{b\.leaveType\}/);
  assert.doesNotMatch(source('app/(staff)/my-tasks.tsx'), /\$\{k\.priority\}|toLocaleString\(\)/);
  assert.match(source('app/(staff)/access-card.tsx'), /NotInMedicuria/);
  assert.doesNotMatch(source('app/(staff)/edit-profile.tsx'), /fail\('Please|single: 'Single'|keep empty/);
  assert.doesNotMatch(source('app/(staff)/alerts/[id].tsx'), /undefined \? t\.loadError/);
});
