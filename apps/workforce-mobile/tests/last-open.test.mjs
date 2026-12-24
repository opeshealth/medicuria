/** Entries kept without network, reports, merge by choice, the pharmacy's settings and the ward manager's admission. */
import test, { beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { app, hospital, ctx, KEY } from './bench.mjs';

const realInterval = globalThis.setInterval;
globalThis.setInterval = (...a) => { const t = realInterval(...a); t.unref?.(); return t; };
after(() => { globalThis.setInterval = realInterval; });

const [client, session, offline, reg] = [await app('src/api/client.ts'), await app('src/shell/session.ts'), await app('src/api/offline.ts'), await app('src/drawn/register20-api.ts')];
const { createMobileGateway } = await import('../../web/lib/mobile-gateway.mjs');
const shared = (await app('src/drawn/wire/shared.ts')).SCREENS, ward = (await app('src/drawn/wire/ward.ts')).SCREENS, lab = (await app('src/drawn/wire/lab.ts')).SCREENS;
const { mergeByChoice } = await app('src/drawn/wire/reception/records.ts');
const { stepKey } = await app('src/drawn/wire/util.ts');
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const claimsOf = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url'));
const signIn = async (who) => { await client.setToken(`${b64({ alg: 'RS256' })}.${b64({ iss: 'https://hospital.test/oidc', aud: 'g', sub: who, exp: Math.floor(Date.now() / 1000) + 900, medicuria_cell: 'c1', medicuria_facility: 'f1' })}.${'s'.repeat(20)}`); session.setStaffSession(null, null, who); };
const down = () => { throw new TypeError('Network request failed'); };
const page = shared['w-offline-sync'], sendNow = page.rowActions['Send now'];
const press = async (row) => sendNow.submit({ values: {}, row, key: KEY, ctx: ctx('sonographer') });

/** The hospital: the real gateway in front of a service that records one entry per key, as the services do. */
function online({ answer = () => null, loseAnswer = false } = {}) {
  const records = new Map(), arrived = [];
  let losing = loseAnswer;
  const gateway = createMobileGateway({ env: { MEDICURIA_CLINICAL_API_ORIGIN: 'http://clinical.test' }, verify: async (t) => claimsOf(t), exchange: async (t) => ({ ok: true, token: t }),
    fetcher: async (_url, init) => {
      const key = init.headers.get('idempotency-key'), by = claimsOf(init.headers.get('authorization').slice(7)).sub;
      arrived.push({ key, by });
      const refusal = answer(key);
      if (refusal) return refusal;
      if (!records.has(key)) records.set(key, by);
      return Response.json({}, { status: 201 });
    } });
  globalThis.fetch = async (url, init) => {
    const r = await gateway(new Request(url, init), new URL(url).pathname.replace('/api/mobile/v1/', '').split('/'));
    if (losing) { losing = false; down(); }
    return r;
  };
  return { records, arrived };
}
let n = 100;
const keepOne = async () => { const key = U(++n); globalThis.fetch = down; assert.equal((await reg.write('clinical', 'POST', `x/${n}`, { n }, key)).kind, 'queued'); return key; };
beforeEach(async () => { for (const w of ['anna', 'bea']) { await signIn(w); for (const q of await offline.listQueued()) await offline.discardQueued(q.cid); } await signIn('anna'); });

test('without network the entry is kept, shown on the page, and "Send now" does not claim it is sent', async () => {
  const key = await keepOne(), [row] = await page.list.load(ctx('sonographer'));
  assert.deepEqual([row.id, row.status.label, sendNow.when(row)], [key, 'Waiting to be sent|En attente d’envoi', true]);
  const out = await press(row);
  assert.equal(out.kind, 'queued'); assert.match(out.message, /^1 still waiting.*\|1 encore/);
  assert.equal((await offline.listQueued())[0].cid, key);
});
test('when the network is back it is sent once, with its own key, and the page is empty', async () => {
  const key = await keepOne(), hosp = online(), [row] = await page.list.load(ctx('sonographer'));
  assert.equal((await press(row)).kind, 'sent');
  await offline.triggerFlush(true);
  assert.deepEqual(hosp.arrived, [{ key, by: 'anna' }]);
  assert.deepEqual(await page.list.load(ctx('sonographer')), []);
});
test('two presses at once make one round', async () => {
  const key = await keepOne(), hosp = online();
  await Promise.all([offline.triggerFlush(true), offline.triggerFlush(true)]);
  assert.deepEqual(hosp.arrived.map((a) => a.key), [key]);
});
test('a lost answer makes no second copy: the same key goes again and the hospital has one record', async () => {
  const key = await keepOne(), hosp = online({ loseAnswer: true });
  await offline.triggerFlush(true);
  assert.equal((await offline.countWaiting()).pending, 1, 'recorded there, but the phone does not know it yet');
  await offline.triggerFlush(true);
  assert.deepEqual([hosp.arrived.map((a) => a.key), hosp.records.size, (await offline.countWaiting()).pending], [[key, key], 1, 0]);
});
test('a refused entry is kept and the reason is told; it is not sent again and does not hold up the next one', async () => {
  const bad = await keepOne(), good = await keepOne();
  const hosp = online({ answer: (k) => (k === bad ? Response.json({ error: { message: 'The date is wrong.' } }, { status: 422 }) : null) });
  await offline.triggerFlush(true);
  const list = await page.list.load(ctx('sonographer'));
  assert.deepEqual(list.map((r) => r.id), [bad]);
  assert.equal(list[0].status.label, 'Refused, needs you|Refusée, à revoir');
  assert.deepEqual(list[0].facts[0], ['Why it was refused|Motif du refus', 'The date is wrong.']);
  assert.equal(sendNow.when(list[0]), false);
  await offline.triggerFlush(true);
  assert.deepEqual([hosp.arrived.map((a) => a.key), [...hosp.records.keys()]], [[bad, good], [good]]);
});
test('an entry is never sent under another person’s name, neither by the phone nor past the gateway', async () => {
  const key = await keepOne();
  await signIn('bea');
  const hosp = online(), [row] = await page.list.load(ctx('sonographer'));
  assert.match(row.title, /^1 from another person/); assert.equal(sendNow.when(row), false);
  await offline.triggerFlush(true);
  assert.equal(hosp.arrived.length, 0);
  // A phone that got it wrong all the same: the gateway compares the author with the sign-in.
  const r = await globalThis.fetch(`https://hospital.test/api/mobile/v1/clinical/x/1`, { method: 'POST', body: '{}', headers: { Authorization: `Bearer ${await client.getToken()}`, 'Idempotency-Key': key, 'X-Medicuria-Entry-Author': 'anna' } });
  assert.deepEqual([r.status, (await r.json()).error, hosp.arrived.length], [403, 'entry_author_mismatch', 0]);
  await signIn('anna'); await offline.triggerFlush(true);
  assert.deepEqual([...hosp.records], [[key, 'anna']]);
});

const send = (a, values, row = null, desk = 'director') => a.submit({ values, row, key: KEY, ctx: ctx(desk) });
test('a report is asked for, then prepared; without an answer to the second step its line offers it', async () => {
  const def = { id: U(1), nameEn: 'Activity', status: 'APPROVED', maxPeriodDays: 92, requiredPermission: 'm28:read_operations' }, run = { id: U(2), nameEn: 'Activity', status: 'QUEUED' };
  const base = { 'GET analytics/analytics/reports': { items: [def] }, 'GET analytics/analytics/runs': { items: [run] }, [`POST analytics/analytics/reports/${U(1)}/runs`]: [202, run] };
  let calls = hospital({ ...base, 'POST analytics/analytics/runs/process': { succeeded: 1, failed: 0 } });
  const w = shared['w-reports'], rows = await w.list.load(ctx('director')), make = w.rowActions['Make the report|Établir le rapport'], now = w.rowActions['Prepare it now|Préparer maintenant'];
  assert.match((await send(make, { 0: '01/12/2026', 1: '23/12/2026' }, rows[1])).message, /is ready/);
  assert.deepEqual(calls.slice(-2).map((c) => [c.path.split('/').at(-1), c.key]), [['runs', KEY], ['process', stepKey(KEY, 1)]]);
  hospital({ ...base, 'POST analytics/analytics/runs/process': 'no answer' });
  assert.match((await send(make, { 0: '01/12/2026', 1: '23/12/2026' }, rows[1])).message, /not ready yet/);
  assert.deepEqual(rows.map((r) => now.when(r)), [true, false]);
  calls = hospital({ 'POST analytics/analytics/runs/process': [502, { error: 'service_unreachable' }] });
  await assert.rejects(send(now, {}, rows[0]), (e) => e.status === 502);
});
test('a report names each figure, and says which one was not counted or is hidden', async () => {
  const row = (x) => ({ dimensionKey: 'ALL', currency: null, state: 'OK', numerator: '12', denominator: null, value: '12', ...x });
  hospital({ [`GET analytics/analytics/runs/${U(2)}`]: { id: U(2), result: { sections: [{ metricKey: 'ops.visits', state: 'AVAILABLE', rows: [row(), row({ dimensionKey: 'WARD_A', state: 'SUPPRESSED', value: null, numerator: null })] }, { metricKey: 'billing.paid', state: 'NOT_COMPUTED', rows: [] }] } } });
  const doc = await shared['w-reports'].rowActions['See the report|Voir le rapport'].load(ctx('director'), { id: 'r', title: 'Activity', raw: { run: { id: U(2) } } });
  assert.deepEqual(doc.lines, [['Ops visits', '12'], ['Ops visits · Ward a', 'Hidden: too few people'], ['Billing paid', 'Not counted for these dates']]);
});

test('merge: both records are found and chosen, named by their number; the same one twice is refused', async () => {
  const found = { patientId: U(5), legalName: 'Test Person', patientNumber: 'SPH-0000123', dateOfBirth: '1990-01-01', administrativeSex: 'female' };
  const calls = hospital({ 'GET clinical/clinical/patients': { items: [found] }, 'POST clinical/clinical/patients/search': { items: [{ patientId: U(5), patientNumber: 'SPH-0000123' }] }, 'GET clinical/clinical/patients/names': { items: [found] }, 'POST clinical/clinical/patients/merge-requests': [201, {}] });
  const [keepIt] = mergeByChoice.fields;
  assert.match((await keepIt.options(ctx('admin'), null))[0].label, /^SPH-0000123 · Test Person/);
  assert.deepEqual((await keepIt.find(ctx('admin'), 'Test Person')).map((o) => o.value), [U(5)]);
  assert.equal(mergeByChoice.check({ 0: U(5), 1: U(5) }).length, 1); assert.equal(mergeByChoice.check({ 0: U(5), 1: U(6) }).length, 0);
  await send(mergeByChoice, { 0: U(5), 1: U(6), 2: 'Passport', 3: 'AB 12345' }, null, 'admin');
  assert.deepEqual(calls.at(-1).body, { commandId: KEY, sourcePatientId: U(6), targetPatientId: U(5), evidenceRef: 'PASSPORT:AB-12345' });
});
test('pharmacy settings: what the hospital put in force is shown, a rule it never changed says so', async () => {
  hospital({ 'GET pharmacy/pharmacy/config/DISPENSING': [{ configKey: 'MEDICINES_WAIT_FOR_PAYMENT', status: 'ACTIVE', body: { required: false } }, { configKey: 'SECOND_CHECK_SCOPE', status: 'PROPOSED', body: { codes: ['ALL'] } }, { configKey: 'NOT_SUPPLIED_REASONS', status: 'ACTIVE', body: '{"codes":["NO_MONEY","OUT_OF_STOCK"]}' }] });
  const rows = await lab['pharmacist:w-settings'].list.load(ctx('pharmacist')), of = (id) => rows.find((r) => r.id === id).sub;
  assert.deepEqual([of('MEDICINES_WAIT_FOR_PAYMENT'), of('NOT_SUPPLIED_REASONS')], ['No', 'No money, Out of stock']);
  assert.match(of('SECOND_CHECK_SCOPE'), /Standard rule/);
  // Every rule the service knows has its line here.
  const java = readFileSync(new URL('../../../services/pharmacy-core/src/main/java/org/medicuria/pharmacy/ConfigService.java', import.meta.url), 'utf8');
  assert.equal(java.match(/case DispenseService\.PARTIAL_REASON_REQUIRED[\s\S]*?default->throw/)[0].match(/Service\.[A-Z_]+/g).length, rows.length);
});
test('admit or transfer: a ward manager without own visits chooses a patient who waits for a bed, and gives it', async () => {
  const P = U(7), E = U(8), B = U(9);
  const calls = hospital({ 'GET clinical/clinical/encounters/worklist': { items: [] }, 'GET clinical/clinical/patients/names': { items: [{ patientId: P, legalName: 'Test Person' }] },
    'GET clinical/clinical/adt/admission-requests': { items: [{ patientId: P, encounterId: E, state: 'WAITING_FOR_BED', wardAsked: 'Ward A', reason: 'Fever' }] }, [`POST clinical/clinical/beds/${B}/assignments`]: [201, {}] });
  const a = ward['w-ward-beds'].actions['Admit or transfer'], [who] = await a.fields[1].options(ctx('ward_nurse'), null), v = { 0: 'Admit', 1: who.value };
  assert.match(who.label, /Test Person.*waits for a bed/);
  assert.deepEqual(a.fields.map((f) => !f.when || f.when(v)), [true, true, false, false, true, false, false]);
  await send(a, { ...v, 4: B }, null, 'ward_nurse');
  assert.deepEqual([calls.at(-1).path, calls.at(-1).body], [`clinical/clinical/beds/${B}/assignments`, { commandId: KEY, encounterId: E, patientId: P }]);
  const visit = { 0: 'Admit', 1: `${P}~${E}` };
  assert.deepEqual(a.fields.map((f) => !f.when || f.when(visit)), [true, true, false, true, false, true, false]);
});
test('the sonographer’s shared pages: leave, attendance and certificates send what the staff service takes', async () => {
  const src = (f) => readFileSync(new URL(`../../../services/hr-payroll-core/src/main/java/org/medicuria/hr/${f}.java`, import.meta.url), 'utf8');
  const takes = (f, rec) => src(f).match(new RegExp(`record ${rec}\\(([^)]*)\\)`))[1].split(',').map((x) => x.trim().split(' ').at(-1));
  const calls = hospital({ 'POST hr/hr/me/leave-requests': [201, {}], 'POST hr/hr/me/requests': [201, {}], 'POST hr/hr/me/credentials': [201, {}], [`POST hr/hr/me/leave-requests/${U(1)}/withdraw`]: {}, [`POST hr/hr/me/credentials/${U(1)}/withdraw`]: {} });
  const row = { id: U(1), title: 'x', raw: { id: U(1), version: 1 } }, sono = (a, v, r = null) => send(a, v, r, 'sonographer');
  const action = (id, word) => Object.entries({ ...shared[id].actions, ...shared[id].rowActions }).find(([k]) => k.startsWith(word))[1];
  await sono(action('w-my-leave', 'Request leave'), { 0: '01/02/2027', 1: '03/02/2027', 2: U(2) });
  await sono(action('w-my-leave', 'Withdraw the request'), { 0: 'Plans changed' }, row);
  await sono(action('w-attendance', 'Explain a day'), { 0: '01/12/2026', 1: 'Forgot to badge', 2: 'Left the badge at home', 3: '08:00', 4: '16:00' });
  await sono(action('cert', 'Add a certificate'), { 0: 'Ultrasound course', 1: '', 2: 'Certificate', 3: 'Test school', 4: '' });
  await sono(action('cert', 'Withdraw it'), {}, row);
  const sent = calls.filter((c) => c.method === 'POST');
  [['TimeService', 'SelfLeaveIn'], ['TimeService', 'SelfLeaveWithdrawIn'], ['SelfRequestService', 'SelfRequestIn'], ['ProfileService', 'CredentialRequest'], ['ProfileService', 'WithdrawRequest']]
    .forEach(([f, rec], i) => { const known = takes(f, rec); for (const k of Object.keys(sent[i].body)) assert.ok(known.includes(k), `${rec}: ${k}`); });
  assert.equal(sent.length, 5); assert.ok(sent.every((c) => c.key === KEY));
});
