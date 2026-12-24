/** Actions that touch a month of pay or a real person, never tried on the demonstration: body, rights, retry and refusals as the services answer them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/office.ts');
const { SCREENS: SHARED } = await app('src/drawn/wire/shared.ts');
const { checkFields, refusalWords } = await app('src/drawn/wire/util.ts');
const row = (raw) => ({ id: raw.id ?? 'x', title: 'Test Person', raw });
const send = (w, values, r, lang = 'en') => w.submit({ values, row: r, key: KEY, ctx: ctx('payroll', lang) });
const button = (id, part, label) => { const w = (SCREENS[id] ?? SHARED[id])[part]; return w[Object.keys(w).find((k) => k.split('|')[0] === label)]; };
const RUN = { id: 'r1', version: 3, periodId: 'p1', status: 'CALCULATED' }, DUE = '2020-01-01|2020-01-01';
const STALE = [409, 'stale_version', /Someone changed/], DENIED = [403, 'permission_denied', /permission/];
const SELF = (code) => [403, code, /[Aa]nother authorised person/];

/** [line, page, part, button, values, record, path, body, rights, refusals] */
const CASES = [
  [64, 'px-slips', 'rowActions', 'Ask about this payslip', { 0: 'Why is\nit lower?' }, { id: 'l1', periodStart: '2020-01-01' }, 'hr/hr/pay-questions', { month: '2020-01-01', question: 'Why is it lower?' }, ['staff:self_profile'], [DENIED]],
  [495, 'hr:w-staff-records', 'rowActions', 'Record a certificate', { 0: 'c1', 1: 'N-1', 2: '01/01/2026', 3: '01/01/2028' }, { id: 's1', status: 'ACTIVE' }, 'hr/hr/credentials/c1/renew', { number: 'N-1', issuedOn: '2026-01-01', expiresOn: '2028-01-01' }, ['m24:staff_manage+m24:staff_read'], [[403, 'editor_must_be_independent', /own record/], [422, 'invalid_credential', /expiry date/], DENIED]],
  [522, 'w-dir-staff', 'rowActions', 'Record the filing', { 0: 'CNPS-77', 1: '' }, { id: 'd1', version: 1, what: 'declaration' }, 'hr/hr/declarations/d1/filing', { expectedVersion: 1, filed: true, receiptRef: 'CNPS-77' }, ['m24:payroll_approve'], [STALE, SELF('decider_must_be_independent')]],
  [528, 'w-dir-announce', 'actions', 'Name an acting director', { 0: 'u2', 1: '01/01/2027', 2: '05/01/2027', 3: '' }, null, 'operations/operations/governance/delegations', { commandId: KEY, delegateId: 'u2', startsOn: '2027-01-01', endsOn: '2027-01-05' }, ['gov:actions_manage'], [[403, 'self_delegation_refused', /name yourself/], [403, 'invalid_period', /two dates/], DENIED]],
  [529, 'w-dir-announce', 'rowActions', 'End it now', {}, { delegationId: 'g1', version: 1, state: 'ACTIVE' }, 'operations/operations/governance/delegations/g1/end', { commandId: KEY, expectedVersion: 1 }, ['gov:actions_manage'], [STALE]],
  [531, 'w-dir-account', 'rowActions', 'Confirm', {}, { id: 'e1', state: 'WAITING' }, 'operations/operations/governance/account-entries/e1/confirm', { commandId: KEY }, ['gov:budget_manage'], [SELF('self_approval_refused'), [403, 'invalid_state', /already been decided/]]],
  [532, 'w-facility-setup', 'rowActions', 'Change setting', { 0: '900', 1: 'Slow\nnetwork' }, { key: 'latency_warn_ms', version: 0, min: 1, max: 60000 }, 'reliability/reliability/facility-settings/latency_warn_ms', { value: 900, expectedVersion: 0, reason: 'Slow network' }, ['m40:policy_manage'], [STALE, [422, 'setting_order_invalid', /below the critical/], [422, 'invalid_setting_value', /outside/]]],
  [542, 'w-monthly-run', 'rowActions', 'Add an adjustment', { 0: 's1', 1: '-5000', 2: 'Absence' }, RUN, 'hr/hr/adjustments', { periodId: 'p1', staffId: 's1', kind: 'DEDUCTION', amount: '5000', reason: 'Absence' }, ['m24:payroll_prepare'], [[409, 'period_locked', /month is closed/], DENIED]],
  [543, 'w-monthly-run', 'rowActions', 'Send for approval', { 0: 'Yes' }, RUN, 'hr/hr/runs/r1/submit', { expectedVersion: 3 }, ['m24:payroll_prepare'], [STALE, DENIED]],
  [544, 'w-bank-files', 'rowActions', 'Prepare file', { 0: 'Yes' }, { ...RUN, status: 'APPROVED' }, 'hr/hr/runs/r1/payments', { expectedVersion: 3 }, ['m24:payment_instruct'], [[409, 'payment_exists', /already prepared/], [409, 'own_pay_waiting', /Another person must approve/], [409, 'contract_missing', /no approved bank/, ['NO_ACCOUNT:S-1']]]],
  [550, 'w-pay-structures', 'actions', 'Propose a grade', { 0: 'a3', 1: 'Nurse', 2: 'Infirmier', 3: '150 000', 4: '', 5: '' }, null, 'hr/hr/pay-grades', { code: 'A3', nameEn: 'Nurse', nameFr: 'Infirmier', baseAmount: '150000', stepAmount: '0' }, ['m24:payroll_prepare'], [[409, 'duplicate_record', /already recorded/]]],
  [551, 'w-pay-declare', 'actions', 'New declaration', { 0: 'Taxes', 1: `r1|${DUE.slice(0, 10)}|XAF` }, null, 'hr/hr/declarations', { kind: 'TAX', month: '2020-01-01', currency: 'XAF', runId: 'r1' }, ['m24:payroll_prepare'], [[409, 'duplicate_record', /already recorded/]]],
  [553, 'w-pay-final', 'actions', 'Answer a pay question', { 0: 'q1:1', 1: 'Two days unpaid.' }, null, 'hr/hr/pay-questions/q1/answer', { expectedVersion: 1, answer: 'Two days unpaid.' }, ['m24:payroll_prepare'], [SELF('decider_must_be_independent'), [422, 'invalid_answer', /2 to 2,000/]]],
  [554, 'w-pay-final', 'rowActions', 'Answer', { 0: 'Two days unpaid.' }, { id: 'q1', version: 1, what: 'question' }, 'hr/hr/pay-questions/q1/answer', { expectedVersion: 1, answer: 'Two days unpaid.' }, ['m24:payroll_prepare'], [STALE]],
];
for (const [line, id, part, label, values, raw, path, body, needs, refusals] of CASES) test(`${line} ${label}: sent, sent again with the same key, refused in words`, async () => {
  const w = button(id, part, label), r = raw && row(raw);
  assert.ok(w?.submit, 'the button works');
  if (line !== 64) assert.deepEqual(w.needs, needs);
  if (w.when) assert.equal(w.when(r), true);
  assert.deepEqual(w.check?.(values, ctx('payroll'), r) ?? [], []);
  const calls = hospital({ [`POST ${path}`]: { id: 'n', version: 2 } });
  assert.equal((await send(w, values, r)).kind, 'sent'); await send(w, values, r);
  const posts = calls.filter((c) => c.method === 'POST');
  assert.equal(posts.length, 2);
  for (const c of posts) { assert.equal(c.path, path); assert.deepEqual(c.body, body); assert.equal(c.key, KEY); }
  for (const [status, error, words, details = []] of refusals) {
    hospital({ [`POST ${path}`]: [status, { error, details }] });
    const e = await send(w, values, r).then(() => null, (x) => x);
    assert.ok(e, error);
    assert.match(refusalWords(e.status, e.message, false), words, error);
    const f = await send(w, values, r, 'fr').then(() => null, (x) => x);
    assert.doesNotMatch(refusalWords(f.status, f.message, true), /_|Request failed/);
  }
});
test('523 Mark as checked: only where the hospital uses a separate check; same body on a retry', async () => {
  const w = button('w-dir-staff', 'rowActions', 'Mark as checked'), r = row({ ...RUN, what: 'run', status: 'SUBMITTED' });
  assert.deepEqual(w.needs, ['m24:payroll_approve']);
  const calls = hospital({ 'GET hr/hr/runs/r1': { id: 'r1', approvalSteps: 3 }, 'POST hr/hr/runs/r1/check': { id: 'r1', version: 4 } });
  await send(w, { 0: 'Yes' }, r); await send(w, { 0: 'Yes' }, r);
  assert.deepEqual(calls.filter((c) => c.method === 'POST').map((c) => [c.body, c.key]), [[{ expectedVersion: 3 }, KEY], [{ expectedVersion: 3 }, KEY]]);
  hospital({ 'GET hr/hr/runs/r1': { id: 'r1', approvalSteps: 3 }, 'POST hr/hr/runs/r1/check': [403, { error: 'reviewer_must_be_independent' }] });
  await assert.rejects(send(w, { 0: 'Yes' }, r), /prepared or recorded this yourself/);
  hospital({ 'GET hr/hr/runs/r1': { id: 'r1', approvalSteps: 2 } });
  await assert.rejects(w.submit({ values: { 0: 'Yes' }, row: r, key: KEY.replace('3b', '4c'), ctx: ctx('director') }), /does not use a separate check/);
});
test('a director without a staff record can approve a pay run by saying whether it pays them', async () => {
  const w = button('w-dir-staff', 'rowActions', 'Approve or refuse'), r = row({ ...RUN, what: 'run' });
  hospital({ 'GET hr/hr/runs/r1': { id: 'r1', ownPayUnknown: true } });
  const asked = { ...(await w.initial(ctx('director'), r)), 0: 'Approve' };
  assert.deepEqual(checkFields(w.fields, asked).missing, [2]);
  assert.equal(w.check({ ...asked, 2: 'Yes' }).length, 1);
  assert.deepEqual(w.check({ ...asked, 2: 'No' }), []);
  const calls = hospital({ 'POST hr/hr/runs/r1/decision': { id: 'r1' } });
  await send(w, { 0: 'Approve', 1: '', 2: 'No', 3: '' }, r); await send(w, { 0: 'Approve', 1: '', 2: '', 3: '' }, r);
  assert.deepEqual(calls.map((c) => c.body), [{ expectedVersion: 3, approve: true, notPaidHere: true }, { expectedVersion: 3, approve: true }]);
  hospital({ 'GET hr/hr/runs/r1': { id: 'r1', ownPayUnknown: false } });
  assert.deepEqual(checkFields(w.fields, { ...(await w.initial(ctx('director'), r)), 0: 'Approve' }).missing, []);
  hospital({ 'POST hr/hr/runs/r1/decision': [409, { error: 'own_pay_unknown', details: [] }] });
  await assert.rejects(send(w, { 0: 'Approve', 1: '', 2: '', 3: '' }, r), /say whether your own pay is in it/);
});
test('544 people left out of the payment list are named', async () => {
  hospital({ 'POST hr/hr/runs/r1/payments': { created: 1, missingAccounts: ['NO_ACCOUNT:S-1', 'ATTENDANCE_OVERLAP:S-2'], heldPayWaiting: true } });
  const { message } = await send(button('w-bank-files', 'rowActions', 'Prepare file'), { 0: 'Yes' }, row(RUN));
  const [en, fr] = message.split('|');
  assert.equal(message.split('|').length, 2);
  assert.match(en, /no approved pay account: S-1\..*twice: S-2\..*another approval/); assert.match(fr, /S-1.*S-2/);
});
test('the answer of the payroll office shows on my payslip; a colleague’s question never does', async () => {
  const slip = { id: 'l1', periodStart: '2020-01-01', periodEnd: '2020-01-31', currency: 'XAF', gross: 1, totalDeductions: 0, net: 1, breakdown: [] };
  const mine = { linked: true, staff: { staffNumber: 'S-1', givenName: 'A', familyName: 'B' }, items: [slip] }, q = (staffNumber, question, answer) => ({ staffNumber, payMonth: '2020-01-01', question, answer });
  const facts = async () => JSON.stringify((await SHARED['px-slips'].list.load(ctx('payroll')))[0].facts);
  hospital({ 'GET hr/hr/me/payslips': mine, 'GET hr/hr/pay-questions': { items: [q('S-1', 'Why?', 'Two days.'), q('S-9', 'Secret', null)] } });
  assert.match(await facts(), /Why\?.*Two days\./); assert.doesNotMatch(await facts(), /Secret/);
  hospital({ 'GET hr/hr/me/payslips': mine });
  assert.doesNotMatch(await facts(), /question/);
});
test('531 a refused entry of the director’s account is not listed as confirmed', async () => {
  hospital({ 'GET operations/operations/governance/account-entries': { items: [{ entryId: 'e1', state: 'REFUSED', note: 'x', amountMinor: 1, currency: 'XAF' }] }, 'GET hr/hr/staff-directory': { items: [] } });
  const [e] = await SCREENS['w-dir-account'].list.load(ctx('director'));
  assert.equal(e.status.label, 'Refused|Refusée'); assert.deepEqual(e.tags, []);
});
