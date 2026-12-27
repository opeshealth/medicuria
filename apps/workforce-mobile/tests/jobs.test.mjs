/** Each job gets its own desk, rights and menu. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from './bench.mjs';

const { jobOf, jobInToken, desksOf, jobTitle } = await app('src/medicuria/jobs.ts');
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
test('a job that works at another job\u2019s desk is called by its own name there', () => {
  assert.equal(jobTitle('jobwardmanager', 'ward_nurse'), 'Ward manager|Responsable de service');
  assert.equal(jobTitle('jobwardmanager2', 'ward_nurse'), 'Ward manager|Responsable de service');
  assert.equal(jobTitle('jobmedicaldirector', 'director'), 'Medical director|Directeur médical');
  assert.equal(jobTitle('jobradiologist', 'sonographer'), null);
  assert.equal(jobTitle(null, 'doctor'), null);
});
test('the ward manager can give a waiting patient a bed; the ward nurse, who may not assign beds, is not offered it', async () => {
  const { SCREENS } = await app('src/drawn/wire/doctor.ts');
  // The patient, the bed, and since 27 December 2026 the isolation, which may stay empty.
  assert.deepEqual(SCREENS['ward_nurse:w-inpatients'].actions['Give a bed|Donner un lit'].fields.map((f) => [f.l.split('|')[0], !!f.req]), [['Patient', true], ['Bed', true], ['Isolation for the patient', false]]);
  assert.ok(raw.jobwardmanager.rights.includes('bed:assign') && !raw.jobnurse.rights.includes('bed:assign'));
});
