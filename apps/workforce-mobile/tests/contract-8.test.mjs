/** The lock at the start of the app, and paused forms at sign-out. */
import { registerHooks } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from './bench.mjs';

// The bench's blank phone, with messages on the screen that can be read and answered.
const asked = globalThis.__asked = [];
registerHooks({
  resolve: (spec, ctx, next) => (spec === 'react-native' ? { url: 'stub:asking', shortCircuit: true, format: 'commonjs' } : next(spec, ctx)),
  load: (url, ctx, next) => (url === 'stub:asking' ? { format: 'commonjs', shortCircuit: true, source: `const base = require('expo-blank');
    module.exports = new Proxy({}, { get: (_, k) => k === 'Alert' ? { alert: (title, text, buttons) => globalThis.__asked.push({ title, text, buttons }) } : base[k] });` } : next(url, ctx)),
});
const storage = await app('src/shell/storage.ts');
const lock = await app('src/shell/locked.ts');
const session = await app('src/shell/session.ts');
const client = await app('src/api/client.ts');
const paused = await app('src/drawn/paused.ts');
const soon = () => new Promise((r) => setTimeout(r, 20));
const until = async (f) => { for (let i = 0; i < 100 && !f(); i++) await soon(); };
const form = (n) => ({ href: `/(staff)/desk/form?x=${n}`, title: 'Triage', values: { 0: 'Mrs Ngo' } });

test('a saved staff sign-in opens locked: no page, link or alert is shown before the PIN', async () => {
  await storage.writeKey('opes.session', JSON.stringify({ kind: 'staff', desk: 'doctor', role: 'doctor', id: 'anna' }));
  await client.setToken('t');
  await session.hydrateSession();
  assert.equal(lock.isLocked(), true);
  for (const at of [[], ['(staff)', 'desk'], ['(staff)', 'alerts']]) assert.equal(lock.wayBack(session.getSession(), at), 'lock');
  assert.equal(lock.wayBack(session.getSession(), ['lock']), null);
});
test('a link that asks to choose a new PIN is not followed while the app is locked', () => {
  assert.equal(lock.mayChoosePin('1', session.getSession()), false);
  lock.setLocked(false);
  assert.equal(lock.mayChoosePin('1', session.getSession()), true);
  assert.equal(lock.mayChoosePin(undefined, session.getSession()), false);
  assert.equal(lock.mayChoosePin('1', { kind: null }), false);
});
test('an alert tapped above the lock page leads back to it; locking itself never moves the page behind', () => {
  const s = session.getSession();
  lock.setLocked(false); lock.sawPage(['(staff)', 'desk']);
  lock.setLocked(true);
  assert.equal(lock.wayBack(s, ['(staff)', 'desk']), null, 'the lock page is on its way');
  lock.sawPage(['lock']);
  assert.equal(lock.wayBack(s, ['(staff)', 'alerts']), 'lock');
  lock.setLocked(false);
  assert.equal(lock.wayBack(s, ['(staff)', 'desk']), null);
});
test('a fresh sign-in is not asked for a PIN it has not chosen', () => {
  lock.setLocked(true);
  session.setStaffSession(null, null, 'anna');
  assert.equal(lock.isLocked(), false);
});
test('without a sign-in token staff pages lead to the sign-in page', () => {
  const s = { kind: 'staff', signInFirst: true };
  assert.equal(lock.wayBack(s, ['(staff)', 'desk']), 'sign-in');
  assert.equal(lock.wayBack(s, ['(staff)', 'sign-in']), null);
  assert.equal(lock.wayBack(s, []), null);
});
test('sign-out asks before it deletes forms, without patient details, and can be left', async () => {
  session.setStaffSession(null, null, 'anna');
  await paused.pauseForm('anna', form(1)); await paused.pauseForm('anna', form(2));
  asked.length = 0;
  let answer = session.askSignOut(); await until(() => asked.length);
  assert.match(asked[0].text, /2 forms/); assert.doesNotMatch(JSON.stringify(asked[0]), /Ngo/);
  asked[0].buttons[0].onPress();
  assert.equal(await answer, false);
  assert.equal(session.getSession().kind, 'staff'); assert.equal(await paused.countPausedForms('anna'), 2);
  asked.length = 0;
  answer = session.askSignOut(); await until(() => asked.length); asked[0].buttons[1].onPress();
  assert.equal(await answer, true);
  assert.equal(session.getSession().kind, null); assert.equal(await paused.countPausedForms('anna'), 0);
  asked.length = 0; session.setStaffSession(null, null, 'anna'); await soon();
  assert.equal(asked.length, 0, 'already told');
});
test('after an automatic sign-out the same person is told once, at the next sign-in; nobody else is', async () => {
  await paused.pauseForm('anna', form(3)); await session.signOut();
  asked.length = 0;
  session.setStaffSession(null, null, 'bea'); await soon();
  assert.equal(asked.length, 0);
  await session.signOut(); session.setStaffSession(null, null, 'anna'); await until(() => asked.length);
  assert.match(asked[0].text, /One form/); assert.doesNotMatch(asked[0].text, /Ngo|Triage/);
  asked.length = 0; session.setStaffSession(null, null, 'anna'); await soon();
  assert.equal(asked.length, 0);
});
test('the words exist in French', () => {
  assert.match(paused.pausedWords(2, true).ask, /2 formulaires/); assert.match(paused.pausedWords(1, true).gone, /Un formulaire/);
});

// ---- what a refusal says
const util = await app('src/drawn/wire/util.ts');
const offline = await app('src/api/offline.ts');
const refuse = (status, body) => { globalThis.fetch = async () => new Response(JSON.stringify(body), { status }); };
test('an unpaid test is said to be unpaid, not changed by someone else (laboratory and imaging answer {code})', async () => {
  for (const [code, en, frWords] of [['payment_required', /has not paid/, /n’a pas encore payé/], ['payment_price_missing', /no price/, /pas encore de prix/]]) {
    refuse(409, { status: 409, code });
    const e = await client.api.send('POST', '/clinical/clinical/lab/x', {}).then(() => null, (x) => x);
    assert.equal(e.status, 409);
    assert.match(util.refusalWords(e.status, e.message, false), en);
    assert.match(util.refusalWords(e.status, e.message, true), frWords);
    assert.doesNotMatch(util.refusalWords(e.status, e.message, false), /Someone changed/);
  }
  assert.match(util.refusalWords(409, 'Request failed (409)', false), /Someone changed/);
});
test('an entry refused after it waited on the phone gives its reason in words, not "HTTP 409"', () => {
  assert.match(offline.refusedReason(409, '{"status":409,"code":"payment_required"}'), /has not paid|n’a pas encore payé/);
  assert.doesNotMatch(offline.refusedReason(422, 'not json'), /HTTP/);
  assert.equal(offline.refusedReason(422, '{"error":{"message":"The date is wrong."}}'), 'The date is wrong.');
});

// ---- the patient app: what the hospital accepts (services/portal-core Rules.code, PatientStore.Cancel)
const patient = await app('../patient-mobile/ported/requests.ts');
test('a patient can cancel an appointment: the reason is always one the hospital accepts', () => {
  const ok = /^[A-Z][A-Z0-9_]{1,63}$/;
  for (const typed of ['', '  ', 'x', '2 enfants malades', 'Je suis guéri, merci !', '***', 'long '.repeat(90)]) assert.match(patient.cancelReasonCode(typed), ok, typed);
  assert.equal(patient.cancelReasonCode(''), 'PATIENT_REQUEST');
  assert.equal(patient.cancelReasonCode('Je suis guéri, merci !'), 'JE_SUIS_GUERI_MERCI');
});
test('phone payment that the hospital has not switched on points to the cash desk', () => {
  assert.match(patient.refusedPayment('phone_payments_off', 'en'), /cash desk/);
  assert.match(patient.refusedPayment('phone_payments_off', 'fr'), /caisse/);
  assert.equal(patient.refusedPayment('billing_unavailable', 'en'), null);
});
