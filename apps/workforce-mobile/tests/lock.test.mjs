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
const PINS = { 'R-0001': ['271828', 'rea', 'hospitalreviewer3'], 'N-0001': ['493817', 'anna', 'jobdoctor'], 'anna@hospital.test': ['493817', 'anna', 'jobdoctor'], 'N-0002': ['600417', 'bea', 'jobcashier'] };
let net, person, job, n = 0, passes = 'given';
let left; // the pass on the phone at the moment the hospital is told
const asks = [], used = new Set(), ended = [];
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
  const f = url.endsWith('/oidc/token') ? new URLSearchParams(init.body) : null;
  if (f?.get('grant_type')?.endsWith(':job-switch')) {
    const from = JSON.parse(Buffer.from(f.get('subject_token').split('.')[1], 'base64url')), to = f.get('job');
    if (f.get('end')) { left = await readPass(); ended.push(f.get('subject_token')); return passes === 'older' ? { ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) } : json({ ended: true }); }
    // A hospital before the change knows no such question; one half updated opens no job.
    if (passes === 'before') return { ok: false, status: 400, json: async () => ({ error: 'unsupported_grant_type' }) };
    if (passes === 'half' && to) return { ok: false, status: 503, json: async () => ({ error: 'temporarily_unavailable' }) };
    asks.push(to);
    const pass = f.get('subject_token');
    if (to && used.has(pass)) return { ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) };
    if (passes === 'no cashier' && to === 'jobcashier') return { ok: false, status: 400, json: async () => ({ error: 'invalid_target' }) };
    if (!['given', 'no cashier', 'half'].includes(passes) || !from.medicuria_persona?.startsWith('hospitalreviewer')) return { ok: false, status: 403, json: async () => ({ error: 'access_denied' }) };
    if (to) used.add(pass);
    return json({ ...(to ? { next_pass: jwt({ aud: 'pass', sub: from.sub, medicuria_persona: from.medicuria_persona, n: ++n }) } : null), access_token: jwt({ iss: `${HERE}/oidc`, aud: to ? 'c' : 'pass', sub: !to || to === from.medicuria_persona ? from.sub : `sub-${to}`, exp: Math.floor(Date.now() / 1000) + 900, medicuria_persona: to ?? from.medicuria_persona, n: ++n }) });
  }
  if (f?.get('subject_token') && f.get('audience')) { const from = JSON.parse(Buffer.from(f.get('subject_token').split('.')[1], 'base64url')); return json({ access_token: jwt({ ...from, aud: f.get('audience'), n: ++n }) }); }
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

// ---- Switch role: the hospital's reviewer accounts only.
const role = await app('src/medicuria/switchRole.ts'), { readPass } = await app('src/medicuria/reviewerPass.ts');
async function reviewer() {
  passes = 'given'; await session.signOut();
  assert.deepEqual(await staff.signInHere(typed('R-0001', '271828')), { step: 'done', who: 'new' });
}
const at = () => { const s = session.getSession(); return [s.id, s.job, s.desk, s.owner?.id ?? null]; };

test('switch role: a reviewer opens a job and comes back; staff never can', async () => {
  assert.equal(session.getSession().owner, null); assert.equal(await readPass(), null);
  await assert.rejects(role.switchRole('nurse'), (e) => e.code === 'no_access');
  await reviewer();
  assert.ok(role.SWITCH_JOBS.length > 30 && role.SWITCH_JOBS.every((j) => j.account.startsWith('job')));
  await assert.rejects(role.switchRole('midwife'), (e) => e.code === 'no_access', 'an account that is no job account is not offered');
  assert.deepEqual(at(), ['rea', 'hospitalreviewer3', 'admin', 'rea']);
  assert.equal(await role.switchRole('nurse'), true);
  assert.deepEqual(at(), ['sub-jobtriagenurse', 'jobtriagenurse', 'nurse', 'rea']);
  assert.equal(JSON.parse(Buffer.from((await client.getToken()).split('.')[1], 'base64url')).sub, 'sub-jobtriagenurse');
  assert.equal(await role.switchRole('sonographer'), true);
  assert.deepEqual(at(), ['sub-jobradiologist', 'jobradiologist', 'sonographer', 'rea']);
  assert.equal(await role.switchRole(null), true);
  assert.deepEqual(at(), ['rea', 'hospitalreviewer3', 'admin', 'rea']);
});
test('switch role: a refusal or no network leaves the open job as it was', async () => {
  await reviewer(); await role.switchRole('cashier');
  const before = at(), token = await client.getToken();
  passes = 'none'; await assert.rejects(role.switchRole('doctor'), (e) => e.code === 'no_access');
  net = 'down'; await assert.rejects(role.switchRole('doctor'), (e) => e.code === 'issuer_unavailable');
  assert.deepEqual(at(), before); assert.equal(await client.getToken(), token);
  net = 'up'; passes = 'given'; assert.equal(await role.switchRole('doctor'), true, 'the pass is not lost by a refusal');
});
test('switch role: the lock page takes the reviewer\'s own PIN and the open job goes on', async () => {
  await reviewer(); await role.switchRole('cashier'); lock.setLocked(true);
  assert.equal(await pin.readSignInName('rea'), 'R-0001');
  assert.equal((await open('493817')).kind, 'failed', 'another person');
  assert.equal(at()[1], 'jobcashier'); assert.equal(lock.isLocked(), true);
  assert.deepEqual(await open('271828', 'R-0001'), { kind: 'in' });
  assert.deepEqual(at(), ['sub-jobcashier', 'jobcashier', 'cashier', 'rea']); assert.equal(lock.isLocked(), false);
  // The hospital takes the right away: the same PIN then opens the reviewer's own account, and no job.
  passes = 'none'; lock.setLocked(true);
  assert.deepEqual(await open('271828', 'R-0001'), { kind: 'in' });
  assert.deepEqual(at(), ['rea', 'hospitalreviewer3', 'admin', null]);
});
test('switch role: the open job is renewed by itself, and sign-out leaves nothing', async () => {
  await reviewer(); await role.switchRole('doctor');
  const token = await client.getToken();
  assert.equal(await role.keepRole(), true); assert.notEqual(await client.getToken(), token); assert.equal(asks.at(-1), 'jobdoctor');
  passes = 'none'; assert.equal(await role.keepRole(), false); assert.equal(at()[1], 'jobdoctor');
  await session.signOut();
  assert.equal(await readPass(), null); assert.equal(await role.keepRole(), false); assert.equal(session.getSession().owner, null);
});
test('switch role: a renewal and a switch at the same moment do not lose the pass', async () => {
  await reviewer(); await role.switchRole('doctor');
  const [, switched] = await Promise.all([role.keepRole(), role.switchRole('cashier')]);
  assert.equal(switched, true); assert.equal(at()[1], 'jobcashier');
  assert.equal(JSON.parse(Buffer.from((await client.getToken()).split('.')[1], 'base64url')).sub, 'sub-jobcashier');
  assert.equal(await role.switchRole('nurse'), true);
});
test('switch role: signing out tells the hospital that the pass is over; a change of job does not', async () => {
  await reviewer(); ended.length = 0;
  await role.switchRole('doctor'); await role.switchRole(null);
  assert.deepEqual(ended, []);
  const pass = await readPass();
  await session.signOut();
  assert.deepEqual(ended, [pass]); assert.equal(left, null, 'gone from the phone before the hospital is told'); assert.equal(await readPass(), null);
  await session.signOut(); assert.equal(ended.length, 1, 'nothing to end');
  // The same PIN again on the lock page is a new sign-in: the pass of the one before ends.
  await reviewer(); ended.length = 0; const first = await readPass(); lock.setLocked(true);
  assert.deepEqual(await open('271828', 'R-0001'), { kind: 'in' });
  assert.deepEqual(ended, [first]); assert.notEqual(await readPass(), first); assert.equal(await role.switchRole('nurse'), true);
});
test('switch role: when the open job is not given back after the PIN, the new sign-in stays good', async () => {
  await reviewer(); await role.switchRole('cashier'); const before = await readPass(); ended.length = 0; lock.setLocked(true); passes = 'no cashier';
  assert.deepEqual(await open('271828', 'R-0001'), { kind: 'in' });
  assert.deepEqual(at(), ['rea', 'hospitalreviewer3', 'admin', 'rea']);
  assert.deepEqual(ended, [before], 'only the sign-in before ends'); assert.equal(await role.switchRole('nurse'), true); passes = 'given';
});
test('switch role: signing out works without a network and at a hospital that does not know the question', async () => {
  for (const how of ['down', 'older']) {
    await reviewer(); if (how === 'down') net = 'down'; else passes = 'older';
    await session.signOut();
    assert.equal(await readPass(), null); assert.equal(await client.getToken(), null); assert.equal(session.getSession().kind, null);
    net = 'up'; passes = 'given';
  }
});
test('switch role: a hospital without it signs the reviewer in as before and offers no change of job', async () => {
  passes = 'before'; await session.signOut(); ended.length = 0;
  assert.deepEqual(await staff.signInHere(typed('R-0001', '271828')), { step: 'done', who: 'new' });
  assert.deepEqual(at(), ['rea', 'hospitalreviewer3', 'admin', null]);
  await session.signOut(); assert.deepEqual(ended, []); passes = 'given';
});
test('switch role: a hospital updated by half opens no job, says so, and the reviewer stays in their account', async () => {
  await reviewer(); const pass = await readPass(); passes = 'half';
  await assert.rejects(role.switchRole('doctor'), (e) => e.code === 'issuer_unavailable');
  assert.deepEqual(at(), ['rea', 'hospitalreviewer3', 'admin', 'rea']); assert.equal(await readPass(), pass);
  passes = 'given'; assert.equal(await role.switchRole('doctor'), true);
});
