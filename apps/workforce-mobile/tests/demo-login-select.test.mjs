/** The list of prepared jobs, and that it is empty when switched off. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app } from './bench.mjs';
import { execFileSync } from 'node:child_process';

const { DRAWN_SIGN_IN_GROUPS, SIGN_IN_ROLES } = await import('../../web/lib/demo-login.mjs');
const { DEMO_GROUPS, DEMO_JOBS, demoJob } = await app('src/medicuria/demoAccounts.ts');
const { asStaffRole } = await app('src/shell/session.ts');
const { MEDICURIA } = await app('src/medicuria/config.ts');
const { getDemo, demoStaffSignIn } = await app('src/demo/api.ts');
const catalog = (f) => readFileSync(new URL(`../../../deploy/synthetic/init/${f}`, import.meta.url), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => l.split('|')[0]);
const OLDER = ['doctor', 'nurse', 'ward_nurse', 'lab', 'radiologist', 'sonographer', 'pediatrician', 'obstetrician', 'pharmacist', 'cashier', 'security', 'admin'];
/** The three desks of the app that share the account of another job. */
const APP_ONLY = ['sonographer', 'pediatrician', 'obstetrician'];

test('every staff job of the web list is offered, in its groups and order, in both languages', () => {
  const web = DRAWN_SIGN_IN_GROUPS.map((g) => ({ en: g.en, fr: g.fr, jobs: g.roles.filter((r) => !r.portal).map((r) => [r.persona, r.en, r.fr]) })).filter((g) => g.jobs.length);
  assert.deepEqual(DEMO_GROUPS.map((g) => ({ en: g.en, fr: g.fr, jobs: g.jobs.filter((j) => !APP_ONLY.includes(j.role)).map((j) => [j.account, j.en, j.fr]) })), web);
});
test('every job has its own key, and every account exists on the training server', () => {
  assert.equal(new Set(DEMO_JOBS.map((j) => j.role)).size, DEMO_JOBS.length);
  const accounts = new Set([...catalog('job-accounts.catalog'), ...catalog('pilot-roles.catalog')]);
  for (const j of DEMO_JOBS) assert.ok(accounts.has(j.account), j.account);
});
test('never a patient', () => {
  const portal = new Set(SIGN_IN_ROLES.filter((r) => r.portal).map((r) => r.persona));
  for (const j of DEMO_JOBS) assert.ok(!portal.has(j.account) && !/patient/i.test(j.role + j.account), j.account);
});
test('the twelve older roles keep their account; any other job has no older role', () => {
  assert.deepEqual(OLDER.map((r) => demoJob(r)?.account), ['jobdoctor', 'jobtriagenurse', 'jobnurse', 'joblaboratoryscientist', 'jobradiologist', 'jobradiologist', 'jobspecialistdoctor', 'jobspecialistdoctor', 'jobpharmacist', 'jobcashier', 'jobgateattendant', 'jobitadministrator']);
  assert.deepEqual(DEMO_JOBS.filter((j) => asStaffRole(j.role)).map((j) => j.role).sort(), [...OLDER].sort());
});
test('no list and no sign-in when the demo switch is off', async () => {
  assert.equal(MEDICURIA.demo, false);
  assert.deepEqual(await getDemo(), { enabled: false, roles: [] });
  await assert.rejects(demoStaffSignIn('doctor'), /demo_unavailable/);
});
test('with the switch on every job is listed, and an unknown job is refused before any call', () => {
  // The switch is read once, when the app starts: a second process starts with it on.
  const code = `const { app } = await import(${JSON.stringify(new URL('./bench.mjs', import.meta.url).href)});
    const { getDemo, demoStaffSignIn } = await app('src/demo/api.ts');
    const refused = await demoStaffSignIn('patient').then(() => null, (e) => e.message);
    process.stdout.write(JSON.stringify({ ...(await getDemo()), refused }), () => process.exit(0));`;
  const d = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, EXPO_PUBLIC_MEDICURIA_DEMO: '1' }, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }));
  assert.equal(d.enabled, true);
  assert.deepEqual(d.roles.map((r) => r.role), DEMO_JOBS.map((j) => j.role));
  assert.equal(d.refused, 'demo_unavailable');
});
