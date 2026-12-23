/** Triage nurse: find a patient, walk-in arrivals, vital signs, red flags, sharing patients between rooms. */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import { getArrivals } from '../../../g5/triageFlow';
import { mxConsultQueue, mxPoints } from '../../../staff/api';
import type { Bi } from '../../spec';
import { by, doc, int, opens, people, profile, rawOf, rows, say, sent, str, type Raw } from '../doctor/common';
import { recordNo } from '../shared/common';
import { searchBody } from '../shared/registry';
import type { Ctx, FormWire, HomeWire, Option, ScreenMap, Tone, Values, WireRow } from '../types';
import { isoDate, join, num, showDateTime, showTime, stepKey } from '../util';
import { VITAL_LIMITS as LIMIT } from '../../../g5/vitalLimits';
import { asked, assess, orNone, post, queue, ranges, readingName, readingValue, readings, T, tellDoctor, YES_NO } from './common';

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
async function find(text: string, ctx: Ctx): Promise<WireRow[]> {
  for (const body of searchBodies(text)) {
    const items = rows((await asked(ctx, () => mx.command<Raw>('clinical', 'POST', 'clinical/patients/search', body)).catch((e: unknown) => {
      // A service without the card number search answers 400: the other ways of looking still go on.
      if (body.patientNumber && e instanceof ApiError && [400, 422].includes(e.status)) return { items: [] } as Raw;
      throw e;
    })).items);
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
export type Label = { code: string; en: string; fr: string };
export const priorities = async (): Promise<Label[]> => {
  const a = (await mx.get<Raw>('clinical', `${T}/acuity-policy`)).active as Raw | null;
  return rows(a?.labels).sort((x, y) => int(x.rank) - int(y.rank)).map((l) => ({ code: str(l.code), en: str(l.labelEn), fr: str(l.labelFr) }));
};
export const priorityOptions = async (ctx: Ctx): Promise<Option[]> => (await priorities()).map((l) => ({ value: l.code, label: by(ctx, l.en, l.fr) }));
export async function caseRows(items: Raw[], ctx: Ctx): Promise<WireRow[]> {
  const [who, names] = await Promise.all([people(items.map((x) => x.patientId), ctx), items.some((x) => x.priorityCode) ? orNone(priorities(), []) : []]);
  return items.map((x): WireRow => {
    const p = who(x.patientId), l = names.find((n) => n.code === str(x.priorityCode));
    return { id: str(x.caseId), title: p.name, sub: join(p.line, `${say('arrived|arrivé à', ctx)} ${showTime(str(x.arrivedAt), ctx.lang)}`, str(x.visitReason)), raw: x,
      status: x.emergency ? { label: 'Emergency|Urgence', tone: 'bad' } : statusOf(x.stage),
      facts: [['Record number|N° de dossier', recordNo(str(x.patientId).toLowerCase())], ['Age and sex|Âge et sexe', p.line], ['Arrived|Arrivée', showDateTime(str(x.arrivedAt), ctx.lang)], ['Reason for visit|Motif de la visite', str(x.visitReason)],
        ['Step|Étape', say(statusOf(x.stage).label, ctx)], ['Priority|Priorité', l && by(ctx, l.en, l.fr)]] };
  });
}
export const caseOf = (row: WireRow | null) => ({ patientId: str(rawOf(row).patientId), caseId: str(rawOf(row).caseId) });
const vitalsOf = opens((row) => { const c = caseOf(row); return `/(staff)/vitals/${encodeURIComponent(`${c.patientId}|${c.caseId}`)}`; });
export const VITALS_PAGE = { ...vitalsOf, when: (row: WireRow) => BEFORE.includes(str(rawOf(row).stage)) };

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
    await assess(ctx, caseOf(row), key, {
      look: v[11] === 'Emergency signs' ? { signs: true, what: v[12] } : v[11] ? { signs: false } : undefined,
      readings: readings({ BODY_TEMPERATURE: v[0], BP_SYSTOLIC: v[1], BP_DIASTOLIC: v[2], HEART_RATE: v[3], RESPIRATORY_RATE: v[4], [v[7] === 'Oxygen' ? 'SPO2_ON_OXYGEN' : 'SPO2_ROOM_AIR']: v[5], PAIN_SCORE: v[6], BODY_WEIGHT: v[9], AVPU: AWAKE[v[8]] }),
      comment: join(confused, v[10]),
    });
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

async function rooms(ctx: Ctx): Promise<WireRow[]> {
  const [points, wait] = await Promise.all([mxPoints(), mxConsultQueue()]);
  return points.filter((p) => p.active).map((p): WireRow => {
    const here = wait.filter((q) => q.pointId === p.pointId), n = here.filter((q) => q.state === 'WAITING' || q.state === 'CALLED').length;
    return { id: p.pointId, title: by(ctx, p.nameEn, p.nameFr), sub: join(p.department, p.staff.map((s) => s.displayName).join(', ')), raw: p,
      status: { label: `${n} waiting|${n} en attente`, tone: n > 5 ? 'warn' : n ? 'info' : 'ok' },
      facts: [['Waiting|En attente', n], ['In consultation|En consultation', here.filter((q) => q.state === 'IN_CONSULTATION').length], ['Staff|Personnel', p.staff.map((s) => s.displayName).join(', ')]] };
  });
}
/** The service accepts the call but keeps the patient out of the room's line (202, no entryId) until this is done. */
const HELD: Record<string, Bi> = {
  AWAITING_PAYMENT: 'the payment|le paiement', AWAITING_VITALS: 'the vital signs|les constantes', AWAITING_TRIAGE: 'the signed triage|le triage signé',
};
const moveHere: FormWire = {
  note: 'Only patients still waiting can change room.|Seuls les patients encore en attente peuvent changer de salle.',
  fields: [{ l: 'Patient', ty: 'select', req: true, options: async (ctx, row) => {
    const q = (await mxConsultQueue()).filter((x) => x.pointId !== row?.id && (x.state === 'WAITING' || x.state === 'CALLED')), who = await people(q.map((x) => x.patientId), ctx);
    return q.map((x) => ({ value: [x.patientId, x.triageCaseId ?? '', x.encounterId ?? ''].join('~'), label: join(who(x.patientId).name, by(ctx, x.pointNameEn, x.pointNameFr)) }));
  } }],
  submit: async ({ values, row, key, ctx }) => {
    const [patientId, triageCaseId, encounterId] = values[0].split('~');
    // One call moves the live ticket; sending it again changes nothing more.
    const r = await post(ctx, `${T}/consultation-queue`, { patientId, source: 'TRIAGE', pointId: row!.id, ...(triageCaseId ? { triageCaseId } : {}), ...(encounterId ? { encounterId } : {}) }, key);
    if (r && 'entryId' in r && !r.entryId) {
      const what = HELD[str(r.state)] ?? ('a step before the consultation|une étape avant la consultation' as Bi);
      return sent(`Not in this room’s line yet. Still waiting for: ${say(what, { ...ctx, lang: 'en' })}.|Pas encore dans la file de cette salle. En attente : ${say(what, { ...ctx, lang: 'fr' })}.`);
    }
    return sent('The patient is moved to this room.|Le patient est envoyé vers cette salle.');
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
    actions: { 'Send to cashier': walkIn, 'Register a walk-in|Enregistrer une arrivée': walkIn },
  },
  vitals: {
    list: { empty: 'Nobody is waiting for vital signs.|Personne n’attend la prise des constantes.', load: async (ctx) => caseRows((await queue()).filter(toAssess), ctx) },
    rowActions: { 'Save readings': vitalsForm, 'Vital signs record|Fiche des constantes': vitalsRecord },
  },
  'nurse:flags': {
    list: { empty: 'No red flag is open.|Aucun signal d’alerte n’est ouvert.', load: async (ctx) => (await caseRows(await flags(), ctx)).map((r) => ({ ...r, status: { label: rawOf(r).safetyHold ? 'Stopped for safety|Arrêté par sécurité' : 'Red flag|Signal d’alerte', tone: 'bad' as const } })) },
    actions: { 'Tell the doctor': tellDoctor(caseOptions(async () => [...await flags(), ...await queue()])) },
    rowActions: { 'Open full profile': profile, 'Vital signs record': vitalsRecord, Acknowledge: { ...acknowledge, when: (r) => !!rawOf(r).manualEscalation } },
  },
  'nurse:w-room-balance': { list: { load: rooms, empty: 'No consultation room is open.|Aucune salle de consultation n’est ouverte.' }, rowActions: { 'Move a patient here': moveHere } },
};

export const nurseHome: HomeWire = async () => {
  const q = await queue(), out = [
    { label: 'Red flags|Signaux d’alerte' as Bi, count: q.filter((x) => x.manualEscalation || x.safetyHold).length, screen: 'flags', tone: 'bad' as Tone },
    { label: 'Vital signs to take|Constantes à prendre' as Bi, count: q.filter(toAssess).length, screen: 'vitals', tone: 'warn' as Tone },
  ];
  return out.filter((x) => x.count > 0);
};
