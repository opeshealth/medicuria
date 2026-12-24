// Shifts and the work that depends on them: what the app sends to make a shift and to swap one, and what it says when a task is refused for a shift.
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, hospital, ctx, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/shared.ts');
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const send = (a, values, raw, c) => a.submit({ values, row: raw && { id: 'x', title: 'x', raw }, key: KEY, ctx: c });
const TASK = { taskId: U(30), status: 'ASSIGNED', version: 2, from: 'mine' }, N = 'POST clinical/clinical/nursing';

test('a task refused for a shift is explained to the person who records it, in both languages', async () => {
  for (const [code, status, en, fr] of [['not_on_shift', 403, /asks for a published shift/, /exige une garde publiée/], ['withheld_by_hr', 403, /on hold in the staff file/, /est suspendue/], ['shift_authority_unavailable', 503, /cannot be read now/, /ne peut pas être lu/]]) {
    hospital({ [`${N}/tasks/${U(30)}/perform`]: [status, { error: code }], [`${N}/tasks/${U(30)}/not-done`]: [status, { error: code }] });
    const a = SCREENS['w-tasks'].rowActions, reason = a['Not done|Non faite'].fields[0].o[0].split('|')[0];
    await assert.rejects(send(a['Mark done'], { 0: 'Done' }, TASK, ctx('nurse')), en);
    await assert.rejects(send(a['Not done|Non faite'], { 0: reason, 1: '' }, TASK, ctx('nurse', 'fr')), fr);
  }
});
test('giving a task to a person whom human resources has stopped says so', async () => {
  hospital({ [`${N}/wards/${U(40)}/tasks`]: [403, { error: 'withheld_by_hr' }] });
  await assert.rejects(send(SCREENS['w-tasks'].actions['New task'], { 0: 'Check drip', 1: '24/12/2030', 2: 'Once', 3: '08:00', 4: `ward:${U(40)}`, 5: 'urn:x|TURN', 6: `${U(2)}|${U(20)}`, 7: 'Urgent', 8: '' }, null, ctx('nurse')), /stopped this person/);
});
test('the sonographer asks for a swap with the fields the staff service reads', async () => {
  const calls = hospital({ 'GET hr/hr/me/profile': { linked: true, employment: { id: U(1) }, credentials: [] }, 'POST hr/hr/roster-swaps': { id: U(9) } });
  await send(SCREENS['w-my-shifts'].rowActions['Ask to swap'], { 0: U(2), 1: 'Family event' }, { id: U(5), startsAt: '2099-01-01T00:00:00Z' }, ctx('sonographer'));
  assert.deepEqual(calls.at(-1).body, { staffId: U(1), shiftId: U(5), colleagueStaffId: U(2), reason: 'Family event' });
});
