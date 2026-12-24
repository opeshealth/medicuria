/** A paper button opens the page that prints it, "Open full profile" opens the patient of the line, and both only for a job that may. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital } from './bench.mjs';

const { SPEC, screenOf } = await app('src/drawn/spec.ts');
const { buttonsOf, isPaper } = await app('src/drawn/buttons.ts');
const { documentHtml } = await app('src/drawn/printHtml.ts');
const { qrSvg } = await app('src/drawn/qr.ts');
const { qrSvg: receptionQr } = await app('src/drawn/wire/reception/qr.ts');
const { readWristband } = await app('src/transfusion/api.ts');
const { shownButtons } = await app('src/drawn/access.ts');
const { isDoc, isForm, wireOf } = await app('src/drawn/wire/index.ts');
const { jobOf } = await app('src/medicuria/jobs.ts');
const { profileTabs } = await app('src/drawn/wire/shared/profile.ts');
const ID = '3b241101-e2bb-4255-8caf-4136c566a0f0';
const who = (job, desk) => ({ desk: desk ?? jobOf(job).desk, role: null, job, held: jobOf(job).rights });
const shown = (job, screen, of = 'page', row = null, desk) => { const w = who(job, desk); return shownButtons(w.desk, screen, screenOf(w.desk, screen), of, w, row); };
const to = (b, row = null, desk = 'x') => b.target.wire.href(row, ctx(desk));
const line = (raw) => ({ id: 'r1', title: 'Test Person', raw });

test('every paper that leads somewhere leads to a page of the desk that makes a paper, or that carries its name', () => {
  let led = 0;
  for (const [k, s] of Object.entries(SPEC.screens)) {
    const [desk, screen] = k.split(/:(.*)/);
    if (screen !== 'w-print-documents') continue;
    for (const b of buttonsOf(desk, screen, s, 'page')) {
      if (!b.places) continue;
      led++;
      for (const p of b.places) {
        const w = wireOf(desk, p.screen), papers = [...Object.values(w?.actions ?? {}), ...Object.values(w?.rowActions ?? {})].filter((x) => isDoc(x) || isForm(x));
        assert.ok(screenOf(desk, p.screen), `${k} ${b.key}`);
        assert.ok(b.drawn.doc === 'gp' || papers.length, `${k} ${b.key} -> ${p.screen} prints nothing`);
      }
    }
  }
  assert.ok(led > 60, `${led}`);
});

test('the cashier, the pharmacist and the laboratory reach their papers from Print documents', () => {
  const find = (job, name) => shown(job, 'w-print-documents').find((b) => b.key.startsWith(name));
  assert.equal(to(find('jobcashier', 'Payment receipt')), '/(staff)/desk/w-take-payment');
  assert.equal(to(find('jobpharmacist', 'Expiry list')), '/(staff)/desk/w-inventory');
  assert.equal(to(find('joblaboratoryscientist', 'Laboratory worklist')), '/(staff)/desk/w-worklist');
  // A paper no page prints is not offered.
  for (const job of ['jobcashier', 'jobpharmacist', 'joblaboratoryscientist']) for (const b of shown(job, 'w-print-documents')) assert.notEqual(b.target.kind, 'missing', b.key);
});

test('a paper is not offered to a job without the right to the page that prints it', () => {
  const w = { ...who('jobcashier'), held: ['staff:self_profile'] };
  assert.equal(shownButtons('cashier', 'w-print-documents', screenOf('cashier', 'w-print-documents'), 'page', w).some((b) => b.key.startsWith('Payment receipt')), false);
});

test('Open full profile opens the patient of the line, and needs the right and a patient', () => {
  const open = (raw, w = who('jobreceptionist')) => shownButtons('reception', 'w-patients', screenOf('reception', 'w-patients'), 'record', w, line(raw)).find((b) => b.key === 'Open full profile');
  assert.equal(to(open({ patientId: ID }), line({ patientId: ID })), `/(staff)/patient-profile/${ID}`);
  assert.equal(open({ patientId: null }), undefined, 'nobody named yet');
  assert.equal(open({ patientId: ID }, { ...who('jobreceptionist'), held: ['triage:intake'] }), undefined, 'no right to read patients');
  const doc = shown('jobreceptionist', 'w-patients', 'record', line({ patientId: ID })).find((b) => b.key === 'Open full profile');
  assert.ok(doc);
  const chart = buttonsOf('doctor', 'w-appointments', screenOf('doctor', 'w-appointments'), 'record', line({ patientRef: ID })).find((b) => b.key === 'Open full profile');
  assert.equal(to(chart, line({ patientRef: ID })), `/(staff)/chart/${ID}`);
  assert.deepEqual(chart.target.wire.needs, ['encounter.read']);
});

test('each job sees only the parts of the profile it may read', () => {
  const tabs = (job) => profileTabs(jobOf(job).desk, jobOf(job).rights).map((t) => t.key).join(' ');
  assert.equal(tabs('jobreceptionist'), 'overview identity appts cover');
  assert.equal(tabs('jobcashier'), 'overview billing');
  assert.equal(tabs('joblaboratoryscientist'), 'overview results');
  assert.equal(tabs('jobradiographer'), 'overview imaging');
  assert.deepEqual(profileTabs('kitchen', ['patient:read']), []);
  assert.deepEqual(profileTabs('reception', ['m32:read']), []);
});

const read = (key, desk) => profileTabs(desk, ['patient:read', 'patient:attribute-read', 'lab:read', 'imaging:read', 'm02:read_patient', 'service:scheduling', 'm19:read', 'm32:read', 'service:privacy']).find((t) => t.key === key).load(ctx(desk), ID);

test('a laboratory value nobody verified is not shown', async () => {
  hospital({
    [`GET clinical/clinical/lab/patients/${ID}/orders`]: { orders: [{ orderId: 'o1', status: 'RESULTED', testCodes: ['FBC'] }] },
    'GET clinical/clinical/lab/orders/o1/results': { results: [{ resultId: 'r', testCode: 'FBC', analyteCode: 'HB', valueNumeric: 4.1, status: 'PRELIMINARY' }] },
  });
  const { lines } = await read('results', 'lab');
  assert.equal(lines.length, 1); assert.equal(lines[0].status.label.split('|')[0], 'Waiting'); assert.ok(!JSON.stringify(lines).includes('4.1'));
});

test('the account is looked for past the first page, and a refusal is not "no account"', async () => {
  const D = 'GET operations/operations/M19/billing/worklists/patient-debt', other = (i) => ({ accountId: `a${i}`, patientRef: null, currency: 'XAF' });
  const calls = hospital({ [D]: (c) => ({ items: c.query.offset === '0' ? Array.from({ length: 200 }, (_, i) => other(i)) : [{ accountId: 'mine', patientRef: ID, currency: 'XAF', netPayableMinor: 12500, cleared: false }] }) });
  const found = await read('billing', 'cashier');
  assert.equal(calls.filter((c) => c.path.endsWith('patient-debt')).length, 2);
  assert.ok(found.facts.some(([l]) => l.startsWith('Balance to pay')));
  hospital({ [D]: [403, { error: 'permission_denied' }] });
  await assert.rejects(read('billing', 'cashier'));
});

test('contacts leave identity and card numbers out', async () => {
  hospital({ [`GET clinical/clinical/patients/${ID}/attributes`]: { items: [{ attributeId: '1', kind: 'CONTACT', code: 'PHONE', fields: { value: '600000000' } }, { attributeId: '2', kind: 'IDENTIFIER', code: 'INSURANCE_CARD', fields: { value: 'SECRET-1' } }] } });
  const p = await read('identity', 'reception');
  assert.equal(p.facts.length, 1); assert.ok(!JSON.stringify(p).includes('SECRET-1'));
});

const paper = (over) => ({ title: 'Paper', paper: 'A4', facts: [], head: [], lines: [], totals: [], text: [], signs: [], footer: '', ...over });
const house = { name: null, address: null, city: null, phone: null, email: null, sealUri: null };
test('a label prints on label paper in small type, in both spellings the drawing uses', () => {
  for (const p of ['Label', 'Label|Étiquette']) assert.match(documentHtml(paper({ paper: p }), house, 'en'), /size:100mm 75mm;margin:4mm[\s\S]*font-size:10px/);
  assert.match(documentHtml(paper(), house, 'en'), /size:A4;margin:15mm/);
});

test('a drawn paper is a paper whatever makes it, so it is never the next step of a line', () => {
  assert.equal(isPaper({ key: 'Cash count sheet', label: 'x', drawn: { label: 'x', doc: 'billetage' }, target: { kind: 'form', wire: {} } }), true);
  assert.equal(isPaper({ key: 'Cash up and close', label: 'x', drawn: { label: 'x', form: {} }, target: { kind: 'form', wire: {} } }), false);
  assert.equal(isPaper({ key: 'See the report', label: 'x', drawn: null, target: { kind: 'doc', wire: null } }), true);
});

test('a page that says why it opens no profile keeps it closed; the pharmacist keeps the paper of the pharmacy', () => {
  const kind = (desk, screen) => buttonsOf(desk, screen, screenOf(desk, screen), 'record').find((x) => x.key === 'Open full profile').target.kind;
  for (const [desk, screen] of [['cashier', 'invoice'], ['billing', 'w-patient-accounts'], ['insurance', 'w-cover-checks'], ['lab', 'collect']]) assert.equal(kind(desk, screen), 'missing', desk);
  assert.equal(kind('pharmacist', 'dispense'), 'doc');
  assert.equal(kind('radiologist', 'w-patients'), 'open');
});

test('a paper that asks a question first is found too, and the imaging report leads to the studies', () => {
  const at = (desk, screen, name) => ['page', 'record'].flatMap((of) => buttonsOf(desk, screen, screenOf(desk, screen), of)).find((b) => b.key.startsWith(name))?.places?.map((p) => p.screen) ?? [];
  assert.ok(at('reception', 'w-print-documents', 'Check-in poster').includes('w-check-in-points'));
  assert.ok(at('cashier', 'w-print-documents', 'Cash book').includes('w-my-shift'));
  assert.ok(at('billing', 'w-print-documents', 'Proforma estimate').includes('w-price-list'));
  assert.equal(at('radiologist', 'w-reports', 'Imaging report')[0], 'w-studies-and-images');
});

test('a paper may carry a code to scan, and the app reads the patient back from it', () => {
  const html = documentHtml(paper({ paper: 'Label', qr: ID }), house, 'en');
  assert.match(html, /<svg[^>]*aria-label="QR"/);
  assert.doesNotMatch(documentHtml(paper(), house, 'en'), /<svg/);
  assert.deepEqual(readWristband(ID), { kind: 'patient', patientId: ID });
  assert.equal(receptionQr, qrSvg);
});
