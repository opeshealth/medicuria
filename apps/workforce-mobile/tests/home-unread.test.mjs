/** A home page never says "nothing urgent" about a list it could not read. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { app, ctx } from './bench.mjs';

const { HOME } = await app('src/drawn/wire/index.ts');
const { FAILED, NONE_ALLOWED, unread } = await app('src/drawn/wire/unread.ts');
const { ApiError } = await app('src/api/client.ts');

test('a refused list is left out, a failed one is said, and a home with nothing allowed says so', () => {
  const no = new ApiError(403, 'no'), down = new ApiError(503, 'down');
  assert.deepEqual(unread([], 3), []);
  assert.deepEqual(unread([no], 3), []);
  assert.deepEqual(unread([new ApiError(404, 'not offered')], 3), []);
  assert.deepEqual(unread([no, down], 3), [FAILED]);
  assert.deepEqual(unread([no, no, no], 3), [NONE_ALLOWED]);
  assert.deepEqual(unread([new Error('no network')], 3), [FAILED]);
});
/** A failure of these hides nothing: they only take finished cases off a list, add a name or a currency, or narrow what a decider sees. */
const HIDES_NOTHING = /registers\/outcome$|M19\/billing\/me$|emergency\/board$/;
async function homeWith(desk, broken) {
  const seen = new Set();
  globalThis.fetch = async (url) => {
    const at = String(url).split('?')[0], down = at === broken; seen.add(at);
    return new Response(JSON.stringify(down ? { error: 'down' } : { items: [], total: 0 }), { status: down ? 503 : 200, headers: { 'content-type': 'application/json' } });
  };
  const out = await HOME[desk](ctx(desk)).then((lines) => ({ lines }), (error) => ({ error }));
  return { ...out, seen };
}
test('every desk: when any one list is down, the home does not come back empty', async () => {
  const real = globalThis.fetch, silent = []; let tried = 0;
  try {
    for (const desk of Object.keys(HOME)) for (const at of (await homeWith(desk, '')).seen) {
      if (HIDES_NOTHING.test(at)) continue;
      const r = await homeWith(desk, at);
      if (r.seen.has(at)) { tried++; if (!r.error && !r.lines.length) silent.push(`${desk} ${at}`); }
    }
  } finally { globalThis.fetch = real; }
  assert.ok(tried > 60, String(tried)); assert.deepEqual(silent, []);
});
test('human resources: when the number of days cannot be read, the pages of certificates and contracts say so; a job that may not read it sees no notice', async () => {
  const { SCREENS } = await app('src/drawn/wire/index.ts'), real = globalThis.fetch;
  const cert = { id: 'c1', staffId: 's1', kind: 'LICENCE', title: 'Licence', expiresOn: '2027-01-15', givenName: 'A', familyName: 'B' };
  const answer = (status) => { globalThis.fetch = async (url) => {
    const at = String(url).split('?')[0], settings = at.endsWith('/hr/facility-settings');
    return new Response(JSON.stringify(settings ? { error: 'x' } : { items: at.endsWith('/hr/credentials') ? [cert] : [], total: 0 }), { status: settings ? status : 200, headers: { 'content-type': 'application/json' } });
  }; };
  try {
    for (const [status, notices] of [[503, 1], [403, 0]]) {
      answer(status);
      for (const page of ['w-expiring-certificates', 'w-hr-contracts']) assert.equal((await SCREENS[page].list.load(ctx('hr'))).filter((r) => r.notice).length, notices, `${page} ${status}`);
      const lines = await HOME.hr(ctx('hr'));
      assert.deepEqual([lines.filter((l) => l === FAILED).length, lines.find((l) => l.screen === 'w-expiring-certificates')?.count], [notices, 1], String(status));
    }
  } finally { globalThis.fetch = real; }
});
