/** Several people on one phone: entries kept offline stay with the person who made them. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { app } from './bench.mjs';

const [client, session, offline, reg] = [await app('src/api/client.ts'), await app('src/shell/session.ts'), await app('src/api/offline.ts'), await app('src/drawn/register20-api.ts')];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (sub, facility = 'f1') => `${b64({ alg: 'RS256' })}.${b64({ iss: 'https://hospital.test/oidc', aud: 'g', sub, exp: Math.floor(Date.now() / 1000) + 900, medicuria_cell: 'c1', medicuria_facility: facility })}.sig`;
const signIn = async (who, facility) => { await client.setToken(token(who, facility)); session.setStaffSession(null, null, who); };
const uuid = (n) => `3b241101-e2bb-4255-8caf-${String(n).padStart(12, '0')}`;
const entry = (n) => ({ cid: uuid(n), method: 'POST', path: `clinical/x/${n}`, body: { n }, headers: { 'Idempotency-Key': uuid(n) }, born_at: Date.now() });
const ok = { ok: true, status: 200, text: async () => '{}' };
/** The network: every call is recorded with the person of the token it carried. */
let sent = [];
const network = (answer) => { sent = []; globalThis.fetch = async (url, init) => {
  const h = init.headers;
  sent.push({ path: new URL(url).pathname.replace('/api/mobile/v1/', ''), as: JSON.parse(Buffer.from(h.Authorization.split('.')[1], 'base64url')).sub, author: h['X-Medicuria-Entry-Author'], scope: h['X-Medicuria-Entry-Scope'], key: h['Idempotency-Key'] });
  return answer(url, init);
}; };
const down = () => { throw new TypeError('Network request failed'); };
let n = 0;
beforeEach(async () => { // empty the queue as each person it belongs to
  for (const [w, f] of [['anna', 'f1'], ['bea', 'f1']]) { await signIn(w, f); for (const q of await offline.listQueued()) await offline.discardQueued(q.cid); }
  network(down);
});

test('an entry goes out only as the person who made it, with the same key', async () => {
  await signIn('anna'); await offline.enqueue(entry(++n));
  await signIn('bea'); network(async () => ok);
  await offline.triggerFlush(true);
  assert.equal(sent.length, 0);
  assert.deepEqual([(await offline.listQueued()).length, await offline.countOthers()], [0, 1]);
  await offline.discardQueued(uuid(n)); await offline.dropBlocked();
  assert.equal(await offline.countOthers(), 1, 'the next person can neither see nor remove it');
  await signIn('anna'); await offline.triggerFlush();
  assert.deepEqual(sent, [{ path: `clinical/x/${n}`, as: 'anna', author: 'anna', scope: 'c1/f1', key: uuid(n) }]);
  assert.deepEqual(await offline.countWaiting(), { pending: 0, blocked: 0 });
});
test('a change of person in the middle of a round stops the first person’s entries', async () => {
  await signIn('anna'); await offline.enqueue(entry(++n)); await offline.enqueue(entry(++n));
  network(async () => { await signIn('bea'); return ok; });
  await offline.triggerFlush();
  assert.deepEqual(sent.map((s) => s.as), ['anna']);
  assert.equal(await offline.countOthers(), 1);
});
test('an entry stays with its hospital, and one without a known author is never sent', async () => {
  await signIn('anna', 'f2'); await offline.enqueue(entry(++n));
  await signIn('anna'); network(async () => ok); await offline.triggerFlush();
  assert.equal(sent.length, 0);
  await client.setToken(null); session.setStaffSession(null, null, null);
  await assert.rejects(offline.enqueue(entry(++n)), /nobody is signed in/);
});
test('a send that gives up after the next person signed in still belongs to the first', async () => {
  await signIn('anna');
  network(async () => { await signIn('bea'); down(); });
  assert.equal((await reg.write('clinical', 'POST', 'late', {}, uuid(++n))).kind, 'queued');
  assert.deepEqual([(await offline.listQueued()).length, await offline.countOthers()], [0, 1]);
  await signIn('anna');
  const [q] = await offline.listQueued();
  assert.deepEqual([q.by, q.scope, q.headers['Idempotency-Key']], ['anna', 'c1/f1', uuid(n)]);
  assert.ok(q.session > Date.now());
});
test('a send without an answer is given up and kept; the next round uses the same key', async (t) => {
  await signIn('anna'); await offline.enqueue(entry(++n));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  network((_u, init) => new Promise((_, no) => init.signal.addEventListener('abort', () => no(new Error('aborted')))));
  const round = offline.triggerFlush();
  while (!sent.length) await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(20_000); await round;
  t.mock.timers.reset();
  assert.equal((await offline.countWaiting()).pending, 1);
  const first = sent[0].key; network(async () => ok); await offline.triggerFlush();
  assert.deepEqual([sent[0].key, (await offline.countWaiting()).pending], [first, 0]);
});
test('sign-out ends with no network at all and keeps the entry; the words say so in both languages', async () => {
  await signIn('anna'); await offline.enqueue(entry(++n));
  network(() => new Promise(() => {}));
  await session.signOut();
  assert.equal(session.getSession().kind, null); assert.equal(await client.getToken(), null);
  assert.equal(await offline.countOthers(), 1);
  assert.match(offline.signOutWords(1, 0, false), /One entry has not reached the hospital yet/);
  assert.match(offline.signOutWords(2, 1, true), /2 saisies n’ont pas encore[\s\S]*pointage/);
  assert.equal(offline.signOutWords(0, 0, true), null);
});
test('the offline service is told of a sign-out on the side: an answer that never comes is given up', async () => {
  const { apiCall } = await import('../../../packages/mobile-runtime/src/enrollment.ts');
  const r = await apiCall({ base: 'https://h.test', token: () => 't', uuid: () => uuid(1), http: () => new Promise(() => {}), limitMs: 20 }, 'POST', '/x');
  assert.deepEqual(r, { ok: false, code: 'network', status: 0 });
});
test('attendance is shown and corrected on the hospital’s clock, whatever zone it has set', async () => {
  await signIn('anna');
  for (const [timeZone, shown, day] of [['Africa/Douala', '00:30', '2026-12-24'], ['Africa/Nairobi', '02:30', '2026-12-24']]) {
    const bodies = [];
    globalThis.fetch = async (_u, init) => { if (init.body) bodies.push(JSON.parse(init.body)); return { ...ok, text: async () => JSON.stringify({ date: '2026-12-24', timeZone, attendance: [], lastGate: { enteredAt: '2026-12-23T23:30:00Z', exitedAt: null } }) }; };
    const [row] = await reg.loadRows('r20-gate', 'en');
    assert.deepEqual(row.cells.slice(0, 2), [day, `${day} ${shown}`]);
    await reg.runAction('r20-gate', 'Ask a correction', row, { reason: 'forgot', key: uuid(++n), lang: 'en' });
    assert.deepEqual([bodies[0].workDate, bodies[0].clockIn, bodies[0].clockOut], [day, shown, undefined]);
  }
});
