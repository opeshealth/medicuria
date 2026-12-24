/** The hospital's address, the build file and the version number. */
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
test('one version number everywhere, and updates over the air only reach phones with that same version', async () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
  const { expo } = read('app.json');
  const lock = read('package-lock.json');
  assert.deepEqual([read('package.json').version, lock.version, lock.packages[''].version], [expo.version, expo.version, expo.version]);
  assert.equal(expo.runtimeVersion.policy, 'appVersion');
  const { createRequire } = await import('node:module');
  const make = createRequire(import.meta.url)('../app.config.js');
  const before = process.env.APP_OUTSIDE_UPDATES;
  try {
    process.env.APP_OUTSIDE_UPDATES = '1';
    assert.equal(make({ config: expo }).updates.url, expo.updates.url);
    delete process.env.APP_OUTSIDE_UPDATES;
    assert.equal(make({ config: expo }).updates.enabled, false);
  } finally { if (before === undefined) delete process.env.APP_OUTSIDE_UPDATES; else process.env.APP_OUTSIDE_UPDATES = before; }
});
