// The phone gives a visitor pass no longer than the hospital allows (setting visitor_pass_max_hours, sent with the passes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { visitors } = await app('src/drawn/wire/reception/gate.ts');
const values = (time) => ({ 0: 'Visitor', 1: 'Patient', 2: '', 3: '', 4: time });
const give = (key, time) => visitors.actions['Sign a visitor in'].submit({ values: values(time), row: null, key, ctx: ctx('reception') });
const clock = (hours) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Douala', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(Date.now() + hours * 3_600_000));

test('without a time the pass lasts four hours, or less where the hospital allows less', async () => {
  for (const [max, hours, key] of [[24, 4, KEY], [2, 2, KEY.replace('3b', '4b')]]) {
    const calls = hospital({ 'GET hr/hr/visitors/passes': { items: [], maxHours: max }, 'POST hr/hr/visitors/passes': { id: 'p', code: 'ABCD2345' }, 'POST hr/hr/visitors/passes/ABCD2345/check-in': { id: 'p' } });
    await give(key, '');
    const sent = calls.find((c) => c.method === 'POST' && c.path.endsWith('/passes'));
    assert.ok(Math.abs(Date.parse(sent.body.validUntil) - Date.now() - hours * 3_600_000) < 60_000, `${max} hours allowed`);
  }
});
test('a time beyond the limit is refused in plain words and nothing is sent', async () => {
  const calls = hospital({ 'GET hr/hr/visitors/passes': { items: [], maxHours: 2 } });
  await assert.rejects(give(KEY.replace('3b', '5b'), clock(5)), /at most 2 hours/);
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
});
