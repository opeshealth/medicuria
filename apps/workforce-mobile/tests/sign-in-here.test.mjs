// Sign-in inside the app, against a stand-in that answers as the hospital's issuer and staff sign-in service do (SignInServer, Pages, Issuer).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { app } from './bench.mjs';
const { signInHere, changePinHere, jobSignIn, readPage } = await app('src/medicuria/signInHere.ts');
const { resolveConfig } = await app('src/medicuria/config.ts');

const HERE = 'https://hospital.test', OLD = 'https://old.test';
const c = resolveConfig({ server: HERE, aliases: `${OLD}/oidc`, clientId: 'phone', gatewayAudience: 'gateway' });
const jwt = (o) => ['h', Buffer.from(JSON.stringify(o)).toString('base64url'), 's'].join('.');
const PAGE = (action, inner = '') => `<form method="get" action="/x"><input type="hidden" name="lang" value="fr"></form><form method="post" action="${action}" novalidate><input type="hidden" name="csrf" value="form-code">${inner}</form>`;

function hospital({ answer, to = HERE }) {
  const posts = [], asked = [];
  let q;
  const code = () => ({ status: 303, location: `${OLD}/oidc/staff-signin-return?code=once&state=k`, text: '' });
  const step = async (url, form) => {
    const u = new URL(url); asked.push(u.origin + u.pathname);
    if (form) posts.push({ url, form });
    if (u.pathname === '/oidc/authorize') { q = u.searchParams; return { status: 303, location: `${to}/staff-signin/start?state=k&lang=${q.get('ui_locales')}`, text: '' }; }
    if (u.pathname === '/staff-signin/start') return { status: 200, location: null, text: PAGE('/staff-signin/signin', '<input name="staff_id"><input name="secret">') };
    if (u.pathname === '/oidc/staff-signin-return') return { status: 302, location: `com.medicuria.app://oauth/callback?code=final&state=${q.get('state')}`, text: '' };
    return answer(u.pathname, form, code);
  };
  const http = async (url, init) => {
    const json = (j) => ({ ok: true, status: 200, json: async () => j });
    if (url.endsWith('/.well-known/openid-configuration')) return json({ issuer: `${OLD}/oidc`, authorization_endpoint: `${OLD}/oidc/authorize`, token_endpoint: `${OLD}/oidc/token` });
    const f = new URLSearchParams(init.body);
    if (f.get('code')) assert.equal(createHash('sha256').update(f.get('code_verifier')).digest('base64url'), q.get('code_challenge'));
    return json({ access_token: jwt({ iss: `${OLD}/oidc`, aud: f.get('audience') ?? 'phone', sub: 'person', exp: 2e9 }) });
  };
  return { posts, asked, deps: { step, http, now: () => 1e12, randomBytes: (n) => new Uint8Array(randomBytes(n)), sha256: async (d) => new Uint8Array(createHash('sha256').update(d).digest()) } };
}
const typed = { staffId: 'N-0001', secret: 'typed-secret', method: 'PIN', language: 'fr' };
const refused = (h, code) => assert.rejects(signInHere(h.deps, typed, c), (e) => e.code === code);

test('staff ID and PIN: signed in, the fields sent once and only to the hospital', async () => {
  const h = hospital({ answer: (_p, _f, code) => code() });
  const r = await signInHere(h.deps, typed, c);
  assert.equal(r.step, 'signedIn'); assert.equal(r.value.sub, 'person');
  assert.deepEqual(h.posts, [{ url: `${HERE}/staff-signin/signin`, form: { csrf: 'form-code', lang: 'fr', staff_id: 'N-0001', method: 'PIN', secret: 'typed-secret' } }]);
});
test('the service refuses, limits or has forgotten the page: each said for what it is', async () => {
  await refused(hospital({ answer: () => ({ status: 401, location: null, text: PAGE('/staff-signin/signin') }) }), 'signin_refused');
  await refused(hospital({ answer: () => ({ status: 429, location: null, text: '' }) }), 'too_many');
  await refused(hospital({ answer: () => ({ status: 403, location: null, text: '' }) }), 'expired');
  await refused(hospital({ answer: () => ({ status: 500, location: null, text: '' }) }), 'issuer_unavailable');
});
test('nothing typed ever goes to another address', async () => {
  const away = hospital({ answer: () => assert.fail(), to: 'https://elsewhere.test' });
  await refused(away, 'issuer_mismatch'); assert.equal(away.posts.length, 0);
  const passed = hospital({ answer: () => ({ status: 307, location: `${HERE}/other`, text: '' }) });
  await refused(passed, 'issuer_mismatch'); assert.equal(passed.posts.length, 1);
});
test('first sign-in: new password and PIN in the app, with the service\'s own messages', async () => {
  let n = 0;
  const first = (err = '') => ({ status: n ? 422 : 200, location: null, text: PAGE('/staff-signin/signin/first', `<input name="new_pin" maxlength="6">${err}`) });
  const h = hospital({ answer: (p, _f, code) => {
    if (p === '/staff-signin/signin') return first();
    n++; return n === 1 ? first('<span class="error" id="new_pin2_err"><svg></svg>Les codes diff&#39;rent</span>') : code();
  } });
  const a = await signInHere(h.deps, typed, c);
  assert.equal(a.step, 'first'); assert.equal(a.pinLength, 6); assert.deepEqual(a.errors, {});
  const v = { newPassword: 'p', newPassword2: 'p', newPin: '1', newPin2: '2' };
  const b = await a.next(v);
  assert.equal(b.step, 'first'); assert.ok(b.errors.new_pin2.startsWith('Les codes'));
  assert.equal((await b.next(v)).step, 'signedIn');
  assert.equal(h.posts[1].form.current, 'typed-secret');
});
test('the real service still writes what the app reads', () => {
  const pages = readFileSync(new URL('../../../services/staff-signin/src/main/java/org/medicuria/signin/Pages.java', import.meta.url), 'utf8');
  for (const s of ['name=\\"csrf\\" value=\\"', '<form method=\\"post\\" action=\\"', 'class=\\"error\\" id=\\"', '"/signin/first"', '"/signin/pin"']) assert.ok(pages.includes(s), s);
  assert.equal(readPage('<p>no form</p>'), null);
});
test('change my PIN: the person\'s own page of the service, and changed only when the service says so', async () => {
  const change = { staffId: 'N-0001', password: 'the-password', newPin: '493817', newPin2: '493817', language: 'fr' };
  const at = (answer) => hospital({ answer: (p, f) => (p !== '/staff-signin/change-pin' ? assert.fail(p) : f ? answer : { status: 200, location: null, text: PAGE('/staff-signin/change-pin') }) });
  const ok = at({ status: 200, location: null, text: '<p role="status">Votre PIN est changé</p>' });
  assert.equal(await changePinHere(ok.deps, change, c), null);
  assert.deepEqual(ok.posts, [{ url: `${HERE}/staff-signin/change-pin`, form: { csrf: 'form-code', lang: 'fr', staff_id: 'N-0001', current: 'the-password', new_pin: '493817', new_pin2: '493817' } }]);
  const no = at({ status: 401, location: null, text: PAGE('/staff-signin/change-pin', '<span class="error" id="current_err">Impossible</span>') });
  assert.deepEqual(await changePinHere(no.deps, change, c), { current: 'Impossible' });
  for (const [status, code] of [[429, 'too_many'], [403, 'expired'], [500, 'issuer_unavailable']]) await assert.rejects(changePinHere(at({ status, location: null, text: '' }).deps, change, c), (e) => e.code === code);
  await assert.rejects(changePinHere(at({ status: 200, location: null, text: PAGE('/staff-signin/change-pin') }).deps, change, c), (e) => e.code === 'failed');
});
test('a job from the list: opened by the hospital, or refused, and nothing is ever posted', async () => {
  const demo = resolveConfig({ server: HERE, aliases: `${OLD}/oidc`, clientId: 'phone', gatewayAudience: 'gateway', demo: '1' });
  const h = hospital({ answer: () => assert.fail() }), usual = h.deps.step;
  const seen = [];
  const deps = { ...h.deps, step: async (url, form) => {
    await usual(url, form); const q = new URL(url).searchParams; seen.push(q.get('login_hint'));
    return { status: 302, location: `com.medicuria.app://oauth/callback?code=final&state=${q.get('state')}`, text: '' };
  } };
  assert.equal((await jobSignIn(deps, 'jobnurse', 'en', demo)).sub, 'person');
  assert.deepEqual(seen, ['jobnurse']); assert.equal(h.posts.length, 0);
  const no = { ...h.deps, step: async () => ({ status: 403, location: null, text: '' }) };
  await assert.rejects(jobSignIn(no, 'jobnurse', 'en', demo), (e) => e.code === 'signin_refused');
  // List switched off in this build: no job is named, and the staff form that comes back is not filled in.
  await assert.rejects(jobSignIn(h.deps, 'jobnurse', 'en', c), (e) => e.code === 'signin_refused'); assert.equal(h.posts.length, 0);
});
