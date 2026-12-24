/** Reading patients' names when a list is refused. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, hospital } from './bench.mjs';

test('a hospital that refuses a list of names is asked person by person; one hidden person hides nobody else', async () => {
  const { mx } = await app('src/medicuria/gateway.ts');
  hospital({});
  const asked = [];
  globalThis.fetch = async (url) => {
    const ids = decodeURIComponent(new URL(url).search.slice(5)).split(',');
    asked.push(ids.length);
    const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (ids.length > 1) return answer(400, { error: 'invalid_request' });
    if (ids[0] === 'b') return answer(404, { error: 'not_found' });
    return answer(200, { items: [{ patientId: ids[0], legalName: `Patient ${ids[0]}` }] });
  };
  const got = await mx.get('clinical', 'clinical/patients/names?ids=a,b,c');
  assert.deepEqual(got.items.map((i) => i.patientId).sort(), ['a', 'c']);
  await mx.get('clinical', 'clinical/patients/names?ids=a,c');
  assert.deepEqual(asked, [3, 1, 1, 1, 1, 1]);
});
