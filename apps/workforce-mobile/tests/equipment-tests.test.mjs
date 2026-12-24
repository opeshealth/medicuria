/** Tests of new equipment and of a repair: what the phone sends, who is asked, and what is said when the hospital wants a proof first. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/supply.ts');
const O = 'operations/operations', ID = '11111111-1111-4111-8111-111111111111', TO = `POST ${O}/M23/items/${ID}/transitions`;
const V = (...xs) => Object.fromEntries(xs.map((x, i) => [i, x]));
const pump = (status, fields = {}) => ({ id: ID, title: 'Pump', raw: { id: ID, version: 1, status, recordType: 'ASSET', fields: { serial: 'SN-1', locationRef: 'ICU-2', ...fields } } });
const safety = SCREENS['w-bio-safety'].rowActions, record = safety['Record the tests|Noter les essais'], use = safety['Put in use|Mettre en usage'];
const press = (a, row, values = V(), lang = 'en') => a.submit({ values, row, key: KEY, ctx: ctx('biomedical', lang) });

test('the tests go out with the report number and their results, once per press, and keep what was written before', async () => {
  const calls = hospital({ [TO]: {} }), row = pump('REGISTERED', { description: 'Given by the ministry.' });
  assert.ok(record.when(row));
  await press(record, row, V('Pass', 'Pass', 'RPT-9')); await press(record, row, V('Pass', 'Pass', 'RPT-9'));
  const [a, b] = calls;
  assert.deepEqual(a.body, { action: 'COMMISSION', expectedVersion: 1, commandId: KEY, fields: { serial: 'SN-1', locationRef: 'ICU-2', inspectionRef: 'RPT-9', description: 'Given by the ministry. Electrical safety: passed. Function test: passed.' } });
  assert.deepEqual(b.body, a.body); assert.equal(b.key, a.key);
  await press(record, pump('REGISTERED'), V('Pass', 'Pass', 'RPT-9'), 'fr');
  assert.match(calls.at(-1).body.fields.description, /^Sécurité électrique : conforme\./);
});
test('a failed test or a missing report is stopped on the phone', () => {
  const row = pump('REGISTERED');
  for (const v of [V('Fail', 'Pass', 'RPT-9'), V('Pass', 'Fail', 'RPT-9'), V('Pass', 'Pass', 'RPT 9')]) assert.equal(record.check(v, ctx('biomedical'), row).length, 1);
  assert.deepEqual(record.check(V('Pass', 'Pass', 'RPT-9'), ctx('biomedical'), row), []);
});
test('refusals are said in plain words: a proof is wanted first, or another person must put it in use', async () => {
  hospital({ [TO]: [403, { error: 'trusted_evidence_required' }] });
  await assert.rejects(press(record, pump('REGISTERED'), V('Pass', 'Pass', 'RPT-9')), (e) => /Nothing was saved/.test(e.message));
  hospital({ [TO]: [409, { error: 'maker_checker_denied' }] });
  await assert.rejects(press(use, pump('COMMISSIONED')), (e) => e.status >= 400);
});
