/** Blood bank: what the phone sends from the tests to the unit that comes back, and who is told when the hospital's rules are missing. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/lab.ts'), { bloodRefusals } = await app('src/drawn/wire/lab/refusals.ts');
const P1 = '11111111-1111-4111-8111-111111111111', O1 = '22222222-2222-4222-8222-222222222222', U1 = '55555555-5555-4555-8555-555555555555';
const blood = ctx('bloodbank', 'en'), B = 'operations/operations/M15', ACT = `POST ${B}/units/${U1}/actions`;
const UNIT = { unitId: U1, unitRef: 'BAG-1', productCode: 'PACKED_RED_CELLS', groupCode: 'O+', state: 'AVAILABLE', version: 3, expiresAt: '2099-01-20T00:00:00Z', expired: false, screeningResults: 4, reservation: null };
const page = SCREENS['w-grouping-and-crossmatch'], row = (raw, id) => ({ id, title: 't', raw });
const sent = (calls) => calls.filter((c) => c.method !== 'GET').at(-1).body;

test('a unit is set aside for the patient of the request, from both pages', async () => {
  for (const id of ['w-grouping-and-crossmatch', 'w-bb-requests']) {
    const f = SCREENS[id].rowActions['Set a unit aside|Réserver une poche'], r = row({ requestId: O1, patientId: P1, status: 'ACKNOWLEDGED' }, O1);
    const calls = hospital({ [`GET ${B}/units`]: [UNIT, { ...UNIT, unitId: P1, state: 'RECEIVED' }], [ACT]: UNIT });
    const choices = await f.fields[0].options(blood, r);
    assert.equal(choices.length, 1, 'only a unit on the shelf is offered');
    await f.submit({ values: { 0: choices[0].value }, row: r, key: KEY, ctx: blood });
    assert.deepEqual(sent(calls), { action: 'RESERVE', patientRef: P1, requestRef: O1, expectedVersion: 3, commandId: KEY });
  }
});

test('a unit that comes back is recorded, and another person puts it in a fridge of the hospital', async () => {
  const back = page.rowActions['Unit came back unused|Poche rapportée'], decide = page.rowActions['Decide on the returned unit|Décider pour la poche rapportée'];
  let calls = hospital({ [ACT]: UNIT });
  await back.submit({ values: { 0: 'Yes' }, row: row({ ...UNIT, state: 'ISSUED' }, U1), key: KEY, ctx: blood });
  assert.deepEqual(sent(calls), { action: 'RETURN', conditionCode: 'KEPT_COLD', expectedVersion: 3, commandId: KEY });
  calls = hospital({ [`GET ${B}/policies`]: [{ kind: 'STORAGE', policyId: '1', label: 'FRIDGE-1' }, { kind: 'SCREENING', policyId: '2', label: 'x' }], [ACT]: UNIT });
  const [fridge, ...more] = await decide.fields[1].options(blood, null);
  assert.equal(more.length, 0);
  await decide.submit({ values: { 0: 'Back to stock', 1: fridge.value, 2: 'Seal intact' }, row: row({ ...UNIT, state: 'RETURNED' }, U1), key: KEY, ctx: blood });
  assert.deepEqual(sent(calls), { action: 'RETURN_REVIEW', disposition: 'AVAILABLE', storageCode: 'FRIDGE-1', reasonCode: 'SEAL_INTACT', expectedVersion: 3, commandId: KEY });
});

test('missing rules name the person who sets them, in both languages', async () => {
  for (const code of ['screening', 'storage', 'compatibility'].map((x) => `${x}_policy_not_configured`).concat('emergency_units_not_configured')) {
    assert.match(bloodRefusals(code, 'en'), /head of the blood bank/, code); assert.match(bloodRefusals(code, 'fr'), /responsable de la banque de sang/, code);
  }
  const approve = SCREENS['w-bb-units'].rowActions['Approve the unit|Valider la poche'];
  hospital({ [ACT]: [409, { error: 'screening_policy_not_configured', reason: 'policy_not_configured' }] });
  await assert.rejects(() => approve.submit({ values: { 0: 'yes', 1: 'FRIDGE-1' }, row: row(UNIT, U1), key: KEY, ctx: blood }), /blood tests yet.*head of the blood bank/);
});
