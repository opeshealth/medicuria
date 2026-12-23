/** Send, lose the answer, close the app, open it again: one record (src/api/oneRecord.ts). */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createRequire } from 'node:module';
import './bench.mjs';

const require = createRequire(import.meta.url);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (sub) => `${b64({ alg: 'RS256' })}.${b64({ iss: 'https://hospital.test/oidc', aud: 'g', sub, exp: Math.floor(Date.now() / 1000) + 900, medicuria_cell: 'c1', medicuria_facility: 'f1' })}.sig`;
let on;
/** The app is closed and opened: every module starts again, only the phone's secure storage stays. */
const restart = () => {
  for (const k of Object.keys(require.cache)) if (!k.includes('stub:native') && !k.includes('node_modules')) delete require.cache[k];
  on = Object.fromEntries(Object.entries({ client: 'api/client', session: 'shell/session', orders: 'consult/orders', gateway: 'medicuria/gateway', lab: 'lab/api', once: 'money/once' }).map(([k, p]) => [k, require(`../src/${p}.ts`)]));
};
const signIn = async (who) => { await on.client.setToken(token(who)); on.session.setStaffSession(null, null, who); };
/** The hospital, as the services do it: an id seen before is answered without a second record. */
let records, calls, mode;
const hospital = async (url, init) => {
  const body = init.body ? JSON.parse(init.body) : {}, id = body.businessKey ?? body.commandId, as = JSON.parse(Buffer.from(init.headers.Authorization.split('.')[1], 'base64url')).sub;
  calls.push({ id, as, author: init.headers['X-Medicuria-Entry-Author'] });
  if (mode === 'down') throw new TypeError('Network request failed');
  const say = (status, x) => ({ ok: status < 400, status, text: async () => JSON.stringify(x) });
  if (init.method !== 'POST') return say(200, {});
  if (mode === 'refuses') return say(409, { code: 'patient_deceased' });
  if (!records.has(id)) records.set(id, { path: new URL(url).pathname, as, body });
  if (mode === 'answer lost') throw new TypeError('Network request failed');
  return say(201, { id: `r-${id}`, requestId: `r-${id}`, paymentId: `r-${id}`, status: 'CONFIRMED' });
};
const scope = { patientId: 'p1', encounterId: 'e1' };
const exam = { refCode: 'XR-CHEST', examEn: 'Chest X-ray', examFr: null, modality: 'X-ray', modalityCode: 'DX' };
const SENDS = {
  payment: () => { const key = on.gateway.idempotencyKey(); return on.gateway.mx.command('operations', 'POST', 'operations/M19/billing/payments', { invoiceId: 'i1', tenderCode: 'CASH', amountMinor: 5000, receivedMinor: 5000, businessKey: `phone-${key}` }, key); },
  'laboratory order': () => on.orders.orderLabTests(scope, ['FBC'], 'ROUTINE'),
  'imaging order': () => on.orders.orderImaging(scope, { exam, display: 'Chest X-ray', priority: 'ROUTINE', indication: 'Cough', contrastRequired: false, screeningOutcome: 'CLEARED', screeningAnswers: {} }),
  'laboratory result': () => on.lab.enterAnalyte('s1', { testCode: 'FBC', analyteCode: 'HB', valueKind: 'QUANTITY', value: '12', unit: 'g/dL', observedAt: new Date('2026-12-23T08:00:00Z') }),
};
beforeEach(() => { records = new Map(); calls = []; mode = 'up'; restart(); globalThis.fetch = hospital; });
const lost = async (send, how = 'answer lost') => { mode = how; await assert.rejects(send(), (e) => e.status === 0); mode = 'up'; };

for (const [name, send] of Object.entries(SENDS)) {
  test(`${name}: send, lose the answer, restart, open again: one record, and it is said`, async () => {
    await signIn('anna'); await lost(send);
    restart(); await signIn('anna');
    assert.match(await on.client.whatBecameOfThem(), /sent on \d\d\/\d\d\/\d{4}.* is recorded\./);
    assert.equal(records.size, 1); assert.equal(await on.client.whatBecameOfThem(), null);
    await send(); assert.equal(records.size, 2, 'once it is answered, a new one may be made');
  });
  test(`${name}: restart and the same entry typed again at once: one record`, async () => {
    await signIn('anna'); await lost(send); restart(); await signIn('anna');
    await send(); assert.equal(records.size, 1);
    const ids = calls.filter((c) => c.id).map((c) => c.id); assert.equal(new Set(ids).size, 1); assert.ok(calls.filter((c) => c.id).every((c) => c.author === 'anna'));
  });
}
test('another entry for the same bill or patient: the first is asked and said, nothing new goes out until the next press', async () => {
  await signIn('anna'); await lost(SENDS['laboratory order']); restart(); await signIn('anna');
  const other = () => on.orders.orderLabTests(scope, ['FBC', 'MAL'], 'URGENT');
  await assert.rejects(other(), (e) => e.status === 422 && /laboratory order \(FBC\).* is recorded\. Nothing new was sent/.test(e.message));
  assert.equal(records.size, 1); await other(); assert.equal(records.size, 2);
});
test('still no answer: nothing new goes out, and other work is not held up', async () => {
  await signIn('anna'); await lost(SENDS['laboratory order'], 'down'); restart(); await signIn('anna'); mode = 'down';
  await assert.rejects(on.orders.orderLabTests(scope, ['FBC'], 'URGENT'), (e) => e.status === 422 && /has no answer yet/.test(e.message));
  assert.equal(new Set(calls.map((c) => c.id)).size, 1); mode = 'up';
  await on.orders.orderLabTests({ ...scope, patientId: 'p2' }, ['FBC'], 'ROUTINE'); assert.equal(records.size, 1);
  assert.match(await on.client.whatBecameOfThem(), /is recorded/); assert.equal(records.size, 2);
});
test('refused when asked: it is said in French, and it is over', async () => {
  await signIn('anna'); await lost(SENDS['imaging order'], 'down'); restart(); await signIn('anna'); on.client.setRequestLanguage('fr'); mode = 'refuses';
  assert.match(await on.client.whatBecameOfThem(), /La demande d’imagerie \(Chest X-ray\) envoyée le .* n’a pas été enregistrée/);
  assert.equal(await on.client.whatBecameOfThem(), null); assert.equal(records.size, 0);
});
test('sign-out and another person: B neither sends nor hears of A’s payment; A does', async () => {
  await signIn('anna'); await lost(SENDS.payment); mode = 'down'; await on.session.signOut(); restart(); mode = 'up'; calls = [];
  await signIn('bea'); assert.equal(await on.client.whatBecameOfThem(), null); assert.equal(calls.length, 0);
  await on.session.signOut(); await signIn('anna');
  assert.match(await on.client.whatBecameOfThem(), /The payment sent on .* is recorded/); assert.deepEqual([records.size, calls.every((c) => c.as === 'anna')], [1, true]);
});
