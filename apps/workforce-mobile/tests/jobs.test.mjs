import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from './bench.mjs';

const { jobOf, jobInToken, desksOf } = await app('src/medicuria/jobs.ts');
const { heldBy, P } = await app('src/medicuria/permissions.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const raw = (await app('src/medicuria/jobRights.generated.json', { json: true }).catch(() => null)) ?? JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../src/medicuria/jobRights.generated.json', import.meta.url), 'utf8'));
const token = (body) => `x.${Buffer.from(JSON.stringify(body)).toString('base64url')}.y`;

test('the sign-in names the job: nobody chooses it', () => {
  assert.equal(jobInToken(token({ medicuria_persona: 'jobnurse', name: 'Éléonore' })), 'jobnurse');
  assert.equal(jobInToken(token({ sub: 'x' })), null);
  assert.equal(jobInToken('not a token'), null);
  assert.equal(jobOf('constructor'), null);
});
test('every job has a drawn desk or a working page', () => {
  for (const [k, j] of Object.entries(raw)) {
    assert.ok(j.home || SPEC.desks[j.desk], k);
    for (const d of j.also ?? []) assert.ok(SPEC.desks[d], `${k} ${d}`);
    assert.ok(j.rights.length, k);
  }
  assert.deepEqual(desksOf('jobradiologist'), ['radiologist', 'sonographer']);
});
test('the rights are those of the job, whatever the desk usually has', () => {
  const desk = { role: 'pharmacist', desk: 'pharmacist' };
  const tech = heldBy({ ...desk, job: 'jobpharmacytechnician' }), chief = heldBy({ ...desk, job: 'jobpharmacist' });
  assert.deepEqual(tech, raw.jobpharmacytechnician.rights);
  assert.notDeepEqual(tech, chief);
  assert.ok(!heldBy({ role: 'cashier', desk: 'cashier', job: 'jobcashier' }).includes(P.triageRead));
});
test('the list of rights names no person', () => {
  assert.doesNotMatch(JSON.stringify(raw), /[0-9a-f]{8}-[0-9a-f]{4}-/);
});

test('the menu of a job holds the screens of its own desks, not of every desk whose records it may read', async () => {
  const { roleItems } = await app('src/shell/routes.ts');
  const { setStaffSession } = await app('src/shell/session.ts');
  const keys = (job) => { const j = jobOf(job); setStaffSession(j.desk, null, 'p', job); return roleItems(j.desk, j.rights).map((i) => i.key); };
  const nurse = keys('jobnurse');
  for (const other of ['lab', 'imaging', 'stores', 'admin-staff', 'verify-id']) assert.ok(!nurse.includes(other), other);
  assert.ok(nurse.includes('mar-worklist') && nurse.includes('wards'));
  setStaffSession('biomedical', null, 'p', 'jobbiomedicalandfacilitiestechnician');
  assert.ok(roleItems(null, jobOf('jobbiomedicalandfacilitiestechnician').rights).some((i) => i.key === 'maintenance'));
});
