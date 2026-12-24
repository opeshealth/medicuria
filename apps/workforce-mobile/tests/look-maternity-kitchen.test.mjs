/** Maternity and kitchen pages. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SPEC } = await app('src/drawn/spec.ts');
const { SCREENS } = await app('src/drawn/wire/index.ts');
const { buttonsOf } = await app('src/drawn/buttons.ts');
const { shortLabel } = await app('src/drawn/words.ts');
const { codeWords } = await app('src/nutrition/api.ts');
const { word, codeList, fr } = await app('src/nutrition/i18n.ts');
const P1 = '11111111-1111-4111-8111-111111111111', E1 = '22222222-2222-4222-8222-222222222222', X = '33333333-3333-4333-8333-333333333333', Y = '44444444-4444-4444-8444-444444444444';
const M = 'clinical/clinical/maternity', mat = ctx('maternity');
const names = { 'GET clinical/clinical/patients/names': { items: [{ patientId: P1, legalName: 'TEST PATIENT ONE', estimatedAgeYears: 30, administrativeSex: 'female' }] } };
const row = (raw) => ({ id: 'r', title: 'TEST PATIENT ONE', raw });
const writes = (calls) => calls.filter((c) => c.method !== 'GET');
const en = (s) => s.split('|')[0];

const MINE = /:(w-antenatal-anc-|w-labour-ward|w-births|w-mat-newborns|w-obs-risk|w-obs-after|w-programme-reports|w-vaccination-sessions|w-prg-.*|w-kitchen-trays|w-meal-delivery|w-kit-production)$/;
test('every button and form title of these pages is in both languages, also at a desk whose drawing does not have it', () => {
  const bad = [];
  for (const [k, s] of Object.entries(SPEC.screens).filter(([x]) => MINE.test(x))) for (const of of ['page', 'record']) for (const b of buttonsOf(k.split(':')[0], k.split(':')[1], s, of)) {
    if (['missing', 'filter'].includes(b.target.kind)) continue;
    if (!/\|./.test(shortLabel(b.label))) bad.push(`${k}: ${b.label}`);
    if (b.target.kind === 'form' && !/\|./.test(b.drawn?.form?.title || b.target.wire.title || b.label)) bad.push(`${k}, title: ${b.label}`);
  }
  assert.deepEqual(bad, []);
});
test('no form is without fields because another desk’s drawing lacks it: calling the doctor asks what was seen', () => {
  assert.equal(SCREENS['w-labour-ward'].rowActions['Call the doctor'].fields.length, 1);
});

// ---- pregnancies

const preg = { pregnancyId: X, patientId: P1, gravida: 2, para: 1, dueDate: '2026-01-10', backgroundVersion: 3 };
const lists = (labours) => ({ ...names, [`GET ${M}/pregnancies`]: { items: [preg] }, [`GET ${M}/labours`]: labours });
test('a woman who has given birth is said so, and is not offered labour or an antenatal visit again', async () => {
  const w = SCREENS['w-antenatal-anc-'], may = (r) => ['Record visit', 'Admit to labour|Entrée en travail'].map((l) => w.rowActions[l].when(r));
  hospital(lists({ items: [{ labourId: Y, pregnancyId: X, state: 'DELIVERED' }] }));
  let [r] = await w.list.load(mat);
  assert.equal(en(r.status.label), 'Has given birth'); assert.doesNotMatch(r.sub, /weeks/); assert.deepEqual(may(r), [false, false]);
  assert.deepEqual(await SCREENS['w-obs-risk'].actions['Pregnancy risk review'].fields[0].options(mat), []);
  hospital(lists({ items: [{ labourId: Y, pregnancyId: X, state: 'ACTIVE' }] })); [r] = await w.list.load(mat);
  assert.equal(en(r.status.label), 'In labour'); assert.deepEqual(may(r), [true, false]);
  hospital(lists({ items: [{ labourId: Y, pregnancyId: X, state: 'CLOSED' }] })); [r] = await w.list.load(mat);
  assert.equal(en(r.status.label), 'Past the due date'); assert.doesNotMatch(r.sub, /weeks/, 'no impossible number of weeks'); assert.deepEqual(may(r), [true, true]);
  hospital(lists([403, {}])); assert.equal((await w.list.load(mat)).length, 1);
});
test('a figure the hospital finds outside its limits is said at once', async () => {
  const go = (screen, of, label, values, raw) => SCREENS[screen][of][label].submit({ values, row: raw && row(raw), key: KEY, ctx: mat });
  for (const [alert, words] of [[true, /call the doctor/i], [false, /^Visit recorded\.\|/]]) {
    hospital({ [`POST ${M}/pregnancies/${X}/visits`]: { alert } });
    assert.match((await go('w-antenatal-anc-', 'rowActions', 'Record visit', { 0: '60', 1: '', 2: '180/110', 3: '', 4: '31/12/2030', 5: '' }, preg)).message, words);
  }
  hospital({ [`POST ${M}/births/${X}/checks`]: { alert: true } });
  assert.match((await go('w-births', 'rowActions', 'Postnatal check|Contrôle après la naissance', { 0: '', 1: '180/110', 2: '80', 3: 'Firm', 4: 'Started', 5: 'Breathing well, warm' }, { birthId: X, outcome: 'LIVE_BIRTH' })).message, /Call the doctor now/);
  hospital({ [`POST ${M}/births/${X}/checks`]: { alert: true } });
  assert.match((await go('w-obs-after', 'actions', 'Postnatal review', { 0: X, 1: 'Normal', 2: '180/110', 3: '37', 4: 'Yes', 5: 'well', 6: 'rest' })).message, /act now/);
});
const born = { 0: 'Normal birth', 1: 'Born alive', 2: 'Female', 3: '3.2', 4: '8', 5: '9', 6: '900', 7: 'No', 8: '00:01', 9: 'No' };
test('after a birth the mother in danger comes first, and nobody is told to notify a stillbirth', async () => {
  const go = (values, answer) => { hospital({ [`POST ${M}/labours/${X}/birth`]: answer }); return SCREENS['w-labour-ward'].rowActions['Record the birth'].submit({ values, row: row({ labourId: X }), key: KEY, ctx: mat }); };
  assert.match((await go(born, { motherAlert: true })).message, /Check the mother now/);
  assert.match((await go(born, {})).message, /notify the birth/);
  assert.doesNotMatch((await go({ ...born, 1: 'Stillborn' }, {})).message, /notify|tags/);
});
test('the check after a stillbirth never says the baby breathes well', () => {
  const f = SCREENS['w-births'].rowActions['Postnatal check|Contrôle après la naissance'], v = { 0: '', 1: '120/80', 2: '80', 3: 'Firm', 4: 'Not breastfeeding' };
  const still = row({ birthId: X, outcome: 'STILLBIRTH' }), alive = row({ birthId: X, outcome: 'LIVE_BIRTH' });
  assert.equal(f.initial(mat, still)[5], 'Stillborn'); assert.equal(f.initial(mat, alive)[5], undefined);
  assert.equal(f.check({ ...v, 5: 'Breathing well, warm' }, mat, still).length, 1); assert.deepEqual(f.check({ ...v, 5: 'Stillborn' }, mat, still), []);
  assert.equal(f.check({ ...v, 5: 'Stillborn' }, mat, alive).length, 1); assert.deepEqual(f.check({ ...v, 5: 'Breathing well, warm' }, mat, alive), []);
});
test('a newborn’s weight typed in kilograms is stopped, and the choices are those of the drawing', async () => {
  const f = SCREENS['w-mat-newborns'].actions['Newborn check'], v = { 0: X, 1: '3.2', 2: '37', 3: 'Breast', 4: 'No', 5: 'well', 6: '' };
  assert.equal(f.check(v).length, 1); assert.deepEqual(f.check({ ...v, 1: '3200' }), []); assert.deepEqual(f.check({ ...v, 1: '' }), []);
  assert.deepEqual(f.fields[3].o.map(en), ['Breast', 'Other', 'Not yet']);
  const calls = hospital({ [`GET ${M}/newborns`]: { items: [{ newbornId: X, birthId: Y }] }, [`POST ${M}/births/${Y}/checks`]: {} });
  await f.submit({ values: { ...v, 1: '3200' }, row: null, key: KEY, ctx: ctx('maternity', 'fr') });
  assert.match(writes(calls)[0].body.baby, /Alimentation: Au sein/);
});

// ---- obstetrician

const review = { 0: X, 1: '150/100', 2: '++', 3: 'Yes', 4: 'Negative', 5: 'High', 6: 'See again in a week' };
const riskForm = () => SCREENS['w-obs-risk'].actions['Pregnancy risk review'], obs = ctx('obstetrician');
test('risk review: at high risk every finding is kept with the pregnancy', async () => {
  const calls = hospital({ [`GET ${M}/pregnancies`]: { items: [preg] }, [`POST ${M}/pregnancies/${X}/background`]: {} });
  await riskForm().submit({ values: review, row: null, key: KEY, ctx: obs });
  const b = writes(calls)[0].body;
  assert.equal(b.expectedVersion, 3); assert.equal(b.hivStatus, 'NEGATIVE'); assert.match(b.risk, /150\/100.*\+\+.*Previous caesarean: Yes.*See again in a week/);
  assert.equal(riskForm().check({ ...review, 1: '12/8' }).length, 1);
});
test('risk review: at low risk the findings and the plan go into the visit; without a visit the person is told they were not kept', async () => {
  const visit = `clinical/clinical/patients/${P1}/encounters/${E1}`, key = (n) => KEY.slice(0, -1) + n, base = { [`GET ${M}/pregnancies`]: { items: [preg] }, [`POST ${M}/pregnancies/${X}/background`]: {} };
  const calls = hospital({ ...base, 'GET clinical/clinical/encounters/worklist': { items: [{ patientId: P1, encounterId: E1, stage: 'ACTIVE' }] }, [`GET ${visit}/summary`]: { revision: 1 }, [`POST ${visit}/commands`]: { revision: 2 } });
  await riskForm().submit({ values: { ...review, 5: 'Low' }, row: null, key: key(1), ctx: obs });
  const [first, ...notes] = writes(calls);
  assert.ok(!('risk' in first.body)); assert.match(notes.at(-1).body.inputs.body, /\+\+[\s\S]*See again in a week/);
  assert.equal(new Set(writes(calls).map((c) => c.body.commandId)).size, writes(calls).length);
  hospital({ ...base, 'GET clinical/clinical/encounters/worklist': { items: [] } });
  assert.match((await riskForm().submit({ values: { ...review, 5: 'Low' }, row: null, key: key(2), ctx: obs })).message, /were not kept/);
  hospital({ ...base, 'GET clinical/clinical/encounters/worklist': 'no answer' });
  await assert.rejects(riskForm().submit({ values: { ...review, 5: 'Low' }, row: null, key: key(3), ctx: obs }), (e) => e.status === 0);
});
test('the antenatal card is one woman’s own visits, with the drawn columns', async () => {
  const w = SCREENS['w-obs-risk'], drawn = SPEC.docs['q-anc'];
  assert.equal(w.actions['Print antenatal card'].kind, 'missing');
  hospital({ [`GET ${M}/pregnancies/${X}/visits`]: { items: [{ visitedAt: '2026-12-01T09:00:00Z', gestationWeeks: 20, bloodPressure: '120/80', fetalHeartRate: 140 }] } });
  const d = await w.rowActions['Antenatal card|Carnet de grossesse'].load(obs, row(preg));
  assert.deepEqual(d.head.map(en), drawn.head.map(en)); assert.deepEqual(d.lines, [['01/12/2026', '20', '120/80', '140']]);
});
test('a child’s vaccine is recorded in the vaccination register, the reaction beside it, and a repeat sends the same', async () => {
  const f = SCREENS['w-ped-growth'].actions['Record a vaccine'], v = { 0: P1, 1: 'BCG', 2: '0', 3: 'L-1', 4: '01/12/2026', 5: 'Fever' };
  const routes = { [`POST ${M}/children/${P1}/vaccines`]: { recordId: X }, [`POST ${M}/child-records/${X}/marks`]: {} };
  assert.deepEqual(f.check(v), []); assert.equal(f.check({ ...v, 4: '01/12/2090' }).length, 1); assert.equal(f.check({ ...v, 2: '40' }).length, 1);
  const calls = hospital(routes), go = () => f.submit({ values: v, row: null, key: KEY, ctx: ctx('pediatrician') });
  await go(); await go();
  assert.deepEqual(calls[0].body, { commandId: KEY, vaccine: 'BCG', doseNumber: 0, lot: 'L-1', givenOn: '2026-12-01', givenElsewhere: false });
  assert.equal(calls[1].body.kind, 'REACTION'); assert.deepEqual(calls.slice(2).map((c) => c.body), calls.slice(0, 2).map((c) => c.body));
});

// ---- programmes

test('a report whose figures changed after it was sent can be sent again', async () => {
  const w = SCREENS['w-programme-reports'], r = (more) => ({ id: X, reportCode: 'WEEKLY', periodStart: '2026-12-14', periodEnd: '2026-12-21', reportState: 'SUBMITTED', revisions: [{ status: 'SUBMITTED', total: 2 }], ...more });
  hospital({ 'GET programmes/programmes/sur/reports': { items: [r({ stale: false }), r({ stale: true }), r({ stale: true, revisions: [{ status: 'DRAFT' }] })] } });
  const all = await w.list.load(ctx('programmes'));
  assert.deepEqual(all.map((x) => en(x.status.label)), ['Sent', 'Figures changed: send again', 'Waiting for approval']); assert.deepEqual(all.map(w.rowActions['Submit report'].when), [false, true, false]);
});

// ---- kitchen

test('allergies and diet codes are words in both languages, and an unknown one is never left out', () => {
  assert.equal(codeWords('PEANUT', 'fr'), 'arachide'); assert.equal(codeWords('PEANUT', 'en'), 'peanut'); assert.equal(codeWords('KIWI_FRUIT', 'fr'), 'kiwi fruit');
  assert.equal(codeList(fr, ['EGG', 'KIWI']), 'œuf, kiwi');
  for (const c of ['DIET_REVOKED', 'DIET_OUTDATED', 'DIET_EXPIRED', 'DIET_NIL_BY_MOUTH', 'DIET_CONTRADICTORY', 'MEAL_NOT_ORDERED', 'ALLERGY_CHANGED', 'ALLERGEN_CONFLICT', 'PATIENT_MOVED', 'WRONG_PATIENT_SCAN', 'DIET_MISMATCH', 'ALLERGEN_RISK', 'REFUSED', 'LATE', 'MISSING_TRAY', 'OTHER']) assert.ok(fr.words[c], c);
  assert.equal(word(fr, 'NEW_CODE'), 'new code');
});
test('the kitchen list names the allergy in French', async () => {
  const page = (items) => ({ items, page: 0, size: 100, total: items.length }), tray = { id: X, trayCode: 'T-1', status: 'LOADED', version: 1, patientRef: 'p1', patientLabel: 'N. Test', wardCode: 'MAT', bedCode: '4', mealType: 'LUNCH', dietCategory: 'DIABETIC', texture: 'NORMAL' };
  hospital({ 'GET nutrition/nutrition/trays': (c) => page(c.query.status === 'LOADED' ? [tray] : []), 'GET nutrition/nutrition/trays/awaiting': [], 'GET nutrition/nutrition/worklist': page([{ patientRef: 'p1', allergenCodes: ['PEANUT'], excludedAllergens: ['EGG'] }]) });
  const [r] = await SCREENS['w-kitchen-trays'].list.load(ctx('kitchen', 'fr'));
  assert.equal(r.facts.find(([l]) => l.startsWith('Allergy'))[1], 'arachide, œuf');
});
test('a birth weight is written the French way in French', async () => {
  const birth = { birthId: X, motherPatientId: P1, babySex: 'female', weightGrams: 3200, outcome: 'LIVE_BIRTH' };
  hospital({ ...names, [`GET ${M}/births`]: { items: [birth] } });
  assert.match((await SCREENS['w-births'].list.load(ctx('maternity', 'fr')))[0].sub, /3,20 kg/); assert.match((await SCREENS['w-births'].list.load(mat))[0].sub, /3\.20 kg/);
});
test('the vaccination page no longer says that other vaccines cannot be recorded', () => assert.doesNotMatch(SCREENS['w-vaccination-sessions'].list.empty, /not in the system/));

// ---- second round

const { HOME } = await app('src/drawn/wire/index.ts');
const { followedWomen = () => assert.fail('missing'), followedRefusal, waitingPlace = () => assert.fail('missing') } = await app('src/drawn/wire/doctor/maternity.ts');
const { mayUse } = await app('src/drawn/access.ts');
test('waiting for a bed: the midwife’s home, her page and the daily census count the same requests', async () => {
  const ask = (n, wardAsked) => ({ encounterId: `e${n}`, patientId: P1, wardAsked, reason: 'x' });
  const routes = { ...names, 'GET clinical/clinical/adt/admission-requests': { items: [ask(1, 'Maternity'), ask(2, null), ask(3, 'Medicine ward'), ask(4, 'Surgery')] }, 'GET clinical/clinical/encounters/worklist': { items: [] }, 'GET clinical/clinical/wards/occupancy': { wards: [] },
    [`GET ${M}/labours`]: { items: [] }, [`GET ${M}/births`]: { items: [] } };
  hospital(routes);
  const w = SCREENS['w-mat-admissions'], page = (await w.list.load(mat)).filter((r) => r.tags.includes('Waiting')).length;
  assert.equal(page, 2);
  assert.equal((await HOME.maternity(mat)).find((l) => l.screen === 'w-mat-admissions').count, page);
  assert.equal((await w.actions['Print daily census'].load(mat, null)).lines.at(-1)[1], String(page));
});
test('the ward forms have a French title at every desk, also where the drawing lacks the button', () => {
  const bad = [];
  for (const [k, s] of Object.entries(SPEC.screens)) for (const of of ['page', 'record']) for (const b of buttonsOf(k.split(':')[0], k.split(':')[1], s, of))
    if (['New diet order', 'Stop the order', 'Tell the doctor', 'Admit or transfer'].includes(en(b.key)) && b.target.kind === 'form' && !/\|./.test(b.drawn?.form?.title || b.target.wire.title || b.label)) bad.push(`${k}: ${b.key}`);
  assert.deepEqual(bad, []);
});
test('the vaccine button asks for the right the service checks', () => {
  const f = SCREENS['w-ped-growth'].actions['Record a vaccine'];
  assert.equal(mayUse(f.needs, ['maternity:write']), true); assert.equal(mayUse(f.needs, ['note.write', 'encounter.worklist']), false);
});
test('a tray stays in the delivery list after the meal is confirmed, until it is back', async () => {
  const page = (items) => ({ items, page: 0, size: 100, total: items.length }), tray = { id: X, trayCode: 'T-1', status: 'ACKNOWLEDGED', version: 4, patientRef: 'p1', patientLabel: 'N. Test', wardCode: 'MAT', bedCode: '4', mealType: 'LUNCH', dietCategory: 'DIABETIC', texture: 'NORMAL' };
  const calls = hospital({ 'GET nutrition/nutrition/trays': (c) => page(c.query.status === 'ACKNOWLEDGED' ? [tray] : []), 'GET nutrition/nutrition/worklist': page([]), [`POST nutrition/nutrition/trays/${X}/return`]: {} });
  const w = SCREENS['w-meal-delivery'], [r] = await w.list.load(ctx('kitchen')), back = w.rowActions['Tray is back|Plateau de retour'];
  assert.ok(r); assert.equal(back.when(r), true);
  await back.submit({ values: {}, row: r, key: KEY, ctx: ctx('kitchen') });
  assert.equal(writes(calls)[0].body.expectedVersion, 4);
});
test('severe malaria: a case whose outcome is recorded is no longer counted as open', async () => {
  const c = (id) => ({ id, patientRef: P1, severity: 'SEVERE', status: 'OPEN', episodeStart: '2026-12-20' });
  hospital({ ...names, 'GET programmes/programmes/registers/mcase': { items: [c('a'), c('b')] }, 'GET programmes/programmes/registers/outcome': { items: [{ id: 'o', caseValue: 'a', outcome: 'CURED' }] }, 'GET programmes/programmes/sur/reports': { items: [] } });
  assert.equal((await HOME.programmes(ctx('programmes'))).find((l) => l.screen === 'w-prg-malaria').count, 1);
  assert.equal((await SCREENS['w-prg-malaria'].list.load(ctx('programmes'))).length, 2, 'the page still shows both');
});
test('the full antenatal page reads the women followed, from the same source as the drawn page, with their last and next visit', async () => {
  const p = (n) => ({ ...preg, pregnancyId: `${n}${X.slice(1)}`, dueDate: '2099-01-10' }), v = (n) => `GET ${M}/pregnancies/${n}${X.slice(1)}/visits`;
  hospital({ ...names, [`GET ${M}/pregnancies`]: { items: [p(1), p(2), p(3), p(4), p(5)] }, [`GET ${M}/labours`]: { items: [{ pregnancyId: p(2).pregnancyId, state: 'DELIVERED' }] },
    [v(1)]: { items: [{ visitedAt: '2026-12-01T09:00:00Z', nextVisitOn: '2098-01-02', alert: true }, { visitedAt: '2026-11-01T09:00:00Z', nextVisitOn: '2099-05-05' }] },
    [v(3)]: { items: [{ visitedAt: '2026-12-02T09:00:00Z', nextVisitOn: '2020-01-02', alert: false }] }, [v(4)]: { items: [] }, [v(5)]: [403, {}] });
  const all = await followedWomen(mat), drawn = await SCREENS['w-antenatal-anc-'].list.load(mat);
  assert.deepEqual(all.map((w) => w.id), drawn.filter((r) => r.raw.labourState !== 'DELIVERED').map((r) => r.id));
  assert.deepEqual(all.map((w) => [w.lastVisit, w.nextVisit, w.alert]), [['01/12/2026', '02/01/2098', true], ['02/12/2026', '', false], ['', '', false], [null, '', false]]);
  assert.equal(all[0].name, 'TEST PATIENT ONE'); assert.equal(all[0].patientId, P1);
});
test('the full antenatal page says it when the service refuses the list', async () => {
  hospital({ [`GET ${M}/pregnancies`]: [403, {}], [`GET ${M}/labours`]: [403, {}] });
  await assert.rejects(followedWomen(mat), (e) => { assert.match(followedRefusal(e, 'fr'), /Votre fonction/); return e.status === 403; });
  assert.equal(followedRefusal(new Error('x'), 'en'), null);
});
test('“Start consult” belongs to a woman waiting in the consultation queue, and to nobody else', () => {
  const e = (status, patient_id = P1.toUpperCase()) => ({ id: 'q', status, patient_id });
  assert.equal(waitingPlace([e('waiting')], P1).id, 'q'); assert.equal(waitingPlace([e('called')], P1).id, 'q');
  assert.equal(waitingPlace([e('in_consultation')], P1), undefined); assert.equal(waitingPlace([e('waiting', X), e('waiting', null)], P1), undefined);
});
test('no form of the doctor, ward, maternity, programme and kitchen desks has a title in English only', () => {
  const bad = [];
  for (const [k, s] of Object.entries(SPEC.screens)) if (/^(doctor|pediatrician|obstetrician|maternity|programmes|kitchen):/.test(k)) for (const of of ['page', 'record']) for (const b of buttonsOf(k.split(':')[0], k.split(':')[1], s, of))
    if (b.target.kind === 'form' && !/\|./.test(b.drawn?.form?.title || b.target.wire.title || b.label)) bad.push(`${k}: ${b.label}`);
  assert.deepEqual(bad, []);
});
