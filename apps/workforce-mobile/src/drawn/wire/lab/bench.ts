/**
 * The laboratory's daily pages: collect, receive, enter, validate, tell a critical result, correct a released one.
 * Service: clinical-core LabHttpHandler (/api/v1/clinical/lab). It decides who may do what, the critical limits and the second person;
 * a validated result is never edited here, it is corrected by a new result that somebody validates.
 */
import { mx, seg } from '../../../medicuria/gateway';
import { orderDetail, orderResults, rejectionReasons, testCatalogue } from '../../../lab/api';
import { amendReport, amendResult, orderReports } from '../../../labAmend/api';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, HomeWire, Lang, Option, ScreenMap, Tone, WireField, WireRow } from '../types';
import { isoDate, join, showDate, showSex, stepKey } from '../util';
import {
  NO_PROFILE, PRIORITY, REASON_CHECK, TUBE, YES_NO, analyte, digits, home, instant, label, list, missing, n, notFuture, nowTyped, only, pack, patientNames, goesFirst, priorityTone, rawOf, reasonCode,
  payment, WAITS_PAYMENT, s, say, sent, saying, staffNames, staffOptions, status, stop, tick, unpack, when, words, type R,
} from './common';

const L = 'clinical/lab';
/** One laboratory command: the command id in the body is the key of the send. */
export const labPost = (path: string, body: R, key: string) => mx.command<{ id?: string }>('clinical', 'POST', `${L}/${path}`, { commandId: key, ...body }, key);
export const labGet = <T = R>(path: string) => mx.get<T>('clinical', `${L}/${path}`);
export const orders = async (state?: string): Promise<R[]> => (await labGet<{ orders?: R[] }>(state ? `orders/status/${state}` : 'orders')).orders ?? [];

// ---------------------------------------------------------------- words
const ORDER: Record<string, [Bi, Tone]> = {
  REQUESTED: ['To accept|À accepter', 'info'], ACCEPTED: ['To collect|À prélever', 'warn'], RECOLLECT_REQUIRED: ['Collect again|À prélever de nouveau', 'bad'],
  COLLECTED: ['To receive|À réceptionner', 'warn'], RECEIVED: ['On the bench|En cours', 'info'], PROCESSED: ['To validate|À valider', 'warn'],
  VERIFIED: ['Validated|Validé', 'ok'], CANCELLED: ['Cancelled|Annulé', 'plain'],
};
export const orderState = (x: unknown) => { const e = ORDER[s(x)]; return e ? { label: e[0], tone: e[1] } : { label: words(x) as Bi, tone: 'plain' as Tone }; };
const FLAG: Record<string, Bi> = {
  NORMAL: 'Normal|Normal', LOW: 'Low|Bas', HIGH: 'High|Élevé', CRITICAL_MARKED: 'Critical|Critique', CRITICAL_LOW: 'Critically low|Bas critique', CRITICAL_HIGH: 'Critically high|Élevé critique',
  OUTSIDE_REFERENCE: 'Outside the usual values|Hors des valeurs usuelles', WITHIN_REFERENCE: 'Within the usual values|Dans les valeurs usuelles',
  CRITICAL: 'Critical|Critique', ABNORMAL: 'Abnormal|Anormal', NOT_EVALUATED: 'Not compared|Non comparé',
};
export const isCritical = (x: unknown) => s(x).startsWith('CRITICAL');
const flagTone = (x: unknown): Tone => (isCritical(x) ? 'bad' : ['LOW', 'HIGH', 'ABNORMAL', 'OUTSIDE_REFERENCE'].includes(s(x)) ? 'warn' : ['NORMAL', 'WITHIN_REFERENCE'].includes(s(x)) ? 'ok' : 'plain');
export const flag = (x: unknown) => (s(x) ? { label: label(FLAG, x), tone: flagTone(x) } : undefined);

/** The value as measured, with its unit. */
export function valueOf(r: R, lang: Lang, k: { num: string; text: string } = { num: 'valueNumeric', text: 'valueText' }): string {
  if (s(r.valueKind) === 'NOT_PERFORMED') return join(say('Not done|Non fait', lang), words(r[k.text]));
  return `${s(r[k.num]) || s(r[k.text])} ${s(r.unit)}`.trim();
}
/** Names of the tests from the hospital's catalogue; the code in plain words when the catalogue cannot be read. */
export async function testNames(): Promise<(code: unknown) => string> {
  const m = new Map((await testCatalogue().catch(() => [])).map((t) => [t.testCode, t.display ?? '']));
  return (code) => m.get(s(code)) || analyte(code);
}
const who = (x: R, lang: Lang) => join(s(x.administrativeSex) ? showSex(s(x.administrativeSex), lang) : '', s(x.ageYears) ? `${s(x.ageYears)} ${lang === 'fr' ? 'ans' : 'years'}` : '');
const testsOf = (x: R) => (list(x.testNames).length ? list(x.testNames) : list(x.testCodes).map(words)).join(', ');

const collecting = (x: R) => ['ACCEPTED', 'RECOLLECT_REQUIRED'].includes(s(x.status));
async function orderRows(xs: R[], ctx: Ctx, tags?: (x: R) => string[]): Promise<WireRow[]> {
  const name = await patientNames(xs.map((x) => x.patientId), ctx.lang);
  return xs.map((x) => ({
    id: s(x.orderId), title: name(x.patientId), sub: join(testsOf(x), s(x.requestingUnit), say(label(PRIORITY, x.priority), ctx.lang)), urgent: goesFirst(x.priority) && !reportOut(x) && !['VERIFIED', 'CANCELLED', 'REJECTED'].includes(s(x.status)), status: x.paymentHolds === true && collecting(x) ? WAITS_PAYMENT : orderState(x.status), tags: tags?.(x),
    facts: [
      ['Record number|Numéro de dossier', s(x.patientRecordNumber)], ['Sex and age|Sexe et âge', who(x, ctx.lang)], ['Tests|Examens', testsOf(x)],
      ['Priority|Priorité', say(label(PRIORITY, x.priority), ctx.lang)], ['Clinical question|Question clinique', s(x.indication)], ['Asked|Demandé', when(x.requestedAt, ctx.lang)], ['Payment|Paiement', payment(x, ctx.lang)],
      ['Requesting unit|Service demandeur', s(x.requestingUnit)], ['Sample number|Numéro d’échantillon', list(x.accessionNos).join(', ')],
      ['Report released|Compte rendu publié', when(x.releasedAt, ctx.lang)],
    ],
    raw: x,
  }));
}
const urgentFirst = (xs: R[]) => { const o = ['STAT', 'ASAP', 'URGENT', 'ROUTINE']; return [...xs].sort((a, b) => o.indexOf(s(a.priority)) - o.indexOf(s(b.priority)) || s(a.requestedAt).localeCompare(s(b.requestedAt))); };

// ---------------------------------------------------------------- samples
/** Samples of one request in a state. The choice carries the version read with it, so the same send is always the same. */
async function sampleOptions(ctx: Ctx, orderId: string, states: string[]): Promise<Option[]> {
  const o = await orderDetail(orderId);
  const xs = o.specimens.filter((x) => states.includes(x.status));
  return xs.map((x, i) => ({ value: pack(x.specimenId, x.version), label: join(say(label(TUBE, x.specimenTypeCode), ctx.lang), xs.length > 1 ? `${i + 1}/${xs.length}` : '') }));
}
const version = (v: string): R => (/^\d+$/.test(v) ? { expectedVersion: Number(v) } : {});
const LABEL_NO = /^LAB[A-HJ-NP-Z2-9]{10}$/;
const labelCheck = (v: string): Bi[] => (LABEL_NO.test(v.trim().toUpperCase()) ? [] : ['The label number starts with LAB and has 13 characters. Read it again on the tube.|Le numéro commence par LAB et compte 13 caractères. Relisez-le sur le tube.']);

const CONTAINERS: Bi[] = ['EDTA', 'Heparin|Héparine', 'Citrate', 'Plain|Sec', 'Fluoride|Fluorure', 'Urine|Urines', 'Swab|Écouvillon', 'Other|Autre'];
const collect: FormWire = {
  needs: ['lab:specimen'],
  note: 'Check at least two identifiers with the patient, then read the number on the label.|Vérifiez au moins deux identifiants avec le patient, puis lisez le numéro sur l’étiquette.',
  fields: [
    { l: 'Sample|Échantillon', ty: 'select', req: true, options: (ctx, row) => sampleOptions(ctx, s(row?.id), ['AWAITING_COLLECTION']) },
    tick('Identity checked: name|Identité vérifiée : nom', false), tick('Identity checked: date of birth|Identité vérifiée : date de naissance', false),
    tick('Identity checked: record number|Identité vérifiée : numéro de dossier', false), tick('Identity checked: national card|Identité vérifiée : carte nationale', false),
    { l: 'Read the label number back|Relire le numéro d’étiquette', ty: 'text', req: true },
    { l: 'Tube|Tube', ty: 'select', req: true, o: CONTAINERS },
    { l: 'Collected at|Prélevé à', ty: 'datetime', req: true },
    { l: 'Comment|Commentaire', ty: 'textarea' },
  ],
  initial: async (ctx, row) => { const o = await sampleOptions(ctx, s(row?.id), ['AWAITING_COLLECTION']).catch(() => []); return { ...(o.length === 1 ? { 0: o[0].value } : {}), 7: nowTyped() }; },
  check: (v) => [
    ...(['1', '2', '3', '4'].filter((k) => v[k] === 'yes').length < 2 ? ['Check at least two identifiers.|Vérifiez au moins deux identifiants.'] : []),
    ...labelCheck(v[5] ?? ''), ...notFuture(v[7] ?? ''),
  ],
  async submit({ values: v, key, ctx }) {
    const [id, ver] = unpack(v[0]);
    const checked = (['NAME', 'BIRTH_DATE', 'HOSPITAL_NUMBER', 'NATIONAL_ID'] as const).filter((_, i) => v[i + 1] === 'yes');
    await labPost(`specimens/${seg(id)}/collect`, {
      identifiersVerified: checked, labelReadback: v[5].trim().toUpperCase(), containerCode: v[6].toUpperCase(), collectedAt: instant(v[7], ctx.lang),
      ...version(ver), ...(v[8] ? { comment: v[8].replace(/\s+/g, ' ').slice(0, 400) } : {}),
    }, key);
    return sent('Collection recorded. The sample can go to the bench.|Prélèvement enregistré. L’échantillon peut aller au laboratoire.');
  },
};
const accept: FormWire = {
  needs: ['lab:specimen'],
  title: 'Accept the request|Accepter la demande', submitLabel: 'Accept|Accepter',
  note: 'The laboratory takes the request and the labels are made.|Le laboratoire prend la demande et les étiquettes sont créées.', fields: [],
  async submit({ row, key }) { await labPost(`orders/${seg(s(row?.id))}/accept`, version(s(rawOf(row).version)), key); return sent('Request accepted. The samples can be collected.|Demande acceptée. Les prélèvements peuvent se faire.'); },
};
const giveBack: FormWire = {
  needs: ['lab:specimen'],
  title: 'Return to the doctor|Renvoyer au médecin', submitLabel: 'Return|Renvoyer',
  fields: [{ l: 'Reason|Motif', ty: 'select', req: true, o: ['Information missing|Information manquante', 'Wrong test|Mauvais examen', 'Asked twice|Demande en double', 'Test not available|Examen indisponible'] }, { l: 'Note', ty: 'textarea' }],
  check: (v) => (v[1]?.trim() && v[1].trim().length < 3 ? [REASON_CHECK] : []),
  async submit({ values: v, row, key }) {
    await labPost(`orders/${seg(s(row?.id))}/return`, { reasonCode: reasonCode(v[0]), ...(v[1] ? { note: v[1].slice(0, 300) } : {}), ...version(s(rawOf(row).version)) }, key);
    return sent('Returned to the doctor who asked.|Renvoyée au médecin demandeur.');
  },
};

/** Reasons the hospital accepts for refusing a sample. */
const rejectOptions = async (ctx: Ctx): Promise<Option[]> => { void ctx; return (await rejectionReasons()).map((x) => ({ value: x.reasonCode, label: x.display || words(x.reasonCode) })); };
/** The sample of a bench line: the line itself, or the collected samples of its request. */
const benchSample = async (ctx: Ctx, row: WireRow | null): Promise<Option[]> => {
  const x = rawOf(row);
  return x.specimenId ? [{ value: pack(x.specimenId, ''), label: say(label(TUBE, x.specimenTypeCode), ctx.lang) }] : sampleOptions(ctx, s(x.orderId), ['COLLECTED', 'RECEIVED']);
};
const firstSample = async (ctx: Ctx, row: WireRow | null): Promise<Record<string, string>> => { const o = await benchSample(ctx, row).catch(() => []); return o.length === 1 ? { 0: o[0].value } : {}; };
const receive: FormWire = {
  needs: ['lab:specimen'],
  fields: [
    { l: 'Sample|Échantillon', ty: 'select', req: true, options: benchSample }, { l: 'Read the label number back|Relire le numéro d’étiquette', ty: 'text', req: true },
    tick('Condition: good|État : bon'),
  ],
  initial: firstSample, check: (v) => labelCheck(v[1] ?? ''),
  async submit({ values: v, key }) {
    const [id, ver] = unpack(v[0]);
    await labPost(`specimens/${seg(id)}/receive`, { labelReadback: v[1].trim().toUpperCase(), conditionAcceptable: true, ...version(ver) }, key);
    return sent('Sample received on the bench.|Échantillon réceptionné.');
  },
};
const reject: FormWire = {
  needs: ['lab:specimen'],
  note: 'A new sample is asked for by itself.|Un nouveau prélèvement est demandé automatiquement.',
  fields: [{ l: 'Sample|Échantillon', ty: 'select', req: true, options: benchSample }, { l: 'Reason|Motif', ty: 'select', req: true, options: rejectOptions }, { l: 'Note', ty: 'textarea' }],
  initial: firstSample,
  async submit({ values: v, key }) {
    const [id, ver] = unpack(v[0]);
    await labPost(`specimens/${seg(id)}/reject`, { reasonCode: v[1], ...(v[2] ? { note: v[2].slice(0, 300) } : {}), ...version(ver) }, key);
    return sent('Sample refused. A new one must be collected.|Échantillon refusé. Un nouveau prélèvement est nécessaire.');
  },
};
/** "Receive a sample" from the page: the request is chosen by its patient, then the label is read on the tube. */
const receivePage: FormWire = {
  needs: ['lab:specimen'],
  fields: [
    {
      l: 'Request|Demande', ty: 'select', req: true, options: async (ctx) => {
        const xs = urgentFirst(await orders('COLLECTED')); const name = await patientNames(xs.map((x) => x.patientId), ctx.lang);
        return xs.map((x) => ({ value: s(x.orderId), label: join(name(x.patientId), testsOf(x)) }));
      },
    },
    { l: 'Sample number or barcode|Numéro ou code-barres', ty: 'text', req: true },
    { l: 'Condition|État', ty: 'select', req: true, o: ['Acceptable', 'Not acceptable|Non acceptable'] },
    { l: 'Why it is refused|Motif du refus', ty: 'select', req: true, options: rejectOptions, when: (v) => v[2] === 'Not acceptable' },
  ],
  check: (v) => labelCheck(v[1] ?? ''),
  async submit({ values: v, key, ctx }) {
    const no = v[1].trim().toUpperCase();
    const sp = (await orderDetail(v[0])).specimens.find((x) => x.accessionNo === no) ?? stop('This number is not a sample of the request you chose. Check the tube and the request.|Ce numéro n’est pas un échantillon de la demande choisie. Vérifiez le tube et la demande.', ctx.lang);
    // No version is sent: it changes with the first send, and the same entry must stay the same when sent again.
    if (v[2] === 'Acceptable') await labPost(`specimens/${seg(sp.specimenId)}/receive`, { labelReadback: no, conditionAcceptable: true }, key);
    else await labPost(`specimens/${seg(sp.specimenId)}/reject`, { reasonCode: v[3] }, key);
    return sent(v[2] === 'Acceptable' ? 'Sample received on the bench.|Échantillon réceptionné.' : 'Sample refused. A new one must be collected.|Échantillon refusé. Un nouveau prélèvement est nécessaire.');
  },
};

// ---------------------------------------------------------------- the bench
const bench = async (): Promise<R[]> => urgentFirst((await labGet<{ specimens?: R[] }>('worklist')).specimens ?? []);
async function benchRows(xs: R[], ctx: Ctx): Promise<WireRow[]> {
  const name = await patientNames(xs.map((x) => x.patientId), ctx.lang);
  return xs.map((x) => ({
    id: s(x.specimenId), title: name(x.patientId), sub: join(testsOf(x), say(label(TUBE, x.specimenTypeCode), ctx.lang), s(x.accessionNo)),
    urgent: goesFirst(x.priority), status: s(x.priority) !== 'ROUTINE' ? { label: label(PRIORITY, x.priority), tone: priorityTone(x.priority) } : { label: n(x.enteredResults) ? 'Results started|Résultats commencés' : 'On the bench|En cours', tone: 'info' },
    facts: [
      ['Sample number|Numéro d’échantillon', s(x.accessionNo)], ['Record number|Numéro de dossier', s(x.patientRecordNumber)], ['Sex and age|Sexe et âge', who(x, ctx.lang)],
      ['Tests|Examens', testsOf(x)], ['Received|Réceptionné', when(x.receivedAt, ctx.lang)], ['Results entered|Résultats saisis', n(x.enteredResults)], ['Results validated|Résultats validés', n(x.verifiedResults)],
    ],
    raw: x,
  }));
}
const openOrder = { needs: ['lab:read'], kind: 'open' as const, href: (row: WireRow | null) => `/(staff)/lab/${encodeURIComponent(s(rawOf(row).orderId))}` };

/** The lines still to fill for one sample, with the unit the hospital uses for each. */
async function missingLines(row: WireRow | null): Promise<Option[]> {
  const x = rawOf(row);
  const [o, tests, entered, ranges] = await Promise.all([orderDetail(s(x.orderId)), testCatalogue().catch(() => []), orderResults(s(x.orderId)).catch(() => []), labGet<{ versions?: R[] }>('config/REFERENCE_INTERVAL').then((r) => r.versions ?? [], () => [] as R[])]);
  const unitOf = (test: string, analyte: string) => { const u = new Set(ranges.filter((r) => s(r.status) === 'ACTIVE' && s(r.analyteCode) === analyte && (!s(r.testCode) || s(r.testCode) === test)).map((r) => s(r.unit)).filter(Boolean)); return u.size === 1 ? [...u][0] : ''; };
  const name = (code: string) => tests.find((t) => t.testCode === code)?.display || analyte(code);
  // Only the tests made on this kind of sample: the line names every test of the request. A value entered already waits for its validation.
  const kindOf = (code: string) => tests.find((t) => t.testCode === code)?.specimenTypeCode;
  const fits = (code: string) => !s(x.specimenTypeCode) || !kindOf(code) || kindOf(code) === s(x.specimenTypeCode);
  const typed = (test: string, analyte: string) => entered.some((r) => r.status === 'ENTERED' && r.testCode === test && r.analyteCode === analyte);
  return o.panels.filter((p) => fits(p.testCode)).flatMap((p) => (p.missingAnalytes ?? p.requiredAnalytes ?? []).filter((a) => !typed(p.testCode, a)).map((a) => {
    const unit = unitOf(p.testCode, a);
    return { value: pack(p.testCode, a, unit), label: `${name(p.testCode)} · ${analyte(a)}${unit ? ` (${unit})` : ''}` };
  }));
}
const LONG: Bi = 'Keep it under 400 letters.|Restez sous 400 lettres.';
const enter: FormWire = {
  needs: ['lab:result_enter'],
  note: 'One line at a time. Somebody validates it before the doctor sees it.|Une ligne à la fois. Quelqu’un la valide avant que le médecin la voie.',
  fields: [
    { l: 'Test|Examen', ty: 'select', req: true, options: (_, row) => missingLines(row) },
    { l: 'Kind of result|Type de résultat', ty: 'select', req: true, o: ['A number|Un nombre', 'Words|Du texte', 'Not done|Non fait'] },
    { l: 'Result value|Valeur du résultat', ty: 'text', req: true, hint: 'For a test not done, write why.|Pour un examen non fait, écrivez pourquoi.' },
    { l: 'Unit|Unité', ty: 'text', when: (v) => v[1] === 'A number', hint: 'Leave empty to use the unit shown beside the test.|Laissez vide pour utiliser l’unité indiquée à côté de l’examen.' },
    { l: 'Measured at|Mesuré à', ty: 'datetime', req: true },
    // The service asks for it while a machine of the laboratory is stopped by a failed control.
    { l: 'Method, if done by hand|Méthode, si fait à la main', ty: 'text', when: (v) => v[1] !== 'Not done' },
  ],
  initial: async (_, row) => { const o = await missingLines(row).catch(() => []); return { ...(o.length === 1 ? { 0: o[0].value } : {}), 1: 'A number', 4: nowTyped() }; },
  check: (v) => [
    ...(v[1] === 'Not done' && !reasonCode(v[2] ?? '') ? [REASON_CHECK] : []), ...(v[1] === 'Words' && (v[2] ?? '').length > 400 ? [LONG] : []),
    ...(v[1] === 'A number' && !/^-?\d+(\.\d+)?$/.test(digits(v[2] ?? '')) ? ['Write the value as a number, or choose “Words”.|Écrivez la valeur en chiffres, ou choisissez « Du texte ».'] : []),
    ...(v[1] === 'A number' && !v[3]?.trim() && !unpack(v[0])[2] ? ['Write the unit of the value.|Écrivez l’unité de la valeur.'] : []), ...notFuture(v[4] ?? ''),
    ...(v[1] !== 'Not done' && v[5]?.trim() && !reasonCode(v[5]) ? ['Write the method in a few words.|Écrivez la méthode en quelques mots.'] : []),
  ],
  async submit({ values: v, row, key, ctx }) {
    const [testCode, analyteCode, usual] = unpack(v[0]);
    const isNo = v[1] === 'A number';
    await labPost(`specimens/${seg(s(rawOf(row).specimenId))}/results`, {
      testCode, analyteCode, valueKind: isNo ? 'QUANTITY' : v[1] === 'Words' ? 'TEXT' : 'NOT_PERFORMED', value: isNo ? digits(v[2]) : v[1] === 'Words' ? v[2] : reasonCode(v[2]), observedAt: instant(v[4], ctx.lang),
      ...(isNo ? { unit: (v[3] || usual).replace(/\s+/g, '') } : {}),
      ...(v[1] !== 'Not done' && v[5]?.trim() ? { methodCode: reasonCode(v[5]) } : {}),
    }, key);
    return sent('Result saved. It waits to be validated.|Résultat enregistré. Il attend la validation.');
  },
};

// ---------------------------------------------------------------- validation
const WAITS: Record<string, [Bi, Tone]> = { ACCEPTANCE: ['From an analyser: accept first|Automate : à accepter', 'info'], VALIDATION: ['To validate|À valider', 'warn'], CORRECTED_REPORT: ['Corrected report to release|Compte rendu corrigé à publier', 'warn'] };
const NOT_CHECKED: Record<string, Bi> = { WORD_RESULT: 'written in words|résultat en texte', OTHER_UNIT: 'in another unit|dans une autre unité', NO_LIMIT: 'no critical limit is set|aucun seuil critique défini' };
const pending = async () => (await labGet<{ results?: R[] }>('results/pending')).results ?? [];
/** Results waiting for the next check. */
async function pendingRows(ctx: Ctx): Promise<WireRow[]> {
  const xs = await pending();
  const [name, test] = await Promise.all([patientNames(xs.map((x) => x.patientId), ctx.lang), testNames()]);
  return xs.map((x) => {
    const w = WAITS[s(x.waitingFor)] ?? WAITS.VALIDATION;
    const before = s(x.replacedValueNumeric) || s(x.replacedValueText);
    return {
      id: s(x.resultId), title: name(x.patientId), sub: join(`${test(x.testCode)} · ${analyte(x.analyteCode)}: ${valueOf(x, ctx.lang)}`, s(x.interpretation) ? say(label(FLAG, x.interpretation), ctx.lang) : ''),
      status: isCritical(x.interpretation) ? { label: label(FLAG, x.interpretation), tone: 'bad' } : { label: w[0], tone: w[1] },
      facts: [
        ['Record number|Numéro de dossier', s(x.patientRecordNumber)], ['Sex and age|Sexe et âge', who(x, ctx.lang)], ['Test|Examen', `${test(x.testCode)} · ${analyte(x.analyteCode)}`],
        ['Result|Résultat', valueOf(x, ctx.lang)], ['Compared with the limits|Comparé aux limites', s(x.interpretation) ? say(label(FLAG, x.interpretation), ctx.lang) : ''],
        ['Critical limit|Seuil critique', s(x.criticalCheck) === 'NOT_EVALUATED' ? `${say('Not checked by the system|Non vérifié par le système', ctx.lang)}: ${say(label(NOT_CHECKED, x.criticalCheckReason), ctx.lang)}` : ''],
        ['Corrects|Corrige', before], ['Entered|Saisi', when(x.enteredAt, ctx.lang)], ['Next step|Étape suivante', say(w[0], ctx.lang)],
      ],
      raw: x,
    };
  });
}
/** Releases the order's report once every result is validated. What stops it is told; the validation itself stays done. */
async function releaseIfReady(orderId: string, correction: boolean, key: string): Promise<Bi> {
  if (correction) return 'Validated. Now release the corrected report from this list.|Validé. Publiez maintenant le compte rendu corrigé depuis cette liste.';
  const o = await labGet(`orders/${seg(orderId)}`);
  if (s(o.status) !== 'VERIFIED') return 'Validated. The report goes out when the other results of this request are validated.|Validé. Le compte rendu part quand les autres résultats de cette demande sont validés.';
  if (s(o.latestReportId)) return 'Validated and released.|Validé et publié.';
  try { await labPost(`orders/${seg(orderId)}/report`, {}, key); } catch (e) {
    const c = status(e);
    if (c < 400 || c >= 500) throw e;
    return 'Validated. The report is not released yet: release it on the Results page, or ask somebody who may.|Validé. Le compte rendu n’est pas encore publié : publiez-le depuis la page Résultats, ou demandez à une personne autorisée.';
  }
  return 'Validated and released.|Validé et publié.';
}
const validate: FormWire = {
  needs: ['lab:verify'],
  check: (v) => (v[0] === 'No' ? ['Check the request and the quality control first, or send the result back.|Vérifiez d’abord la demande et le contrôle qualité, ou renvoyez le résultat.'] : []),
  async submit({ row, key }) {
    const x = rawOf(row);
    await labPost(`results/${seg(s(x.resultId))}/verifications`, { decision: 'VERIFIED' }, key);
    return sent(await releaseIfReady(s(x.orderId), !!s(x.amendsResultId), stepKey(key, 1)));
  },
};
const sendBack: FormWire = {
  needs: ['lab:verify'],
  check: (v) => ((v[0] ?? '').trim().length < 3 ? [REASON_CHECK] : []),
  async submit({ values: v, row, key }) { await labPost(`results/${seg(s(rawOf(row).resultId))}/verifications`, { decision: 'RETURNED', note: v[0].slice(0, 300) }, key); return sent('Sent back to the bench.|Renvoyé à la paillasse.'); },
};
/** The record keeps the NAME of the person told, as the web does: it is read and printed as it was written. */
export const toldName = (xs: Option[]): Option[] => xs.map((x) => ({ value: x.label, label: x.label }));
export const TOLD: WireField = { l: 'Critical result: who you told|Résultat critique : personne informée', ty: 'select', options: async (ctx) => toldName(await staffOptions()(ctx)) };
const acceptInbound: FormWire = {
  needs: ['lab:result_enter', 'lab:verify'],
  title: 'Accept the analyser result|Accepter le résultat d’automate', submitLabel: 'Accept|Accepter',
  fields: [tick('Checked against the sample and the request|Vérifié avec l’échantillon et la demande'), TOLD, { l: 'Note', ty: 'textarea' }],
  check: (v, _, row) => (isCritical(rawOf(row).interpretation) && !v[1] ? ['This result is critical: say who you told.|Ce résultat est critique : indiquez la personne informée.'] : []),
  async submit({ values: v, row, key }) {
    await labPost(`results/${seg(s(rawOf(row).resultId))}/accept`, { ...(v[2] ? { note: v[2].slice(0, 300) } : {}), ...(v[1] && isCritical(rawOf(row).interpretation) ? { criticalToldTo: v[1] } : {}) }, key);
    return sent('Accepted. It can be validated.|Accepté. Il peut être validé.');
  },
};
const latestReport = async (orderId: string) => (await orderReports(orderId)).sort((a, b) => n(b.reportVersion) - n(a.reportVersion)).slice(0, 1);
const reportOptions = async (ctx: Ctx, row: WireRow | null): Promise<Option[]> => (await latestReport(s(rawOf(row).orderId))).map((r) => ({ value: r.reportId, label: `${say('Report|Compte rendu', ctx.lang)} ${s(r.reportVersion)} · ${when(r.releasedAt, ctx.lang)}` }));
const releaseCorrected: FormWire = {
  needs: ['lab:amend'],
  title: 'Release the corrected report|Publier le compte rendu corrigé', submitLabel: 'Release|Publier',
  fields: [{ l: 'Report to replace|Compte rendu à remplacer', ty: 'select', req: true, options: reportOptions }, { l: 'Note for the doctor|Note pour le médecin', ty: 'textarea' }],
  initial: async (ctx, row): Promise<Record<string, string>> => { const o = await reportOptions(ctx, row).catch(() => []); return o.length ? { 0: o[0].value } : {}; },
  async submit({ values: v, row, key }) { await amendReport(v[0], s(rawOf(row).amendmentReasonCode) || 'CORRECTION', v[1], key); return sent('Corrected report released. The first one stays on record.|Compte rendu corrigé publié. Le premier reste au dossier.'); },
};
const waits = (w: string) => (row: WireRow) => (s(rawOf(row).waitingFor) || 'VALIDATION') === w;

// ---------------------------------------------------------------- documents
export const labReport: DocWire = {
  needs: ['lab:read'],
  kind: 'doc',
  async load(ctx, row) {
    const x = rawOf(row), id = s(x.orderId);
    const [o, rs, test, name, out] = await Promise.all([labGet(`orders/${seg(id)}`), orderResults(id) as Promise<unknown>, testNames(), patientNames([x.patientId], ctx.lang), latestReport(id).then((r) => r[0], () => undefined)]);
    // The request read alone carries neither its release nor its sample numbers on top: they are in its reports and samples.
    const released = s(out?.releasedAt) || s(o.releasedAt) || s(x.releasedAt), tubes = (Array.isArray(o.specimens) ? (o.specimens as R[]) : []).filter((p) => s(p.status) !== 'REJECTED').map((p) => s(p.accessionNo));
    const ok = (rs as R[]).filter((r) => s(r.status) === 'VERIFIED'); // a corrected value replaces the first one (AMENDED)
    return {
      number: tubes.join(', ') || s(x.accessionNo),
      facts: [
        ['Patient', name(x.patientId)], ['Record number|Numéro de dossier', s(o.patientRecordNumber) || s(x.patientRecordNumber)], ['Sex and age|Sexe et âge', who({ ...x, ...o }, ctx.lang)],
        ['Asked|Demandé', when(o.requestedAt, ctx.lang)], ['Report released|Compte rendu publié', when(released, ctx.lang)],
      ],
      head: ['Test|Examen', 'Result|Résultat', 'Usual values|Valeurs usuelles', 'Remark|Remarque'],
      lines: ok.map((r) => [`${test(r.testCode)} · ${analyte(r.analyteCode)}`, valueOf(r, ctx.lang), s(r.referenceLower) || s(r.referenceUpper) ? `${s(r.referenceLower)} – ${s(r.referenceUpper)}` : '', s(r.interpretation) ? say(label(FLAG, r.interpretation), ctx.lang) : '']),
      text: [
        ...(ok.length ? [] : [say('No validated result yet.|Aucun résultat validé pour l’instant.', ctx.lang)]),
        ...(released || s(o.latestReportId) ? [] : [say('Not released: for the laboratory’s own use.|Non publié : usage interne du laboratoire.', ctx.lang)]),
      ],
    };
  },
};
const samplesDoc = (head: Bi[], line: (x: R, ctx: Ctx) => string[]): DocWire => ({
  needs: ['lab:read'],
  kind: 'doc',
  async load(ctx, row) {
    const x = rawOf(row);
    const [o, name] = await Promise.all([orderDetail(s(x.orderId)), patientNames([x.patientId], ctx.lang)]);
    const xs = o.specimens.filter((p) => p.status !== 'REJECTED') as unknown as R[];
    return {
      number: xs.map((p) => s(p.accessionNo)).join(', '), head, lines: xs.map((p) => line(p, ctx)),
      facts: [['Patient', name(x.patientId)], ['Record number|Numéro de dossier', s(x.patientRecordNumber)], ['Tests|Examens', testsOf(x)], ['Priority|Priorité', say(label(PRIORITY, x.priority), ctx.lang)]],
      text: xs.length ? [] : [say('No label yet: accept the request first.|Pas encore d’étiquette : acceptez d’abord la demande.', ctx.lang)],
    };
  },
});
const sampleLabel = samplesDoc(['Label number|Numéro d’étiquette', 'Sample|Échantillon', 'Collected|Prélevé'], (p, ctx) => [s(p.accessionNo), say(label(TUBE, p.specimenTypeCode), ctx.lang), when(p.collectedAt, ctx.lang)]);
const dispatchList = samplesDoc(['Label number|Numéro d’étiquette', 'Sample|Échantillon', 'Collected by|Prélevé par', 'Collected|Prélevé'], (p, ctx) => [s(p.accessionNo), say(label(TUBE, p.specimenTypeCode), ctx.lang), s(p.collectedByName), when(p.collectedAt, ctx.lang)]);
const benchList: DocWire = {
  needs: ['lab:read'],
  kind: 'doc',
  async load(ctx) {
    const rows = await benchRows(await bench(), ctx);
    return {
      head: ['Sample number|Numéro d’échantillon', 'Patient', 'Tests|Examens', 'Priority|Priorité', 'Received|Réceptionné'],
      lines: rows.map((r) => { const x = rawOf(r); return [s(x.accessionNo), r.title, testsOf(x), say(label(PRIORITY, x.priority), ctx.lang), when(x.receivedAt, ctx.lang)]; }),
      totals: [['Samples|Échantillons', String(rows.length)]],
    };
  },
};

// ---------------------------------------------------------------- critical results
const criticals = async () => (await labGet<{ notifications?: R[] }>('critical/open')).notifications ?? [];
export const HOW: Bi[] = ['Telephone|Téléphone', 'In person|En personne', 'Pager|Bip', 'Secure message|Message sécurisé'];
export const HOW_CODE: Record<string, string> = { Telephone: 'PHONE', 'In person': 'IN_PERSON', Pager: 'PAGER', 'Secure message': 'SECURE_MESSAGE' };
export const ANSWER: Bi[] = ['Reached|Joint', 'No answer|Pas de réponse', 'Left a message|Message laissé', 'Wrong number|Mauvais numéro'];
export const ANSWER_CODE: Record<string, string> = { Reached: 'REACHED', 'No answer': 'NO_ANSWER', 'Left a message': 'LEFT_MESSAGE', 'Wrong number': 'WRONG_CONTACT' };
const same = (a: string, b: string) => { const f = (t: string) => digits(t).toLowerCase().replace(/[^a-z0-9.+-]/g, ''); const x = f(a), y = f(b); return x === y || (x !== '' && y !== '' && Number(x) === Number(y)); };
/** The value to hear read back; empty when it was withdrawn since, as there is no value left to compare. */
const critValue = (x: R) => (s(x.replacedByValue) ? (s(x.replacedByKind) === 'NOT_PERFORMED' ? '' : s(x.replacedByValue)) : s(x.value));
/** The value to announce with its own unit: the new one when the first was replaced since. */
export const critText = (x: R, lang: Lang) => valueOf(s(x.replacedByValue) ? { valueKind: x.replacedByKind, valueText: x.replacedByValue, unit: x.replacedByUnit } : { valueText: x.value, unit: x.unit }, lang);
const CRIT_STATE: Record<string, Bi> = { NOT_VALIDATED: 'Not yet|Pas encore', REPLACED: 'This value was replaced or withdrawn|Cette valeur a été remplacée ou retirée' };
/** "This value was replaced or withdrawn", "Not yet" validated, or nothing to say. */
export const critState = (x: R, lang: Lang) => say(CRIT_STATE[s(x.resultState)] ?? '', lang);
async function criticalRows(ctx: Ctx): Promise<WireRow[]> {
  const xs = await criticals();
  const [name, test, staff] = await Promise.all([patientNames(xs.map((x) => x.patientId), ctx.lang), testNames(), staffNames()]);
  return xs.map((x) => ({
    id: s(x.notificationId), title: name(x.patientId), sub: join(`${test(x.testCode)} · ${analyte(x.analyteCode)}: ${critText(x, ctx.lang)}`, when(x.createdAt, ctx.lang)),
    status: x.escalatedAt ? { label: 'Overdue|En retard', tone: 'bad' } : { label: 'To tell|À annoncer', tone: 'bad' },
    facts: [
      ['Result|Résultat', critText(x, ctx.lang)], ['Compared with the limits|Comparé aux limites', say(label(FLAG, x.interpretation), ctx.lang)],
      ['Validated|Validé', say(CRIT_STATE[s(x.resultState)] ?? 'Yes|Oui', ctx.lang)], ['Doctor to tell|Médecin à informer', s(x.outsideDoctorName) ? join(s(x.outsideDoctorName), s(x.outsideDoctorPhone)) : staff(x.recipientId)],
      ['Tell before|À annoncer avant', when(x.dueAt, ctx.lang)], ['Calls so far|Appels déjà faits', n(x.attempts)],
    ],
    raw: x,
  }));
}
/** Reached with the value read back: the acknowledgement records the call too, in one step. Any other answer is a call on the record. */
async function tell(x: R, v: { who: string; how: string; answer: string; back: string }, key: string): Promise<Bi> {
  const reached = v.answer === 'Reached', methodCode = HOW_CODE[v.how];
  if (reached && v.back && x.canRecordPhoneAcknowledgement === true) {
    await labPost(`critical/${seg(s(x.notificationId))}/acknowledge`, { readBackConfirmed: true, methodCode, reachedStaffId: v.who }, key);
    return 'Call recorded. The result was read back and is closed.|Appel enregistré. Le résultat a été relu et l’alerte est close.';
  }
  await labPost(`critical/${seg(s(x.notificationId))}/attempts`, { methodCode, outcomeCode: ANSWER_CODE[v.answer], ...(reached ? { reachedStaffId: v.who } : {}) }, key);
  return reached ? 'Call recorded. The doctor still has to confirm the result.|Appel enregistré. Le médecin doit encore confirmer le résultat.' : 'Call recorded. Try again soon.|Appel enregistré. Réessayez bientôt.';
}
const READ_WRONG: Bi = 'The value read back is not the value on the record. Ask them to read it again.|La valeur relue n’est pas celle du dossier. Faites-la relire.';
/**
 * A paper request comes from a doctor outside the hospital, who is kept under the person who entered it. That doctor is offered by name, unless
 * the hospital asks a colleague of that person to record the call.
 */
export const outsideDoctors = (xs: R[]): Option[] => xs.filter((x) => s(x.outsideDoctorName) && s(x.recipientId) && x.callNeedsColleague !== true).map((x) => ({ value: s(x.recipientId), label: join(s(x.outsideDoctorName), s(x.outsideDoctorPhone)) }));
const toldOptions = async (ctx: Ctx, row: WireRow | null): Promise<Option[]> => {
  const out = outsideDoctors([rawOf(row)]);
  return [...out, ...(await staffOptions()(ctx)).filter((o) => !out.some((d) => d.value === o.value))];
};
const phone: FormWire = {
  needs: ['lab:critical_call'],
  fields: [
    { l: 'Answer|Réponse', ty: 'select', req: true, o: ANSWER }, { l: 'Who you told|Personne informée', ty: 'select', req: true, options: toldOptions, when: (v) => v[0] === 'Reached' },
    { l: 'How|Moyen', ty: 'select', req: true, o: HOW }, { l: 'Value read back|Valeur relue', ty: 'text', req: true, when: (v) => v[0] === 'Reached' },
  ],
  initial: () => ({ 2: 'Telephone' }),
  check: (v, _, row) => (v[0] === 'Reached' && critValue(rawOf(row)) && !same(v[3] ?? '', critValue(rawOf(row))) ? [READ_WRONG] : []),
  async submit({ values: v, row, key }) { return sent(await tell(rawOf(row), { who: v[1], how: v[2], answer: v[0], back: v[3] }, key)); },
};
/** On the page the alert is not chosen yet: each outside doctor carries the alert they belong to, so the doctor of another patient is refused. */
const calledOptions = async (ctx: Ctx): Promise<Option[]> => {
  const [xs, staff] = await Promise.all([criticals(), staffOptions()(ctx)]);
  return [...xs.filter((x) => x.canRecordCall !== false).flatMap((x) => outsideDoctors([x]).map((o) => ({ value: pack(o.value, x.notificationId), label: o.label }))), ...staff];
};
const OTHER_DOCTOR: Bi = 'This doctor did not ask for this result. Choose the right person.|Ce médecin n’a pas demandé ce résultat. Choisissez la bonne personne.';
/** The page's own button: the alert is chosen first. The choice carries the value and whether the laboratory may close it. */
const escalate: FormWire = {
  needs: ['lab:critical_call'],
  fields: [
    {
      l: 'Critical result|Résultat critique', ty: 'select', req: true,
      options: async (ctx) => (await criticalRows(ctx)).filter((r) => rawOf(r).canRecordCall !== false).map((r) => { const x = rawOf(r); return { value: pack(x.notificationId, critValue(x), x.canRecordPhoneAcknowledgement === true ? 'yes' : ''), label: join(r.title, r.sub) }; }),
    },
    { l: 'Answer|Réponse', ty: 'select', req: true, o: ANSWER }, { l: 'Who was called|Personne appelée', ty: 'select', req: true, options: calledOptions, when: (v) => v[1] === 'Reached' },
    { l: 'How|Moyen', ty: 'select', req: true, o: HOW }, { l: 'Value read back|Valeur relue', ty: 'text', req: true, when: (v) => v[1] === 'Reached' },
  ],
  initial: () => ({ 3: 'Telephone' }),
  check: (v) => (v[1] !== 'Reached' ? [] : [
    ...(unpack(v[2] ?? '')[1] && unpack(v[2])[1] !== unpack(v[0])[0] ? [OTHER_DOCTOR] : []), ...(unpack(v[0])[1] && !same(v[4] ?? '', unpack(v[0])[1]) ? [READ_WRONG] : []),
  ]),
  async submit({ values: v, key }) { const [id, , may] = unpack(v[0]); return sent(await tell({ notificationId: id, canRecordPhoneAcknowledgement: may === 'yes' }, { who: unpack(v[2] ?? '')[0] || v[2], how: v[3], answer: v[1], back: v[4] }, key)); },
};

// ---------------------------------------------------------------- results: release and correct
const main = (x: R): R => ({ valueKind: x.mainResultValueKind, valueNumeric: x.mainResultValueNumeric, valueText: x.mainResultValueText, unit: x.mainResultUnit, ...((x.mainResult ?? {}) as R) });
const mainFlag = (x: R) => s(x.mainResultInterpretation) || s(((x.mainResult ?? {}) as R).interpretation);
const reportOut = (x: R) => !!s(x.latestReportId) || !!s(x.releasedAt);
const resultTags = (x: R) => [
  ...(s(x.status) === 'PROCESSED' ? ['To validate'] : []), ...(s(x.status) === 'VERIFIED' && !reportOut(x) ? ['To release'] : []), ...(reportOut(x) ? ['Released'] : []), ...(isCritical(mainFlag(x)) ? ['Critical'] : []),
];
const withResults = async () => (await orders()).filter((x) => ['PROCESSED', 'VERIFIED'].includes(s(x.status)));
async function resultRows(ctx: Ctx): Promise<WireRow[]> {
  const rows = await orderRows(await withResults(), ctx, resultTags);
  return rows.map((r) => {
    const x = rawOf(r), v = valueOf(main(x), ctx.lang), f = flag(mainFlag(x));
    return {
      ...r, sub: join(testsOf(x), v), facts: [...(r.facts ?? []), ['Main result|Résultat principal', v]],
      status: isCritical(mainFlag(x)) && f ? f : reportOut(x) ? { label: 'Released|Libéré', tone: 'ok' } : s(x.status) === 'VERIFIED' ? { label: 'To release|À libérer', tone: 'warn' } : r.status,
    };
  });
}
const release: FormWire = {
  needs: ['lab:release'],
  fields: [
    { l: 'Patient', ty: 'select', req: true, options: (ctx, row) => only(row, () => ({ value: s(row?.id), label: s(row?.title) }), async () => (await resultRows(ctx)).filter((r) => r.tags?.includes('To release')).map((r) => ({ value: r.id, label: join(r.title, testsOf(rawOf(r))) }))) },
    { l: 'Checked against previous results|Comparé aux résultats antérieurs', ty: 'select', req: true, o: YES_NO },
  ],
  initial: (_, row): Record<string, string> => (row ? { 0: row.id } : {}),
  check: (v) => (v[1] === 'No' ? ['Compare with the previous results before releasing.|Comparez aux résultats antérieurs avant de publier.'] : []),
  async submit({ values: v, key }) { await labPost(`orders/${seg(v[0])}/report`, {}, key); return sent('Report released to the doctor.|Compte rendu publié pour le médecin.'); },
};
const correct: FormWire = {
  needs: ['lab:amend'],
  title: 'Correct a released result|Corriger un résultat', submitLabel: 'Send the correction|Envoyer la correction',
  note: 'The first result stays on record. The correction must be validated, then the corrected report is released.|Le premier résultat reste au dossier. La correction doit être validée, puis le compte rendu corrigé publié.',
  fields: [
    {
      l: 'Result|Résultat', ty: 'select', req: true, options: async (ctx, row) => {
        const [rs, test] = await Promise.all([orderResults(s(rawOf(row).orderId)) as Promise<unknown>, testNames()]);
        return (rs as R[]).filter((r) => s(r.status) === 'VERIFIED' && s(r.observedAt)).map((r) => ({ value: pack(r.resultId, r.testCode, r.analyteCode, r.valueKind, r.unit, r.methodCode, r.observedAt), label: `${test(r.testCode)} · ${analyte(r.analyteCode)}: ${valueOf(r, ctx.lang)}` }));
      },
    },
    { l: 'New value|Nouvelle valeur', ty: 'text', req: true }, { l: 'Why|Motif', ty: 'textarea', req: true },
  ],
  check: (v) => [
    ...(reasonCode(v[2] ?? '') && (unpack(v[0])[3] !== 'NOT_PERFORMED' || reasonCode(v[1] ?? '')) ? [] : [REASON_CHECK]), ...(unpack(v[0])[3] === 'TEXT' && (v[1] ?? '').length > 400 ? [LONG] : []),
    ...(unpack(v[0])[3] === 'QUANTITY' && !/^-?\d+(\.\d+)?$/.test(digits(v[1] ?? '')) ? ['Write the new value as a number.|Écrivez la nouvelle valeur en chiffres.'] : []),
  ],
  async submit({ values: v, key }) {
    const [resultId, testCode, analyteCode, valueKind, unit, methodCode, observedAt] = unpack(v[0]);
    await amendResult({ resultId, testCode, analyteCode, valueKind: valueKind || 'QUANTITY', unit, methodCode, observedAt, status: 'VERIFIED' }, reasonCode(v[2]), valueKind === 'QUANTITY' ? digits(v[1]) : valueKind === 'NOT_PERFORMED' ? reasonCode(v[1]) : v[1], unit, key);
    return sent('Correction sent. Somebody now validates it. Tell the doctor.|Correction envoyée. Quelqu’un doit la valider. Prévenez le médecin.');
  },
};

// ---------------------------------------------------------------- analysers
async function analyserRows(ctx: Ctx): Promise<WireRow[]> {
  const [subs, msgs] = await Promise.all([
    labGet<{ submissions?: R[] }>('results/submissions').then((r) => r.submissions ?? []), labGet<{ messages?: R[] }>('analyser-messages').then((r) => r.messages ?? []),
  ]);
  const [name, test] = await Promise.all([patientNames(subs.map((x) => x.patientId), ctx.lang), testNames()]);
  const M: Record<string, [Bi, Tone]> = { WAITING: ['No sample found|Échantillon introuvable', 'warn'], MATCHED: ['Accepted|Accepté', 'ok'], REJECTED: ['Refused|Rejeté', 'plain'] };
  return [
    ...subs.map((x): WireRow => ({
      id: s(x.resultId), title: name(x.patientId), sub: join(`${test(x.testCode)} · ${analyte(x.analyteCode)}: ${valueOf(x, ctx.lang)}`, s(x.accessionNo)),
      status: isCritical(x.interpretation) ? flag(x.interpretation) : { label: 'To review|À vérifier', tone: 'warn' }, tags: ['To review'],
      facts: [
        ['Sample number|Numéro d’échantillon', s(x.accessionNo)], ['Record number|Numéro de dossier', s(x.patientRecordNumber)], ['Result|Résultat', valueOf(x, ctx.lang)],
        ['Previous result|Résultat précédent', s(x.previousValueNumeric) || s(x.previousValueText)], ['Usual values|Valeurs usuelles', s(x.referenceLower) || s(x.referenceUpper) ? `${s(x.referenceLower)} – ${s(x.referenceUpper)}` : ''],
        ['Analyser|Automate', words(x.sourceSystem)], ['Analyser’s note|Note de l’automate', s(x.machineNote)], ['Received|Reçu', when(x.enteredAt, ctx.lang)],
      ],
      raw: { ...x, kind: 'RESULT' },
    })),
    ...msgs.map((x): WireRow => {
      const m = M[s(x.status)] ?? M.WAITING;
      return {
        id: s(x.messageId), title: s(x.accessionNo) || say('Sample not given|Échantillon non indiqué', ctx.lang), sub: join(`${test(x.testCode)} · ${analyte(x.analyteCode)}: ${`${s(x.value)} ${s(x.unit)}`.trim()}`, words(x.sourceSystem)),
        status: { label: m[0], tone: m[1] }, tags: s(x.status) === 'WAITING' ? ['To review'] : s(x.status) === 'MATCHED' ? ['Accepted'] : [],
        facts: [['Analyser|Automate', words(x.sourceSystem)], ['Received|Reçu', when(x.receivedAt, ctx.lang)], ['How it was checked|Comment vérifié', s(x.checkedHow)], ['Reason|Motif', words(x.reasonCode)]], raw: { ...x, kind: 'MESSAGE' },
      };
    }),
  ];
}
const packed = (r: WireRow) => { const x = rawOf(r); return pack(x.kind, x.resultId || x.messageId, isCritical(x.interpretation) ? 'critical' : ''); };
/** One form for the page and for a line: a result waiting for a person, or a message whose sample was not found. */
const review: FormWire = {
  needs: ['lab:result_enter'],
  title: 'Review a result|Vérifier un résultat',
  fields: [
    { l: 'Result|Résultat', ty: 'select', req: true, options: (ctx, row) => only(row, () => ({ value: packed(row!), label: join(row!.title, row!.sub) }), async () => (await analyserRows(ctx)).filter((r) => r.tags?.includes('To review')).map((r) => ({ value: packed(r), label: join(r.title, r.sub) }))) },
    { l: 'Decision|Décision', ty: 'select', req: true, o: ['Accept|Accepter', 'Repeat|Repasser', 'Reject|Rejeter'] },
    { l: 'Sample number or barcode|Numéro ou code-barres', ty: 'text', req: true, when: (v) => unpack(v[0])[0] === 'MESSAGE' && v[1] === 'Accept' },
    { ...TOLD, req: true, when: (v) => unpack(v[0])[2] === 'critical' && v[1] === 'Accept' }, { l: 'Note', ty: 'textarea' },
  ],
  initial: (_, row): Record<string, string> => (row ? { 0: packed(row) } : {}),
  check: (v) => {
    const msg = unpack(v[0])[0] === 'MESSAGE', yes = v[1] === 'Accept';
    return [...(msg && yes ? labelCheck(v[2] ?? '') : []), ...((msg || !yes) && (v[4] ?? '').trim().length < 3 ? [msg && yes ? 'Write in the note how you checked the sample.|Écrivez dans la note comment vous avez vérifié l’échantillon.' : REASON_CHECK] : [])];
  },
  async submit({ values: v, key }) {
    const [kind, id] = unpack(v[0]), yes = v[1] === 'Accept';
    if (kind === 'MESSAGE') {
      if (yes) await labPost(`analyser-messages/${seg(id)}/match`, { accessionNo: v[2].trim().toUpperCase(), checkedHow: v[4].slice(0, 300) }, key);
      else await labPost(`analyser-messages/${seg(id)}/reject`, { reasonCode: v[1] === 'Repeat' ? 'REPEAT_REQUESTED' : reasonCode(v[4]) || 'REJECTED' }, key);
    } else if (yes) await labPost(`results/${seg(id)}/accept`, { ...(v[4] ? { note: v[4].slice(0, 300) } : {}), ...(v[3] ? { criticalToldTo: v[3] } : {}) }, key);
    else await labPost(`results/${seg(id)}/verifications`, { decision: 'RETURNED', note: `${v[1] === 'Repeat' ? 'Repeat' : 'Rejected'}: ${v[4]}`.slice(0, 300) }, key);
    return sent(yes ? 'Accepted. It can be validated.|Accepté. Il peut être validé.' : 'Not kept. Run the test again if it is needed.|Non retenu. Refaites l’examen si nécessaire.');
  },
};
const analyserList: DocWire = {
  needs: ['lab:read'],
  kind: 'doc',
  async load(ctx) { const rows = (await analyserRows(ctx)).filter((r) => r.tags?.includes('To review')); return { head: ['Patient or sample|Patient ou échantillon', 'Result|Résultat', 'State|État'], lines: rows.map((r) => [r.title, r.sub ?? '', say(r.status?.label ?? '', ctx.lang)]), totals: [['To review|À vérifier', String(rows.length)]] }; },
};

// ---------------------------------------------------------------- tests sent out
const sendouts = async () => (await labGet<{ sendouts?: R[] }>('sendouts')).sendouts ?? [];
const SENDOUT: Record<string, [Bi, Tone, string]> = { TO_SEND: ['To send|À envoyer', 'warn', 'To send'], SENT: ['Sent|Envoyé', 'info', 'Sent'], RESULT_RECEIVED: ['Result received|Résultat reçu', 'warn', 'Result received'], REVIEWED: ['Checked|Vérifié', 'ok', 'Result received'], CANCELLED: ['Cancelled|Annulé', 'plain', ''] };
async function sendoutRows(ctx: Ctx): Promise<WireRow[]> {
  const xs = await sendouts(), name = await patientNames(xs.map((x) => x.patientId), ctx.lang);
  return xs.map((x) => {
    const st = SENDOUT[s(x.status)] ?? SENDOUT.TO_SEND, ev = Array.isArray(x.events) ? (x.events as R[]) : [], left = ev.findLast((e) => s(e.courierName));
    // The oldest comes first. An answer that did not match stays in the history and the sample is "sent" again: it is not the result.
    const got = ['RESULT_RECEIVED', 'REVIEWED'].includes(s(x.status)) ? ev.findLast((e) => s(e.resultText)) : undefined;
    return {
      id: s(x.sendoutId), title: name(x.patientId), sub: join(s(x.testText), s(x.outsideLabName), s(x.resultDueOn) && ['To send', 'Sent'].includes(st[2]) ? `${say('due|attendu', ctx.lang)} ${showDate(s(x.resultDueOn), ctx.lang)}` : ''),
      status: { label: st[0], tone: st[1] }, tags: st[2] ? [st[2]] : [],
      facts: [
        ['Number|Numéro', s(x.sendoutNo)], ['Test|Examen', s(x.testText)], ['Outside laboratory|Laboratoire extérieur', s(x.outsideLabName)], ['Result due|Résultat attendu', showDate(s(x.resultDueOn), ctx.lang)],
        ['Courier|Coursier', s(left?.courierName)], ['Left|Parti', when(left?.performedAt, ctx.lang)], ['Outside result|Résultat extérieur', s(got?.resultText)], ['Their report number|Numéro de leur compte rendu', s(got?.theirReportNo)],
      ],
      raw: x,
    };
  });
}
const sendoutPick = (state: string): WireField => ({
  l: 'Send-out|Envoi', ty: 'select', req: true,
  options: (ctx, row) => only(row, () => ({ value: row!.id, label: join(row!.title, row!.sub) }), async () => (await sendoutRows(ctx)).filter((r) => s(rawOf(r).status) === state).map((r) => ({ value: r.id, label: join(r.title, r.sub) }))),
});
const mine = (_: Ctx, row: WireRow | null): Record<string, string> => (row ? { 0: row.id } : {});
const courier: FormWire = {
  needs: ['lab:specimen'],
  fields: [
    sendoutPick('TO_SEND'), { l: 'Courier|Coursier', ty: 'text', req: true }, { l: 'Box temperature|Température de la caisse', ty: 'select', req: true, o: ['Cold, 2 to 8 °C|Froid, 2 à 8 °C', 'Room temperature|Température ambiante', 'Frozen|Congelé'] },
    { l: 'Number of tubes|Nombre de tubes', ty: 'number' },
  ],
  initial: mine, check: (v) => (v[3]?.trim() && !/^[1-9]\d?$/.test(digits(v[3])) ? ['Write how many tubes, from 1 to 99.|Écrivez le nombre de tubes, de 1 à 99.'] : []),
  async submit({ values: v, key }) {
    await labPost(`sendouts/${seg(v[0])}/dispatch`, { courierName: v[1], transportTemperature: v[2].startsWith('Cold') ? 'COLD_2_8' : v[2] === 'Frozen' ? 'FROZEN' : 'ROOM', ...(v[3] ? { containerCount: Number(digits(v[3])) } : {}) }, key);
    return sent('Handed to the courier.|Remis au coursier.');
  },
};
const outsideResult: FormWire = {
  needs: ['lab:result_enter'],
  fields: [sendoutPick('SENT'), { l: 'Result|Résultat', ty: 'textarea', req: true }, { l: 'Their report number|Numéro de leur compte rendu', ty: 'text' }], initial: mine, check: (v) => ((v[1] ?? '').length > 400 ? [LONG] : []),
  async submit({ values: v, key }) { await labPost(`sendouts/${seg(v[0])}/result`, { resultText: v[1], ...(v[2] ? { theirReportNo: v[2] } : {}) }, key); return sent('Outside result recorded. Check it against their report.|Résultat extérieur enregistré. Vérifiez-le avec leur compte rendu.'); },
};
const newSendout: FormWire = {
  needs: ['lab:specimen'],
  fields: [
    { l: 'Patient', ty: 'select', req: true, options: async (ctx) => { const xs = urgentFirst((await orders()).filter((x) => ['ACCEPTED', 'COLLECTED', 'RECEIVED', 'PROCESSED'].includes(s(x.status)))); const name = await patientNames(xs.map((x) => x.patientId), ctx.lang); return xs.map((x) => ({ value: s(x.orderId), label: join(name(x.patientId), testsOf(x)) })); } },
    { l: 'Test|Examen', ty: 'text', req: true },
    { l: 'Outside laboratory|Laboratoire extérieur', ty: 'select', req: true, options: async () => ((await labGet<{ outsideLabs?: R[] }>('outside-labs')).outsideLabs ?? []).filter((x) => s(x.status) === 'ACTIVE').map((x) => ({ value: s(x.outsideLabId), label: join(s(x.name), s(x.testsDone)) })) },
    { l: 'Why it is sent out|Motif de l’envoi', ty: 'select', req: true, o: ['Not done here|Non réalisé ici', 'Analyser out of order|Automate en panne', 'To confirm a result|Confirmation d’un résultat', 'Asked by the doctor|Demandé par le médecin'] },
    { l: 'Result due|Résultat attendu', ty: 'date' },
  ],
  async submit({ values: v, key }) {
    const why: Record<string, string> = { 'Not done here': 'NOT_DONE_ON_SITE', 'Analyser out of order': 'ANALYZER_OUT_OF_SERVICE', 'To confirm a result': 'CONFIRMATION', 'Asked by the doctor': 'DOCTOR_ASKED' };
    await labPost('sendouts', { orderId: v[0], testText: v[1], outsideLabId: v[2], reasonCode: why[v[3]], ...(v[4] ? { resultDueOn: isoDate(v[4]) } : {}) }, key);
    return sent('Send-out created. Hand it to the courier.|Envoi créé. Remettez-le au coursier.');
  },
};
const checkOutside: FormWire = {
  needs: ['lab:verify'],
  title: 'Check the outside result|Vérifier le résultat extérieur', submitLabel: 'Confirm|Confirmer', fields: [{ l: 'The result agrees with their report|Le résultat correspond à leur compte rendu', ty: 'select', req: true, o: YES_NO }, { l: 'Comment|Commentaire', ty: 'textarea' }],
  check: (v) => [
    ...(v[0] === 'No' && !v[1]?.trim() ? ['Say in the comment what does not match.|Dites dans le commentaire ce qui ne correspond pas.' as Bi] : []),
    ...((v[1]?.trim().length ?? 0) > 500 ? ['The comment is too long: 500 letters at most.|Le commentaire est trop long : 500 lettres au plus.' as Bi] : []),
  ],
  async submit({ values: v, row, key, ctx }) {
    const path = `sendouts/${seg(s(row?.id))}`, comment = v[1]?.trim();
    // An answer that does not match never reaches the order: the test waits again for the right one, the refused answer stays in its history.
    if (v[0] === 'No') { await saying(labPost(`${path}/return`, { note: comment }, key), 'not_found', 'The hospital’s system cannot send this answer back yet. The result stays not checked: do not use it, and call the outside laboratory.|Le système de l’hôpital ne peut pas encore renvoyer cette réponse. Le résultat reste non vérifié : ne l’utilisez pas et appelez le laboratoire extérieur.', ctx.lang); return sent('Sent back. The test waits again for the right result.|Renvoyé. L’examen attend de nouveau le bon résultat.'); }
    await labPost(`${path}/review`, { reportMatches: true, ...(comment ? { comment } : {}) }, key); return sent('Outside result checked.|Résultat extérieur vérifié.');
  },
};
const sendoutSlip: DocWire = {
  needs: ['lab:read'],
  kind: 'doc',
  async load(ctx) {
    const rows = (await sendoutRows(ctx)).filter((r) => ['TO_SEND', 'SENT'].includes(s(rawOf(r).status)));
    return { head: ['Number|Numéro', 'Patient', 'Test|Examen', 'Outside laboratory|Laboratoire extérieur', 'State|État'], lines: rows.map((r) => { const x = rawOf(r); return [s(x.sendoutNo), r.title, s(x.testText), s(x.outsideLabName), say(r.status!.label, ctx.lang)]; }) };
  },
};
const at = (state: string) => (row: WireRow) => s(rawOf(row).status) === state;
const collectable = (row: WireRow) => collecting(rawOf(row));

/** The lines of "Collect specimen": to collect again, to collect, to accept. The home page counts the same ones. */
const toCollect = async (): Promise<R[]> => (await Promise.all([orders('RECOLLECT_REQUIRED'), orders('ACCEPTED'), orders('REQUESTED')])).flat();

export const BENCH: ScreenMap = {
  collect: { needs: ['lab:read'],
    list: {
      load: async (ctx) => orderRows(urgentFirst(await toCollect()), ctx),
      empty: 'No sample to collect.|Aucun prélèvement à faire.',
    },
    rowActions: {
      ...NO_PROFILE, 'Confirm collection': { ...collect, when: collectable }, 'Accept the request|Accepter la demande': { ...accept, when: at('REQUESTED') }, 'Return to the doctor|Renvoyer au médecin': { ...giveBack, when: at('REQUESTED') },
      'Laboratory report': { ...labReport, when: () => false }, 'Specimen label': { ...sampleLabel, when: collectable }, 'Sample dispatch list': { ...dispatchList, when: collectable },
    },
  },
  result: { needs: ['lab:read'],
    list: { load: async (ctx) => benchRows(await bench(), ctx), empty: 'No sample waits for a result.|Aucun échantillon n’attend de résultat.' },
    rowActions: { 'Save result': enter, 'Open the whole request|Ouvrir toute la demande': openOrder },
  },
  'w-results-to-validate': { needs: ['lab:verify'],
    list: { load: pendingRows, empty: 'No result waits to be validated.|Aucun résultat n’attend la validation.' },
    rowActions: {
      'Validate and release': { ...validate, when: waits('VALIDATION') }, 'Send back': { ...sendBack, when: (r) => !waits('CORRECTED_REPORT')(r) },
      'Accept the analyser result|Accepter le résultat d’automate': { ...acceptInbound, when: waits('ACCEPTANCE') }, 'Release the corrected report|Publier le compte rendu corrigé': { ...releaseCorrected, when: waits('CORRECTED_REPORT') },
      'Laboratory report': labReport,
    },
  },
  'w-worklist': { needs: ['lab:read'],
    list: {
      async load(ctx) { const [c, b] = await Promise.all([orders('COLLECTED'), bench()]); const [x, y] = await Promise.all([orderRows(urgentFirst(c), ctx), benchRows(b, ctx)]); return [...x, ...y]; },
      empty: 'No sample on the bench.|Aucun échantillon en cours.',
    },
    actions: {
      'Register a sample': missing('A sample comes from the doctor’s request: accept it on “Collect specimen” and the label is made.|Un échantillon vient de la demande du médecin : acceptez-la dans « Prélever » et l’étiquette est créée.'),
      'Receive a sample': receivePage, 'Print worklist': benchList,
    },
    rowActions: {
      'Accept sample': { ...receive, when: at('COLLECTED') }, 'Reject sample': reject, 'Save result|Enregistrer un résultat': { ...enter, title: 'Save result|Enregistrer un résultat', when: (r) => !!rawOf(r).specimenId },
      'Laboratory report': labReport, 'Specimen label': sampleLabel, 'Sample dispatch list': dispatchList,
    },
  },
  'w-critical-results': { needs: ['lab:read'],
    list: { load: criticalRows, empty: 'No critical result waits for a call.|Aucun résultat critique n’attend un appel.' },
    rowActions: { 'Record the phone call': { ...phone, when: (r) => rawOf(r).canRecordCall !== false }, 'Laboratory report': labReport },
  },
  'w-lab-results': { needs: ['lab:read'],
    list: { load: resultRows, empty: 'No result yet.|Aucun résultat pour l’instant.' },
    actions: {
      'Release a result': release, 'Escalate overdue critical': escalate,
      'Correct a released result': missing('Open the patient’s result in the list below, then choose “Correct this result”.|Ouvrez le résultat du patient dans la liste ci-dessous, puis choisissez « Corriger ce résultat ».'),
    },
    rowActions: {
      'Release this report|Publier ce compte rendu': { ...release, title: 'Release a result|Publier un résultat', when: (r) => !!r.tags?.includes('To release') },
      'Correct this result|Corriger ce résultat': { ...correct, when: (r) => s(rawOf(r).status) === 'VERIFIED' }, 'Laboratory report|Compte rendu d’analyses': labReport,
    },
  },
  'w-analyser': { needs: ['lab:read'],
    list: { load: analyserRows, empty: 'No analyser result to check.|Aucun résultat d’automate à vérifier.' },
    actions: { 'Review a result': review, 'Print analyser worklist': analyserList },
    rowActions: { 'Review this result|Vérifier ce résultat': { ...review, when: (r) => !!r.tags?.includes('To review') } },
  },
  'w-sendouts': { needs: ['lab:read'],
    list: { load: sendoutRows, empty: 'No test was sent out.|Aucun examen envoyé.' },
    actions: { 'New send-out': newSendout, 'Hand to courier': courier, 'Record the outside result': outsideResult, 'Print send-out slip': sendoutSlip },
    rowActions: {
      'Hand to the courier|Remettre au coursier': { ...courier, title: 'Hand to courier|Remettre au coursier', when: at('TO_SEND') }, 'Record their result|Saisir leur résultat': { ...outsideResult, title: 'Record the outside result|Saisir le résultat', when: at('SENT') },
      'Check the outside result|Vérifier le résultat extérieur': { ...checkOutside, when: at('RESULT_RECEIVED') },
    },
  },
};

export const labHome: HomeWire = home([
  async () => [{ label: 'Critical results to tell|Résultats critiques à annoncer', count: (await criticals()).length, screen: 'w-critical-results', tone: 'bad' }],
  async () => [{ label: 'Results to validate|Résultats à valider', count: (await pending()).length, screen: 'w-results-to-validate', tone: 'warn' }],
  async () => [{ label: 'Samples to collect|Prélèvements à faire', count: (await toCollect()).length, screen: 'collect', tone: 'info' }],
  async () => [{ label: 'Samples on the bench|Échantillons en cours', count: (await bench()).length, screen: 'result', tone: 'info' }],
]);
