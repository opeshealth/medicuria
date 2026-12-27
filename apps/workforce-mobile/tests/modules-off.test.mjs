/** The phone follows the modules the hospital switched off, as the gateway says them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app } from './bench.mjs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const { modulesOffSaid, rightIsOff } = await app('src/medicuria/modulesOff.ts');
const { heldBy } = await app('src/medicuria/permissions.ts');
const { sideMenu } = await app('src/drawn/menu.ts');
const { pageShown } = await app('src/drawn/access.ts');
const who = (desk, role) => ({ desk, role, job: null, held: heldBy({ desk, role, job: null }) });
const RECEPTION = () => ({ desk: 'reception', role: null, job: 'jobreceptionist', held: heldBy({ desk: 'reception', role: null, job: 'jobreceptionist' }) });
const keys = (m) => [m.home, ...m.main, ...m.mine, ...m.more.flatMap((s) => s.entries), ...m.foot].map((e) => e.key);
const off = (header, f) => { modulesOffSaid(header); try { return f(); } finally { modulesOffSaid('none'); } };

test('the list of rights is the one of the sign-in service', () => {
  const issuer = json('../../../services/staff-signin/src/main/resources/module-permissions.json'), own = json('../src/medicuria/moduleRights.json');
  assert.deepEqual(own.modules, issuer.modules.filter((m) => !m.alwaysOn).map((m) => [m.id, m.service, m.permissionPrefixes]));
  assert.deepEqual(own.stays, issuer.stays);
});
test('a right goes with its own module only', () => {
  off('M11,M08', () => {
    assert.equal(rightIsOff('lab:read'), true);
    assert.equal(rightIsOff('imaging:read'), false);
    assert.equal(rightIsOff('medication:order'), false); // the pharmacy knows it too, and is on
    assert.equal(rightIsOff('patient:search'), false);
  });
  off('M08,M13', () => { assert.equal(rightIsOff('medication:order'), true); assert.equal(rightIsOff('medication:administer'), false); });
  off('PROGRAMMES', () => assert.equal(rightIsOff('programmes:read'), true));
});
test('the menu loses the pages of a switched-off module, and gets them back', () => {
  const lab = () => pageShown('lab', 'w-worklist', who('lab', 'lab'));
  assert.equal(lab(), true);
  assert.equal(off('M11', lab), false);
  assert.equal(lab(), true);
  const before = keys(sideMenu(RECEPTION()));
  assert.ok(before.includes('w-appointments'));
  assert.ok(!off('M02', () => keys(sideMenu(RECEPTION()))).includes('w-appointments'));
});
test('an answer without the header hides nothing; sign-out, own settings and emergency always stay', () => {
  const doctor = () => keys(sideMenu(who('doctor', 'doctor')));
  const all = doctor();
  modulesOffSaid(null); modulesOffSaid('');
  assert.deepEqual(doctor(), all);
  const every = json('../src/medicuria/moduleRights.json').modules.map((m) => m[0]).join(',');
  const left = off(every, doctor);
  const kept = all.filter((k) => /^(home|settings|alerts|w-sign-out|w-change-pin|w-lock-now)$|emergency/.test(k));
  assert.ok(kept.some((k) => /emergency/.test(k)));
  for (const k of kept) assert.ok(left.includes(k), k);
  for (const r of ['triage:emergency-intake', 'm29:emergency_declare', 'clinical:emergency-patient-access']) assert.equal(off(every, () => rightIsOff(r)), false, r);
});
test('a paused form still opens when its part is switched off', () => {
  const page = readFileSync(new URL('../app/(staff)/desk/form.tsx', import.meta.url), 'utf8');
  assert.match(page, /if \(!\(kept && isOff\) && \(!pageAllowed\(/);
});
