/** The phone follows the hospital's pharmacy and theatre settings, like the computer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const rx = await app('src/pharmacy/api.ts');
const theatre = await app('src/theatre/api.ts');
const { en, fr } = await app('src/theatre/i18n.ts');
const { SCREENS } = await app('src/drawn/wire/ward.ts');
const C = '22222222-2222-4222-8222-222222222222', P = 'pharmacy/pharmacy', O = 'operations/operations/M14';
const sent = (calls) => calls.filter((c) => c.method === 'POST').map((c) => c.body);
const rule = (configKey, body, status = 'ACTIVE') => ({ configKey, body, status });

test('giving less asks for a reason until the hospital switches it off, from its own list', async () => {
  hospital({ [`GET ${P}/config/DISPENSING`]: [] });
  assert.deepEqual(await rx.lessRules(), { required: true, reasons: ['LOW_STOCK', 'PATIENT_ASKED_PART', 'DOCTOR_CHANGED', 'ALLERGY_DOCTOR_ASKED'] });
  hospital({ [`GET ${P}/config/DISPENSING`]: [rule('PARTIAL_REASON_REQUIRED', '{"required":false}'), rule('PARTIAL_REASONS', { codes: ['OTHER_BOX'] }), rule('PARTIAL_REASONS', { codes: ['OLD'] }, 'RETIRED')] });
  assert.deepEqual(await rx.lessRules(), { required: false, reasons: ['OTHER_BOX'] });
});
test('the reason travels with the reservation, and only when there is one', async () => {
  const calls = hospital({ [`POST ${P}/dispenses`]: { status: 'RESERVED' } }), row = { orderRef: C, productCode: 'M', unit: 'Tablet' };
  await rx.reserve(row, '5', 'MAIN', 'LOW_STOCK');
  await rx.reserve(row, '10', 'MAIN');
  assert.equal(sent(calls)[0].partialReasonCode, 'LOW_STOCK');
  assert.equal('partialReasonCode' in sent(calls)[1], false);
});
test('the hand-over says who took the medicine, so the rule about the name applies on the phone too', async () => {
  const calls = hospital({ [`POST ${P}/dispenses/${C}/handover`]: { status: 'HANDED_OVER' } }), h = { recipientRef: 'x', recipientCheckCode: 'NAME', quantity: '1', instructionsAcknowledged: true };
  await rx.handover(C, { ...h, collectedBy: 'RELATIVE', recipientName: ' Test Relative ' });
  await rx.handover(C, { ...h, collectedBy: 'PATIENT', recipientName: 'left over' });
  assert.deepEqual(sent(calls).map((b) => [b.collectedBy, b.recipientName]), [['RELATIVE', 'Test Relative'], ['PATIENT', undefined]]);
});
test('without the readiness check a case is marked ready alone', async () => {
  const calls = hospital({ [`POST ${O}/cases/${C}/readiness`]: { state: 'PRE_OP_VERIFIED' } });
  await theatre.markReady(C, 3, KEY);
  assert.deepEqual(sent(calls)[0], { withoutCheck: true, expectedVersion: 3, commandId: KEY });
  for (const t of [en, fr]) assert.ok(t.noCheck && t.markReady && t.markReadyTitle && t.markReadyBody);
});
test('a new instrument set follows the hospital’s largest number of pieces', async () => {
  const form = SCREENS['w-th-sets'].actions['New set'], save = (n) => form.submit({ values: { 0: 'Set', 1: n }, row: null, key: KEY, ctx: ctx('theatre') });
  const settings = (value) => ({ [`GET ${O}/facility-settings`]: { settings: [{ key: 'cssd_set_max_pieces', value }] }, [`POST ${O}/cssd/sets`]: {} });
  let calls = hospital(settings(40));
  await assert.rejects(save('41'), /1 to 40/);
  assert.equal(sent(calls).length, 0);
  await save('40');
  assert.equal(sent(calls)[0].pieces, 40);
  calls = hospital({ [`POST ${O}/cssd/sets`]: {} });
  await save('41');
  assert.equal(sent(calls).length, 1, 'the setting could not be read: the service decides');
  assert.equal(form.check({ 1: '501' }).length, 1);
});
