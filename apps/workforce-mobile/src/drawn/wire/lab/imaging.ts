/**
 * Radiology and echography. Service: clinical-core ImagingHttpHandler (/api/v1/imaging).
 * Reports are written and submitted here, and verified by whoever the hospital allows; a verified report is only ever amended by a new version.
 */
import { mx, seg } from '../../../medicuria/gateway';
import { appointmentDetail, appointmentsDay, canReschedule, freeSlots } from '../../../clinic/api';
import { criticalDefinitions, draftReport, editReport, requestDetail, submitReport, type ReportText, type ReportVersion } from '../../../imaging/api';
import { MODALITY as MOD } from '../../../imaging/words';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, HomeWire, Option, ScreenMap, Tone, Values, WireField, WireRow } from '../types';
import { hospitalToday, join, num, showDate, showTime, stepKey } from '../util';
import { ANSWER, ANSWER_CODE, HOW, HOW_CODE } from './bench';
import {
  NO_PROFILE, PRIORITY, REASON_CHECK, WHOLE, YES_NO, digits, home, instant, label, missing, n, notFuture, nowTyped, only, pack, patientNames, goesFirst, priorityTone, rawOf, reasonCode,
  payment, WAITS_PAYMENT, s, say, saying, sent, shortRef, staffNames, staffOptions, stop, tick, unpack, when, whole, words, type R,
} from './common';

const I = 'imaging';
const post = (path: string, body: R, key: string) => mx.command<R>('clinical', 'POST', `${I}/${path}`, { commandId: key, ...body }, key);
const items = async (path: string): Promise<R[]> => (await mx.get<{ items?: R[] }>('clinical', `${I}/${path}`)).items ?? [];
/** An echographer's lists hold ultrasound only; the radiologist reads every kind of image. A line that does not say its kind is kept. */
const forDesk = (ctx: Ctx, xs: R[]) => (ctx.desk === 'sonographer' ? xs.filter((x) => !s(x.modalityCode) || s(x.modalityCode) === 'US') : xs);
const queue = async (ctx: Ctx, name: string) => forDesk(ctx, await items(`worklists/${name}`));
/** Neither cancelled nor sent back to the doctor who asked. */
const live = (x: R) => !x.cancelledAt && s(x.vettingState) !== 'RETURNED';

const STATE: Record<string, [Bi, Tone]> = {
  REQUESTED: ['To plan|À planifier', 'info'], SCHEDULED: ['Expected|Attendu', 'info'], ACQUIRED: ['Report to write|Compte rendu à rédiger', 'warn'], REPORTED: ['Report to verify|Compte rendu à vérifier', 'warn'], VERIFIED: ['Report verified|Compte rendu vérifié', 'ok'],
};
/** Payment is asked until the patient arrives; after that the examination goes on. */
const heldForPayment = (x: R) => x.paymentHolds === true && !x.cancelledAt && !x.arrivedAt && ['REQUESTED', 'SCHEDULED'].includes(s(x.lifecycleState));
const stateOf = (x: R): { label: Bi; tone: Tone } => {
  if (x.cancelledAt) return { label: 'Cancelled|Annulé', tone: 'plain' };
  if (s(x.reportStatus) === 'RETURNED') return { label: 'Sent back|Renvoyé', tone: 'bad' };
  if (x.releasedAt) return { label: 'Released|Remis', tone: 'ok' };
  if (x.noShowAt) return { label: 'Did not come|Absent', tone: 'warn' };
  if (x.arrivedAt && ['REQUESTED', 'SCHEDULED'].includes(s(x.lifecycleState))) return { label: 'Arrived|Arrivé', tone: 'warn' };
  if (heldForPayment(x)) return WAITS_PAYMENT;
  const e = STATE[s(x.lifecycleState)] ?? STATE.REQUESTED;
  return { label: e[0], tone: e[1] };
};
const examOf = (x: R, ctx: Ctx) => s(x.procedureDisplay) || say(label(MOD, x.modalityCode), ctx.lang);
const facts = (x: R, ctx: Ctx): [Bi, unknown][] => [
  ['Examination|Examen', examOf(x, ctx)], ['Order number|Numéro de demande', s(x.accessionNumber)], ['Priority|Priorité', say(label(PRIORITY, x.priority), ctx.lang)], ['Clinical question|Question clinique', s(x.indication)],
  ['Contrast|Contraste', x.contrastRequired === true ? say('Yes|Oui', ctx.lang) : ''], ['Protocol|Protocole', s(x.vettingProtocol)], ['Asked|Demandé', when(x.createdAt, ctx.lang)], ['Payment|Paiement', x.arrivedAt ? '' : payment(x, ctx.lang)], ['Arrived|Arrivé', when(x.arrivedAt, ctx.lang)], ['Released|Remis', when(x.releasedAt, ctx.lang)],
];
async function rowsOf(xs: R[], ctx: Ctx, more?: (x: R) => Partial<WireRow>): Promise<WireRow[]> {
  const name = await patientNames(xs.map((x) => x.patientId), ctx.lang);
  return xs.map((x) => ({
    id: s(x.requestId), title: name(x.patientId), // An examination already handed over asks for nothing any more: its priority stays in the details.
    sub: join(examOf(x, ctx), !x.releasedAt && s(x.priority) && s(x.priority) !== 'ROUTINE' ? say(label(PRIORITY, x.priority), ctx.lang) : ''),
    urgent: goesFirst(x.priority) && !x.releasedAt && !['VERIFIED', 'CANCELLED', 'REJECTED'].includes(s(x.lifecycleState)),
    status: stateOf(x), facts: facts(x, ctx) as WireRow['facts'], raw: x, ...more?.(x),
  }));
}
/** Chooses the request on a page form: patient and examination, with the version read with it. From a line, only that line. */
const pick = (keep: (x: R) => boolean, l: Bi = 'Patient and examination|Patient et examen', more?: (ctx: Ctx, xs: R[]) => Promise<R[]>): WireField => ({
  l, ty: 'select', req: true,
  options: (ctx, row) => only(row, () => ({ value: pack(rawOf(row).requestId, rawOf(row).version), label: join(row!.title, examOf(rawOf(row), ctx)) }), async () => {
    const all = await queue(ctx, 'requests'), xs = (more ? await more(ctx, all) : all).filter((x) => live(x) && keep(x)), name = await patientNames(xs.map((x) => x.patientId), ctx.lang);
    return xs.map((x) => ({ value: pack(x.requestId, x.version), label: join(name(x.patientId), examOf(x, ctx), s(x.accessionNumber)) }));
  }),
});
const own = (row: WireRow | null): Values => (row ? { 0: pack(rawOf(row).requestId, rawOf(row).version) } : {});
const ver = (row: WireRow | null) => n(rawOf(row).version);
const cleared = (x: R) => ['CLEARED', 'REVIEW_APPROVED'].includes(s(x.screeningState));
const waiting = (x: R) => ['REQUESTED', 'SCHEDULED'].includes(s(x.lifecycleState));
const expected = (x: R) => live(x) && !x.arrivedAt && !x.noShowAt && (s(x.lifecycleState) === 'SCHEDULED' || (s(x.lifecycleState) === 'REQUESTED' && cleared(x)));
/** Without a booking a patient is checked in only where the hospital takes walk-ins, and after the radiologist where it asks for that; unread, the service decides. */
let walkIns = true, vetFirst = false;
const mayArrive = (x: R) => expected(x) && (s(x.lifecycleState) === 'SCHEDULED' || (walkIns && (!vetFirst || s(x.vettingState) === 'VETTED')));
/** Marked absent and neither booked again nor cancelled: kept on the page, so that nobody is forgotten. */
const missed = (x: R) => live(x) && waiting(x) && !!x.noShowAt;
const scannable = (x: R) => live(x) && waiting(x) && cleared(x) && !x.noShowAt;
const scanned = (x: R) => live(x) && ['ACQUIRED', 'REPORTED', 'VERIFIED'].includes(s(x.lifecycleState));

// ---------------------------------------------------------------- requests
const vet: FormWire = { needs: ['imaging:screening-review'],
  fields: [
    { l: 'Protocol|Protocole', ty: 'text', req: true, hint: 'For example: as requested, chest front view.|Par exemple : comme demandé, thorax de face.' },
    { l: 'Priority|Priorité', ty: 'select', req: true, o: ['Routine|Courant', 'Urgent', 'Emergency|Urgence vitale'] }, { l: 'Contrast|Contraste', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] },
  ],
  initial: (ctx, row) => ({ 0: say('As requested|Comme demandé', ctx.lang), 1: s(rawOf(row).priority) === 'STAT' ? 'Emergency' : s(rawOf(row).priority) === 'ROUTINE' ? 'Routine' : 'Urgent', 2: rawOf(row).contrastRequired === true ? 'Yes' : 'No' }),
  check: (v) => ((v[0] ?? '').length > 120 ? ['Keep the protocol under 120 letters.|Restez sous 120 lettres pour le protocole.'] : []),
  async submit({ values: v, row, key }) {
    const was = s(rawOf(row).priority), now = v[1] === 'Emergency' ? 'STAT' : v[1] === 'Routine' ? 'ROUTINE' : 'URGENT';
    // "As soon as possible" reads as urgent here: it is left as it was unless the person changed it.
    await post(`requests/${seg(s(row?.id))}/vet`, { decision: 'ACCEPT', protocol: v[0], ...(was === 'ASAP' && now === 'URGENT' ? {} : { priority: now }), contrastRequired: v[2] === 'Yes' }, key);
    return sent('Request accepted.|Demande acceptée.');
  },
};
const vetPage: FormWire = { needs: ['imaging:screening-review'],
  fields: [pick((x) => s(x.vettingState) === 'NEW' && s(x.lifecycleState) === 'REQUESTED'), { l: 'Protocol|Protocole', ty: 'text', req: true }, { l: 'Contrast|Contraste', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] }, { l: 'Preparation|Préparation', ty: 'textarea' }],
  check: (v) => (join(v[1] ?? '', v[3] ?? '').length > 120 ? ['Keep the protocol and preparation under 120 letters together.|Restez sous 120 lettres pour le protocole et la préparation.'] : []),
  async submit({ values: v, key }) { await post(`requests/${seg(unpack(v[0])[0])}/vet`, { decision: 'ACCEPT', protocol: join(v[1], v[3]), contrastRequired: v[2] === 'Yes' }, key); return sent('Protocol set.|Protocole enregistré.'); },
};
const reasonField: WireField = { l: 'Reason|Motif', ty: 'textarea', req: true };
const reasonOk = (i: number) => (v: Values): Bi[] => (reasonCode(v[i] ?? '') ? [] : [REASON_CHECK]);
const returnOrder: FormWire = { needs: ['imaging:screening-review'],
  fields: [reasonField], check: reasonOk(0),
  async submit({ values: v, row, key }) { await post(`requests/${seg(s(row?.id))}/vet`, { decision: 'RETURN', reasonCode: reasonCode(v[0]) }, key); return sent('Returned to the doctor who asked.|Renvoyée au médecin demandeur.'); },
};
const toVet = (r: WireRow) => s(rawOf(r).vettingState) === 'NEW' && s(rawOf(r).lifecycleState) === 'REQUESTED' && live(rawOf(r));
const openRequest = { needs: ['imaging:read'], kind: 'open' as const, href: (row: WireRow | null) => `/(staff)/imaging/${encodeURIComponent(s(rawOf(row).requestId))}` };

const decide: FormWire = { needs: ['imaging:screening-review'],
  fields: [{ l: 'Decision|Décision', ty: 'select', req: true, o: ['Safe to proceed|Poursuivre', 'Postpone|Reporter'] }, { l: 'Note', ty: 'textarea', req: true }], check: reasonOk(1),
  async submit({ values: v, row, key }) {
    const go = v[0] === 'Safe to proceed', x = rawOf(row), why = reasonCode(v[1]);
    // Two questionnaires share this queue: the one at the request and the one asked again on arrival.
    if (x.arrivalScreeningReview === true) await post(`requests/${seg(s(row?.id))}/arrival-screening-review`, { expectedVersion: ver(row), decision: go ? 'CLEARED' : 'DECLINED', reasonCode: why }, key);
    else await post(`requests/${seg(s(row?.id))}/screening-review`, { decision: go ? 'APPROVED' : 'DECLINED', reasonCode: why }, key);
    return sent(go ? 'The examination may go ahead.|L’examen peut se faire.' : 'The examination is held.|L’examen est suspendu.');
  },
};

// ---------------------------------------------------------------- arrival and scan
const PREP: Record<string, string> = { Yes: 'YES', No: 'NO', 'Not needed': 'NOT_NEEDED' };
const PREP_O: Bi[] = ['Yes|Oui', 'No|Non', 'Not needed|Sans objet'];
const NOT_SURE: Bi = 'Confirm the patient and the examination before going on.|Confirmez le patient et l’examen avant de continuer.';
const RECEIPT: WireField = { l: 'Receipt number|Numéro de reçu', ty: 'text', hint: 'Only if the hospital asks for payment first.|Seulement si l’hôpital demande le paiement avant.' };
const checkIn = (title?: Bi): FormWire => ({
  needs: ['imaging:schedule'],
  ...(title ? { title } : {}),
  fields: [pick(mayArrive, undefined, async (_, xs) => { await readSettings(); return xs; }), { l: 'Name and birth date confirmed|Nom et date de naissance confirmés', ty: 'select', req: true, o: YES_NO }, { l: 'Examination and side confirmed|Examen et côté confirmés', ty: 'select', req: true, o: YES_NO }, { l: 'Prepared as asked|Préparation respectée', ty: 'select', req: true, o: PREP_O }, RECEIPT],
  initial: (_, row) => own(row), check: (v) => (v[1] === 'Yes' && v[2] === 'Yes' ? [] : [NOT_SURE]),
  async submit({ values: v, key }) {
    const [id, version] = unpack(v[0]);
    await post(`requests/${seg(id)}/check-in`, { expectedVersion: Number(version), nameConfirmed: true, dobConfirmed: true, examConfirmed: true, preparation: PREP[v[3]], ...(v[4]?.trim() ? { paymentReceiptRef: v[4].trim() } : {}) }, key);
    return sent('Arrival recorded.|Arrivée enregistrée.');
  },
});
const arrival: FormWire = { needs: ['imaging:schedule'],
  fields: [
    { l: 'Identity checked|Identité vérifiée', ty: 'select', req: true, o: YES_NO }, { l: 'Examination confirmed|Examen confirmé', ty: 'select', req: true, o: YES_NO }, { l: 'Safety questions answered|Questionnaire rempli', ty: 'select', req: true, o: YES_NO },
    { l: 'Prepared as asked|Préparation respectée', ty: 'select', req: true, o: PREP_O }, RECEIPT,
  ],
  check: (v) => [...(v[0] === 'Yes' && v[1] === 'Yes' ? [] : [NOT_SURE]), ...(v[2] === 'No' ? ['Ask the safety questions first.|Posez d’abord les questions de sécurité.'] : [])],
  async submit({ values: v, row, key }) {
    await post(`requests/${seg(s(row?.id))}/check-in`, { expectedVersion: ver(row), nameConfirmed: true, dobConfirmed: true, examConfirmed: true, preparation: PREP[v[3]], ...(v[4]?.trim() ? { paymentReceiptRef: v[4].trim() } : {}) }, key);
    return sent('Arrival recorded.|Arrivée enregistrée.');
  },
};
/**
 * How the safety questions asked on arrival stand: only the scanning list of the service says it. Where that cannot be read the lists stay
 * as they are, and the service itself refuses to scan a patient who is held.
 */
async function withArrival(ctx: Ctx, xs: R[]): Promise<R[]> {
  const [seen] = await Promise.all([queue(ctx, 'acquisition').catch(() => [] as R[]), readSettings()]);
  const state = new Map(seen.map((x) => [s(x.requestId), x.arrivalScreening]));
  return xs.map((x) => ({ ...x, arrivalScreening: x.arrivalScreening ?? state.get(s(x.requestId)) ?? null }));
}
/** A safety answer waits for the radiologist, or the radiologist held the examination: only the radiologist's decision ends it. */
const held = (x: R) => waiting(x) && ['REVIEW', 'DECLINED'].includes(s(x.arrivalScreening));
const HELD: { label: Bi; tone: Tone } = { label: 'Held: safety answer needed|Suspendu : avis de sécurité', tone: 'bad' };
const mayAsk = (x: R) => waiting(x) && !x.noShowAt && !held(x);
/**
 * What the imaging service says of itself and of the hospital's rules (GET imaging/settings). arrivalAnswersKept is true once the server has R1399
 * (M12 outbox scope): before it the service refuses every arrival questionnaire, so the form says to use paper. Unread means no.
 */
type ImagingSettings = { arrivalAnswersKept?: boolean; machineRequired?: boolean; imagingWalkIn?: boolean; vettingRequired?: boolean; sonographerPreliminaryReports?: boolean };
let answersKept = false;
const readSettings = async (): Promise<ImagingSettings> => {
  const x = await mx.get<ImagingSettings>('clinical', 'imaging/settings').catch(() => null);
  if (x) { answersKept = x.arrivalAnswersKept === true; walkIns = x.imagingWalkIn !== false; vetFirst = x.vettingRequired === true; }
  return x ?? {};
};
const ON_PAPER: Bi = 'The hospital’s system cannot keep these answers yet. Use the paper questionnaire and tell the radiologist.|Le système de l’hôpital ne peut pas encore garder ces réponses. Utilisez le questionnaire papier et prévenez le radiologue.';
const screening: FormWire = { needs: ['imaging:acquire'],
  blocked: async () => { await readSettings(); return answersKept ? null : ON_PAPER; },
  fields: [
    pick(mayAsk, undefined, withArrival),
    { l: 'Could be pregnant|Grossesse possible', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui', 'Not applicable|Sans objet'] }, { l: 'Implant or metal|Implant ou métal', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] },
    { l: 'Allergy to contrast|Allergie au contraste', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] }, { l: 'Allergy to a medicine|Allergie à un médicament', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] },
    { l: 'Allergy to latex|Allergie au latex', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] }, { l: 'Kidney function checked|Fonction rénale vérifiée', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non', 'Not needed|Non requise'] },
    { l: 'Can the examination go ahead|L’examen peut-il se faire', ty: 'select', req: true, o: ['Yes|Oui', 'Ask the radiologist|Demander au radiologue'] },
    { l: 'Note', ty: 'textarea', hint: 'With an allergy, say why it is safe.|En cas d’allergie, dites pourquoi c’est sans danger.' },
  ],
  initial: (_, row) => own(row),
  check: (v) => (v[7] === 'Yes' && [v[3], v[4], v[5]].includes('Yes') && !v[8]?.trim() ? ['An allergy is recorded: write why it is safe, or ask the radiologist.|Une allergie est notée : écrivez pourquoi c’est sans danger, ou demandez au radiologue.'] : []),
  async submit({ values: v, key }) {
    const [id, version] = unpack(v[0]);
    await post(`requests/${seg(id)}/arrival-screening`, {
      expectedVersion: Number(version), answers: { PREGNANCY: v[1], IMPLANT_OR_METAL: v[2], KIDNEY_FUNCTION_CHECKED: v[6] }, allergyContrast: v[3] === 'Yes', allergyDrugs: v[4] === 'Yes', allergyLatex: v[5] === 'Yes',
      outcome: v[7] === 'Yes' ? 'CLEARED' : 'REVIEW', ...(v[8]?.trim() ? { allergyNote: v[8].trim().slice(0, 500) } : {}),
    }, key);
    return sent(v[7] === 'Yes' ? 'Safety questions recorded.|Questionnaire enregistré.' : 'Sent to the radiologist. Do not scan before the answer.|Envoyé au radiologue. N’examinez pas avant la réponse.');
  },
};
const machineRows = (ctx: Ctx) => queue(ctx, 'machines');
const machineOptions = async (ctx: Ctx): Promise<Option[]> => (await machineRows(ctx)).filter((m) => s(m.stateCode) !== 'OUT_OF_SERVICE').map((m) => ({ value: s(m.machineId), label: join(s(m.room), s(m.name)) }));
const CONTRAST = (v: Values) => v[5] === 'Yes';
const SCAN_FIELDS: WireField[] = [
    pick((x) => scannable(x) && !held(x), undefined, withArrival), tick('Right patient, right examination|Bon patient, bon examen'), { l: 'Room|Salle', ty: 'select', options: machineOptions }, { l: 'Images taken|Nombre d’images', ty: 'number', req: true },
    { l: 'Dose mGy, 0 for echo|Dose mGy, 0 en écho', ty: 'number', req: true }, { l: 'Contrast given|Contraste injecté', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] },
    { l: 'Contrast product|Produit de contraste', ty: 'text', req: true, when: CONTRAST }, { l: 'Contrast mL|Contraste mL', ty: 'number', when: CONTRAST },
    { l: 'Finished|Terminé', ty: 'select', req: true, o: ['Yes|Oui', 'Only in part|En partie seulement'] }, { l: 'Done at|Fait à', ty: 'datetime', req: true },
];
const recordScan = (title?: Bi): FormWire => ({
  needs: ['imaging:acquire'],
  ...(title ? { title } : {}),
  fields: SCAN_FIELDS,
  // Setting imaging.machineRequired: the service refuses a scan that names no machine, so the room is asked for before sending.
  fieldsRead: async () => { const must = (await readSettings()).machineRequired === true; return SCAN_FIELDS.map((f, i) => (i === 2 && must ? { ...f, req: true } : f)); },
  initial: (ctx, row) => ({ ...own(row), 8: 'Yes', 9: nowTyped(), ...(ctx.desk === 'sonographer' ? { 4: '0' } : {}) }),
  check: (v) => [
    ...(whole(v[3] ?? '') ? [] : [WHOLE]), ...((num(v[4] ?? '') ?? -1) < 0 ? ['Write the dose as a number, 0 when there is none.|Écrivez la dose en chiffres, 0 s’il n’y en a pas.'] : []),
    ...(CONTRAST(v) && v[7]?.trim() && (num(v[7]) ?? -1) < 0 ? ['Write the volume of contrast as a number.|Écrivez le volume de contraste en chiffres.'] : []), ...notFuture(v[9] ?? ''),
  ],
  async submit({ values: v, key, ctx }) {
    const [id, version] = unpack(v[0]), images = Number(digits(v[3])), dose = num(v[4]) ?? 0;
    await post(`requests/${seg(id)}/acquire`, {
      outcome: v[8] === 'Yes' ? 'COMPLETED' : 'PARTIAL', numberOfSeries: images > 0 ? 1 : 0, numberOfInstances: images, performedAt: instant(v[9], ctx.lang), identityConfirmed: true, expectedVersion: Number(version),
      contrastGiven: CONTRAST(v), ...(CONTRAST(v) ? { contrastAgent: v[6].trim(), ...(v[7]?.trim() ? { contrastVolumeMl: digits(v[7]) } : {}) } : {}), ...(dose > 0 ? { ctdiVolMgy: digits(v[4]) } : {}), ...(v[2] ? { machineId: v[2] } : {}),
    }, key);
    return sent('Examination recorded. The report can be written.|Examen enregistré. Le compte rendu peut être rédigé.');
  },
});
const noShow: FormWire = { needs: ['imaging:schedule'], note: 'Only once the time of the appointment has passed.|Seulement après l’heure du rendez-vous.',
  fields: [pick((x) => s(x.lifecycleState) === 'SCHEDULED' && !x.arrivedAt && !x.noShowAt), { l: 'Note', ty: 'textarea' }],
  async submit({ values: v, key, ctx }) {
    const [id, version] = unpack(v[0]);
    await saying(post(`requests/${seg(id)}/no-show`, { expectedVersion: Number(version), reasonCode: reasonCode(v[1] ?? '') || 'DID_NOT_COME' }, key), 'illegal_state', 'The time of the appointment has not passed yet, or the examination has moved on. Check the list.|L’heure du rendez-vous n’est pas encore passée, ou l’examen a avancé. Vérifiez la liste.', ctx.lang);
    return sent('Absence recorded. The examination can be booked again.|Absence enregistrée. L’examen peut être reprogrammé.');
  },
};
const WHY: Record<string, string> = { Movement: 'MOVEMENT', Position: 'POSITION', Exposure: 'EXPOSURE' };
const repeat: FormWire = { needs: ['imaging:acquire'],
  fields: [{ l: 'Reason|Motif', ty: 'select', req: true, o: ['Movement|Mouvement', 'Position', 'Exposure|Exposition'] }, { l: 'Number of images|Nombre d’images', ty: 'number', req: true }], initial: () => ({ 1: '1' }),
  check: (v) => (whole(v[1] ?? '') && Number(digits(v[1])) > 0 ? [] : [WHOLE]),
  async submit({ values: v, row, key }) { await post(`requests/${seg(s(rawOf(row).requestId))}/repeat-reject`, { reasonCode: WHY[v[0]], count: Number(digits(v[1])) }, key); return sent('Repeat recorded.|Reprise enregistrée.'); },
};

// ---------------------------------------------------------------- reports
const newest = (xs: ReportVersion[]) => [...xs].sort((a, b) => b.versionNo - a.versionNo)[0];
const sameText = (a: ReportVersion, b: ReportText) => (a.findings ?? '') === b.findings && (a.impression ?? '') === b.impression && (a.criticalFinding === true) === b.criticalFinding;
/**
 * Writes the text and submits it for verification. The record is read before each step, so an entry sent again after a lost answer
 * goes on from where the hospital's system stopped: nothing is written twice.
 */
async function writeReport(requestId: string, text: ReportText, ctx: Ctx, key: string, amends?: { versionId: string; reasonCode: string }): Promise<void> {
  const last = newest((await requestDetail(requestId)).reports);
  if (last && last.status !== 'DRAFT' && last.status !== 'RETURNED' && sameText(last, text)) return;
  if (last?.status === 'SUBMITTED') stop('A report already waits to be verified. Ask for it to be sent back before changing it.|Un compte rendu attend déjà la vérification. Demandez son renvoi avant de le changer.', ctx.lang);
  if (last?.status === 'VERIFIED' && !amends) stop('This report is verified. Use “Change a verified report”.|Ce compte rendu est vérifié. Utilisez « Modifier un compte rendu validé ».', ctx.lang);
  // A draft begun by somebody else is refused by the service, and the refusal is shown.
  if (last?.status === 'DRAFT') { if (!sameText(last, text)) await editReport(last.versionId, text, last.rowVersion, stepKey(key, 2)); } else await draftReport(requestId, text, amends, key);
  const mine = newest((await requestDetail(requestId)).reports);
  if (mine?.status === 'SUBMITTED' || mine?.status === 'VERIFIED') return;
  if (!mine) stop('The report was not kept. Try again.|Le compte rendu n’a pas été gardé. Réessayez.', ctx.lang);
  await submitReport(mine.versionId, mine.rowVersion, stepKey(key, 1));
}
const WRITTEN: Bi = 'Report sent for verification.|Compte rendu envoyé pour vérification.';
const kinds: WireField = { l: 'Kind of critical finding|Type de résultat critique', ty: 'select', options: async () => (await criticalDefinitions()).map((d) => ({ value: d.configId, label: s(d.content?.display) || s(d.content?.label) || words(d.configKey) })) };
const write: FormWire = { needs: ['imaging:report'],
  fields: [{ l: 'Findings|Constatations', ty: 'textarea', req: true }, { l: 'Conclusion', ty: 'textarea', req: true }, { l: 'Critical finding|Résultat critique', ty: 'select', req: true, o: YES_NO }, { ...kinds, when: (v) => v[2] === 'Yes' }],
  note: 'A critical finding alerts the doctor as soon as you send it.|Un résultat critique alerte le médecin dès l’envoi.',
  // An unfinished or returned report opens with its text. Whether it is critical is always answered again.
  initial: async (_, row): Promise<Values> => { const r = newest((await requestDetail(s(rawOf(row).requestId))).reports); return r && ['DRAFT', 'RETURNED'].includes(r.status) ? { 0: r.findings ?? '', 1: r.impression ?? '' } : {}; },
  async submit({ values: v, row, key, ctx }) {
    await writeReport(s(rawOf(row).requestId), { findings: v[0], impression: v[1], comparison: '', criticalFinding: v[2] === 'Yes', criticalDefinitionId: v[3] || null }, ctx, key);
    return sent(WRITTEN);
  },
};
const verify: FormWire = { needs: ['imaging:verify'],
  check: (v) => (v[0] === 'No' ? ['Send the report back to its author instead.|Renvoyez plutôt le compte rendu à son auteur.'] : []),
  async submit({ row, key }) { await post(`reports/${seg(s(rawOf(row).versionId))}/verify`, { expectedRowVersion: n(rawOf(row).rowVersion) }, key); return sent('Verified. The doctor can read the report.|Vérifié. Le médecin peut lire le compte rendu.'); },
};
const sendBack: FormWire = { needs: ['imaging:verify'],
  title: 'Send back to the author|Renvoyer à l’auteur', submitLabel: 'Send back|Renvoyer', fields: [reasonField], check: reasonOk(0),
  async submit({ values: v, row, key }) { await post(`reports/${seg(s(rawOf(row).versionId))}/return`, { reasonCode: reasonCode(v[0]), expectedRowVersion: n(rawOf(row).rowVersion) }, key); return sent('Sent back to its author.|Renvoyé à son auteur.'); },
};
const amend = (title?: Bi): FormWire => ({
  needs: ['imaging:report'],
  ...(title ? { title } : {}), note: 'The first report stays on record. This one is verified again.|Le premier compte rendu reste au dossier. Celui-ci est vérifié de nouveau.',
  fields: [
    {
      l: 'Report|Compte rendu', ty: 'select', req: true,
      options: (ctx, row) => only(row, () => ({ value: pack(rawOf(row).requestId, rawOf(row).reportVersionId), label: join(row!.title, examOf(rawOf(row), ctx)) }), async () => {
        const xs = (await queue(ctx, 'requests')).filter((x) => live(x) && s(x.reportStatus) === 'VERIFIED'), name = await patientNames(xs.map((x) => x.patientId), ctx.lang);
        return xs.map((x) => ({ value: pack(x.requestId, x.reportVersionId), label: join(name(x.patientId), examOf(x, ctx)) }));
      }),
    },
    { l: 'Addition or correction|Ajout ou correction', ty: 'textarea', req: true }, { l: 'Why|Motif', ty: 'textarea', req: true }, { l: 'Doctor told|Médecin prévenu', ty: 'text' },
  ],
  initial: (_, row): Values => (row ? { 0: pack(rawOf(row).requestId, rawOf(row).reportVersionId) } : {}), check: reasonOk(2),
  async submit({ values: v, key, ctx }) {
    const [requestId, versionId] = unpack(v[0]);
    const base = (await requestDetail(requestId)).reports.find((x) => x.versionId === versionId) ?? stop('This report has changed. Open the list again.|Ce compte rendu a changé. Rouvrez la liste.', ctx.lang);
    const told = v[3]?.trim() ? `\n${say('Doctor told|Médecin prévenu', ctx.lang)}: ${v[3].trim()}` : '';
    await writeReport(requestId, {
      findings: `${base.findings ?? ''}\n\n${say('Addition or correction|Ajout ou correction', ctx.lang)}: ${v[1]}${told}`, impression: base.impression ?? '', comparison: base.comparison ?? '', criticalFinding: base.criticalFinding === true, criticalDefinitionId: base.criticalDefinitionId,
    }, ctx, key, { versionId, reasonCode: reasonCode(v[2]) });
    return sent(WRITTEN);
  },
});
const release: FormWire = { needs: ['imaging:schedule', 'imaging:verify'],
  fields: [{ l: 'Collected by|Retiré par', ty: 'text', req: true }, { l: 'This person is|Cette personne est', ty: 'select', req: true, o: ['The patient|Le patient', 'A representative|Un représentant'] }, tick('Identity checked|Identité vérifiée')],
  check: (v) => ((v[0] ?? '').length > 120 ? ['The name is too long.|Le nom est trop long.'] : []), initial: () => ({ 1: 'The patient' }),
  async submit({ values: v, row, key }) {
    await post(`requests/${seg(s(row?.id))}/release`, { expectedVersion: ver(row), releasedToCode: v[1] === 'The patient' ? 'ORDERING_DOCTOR_AND_PATIENT' : 'ORDERING_DOCTOR_AND_REPRESENTATIVE', identityChecked: true, collectorName: v[0].trim() }, key);
    return sent('Result handed over.|Résultat remis.');
  },
};
const releasable = (r: WireRow) => s(rawOf(r).lifecycleState) === 'VERIFIED' && !rawOf(r).releasedAt;
/** Only a verified report is printed as a report; anything else says where it stands. */
const report: DocWire = { needs: ['imaging:read'],
  kind: 'doc',
  async load(ctx, row) {
    const x = rawOf(row), d = await requestDetail(s(x.requestId)), name = await patientNames([d.patientId ?? x.patientId], ctx.lang);
    const v = newest(d.reports.filter((r) => r.status === 'VERIFIED')), head: [Bi, string][] = [
      ['Patient', name(d.patientId ?? x.patientId)], ['Examination|Examen', s(d.procedureDisplay) || examOf(x, ctx)], ['Clinical question|Question clinique', s(d.indication)], ['Examination done|Examen fait', when(d.acquisition?.performedAt, ctx.lang)], ['Report verified|Compte rendu vérifié', when(v?.verifiedAt, ctx.lang)],
    ];
    return {
      number: s(d.accessionNumber), facts: head,
      text: v ? [`${say('Findings|Constatations', ctx.lang)}: ${v.findings ?? ''}`, `Conclusion: ${v.impression ?? ''}`, ...(v.kind === 'AMENDMENT' ? [say('This report replaces an earlier one.|Ce compte rendu remplace un précédent.', ctx.lang)] : [])] : [say('The report is not verified yet.|Le compte rendu n’est pas encore vérifié.', ctx.lang)],
    };
  },
};

/** The newest text while no doctor has verified it. */
const unverified = (r: WireRow) => ['DRAFT', 'RETURNED', 'SUBMITTED'].includes(s(rawOf(r).reportStatus));
const reportDraft: DocWire = { needs: ['imaging:report', 'imaging:verify'],
  kind: 'doc',
  async load(ctx, row) {
    const x = rawOf(row), d = await requestDetail(s(x.requestId)), v = newest(d.reports), [name, staff] = await Promise.all([patientNames([d.patientId ?? x.patientId], ctx.lang), staffNames()]);
    const open = v && ['DRAFT', 'RETURNED', 'SUBMITTED'].includes(v.status);
    return {
      number: s(d.accessionNumber), head: ['Item|Rubrique', 'Finding|Résultat'],
      facts: [
        ['Patient', name(d.patientId ?? x.patientId)], ['Examination|Examen', s(d.procedureDisplay) || examOf(x, ctx)], ['Clinical question|Question clinique', s(d.indication)], ['Examination done|Examen fait', when(d.acquisition?.performedAt, ctx.lang)],
        ...(open ? [['Written by|Rédigé par', staff(v.authorId)]] as [Bi, string][] : []),
      ],
      text: [say(open ? 'DRAFT, NOT VERIFIED. Do not use it to treat the patient.|BROUILLON NON VALIDÉ. Ne l’utilisez pas pour soigner le patient.' : 'No draft is open for this examination. Print the “Ultrasound report” instead.|Aucun brouillon n’est ouvert pour cet examen. Imprimez plutôt le « Compte rendu d’échographie ».', ctx.lang)],
      lines: open ? [[say('Findings|Constatations', ctx.lang), v.findings ?? ''], ['Conclusion', v.impression ?? '']] : [],
    };
  },
};

// ---------------------------------------------------------------- critical findings
const criticalList = () => items('critical-alerts?state=open');
const phone: FormWire = { needs: ['imaging:verify', 'imaging:acquire'],
  note: 'The doctor confirms the finding in the system after your call.|Le médecin confirme le résultat dans le système après votre appel.',
  fields: [
    { l: 'Answer|Réponse', ty: 'select', req: true, o: ANSWER }, { l: 'Who you told|Personne informée', ty: 'select', req: true, options: staffOptions(), when: (v) => v[0] === 'Reached' }, { l: 'How|Moyen', ty: 'select', req: true, o: HOW },
    { ...tick('The finding was read back|Le résultat a été relu'), when: (v) => v[0] === 'Reached' },
  ],
  initial: () => ({ 2: 'Telephone' }),
  async submit({ values: v, row, key, ctx }) {
    const call = post(`critical-alerts/${seg(s(row?.id))}/attempts`, { methodCode: HOW_CODE[v[2]], outcomeCode: ANSWER_CODE[v[0]], ...(v[0] === 'Reached' ? { reachedStaffId: v[1] } : {}) }, key);
    // The service keeps one call for each finding: after the first, every other is refused as a conflict.
    const before = Array.isArray(rawOf(row).attempts) && (rawOf(row).attempts as R[]).length > 0;
    await (before ? saying(call, 'conflict', 'This call was not recorded: the hospital’s system keeps one call for each finding. Keep calling until the doctor confirms the finding in the system.|Cet appel n’a pas été enregistré : le système de l’hôpital garde un seul appel par résultat. Continuez d’appeler jusqu’à ce que le médecin confirme le résultat dans le système.', ctx.lang) : call);
    return sent('Call recorded.|Appel enregistré.');
  },
};

// ---------------------------------------------------------------- schedule
const plusDays = (day: string, k: number) => new Date(Date.parse(`${day}T12:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
async function week(ctx: Ctx): Promise<{ rows: WireRow[] }> {
  const today = hospitalToday();
  const days = await Promise.all([0, 1, 2, 3, 4, 5, 6].map((k) => mx.get<R>('clinical', `${I}/schedule?day=${plusDays(today, k)}`)));
  const booked = days.flatMap((d) => (Array.isArray(d.rooms) ? (d.rooms as R[]) : []).flatMap((r) => (Array.isArray(r.bookings) ? (r.bookings as R[]) : [])));
  const seen = new Set<string>(), xs = forDesk(ctx, booked).filter((b) => { const k = s(b.requestId); if (seen.has(k)) return false; seen.add(k); return true; });
  const rows = await rowsOf(xs, ctx, (x) => ({ sub: join(`${showDate(s(x.startsAt), ctx.lang)} ${showTime(s(x.startsAt), ctx.lang)}`, examOf(x, ctx)) }));
  return { rows };
}
/** Appointments reception confirmed in an imaging room, for patients whose examination has no time yet, over the next days. The service takes no other. */
const appointmentPairs = async (ctx: Ctx): Promise<Option[]> => {
  const xs = (await queue(ctx, 'schedule')).filter((x) => live(x) && cleared(x) && (s(x.lifecycleState) === 'REQUESTED' || x.noShowAt));
  if (!xs.length) return [];
  const [name, days] = await Promise.all([patientNames(xs.map((x) => x.patientId), ctx.lang), Promise.all([0, 1, 2, 3, 4, 5, 6].map((k) => appointmentsDay(k)))]);
  return days.flatMap((d) => d.items).filter((a) => a.patientRef && a.resourceType === 'IMAGING' && ['CONFIRMED', 'ARRIVED'].includes(a.status)).flatMap((a) => xs.filter((x) => s(x.patientId) === a.patientRef)
    .map((x) => ({ value: pack(x.requestId, x.version, a.appointmentId), label: join(name(x.patientId), examOf(x, ctx), `${showDate(a.startsAt, ctx.lang)} ${showTime(a.startsAt, ctx.lang)}`) })));
};
const linkTo = (requestId: string, version: number, appointmentRef: string, key: string) => post(`requests/${seg(requestId)}/book`, { appointmentRef, expectedVersion: version }, key);
async function booked(row: WireRow | null, ctx: Ctx) {
  const d = await requestDetail(s(rawOf(row).requestId));
  const b = d.bookings.find((x) => x.status === 'ACTIVE') ?? stop('This examination has no appointment any more. Open the list again.|Cet examen n’a plus de rendez-vous. Rouvrez la liste.', ctx.lang);
  return { d, a: await appointmentDetail(b.appointmentRef) };
}
const schedule: ScreenMap[string] = {
  needs: ['imaging:read'],
  list: { load: async (ctx) => (await week(ctx)).rows, empty: 'No examination is booked in the next 7 days.|Aucun examen prévu dans les 7 prochains jours.' },
  actions: {
    'Book appointment': {
      needs: ['imaging:schedule+m02:read'],
      note: 'Reception makes and confirms the appointment with the patient. Choose it here to give it to the examination.|L’accueil prend et confirme le rendez-vous avec le patient. Choisissez-le ici pour l’examen.',
      fields: [{ l: 'Patient, examination and time|Patient, examen et heure', ty: 'select', req: true, options: appointmentPairs }],
      async submit({ values: v, key }) { const [id, version, appt] = unpack(v[0]); await linkTo(id, Number(version), appt, key); return sent('Examination booked.|Examen programmé.'); },
    },
  },
  rowActions: {
    ...NO_PROFILE,
    Reschedule: {
      // The time belongs to the calendar of reception: moving or freeing it needs that right as well.
      needs: ['imaging:schedule+m02:book'],
      fields: [
        {
          l: 'New date|Nouvelle date', ty: 'select', req: true, options: async (ctx, row) => {
            const { d, a } = await booked(row, ctx);
            return (await freeSlots(a.resourceId, Date.now(), 14)).map((x) => ({ value: pack(a.appointmentId, a.version, x.slotId, d.version), label: `${showDate(x.startsAt, ctx.lang)} ${showTime(x.startsAt, ctx.lang)}` }));
          },
        },
      ],
      when: (r) => waiting(rawOf(r)),
      // The appointment moves first, then the examination takes its new time; both steps are safe to send again.
      async submit({ values: v, row, key }) {
        const [appt, av, slotId, rv] = unpack(v[0]);
        const moved = await mx.command<{ id?: string }>('scheduling', 'POST', `scheduling/appointments/${seg(appt)}/reschedule`, { expectedVersion: Number(av), slotId }, key);
        await linkTo(s(rawOf(row).requestId), Number(rv), moved?.id ?? appt, stepKey(key, 1));
        return sent('Moved to the new time.|Déplacé à la nouvelle heure.');
      },
    },
    'Cancel appointment': {
      needs: ['imaging:cancel+m02:cancel'],
      note: 'This cancels the examination too. To keep it, choose “Reschedule”.|Ceci annule aussi l’examen. Pour le garder, choisissez « Reporter ».', fields: [reasonField], check: reasonOk(0), when: (r) => waiting(rawOf(r)),
      async submit({ values: v, row, key }) {
        const id = s(rawOf(row).requestId), d = await requestDetail(id), b = d.bookings.find((x) => x.status === 'ACTIVE'), why = reasonCode(v[0]);
        if (!d.cancelledAt) await post(`requests/${seg(id)}/cancel`, { reasonCode: why, expectedVersion: d.version }, key);
        // The time is given back to the calendar when it is still held.
        const ref = b?.appointmentRef ?? newestBooking(d.bookings);
        if (ref) { const a = await appointmentDetail(ref); if (canReschedule(a.status)) await mx.command('scheduling', 'POST', `scheduling/appointments/${seg(ref)}/cancel`, { expectedVersion: a.version, reasonCode: why }, stepKey(key, 1)); }
        return sent('Examination cancelled.|Examen annulé.');
      },
    },
  },
};
const newestBooking = (b: { appointmentRef: string; bookedAt: string | null }[]) => [...b].sort((x, y) => s(y.bookedAt).localeCompare(s(x.bookedAt)))[0]?.appointmentRef;

// ---------------------------------------------------------------- registers
const byRequest = async (ctx: Ctx, keep: (x: R) => boolean, more?: (x: R) => Partial<WireRow>, add?: (ctx: Ctx, xs: R[]) => Promise<R[]>) => {
  const xs = (await queue(ctx, 'requests')).filter((x) => live(x) && keep(x));
  return rowsOf(add ? await add(ctx, xs) : xs, ctx, more);
};
const table = (head: Bi[], load: (ctx: Ctx) => Promise<WireRow[]>, line: (r: WireRow, ctx: Ctx) => string[]): DocWire => ({ needs: ['imaging:read'], kind: 'doc', async load(ctx) { const rows = await load(ctx); return { head, lines: rows.map((r) => line(r, ctx)), totals: [['Lines|Lignes', String(rows.length)]] }; } });
/** A dose as people of that language write it: 0.300 in English, 0,300 in French. */
const dose = (v: unknown, ctx: Ctx) => (ctx.lang === 'fr' ? s(v).replace('.', ',') : s(v));
const doseText = (x: R, ctx: Ctx) => [s(x.ctdiVolMgy) && `${dose(x.ctdiVolMgy, ctx)} mGy`, s(x.dlpMgyCm) && `${dose(x.dlpMgyCm, ctx)} mGy·cm`, s(x.dapGyCm2) && `${dose(x.dapGyCm2, ctx)} Gy·cm²`].filter(Boolean).join(', ');
const doseRows = async (ctx: Ctx) => rowsOf(await queue(ctx, 'dose-log'), ctx, (x) => ({
  id: s(x.acquisitionId) || s(x.requestId), sub: join(examOf(x, ctx), when(x.performedAt, ctx.lang)), status: doseText(x, ctx) ? { label: doseText(x, ctx), tone: 'info' as Tone } : { label: 'Dose not written|Dose non notée', tone: 'warn' as Tone },
  facts: [['Dose', doseText(x, ctx)], ['Images', n(x.numberOfInstances)], ['Contrast|Contraste', join(s(x.contrastAgent), s(x.contrastVolumeMl) ? `${s(x.contrastVolumeMl)} mL` : '')], ['Machine|Appareil', s(x.machineName)], ['Order number|Numéro de demande', s(x.accessionNumber)]],
}));
const REPEAT: Record<string, Bi> = { MOVEMENT: 'Movement|Mouvement', POSITION: 'Position', EXPOSURE: 'Exposure|Exposition' };
const repeats: ScreenMap[string] = {
  needs: ['imaging:read'],
  list: {
    load: async (ctx) => rowsOf(await queue(ctx, 'repeat-reject'), ctx, (x) => ({
      id: s(x.repeatId), sub: join(examOf(x, ctx), when(x.recordedAt, ctx.lang)), status: { label: label(REPEAT, x.reasonCode), tone: 'warn' }, facts: [['Reason|Motif', say(label(REPEAT, x.reasonCode), ctx.lang)], ['Number of images|Nombre d’images', n(x.rejectedCount)], ['Note', s(x.note)], ['Order number|Numéro de demande', s(x.accessionNumber)]],
    })), empty: 'No repeated image is recorded.|Aucune reprise enregistrée.',
  },
  rowActions: { 'Record a repeat': repeat },
};
const registerLoad = (ctx: Ctx) => byRequest(ctx, scanned, (x) => ({ sub: join(examOf(x, ctx), when(x.createdAt, ctx.lang)) }));
const registers: ScreenMap[string] = {
  needs: ['imaging:read'],
  list: { load: registerLoad, empty: 'No examination was done yet.|Aucun examen fait pour l’instant.' },
  rowActions: { 'Print register': table(['Order number|Numéro de demande', 'Patient', 'Examination|Examen', 'Asked|Demandé', 'State|État'], registerLoad, (r, ctx) => { const x = rawOf(r); return [s(x.accessionNumber), r.title, examOf(x, ctx), when(x.createdAt, ctx.lang), say(r.status!.label, ctx.lang)]; }) },
};

// ---------------------------------------------------------------- machines, badges, stock
const MACHINE: Record<string, [Bi, Tone, string]> = { IN_SERVICE: ['In service|En service', 'ok', 'In service'], RESTRICTED: ['Use with care|Usage limité', 'warn', 'In service'], OUT_OF_SERVICE: ['Out of service|Hors service', 'bad', 'Out of service'] };
const maintenance = () => items('worklists/maintenance-records');
const isDue = (r: R) => s(r.kind) === 'QC_CHECK' && s(r.stateCode) === 'DUE';
async function machines(ctx: Ctx): Promise<WireRow[]> {
  const [ms, recs] = await Promise.all([machineRows(ctx), maintenance().catch(() => [] as R[])]);
  return ms.map((m) => {
    const st = MACHINE[s(m.stateCode)] ?? MACHINE.IN_SERVICE, mine = recs.filter((r) => s(r.machineId) === s(m.machineId)), due = mine.some(isDue);
    return {
      id: s(m.machineId), title: s(m.name), sub: join(s(m.room), say(label(MOD, m.modalityCode), ctx.lang), s(m.nextServiceDate) ? `${say('service|entretien', ctx.lang)} ${showDate(s(m.nextServiceDate), ctx.lang)}` : ''),
      status: due && s(m.stateCode) === 'IN_SERVICE' ? { label: 'QC due|Contrôle dû', tone: 'warn' } : { label: st[0], tone: st[1] }, tags: [st[2], ...(due ? ['QC due'] : [])],
      facts: [
        ['Room|Salle', s(m.room)], ['Model|Modèle', s(m.model)], ['Serial number|Numéro de série', s(m.serialNumber)], ['Next service|Prochain entretien', showDate(s(m.nextServiceDate), ctx.lang)],
        ...mine.slice(0, 4).map((r): [Bi, string] => [label(REC, r.stateCode), join(s(r.title), when(r.reportedAt, ctx.lang))]),
      ], raw: m,
    };
  });
}
const REC: Record<string, Bi> = { OPEN: 'Open work|Travail ouvert', PLANNED: 'Planned work|Travail prévu', CLOSED: 'Work done|Travail fait', DUE: 'Check due|Contrôle dû', PASSED: 'Check passed|Contrôle conforme', FAILED: 'Check failed|Contrôle non conforme' };
const machineId = (row: WireRow | null) => s(rawOf(row).machineId);
const allMachines = async (ctx: Ctx): Promise<Option[]> => (await machineRows(ctx)).map((m) => ({ value: s(m.machineId), label: join(s(m.name), s(m.room)) }));
const fault = (id: string, what: string, usable: boolean, key: string) => post('maintenance', { machineId: id, kind: 'WORK_ORDER', title: what.trim().slice(0, 200), note: what.trim().slice(0, 1000), machineStateCode: usable ? 'RESTRICTED' : 'OUT_OF_SERVICE' }, key);
const USABLE: WireField = { l: 'Usable|Utilisable', ty: 'select', req: true, o: YES_NO };
const FAULT: Bi = 'Fault reported.|Panne signalée.';
const rowFault: FormWire = { needs: ['imaging:acquire', 'imaging:verify'], fields: [{ l: 'Note', ty: 'textarea', req: true }, USABLE], async submit({ values: v, row, key }) { await fault(machineId(row), v[0], v[1] === 'Yes', key); return sent(FAULT); } };
/** Opens a record, then closes it with its result; both sends may be repeated. A check already planned is closed without a new one. */
async function recordWork(id: string, planned: string, kind: 'QC_CHECK' | 'WORK_ORDER', title: string, state: string, result: string, note: string, key: string, inService = false) {
  let record = planned;
  if (!record) { const r = await post('maintenance', { machineId: id, kind, title: title.trim().slice(0, 200) }, key); record = s(r.recordId) || s(r.maintenanceId) || s(r.id); }
  await post(`maintenance/${seg(record)}/update`, { state, note: note.trim().slice(0, 1000), ...(result ? { resultValue: result } : {}), ...(inService ? { returnToService: true } : {}) }, stepKey(key, 1));
}
const qualityCheck: FormWire = { needs: ['imaging:acquire', 'imaging:verify'],
  fields: [
    {
      l: 'Machine|Appareil', ty: 'select', req: true, options: async (ctx) => {
        const [ms, recs] = await Promise.all([machineRows(ctx), maintenance()]), known = new Set(ms.map((m) => s(m.machineId)));
        return [
          ...recs.filter((r) => isDue(r) && known.has(s(r.machineId))).map((r) => ({ value: pack(r.machineId, r.recordId), label: join(s(r.machineName), `${say('due|prévu', ctx.lang)}: ${s(r.title)}`) })),
          ...ms.map((m) => ({ value: pack(m.machineId, ''), label: join(s(m.name), s(m.room), say('new check|nouveau contrôle', ctx.lang)) })),
        ];
      },
    },
    { l: 'Check|Contrôle', ty: 'text', req: true, when: (v) => !unpack(v[0])[1] }, { l: 'Result|Résultat', ty: 'select', req: true, o: ['Pass|Conforme', 'Fail|Non conforme'] }, { l: 'Note', ty: 'textarea', req: true },
  ],
  async submit({ values: v, key }) {
    const [id, planned] = unpack(v[0]), pass = v[2] === 'Pass';
    await recordWork(id, planned, 'QC_CHECK', v[1] ?? '', pass ? 'PASSED' : 'FAILED', v[2], v[3], key);
    return sent(pass ? 'Quality check recorded.|Contrôle enregistré.' : 'Failed check recorded. The machine is marked for careful use.|Contrôle non conforme enregistré. L’appareil est à usage limité.');
  },
};
const logWork: FormWire = { needs: ['imaging:acquire', 'imaging:verify'],
  fields: [{ l: 'Date', ty: 'date', req: true }, { l: 'Work done|Travaux', ty: 'textarea', req: true }, { l: 'Machine back in service|Appareil remis en service', ty: 'select', req: true, o: YES_NO }], initial: () => ({ 0: nowTyped().slice(0, 10) }), check: (v) => notFuture(v[0] ?? ''),
  async submit({ values: v, row, key }) {
    const x = rawOf(row), open = s(x.kind) === 'WORK_ORDER' && ['OPEN', 'PLANNED'].includes(s(x.stateCode)) ? s(x.recordId) : '';
    await recordWork(machineId(row), open, 'WORK_ORDER', v[1], 'CLOSED', '', `${v[0]}: ${v[1]}`, key, v[2] === 'Yes');
    return sent('Maintenance recorded.|Entretien enregistré.');
  },
};
const BADGE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;
async function badges(ctx: Ctx): Promise<WireRow[]> {
  const [xs, name] = await Promise.all([items('worklists/staff-badges'), staffNames()]);
  return xs.map((x) => ({
    id: s(x.badgeId), title: name(x.wearerId) || `${say('Staff member|Agent', ctx.lang)} ${shortRef(x.wearerId)}`, sub: join(s(x.periodLabel), `${dose(x.monthMsv, ctx)} mSv`, `${say('year|année', ctx.lang)} ${dose(x.yearMsv, ctx)} mSv`),
    status: s(x.stateCode) === 'WORN' ? { label: 'Worn|Porté', tone: 'ok' } : { label: 'Sent for reading|Envoyé en lecture', tone: 'info' },
    facts: [['Badge number|Numéro du dosimètre', s(x.badgeCode)], ['Month|Mois', s(x.periodLabel)], ['Dose of the month, mSv|Dose du mois, mSv', dose(x.monthMsv, ctx)], ['Dose of the year, mSv|Dose de l’année, mSv', dose(x.yearMsv, ctx)], ['Recorded|Enregistré', when(x.recordedAt, ctx.lang)]], raw: x,
  }));
}
const badgeForm = (own_: boolean): FormWire => {
  const k = own_ ? 0 : 2; // from a line the wearer and the badge are known
  return {
    needs: ['imaging:config-approve'],
    fields: [
      ...(own_ ? [] : [{ l: 'Wearer|Porteur', ty: 'select', req: true, options: staffOptions(false) }, { l: 'Badge number|Numéro du dosimètre', ty: 'text', req: true }] as WireField[]),
      { l: 'Month|Mois', ty: 'month', req: true }, { l: 'Dose mSv', ty: 'number', req: true }, { l: 'Total this year mSv|Total de l’année mSv', ty: 'number', req: true },
    ],
    check: (v) => {
      const m = num(v[k + 1] ?? ''), y = num(v[k + 2] ?? '');
      return [
        ...(own_ || BADGE.test((v[1] ?? '').trim()) ? [] : ['Write the badge number without spaces.|Écrivez le numéro du dosimètre sans espaces.']), ...(m === null || m < 0 || y === null || y < 0 ? ['Write the doses as numbers.|Écrivez les doses en chiffres.'] : []),
        ...(m !== null && y !== null && y < m ? ['The year’s total cannot be lower than the month.|Le total de l’année ne peut pas être inférieur au mois.'] : []),
      ];
    },
    async submit({ values: v, row, key }) {
      const x = rawOf(row);
      await post('badges', { wearerId: own_ ? s(x.wearerId) : v[0], badgeCode: own_ ? s(x.badgeCode) : v[1].trim(), periodLabel: v[k], monthMsv: digits(v[k + 1]), yearMsv: digits(v[k + 2]) }, key);
      return sent('Reading recorded.|Lecture enregistrée.');
    },
  };
};
async function stock(ctx: Ctx): Promise<WireRow[]> {
  const today = hospitalToday();
  return (await items('worklists/contrast-stock')).map((x) => {
    const gone = s(x.expiryDate) !== '' && s(x.expiryDate).slice(0, 10) < today;
    return {
      id: s(x.itemId), title: s(x.name), sub: join(`Lot ${s(x.lot)}`, `${n(x.onHand)} ${say('in stock|en stock', ctx.lang)}`, s(x.expiryDate) ? `${say('expiry|péremption', ctx.lang)} ${showDate(s(x.expiryDate), ctx.lang)}` : ''),
      status: gone ? { label: 'Expired|Périmé', tone: 'bad' } : n(x.onHand) <= n(x.minimum) ? { label: 'Low|Bas', tone: 'warn' } : { label: 'In stock|En stock', tone: 'ok' },
      facts: [['Lot', s(x.lot)], ['In stock|En stock', n(x.onHand)], ['Minimum', n(x.minimum)], ['Expiry|Péremption', showDate(s(x.expiryDate), ctx.lang)]], raw: x,
    };
  });
}
const move = (id: string, movementKind: string, quantity: number, key: string) => post(`stock-items/${seg(id)}/movements`, { movementKind, quantity }, key);
const stockPage: ScreenMap[string] = {
  needs: ['imaging:read'],
  list: { load: stock, empty: 'No contrast or consumable is registered.|Aucun produit enregistré.' },
  actions: {
    'Record use or count|Saisir consommation ou inventaire': {
      needs: ['imaging:acquire'],
      title: 'Record use or count|Saisir consommation ou inventaire', submitLabel: 'Save|Enregistrer',
      fields: [
        { l: 'Item, lot and expiry|Article, lot et péremption', ty: 'select', req: true, options: async (ctx) => (await stock(ctx)).map((r) => ({ value: r.id, label: join(r.title, r.sub) })) }, { l: 'What you record|Ce que vous notez', ty: 'select', req: true, o: ['Used|Utilisé', 'Counted|Compté'] },
        { l: 'Used or counted|Utilisé ou compté', ty: 'number', req: true }, { l: 'Wasted|Perdu', ty: 'number', when: (v) => v[1] === 'Used' },
      ],
      check: (v) => (whole(v[2] ?? '') && (!v[3]?.trim() || whole(v[3])) && (v[1] === 'Counted' || Number(digits(v[2])) + Number(digits(v[3] || '0')) > 0) ? [] : [WHOLE]),
      async submit({ values: v, key }) {
        const q = Number(digits(v[2])), lost = v[1] === 'Used' ? Number(digits(v[3] || '0')) : 0;
        if (v[1] === 'Counted') await move(v[0], 'COUNTED', q, key); else if (q > 0) await move(v[0], 'USED', q, key);
        if (lost > 0) await move(v[0], 'WASTED', lost, stepKey(key, 1));
        return sent('Stock updated.|Stock mis à jour.');
      },
    },
  },
  rowActions: {
    'Record use|Noter la consommation': {
      needs: ['imaging:acquire'],
      title: 'Record use|Noter la consommation', submitLabel: 'Save|Enregistrer',
      fields: [{ l: 'Quantity|Quantité', ty: 'number', req: true }], check: (v) => (whole(v[0] ?? '') && Number(digits(v[0])) > 0 ? [] : [WHOLE]),
      async submit({ values: v, row, key }) { await move(s(row?.id), 'USED', Number(digits(v[0])), key); return sent('Use recorded.|Consommation enregistrée.'); },
    },
  },
};

// ---------------------------------------------------------------- echography reports
const toWrite = (x: R) => s(x.lifecycleState) === 'ACQUIRED' || ['DRAFT', 'RETURNED'].includes(s(x.reportStatus));
const echoPick = pick((x) => toWrite(x), 'Patient');
const line = (ctx: Ctx, l: Bi, v: string | undefined, unit = '') => (v?.trim() ? `${say(l, ctx.lang)}: ${v.trim()}${unit}` : '');
/** The chosen word of a drawn choice, in the writer's language: the report is read as it was written. */
const word = (o: Bi[], v: string | undefined, ctx: Ctx) => { const b = o.find((x) => x.split('|')[0] === v); return b ? say(b, ctx.lang) : ''; };
const FLUID: Bi[] = ['Normal', 'Low|Diminué', 'High|Excès'], AREA: Bi[] = ['Abdomen', 'Pelvis', 'Thyroid|Thyroïde', 'Breast|Sein', 'Limb vessels|Vaisseaux des membres'];
const echo = (findings: string[], impression: string, criticalFinding = false): ReportText => ({ findings: findings.filter(Boolean).join('\n'), impression, comparison: '', criticalFinding });
const numbers = (...at: number[]) => (v: Values): Bi[] => (at.every((i) => !v[i]?.trim() || (num(v[i]) ?? -1) >= 0) ? [] : ['Write the measurements as numbers.|Écrivez les mesures en chiffres.']);
/** Where only the radiologist writes ultrasound reports, the echographer is told before typing. */
const echoBlocked = async (ctx: Ctx): Promise<Bi | null> => (ctx.desk === 'sonographer' && (await readSettings()).sonographerPreliminaryReports === false
  ? 'In this hospital only the radiologist writes ultrasound reports. Finish a draft you already started on the computer.|Dans cet hôpital, seul le radiologue rédige les comptes rendus d’échographie. Terminez sur l’ordinateur un brouillon déjà commencé.' : null);
const obstetric: FormWire = { needs: ['imaging:report'], blocked: echoBlocked,
  fields: [
    echoPick, { l: 'Weeks by last period|SA selon les règles', ty: 'number' }, { l: 'Babies seen|Fœtus vus', ty: 'number', req: true }, { l: 'Heartbeat seen|Activité cardiaque', ty: 'select', req: true, o: YES_NO }, { l: 'Head size mm|Bipariétal mm', ty: 'number' },
    { l: 'Thigh bone mm|Fémur mm', ty: 'number' }, { l: 'Placenta', ty: 'text' }, { l: 'Fluid|Liquide', ty: 'select', o: FLUID }, { l: 'Conclusion', ty: 'textarea', req: true }, { l: 'Critical finding|Résultat critique', ty: 'select', req: true, o: YES_NO },
  ],
  check: numbers(1, 2, 4, 5),
  async submit({ values: v, key, ctx }) {
    await writeReport(unpack(v[0])[0], echo([
      line(ctx, 'Weeks by last period|SA selon les règles', v[1]), line(ctx, 'Babies seen|Fœtus vus', v[2]), line(ctx, 'Heartbeat seen|Activité cardiaque', word(YES_NO, v[3], ctx)), line(ctx, 'Head size|Bipariétal', v[4], ' mm'), line(ctx, 'Thigh bone|Fémur', v[5], ' mm'),
      line(ctx, 'Placenta', v[6]), line(ctx, 'Fluid|Liquide', word(FLUID, v[7], ctx)),
    ], v[8], v[9] === 'Yes'), ctx, key);
    return sent(WRITTEN);
  },
};
const general: FormWire = { needs: ['imaging:report'], blocked: echoBlocked,
  fields: [echoPick, { l: 'Area|Région', ty: 'select', req: true, o: AREA }, { l: 'Findings|Résultats', ty: 'textarea', req: true }, { l: 'Conclusion', ty: 'textarea', req: true }, { l: 'Critical finding|Résultat critique', ty: 'select', req: true, o: YES_NO }],
  async submit({ values: v, key, ctx }) { await writeReport(unpack(v[0])[0], echo([line(ctx, 'Area|Région', word(AREA, v[1], ctx)), v[2]], v[3], v[4] === 'Yes'), ctx, key); return sent(WRITTEN); },
};
const urgent: FormWire = { needs: ['imaging:report'], blocked: echoBlocked,
  note: 'This sends the report marked urgent. Call the doctor yourself first.|Ceci envoie le compte rendu marqué urgent. Appelez d’abord le médecin vous-même.',
  fields: [echoPick, { l: 'What was seen|Ce qui a été vu', ty: 'textarea', req: true }, { l: 'Doctor told|Médecin prévenu', ty: 'text', req: true }, { l: 'Time told|Heure', ty: 'time', req: true }],
  async submit({ values: v, key, ctx }) {
    await writeReport(unpack(v[0])[0], echo([v[1]], `${say('Urgent finding|Résultat urgent', ctx.lang)}. ${say('Doctor told|Médecin prévenu', ctx.lang)}: ${v[2]}, ${v[3]}`, true), ctx, key);
    return sent('Urgent report sent.|Compte rendu urgent envoyé.');
  },
};
const canWrite = (r: WireRow) => toWrite(rawOf(r)) && live(rawOf(r));
const studies = (doc: string): ScreenMap[string] => ({
  needs: ['imaging:read'],
  list: { load: (ctx) => byRequest(ctx, scanned), empty: 'No examination was done yet.|Aucun examen fait pour l’instant.' },
  rowActions: { [doc]: report, 'Release to the patient': { ...release, when: releasable }, 'Open the examination|Ouvrir l’examen': openRequest },
});
const scanTags = (x: R) => (missed(x) ? [] : scanned(x) ? ['Scanned'] : x.arrivedAt ? ['Arrived'] : ['Expected']);
const equipmentCount = async (ctx: Ctx) => (await machineRows(ctx)).filter((m) => s(m.stateCode) === 'OUT_OF_SERVICE').length;

/** Not written as maintenance of the machine: that list holds 200 lines, and a cleaning after each patient would push open faults out of it. */
const NO_CLEANING = missing('The hospital’s system has no cleaning register yet. Use the paper register.|Le système de l’hôpital n’a pas encore de registre de désinfection. Utilisez le registre papier.');

export const IMAGING: ScreenMap = {
  'w-request-queue-radiology': { needs: ['imaging:read'],
    list: { load: (ctx) => byRequest(ctx, (x) => s(x.lifecycleState) === 'REQUESTED' && s(x.vettingState) !== 'RETURNED', (x) => ({ status: s(x.vettingState) === 'VETTED' && heldForPayment(x) ? WAITS_PAYMENT : s(x.vettingState) === 'VETTED' ? { label: 'Accepted|Acceptée', tone: 'ok' } : s(x.priority) !== 'ROUTINE' ? { label: label(PRIORITY, x.priority), tone: priorityTone(x.priority) } : { label: 'New|Nouvelle', tone: 'info' } })), empty: 'No imaging request waits.|Aucune demande d’imagerie en attente.' },
    rowActions: { 'Accept request': { ...vet, when: toVet }, 'Return request': { ...returnOrder, when: toVet }, 'Imaging report': report },
  },
  'w-reporting-queue': { needs: ['imaging:report'],
    list: { load: (ctx) => byRequest(ctx, toWrite, (x) => ({ status: s(x.reportStatus) === 'RETURNED' ? { label: 'Sent back|Renvoyé', tone: 'bad' } : s(x.reportStatus) === 'DRAFT' ? { label: 'Started|Commencé', tone: 'info' } : stateOf(x) })), empty: 'No report to write.|Aucun compte rendu à rédiger.' },
    rowActions: { ...NO_PROFILE, 'Write report': write, 'Imaging report': report, 'Open the examination|Ouvrir l’examen': openRequest },
  },
  'w-verification-queue': { needs: ['imaging:verify'],
    list: {
      async load(ctx) {
        const [xs, staff] = await Promise.all([queue(ctx, 'verification'), staffNames()]);
        return rowsOf(xs, ctx, (x) => ({
          id: s(x.versionId), status: x.criticalFinding === true ? { label: 'Critical|Critique', tone: 'bad' } : { label: 'To verify|À vérifier', tone: 'warn' }, sub: join(examOf(x, ctx), staff(x.authorId), when(x.submittedAt, ctx.lang)),
          facts: [['Examination|Examen', examOf(x, ctx)], ['Written by|Rédigé par', staff(x.authorId)], ['Sent|Envoyé', when(x.submittedAt, ctx.lang)], ['Order number|Numéro de demande', s(x.accessionNumber)], ['Correction', s(x.kind) === 'AMENDMENT' ? say('Yes|Oui', ctx.lang) : '']],
        }));
      }, empty: 'No report waits to be verified.|Aucun compte rendu à vérifier.',
    },
    rowActions: { ...NO_PROFILE, 'Verify and release': verify, 'Send back to the author|Renvoyer à l’auteur': sendBack, 'Read the report and images|Lire le compte rendu et les images': openRequest, 'Imaging report': report },
  },
  'w-screening-review': { needs: ['imaging:screening-review'],
    list: { load: async (ctx) => rowsOf(await queue(ctx, 'screening'), ctx, (x) => ({ status: { label: x.arrivalScreeningReview === true ? 'Asked on arrival|Posé à l’arrivée' : 'To decide|À décider', tone: 'warn' } })), empty: 'No questionnaire waits for a decision.|Aucun questionnaire en attente.' },
    rowActions: { ...NO_PROFILE, Decide: decide, 'Read the answers|Lire les réponses': openRequest },
  },
  'w-critical-findings': { needs: ['imaging:verify', 'imaging:acquire'],
    list: {
      async load(ctx) {
        const [xs, staff] = await Promise.all([criticalList(), staffNames()]);
        return rowsOf(xs, ctx, (x) => ({
          id: s(x.alertId), sub: join(examOf(x, ctx), when(x.raisedAt, ctx.lang)), status: x.escalatedAt ? { label: 'Overdue|En retard', tone: 'bad' } : { label: 'To tell|À annoncer', tone: 'bad' },
          facts: [['Doctor to tell|Médecin à informer', staff(x.recipientId)], ['Tell before|À annoncer avant', when(x.dueAt, ctx.lang)], ['Calls so far|Appels déjà faits', Array.isArray(x.attempts) ? x.attempts.length : 0], ['Order number|Numéro de demande', s(x.accessionNumber)]],
        }));
      }, empty: 'No critical finding waits for a call.|Aucun résultat critique n’attend un appel.',
    },
    rowActions: { 'Record the phone call': phone, 'Imaging report': report },
  },
  'radiologist:w-schedule': schedule, 'sonographer:w-schedule': schedule, 'radiologist:w-studies-and-images': studies('Imaging report'), 'sonographer:w-studies-and-images': studies('Ultrasound report'),
  'w-radiation-dose-log': { needs: ['imaging:read'],
    list: { load: doseRows, empty: 'No dose is recorded.|Aucune dose enregistrée.' },
    rowActions: {
      ...NO_PROFILE, 'Add a dose': missing('The dose is written with the examination and then never changed. Record it in “Arrivals and scanning”.|La dose est notée avec l’examen et ne change plus. Notez-la dans « Arrivées et examens ».'),
      'Print dose log': table(['Date', 'Patient', 'Examination|Examen', 'Dose', 'Machine|Appareil'], doseRows, (r, ctx) => { const x = rawOf(r); return [when(x.performedAt, ctx.lang), r.title, examOf(x, ctx), doseText(x, ctx), s(x.machineName)]; }),
    },
  },
  'w-repeat-and-reject': repeats, 'radiologist:w-registers': registers, 'sonographer:w-registers': registers,
  'w-scanning': { needs: ['imaging:read'],
    list: { load: (ctx) => byRequest(ctx, (x) => expected(x) || scannable(x) || missed(x) || s(x.lifecycleState) === 'ACQUIRED', (x) => ({ tags: scanTags(x), ...(held(x) ? { status: HELD } : {}) }), withArrival), empty: 'No patient is expected.|Aucun patient attendu.' },
    actions: {
      'Check in': checkIn(), 'Safety screening': screening, 'Record the scan': recordScan(), 'Patient did not come': noShow, 'Vet and set protocol': vetPage,
      'Attach images': missing('Images come from the machine by themselves. Add any other picture on the hospital computer.|Les images viennent de l’appareil. Ajoutez toute autre image sur l’ordinateur de l’hôpital.'),
      'Register an order': missing('The doctor asks for the examination in the patient’s visit, and it arrives here.|Le médecin demande l’examen dans la visite du patient, et la demande arrive ici.'),
    },
    rowActions: {
      'Check in|Arrivée': { ...checkIn('Check in|Arrivée'), when: (r) => mayArrive(rawOf(r)) }, 'Safety screening|Questionnaire de sécurité': { ...screening, title: 'Safety screening|Questionnaire de sécurité', when: (r) => answersKept && mayAsk(rawOf(r)) },
      'Record the scan|Enregistrer l’examen': { ...recordScan('Record the scan|Enregistrer l’examen'), when: (r) => scannable(rawOf(r)) && !held(rawOf(r)) }, 'Repeat or reject an image|Reprise ou rejet': { ...repeat, title: 'Repeat or reject an image|Reprise ou rejet', when: (r) => scanned(rawOf(r)) },
    },
  },
  'w-results-release': { needs: ['imaging:read'],
    list: { load: (ctx) => byRequest(ctx, (x) => s(x.lifecycleState) === 'VERIFIED', (x) => ({ status: x.releasedAt ? { label: 'Released|Remis', tone: 'ok' } : { label: 'To hand over|À remettre', tone: 'warn' } })), empty: 'No verified result to hand over.|Aucun résultat vérifié à remettre.' },
    actions: {
      // Billing takes every requested examination by itself (ChargeCaptureWorker, IMAGING).
      'Send to cashier': missing('The examination goes on the patient’s bill by itself. Send the patient to the cashier.|L’examen s’ajoute tout seul à la facture du patient. Envoyez le patient à la caisse.'),
      'Change a verified report': amend(),
      'Ask for a price change': missing('This desk cannot see the prices yet. Ask the finance office directly.|Ce poste ne voit pas encore les tarifs. Adressez-vous directement au service financier.'),
      'Print tariff list': missing('This desk cannot see the prices yet. Ask the cashier for the price list.|Ce poste ne voit pas encore les tarifs. Demandez la liste des tarifs à la caisse.'),
    },
    rowActions: { 'Hand over the result|Remettre le résultat': { ...release, title: 'Hand over the result|Remettre le résultat', submitLabel: 'Save|Enregistrer', when: releasable }, 'Change this report|Modifier ce compte rendu': { ...amend('Change a verified report|Modifier un compte rendu validé'), when: (r) => s(rawOf(r).reportStatus) === 'VERIFIED' }, 'Imaging report|Compte rendu d’imagerie': report },
  },
  'w-machines': { needs: ['imaging:read'],
    list: { load: machines, empty: 'No machine is registered.|Aucun appareil enregistré.' },
    actions: {
      'Report a fault': { needs: ['imaging:acquire', 'imaging:verify'], fields: [{ l: 'Machine|Appareil', ty: 'select', req: true, options: allMachines }, { l: 'What happens|Ce qui se passe', ty: 'textarea', req: true }, USABLE], async submit({ values: v, key }) { await fault(v[0], v[1], v[2] === 'Yes', key); return sent(FAULT); } },
      'Record a quality check': qualityCheck,
    },
  },
  'w-badges': { needs: ['imaging:read'],
    list: { load: badges, empty: 'No dose reading is recorded.|Aucune lecture enregistrée.' },
    actions: { 'Enter a reading': badgeForm(false), 'Print statement': table(['Wearer|Porteur', 'Month|Mois', 'Dose mSv', 'Year mSv|Année mSv'], badges, (r) => { const x = rawOf(r); return [r.title, s(x.periodLabel), s(x.monthMsv), s(x.yearMsv)]; }) },
  },
  'w-contrast': stockPage, 'w-contrast-and-consumables': stockPage,
  'w-arrival-queue': { needs: ['imaging:read'],
    list: { load: (ctx) => byRequest(ctx, (x) => waiting(x) && (expected(x) || !!x.arrivedAt), (x) => (held(x) ? { status: HELD } : {}), withArrival), empty: 'No patient is expected.|Aucun patient attendu.' },
    actions: { 'Preparation and identity check': checkIn() },
    rowActions: { ...NO_PROFILE, 'Record arrival': { ...arrival, when: (r) => mayArrive(rawOf(r)) }, 'Safety questions|Questions de sécurité': { ...screening, title: 'Safety questions|Questions de sécurité', when: (r) => answersKept && mayAsk(rawOf(r)) } },
  },
  'w-scanning-queue': { needs: ['imaging:read'],
    list: {
      async load(ctx) {
        const [ready, all] = await Promise.all([queue(ctx, 'acquisition'), queue(ctx, 'requests')]);
        const done = all.filter((x) => live(x) && s(x.lifecycleState) === 'ACQUIRED');
        return rowsOf([...ready, ...done.filter((x) => !ready.some((y) => s(y.requestId) === s(x.requestId)))], ctx, (x) => ({
          status: s(x.lifecycleState) === 'ACQUIRED' ? { label: 'Done|Fait', tone: 'ok' } : held(x) ? HELD : heldForPayment(x) ? WAITS_PAYMENT : x.readyToScan === false ? { label: 'Not arrived|Pas arrivé', tone: 'plain' } : { label: 'Ready|Prêt', tone: 'ok' },
        }));
      }, empty: 'No examination waits.|Aucun examen en attente.',
    },
    actions: { 'Record probe cleaning': NO_CLEANING, 'Print cleaning log': NO_CLEANING },
    rowActions: { ...NO_PROFILE, 'Record exam': { ...recordScan(), when: (r) => scannable(rawOf(r)) && rawOf(r).readyToScan !== false }, 'Repeat or reject an image': { ...repeat, when: (r) => scanned(rawOf(r)) }, 'Ultrasound report': report },
  },
  'w-rooms-and-machines': { needs: ['imaging:read'], list: { load: machines, empty: 'No machine is registered.|Aucun appareil enregistré.' }, rowActions: { 'Report a fault': rowFault } },
  'w-maintenance-and-qc': { needs: ['imaging:read'],
    list: {
      async load(ctx) {
        const [recs, ms] = await Promise.all([maintenance(), machineRows(ctx)]), known = new Set(ms.map((m) => s(m.machineId)));
        const T: Record<string, Tone> = { OPEN: 'warn', PLANNED: 'info', CLOSED: 'ok', DUE: 'warn', PASSED: 'ok', FAILED: 'bad' };
        // A machine with nothing written yet still has its line, so work on it can be recorded.
        return [
          ...recs.filter((r) => known.has(s(r.machineId))).map((r): WireRow => ({ id: s(r.recordId), title: s(r.machineName), sub: join(s(r.title), when(r.reportedAt, ctx.lang)), status: { label: label(REC, r.stateCode), tone: T[s(r.stateCode)] ?? 'plain' }, facts: [['Room|Salle', s(r.machineRoom)], ['Due|Échéance', showDate(s(r.dueDate), ctx.lang)], ['Result|Résultat', s(r.resultValue)], ['Note', s(r.note)]], raw: r })),
          ...ms.filter((m) => !recs.some((r) => s(r.machineId) === s(m.machineId))).map((m): WireRow => ({ id: s(m.machineId), title: s(m.name), sub: s(m.room), status: { label: 'Nothing recorded|Rien de noté', tone: 'plain' }, raw: m })),
        ];
      }, empty: 'No machine is registered.|Aucun appareil enregistré.',
    },
    rowActions: { 'Log maintenance': logWork, 'Report a fault': rowFault },
  },
  'w-staff-dose-badges': { needs: ['imaging:read'], list: { load: badges, empty: 'No dose reading is recorded.|Aucune lecture enregistrée.' }, rowActions: { 'Record reading': badgeForm(true) } },
  'w-so-report': { needs: ['imaging:read'],
    list: { load: (ctx) => byRequest(ctx, scanned, (x) => ({ tags: [toWrite(x) ? 'To write' : s(x.lifecycleState) === 'REPORTED' ? 'To verify' : 'Released'] })), empty: 'No scan report yet.|Aucun compte rendu pour l’instant.' },
    actions: {
      'Obstetric scan report': obstetric, 'General scan report': general, 'Urgent finding': urgent,
      'Print report draft': missing('Open the examination in the list below, then choose “Report draft”.|Ouvrez l’examen dans la liste ci-dessous, puis choisissez « Brouillon du compte rendu ».'),
    },
    rowActions: { 'Write this report|Rédiger ce compte rendu': { ...write, title: 'Write this report|Rédiger ce compte rendu', submitLabel: 'Send|Envoyer', when: canWrite }, 'Ultrasound report|Compte rendu d’échographie': report, 'Report draft|Brouillon du compte rendu': { ...reportDraft, when: unverified } },
  },
};

export const radiologyHome: HomeWire = home([
  async () => [{ label: 'Critical findings to tell|Résultats critiques à annoncer', count: (await criticalList()).length, screen: 'w-critical-findings', tone: 'bad' }],
  async () => [{ label: 'Reports to verify|Comptes rendus à vérifier', count: (await items('worklists/verification')).length, screen: 'w-verification-queue', tone: 'warn' }],
  async (ctx) => {
    const xs = (await queue(ctx, 'requests')).filter(live);
    return [{ label: 'Imaging requests|Demandes d’imagerie', count: xs.filter((x) => s(x.vettingState) === 'NEW' && s(x.lifecycleState) === 'REQUESTED').length, screen: 'w-request-queue-radiology', tone: 'info' }, { label: 'Reports to write|Comptes rendus à rédiger', count: xs.filter(toWrite).length, screen: 'w-reporting-queue', tone: 'warn' }];
  },
  async () => [{ label: 'Safety questionnaires|Questionnaires de sécurité', count: (await items('worklists/screening')).length, screen: 'w-screening-review', tone: 'warn' }],
]);
export const echoHome: HomeWire = home([
  async (ctx) => {
    const xs = (await queue(ctx, 'requests')).filter(live);
    return [
      { label: 'Patients expected|Patients attendus', count: xs.filter(expected).length, screen: 'w-arrival-queue', tone: 'info' }, { label: 'Arrived, to examine|Arrivés, à examiner', count: xs.filter((x) => !!x.arrivedAt && waiting(x)).length, screen: 'w-scanning-queue', tone: 'warn' },
      { label: 'Reports to write|Comptes rendus à rédiger', count: xs.filter(toWrite).length, screen: 'w-so-report', tone: 'warn' },
    ];
  },
  async (ctx) => [{ label: 'Machines out of service|Appareils hors service', count: await equipmentCount(ctx), screen: 'w-rooms-and-machines', tone: 'bad' }],
]);
