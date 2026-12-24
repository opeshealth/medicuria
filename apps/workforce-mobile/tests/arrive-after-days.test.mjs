/** An appointment booked long ago: the identity check of the booking has ended, and the person is standing at the desk. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/reception.ts');
const { stepKey, hospitalToday } = await app('src/drawn/wire/util.ts');
const U = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S = 'scheduling/scheduling', PAT = 'clinical/clinical/patients', ARR = 'clinical/triage/consultation-arrivals', desk = ctx('reception');
const appt = { appointmentId: U(1), status: 'REQUESTED', version: 1, patientRef: U(2), startsAt: `${hospitalToday()}T09:00:00Z`, endsAt: `${hospitalToday()}T09:30:00Z`, resourceCode: 'GEN' };
const row = { id: U(1), raw: { kind: 'appointment', appt } }, w = SCREENS['w-appointments'].rowActions;
const ended = [409, { error: 'evidence_unavailable' }];
/** The booking service: refuses until a new check was handed in, as SchedulingStore.patient does. */
const service = (extra = {}) => {
  let checked = false;
  const step = () => (checked ? {} : ended);
  return hospital({
    [`GET ${PAT}/names`]: { items: [{ patientId: U(2), legalName: 'Test Person', dateOfBirth: '1990-02-01' }] },
    [`POST ${PAT}/${U(2)}/identity-proofs`]: { token: 'signed' }, [`POST ${S}/patient-proofs`]: () => { checked = true; return { proofId: U(3), patientRef: U(2) }; },
    [`POST ${S}/appointments/${U(1)}/confirm`]: step, [`POST ${S}/appointments/${U(1)}/arrive`]: step, [`POST ${ARR}/from-appointment`]: [201, { queueNumber: 9 }], ...extra,
  });
};
const send = (values) => w['Patient has arrived'].submit({ values, row, key: KEY, ctx: desk });
const posted = (calls) => calls.filter((c) => c.method !== 'GET').map((c) => [c.path.split('/').pop(), c.key]);

test('the date of birth is asked for, never filled in by the phone', async () => {
  const calls = service();
  await assert.rejects(send({ 0: 'Identity card' }), (e) => e.status === 422 && /Ask the person their date of birth/.test(e.message));
  assert.deepEqual(posted(calls), [['confirm', stepKey(KEY, 1)]]);
});
test('with it, the person is checked again and the arrival goes on under the same keys', async () => {
  const calls = service();
  assert.match((await send({ 0: 'Identity card', 2: '01/02/1990' })).message, /G-009/);
  assert.deepEqual(posted(calls), [['confirm', stepKey(KEY, 1)], ['identity-proofs', stepKey(KEY, 3)], ['patient-proofs', stepKey(KEY, 4)], ['confirm', stepKey(KEY, 1)], ['arrive', KEY], ['from-appointment', stepKey(KEY, 2)]]);
  assert.deepEqual(calls.find((c) => c.path.endsWith('identity-proofs')).body, { commandId: stepKey(KEY, 3), purpose: 'ARRIVAL', evidenceKind: 'DEMOGRAPHICS', legalName: 'Test Person', dateOfBirth: '1990-02-01' });
});
test('a wrong date of birth, or a booking whose identity was withdrawn, is refused in words', async () => {
  service({ [`POST ${PAT}/${U(2)}/identity-proofs`]: [409, { error: 'evidence_mismatch' }] });
  await assert.rejects(send({ 0: 'Identity card', 2: '02/02/1990' }), (e) => e.status === 422 && /does not match/.test(e.message));
  service({ [`POST ${S}/appointments/${U(1)}/confirm`]: ended });
  await assert.rejects(send({ 0: 'Identity card', 2: '01/02/1990' }), (e) => e.status === 422 && /book again/.test(e.message));
});
test('did not come: works on the day; an old booking that was never confirmed is to be cancelled', async () => {
  const absent = w['Did not come|Patient absent'], calls = hospital({ [`POST ${S}/appointments/${U(1)}/confirm`]: {}, [`POST ${S}/appointments/${U(1)}/no-show`]: {} });
  assert.equal(absent.when(row), true);
  assert.equal((await absent.submit({ values: {}, row, key: KEY, ctx: desk })).kind, 'sent');
  assert.deepEqual(calls.at(-1).body, { expectedVersion: 2, reasonCode: 'PATIENT_DID_NOT_ATTEND' });
  hospital({ [`POST ${S}/appointments/${U(1)}/confirm`]: ended });
  await assert.rejects(absent.submit({ values: {}, row, key: KEY, ctx: ctx('reception', 'fr') }), (e) => e.status === 422);
});
test('send to the queue again: offered only for a request that ran out, and sent once', async () => {
  const a = { arrivalId: U(5), pointId: U(6), pointNameEn: 'General', pointNameFr: 'Générale', queueNumber: 12, identified: true, patientId: U(2), state: 'REGISTERED', admission: 'HOLD_EXPIRED', queueState: null, revision: 2 };
  const again = SCREENS.arrivals.rowActions['Send to the queue again|Remettre dans la file'], of = (x) => ({ id: U(5), raw: { arrival: { ...a, ...x }, entry: null, patientId: U(2) } });
  assert.deepEqual([again.when(of({})), again.when(of({ admission: 'AWAITING_PAYMENT' })), again.when(of({ queueState: 'WAITING' }))], [true, false, false]);
  const calls = hospital({ [`POST ${ARR}/${U(5)}/send-again`]: { arrivalId: U(5), entryId: U(7), queueState: 'QUEUED' } });
  assert.match((await again.submit({ values: {}, row: of({}), key: KEY, ctx: desk })).message, /G-012/);
  assert.deepEqual(posted(calls), [['send-again', KEY]]);
});
