import test from 'node:test';
import assert from 'node:assert/strict';
import { app, hospital } from './bench.mjs';

test('checks and places of the pharmacy are words, never codes', async () => {
  const { codeWord } = await app('src/pharmacy/text.ts');
  assert.equal(codeWord('SYNTHETIC_NAME_CHECKED', 'fr'), 'Nom vérifié');
  assert.equal(codeWord('MAIN_SHELVES', 'en'), 'Main shelves');
  assert.equal(codeWord('Shelf B2', 'en'), 'Shelf B2');
  assert.equal(codeWord('COLD_ROOM', 'en'), 'Cold room');
});
test('a service that does not answer is not called a module the hospital does without', async () => {
  const { mx } = await app('src/medicuria/gateway.ts');
  hospital({ 'GET pharmacy/pharmacy/a': [503, { error: 'pharmacy_unavailable' }], 'GET pharmacy/pharmacy/b': [503, { error: 'module_not_authorized' }] });
  await assert.rejects(mx.get('pharmacy', 'pharmacy/a'), /did not answer/);
  await assert.rejects(mx.get('pharmacy', 'pharmacy/b'), /not enabled/);
});
test('human resources is told that attendance is not shown, instead of an empty list', async () => {
  const { wireOf } = await app('src/drawn/wire/index.ts');
  hospital({ 'GET hr/hr/staff-records': { items: [] }, 'GET hr/hr/attendance': [403, { error: 'permission_denied' }] });
  const rows = await wireOf('hr', 'w-hr-time').list.load({ desk: 'hr', lang: 'en', userId: 'u' });
  assert.deepEqual(rows.map((r) => r.title), ['Attendance is not shown to your job']);
});
test('a service that is down is said in plain words', async () => {
  const { mx } = await app('src/medicuria/gateway.ts');
  hospital({ 'GET nutrition/nutrition/worklist': [502, ''] });
  await assert.rejects(mx.get('nutrition', 'nutrition/worklist'), (e) => e.status === 502 && /did not answer/.test(e.message));
});
test('the roll call says when only one department is shown', async () => {
  const { wireOf } = await app('src/drawn/wire/index.ts');
  hospital({ 'GET hr/hr/staff-figures': [403, {}], 'GET hr/hr/rosters/shifts': { unit: { name: 'Gate' }, items: [] } });
  const rows = await wireOf('security', 'w-gate-roll').list.load({ desk: 'security', lang: 'en', userId: 'u' });
  assert.deepEqual(rows.map((r) => r.title), ['Only your own department is shown']);
});
test('a pharmacy technician is not offered the release of a batch, a pharmacist is', async () => {
  const { wireOf } = await app('src/drawn/wire/index.ts'), { setStaffSession } = await app('src/shell/session.ts');
  const { SPEC } = await app('src/drawn/spec.ts');
  const forms = SPEC.desks.pharmacist.screens.flatMap((id) => Object.values(wireOf('pharmacist', id)?.actions ?? {})).filter((a) => a.fields?.[1]?.l === 'Action|Action');
  assert.ok(forms.length);
  const steps = async (job) => { setStaffSession('pharmacist', null, 'u', job); return (await forms[0].fields[1].options({ desk: 'pharmacist', lang: 'en', userId: 'u' }, null)).map((x) => x.value); };
  assert.deepEqual(await steps('jobpharmacytechnician'), ['Quarantine', 'Recall']);
  assert.deepEqual(await steps('jobpharmacist'), ['Quarantine', 'Recall', 'Release']);
});
