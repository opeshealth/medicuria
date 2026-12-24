/** Laboratory, imaging and blood bank buttons that did nothing: each one now works, or says in true words what to do instead. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { app, ctx, hospital } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/lab.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const { buttonsOf } = await app('src/drawn/buttons.ts');
const { shownButtons } = await app('src/drawn/access.ts');
const { pageAllowed } = await app('src/drawn/access.ts');
const P1 = '11111111-1111-4111-8111-111111111111', O1 = '22222222-2222-4222-8222-222222222222', D1 = '66666666-6666-4666-8666-666666666666';
const names = { 'GET clinical/clinical/patients/names': { items: [{ patientId: P1, legalName: 'Test Patient' }] } };
const target = (desk, page, of, key) => buttonsOf(desk, page, SPEC.screens[`${desk}:${page}`], of).find((b) => b.key === key)?.target;
const keys = (desk, page, of, held, row) => shownButtons(desk, page, SPEC.screens[`${desk}:${page}`], of, { desk, role: null, held }, row).map((b) => b.key);

test('a donor with a telephone number is called from the donor’s line, and nobody else is', () => {
  const call = SCREENS['w-donors-and-units'].rowActions['Call a donor'], donor = (telephone) => ({ id: D1, title: 'Test Donor', raw: { donorId: D1, status: 'REGISTERED', telephone } });
  assert.equal(call.href(donor('+237 (6) 00-00 00 00'), ctx('bloodbank')), 'tel:+237600000000');
  assert.deepEqual([donor('+237 600 00 00 00'), donor(null), donor('(-) (-)'), { id: 'u', title: 'Unit', raw: { unitId: 'u', state: 'AVAILABLE' } }].map(call.when), [true, false, false, false]);
  assert.ok(keys('bloodbank', 'w-donors-and-units', 'record', ['m15:read'], donor('600000000')).includes('Call a donor'));
  assert.ok(!keys('bloodbank', 'w-donors-and-units', 'record', ['m15:read'], donor(null)).includes('Call a donor'));
});

test('a shift swap asked from the team page opens the person’s own shifts, where it is sent', () => {
  const swap = SCREENS['w-team-tasks'].rowActions['Ask to swap a shift'], row = { id: 't', title: 'Task', raw: {} };
  assert.equal(swap.href(row, ctx('lab')), '/(staff)/desk/w-my-shifts');
  assert.ok(SPEC.screens['lab:w-my-shifts'].rowButtons.some((b) => b.label.startsWith('Ask to swap')));
  assert.ok(pageAllowed('lab', 'w-my-shifts', ['staff:self_profile']));
  assert.ok(keys('lab', 'w-team-tasks', 'record', ['lab:read', 'staff:self_profile'], row).includes('Ask to swap a shift'));
  assert.ok(!keys('lab', 'w-team-tasks', 'record', ['lab:read'], row).includes('Ask to swap a shift'));
});

const version = (o) => ({ versionId: 'v1', versionNo: 1, kind: 'ORIGINAL', status: 'DRAFT', findings: 'Liver normal', impression: 'No lesion', criticalFinding: false, authorId: null, rowVersion: 1, ...o });
const detail = (reports) => ({ requestId: O1, patientId: P1, accessionNumber: 'IMG-1', procedureDisplay: 'Abdominal ultrasound', indication: 'Pain', acquisition: { performedAt: '2026-12-20T09:00:00Z' }, reports });
const draft = () => SCREENS['w-so-report'].rowActions['Report draft|Brouillon du compte rendu'];
const line = (reportStatus) => ({ id: O1, title: 'Test Patient', raw: { requestId: O1, patientId: P1, reportStatus } });

test('a report draft is printed with its text, and says first that it is not verified', async () => {
  hospital({ ...names, [`GET clinical/imaging/requests/${O1}`]: detail([version({ versionId: 'v0', status: 'RETURNED', findings: 'Old text' }), version({ versionNo: 2 })]) });
  for (const [lang, first] of [['en', /^DRAFT, NOT VERIFIED/], ['fr', /^BROUILLON NON VALIDÉ/]]) {
    const d = await draft().load(ctx('sonographer', lang), line('DRAFT'));
    assert.match(d.text[0], first); assert.equal(d.number, 'IMG-1');
    assert.deepEqual(d.lines.map((l) => l[1]), ['Liver normal', 'No lesion']);
    assert.ok(d.facts.some((f) => f[1] === 'Test Patient'));
  }
});
test('a verified report is never printed as a draft', async () => {
  assert.deepEqual(['DRAFT', 'RETURNED', 'SUBMITTED', 'VERIFIED', null].map((x) => draft().when(line(x))), [true, true, true, false, false]);
  // Verified on another screen after this list was read.
  hospital({ ...names, [`GET clinical/imaging/requests/${O1}`]: detail([version({ status: 'VERIFIED' })]) });
  const d = await draft().load(ctx('sonographer'), line('SUBMITTED'));
  assert.deepEqual(d.lines, []); assert.match(d.text[0], /Ultrasound report/); assert.ok(!JSON.stringify(d).includes('Liver normal'));
});
test('the draft is offered only to who writes or verifies reports', () => {
  for (const [held, yes] of [[['imaging:read', 'imaging:report'], true], [['imaging:read', 'imaging:verify'], true], [['imaging:read'], false]]) assert.equal(keys('sonographer', 'w-so-report', 'record', held, line('DRAFT')).includes('Report draft'), yes);
});

test('what cannot be done here says so in both languages and names the way that exists', () => {
  const want = [
    ['radiologist', 'w-results-release', 'page', 'Send to cashier', /bill/], ['radiologist', 'w-results-release', 'page', 'Ask for a price change', /finance/], ['radiologist', 'w-results-release', 'page', 'Print tariff list', /cashier/],
    ['radiologist', 'w-scanning', 'page', 'Attach images', /hospital computer/], ['sonographer', 'w-scanning-queue', 'page', 'Record probe cleaning', /paper register/], ['sonographer', 'w-scanning-queue', 'page', 'Print cleaning log', /paper register/],
    ['sonographer', 'w-so-report', 'page', 'Print report draft', /Report draft/],
    ...[['lab', 'collect'], ['lab', 'w-grouping-and-crossmatch'], ['radiologist', 'w-reporting-queue'], ['radiologist', 'w-verification-queue'], ['radiologist', 'w-screening-review'], ['radiologist', 'w-schedule'], ['radiologist', 'w-radiation-dose-log'], ['sonographer', 'w-arrival-queue'], ['sonographer', 'w-scanning-queue'], ['sonographer', 'w-schedule']]
      .map(([d, p]) => [d, p, 'record', 'Open full profile', /does not open/]),
  ];
  for (const [desk, page, of, key, says] of want) {
    const t = target(desk, page, of, key), at = `${desk} ${page} ${key}`;
    assert.equal(t?.kind, 'missing', at); assert.match(t.why.split('|')[0], says, at); assert.equal(t.why.split('|').length, 2, at);
    assert.doesNotMatch(t.why.split('|')[0], /service|server|gateway|M\d\d/i, at);
  }
});
