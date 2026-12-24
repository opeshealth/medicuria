/** Triage nurse: find a patient, walk-in arrivals, vital signs, red flags, sharing patients between rooms. */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import { getArrivals } from '../../../triage/triageFlow';
import { openArrival, waitingArrivals, type Waiting } from '../../../triage/waitingArrivals';
import { mxConsultQueue, mxPoints } from '../../../staff/api';
import type { Bi } from '../../spec';
import { by, doc, int, opens, people, profile, rawOf, rows, say, sent, str, type Raw } from '../doctor/common';
import { can, recordNo } from '../shared/common';
import { searchBody } from '../shared/registry';
import type { Ctx, FormWire, HomeWire, Option, ScreenMap, Tone, Values, WireRow } from '../types';
import { isoDate, join, num, showDateTime, showTime, stepKey } from '../util';
import { VITAL_LIMITS as LIMIT } from '../../../triage/vitalLimits';
import { alertRefused, arrivedAt, asked, assess, NO_ALERT, orNone, post, queue, ranges, readingName, readingValue, readings, T, tellDoctor, YES_NO } from './common';

// ---------------------------------------------------------------- find a patient

/** The number on the patient's card, a phone number, a birth date, the first eight signs of the record, the old file number, or a name. */
export function searchBodies(text: string): Raw[] {
  const t = text.trim(), born = isoDate(t), digits = t.replace(/[\s().+-]/g, '');
  if (born) return [{ dateOfBirth: born }];
  const out: Raw[] = [], card = searchBody(t)?.patientNumber;
  if (card) out.push({ patientNumber: card });
  if (/^[0-9a-f]{8}$/i.test(t)) out.push({ recordPrefix: t.toLowerCase() });
  if (/^\d{6,20}$/.test(digits)) out.push({ phone: t });
  if (/\d/.test(t)) out.push({ fileNumber: t });
  return out.length ? out : [{ legalName: t }];
}
const plain = (s: unknown) => str(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Some jobs may read the register but not search it: the last patients registered are looked through instead. */
async function findRecent(text: string, ctx: Ctx): Promise<Raw[]> {
  const t = plain(text.trim()), born = isoDate(text.trim()), digits = t.replace(/\D/g, '');
  const all = rows((await asked(ctx, () => mx.get<Raw>('clinical', 'clinical/patients', { order: 'recent', limit: 100 }))).items);
  if (born) return all.filter((x) => str(x.dateOfBirth) === born);
  return all.filter((x) => t.split(/\s+/).every((w) => plain(x.legalName).includes(w)) || str(x.patientId).toLowerCase().startsWith(t) || (digits.length >= 6 && str(x.phone).replace(/\D/g, '').includes(digits)));
}
/** Finds a patient by name, number or phone, in the ways the hospital allows this person. */
async function find(text: string, ctx: Ctx): Promise<WireRow[]> {
  let recent = false;
  for (const body of searchBodies(text)) {
    if (recent) break;
    const items = rows((await asked(ctx, () => mx.command<Raw>('clinical', 'POST', 'clinical/patients/search', body)).catch((e: unknown) => {
      // A service without the card number search answers 400: the other ways of looking still go on.
      if (body.patientNumber && e instanceof ApiError && [400, 422].includes(e.status)) return { items: [] } as Raw;
      if (e instanceof ApiError && e.status === 403) { recent = true; return findRecent(text, ctx).then((items): Raw => ({ items })); }
      throw e;
    })).items);
    if (recent && !items.length) throw new ApiError(404, say('Not among the last 100 patients registered. Ask the reception to search for the patient.|Pas parmi les 100 derniers patients enregistrés. Demandez à l’accueil de chercher le patient.', ctx));
    if (!items.length) continue;
    const who = await people(items.map((x) => x.patientId), ctx);
    return items.map((x): WireRow => ({ id: str(x.patientId), title: who(x.patientId).name, sub: who(x.patientId).line, raw: x,
      facts: [['Record number|N° de dossier', recordNo(str(x.patientId).toLowerCase())], ['Age and sex|Âge et sexe', who(x.patientId).line]],
      status: str(x.identityStatus) === 'VERIFIED' ? { label: 'Identity checked|Identité vérifiée', tone: 'ok' } : { label: 'Identity not checked|Identité non vérifiée', tone: 'plain' } }));
  }
  return [];
}

// ---------------------------------------------------------------- the triage queue

export const STAGE: Record<string, [Bi, Tone]> = {
  ARRIVED: ['Arrived|Arrivé', 'info'], WAITING: ['Waiting|En attente', 'info'], CALLED: ['Called|Appelé', 'info'], ASSESSING: ['Being assessed|En évaluation', 'warn'],
  ASSESSED: ['Priority to set|Priorité à donner', 'warn'], PRIORITIZED: ['For the doctor|Pour le médecin', 'ok'], ASSIGNED: ['With the doctor|Chez le médecin', 'ok'],
  HANDED_OVER: ['Handed over|Transmis', 'plain'], CLOSED: ['Closed|Terminé', 'plain'],
};
export const BEFORE = ['ARRIVED', 'WAITING', 'CALLED', 'ASSESSING'];
export const statusOf = (stage: unknown) => { const s = STAGE[str(stage)]; return { label: s?.[0] ?? ('Open|Ouvert' as Bi), tone: s?.[1] ?? ('plain' as Tone) }; };
export type Label = { code: string; en: string; fr: string; first?: boolean };
export const priorities = async (): Promise<Label[]> => {
  const a = (await mx.get<Raw>('clinical', `${T}/acuity-policy`)).active as Raw | null;
  return rows(a?.labels).sort((x, y) => int(x.rank) - int(y.rank)).map((l) => ({ code: str(l.code), en: str(l.labelEn), fr: str(l.labelFr), first: int(l.rank) === 1 }));
};
export const priorityOptions = async (ctx: Ctx): Promise<Option[]> => (await priorities()).map((l) => ({ value: l.code, label: by(ctx, l.en, l.fr) }));
export async function caseRows(items: Raw[], ctx: Ctx): Promise<WireRow[]> {
  const [who, names] = await Promise.all([people(items.map((x) => x.patientId), ctx), items.some((x) => x.priorityCode) ? orNone(priorities(), []) : []]);
  return items.map((x): WireRow => {
    const p = who(x.patientId), l = names.find((n) => n.code === str(x.priorityCode));
    return { id: str(x.caseId), title: p.name, sub: join(p.line, arrivedAt(str(x.arrivedAt), ctx), str(x.visitReason)), raw: x,
      // The hospital's first priority (rank 1), a first look that found an emergency, and a case raised by hand stay red at every step.
      urgent: x.emergency === true || x.manualEscalation === true || x.firstLook === 'EMERGENCY' || (l ? !!l.first : str(x.priorityCode).toLowerCase() === 'red'),
      status: x.emergency ? { label: 'Emergency|Urgence', tone: 'bad' } : statusOf(x.stage),
      facts: [['Record number|N° de dossier', recordNo(str(x.patientId).toLowerCase())], ['Age and sex|Âge et sexe', p.line], ['Arrived|Arrivée', showDateTime(str(x.arrivedAt), ctx.lang)], ['Reason for visit|Motif de la visite', str(x.visitReason)],
        ['Step|Étape', say(statusOf(x.stage).label, ctx)], ['Priority|Priorité', l && by(ctx, l.en, l.fr)]] };
  });
}
export const caseOf = (row: WireRow | null) => ({ patientId: str(rawOf(row).patientId), caseId: str(rawOf(row).caseId) });
const vitalsOf = opens((row) => { const c = caseOf(row); return `/(staff)/vitals/${encodeURIComponent(`${c.patientId}|${c.caseId}`)}`; });
/** Registered at reception, with no triage case yet (see src/triage/waitingArrivals). */
const isArrival = (row: WireRow | null) => !!rawOf(row).arrivalId;
export const VITALS_PAGE = { ...vitalsOf, when: (row: WireRow) => !isArrival(row) && BEFORE.includes(str(rawOf(row).stage)) };
/** The case of the row; for a patient still without one it is opened now, because the nurse starts. */
const startedCase = async (ctx: Ctx, row: WireRow | null) => {
  const c = caseOf(row);
  return isArrival(row) ? { ...c, caseId: await asked(ctx, () => openArrival(rawOf(row) as unknown as Waiting)) } : c;
};
export const startTriage: FormWire & { when?: (row: WireRow) => boolean } = {
  title: 'Start triage|Commencer le triage', submitLabel: 'Start|Commencer', fields: [], when: isArrival,
  submit: async ({ row, ctx }) => {
    const c = await startedCase(ctx, row);
    return sent('Triage is started.|Le triage est commencé.', `/(staff)/vitals/${encodeURIComponent(`${c.patientId}|${c.caseId}`)}`);
  },
};
/** Everybody the nurse still has to see: the queue, those signed and not sent on, and those registered at reception without a case. */
export async function triageList(ctx: Ctx, keep: (x: Raw) => boolean): Promise<Raw[]> {
  const [q, signed] = await Promise.all([queue(), signedCases()]), kept = together(q.filter(keep), signed);
  const arrivals = await waitingArrivals([...q, ...signed], ctx.lang === 'fr');
  return [...kept, ...(arrivals as unknown as Raw[])].sort((a, b) => str(a.arrivedAt).localeCompare(str(b.arrivedAt)));
}

const AWAKE: Record<string, string> = { Alert: 'A', 'Responds to voice': 'V', 'Responds to pain': 'P', Unresponsive: 'U' };
const notLooked = (row: WireRow | null) => { const r = rawOf(row); return !r.firstLook && !r.emergency && str(r.stage) !== 'ASSESSING'; };
const vitalsForm: FormWire = {
  fields: [
    { l: 'Temperature (°C)|Température (°C)', ty: 'number', req: true }, { l: 'BP top (mmHg)|TA systolique (mmHg)', ty: 'number', req: true },
    { l: 'BP bottom (mmHg)|TA diastolique (mmHg)', ty: 'number', req: true }, { l: 'Pulse (per minute)|Pouls (/min)', ty: 'number', req: true },
    { l: 'Breathing (per minute)|Respiration (/min)', ty: 'number', req: true }, { l: 'SpO₂ (%)|SpO₂ (%)', ty: 'number', req: true },
    { l: 'Pain (0–10)|Douleur (0–10)', ty: 'number' }, { l: 'SpO₂ taken on|SpO₂ mesurée sous', ty: 'select', req: true, o: ['Room air|Air ambiant', 'Oxygen|Oxygène'] },
    { l: 'Consciousness|Conscience', ty: 'select', req: true, o: ['Alert|Alerte', 'New confusion|Confusion récente', 'Responds to voice|Réagit à la voix', 'Responds to pain|Réagit à la douleur', 'Unresponsive|Aucune réponse'] },
    { l: 'Weight (kg)|Poids (kg)', ty: 'number' }, { l: 'Comment|Commentaire', ty: 'textarea' },
    // Asked only when nobody has looked at the patient yet (`looked` comes from initial).
    { l: 'First look: emergency signs?|Premier regard : signes d’urgence ?', ty: 'select', req: true, o: ['No emergency signs|Aucun signe d’urgence', 'Emergency signs|Signes d’urgence'], when: (v) => v.looked !== 'yes' },
    { l: 'What did you see?|Qu’avez-vous vu ?', ty: 'textarea', req: true, when: (v) => v.looked !== 'yes' && v[11] === 'Emergency signs' },
  ],
  initial: (_c, row): Values => (notLooked(row) ? {} : { looked: 'yes' }),
  check: (v) => [
    ...ranges(v, [[0, 'Temperature|Température', ...LIMIT.temp], [1, 'BP top|TA systolique', ...LIMIT.bp_sys], [2, 'BP bottom|TA diastolique', ...LIMIT.bp_dia], [3, 'Pulse|Pouls', ...LIMIT.pulse],
      [4, 'Breathing|Respiration', ...LIMIT.rr], [5, 'SpO₂', ...LIMIT.spo2], [6, 'Pain|Douleur', ...LIMIT.pain], [9, 'Weight|Poids', ...LIMIT.weight]]),
    ...((num(v[1] ?? '') ?? 999) <= (num(v[2] ?? '') ?? 0) ? ['The top blood pressure must be higher than the bottom one.|La systolique doit être plus haute que la diastolique.'] : []),
  ],
  submit: async ({ values: v, row, key, ctx }) => {
    // The triage service has no "new confusion" answer: it is written in the assessment instead of being turned into "Alert".
    const confused = v[8] === 'New confusion' ? say('New confusion|Confusion récente', ctx) : '';
    const { noAlert } = await assess(ctx, await startedCase(ctx, row), key, {
      look: v[11] === 'Emergency signs' ? { signs: true, what: v[12] } : v[11] ? { signs: false } : undefined,
      readings: readings({ BODY_TEMPERATURE: v[0], BP_SYSTOLIC: v[1], BP_DIASTOLIC: v[2], HEART_RATE: v[3], RESPIRATORY_RATE: v[4], [v[7] === 'Oxygen' ? 'SPO2_ON_OXYGEN' : 'SPO2_ROOM_AIR']: v[5], PAIN_SCORE: v[6], BODY_WEIGHT: v[9], AVPU: AWAKE[v[8]] }),
      comment: join(confused, v[10]),
    });
    if (noAlert) return sent('Vital signs saved. NO alert went out from here. Call the doctor on duty now.|Constantes enregistrées. AUCUNE alerte n’est partie d’ici. Appelez maintenant le médecin de garde.');
    return sent('Vital signs saved.|Constantes enregistrées.');
  },
};

export const vitalsRecord = doc(async (ctx, row) => {
  const c = caseOf(row), a = await mx.get<Raw>('clinical', `${T}/patients/${seg(c.patientId)}/cases/${seg(c.caseId)}/assessment`);
  return { facts: [['Patient', row?.title], ['Reason for visit|Motif de la visite', str(a.arrivalReason)]],
    head: ['Reading|Constante', 'Value|Valeur', 'Time|Heure'],
    lines: rows(a.observations).filter((o) => !o.replacedBy).map((o) => [say(readingName(o.code), ctx), readingValue(o, ctx), showDateTime(str(o.takenAt), ctx.lang)]),
    text: str(a.narrative) ? [str(a.narrative)] : [] };
});

// ---------------------------------------------------------------- red flags

const flags = async () => {
  const [a, b] = await Promise.all([queue('MANUAL_ESCALATIONS'), queue('SAFETY_HOLDS')]);
  return [...new Map([...a, ...b].map((x) => [str(x.caseId), x])).values()];
};
const caseOptions = (load: () => Promise<Raw[]>) => async (ctx: Ctx): Promise<Option[]> => {
  const list = await load(), who = await people(list.map((x) => x.patientId), ctx);
  return [...new Map(list.map((x) => [str(x.patientId), { value: str(x.patientId), label: join(who(x.patientId).name, who(x.patientId).line) }])).values()];
};
const byReport = tellDoctor(caseOptions(async () => [...await flags(), ...await queue()]));
/** A job without ward tasks cannot write to the doctor in charge: it raises the alert on the triage itself, which opens the red flag. */
const mayReport = () => can('nursing_task:perform');
const tellFlag: FormWire = {
  fields: [{ l: 'Patient', ty: 'select', req: true, options: async (ctx) => {
    if (mayReport()) return (byReport.fields![0].options as (c: Ctx, r: null) => Promise<Option[]>)(ctx, null);
    const list = (await queue()).filter((x) => !x.manualEscalation && !['HANDED_OVER', 'CLOSED'].includes(str(x.stage))), who = await people(list.map((x) => x.patientId), ctx);
    return list.map((x) => ({ value: [x.patientId, x.caseId, x.revision].join('~'), label: join(who(x.patientId).name, who(x.patientId).line) }));
  } }, byReport.fields![1]],
  submit: async (a) => {
    if (mayReport()) return byReport.submit!(a);
    const [patientId, caseId, revision] = a.values[0].split('~');
    await post(a.ctx, `${T}/patients/${seg(patientId)}/cases/${seg(caseId)}/commands`, { commandId: a.key, expectedRevision: Number(revision), action: 'ESCALATION_RAISED', rationale: a.values[1].trim().slice(0, 500) }, a.key)
      .catch((e: unknown) => { throw alertRefused(e) ? new ApiError(409, say(NO_ALERT, a.ctx)) : e; });
    return sent('The red flag is raised on this triage. Call the doctor on duty as well.|Le signal d’alerte est ouvert sur ce triage. Appelez aussi le médecin de garde.');
  },
};
const acknowledge: FormWire = {
  note: 'Say yes to the last question only when the danger is over: the warning then leaves this list.|Répondez oui à la dernière question seulement si le danger est passé : l’alerte quitte alors cette liste.',
  fields: [{ l: 'Read back the value|Relire la valeur', ty: 'text', req: true }, { l: 'Action taken|Mesure prise', ty: 'textarea', req: true }, { l: 'Is the danger over?|Le danger est-il passé ?', ty: 'select', req: true, o: YES_NO }],
  submit: async ({ values: v, row, key, ctx }) => {
    const c = caseOf(row), path = `${T}/patients/${seg(c.patientId)}/cases/${seg(c.caseId)}/commands`, rev = int(rawOf(row).revision);
    const rationale = join(v[0], v[1]).slice(0, 500), over = v[2] === 'Yes';
    // The two steps always use the same revisions for the same entry, so a repeat after a lost answer is recognised.
    const resolve = (r: number) => { const id = stepKey(key, 1); return post(ctx, path, { commandId: id, expectedRevision: r, action: 'ESCALATION_RESOLVED', rationale }, id); };
    try { await post(ctx, path, { commandId: key, expectedRevision: rev, action: 'ESCALATION_ACKNOWLEDGED', rationale }, key); } catch (e) {
      // Already acknowledged by a colleague (409), or closed by this same entry before its answer was lost (412): close on the same revision.
      if (!over || !(e instanceof ApiError) || (e.status !== 409 && e.status !== 412)) throw e;
      await resolve(rev);
      return sent('The warning is closed.|L’alerte est close.');
    }
    if (over) await resolve(rev + 1);
    return sent(over ? 'Seen, and the warning is closed.|Vu, et l’alerte est close.' : 'Seen. The warning stays open.|Vu. L’alerte reste ouverte.');
  },
};

// ---------------------------------------------------------------- rooms

/** The service gives a nurse who has no room of their own only the line of the room that is named, so each open room is asked. */
async function roomQueues() {
  const points = (await mxPoints()).filter((p) => p.active), lines = await Promise.all(points.map((p) => orNone(mxConsultQueue(p.pointId), [])));
  return { points, wait: [...new Map(lines.flat().map((x) => [x.entryId, x])).values()] };
}
const isSigned = (x: Raw) => ['ASSESSED', 'PRIORITIZED'].includes(str(x.stage));
/** Signed cases, without a priority yet and with one: the service keeps them on two lists, and on neither once the visit is over. */
export const signedOnes = async (): Promise<Raw[]> => together(...await Promise.all(['AWAITING_PRIORITY', 'AWAITING_ASSIGNMENT'].map((v) => orNone(queue(v), [])))).filter(isSigned);
/** Arrivals whose triage is signed and who are in no room's line yet: the triage queue no longer shows them. */
export async function signedCases(): Promise<Raw[]> {
  const seen = await signedOnes(), ranks = can('triage:prioritize');
  // The service says where each stands. Whoever gives the priority still sees the patients waiting in a room's line.
  const place = (x: Raw) => x.standing as { handoff?: { outcome?: string }; ticketState?: string | null } | null | undefined;
  const told = seen.filter((x) => place(x)?.handoff?.outcome), signed = seen.filter((x) => !place(x)?.handoff?.outcome);
  const waiting = told.filter((x) => { const p = place(x)!, out = p.handoff!.outcome; return out !== 'CONSULTED' && p.ticketState !== 'IN_CONSULTATION' && (out !== 'QUEUED' || ranks); });
  if (!signed.length) return waiting;
  const { wait } = await orNone(roomQueues(), { points: [], wait: [] }), sentOn = new Set(wait.map((x) => str(x.triageCaseId).toLowerCase()));
  return [...waiting, ...signed.filter((x) => !sentOn.has(str(x.caseId).toLowerCase()))];
}
/** Two lists of arrivals, each arrival once. */
export const together = (...lists: Raw[][]): Raw[] => [...new Map(lists.flat().map((x) => [str(x.caseId), x])).values()];

/** The service keeps one name for a department, in English. The usual ones are said in both languages; a name of the hospital's own stays as written. */
const DEPARTMENTS: Record<string, Bi> = {
  outpatients: 'Outpatients|Consultations externes', outpatient: 'Outpatients|Consultations externes', emergency: 'Emergency|Urgences', maternity: 'Maternity|Maternité',
  paediatrics: 'Paediatrics|Pédiatrie', pediatrics: 'Paediatrics|Pédiatrie', surgery: 'Surgery|Chirurgie', medicine: 'Medicine|Médecine', theatre: 'Theatre|Bloc opératoire',
  laboratory: 'Laboratory|Laboratoire', imaging: 'Imaging|Imagerie', pharmacy: 'Pharmacy|Pharmacie',
};
const department = (name: string, ctx: Ctx) => say(DEPARTMENTS[str(name).trim().toLowerCase()] ?? str(name), ctx);

async function rooms(ctx: Ctx): Promise<WireRow[]> {
  const { points, wait } = await roomQueues();
  return points.map((p): WireRow => {
    const here = wait.filter((q) => q.pointId === p.pointId), n = here.filter((q) => q.state === 'WAITING' || q.state === 'CALLED').length;
    return { id: p.pointId, title: by(ctx, p.nameEn, p.nameFr), sub: join(department(p.department, ctx), p.staff.map((s) => s.displayName).join(', ')), raw: p,
      status: { label: `${n} waiting|${n} en attente`, tone: n > 5 ? 'warn' : n ? 'info' : 'ok' },
      facts: [['Waiting|En attente', n], ['In consultation|En consultation', here.filter((q) => q.state === 'IN_CONSULTATION').length], ['Staff|Personnel', p.staff.map((s) => s.displayName).join(', ')]] };
  });
}
/** The service accepts the call but keeps the patient out of the room's line (202, no entryId) until this is done. */
const HELD: Record<string, Bi> = {
  AWAITING_PAYMENT: 'the payment|le paiement', AWAITING_VITALS: 'the vital signs|les constantes', AWAITING_TRIAGE: 'the signed triage|le triage signé',
};
const held = (r: Raw | null) => {
  if (!r || !('entryId' in r) || r.entryId) return null;
  const [en, fr] = (HELD[str(r.state)] ?? 'a step before the consultation|une étape avant la consultation').split('|');
  return sent(`Not in this room’s line yet. Still waiting for: ${en}.|Pas encore dans la file de cette salle. En attente : ${fr}.`);
};
const moveHere: FormWire = {
  note: 'Only patients still waiting can change room.|Seuls les patients encore en attente peuvent changer de salle.',
  fields: [{ l: 'Patient', ty: 'select', req: true, options: async (ctx, row) => {
    const q = (await roomQueues()).wait.filter((x) => x.pointId !== row?.id && (x.state === 'WAITING' || x.state === 'CALLED')), who = await people(q.map((x) => x.patientId), ctx);
    return q.map((x) => ({ value: [x.patientId, x.triageCaseId ?? '', x.encounterId ?? ''].join('~'), label: join(who(x.patientId).name, by(ctx, x.pointNameEn, x.pointNameFr)) }));
  } }],
  submit: async ({ values, row, key, ctx }) => {
    const [patientId, triageCaseId, encounterId] = values[0].split('~');
    // One call moves the live ticket; sending it again changes nothing more.
    const r = await post(ctx, `${T}/consultation-queue`, { patientId, source: 'TRIAGE', pointId: row!.id, ...(triageCaseId ? { triageCaseId } : {}), ...(encounterId ? { encounterId } : {}) }, key);
    return held(r) ?? sent('The patient is moved to this room.|Le patient est envoyé vers cette salle.');
  },
};

/** After the signature: the patient joins the line of a consultation room. This is the hand-over the service keeps. */
export const sendToDoctor: FormWire & { when?: (row: WireRow) => boolean } = {
  title: 'Send to doctor|Envoyer au médecin', submitLabel: 'Send|Envoyer', when: (row) => isSigned(rawOf(row)),
  fields: [{ l: 'Room|Salle', ty: 'select', req: true, options: async (ctx) => (await roomQueues()).points.map((p) => ({ value: p.pointId, label: join(by(ctx, p.nameEn, p.nameFr), p.staff.map((s) => s.displayName).join(', ')) })) }],
  submit: async ({ values, row, key, ctx }) => {
    const c = caseOf(row);
    const r = await post(ctx, `${T}/consultation-queue`, { patientId: c.patientId, source: 'TRIAGE', pointId: values[0], triageCaseId: c.caseId }, key);
    return held(r) ?? sent('The patient is in this room’s line.|Le patient est dans la file de cette salle.');
  },
};

const walkIn = opens(() => '/(staff)/walk-in');
const toAssess = (x: Raw) => BEFORE.includes(str(x.stage));
export const NURSE: ScreenMap = {
  'nurse:search': {
    list: { load: async () => [], empty: 'Type a name, a phone number, a birth date or a record number.|Tapez un nom, un téléphone, une date de naissance ou un numéro de dossier.',
      search: { label: 'Name, phone, birth date or record number|Nom, téléphone, date de naissance ou n° de dossier', min: 2, load: (ctx, text) => find(text, ctx) } },
    actions: { 'Search by number': {
      submitLabel: 'Search|Chercher',
      fields: [{ l: 'Record or phone number|N° de dossier ou de téléphone', ty: 'text', req: true }],
      submit: async ({ values, ctx }) => {
        const hits = await find(values[0], ctx);
        if (!hits.length) return sent('No patient has this number. Check it, or search by name.|Aucun patient n’a ce numéro. Vérifiez-le ou cherchez par nom.');
        if (hits.length > 1) return sent('Several patients match. Use the search box on the page to choose.|Plusieurs patients correspondent. Choisissez avec la recherche de la page.');
        return sent(`Found: ${hits[0].title}|Trouvé : ${hits[0].title}`, `/(staff)/chart/${encodeURIComponent(hits[0].id)}`);
      },
    } },
    rowActions: { 'Open full profile|Ouvrir le dossier': profile },
  },
  'nurse:walkin': {
    list: { empty: 'Nobody has arrived today.|Personne n’est arrivé aujourd’hui.', load: async (ctx) => {
      const d = await getArrivals(), who = await people(d.arrivals.map((a) => a.patientId), ctx);
      return d.arrivals.slice(0, 200).map((a): WireRow => ({ id: a.arrivalId, title: a.patientId ? who(a.patientId).name : a.declaredName || say('Name not given|Nom non donné', ctx),
        sub: join(`${say('No.|N°', ctx)} ${a.queueNumber}`, by(ctx, a.pointNameEn, a.pointNameFr), showTime(a.recordedAt, ctx.lang)), raw: a,
        status: a.state === 'CANCELLED' ? { label: 'Cancelled|Annulé', tone: 'plain' } : a.identified ? { label: 'Registered|Enregistré', tone: 'ok' } : { label: 'To identify|À identifier', tone: 'warn' },
        facts: [['Queue number|Numéro', a.queueNumber], ['Where|Où', by(ctx, a.pointNameEn, a.pointNameFr)], ['Arrived|Arrivée', showTime(a.recordedAt, ctx.lang)]] }));
    } },
    // The arrival is registered on the screen this opens; a second button for the same screen is not offered.
    actions: { 'Send to cashier': walkIn },
  },
  vitals: {
    list: { empty: 'Nobody is waiting for vital signs.|Personne n’attend la prise des constantes.', load: async (ctx) => caseRows(await triageList(ctx, toAssess), ctx) },
    rowActions: { 'Start triage|Commencer le triage': startTriage, 'Save readings': { ...vitalsForm, when: (row) => toAssess(rawOf(row)) }, 'Send to doctor|Envoyer au médecin': sendToDoctor, 'Vital signs record|Fiche des constantes': { ...vitalsRecord, when: (row) => !isArrival(row) } },
  },
  'nurse:flags': {
    list: { empty: 'No red flag is open.|Aucun signal d’alerte n’est ouvert.', load: async (ctx) => (await caseRows(await flags(), ctx)).map((r) => ({ ...r, status: { label: rawOf(r).safetyHold ? 'Stopped for safety|Arrêté par sécurité' : 'Red flag|Signal d’alerte', tone: 'bad' as const } })) },
    actions: { 'Tell the doctor': tellFlag },
    rowActions: { 'Open full profile': profile, 'Vital signs record': vitalsRecord, Acknowledge: { ...acknowledge, when: (r) => !!rawOf(r).manualEscalation } },
  },
  'nurse:w-room-balance': { list: { load: rooms, empty: 'No consultation room is open.|Aucune salle de consultation n’est ouverte.' }, rowActions: { 'Move a patient here': moveHere } },
};

export const nurseHome: HomeWire = async () => {
  const q = await queue(), arrivals = await waitingArrivals(q), out = [
    { label: 'Red flags|Signaux d’alerte' as Bi, count: q.filter((x) => x.manualEscalation || x.safetyHold).length, screen: 'flags', tone: 'bad' as Tone },
    { label: 'Vital signs to take|Constantes à prendre' as Bi, count: q.filter(toAssess).length + arrivals.length, screen: 'vitals', tone: 'warn' as Tone },
  ];
  return out.filter((x) => x.count > 0);
};
