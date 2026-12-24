/** The sign-in form: PIN or password, first sign-in and reset. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app } from './bench.mjs';

const { methodOf, checkSetUp, checkPinChange, SIGN_IN_TEXT, NO_VALUES } = await app('src/signin/words.ts');
const { secretInput } = await app('src/signin/SignInForm.tsx');
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const page = read('src/signin/SignInPage.tsx'), first = read('app/index.tsx'), inside = read('app/(staff)/sign-in.tsx'), form = read('src/signin/SignInForm.tsx'), setUp = read('src/signin/SetUpForm.tsx');
const unlock = read('src/signin/UnlockPage.tsx'), lock = read('app/lock.tsx'), cover = read('src/shell/SessionCover.tsx'), pad = read('src/signin/PinPad.tsx'), change = read('app/(staff)/change-pin.tsx');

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
test('one sign-in page: the first page is the form itself, with no question before or after it', () => {
  for (const f of [first, inside]) assert.match(f, /<SignInPage/);
  assert.match(page, /signInHere\(/); assert.match(page, /continueSetUp\(/); assert.match(page, /openStaffSession\(/); assert.doesNotMatch(page, /kiosk/);
  for (const f of [page, first, inside]) assert.doesNotMatch(f, /Who are you|I'm staff|desk\/workspace|setup/);
  assert.match(page, /demo\.enabled/);
});
test('the lock page and the end of a session ask through one page, and no PIN is chosen there', () => {
  for (const f of [lock, cover]) { assert.match(f, /<UnlockPage/); assert.doesNotMatch(f, /setup|savePin|openStaffSession/); }
});
test('nothing typed is written to a log, the storage or an address', () => {
  for (const f of [page, form, setUp, unlock, lock, cover, pad, change]) assert.doesNotMatch(f, /console\.|writeKey|SecureStore|AsyncStorage|params: \{[^}]*(secret|staffId|new_)/);
});
test('no button of these pages is a sentence: at most three words and 22 letters', () => {
  for (const t of [SIGN_IN_TEXT.en, SIGN_IN_TEXT.fr]) for (const k of ['signIn', 'webPage', 'unlock', 'usePassword', 'usePin', 'signOut', 'fingerprint', 'save', 'startAgain', 'changeSave', 'back']) {
    assert.ok(t[k].length <= 22 && t[k].split(' ').length <= 3, t[k]);
  }
});
test('a PIN change needs the ID, the password and the same 6 to 8 digits twice', () => {
  const w = SIGN_IN_TEXT.en, good = { staff_id: 'N-1', current: 'x', new_pin: '493817', new_pin2: '493817' };
  assert.deepEqual(checkPinChange(good, w), {});
  assert.deepEqual(checkPinChange({ staff_id: ' ', current: '', new_pin: '12', new_pin2: '' }, w), { staff_id: w.fill, current: w.fill, new_pin: w.pinDigits });
  assert.deepEqual(checkPinChange({ ...good, new_pin2: '1' }, w), { new_pin2: w.pinMismatch });
});
