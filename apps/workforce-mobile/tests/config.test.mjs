import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app } from './bench.mjs';

const { resolveConfig, resolveOffline, configError } = await app('src/medicuria/config.ts');
const good = { server: 'https://hospital.test/', clientId: 'c', gatewayAudience: 'g', offlineAudience: 'o' };

test('one hospital address gives every other address', () => {
  const c = resolveConfig(good);
  assert.deepEqual([c.issuer, c.gatewayUrl, c.demo, configError(c)], ['https://hospital.test/oidc', 'https://hospital.test/api/mobile/v1', false, null]);
  assert.deepEqual(resolveOffline(good), { api: 'https://hospital.test/api/v1/offline', audience: 'o' });
});
test('a missing or unprotected address never starts a sign-in', () => {
  for (const server of [undefined, '', 'http://hospital.test', 'https://u:p@hospital.test', 'https://hospital.test/other']) assert.equal(configError(resolveConfig({ ...good, server })), 'A1');
});
test('no hospital address, demo switch or test name is fixed in the build files', () => {
  for (const f of ['eas.json', 'app.json', 'app.config.js', 'src/medicuria/config.ts']) assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, ''), /medicuria\.com|saintpadrepio|synthetic|DEMO": ?"1/i, f);
});
