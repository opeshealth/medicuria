/** A command without an answer belongs to the person who made it (src/api/intents.ts, src/money/once.ts). */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { app } from './bench.mjs';
import { createMobileGateway } from '../../web/lib/mobile-gateway.mjs';

const [client, session, offline, intents, gateway, money] = [await app('src/api/client.ts'), await app('src/shell/session.ts'), await app('src/api/offline.ts'), await app('src/api/intents.ts'), await app('src/medicuria/gateway.ts'), await app('src/money/once.ts')];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (sub) => `${b64({ alg: 'RS256' })}.${b64({ iss: 'https://hospital.test/oidc', aud: 'g', sub, exp: Math.floor(Date.now() / 1000) + 900, medicuria_cell: 'c1', medicuria_facility: 'f1' })}.sig`;
const claims = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url'));
const signIn = async (who) => { await client.setToken(token(who)); session.setStaffSession(null, null, who); };
const uuid = (n) => `3b241101-e2bb-4255-8caf-${String(n).padStart(12, '0')}`;
const reply = (status, body = {}) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
const down = () => { throw new TypeError('Network request failed'); };
let sent = [];
const network = (answer) => { sent = []; globalThis.fetch = async (url, init) => {
  sent.push({ url, init, as: claims(init.headers.Authorization).sub, author: init.headers['X-Medicuria-Entry-Author'], key: init.headers['Idempotency-Key'], body: init.body });
  return answer(url, init);
}; };
let n = 0;
/** One press of the same button: the id and the time are new each time unless the earlier command is repeated. */
const press = () => intents.withIntent('hold|order-1', () => { const id = uuid(++n); return { id, body: { commandId: id, at: n } }; },
  (id, body) => gateway.mx.command('clinical', 'POST', 'medication/orders/order-1/transition', body, id));
const lost = (p) => assert.rejects(p, (e) => e.status === 0);
beforeEach(async () => {
  for (const w of ['anna', 'bea']) { await signIn(w); await session.signOut(); await signIn(w); for (const q of await offline.listQueued()) await offline.discardQueued(q.cid); }
  await signIn('anna'); network(down);
});

test('person A, sign-out, person B: B makes their own command; A’s goes out only as A, with its first id and body', async () => {
  await lost(press()); await lost(press());
  assert.deepEqual([sent[1].key, sent[1].body, sent[1].author], [sent[0].key, sent[0].body, 'anna'], 'a second press repeats the first command');
  const first = sent[0];
  await session.signOut();
  assert.equal(await offline.countOthers(), 1, 'kept on the phone');
  await signIn('bea'); network(async () => reply(200));
  await press(); await offline.triggerFlush(true);
  assert.deepEqual(sent.map((s) => [s.as, s.author]), [['bea', 'bea']]);
  assert.notEqual(sent[0].key, first.key); assert.notEqual(sent[0].body, first.body);
  assert.deepEqual([(await offline.listQueued()).length, await offline.countOthers()], [0, 1]);
  await signIn('anna'); network(async () => reply(200)); await offline.triggerFlush();
  assert.deepEqual(sent.map((s) => [s.as, s.author, s.key, s.body, s.url]), [['anna', 'anna', first.key, first.body, first.url]]);
  assert.equal((await offline.listQueued()).length, 0);
});
test('A signs in again and presses again: the kept command is repeated, and it is no longer waiting', async () => {
  await lost(press()); const first = sent[0]; await session.signOut(); await signIn('anna');
  network(async () => reply(200)); await press();
  assert.deepEqual([sent.length, sent[0].key, sent[0].body], [1, first.key, first.body]);
  assert.equal((await offline.listQueued()).length, 0);
});
test('a command still on its way at sign-out is kept; its answer then ends it', async () => {
  let answer; network(() => new Promise((r) => { answer = r; }));
  const going = press(); while (!sent.length) await new Promise((r) => setImmediate(r));
  await session.signOut(); assert.equal(await offline.countOthers(), 1);
  answer(reply(200)); await going; assert.equal(await offline.countOthers(), 0);
});
test('an answered command leaves nothing; an ended session does not lose the id of an unanswered one', async () => {
  network(async () => reply(409)); await assert.rejects(press());
  await session.signOut(); assert.equal(await offline.countOthers(), 0);
  await signIn('anna'); network(down); await lost(press()); const { key } = sent[0];
  network(async () => reply(401)); await assert.rejects(press()); await client.setToken(token('anna'));
  network(async () => reply(200)); await press(); assert.equal(sent[0].key, key);
});
test('the hospital’s gateway refuses A’s command under B’s sign-in', async () => {
  await lost(press()); const { url, init } = sent[0];
  let passed = 0;
  const handle = createMobileGateway({ env: { MEDICURIA_CLINICAL_API_ORIGIN: 'http://clinical.test' }, verify: async (t) => claims(t), exchange: async () => ({ ok: true, token: 't' }), fetcher: async () => { passed += 1; return new Response('{}'); } });
  const as = (who) => handle(new Request(url, { method: init.method, body: init.body, headers: { ...init.headers, Authorization: `Bearer ${token(who)}` } }), new URL(url).pathname.replace('/api/mobile/v1/', '').split('/'));
  const refused = await as('bea');
  assert.deepEqual([refused.status, await refused.json(), passed], [403, { error: 'entry_author_mismatch' }, 0]);
  assert.deepEqual([(await as('anna')).status, passed], [200, 1]);
});
test('a payment without an answer is repeated by its own cashier only', async () => {
  const keys = []; const pay = () => money.once('pay|invoice-1', {}, async (_b, key) => { keys.push(key); throw new client.ApiError(0, 'lost'); });
  await lost(pay()); await lost(pay()); await session.signOut();
  await signIn('bea'); await lost(pay()); await signIn('anna'); await lost(pay());
  assert.equal(keys[0], keys[1]); assert.notEqual(keys[0], keys[2]); assert.equal(keys[0], keys[3]);
});
test('the words when a command could not be kept, in both languages', () => {
  assert.match(offline.signOutWords(0, 0, false, 1), /could not be kept/); assert.match(offline.signOutWords(0, 0, true, 1), /n’a pas pu être gardée/);
});
