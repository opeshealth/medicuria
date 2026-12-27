/** Dates, times, repeated sending and refusals. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from './bench.mjs';
import { deskForTitle } from '../src/drawn/deskTitle.ts';
import { configError, resolveConfig, resolveOffline } from '../src/medicuria/config.ts';
import { parseIdentity } from '../src/hospital/parse.ts';

/** Through the bench, as every other test: util.ts reads other files of the app. */
const u = await app('src/drawn/wire/util.ts');

test('typed dates and times are read, impossible ones are refused', () => {
  assert.equal(u.isoDate('24/12/2026'), '2026-12-24');
  assert.equal(u.isoDate('31/02/2026'), null);
  assert.equal(u.isoTime('7:05'), '07:05');
  assert.equal(u.isoTime('25:00'), null);
  assert.equal(u.isoMonth('13/2026'), null);
  assert.equal(u.num('1 250,5'), 1250.5);
  assert.equal(u.num('12a'), null);
});
test('a time is the hospital clock, not the phone clock', () => {
  assert.equal(u.hospitalInstant('24/12/2026', '14:30', 'Africa/Douala'), '2026-12-24T13:30:00.000Z');
  assert.equal(u.hospitalInstant('01/07/2026', '14:30', 'Europe/Paris'), '2026-07-01T12:30:00.000Z');
});
test('each step of one send has its own key, and the same one every time', () => {
  const k = '3b241101-e2bb-4255-8caf-4136c566ffff';
  assert.equal(u.stepKey(k, 0), k);
  assert.notEqual(u.stepKey(k, 1), u.stepKey(k, 2));
  assert.equal(u.stepKey(k, 1), u.stepKey(k, 1));
  assert.match(u.stepKey(k, 1), /^[0-9a-f-]{36}$/);
});
test('no answer means the entry may be recorded; a refusal means it is not', () => {
  assert.deepEqual([0, 500, 502, 504, 503, 401, 403, 409, 422].map(u.afterSend), ['unknown', 'unknown', 'unknown', 'unknown', 'refused', 'signin', 'refused', 'refused', 'refused']);
});
test('refusals are said in plain words, never as a code', () => {
  assert.ok(!u.refusalWords(422, 'invalid_field', false).includes('invalid_field'));
  assert.equal(u.refusalWords(422, 'The bed is taken.', false), 'The bed is taken.');
  assert.match(u.refusalWords(404, 'not found', true), /Introuvable/);
  for (const s of [0, 401, 403, 404, 409, 413, 422, 429, 500, 503]) assert.notEqual(u.refusalWords(s, undefined, true), u.refusalWords(s, undefined, false));
});
test('hidden fields are never required; wrong formats are named', () => {
  const f = [{ l: 'A', ty: 'select', req: true }, { l: 'B', ty: 'date', req: true, when: (v) => v[0] === 'yes' }, { l: 'C', ty: 'number' }];
  assert.deepEqual(u.checkFields(f, { 0: 'no', 2: 'x' }), { missing: [], wrong: [2] });
  assert.deepEqual(u.checkFields(f, { 0: 'yes' }), { missing: [1], wrong: [] });
});
test('the desk offered first fits the job title, in both languages', () => {
  for (const [t, d] of [['Ward nurse', 'ward_nurse'], ['Infirmier de triage', 'nurse'], ['Médecin généraliste', 'doctor'], ['Pédiatre', 'pediatrician'], ['Caissière', 'cashier'], ['Directrice générale', 'director'], ['', null], [null, null]]) assert.equal(deskForTitle(t), d, String(t));
});
test('one hospital address gives every address; nothing is fixed in the app', () => {
  const c = resolveConfig({ server: 'https://hospital.test/', clientId: 'c', gatewayAudience: 'a' });
  assert.deepEqual([c.issuer, c.gatewayUrl, c.demo, configError(c)], ['https://hospital.test/oidc', 'https://hospital.test/api/mobile/v1', false, null]);
  assert.equal(resolveOffline({ server: 'https://hospital.test', offlineAudience: 'o' }).api, 'https://hospital.test/api/v1/offline');
  assert.equal(configError(resolveConfig({})), 'A1');
  assert.equal(configError(resolveConfig({ server: 'http://hospital.test' })), 'A1');
});
test('the hospital name and seal come only from its settings', () => {
  assert.equal(parseIdentity({ configured: false, hospitalName: 'X' }).name, null);
  const h = parseIdentity({ configured: true, hospitalName: 'Hôpital A', sealMediaType: 'image/png', sealBase64: 'AAAA' });
  assert.deepEqual([h.name, h.sealUri], ['Hôpital A', 'data:image/png;base64,AAAA']);
  assert.equal(parseIdentity({ configured: true, hospitalName: 'A', sealMediaType: 'image/svg+xml', sealBase64: 'AAAA' }).sealUri, null);
  assert.deepEqual(parseIdentity(JSON.parse(JSON.stringify(h))), h);
});

test('an entry without an answer keeps its key until the hospital says yes, whatever a later try is told', () => {
  // First try refused: it was not recorded, so a corrected entry is a new one.
  assert.deepEqual(u.keyAfter(422, false), { keep: false, unknown: false });
  // First try without an answer: same key, and the person is told.
  assert.deepEqual(u.keyAfter(504, false), { keep: true, unknown: true });
  // The second try is refused (gateway busy, conflict, rights): the first may still have been recorded.
  for (const s of [503, 429, 409, 403, 422, 401, 0]) assert.deepEqual(u.keyAfter(s, true), { keep: true, unknown: true }, String(s));
  // A mistake on the phone itself sends nothing; it never frees an unanswered entry.
  assert.deepEqual(u.keyAfter(null, true), { keep: true, unknown: true });
  assert.deepEqual(u.keyAfter(null, false), { keep: false, unknown: false });
  // Signed out before anything was sent: the entry goes out again as it was.
  assert.deepEqual(u.keyAfter(401, false), { keep: true, unknown: false });
});

test('a number typed with thousands is the number meant', () => {
  assert.deepEqual(['1.000.000', '1,000,000', '1 000 000', '12,5', '12.5', '1.00.0'].map(u.num), [1000000, 1000000, 1000000, 12.5, 12.5, null]);
});
test('a timed-out request may have been recorded', () => { assert.equal(u.afterSend(408), 'unknown'); });

test('a number that reads as a thousand or as one is refused, never guessed', async () => {
  const { num, unclearNumber } = await app('src/drawn/wire/util.ts');
  const { decimal } = await app('src/consult/orders.ts');
  const { digits } = await app('src/drawn/wire/lab/common.ts');
  assert.deepEqual(['1,000', '12,500', '0,125', '2,5', '1000'].map(unclearNumber), [true, true, false, false, false]);
  assert.equal(num('1,000'), null); assert.equal(num('0,125'), 0.125);
  assert.equal(decimal('1,000'), null); assert.equal(decimal('0,125'), '0.125');
  assert.equal(digits('1,000'), '1,000');
});
