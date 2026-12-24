/** The lock page: the account PIN, checked by the hospital through the same sign-in walk, for the same person only. */
import { registerHooks } from 'node:module';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { app } from './bench.mjs';

// The phone's own requests of the sign-in walk go to the stand-in hospital below; everything put in the phone's storage is seen.
const HERE = 'https://hospital.test', stored = globalThis.__stored = new Map(), logged = [];
registerHooks({
  resolve: (spec, ctx, next) => (spec === 'expo/fetch' ? { url: 'stub:step', shortCircuit: true, format: 'commonjs' } : spec === 'expo-secure-store' ? { url: 'stub:keep', shortCircuit: true, format: 'commonjs' }
    : spec === 'expo-crypto' ? { url: 'stub:crypto', shortCircuit: true, format: 'commonjs' } : next(spec, ctx)),
  load: (url, ctx, next) => {
    const source = { 'stub:step': 'exports.fetch = (...a) => globalThis.__step(...a);',
      'stub:keep': 'const m = globalThis.__stored; exports.getItemAsync = async (k) => m.get(k) ?? null; exports.setItemAsync = async (k, v) => { m.set(k, v); }; exports.deleteItemAsync = async (k) => { m.delete(k); };',
      'stub:crypto': "const c = require('node:crypto'); exports.randomUUID = () => c.randomUUID(); exports.getRandomBytes = (n) => new Uint8Array(c.randomBytes(n)); exports.CryptoDigestAlgorithm = { SHA256: 'SHA-256' }; exports.digest = async (_a, d) => new Uint8Array(c.createHash('sha256').update(d).digest());",
    }[url];
    return source ? { format: 'commonjs', source, shortCircuit: true } : next(url, ctx);
  },
});
for (const k of ['log', 'info', 'warn', 'error', 'debug']) { const was = console[k]; console[k] = (...a) => { logged.push(a.map(String).join(' ')); was(...a); }; }

const [staff, session, client, pin, lock] = [await app('src/medicuria/staffSession.ts'), await app('src/shell/session.ts'), await app('src/api/client.ts'), await app('src/security/pin.ts'), await app('src/shell/locked.ts')];
const jwt = (o) => `h.${Buffer.from(JSON.stringify(o)).toString('base64url')}.s`;
const PINS = { 'N-0001': ['493817', 'anna', 'jobdoctor'], 'anna@hospital.test': ['493817', 'anna', 'jobdoctor'], 'N-0002': ['600417', 'bea', 'jobcashier'] };
let net, person, job, n = 0;
globalThis.__step = async (url, init) => {
  if (net === 'down') throw new TypeError('Network request failed');
  const u = new URL(url), say = (status, location, text = '') => ({ status, headers: { get: (h) => (h === 'location' ? location : null) }, text: async () => text });
  if (u.pathname === '/oidc/authorize') { globalThis.__state = u.searchParams.get('state'); return say(303, `${HERE}/staff-signin/start?state=k`); }
  if (u.pathname === '/staff-signin/start') return say(200, null, '<form method="post" action="/staff-signin/signin"><input type="hidden" name="csrf" value="code"></form>');
  if (net === 'slow') return say(429, null);
  const f = new URLSearchParams(init.body), known = PINS[f.get('staff_id')];
  if (!known || known[0] !== f.get('secret')) return say(401, null);
  [, person, job] = known; if (net === 'new job') job = 'jobcashier';
  return say(302, `com.medicuria.app://oauth/callback?code=c&state=${globalThis.__state}`);
};
globalThis.fetch = async (url, init) => {
  if (net === 'down') throw new TypeError('Network request failed');
  const json = (j) => ({ ok: true, status: 200, json: async () => j, text: async () => JSON.stringify(j) });
  if (url.endsWith('/.well-known/openid-configuration')) return json({ issuer: `${HERE}/oidc`, authorization_endpoint: `${HERE}/oidc/authorize`, token_endpoint: `${HERE}/oidc/token` });
  if (url.endsWith('/oidc/token')) return json({ access_token: jwt({ iss: `${HERE}/oidc`, aud: new URLSearchParams(init.body).get('audience') ?? 'c', sub: person, exp: Math.floor(Date.now() / 1000) + 900, medicuria_persona: job, n: ++n }) });
  return json({});
};
const typed = (staffId, secret, method = 'PIN') => ({ staffId, secret, method, language: 'en' });
const open = (secret, staffId = 'N-0001') => staff.tryUnlock(() => staff.unlockHere(typed(staffId, secret)));
beforeEach(async () => {
  net = 'up'; await session.signOut();
  assert.deepEqual(await staff.signInHere(typed('N-0001', '493817')), { step: 'done', who: 'new' });
  lock.setLocked(true);
});

test('signing in opens the desk of the person’s job; nobody is asked', () => {
  const s = session.getSession();
  assert.deepEqual([s.id, s.job, s.desk, s.role], ['anna', 'jobdoctor', 'doctor', 'doctor']);
});
test('the right PIN opens the phone for the same person, with a fresh session', async () => {
  session.setSessionName('Anna Ngo');
  const before = await client.getToken();
  assert.deepEqual(await open('493817'), { kind: 'in' });
  assert.notEqual(await client.getToken(), before);
  assert.equal(lock.isLocked(), false); assert.equal(session.getSession().name, 'Anna Ngo');
});
test('a session that ran out goes on for the same person: desk, name and page stay, the job is read again', async () => {
  session.setSessionName('Anna Ngo'); session.setDesk('programmes');
  await client.setToken(null); session.setExpired(true);
  assert.deepEqual(await open('493817'), { kind: 'in' });
  let s = session.getSession();
  assert.deepEqual([s.expired, s.desk, s.name], [false, 'programmes', 'Anna Ngo']); assert.ok(await client.getToken());
  net = 'new job'; session.setExpired(true);
  assert.deepEqual(await open('493817'), { kind: 'in' });
  s = session.getSession(); assert.deepEqual([s.job, s.desk, s.name], ['jobcashier', 'cashier', 'Anna Ngo']);
});
test('a wrong PIN is counted, a right one starts the count again, and too many sign the person out', async () => {
  const token = await client.getToken();
  assert.deepEqual(await open('111222'), { kind: 'wrong', left: 4 });
  assert.equal(lock.isLocked(), true); assert.equal(await client.getToken(), token);
  await open('493817'); lock.setLocked(true);
  for (const left of [4, 3, 2, 1]) assert.deepEqual(await open('111222'), { kind: 'wrong', left });
  assert.deepEqual(await open('111222'), { kind: 'out' });
  assert.equal(session.getSession().kind, null); assert.equal(await client.getToken(), null); assert.equal(await pin.readSignInName('anna'), null);
});
test('no network is not a wrong PIN: it is said plainly, nothing opens and nothing is counted', async () => {
  net = 'down';
  for (let i = 0; i < 7; i++) { const r = await open('493817'); assert.equal(r.kind, 'failed'); assert.match(staff.unlockWords(r.error, false), /cannot be checked now.*sign out/); assert.match(staff.unlockWords(r.error, true), /ne peut pas être vérifié/); }
  assert.equal(lock.isLocked(), true); assert.equal(session.getSession().kind, 'staff');
  net = 'up'; assert.deepEqual(await open('111222'), { kind: 'wrong', left: 4 });
});
test('the hospital asks to wait: said, and not counted', async () => {
  net = 'slow'; const r = await open('493817');
  assert.equal(r.kind, 'failed'); assert.match(staff.unlockWords(r.error, false), /Too many tries/); assert.equal(staff.canResend(r.error), true);
});
test('another person’s right PIN opens nothing and changes nothing', async () => {
  const token = await client.getToken();
  const r = await open('600417', 'N-0002');
  assert.equal(r.kind, 'failed'); assert.match(staff.unlockWords(r.error, false), /another person/);
  assert.deepEqual([session.getSession().id, await client.getToken(), lock.isLocked(), await pin.readSignInName('anna')], ['anna', token, true, 'N-0001']);
});
test('signed out while the PIN was being checked: nobody is signed in again', async () => {
  const usual = globalThis.__step;
  globalThis.__step = async (...a) => { if (a[1].method === 'POST') await session.signOut(); return usual(...a); };
  try { assert.equal((await open('493817')).kind, 'failed'); } finally { globalThis.__step = usual; }
  assert.equal(session.getSession().kind, null); assert.equal(await client.getToken(), null);
});
test('what was typed as the ID is kept for its own person, an e-mail as well, until sign-out', async () => {
  assert.equal(await pin.readSignInName('anna'), 'N-0001'); assert.equal(await pin.readSignInName('bea'), null);
  await staff.signInHere(typed('anna@hospital.test', '493817'));
  assert.equal(await pin.readSignInName('anna'), 'anna@hospital.test');
  assert.deepEqual(await open('493817', 'anna@hospital.test'), { kind: 'in' });
  await session.signOut(); assert.equal(await pin.readSignInName('anna'), null);
});
test('the PIN is never stored or logged, and the PIN of an older version is removed', async () => {
  stored.set('opes.lock.pin', '4938');
  await open('493817'); await open('111222'); await pin.readSignInName('anna');
  assert.equal(stored.has('opes.lock.pin'), false);
  const all = JSON.stringify([...stored]) + logged.join('\n');
  for (const secret of ['493817', '111222']) assert.ok(!all.includes(secret), 'a PIN was kept');
});
