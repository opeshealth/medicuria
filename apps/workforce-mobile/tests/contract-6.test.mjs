/** What the phone sends and says, held against the services: privacy decisions, the pay of the approver, a colleague's consultation. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/office.ts');
const { refusalFor } = await app('src/drawn/wire/office/base.ts');
const { mxQueueAction } = await app('src/staff/api.ts');
const { ApiError } = await app('src/api/client.ts');
const ID = 'c0000006-0000-4000-8000-000000000001';

test('a refused privacy request is sent as refused, never as granted', async () => {
  const path = `privacy/privacy/cases/${ID}/close`, calls = hospital({ [`POST ${path}`]: { id: ID, status: 'CLOSED' } });
  const decide = (answer) => SCREENS.privacy.rowActions.Decide.submit({ values: { 0: answer, 1: 'Care needs it' }, row: { id: ID, title: 'x', raw: { id: ID, version: 3, status: 'OPEN' } }, key: KEY, ctx: ctx('admin') });
  await decide('Refuse'); await decide('Accept');
  assert.deepEqual(calls.filter((c) => c.path === path).map((c) => c.body), [
    { expectedVersion: 3, approve: false, reason: 'REFUSED_CARE_NEEDS_IT' }, { expectedVersion: 3, approve: true, reason: 'ACCEPTED_CARE_NEEDS_IT' }]);
});
test('the new refusals of pay and rota have words in both languages', () => {
  for (const error of ['own_pay_waiting', 'assistant_required']) {
    const [en, fr] = refusalFor(new ApiError(409, 'x', { error })).split('|');
    assert.match(en, /hospital computer/); assert.match(fr, /ordinateur de l’hôpital/);
  }
});
test('finishing a colleague’s consultation says who must finish it; another refusal passes unchanged', async () => {
  const path = `clinical/triage/consultation-queue/${ID}`, act = () => mxQueueAction({ entryId: ID, revision: 2 }, 'COMPLETE');
  const calls = hospital({ [`POST ${path}`]: [409, { code: 'started_by_colleague' }] });
  await assert.rejects(act(), (e) => e.status === 409 && /colleague started/.test(e.message));
  assert.deepEqual(calls[0].body, { action: 'COMPLETE', expectedRevision: 2 });
  hospital({ [`POST ${path}`]: [409, { code: 'stale_revision' }] });
  await assert.rejects(act(), (e) => e.status === 409 && !/colleague/.test(e.message));
});
