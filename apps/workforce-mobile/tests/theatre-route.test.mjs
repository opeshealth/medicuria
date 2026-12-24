/** The theatre route on the phone: what the hospital must set up, one stop per step, and the note of a steriliser test. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/ward.ts');
const theatre = await app('src/theatre/api.ts');
const { en, fr } = await app('src/theatre/i18n.ts');
const X = '44444444-4444-4444-8444-444444444444', C = '22222222-2222-4222-8222-222222222222', O = 'operations/operations/M14';
const sent = (calls) => calls.filter((c) => c.method === 'POST').map((c) => [c.path, c.body]);

test('a steriliser test sends its note, and never says that it was kept when it was not', async () => {
  const form = SCREENS['w-th-sets'].actions['Record a test'], daily = `POST ${O}/cssd/sterilisers/${X}/daily-test`, bio = `POST ${O}/cssd/biological-tests`;
  const save = (kind, note) => form.submit({ values: { 0: X, 1: kind, 2: 'Pass', 3: note }, row: null, key: KEY, ctx: ctx('theatre') });
  let calls = hospital({ [daily]: { result: 'PASS', note: 'Strip kept' }, [bio]: { result: 'PASS', note: 'Vial 48 h' } });
  assert.match((await save('Daily', ' Strip kept ')).message, /^Test recorded\.\|/);
  assert.match((await save('Biological', 'Vial 48 h')).message, /^Test recorded\.\|/);
  assert.deepEqual(sent(calls).map(([, b]) => [b.result, b.note, b.sterilizerId]), [['PASS', 'Strip kept', undefined], ['PASS', 'Vial 48 h', X]]);
  calls = hospital({ [daily]: { result: 'PASS' } });
  assert.match((await save('Daily', 'Strip kept')).message, /the note was not kept/);
  assert.match((await save('Daily', '')).message, /^Test recorded\.\|/);
  assert.equal('note' in sent(calls)[1][1], false);
  assert.equal(form.check({ 3: 'x'.repeat(501) }).length, 1);
});
test('with no operation or room set up, the booking form says who sets it up and where', async () => {
  hospital({ [`GET ${O}/config`]: [] });
  const f = SCREENS['w-th-booking'].actions['Book a procedure'].fields;
  await assert.rejects(f[1].options(ctx('theatre'), null), /No operation is set up.*Theatre settings/);
  await assert.rejects(f[7].options(ctx('theatre', 'fr'), null), /Aucune salle.*Paramètres du bloc/);
});
test('an emergency goes on with a waiting consent exception when the hospital allows it', () => {
  const exceptions = [{ exceptionId: 'a', scope: 'CONSENT', approvedBy: null }, { exceptionId: 'b', scope: 'CONSENT', approvedBy: X }, { exceptionId: 'c', scope: 'CHECKLIST', approvedBy: X }];
  const ids = (allowed) => theatre.usableConsentExceptions({ exceptions, exceptionBeforeConfirmation: allowed }).map((e) => e.exceptionId);
  assert.deepEqual(ids(true), ['a', 'b']);
  assert.deepEqual(ids(false), ['b']);
  assert.deepEqual(ids(undefined), ['b'], 'an older server does not say: the confirmation comes first');
});
test('the second person’s words reach the service, and a finished checklist is shown as finished', async () => {
  const calls = hospital({ [`POST ${O}/cases/${C}/exception-approvals`]: { status: 'APPROVED' } });
  await theatre.approveException(C, X, KEY, 'Seen, life in danger');
  assert.deepEqual(sent(calls)[0][1], { exceptionId: X, note: 'Seen, life in danger', commandId: KEY });
  assert.equal(theatre.phaseDone('OK'), true);
  assert.equal(theatre.phaseDone('INCOMPLETE'), false);
  for (const t of [en, fr]) assert.ok(t.phaseStatuses.OK && t.codes.m14_consent_confirmation_note_required && t.exceptionBodyAfter && t.useWaitingException);
});
