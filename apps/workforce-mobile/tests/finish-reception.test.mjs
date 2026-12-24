/** Reception, records and waiting room: the voice call, the poster and door card, the numbered copy, the correction notice and the merge register. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, wireOf } = await app('src/drawn/wire/index.ts');
const { buttonsOf } = await app('src/drawn/buttons.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const { mayUse } = await app('src/drawn/access.ts');
const { stepKey } = await app('src/drawn/wire/util.ts');
const papers = await app('src/drawn/wire/reception/papers.ts');
const { voice, callWords } = await app('src/drawn/wire/reception/announce.ts');
const { qrSvg } = await app('src/drawn/wire/reception/qr.ts');
const jsQR = (await import('jsqr').catch(() => null))?.default;
const JOBS = (await import('node:module')).createRequire(import.meta.url)('../src/medicuria/jobRights.generated.json');
const heldBy = (job) => { const j = (JOBS.jobs ?? JOBS)[job]; return Array.isArray(j) ? j : j.rights ?? j.permissions; };

const U = (n) => `a1b2c3d4-0000-4000-8000-${String(n).padStart(12, '0')}`;
const desk = ctx('reception'), records = ctx('records');
const ARR = 'clinical/triage/consultation-arrivals', QUEUE = 'clinical/triage/reception-queue', PAT = 'clinical/clinical/patients', DOCS = 'operations/operations/M31/documents';
const status = (n) => (e) => e.status === n;
const kind = (d, screen, of, key) => buttonsOf(d, screen, SPEC.screens[`${d}:${screen}`], of).find((b) => b.key === key)?.target.kind;
const token = 'T'.repeat(43);
const paper = async (run, fails = false) => { const pages = [], was = papers.printer.print; papers.printer.print = async (h) => { pages.push(h); if (fails) throw new Error('no printer'); }; try { return [await run(), pages]; } finally { papers.printer.print = was; } };

/* ---- the voice call ---- */
const arrival = (n, x) => ({ arrivalId: U(n), pointId: U(50), pointNameEn: 'General medicine', pointNameFr: 'Médecine générale', serviceDay: '2026-12-24', queueNumber: n, channel: 'GATE', patientId: U(90), declaredName: null, declaredPhone: null, answers: [], state: 'REGISTERED',
  admission: 'QUEUED', queueState: 'CALLED', revision: 1, recordedAt: '2026-12-24T08:00:00Z', visitType: null, payLaterReason: null, paymentState: null, removalReasonCode: null, removalReason: null, appointmentId: null, appointmentPatientId: null, bookingReason: null, ...x });
const entry = (n, calledAt, state = 'CALLED') => ({ entryId: U(n + 100), arrivalId: U(n), state, revision: 1, calledCount: 1, calledAt, sentInAt: null });
const waitingRoom = {
  [`GET ${ARR}`]: { serviceDay: '2026-12-24', arrivals: [arrival(12), arrival(7), arrival(9, { queueState: 'WAITING' })], points: [], truncated: false },
  [`GET ${QUEUE}`]: { entries: [entry(12, '2026-12-24T09:00:00Z'), entry(7, '2026-12-24T09:30:00Z'), entry(9, null, 'WAITING')] },
  [`GET ${PAT}/names`]: { items: [{ patientId: U(90), legalName: 'Test Person', dateOfBirth: '1990-02-01' }] },
  'GET clinical/triage/queue-calls/points': { points: [{ pointId: U(50), door: '3B' }] },
};
test('waiting room: a called ticket is said with its door and never a name', async () => {
  const play = SCREENS['w-waiting-room-screen'].actions['Play in French'], was = { ...voice }, said = [];
  assert.equal(kind('reception', 'w-waiting-room-screen', 'page', 'Play in English'), 'form');
  Object.assign(voice, { has: async () => true, say: async (text, lang) => { said.push([text, lang]); } });
  try {
    hospital(waitingRoom);
    const o = await play.fields[0].options(desk);
    assert.deepEqual(o.map((x) => x.value), [U(7), U(12)], 'only called tickets, the last call first');
    assert.ok(!JSON.stringify(o).includes('Test Person'));
    const r = await play.submit({ values: { 0: U(12) }, row: null, key: KEY, ctx: desk });
    assert.equal(said[0][1], 'fr');
    assert.match(said[0][0], /^Ticket G 12\. Médecine générale, porte 3B\./);
    assert.ok(!said[0][0].includes('Test Person'));
    assert.match(r.message, /G-012/);
    await assert.rejects(play.submit({ values: { 0: U(9) }, row: null, key: KEY, ctx: desk }), status(422));
    voice.has = async () => false;
    await assert.rejects(play.submit({ values: { 0: U(12) }, row: null, key: KEY, ctx: desk }), /no French voice/);
    voice.has = async () => true; voice.say = async () => { throw new Error('silent'); };
    await assert.rejects(play.submit({ values: { 0: U(12) }, row: null, key: KEY, ctx: desk }), status(422));
    assert.equal(said.length, 1);
  } finally { Object.assign(voice, was); }
  assert.match(callWords(3, 'Triage', 'Room 4', 'en'), /^Ticket G 3\. Triage, Room 4\./);
  assert.match(callWords(3, 'Triage', null, 'en'), /^Ticket G 3\. Triage\. /);
});

/* ---- the poster and the door card ---- */
const point = { pointId: U(50), nameEn: 'General <medicine>', nameFr: 'Médecine générale', department: 'OPD', active: true, qrToken: token, staff: [{ displayName: 'Dr Test', role: 'DOCTOR' }] };
const site = (over = {}) => ({ 'GET clinical/triage/consultation-points': { canManage: true, points: [point, { ...point, pointId: U(51), active: false }] }, 'GET clinical/triage/queue-calls/points': { points: [{ pointId: U(50), door: '3B', block: null, floor: '2' }] }, 'GET /api/consultation/web-origin': { origin: 'https://hospital.test' }, ...over });
test('poster and door card: the point’s own code, its place, both languages; nothing without the code', async () => {
  const w = SCREENS['w-check-in-points'].actions, send = (b, id = U(50)) => w[b].submit({ values: { 0: id }, row: null, key: KEY, ctx: desk });
  assert.equal(kind('reception', 'w-check-in-points', 'page', 'Print poster'), 'form');
  assert.ok(mayUse(w['Print poster'].needs, heldBy('jobreceptionist')));
  hospital(site());
  assert.deepEqual((await w['Print poster'].fields[0].options(desk)).map((o) => o.value), [U(50)], 'a closed point is not offered');
  const [, [poster]] = await paper(() => send('Print poster'));
  for (const t of ['size:A4', 'General &#60;medicine&#62;', 'Médecine générale', '3B', 'Scan to get your queue number', 'Allez à l’accueil', '<svg']) assert.ok(poster.includes(t), t);
  assert.ok(!poster.includes('<medicine>'));
  const [, [card]] = await paper(() => send('Print door card'));
  assert.ok(card.includes('size:A5') && card.includes('Dr Test'));
  for (const over of [{ 'GET /api/consultation/web-origin': [503, {}] }, { 'GET /api/consultation/web-origin': { origin: 'http://not-safe.test' } }, { 'GET clinical/triage/consultation-points': { points: [{ ...point, qrToken: null }] } }]) {
    hospital(site(over));
    const pages = []; const was = papers.printer.print; papers.printer.print = async (h) => { pages.push(h); };
    try { await assert.rejects(send('Print poster'), status(422)); } finally { papers.printer.print = was; }
    assert.equal(pages.length, 0);
  }
});
test('the printed code is read back as the check-in address', { skip: !jsQR && 'no reader here' }, () => {
  const url = papers.checkInUrl('https://hospital.test', token), svg = qrSvg(url), n = Number(/viewBox="0 0 (\d+)/.exec(svg)[1]), k = 4, px = new Uint8ClampedArray((n * k) ** 2 * 4).fill(255);
  for (const [, x, y] of svg.matchAll(/M(\d+) (\d+)h1/g)) for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) px.fill(0, ((y * k + i) * n * k + x * k + j) * 4, ((y * k + i) * n * k + x * k + j) * 4 + 3);
  assert.equal(jsQR(px, n * k, n * k)?.data, url);
});

/* ---- a numbered copy ---- */
const row = { id: U(60), title: 'Medical report', raw: { itemId: U(60), status: 'DOCUMENT_SIGNED', patientId: U(90) } };
const detail = (prints) => ({ itemVersion: 5, documentVersion: 2, prints });
test('print or share: the hospital numbers the copy, a lost answer never makes a second one', async () => {
  const w = SCREENS['w-patient-documents'].rowActions['Print or share'], at = `${DOCS}/${U(60)}`, values = { 0: 'Asked by the patient', 1: 'One more copy' };
  for (const [d, s, job] of [['reception', 'w-patient-documents', 'jobreceptionist'], ['records', 'w-clinical-documents', 'jobmedicalrecordsofficer']]) {
    assert.equal(kind(d, s, 'record', 'Print or share'), 'form');
    assert.ok(mayUse(wireOf(d, s).rowActions['Print or share'].needs, heldBy(job)), job);
  }
  assert.equal(w.when({ raw: { status: 'DOCUMENT_DRAFT' } }), false);
  let calls = hospital({ [`GET ${at}`]: detail([]), [`POST ${at}/print-releases`]: { html: '<p>page of the hospital</p>', copyNumber: 1 } });
  const [r, pages] = await paper(() => w.submit({ values, row, key: KEY, ctx: desk }));
  assert.deepEqual(calls.at(-1).body, { documentVersion: 2, expectedVersion: 5, printPurpose: 'Asked by the patient', printKind: 'ORIGINAL', commandId: KEY });
  assert.deepEqual(pages, ['<p>page of the hospital</p>'], 'the hospital’s page, unchanged');
  assert.match(r.message, /Copy 1 /);

  const key = stepKey(KEY, 3), before = [{ documentVersion: 2, printKind: 'ORIGINAL' }];
  calls = hospital({ [`GET ${at}`]: detail(before), [`POST ${at}/print-releases`]: 'no answer' });
  await assert.rejects(w.submit({ values, row, key, ctx: desk }), status(0));
  const first = calls.at(-1).body;
  calls = hospital({ [`GET ${at}`]: { ...detail([...before, { documentVersion: 2, printKind: 'COPY' }]), itemVersion: 6 }, [`POST ${at}/print-releases`]: { html: 'x', copyNumber: 2 } });
  await paper(() => w.submit({ values, row, key, ctx: desk }));
  assert.equal(first.printKind, 'COPY');
  assert.deepEqual(calls.at(-1).body, first, 'the same request again');

  calls = hospital({ [`GET ${at}`]: detail(before), [`POST ${at}/print-releases`]: { html: 'x', copyNumber: 3 } });
  const [failed] = await paper(() => w.submit({ values: { ...values, 1: 'The last print failed' }, row, key: stepKey(KEY, 4), ctx: desk }), true);
  assert.equal(calls.at(-1).body.printKind, 'REPRINT');
  assert.equal(failed.kind, 'sent');
  assert.match(failed.message, /Copy 3 is recorded, but it was not printed/);
  hospital({ [`GET ${at}`]: detail(before), [`POST ${at}/print-releases`]: [403, { error: 'document_signature_revoked' }] });
  await assert.rejects(w.submit({ values, row, key: stepKey(KEY, 5), ctx: desk }), /withdrawn/);
});

/* ---- the records office ---- */
const person = (n, x) => ({ patientId: U(n), patientNumber: `SPH-000000${n % 10}`, legalName: `Person ${n}`, dateOfBirth: '1990-02-03', estimatedAgeYears: null, administrativeSex: 'female', ...x });
test('correction notice: each value before and after, read from the record’s history', async () => {
  const doc = wireOf('records', 'w-patients').rowActions['Record correction notice|Avis de correction du dossier'], held = heldBy('jobmedicalrecordsofficer');
  assert.ok(mayUse(wireOf('records', 'w-patients').needs, held) && mayUse(doc.needs, held));
  const old = (x) => ({ kind: 'DETAILS_CHANGED', at: '2026-12-20T09:00:00Z', reasonCode: 'NAME_CORRECTION', legalName: 'Persn 1', dateOfBirth: '1990-02-01', estimatedAgeYears: null, administrativeSex: 'female', ...x });
  const routes = { [`GET ${PAT}/${U(1)}`]: person(1), [`GET ${PAT}/${U(1)}/change-history`]: { items: [old(), { kind: 'IDENTITY_VERIFIED', at: '2026-12-21T09:00:00Z' }, old({ at: '2026-12-22T09:00:00Z', reasonCode: 'DOB_CORRECTION', legalName: 'Person 1' })], phoneStatus: 'refused' } };
  hospital(routes);
  const d = await doc.load(records, { id: U(1), title: 'Person 1', raw: { patientId: U(1) } });
  assert.deepEqual(d.lines.map((l) => l.slice(1, 4)), [['Name|Nom', 'Persn 1', 'Person 1'], ['Date of birth|Date de naissance', '01/02/1990', '03/02/1990']]);
  assert.equal(d.number, 'SPH-0000001');
  hospital({ ...routes, [`GET ${PAT}/${U(1)}/change-history`]: { items: [] } });
  await assert.rejects(doc.load(records, { id: U(1), title: '', raw: { patientId: U(1) } }), status(422));
});
test('merge register: the closed record, the one kept, the date; a list cut short says so', async () => {
  const doc = SCREENS['w-rec-release'].actions['Print merge register'];
  assert.equal(kind('records', 'w-rec-release', 'page', 'Print merge register'), 'doc');
  assert.ok(mayUse(SCREENS['w-rec-release'].needs, heldBy('jobmedicalrecordsofficer')));
  const m = (n, status_, decidedAt) => ({ sourcePatientId: U(n), targetPatientId: U(3), status: status_, decidedAt });
  const calls = hospital({ [`GET ${PAT}`]: { items: [person(1), person(2)], nextCursor: 'more' }, [`GET ${PAT}/${U(1)}/lineage`]: { merges: [m(1, 'REJECTED', '2026-12-01T09:00:00Z'), m(1, 'APPROVED', '2026-12-02T09:00:00Z')] },
    [`GET ${PAT}/${U(2)}/lineage`]: { merges: [m(2, 'APPROVED', '2026-12-05T09:00:00Z')] }, [`GET ${PAT}/names`]: { items: [person(3)] } });
  const d = await doc.load(records, null);
  assert.deepEqual(calls[0].query, { order: 'recent', status: 'MERGED', limit: '100' });
  assert.equal(d.lines.length, 2);
  assert.match(d.lines[0][1], /Person 2/);
  assert.match(d.lines[0][2], /Person 3/);
  assert.match(d.text.join(' '), /not complete/);
  hospital({ [`GET ${PAT}`]: { items: [person(1)] }, [`GET ${PAT}/${U(1)}/lineage`]: [403, {}] });
  await assert.rejects(doc.load(records, null), status(403));
});
test('a button that cannot work says what to do instead, and only what is true', () => {
  const why = (k, of, key) => { const [d, id] = k.split(/:(.*)/); return buttonsOf(d, id, SPEC.screens[k], of).find((b) => b.key === key).target.why; };
  assert.match(why('kiosk:ticket', 'page', 'How to pay'), /cashier/);
  for (const [k, of, key] of [['records:w-patients', 'record', 'Release a copy'], ['records:w-rec-release', 'page', 'Release a copy'], ['records:w-rec-documents', 'page', 'File a document']]) assert.match(why(k, of, key), /paper/, `${k} ${key}`);
  assert.match(why('records:w-record-corrections', 'record', 'Record correction notice'), /Open the patient/);
});
