/** Human resources (M24) switched off at the hospital: the phone offers nothing that would only be refused, says it plainly, and keeps the person's own profile and leave. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app } from './bench.mjs';

const off = await app('src/medicuria/modulesOff.ts');
const { heldBy } = await app('src/medicuria/permissions.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const { SCREENS, wireOf } = await app('src/drawn/wire/index.ts');
const { pageAllowed, switchedOff } = await app('src/drawn/access.ts');
const { sideMenu } = await app('src/drawn/menu.ts');
const { routesFor } = await app('src/drawn/links.ts');
const { staffMenu } = await app('src/shell/routes.ts');
const { refusalWords } = await app('src/drawn/wire/util.ts');
const { asStaffRole } = await app('src/shell/session.ts');
const { desksOf } = await app('src/medicuria/jobs.ts');
const JOBS = JSON.parse(readFileSync(new URL('../src/medicuria/jobRights.generated.json', import.meta.url), 'utf8'));

const PEOPLE = Object.entries(JOBS).flatMap(([job, j]) => (j.desk ? desksOf(job).map((desk) => ({ job, desk, role: asStaffRole(desk) })) : []));
const entries = (p) => { const m = sideMenu({ ...p, held: heldBy(p) }); return [m.home, ...m.main, ...m.mine, ...m.more.flatMap((s) => s.entries), ...m.foot]; };
const switched = (list, run) => { off.modulesOffSaid(list); try { run(); } finally { off.modulesOffSaid('none'); } };

test('no menu entry of any job needs a right of human resources, and the gate pages are gone', () => {
  switched('M24', () => {
    for (const p of PEOPLE) {
      assert.ok(!heldBy(p).some((r) => r.startsWith('m24:')), `${p.job}: a right stays`);
      for (const e of entries(p)) {
        const needs = wireOf(p.desk, e.key)?.needs;
        assert.ok(!needs?.length || needs.some((n) => !n.split('+').some((r) => r.startsWith('m24:'))), `${p.job}: ${e.key} is still offered`);
        assert.ok(!['r20-gate', 'w-gate-code'].includes(e.key), `${p.job}: ${e.key}`);
      }
    }
  });
});
test('one\'s own profile and leave stay in the menu of everybody who had them', () => {
  const own = (p) => entries(p).filter((e) => /leave|profile/.test(e.key + (e.href ?? '')) && !wireOf(p.desk, e.key)?.needs?.some((n) => n.includes('m24:'))).map((e) => e.key).sort();
  for (const p of PEOPLE) {
    const before = own(p);
    switched('M24', () => assert.deepEqual(own(p), before, p.job));
  }
  assert.ok(PEOPLE.some((p) => own(p).length), 'somebody has them');
  switched('M24', () => assert.ok(staffMenu(PEOPLE[0].role, heldBy(PEOPLE[0])).some((i) => i.href.includes('my-leave'))));
});
test('the roster and gate pages of the older app are not offered, and come back with the module', () => {
  const p = PEOPLE[0], to = ['/(staff)/timetable', '/(staff)/shifts'];
  assert.deepEqual(to.map(routesFor(p.role, heldBy(p))), [true, true]);
  switched('M24', () => assert.deepEqual(to.map(routesFor(p.role, heldBy(p))), [false, false]));
  assert.deepEqual(to.map(routesFor(p.role, heldBy(p))), [true, true]);
});
test('a page that is opened all the same says "not switched on", not "not your job"', () => {
  const [desk, id] = Object.keys(SCREENS).map((k) => k.split(/[:/]/)).find(([d, s]) => s && SPEC.desks[d] && wireOf(d, s)?.needs?.every((n) => n.startsWith('m24:'))) ?? [];
  assert.ok(id, 'a page of human resources');
  assert.equal(switchedOff(desk, id), false);
  switched('M24', () => { assert.equal(switchedOff(desk, id), true); assert.equal(pageAllowed(desk, id, off.withoutOff(wireOf(desk, id).needs)), false); });
});
test('a refusal while it is off names the module and what stays open, in both languages', () => {
  assert.equal(refusalWords(403, off.HR_OFF.fr, false), off.HR_OFF.en);
  assert.equal(refusalWords(403, off.HR_OFF.en, true), off.HR_OFF.fr);
  assert.doesNotMatch(refusalWords(403, 'x', false) ?? '', /Human resources/);
});
