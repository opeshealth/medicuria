/** Phones differ in how they write dates and numbers. None of that may stop a page: 24 December 2026, "Something went wrong on this device" on many pages. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx } from './bench.mjs';

const { SPEC } = await app('src/drawn/spec.ts');
const { wireOf } = await app('src/drawn/wire/index.ts');
const u = await app('src/drawn/wire/util.ts');
const { ApiError } = await app('src/api/client.ts');
const { errorWords, lastProblems } = await app('src/drawn/useLoad.ts');
const D = Intl.DateTimeFormat, N = Intl.NumberFormat;
const PHONES = {
  'writes the month first': [class extends D { constructor(l, o) { super(l === 'en-CA' ? 'en-US' : l, o); } }, N],
  'does not know the time zone': [class extends D { constructor(l, o) { if (o?.timeZone) throw new RangeError('Invalid timezone name!'); super(l, o); } }, N],
  'cannot give the parts of a date': [class extends D { get formatToParts() { return undefined; } }, N],
  'cannot write dates or numbers at all': [class { constructor() { throw new RangeError('no'); } }, class { constructor() { throw new RangeError('no'); } }],
};
for (const [name, [d, n]] of Object.entries(PHONES)) test(`a phone that ${name} still opens every page`, async () => {
  Intl.DateTimeFormat = d; Intl.NumberFormat = n;
  try {
    const at = new Date('2026-12-24T23:30:00Z');
    assert.equal(u.hospitalToday(at), '2026-12-25');
    assert.equal(u.hospitalInstant('25/12/2026', '00:30'), at.toISOString());
    assert.equal(u.showDate(at.toISOString(), 'en'), '25/12/2026');
    assert.equal(u.showTime(at.toISOString(), 'fr'), '00:30');
    assert.match(u.showDateTime('2026-12-24T08:38:52.123456789Z', 'en'), /^24\/12\/2026,? 09:38$/);
    assert.equal(u.fcfa(1250000, 'en').replace(/\s/g, ' '), '1,250,000 FCFA');
    globalThis.fetch = async () => ({ ok: false, status: 403, text: async () => '{"error":"no"}' });
    const stopped = [];
    for (const k of Object.keys(SPEC.screens)) {
      const [desk, id] = k.split(/:(.*)/), w = wireOf(desk, id);
      for (const read of [w?.list?.load?.bind(w.list), w?.figures]) if (typeof read === 'function') await read(ctx(desk)).catch((e) => { if (!(e instanceof ApiError)) stopped.push(`${k}: ${e.message}`); });
    }
    assert.deepEqual(stopped, []);
  } finally { Intl.DateTimeFormat = D; Intl.NumberFormat = N; }
});

test('a failure says what happened, never only "something went wrong"', () => {
  assert.equal(errorWords(new Error('This bin already exists.'), false), 'This bin already exists.');
  const t = errorWords(new TypeError("Cannot read property 'map' of undefined"), false);
  assert.doesNotMatch(t, /went wrong/); assert.match(t, /Code T[0-9A-Z]{3}\.$/);
  // The page shows no technical word; "About" keeps the cause under the same code.
  assert.doesNotMatch(t, /undefined|TypeError/); assert.ok(lastProblems()[0].startsWith(`${t.slice(-5, -1)}: TypeError: Cannot read`));
  // A refusal stays a refusal even when the phone loses its type.
  assert.equal(errorWords(Object.assign(new Error('x'), { name: 'ApiError', status: 403 }), false), errorWords(new ApiError(403, 'x'), false));
});
