import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app } from './bench.mjs';

const { methodOf, checkSetUp, SIGN_IN_TEXT, NO_VALUES } = await app('src/signin/words.ts');
const { secretInput } = await app('src/signin/SignInForm.tsx');
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const page = read('app/(staff)/sign-in.tsx'), first = read('app/index.tsx'), form = read('src/signin/SignInForm.tsx'), setUp = read('src/signin/SetUpForm.tsx');

test('what was typed says whether it is a PIN or a password, as on the web page', () => {
  assert.equal(methodOf('123456', 'PASSWORD'), 'PIN');
  assert.equal(methodOf('1234567', 'PASSWORD'), 'PIN');
  assert.equal(methodOf('abc12345', 'PIN'), 'PASSWORD');
  assert.equal(methodOf('12345678', 'PIN'), 'PIN');
  assert.equal(methodOf('12345678', 'PASSWORD'), 'PASSWORD');
});
test('a first sign-in needs both passwords and both PINs to match, a reset only the PINs', () => {
  const w = SIGN_IN_TEXT.fr, good = { new_password: 'une phrase', new_password2: 'une phrase', new_pin: '493817', new_pin2: '493817' };
  assert.deepEqual(checkSetUp('first', good, 6, w), {});
  assert.deepEqual(checkSetUp('first', { ...good, new_password2: 'x', new_pin2: '1' }, 6, w), { new_password2: w.passwordMismatch, new_pin2: w.pinMismatch });
  assert.deepEqual(checkSetUp('first', NO_VALUES, 6, w), { new_password: w.fill, new_pin: w.fill });
  assert.deepEqual(checkSetUp('pin', { ...good, new_password: '', new_password2: '' }, 6, w), {});
  assert.deepEqual(checkSetUp('pin', good, 8, w), { new_pin: w.pinLength(8) });
});
test('every word is there in English and French', () => {
  const { en, fr } = SIGN_IN_TEXT;
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  for (const k of Object.keys(en)) { const [a, b] = [en, fr].map((x) => (typeof x[k] === 'function' ? x[k](6) : x[k])); assert.ok(a && b, k); if (k !== 'pin') assert.notEqual(a, b, k); }
});
test('a PIN gets the number keys and is never offered for saving; both kinds are hidden until shown', () => {
  const pin = secretInput('PIN', false), password = secretInput('PASSWORD', false);
  assert.equal(pin.keyboardType, 'number-pad'); assert.equal(pin.autoComplete, 'off'); assert.equal(pin.secureTextEntry, true);
  assert.equal(password.autoComplete, 'current-password'); assert.equal(password.secureTextEntry, true);
  assert.equal(secretInput('PASSWORD', true, true).secureTextEntry, false);
});
test('the page signs in with its own form and keeps the web page as the second way', () => {
  assert.match(page, /signInHere\(/); assert.match(page, /continueSetUp\(/); assert.match(page, /openStaffSession\(/); assert.match(page, /avoidKeyboard/);
});
test('nothing typed is written to a log, the storage or an address', () => {
  for (const f of [page, form, setUp]) assert.doesNotMatch(f, /console\.|writeKey|SecureStore|AsyncStorage|params: \{[^}]*(secret|staffId|new_)/);
});
test('both pages offer the training jobs through one list, only when the hospital allows them', () => {
  for (const f of [page, first]) { assert.match(f, /<DemoLoginSelect/); assert.doesNotMatch(f, /DemoRoleButtons/); assert.match(f, /demo\??\.enabled/); }
});
