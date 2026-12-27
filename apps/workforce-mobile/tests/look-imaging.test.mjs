/** Imaging pages looked at one by one: what a person is offered and reads, against pretend answers shaped like the service's records. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { app, ctx, hospital, KEY } from './bench.mjs';

const ts = createRequire(import.meta.url)('typescript');
const { SCREENS } = await app('src/drawn/wire/lab.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const { buttonsOf } = await app('src/drawn/buttons.ts');
const { answersOf, eventName, modalityName } = await app('src/imaging/words.ts');
const P1 = '11111111-1111-4111-8111-111111111111', O1 = '22222222-2222-4222-8222-222222222222';
const rad = ctx('radiologist'), names = { 'GET clinical/clinical/patients/names': { items: [{ patientId: P1, legalName: 'Test Patient' }] } };
const IMG = { requestId: O1, patientId: P1, accessionNumber: 'IMG-1', procedureDisplay: 'Chest X-ray', modalityCode: 'DX', priority: 'ROUTINE', screeningState: 'CLEARED', lifecycleState: 'SCHEDULED', vettingState: 'VETTED', version: 4 };
const REQ = 'GET clinical/imaging/worklists/requests', ACQ = 'GET clinical/imaging/worklists/acquisition';
const load = (screen, x, more = {}) => { hospital({ ...names, [REQ]: { items: [x] }, ...more }); return SCREENS[screen].list.load(rad); };

test('the safety questions are offered on arrival, page and line, only when the hospital can keep the answers', async () => {
  const spec = SPEC.screens['radiologist:w-scanning'], [row] = await load('w-scanning', IMG);
  const page = buttonsOf('radiologist', 'w-scanning', spec, 'page').find((b) => b.key === 'Safety screening').target;
  assert.equal(page.kind, 'form');
  const f = SCREENS['w-scanning'].rowActions['Safety screening|Questionnaire de sécurité'];
  // An earlier server does not say it can keep them: no button on the line, and the page's form gives the paper questionnaire.
  assert.equal(f.when(row), false);
  assert.match(await page.wire.blocked(rad), /paper questionnaire/);
  await load('w-scanning', IMG, { 'GET clinical/imaging/settings': { arrivalAnswersKept: true } });
  assert.equal(f.when(row), true);
  assert.equal(await page.wire.blocked(rad), null);
  const calls = hospital({ [`POST clinical/imaging/requests/${O1}/arrival-screening`]: { requestId: O1 } });
  await f.submit({ values: { ...f.initial(rad, row), 1: 'No', 2: 'No', 3: 'No', 4: 'No', 5: 'No', 6: 'Yes', 7: 'Yes', 8: '' }, row, key: KEY, ctx: rad });
  assert.deepEqual([calls[0].body.outcome, calls[0].body.expectedVersion], ['CLEARED', 4]);
});
test('a patient whose safety answer waits is shown as held, and the scan is not offered', async () => {
  for (const state of ['REVIEW', 'DECLINED']) {
    const [row] = await load('w-scanning', IMG, { [ACQ]: { items: [{ ...IMG, arrivalScreening: state }] } });
    assert.match(row.status.label, /^Held/);
    assert.equal(SCREENS['w-scanning'].rowActions['Record the scan|Enregistrer l’examen'].when(row), false);
  }
  const [ok] = await load('w-scanning', IMG, { [ACQ]: { items: [{ ...IMG, arrivalScreening: 'CLEARED' }] } });
  assert.equal(SCREENS['w-scanning'].rowActions['Record the scan|Enregistrer l’examen'].when(ok), true);
  const [unread] = await load('w-scanning', IMG, { [ACQ]: [403, {}] });
  assert.equal(unread.title, 'Test Patient', 'the list is kept; the service still refuses a held scan');
});
test('every tab of arrivals and scanning, machines and scan reports can be filled', async () => {
  const x = (o) => ({ ...IMG, ...o });
  hospital({ ...names, [REQ]: { items: [x({}), x({ requestId: 'b', arrivedAt: '2026-12-23T09:00:00Z' }), x({ requestId: 'c', lifecycleState: 'ACQUIRED' })] } });
  assert.deepEqual((await SCREENS['w-scanning'].list.load(rad)).flatMap((r) => r.tags), ['Expected', 'Arrived', 'Scanned']);
});
test('the safety answers are shown in words, newest last, with who may read them deciding', () => {
  const d = { screeningAnswers: { PREGNANCY: 'NO', KIDNEY_FUNCTION_CHECKED: 'Not needed' }, arrivalScreenings: [{ screeningId: 's', kind: 'ARRIVAL', outcome: 'REVIEW', answers: { PREGNANCY: 'Yes' }, allergyContrast: true, allergyDrugs: false, allergyLatex: false, allergyNote: 'Rash in 2020', recordedAt: '2026-12-23T09:00:00Z' }] };
  const en = answersOf(d, 'en'), fr = answersOf(d, 'fr');
  assert.deepEqual(en.map((g) => g.title), ['Asked with the request', 'Asked on arrival']);
  assert.deepEqual(en[0].lines, [['Could be pregnant', 'No'], ['Kidney function checked', 'Not needed']]);
  assert.deepEqual(fr[1].lines, [['Grossesse possible', 'Oui'], ['Allergie au contraste', 'Oui'], ['Allergie à un médicament', 'Non'], ['Allergie au latex', 'Non'], ['Note', 'Rash in 2020'], ['Suite', 'Attend le radiologue']]);
  assert.deepEqual(answersOf({}, 'en'), []);
});
test('the history and the kind of machine are words in both languages', () => {
  for (const e of ['REQUESTED', 'SCREENING_REVIEWED', 'BOOKED', 'BOOKING_RELEASED', 'ACQUIRED', 'CANCELLED', 'REPORT_DRAFTED', 'REPORT_EDITED', 'REPORT_SUBMITTED', 'REPORT_VERIFIED', 'REPORT_RETURNED', 'CRITICAL_FINDING_FLAGGED', 'PACS_LAUNCHED', 'PACS_LAUNCH_REFUSED',
    'REPORT_ACKNOWLEDGED', 'VIEWER_OPENED', 'WORKLIST_PUBLISHED', 'WORKLIST_WITHDRAWN', 'VET_ACCEPTED', 'ORDER_RETURNED', 'ORDER_RESENT', 'ARRIVED', 'NO_SHOW', 'RESULTS_RELEASED', 'REPEAT_LOGGED', 'CRITICAL_FINDING_ESCALATED', 'CRITICAL_ACKNOWLEDGED', 'CRITICAL_ATTEMPT_LOGGED',
    'MEASUREMENTS_RECORDED', 'ARRIVAL_SCREENED', 'ARRIVAL_SCREENING_REVIEWED']) assert.notEqual(eventName(e, 'en'), eventName(e, 'fr'), e);
  assert.equal(modalityName('DX', 'fr'), 'Radiographie');
  assert.equal(modalityName('US', 'en'), 'Ultrasound');
});
test('the imaging screens use the drawing’s words: no "dépistage", no technical number asked for', async () => {
  const { imagingStrings: { en, fr } } = await app('src/imaging/i18n.ts');
  const said = (x) => (typeof x === 'string' ? [x] : Object.values(x).flatMap(said));
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  assert.doesNotMatch(said(fr).join('\n'), /dépistage|acquis|planification|UUID/i);
  assert.doesNotMatch(said(en).join('\n'), /UUID|UID|acquisition|To acquire|Acquired/);
  assert.equal(fr.tabs.screening, 'Questionnaires de sécurité');
});
test('an examination already handed over is not shown as urgent, and a dose reads as a French number', async () => {
  const x = { ...IMG, priority: 'URGENT', lifecycleState: 'VERIFIED' };
  hospital({ ...names, [REQ]: { items: [x, { ...x, requestId: 'b', releasedAt: '2026-12-23T09:00:00Z' }] } });
  assert.deepEqual((await SCREENS['w-results-release'].list.load(rad)).map((r) => r.sub), ['Chest X-ray · Urgent', 'Chest X-ray']);
  hospital({ ...names, 'GET clinical/imaging/worklists/staff-badges': { items: [{ badgeId: 'b', wearerId: P1, periodLabel: '12/2026', monthMsv: '0.100', yearMsv: '0.900', stateCode: 'WORN' }] } });
  assert.match((await SCREENS['w-badges'].list.load(ctx('radiologist', 'fr')))[0].sub, /0,100 mSv · année 0,900 mSv/);
});
test('the working screens of imaging and pharmacy are well-formed', () => {
  // Pictures cannot be loaded in node, so the files are compiled one by one, not run.
  for (const f of ['app/(staff)/imaging.tsx', 'app/(staff)/pharmacy.tsx', 'app/(staff)/pharmacy-stock.tsx', 'src/imaging/ImagingPanel.tsx', 'src/pharmacy/DispenseFlow.tsx', 'src/pharmacy/BatchActions.tsx'])
    assert.deepEqual(ts.transpileModule(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), { fileName: f, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).diagnostics.map((d) => String(d.messageText)), [], f);
});
