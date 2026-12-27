/**
 * Arrivals and the consultation queue as reception works them (clinical-core ConsultationArrivalHttpHandler and the reception queue).
 * The service gives the tickets, decides the step and the payment rule; these functions only shape the requests.
 */
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, Option, Tone, Wire, WireField, WireRow } from '../types';
import { join, serviceCode, showDate, showDateTime, showTime, stepKey } from '../util';
import { CHECKED_WITH, chosenRecord, nameOf, noOf, once, optional, otherRecord, people, personLine, pick, plain, patientCard, recordFields, receptionChoices, refuse, RIGHT, search, statusOf, type Person } from './common';

const A = 'triage/consultation-arrivals', Q = 'triage/reception-queue';
export type Point = { pointId: string; nameEn: string; nameFr: string; department?: string | null };
export type Arrival = {
  arrivalId: string; pointId: string; pointNameEn: string; pointNameFr: string; serviceDay: string; queueNumber: number; channel: string; patientId: string | null;
  declaredName: string | null; declaredPhone: string | null; answers?: { promptEn: string; promptFr: string; value: string; valueEn?: string | null; valueFr?: string | null }[];
  state: string; admission: string | null; queueState: string | null; revision: number; recordedAt: string; visitType: string | null; payLaterReason: string | null; paymentState: string | null;
  removalReasonCode: string | null; removalReason: string | null; appointmentId: string | null; appointmentPatientId: string | null; bookingReason: string | null; awaitingTriage?: boolean;
};
type Day = { serviceDay: string; arrivals: Arrival[]; points: Point[]; truncated: boolean; counts?: { byStage?: Record<string, number> } };
type Entry = { entryId: string; arrivalId: string | null; state: string; revision: number; calledCount?: number; calledAt?: string | null; sentInAt?: string | null };
/** What a row carries for its forms. */
export type Live = { arrival: Arrival; entry: Entry | null; patientId: string | null; step: Step; /** The hospital shows "No answer" at reception (m01.reception.noAnswerButton). */ noAnswer?: boolean };
export type Step = 'New' | 'At cashier' | 'Waiting' | 'Called' | 'Seen' | 'Removed';

export const ticketNo = (n: number) => `G-${String(n).padStart(3, '0')}`;
export const readDay = () => mx.get<Day>('clinical', A);
const STEP: Record<Step, { label: Bi; tone: Tone }> = {
  New: { label: 'To confirm|À confirmer', tone: 'warn' }, 'At cashier': { label: 'At cashier|À la caisse', tone: 'info' }, Waiting: { label: 'Waiting|En attente', tone: 'info' },
  Called: { label: 'Called|Appelé', tone: 'ok' }, Seen: { label: 'Seen|Vu', tone: 'plain' }, Removed: { label: 'Removed|Retiré', tone: 'plain' },
};
export function stepOf(a: Arrival, e: Entry | null): Step {
  if (a.state === 'CANCELLED' || a.queueState === 'REMOVED') return 'Removed';
  if (a.state === 'AWAITING_IDENTITY') return 'New';
  const q = e?.state ?? a.queueState;
  if (e?.sentInAt || q === 'IN_CONSULTATION' || q === 'COMPLETED') return 'Seen';
  if (a.paymentState === 'AWAITING_PAYMENT' || a.admission === 'AWAITING_PAYMENT') return 'At cashier';
  return q === 'CALLED' ? 'Called' : 'Waiting';
}
const PAY: Record<string, Bi> = {
  AWAITING_PAYMENT: 'At cashier|À la caisse', PAID: 'Cashier confirmed|Caisse confirmée', INSURED: 'Cashier confirmed|Caisse confirmée', TO_BE_PAID: 'To be paid|À payer',
  EMERGENCY_PAYMENT_DEFERRED: 'Pays later (emergency)|Paiera plus tard (urgence)', PAY_LATER: 'Pays later (emergency)|Paiera plus tard (urgence)', EMERGENCY_BYPASS: 'No payment needed|Sans paiement',
  NOT_REQUIRED: 'No payment needed|Sans paiement', PAYMENT_NOT_REQUIRED: 'No payment needed|Sans paiement', CREDIT: 'On credit|À crédit', EXEMPT: 'Exempt from payment|Exonéré de paiement', FEE_NOT_CONFIGURED: 'The fee is not set yet|Le tarif n’est pas encore fixé',
};
const VISIT: Record<string, Bi> = { NEW_PROBLEM: 'New problem|Nouveau problème', FOLLOW_UP: 'Follow-up|Suivi', EMERGENCY: 'Emergency|Urgence' };
const CAME: Record<string, Bi> = { SELF: 'Own phone|Son téléphone', GATE: 'Reception|Accueil', TRIAGE: 'Triage|Triage', APPOINTMENT: 'Appointment|Rendez-vous' };
const GONE: Record<string, Bi> = {
  PATIENT_LEFT: 'The person left|La personne est partie', REGISTERED_TWICE: 'Registered twice|Enregistrée deux fois', MOVED: 'Moved to another service|Envoyée vers un autre service', SENT_TO_EMERGENCY: 'Sent to emergency|Envoyée aux urgences', OTHER: 'Another reason|Autre motif',
};
const pointName = (p: { nameEn: string; nameFr: string }, ctx: Ctx) => pick(ctx, p.nameEn, p.nameFr);

/** One arrival as a line: who, where, since when and at which step. */
export function arrivalRow(a: Arrival, e: Entry | null, names: Map<string, Person>, ctx: Ctx, today?: string): WireRow {
  const step = stepOf(a, e), urgent = a.visitType === 'EMERGENCY', patientId = a.patientId;
  const service = pick(ctx, a.pointNameEn, a.pointNameFr);
  // Someone still waiting since an earlier day has a ticket number that is given again today: the date says which one it is.
  const came = today && a.serviceDay && a.serviceDay !== today ? showDateTime(a.recordedAt, ctx.lang) : showTime(a.recordedAt, ctx.lang);
  const raw: Live = { arrival: a, entry: e, patientId, step };
  return {
    id: a.arrivalId, title: patientId ? nameOf(names, patientId, ctx) : a.declaredName || pick(ctx, 'Name not given', 'Nom non donné'),
    sub: join(ticketNo(a.queueNumber), service, came, urgent && pick(ctx, 'Emergency', 'Urgence')),
    status: { ...STEP[step], ...(step === 'Waiting' && !e && ['AWAITING_TRIAGE', 'AWAITING_VITALS'].includes(a.admission ?? '') ? { label: (a.awaitingTriage !== true ? 'At triage|Au triage' : 'Go to triage|À envoyer au triage') as Bi } : {}), ...(urgent && step !== 'Seen' && step !== 'Removed' ? { tone: 'bad' as const } : {}) }, tags: [step, ...(urgent ? ['Urgent'] : [])],
    facts: [
      ['Ticket|Ticket', ticketNo(a.queueNumber)], ['Service|Service', service], ['Arrived|Arrivée', came], ['Came by|Venu par', CAME[a.channel]],
      ['Record number|Numéro de dossier', patientId && noOf(names, patientId)], ['Telephone|Téléphone', a.declaredPhone], ['Visit type|Type de visite', a.visitType && VISIT[a.visitType]],
      ['Payment|Paiement', a.paymentState && PAY[a.paymentState]], ['Emergency reason|Motif de l’urgence', a.payLaterReason], ['Reason of the booking|Motif du rendez-vous', a.bookingReason],
      ...(a.answers ?? []).map((x) => [`${x.promptEn}|${x.promptFr}`, pick(ctx, x.valueEn || x.value, x.valueFr || x.value)] as [Bi, string]),
      ['Called|Appels', e?.calledCount ? join(`${e.calledCount}`, showTime(e.calledAt, ctx.lang)) : null],
      ['Why removed|Motif du retrait', step === 'Removed' ? a.removalReason || (a.removalReasonCode && GONE[a.removalReasonCode]) : null],
    ],
    raw,
  };
}
/** Today's people with the ticket each holds. The queue adds who was called; a job that may not read it still sees the arrivals. */
export async function loadArrivals(ctx: Ctx, keep: (a: Arrival) => boolean = () => true): Promise<WireRow[]> {
  const [day, queue, { noAnswer }] = await Promise.all([readDay(), optional(mx.get<{ entries?: Entry[] }>('clinical', Q), { entries: [] }), receptionChoices()]);
  const entries = new Map((queue.entries ?? []).filter((e) => e.arrivalId).map((e) => [e.arrivalId!, e]));
  const arrivals = day.arrivals.filter(keep), names = await people(arrivals.map((a) => a.patientId));
  const order: Step[] = ['Called', 'New', 'Waiting', 'At cashier', 'Seen', 'Removed'];
  return arrivals.map((a) => arrivalRow(a, entries.get(a.arrivalId) ?? null, names, ctx, day.serviceDay)).map((r) => ({ ...r, raw: { ...live(r), noAnswer } }))
    .sort((x, y) => { const [p, q] = [live(x), live(y)]; return order.indexOf(p.step) - order.indexOf(q.step) || byTicket(p.arrival, q.arrival); });
}
/** Tickets in the order they were given: numbers start again each day, and people still waiting since an earlier day come first. */
export const byTicket = (a: Arrival, b: Arrival) => (a.serviceDay ?? '').localeCompare(b.serviceDay ?? '') || a.queueNumber - b.queueNumber;
export const live = (row: WireRow | null) => row!.raw as Live;
const isStep = (...s: Step[]) => (r: WireRow) => s.includes(live(r).step);

/** The active check-in points: what the drawing calls "Service". */
export const pointOptions = async (ctx: Ctx): Promise<Option[]> => (await readDay()).points.map((p) => ({ value: p.pointId, label: pointName(p, ctx) }));

/* ---- adding someone, and saying who they are ---- */
type Ticket = { arrivalId: string; queueNumber: number; state: string; revision?: number };
type Admitted = Ticket & { queueState?: string | null; admissionError?: string };
export type Placed = { queueNumber: number; en: string; fr: string };
/** Where the person goes next, as the hospital's own rules answered. */
export function placed(r: Pick<Admitted, 'queueNumber' | 'queueState' | 'admissionError'>): Placed {
  const [en, fr] = r.queueState === 'WAITING' || r.queueState === 'CALLED' ? ['In the queue.', 'Dans la file.']
    : r.queueState === 'AWAITING_PAYMENT' ? ['Send the person to the cashier first.', 'Envoyez d’abord la personne à la caisse.']
    : r.queueState === 'AWAITING_TRIAGE' ? ['Send the person to triage first.', 'Envoyez d’abord la personne au triage.']
    : r.admissionError ? ['Identity confirmed, but not in the queue yet: open the person in Arrivals.', 'Identité confirmée, mais pas encore dans la file : ouvrez la personne dans Arrivées.']
    : ['Identity confirmed. Look at Arrivals for the next step.', 'Identité confirmée. Voyez la suite dans Arrivées.'];
  return { queueNumber: r.queueNumber, en, fr };
}
type Identify = { patientId: string; visitType?: string; paymentIntent?: string; payLaterReason?: string; pointId?: string };
export const emergency = (reason: string): Omit<Identify, 'patientId'> => ({ visitType: 'EMERGENCY', paymentIntent: 'EMERGENCY_PAY_LATER', payLaterReason: reason.trim().slice(0, 200) });
/**
 * Says who the arrival is. The service has no command id here, so after a lost answer the second send is told "already done": then the arrival
 * is read again, and it counts as sent only when it carries this same patient.
 */
export async function identify(arrivalId: string, expectedRevision: number, body: Identify, key: string): Promise<Placed> {
  try {
    return placed(await mx.command<Admitted>('clinical', 'POST', `${A}/${seg(arrivalId)}/identify`, { expectedRevision, ...body }, key));
  } catch (e) {
    // Some installations cannot store the written reason of an emergency (503). An emergency never waits for that: the visit goes on as an
    // emergency, which is what lets the person be seen first, and the answer says that the reason must be told. Only the service's own answer
    // counts: any other 503 (the session could not be read, the service is away) stored nothing, so the same try with its reason is sent again.
    if (statusOf(e) === 503 && serviceCode(e) === 'unavailable' && body.payLaterReason) {
      const p = await identify(arrivalId, expectedRevision, { patientId: body.patientId, visitType: 'EMERGENCY', ...(body.pointId ? { pointId: body.pointId } : {}) }, stepKey(key, 90));
      return { ...p, en: `${p.en} The reason was not kept: tell the triage nurse yourself.`, fr: `${p.fr} Le motif n’a pas été gardé : dites-le vous-même à l’infirmier du triage.` };
    }
    if (statusOf(e) !== 409) throw e;
    const now = (await readDay()).arrivals.find((a) => a.arrivalId === arrivalId);
    if (now?.state === 'REGISTERED' && now.patientId === body.patientId) return placed({ ...now, queueState: now.queueState ?? now.admission });
    throw e;
  }
}
/** Gives a ticket and names the patient on it in one go (a person just registered). */
export async function arriveAndIdentify(ctx: Ctx, p: { patientId: string; pointId: string; name: string; phone?: string; emergency: string | null }, key: string, key2: string): Promise<Placed> {
  let t: Ticket;
  try { t = await mx.command<Ticket>('clinical', 'POST', A, { commandId: key, pointId: p.pointId, name: p.name.trim(), language: ctx.lang, ...(phoneOf(p.phone) ? { phone: phoneOf(p.phone) } : {}) }, key); } catch (e) {
    // Sent twice: the ticket of the first send names the patient by now, so the service no longer takes the same command. That ticket is the answer.
    if (serviceCode(e) !== 'command_id_reused') throw e;
    const now = (await readDay()).arrivals.find((a) => a.patientId === p.patientId && a.pointId === p.pointId && a.state === 'REGISTERED');
    if (!now) throw e;
    return placed({ ...now, queueState: now.queueState ?? now.admission });
  }
  return identify(t.arrivalId, t.revision ?? 1, { patientId: p.patientId, ...(p.emergency ? emergency(p.emergency) : {}) }, key2);
}
/** The service takes digits, spaces and a leading plus. */
const phoneOf = (v: string | undefined) => { const s = (v ?? '').replace(/[^\d+ ]/g, ' ').replace(/\s+/g, ' ').trim(); return s || undefined; };

type Question = { questionId: string; pointId: string | null; promptEn: string; promptFr: string; answerKind: string; active: boolean };
/** The hospital keeps a walk-in's reason as the answer to its own written question; without one there is nowhere to keep it. */
async function reasonQuestion(pointId: string): Promise<string | null> {
  const { questions } = await optional(mx.get<{ questions: Question[] }>('clinical', `${A}/questions`), { questions: [] });
  const text = questions.filter((q) => q.active && q.answerKind === 'TEXT' && (!q.pointId || q.pointId === pointId));
  return (text.find((q) => /reason|problem|wrong|why/i.test(q.promptEn) || /motif|raison|probl/i.test(q.promptFr)))?.questionId ?? null;
}
export async function walkIn(ctx: Ctx, p: { name: string; phone?: string; pointId: string; reason?: string }, key: string) {
  const reason = p.reason?.trim().slice(0, 200), q = reason ? await once(`${key}:q:${p.pointId}`, () => reasonQuestion(p.pointId)) : null;
  const r = await mx.command<Ticket>('clinical', 'POST', A, {
    commandId: key, pointId: p.pointId, name: p.name.replace(/\s+/g, ' ').trim(), language: ctx.lang, ...(phoneOf(p.phone) ? { phone: phoneOf(p.phone) } : {}), ...(q && reason ? { answers: [{ questionId: q, value: reason }] } : {}),
  }, key);
  return { ...r, reasonLost: !!reason && !q };
}
export const addWalkIn: FormWire = {
  needs: RIGHT.ticket,
  fields: [
    { l: 'Family name|Nom', ty: 'text', req: true }, { l: 'Given names|Prénoms', ty: 'text' }, { l: 'Telephone|Téléphone', ty: 'tel' },
    { l: 'Service|Service', ty: 'select', req: true, options: pointOptions }, { l: 'Reason|Motif', ty: 'textarea' },
  ],
  note: 'The person gets a ticket now. The sex is asked when the record is made or confirmed.|La personne reçoit un ticket maintenant. Le sexe est demandé à la création ou à la confirmation du dossier.',
  async submit({ values: v, key, ctx }) {
    const r = await walkIn(ctx, { name: `${v[0]} ${v[1] ?? ''}`, phone: v[2], pointId: v[3], reason: v[4] }, key), no = ticketNo(r.queueNumber);
    return { kind: 'sent', message: `Ticket ${no}. Now confirm who the person is.${r.reasonLost ? ' The reason was not kept: this hospital has no written question for it.' : ''}|Ticket ${no}. Confirmez maintenant l’identité.${r.reasonLost ? ' Le motif n’a pas été gardé : l’hôpital n’a pas de question écrite pour cela.' : ''}` };
  },
};

/** Records that may be this person: the one the appointment was booked for, then the same name or telephone. */
async function recordOptions(ctx: Ctx, row: WireRow | null): Promise<Option[]> {
  const a = live(row).arrival;
  const find = async (by: Parameters<typeof search>[0]) => { try { return await search(by); } catch (e) { if ([400, 422].includes(statusOf(e) ?? 0)) return []; throw e; } };
  const [byName, byPhone] = await Promise.all([a.declaredName && a.declaredName.trim().length > 1 ? find({ legalName: a.declaredName.trim() }) : [], a.declaredPhone ? find({ phone: a.declaredPhone }) : []]);
  const ids = [...new Set([a.appointmentPatientId, ...byPhone, ...byName].filter((x): x is string => !!x))].slice(0, 15), names = await people(ids);
  return [...ids.map((id) => ({ value: id, label: names.has(id) ? personLine(names.get(id)!, ctx.lang) : noOf(names, id) })), otherRecord(ctx)];
}
const nextMessage = (p: Placed): Bi => `Ticket ${ticketNo(p.queueNumber)}. ${p.en}|Ticket ${ticketNo(p.queueNumber)}. ${p.fr}`;
export const confirmArrival: FormWire & { when: (r: WireRow) => boolean } = {
  needs: RIGHT.identify, when: isStep('New'),
  fields: [
    ...recordFields(recordOptions), CHECKED_WITH,
    { l: 'Service|Service', ty: 'select', req: true, options: pointOptions },
    { l: 'Visit type|Type de visite', ty: 'select', o: [VISIT.NEW_PROBLEM, VISIT.FOLLOW_UP] },
    { l: 'Payment|Paiement', ty: 'select', o: ['Goes to the cashier|Passe à la caisse', 'Insurance checked|Assurance vérifiée'] },
  ],
  initial: (_c, row): Record<string, string> => ({ 4: live(row).arrival.pointId }),
  async submit({ values: v, row, key, ctx }) {
    const a = live(row).arrival, patientId = await once(`${key}:${v[0]}:${v[1]}:${v[2]}`, () => chosenRecord(ctx, v));
    const visitType = v[5] === 'New problem' ? 'NEW_PROBLEM' : v[5] === 'Follow-up' ? 'FOLLOW_UP' : undefined;
    const paymentIntent = v[6] === 'Goes to the cashier' ? 'SEND_TO_CASHIER' : v[6] === 'Insurance checked' ? 'INSURANCE_CHECKED' : undefined;
    return { kind: 'sent', message: nextMessage(await identify(a.arrivalId, a.revision, { patientId, ...(visitType ? { visitType } : {}), ...(paymentIntent ? { paymentIntent } : {}), ...(v[4] && v[4] !== a.pointId ? { pointId: v[4] } : {}) }, key).catch(plain(ctx))) };
  },
};
export const emergencyNoPayment: FormWire & { when: (r: WireRow) => boolean } = {
  needs: RIGHT.identify, when: isStep('New'),
  fields: [...recordFields(recordOptions), CHECKED_WITH, { l: 'What is wrong|Motif', ty: 'textarea', req: true }],
  note: 'Someone without a record: use “New record” and fill in the emergency line.|Personne sans dossier : utilisez « Nouveau dossier » et remplissez la ligne d’urgence.',
  async submit({ values: v, row, key, ctx }) {
    const a = live(row).arrival, patientId = await once(`${key}:${v[0]}:${v[1]}:${v[2]}`, () => chosenRecord(ctx, v));
    return { kind: 'sent', message: nextMessage(await identify(a.arrivalId, a.revision, { patientId, ...emergency(v[4]) }, key).catch(plain(ctx))) };
  },
};

/**
 * Puts a registered arrival on the triage nurse's list (POST triage/patients/{id}/cases/{id}/intake). The case takes the arrival's own id, and the command the same id with
 * its version digit changed, as the web does: whoever presses, and however often, there is one case.
 */
export const toTriage: FormWire & { when: (r: WireRow) => boolean } = {
  needs: ['triage:intake'], title: 'Send to triage|Envoyer au triage', submitLabel: 'Send to triage|Envoyer au triage', fields: [],
  when: (r) => { const { arrival: a, entry } = live(r); return !entry && !!a.patientId && a.state === 'REGISTERED' && a.awaitingTriage === true; },
  async submit({ row, ctx }) {
    const a = live(row).arrival, commandId = `${a.arrivalId.slice(0, 14)}8${a.arrivalId.slice(15)}`;
    await mx.command('clinical', 'POST', `triage/patients/${seg(a.patientId!)}/cases/${seg(a.arrivalId)}/intake`, { commandId, expectedRevision: 0 }, commandId).catch(plain(ctx));
    return { kind: 'sent', message: 'On the triage list. Send the person to the triage nurse.|Sur la liste du triage. Envoyez la personne à l’infirmier du triage.' };
  },
};

/* ---- the queue: call, call again, no answer, gone in, remove ---- */
const act = (action: string, done: Bi, title: Bi, when: (l: Live) => boolean): FormWire & { when: (r: WireRow) => boolean } => ({
  needs: RIGHT.queue, title, submitLabel: title, fields: [], when: (r) => !!live(r).entry && when(live(r)),
  note: action === 'CALL' || action === 'CALL_AGAIN' ? 'The person is called to the door set for this check-in point.|La personne est appelée à la porte fixée pour ce point d’enregistrement.' : undefined,
  async submit({ row, key }) {
    const e = live(row).entry!;
    await mx.command('clinical', 'POST', `${Q}/${seg(e.entryId)}`, { commandId: key, action, expectedRevision: e.revision }, key);
    return { kind: 'sent', message: done };
  },
});
const waits = (l: Live) => l.entry?.state === 'WAITING', called = (l: Live) => l.entry?.state === 'CALLED' && !l.entry.sentInAt;
export const CALL = (title: Bi) => act('CALL', 'Called.|Appel lancé.', title, waits);
export const callActions: Record<string, Wire & { when?: (r: WireRow) => boolean }> = {
  'Call again|Rappeler': act('CALL_AGAIN', 'Called again.|Rappel lancé.', 'Call again|Rappeler', called),
  'Gone in|Entré': act('SENT_IN', 'Recorded: the person has gone in.|Noté : la personne est entrée.', 'Gone in|Entré', called),
  'No answer|Pas de réponse': act('NO_ANSWER', 'Recorded: no answer. The person waits again.|Noté : pas de réponse. La personne attend de nouveau.', 'No answer|Pas de réponse', (l) => l.noAnswer === true && called(l)),
};

const REASONS: Record<string, string> = { Left: 'PATIENT_LEFT', 'Registered twice': 'REGISTERED_TWICE', 'Wrong queue': 'OTHER', 'Sent to emergency': 'SENT_TO_EMERGENCY' };
/** Out of the queue when the person has a place in it; otherwise the arrival itself is closed, with the reason in words. */
async function remove(l: Live, reason: string, note: string, key: string) {
  const { arrival: a, entry: e } = l;
  if (e) {
    await mx.command('clinical', 'POST', `${Q}/${seg(e.entryId)}`, { commandId: key, action: 'REMOVE', expectedRevision: e.revision, reasonCode: REASONS[reason] }, key);
    return;
  }
  try {
    await mx.command('clinical', 'POST', `${A}/${seg(a.arrivalId)}/cancel`, { expectedRevision: a.revision, reason: join(reason, note).slice(0, 200) }, key);
  } catch (err) {
    // No command id on this route: a second send after a lost answer finds the arrival already closed (409, or 404 when its patient is no longer in the desk's care).
    if (![404, 409].includes(statusOf(err) ?? 0) || (await readDay()).arrivals.find((x) => x.arrivalId === a.arrivalId)?.state !== 'CANCELLED') throw err;
  }
}
const whyFields: WireField[] = [
  { l: 'Reason|Motif', ty: 'select', req: true, o: ['Left|Partie', 'Registered twice|Enregistrée deux fois', 'Wrong queue|Mauvaise file', 'Sent to emergency|Envoyée aux urgences'] },
  { l: 'Note|Note', ty: 'textarea', hint: 'Kept only for a person who is not in the queue yet.|Gardée seulement si la personne n’est pas encore dans la file.' },
];
const gone: Bi = 'Removed from the queue.|Retirée de la file.';
export const removeFromPage: FormWire = {
  needs: RIGHT.queue,
  fields: [{ l: 'Ticket or person|Ticket ou personne', ty: 'select', req: true, options: async (ctx) => (await loadArrivals(ctx)).filter(isStep('New', 'At cashier', 'Waiting', 'Called')).map((r) => ({ value: r.id, label: join(ticketNo(live(r).arrival.queueNumber), r.title) })) }, ...whyFields],
  async submit({ values: v, key, ctx }) {
    const row = await once(`${key}:${v[0]}`, async () => (await loadArrivals(ctx)).find((r) => r.id === v[0]) ?? null);
    if (!row) throw refuse(ctx, 'This person is no longer on today’s list.', 'Cette personne n’est plus sur la liste du jour.');
    await remove(live(row), v[1], v[2] ?? '', key);
    return { kind: 'sent', message: gone };
  },
};
export const removeRow: FormWire & { when: (r: WireRow) => boolean } = {
  needs: RIGHT.queue, title: 'Remove from the queue|Retirer de la file', submitLabel: 'Remove from the queue|Retirer de la file', when: isStep('New', 'At cashier', 'Waiting', 'Called'), fields: whyFields,
  async submit({ values: v, row, key }) { await remove(live(row), v[0], v[1] ?? '', key); return { kind: 'sent', message: gone }; },
};
/** A request that ran out while the person was away (often looking for money) is asked again as it was. */
export const sendAgain: FormWire & { when: (r: WireRow) => boolean } = {
  needs: RIGHT.sendAgain, title: 'Send to the queue again|Remettre dans la file', submitLabel: 'Send to the queue again|Remettre dans la file', fields: [],
  when: (r) => live(r).arrival.admission === 'HOLD_EXPIRED' && !live(r).arrival.queueState,
  async submit({ row, key, ctx }) {
    const a = live(row).arrival;
    return { kind: 'sent', message: nextMessage(placed({ ...a, ...(await mx.command<Admitted>('clinical', 'POST', `${A}/${seg(a.arrivalId)}/send-again`, {}, key).catch(plain(ctx))), queueNumber: a.queueNumber })) };
  },
};

/* ---- papers ---- */
export const ticketDoc: DocWire = {
  needs: RIGHT.arrivals, kind: 'doc',
  load: async (ctx, row) => {
    const a = live(row).arrival, no = ticketNo(a.queueNumber);
    // On the waiting-room list the title is the ticket itself: the paper then carries no name.
    return { number: no, facts: [['Name|Nom', row!.title === no ? null : row!.title], ['Service|Service', pick(ctx, a.pointNameEn, a.pointNameFr)], ['Date|Date', showDate(a.recordedAt, ctx.lang)], ['Arrived|Arrivée', showTime(a.recordedAt, ctx.lang)]] };
  },
};
export const cardDoc: DocWire = { needs: RIGHT.card, kind: 'doc', load: (ctx, row) => patientCard(ctx, live(row).patientId) };
const lines = (rows: WireRow[], cells: (r: WireRow, a: Arrival) => (string | undefined)[]) => rows.map((r) => cells(r, live(r).arrival).map((x) => x ?? ''));
const total = (rows: WireRow[]): [Bi, string][] => [['Total|Total', String(rows.length)]];
export const arrivalsRegister: DocWire = {
  needs: RIGHT.arrivals, kind: 'doc',
  load: async (ctx) => { const rows = (await loadArrivals(ctx)).sort((x, y) => byTicket(live(x).arrival, live(y).arrival));
    return { number: showDate(new Date().toISOString(), ctx.lang), lines: lines(rows, (r, a) => [ticketNo(a.queueNumber), r.title, CAME[a.channel], showTime(a.recordedAt, ctx.lang), r.status?.label]), totals: total(rows) }; },
};
export const queueList: DocWire = {
  needs: RIGHT.arrivals, kind: 'doc',
  load: async (ctx) => { const rows = (await loadArrivals(ctx)).filter(isStep('Waiting', 'Called', 'At cashier'));
    return { number: showDate(new Date().toISOString(), ctx.lang), lines: lines(rows, (r, a) => [ticketNo(a.queueNumber), r.title, pick(ctx, a.pointNameEn, a.pointNameFr), r.status?.label]), totals: total(rows) }; },
};
