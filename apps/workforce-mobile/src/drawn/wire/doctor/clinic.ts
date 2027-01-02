/** The doctor's clinic pages: patients in line, consultation, patient chart, results, follow-ups. */
import { ApiError } from '../../../api/client';
import { takeCharge } from '../../../consult/charge';
import { consultScope } from '../../../consult/orders';
import { criticalValue, type CriticalResult } from '../../../consult/results';
import { mx, seg } from '../../../medicuria/gateway';
import { VITAL_CODES, type Reading } from '../../../vitalsFix/api';
import type { Bi } from '../../spec';
import type { Ctx, FormWire, ScreenMap, Tone, WireRow } from '../types';
import { hospitalToday, isoDate, join, num, showDate, showDateTime, showSex, showTime, stepKey } from '../util';
import { ageOf, by, doc, int, myVisits, numbersOf, onVisit, openVisit, opens, PATIENT, people, profile, rawOf, readOnce, refuse, rows, say, sent, status, str, told, visitPath, wholeNote, words, type Raw } from './common';

// ---------------------------------------------------------------- patients in line

const QUEUE: Record<string, [Bi, Tone]> = {
  WAITING: ['Waiting|En attente', 'warn'], CALLED: ['Called|Appelé', 'info'], IN_CONSULTATION: ['In consultation|En consultation', 'ok'],
};
export const queue = (params: Record<string, string> = {}) => mx.get<{ entries?: Raw[] }>('clinical', 'triage/consultation-queue', params).then((r) => rows(r.entries));
const paused = (r: Raw) => str(r.state) === 'IN_CONSULTATION' && !!r.pausedReason;
export async function queueRows(entries: Raw[], ctx: Ctx): Promise<WireRow[]> {
  numbersOf(entries);
  const who = await people(entries.map((r) => r.patientId), ctx);
  return entries.map((r) => ({
    id: str(r.entryId), title: who(r.patientId).name,
    sub: join(r.queueNumber ? `${ctx.lang === 'fr' ? 'N°' : 'No.'} ${str(r.queueNumber)}` : '', by(ctx, r.pointNameEn, r.pointNameFr), ageOf(r, ctx), r.administrativeSex ? showSex(str(r.administrativeSex), ctx.lang) : ''),
    urgent: (r.emergency === true || int(r.priorityRank) === 1) && str(r.state) !== 'IN_CONSULTATION',
    status: r.emergency === true && str(r.state) !== 'IN_CONSULTATION' ? { label: 'Emergency|Urgence', tone: 'bad' } : paused(r) ? { label: 'Paused|En pause', tone: 'plain' } : status(QUEUE, r.state),
    facts: [
      ['Record number|Numéro de dossier', str(r.recordNumber)], ['Reason for visit|Motif de la visite', str(r.reasonForVisit)],
      ['Priority|Priorité', by(ctx, r.priorityLabelEn, r.priorityLabelFr)], ['In line since|Dans la file depuis', showTime(str(r.queuedAt), ctx.lang)],
      ['Waiting (minutes)|Attente (minutes)', typeof r.waitedMinutes === 'number' ? r.waitedMinutes : null], ['Seen since|Consultation commencée', showTime(str(r.startedAt), ctx.lang)],
    ],
    tags: [str(r.state) === 'IN_CONSULTATION' ? 'In consultation' : 'Waiting'], raw: r,
  }));
}
const queueStep = (action: string, message: Bi, open?: (row: Raw) => string): FormWire => ({
  async submit({ row, key, ctx }) {
    const r = rawOf(row);
    await told(ctx, () => mx.command('clinical', 'POST', `triage/consultation-queue/${seg(str(r.entryId))}`, { action, expectedRevision: int(r.revision), commandId: key }, key));
    return sent(message, open?.(r));
  },
});
const consultHref = (r: Raw, focus?: string) => `/(staff)/consult/${encodeURIComponent(str(r.entryId))}${focus ? `?focus=${focus}` : ''}`;
const inState = (...s: string[]) => (row: WireRow) => s.includes(str(rawOf(row).state));
const seeing = (row: WireRow) => inState('IN_CONSULTATION')(row) && !paused(rawOf(row));
const call = { ...queueStep('CALL', 'Patient called.|Patient appelé.'), fields: [], when: inState('WAITING', 'CALLED'), note: 'The patient is called to the room shown on the line.|Le patient est appelé à la salle indiquée sur la ligne.' };
const begin = queueStep('START', 'Consultation started.|Consultation commencée.', (r) => consultHref(r));
const start = {
  ...begin, fields: [], when: inState('WAITING', 'CALLED'),
  title: 'Start consultation|Commencer la consultation', submitLabel: 'Start|Commencer', note: 'Check the patient’s name and age with the patient first.|Vérifiez d’abord le nom et l’âge avec le patient.',
  // The doctor who starts answers for the visit: without it the patient is in none of the doctor's own lists (chart, orders, admission).
  // The consultation has started either way, and signing the end takes the visit again when this did not go through.
  async submit(a: Parameters<FormWire['submit']>[0]) {
    const done = await begin.submit(a);
    try { const at = await consultScope(str(rawOf(a.row).entryId)); await takeCharge(at.patientId, at.encounterId, a.ctx.userId); } catch { /* see above */ }
    return done;
  },
};
const noAnswer = { ...queueStep('NO_ANSWER', 'Back in line.|Remis dans la file.'), fields: [], when: inState('CALLED'), title: 'No answer|Pas de réponse', submitLabel: 'Put back in line|Remettre dans la file' };
const pause: FormWire & { when: (r: WireRow) => boolean } = {
  title: 'Pause|Mettre en pause', submitLabel: 'Pause|Mettre en pause', when: seeing,
  fields: [{ l: 'Why|Motif', ty: 'text', req: true, hint: 'For example: waiting for a result|Par exemple : en attente d’un résultat' }],
  async submit({ values, row, key, ctx }) {
    const r = rawOf(row);
    await told(ctx, () => mx.command('clinical', 'POST', `triage/consultation-queue/${seg(str(r.entryId))}`, { action: 'PAUSE', expectedRevision: int(r.revision), reason: values[0].trim(), commandId: key }, key));
    return sent('Consultation paused.|Consultation en pause.');
  },
};
const resume = { ...queueStep('RESUME', 'Consultation resumed.|Consultation reprise.', (r) => consultHref(r)), fields: [], when: (row: WireRow) => paused(rawOf(row)), title: 'Resume|Reprendre', submitLabel: 'Resume|Reprendre' };
const goTo = (focus?: string) => ({ ...opens((row) => consultHref(rawOf(row), focus)), when: seeing });

// ---------------------------------------------------------------- results

const LOOK_BACK = 30;
/** How many days back orders and results are listed: the hospital's setting m03.doctorHome.orderLookback, as on the web; its default when it cannot be read. */
export const lookBack = () => mx.get<Raw>('clinical', 'triage/consultation-queue/home-settings').then((r) => (int(r.orderLookback) >= 1 ? int(r.orderLookback) : LOOK_BACK), () => LOOK_BACK);
const since = (days: number) => hospitalToday(new Date(Date.now() - days * 86_400_000));
export type OrderKind = 'medication' | 'lab' | 'imaging';
export const orderSearch = (kind: OrderKind, days: number, extra: Record<string, string> = {}) =>
  mx.get<{ items?: Raw[] }>('clinical', 'clinical/orders/search', { kind, from: since(days), limit: 100, ...extra }).then((r) => rows(r.items));
export const openCritical = () => mx.get<{ notifications?: Raw[] }>('clinical', 'clinical/lab/critical/open').then((r) => rows(r.notifications));
export const imagingToRead = () => mx.get<{ items?: Raw[] }>('clinical', 'imaging/worklists/results').then((r) => rows(r.items));

type ResultRaw = Raw & { source: 'LAB' | 'LAB_CRITICAL' | 'IMAGING'; sourceId: string; patientId: string; name: string; critical: boolean };
/** A part one may not read is left out; when no part could be read the last failure is shown. */
async function parts<T>(calls: Promise<T[]>[]): Promise<T[][]> {
  const r = await Promise.allSettled(calls);
  if (r.every((x) => x.status === 'rejected')) throw (r[r.length - 1] as PromiseRejectedResult).reason;
  // Only "not allowed" and "not switched on" may be left out: any other gap would look like "no result".
  for (const x of r) if (x.status === 'rejected' && !(x.reason instanceof ApiError && [403, 404, 503].includes(x.reason.status))) throw x.reason;
  return r.map((x) => (x.status === 'fulfilled' ? x.value : []));
}
/** A critical value is said with how critical it is, and whether the laboratory has validated or corrected it since. */
const valueOf = (r: Raw) => str(r.shown) || (r.value ? `${str(r.value)} ${str(r.unit)}`.trim() : '');
const low = (v: unknown) => str(v).toLowerCase();
/**
 * The laboratory orders this doctor has read, by the web inbox's rule: read in exactly this version, or released later with the same values
 * (unchangedReportRef). A server that does not send that field yet is asked for the newest report: one released after the reading was not read.
 * What cannot be known stays in the list: a corrected result is never hidden.
 */
async function readLabs(mine: Raw[], seen: Raw[], versions: Map<string, Raw>): Promise<Set<string>> {
  const done = new Set<string>();
  await Promise.all(mine.map(async (o) => {
    const id = low(o.orderId), reviews = seen.filter((x) => str(x.source) === 'LAB' && low(x.sourceId) === id);
    if (!reviews.length) return;
    const now = versions.get(id), version = low(now?.newestUnreported) || low(now?.latestReportId);
    if (version && reviews.some((x) => low(x.versionRef) === version || low(x.unchangedReportRef) === version)) { done.add(id); return; }
    // Another version than the one read, and the server compared the values, or no report holds the newest value yet.
    if (version && (now?.newestUnreported || reviews.every((x) => 'unchangedReportRef' in x))) return;
    try {
      const reports = rows((await mx.get<{ reports?: Raw[] }>('clinical', `clinical/lab/orders/${seg(str(o.orderId))}/reports`)).reports);
      const released = Math.max(0, ...reports.map((x) => Date.parse(str(x.releasedAt)))), readAt = Math.max(...reviews.map((x) => Date.parse(str(x.reviewedAt))));
      if (released <= readAt) done.add(id);
    } catch { /* shown: see above */ }
  }));
  return done;
}
/** Laboratory and imaging results for the doctor to read, with the dangerous ones known. */
async function results(ctx: Ctx): Promise<WireRow[]> {
  const [critical, imaging, labs, seen, versions] = await parts<Raw>([
    openCritical(), imagingToRead(), lookBack().then((days) => orderSearch('lab', days)),
    mx.get<{ items?: Raw[] }>('clinical', 'clinical/orders/result-reviews').then((r) => rows(r.items)),
    // The order search names no version. When this list cannot be read, the reports themselves are asked.
    mx.get<{ orders?: Raw[] }>('clinical', 'clinical/lab/orders/status/WITH_RESULTS').then((r) => rows(r.orders), () => []),
  ]);
  const byOrder = new Map(versions.map((x) => [low(x.orderId), x]));
  const mine = labs.filter((r) => str(r.status) === 'VERIFIED' && low(r.orderedBy) === ctx.userId.toLowerCase());
  const read = await readLabs(mine, seen, byOrder);
  const urgent = new Set(critical.map((x) => str(x.orderId).toLowerCase()));
  const all: ResultRaw[] = [
    ...critical.map((r): ResultRaw => ({ ...r, source: 'LAB_CRITICAL', sourceId: str(r.orderId), patientId: str(r.patientId), name: words(r.analyteCode) || words(r.testCode), critical: true, at: r.createdAt, shown: criticalValue(r as unknown as CriticalResult, ctx.lang) })),
    ...imaging.map((r): ResultRaw => ({ ...r, source: 'IMAGING', sourceId: str(r.requestId), patientId: str(r.patientId), name: str(r.procedureDisplay), critical: r.criticalFinding === true, at: r.verifiedAt })),
    ...mine.filter((r) => !read.has(low(r.orderId)) && !urgent.has(low(r.orderId)))
      .map((r): ResultRaw => ({ ...r, source: 'LAB', sourceId: str(r.orderId), patientId: str(r.patientId), name: str(r.display) || words(r.code), critical: false, at: r.orderedAt, unreported: str(byOrder.get(low(r.orderId))?.newestUnreported) })),
  ];
  const who = await people(all.map((r) => r.patientId), ctx);
  return all.map((r) => ({
    id: `${r.source}-${str(r.notificationId) || str(r.versionId) || r.sourceId}`, title: who(r.patientId).name, sub: join(r.name, valueOf(r), who(r.patientId).line),
    status: r.critical ? { label: 'Critical|Critique', tone: 'bad' } : { label: 'To read|À lire', tone: 'warn' },
    facts: [['Result|Résultat', r.name], ['Value|Valeur', valueOf(r)], [r.source === 'LAB' ? 'Ordered|Demandé le' : 'Ready|Prêt le', showDateTime(str(r.at), ctx.lang)]],
    tags: [r.source === 'IMAGING' ? 'Imaging' : 'Laboratory', ...(r.critical ? ['Critical'] : [])], raw: r,
  }));
}
/** Normal limits: "1 – 4", or "≤ 4" and "≥ 1" when there is only one. */
const limits = (low: unknown, high: unknown) => { const a = str(low), b = str(high); return a && b ? `${a} – ${b}` : b ? `≤ ${b}` : a ? `≥ ${a}` : ''; };
export const labLines = async (orderId: string) => rows((await mx.get<{ results?: Raw[] }>('clinical', `clinical/lab/orders/${seg(orderId)}/results`)).results).filter((x) => ['VERIFIED', 'AMENDED'].includes(str(x.status)));
const labReport = doc(async (ctx, row) => {
  const r = rawOf(row) as ResultRaw, [found, who] = await Promise.all([labLines(r.sourceId), people([r.patientId], ctx)]);
  if (!found.length) refuse(ctx, 'The laboratory has not released any result for this order yet.|Le laboratoire n’a encore validé aucun résultat pour cette demande.');
  return {
    facts: [['Patient|Patient', who(r.patientId).name], ['Age and sex|Âge et sexe', who(r.patientId).line], ['Validated|Validé le', showDateTime(str(found[0].verifiedAt), ctx.lang)]],
    lines: found.map((x) => [words(x.analyteCode) || words(x.testCode), str(x.valueNumeric) || str(x.valueText), str(x.unit), limits(x.referenceLower, x.referenceUpper)]),
  };
});
/** The report itself, read before it is marked as read: the version the inbox names. */
const imagingReport = { ...doc(async (ctx, row) => {
  const r = rawOf(row) as ResultRaw, [found, who] = await Promise.all([mx.get<{ reports?: Raw[] }>('clinical', `imaging/requests/${seg(r.sourceId)}`), people([r.patientId], ctx)]);
  const x = rows(found.reports).find((v) => str(v.versionId) === str(r.versionId)) ?? refuse(ctx, 'This report has been replaced. Go back to the list and refresh.|Ce compte rendu a été remplacé. Revenez à la liste et actualisez.');
  return {
    facts: [['Patient|Patient', who(r.patientId).name], ['Age and sex|Âge et sexe', who(r.patientId).line], ['Examination|Examen', r.name], ['Validated|Validé le', showDateTime(str(x.verifiedAt), ctx.lang)]],
    text: ([['Findings|Constatations', x.findings], ['Conclusion|Conclusion', x.impression], ['Compared with|Comparé avec', x.comparison]] as [Bi, unknown][]).filter(([, v]) => str(v).trim()).map(([l, v]) => `${say(l, ctx)}: ${str(v)}`),
  };
}), when: (row: WireRow) => rawOf(row).source === 'IMAGING' };
/** An alert addressed to another doctor would only be refused. */
const mayAnswer = (row: WireRow) => rawOf(row).canAcknowledge !== false;
const isCritical = (row: WireRow | null) => rawOf(row).critical === true;
async function reviewActions(ctx: Ctx) {
  const r = await mx.get<{ reviewActions?: Raw[] }>('clinical', 'clinical/orders/desk-settings');
  return rows(r.reviewActions).map((x) => ({ value: str(x.code), label: by(ctx, x.en, x.fr) }));
}
const markRead: FormWire = {
  fields: [
    { l: 'Action taken|Action menée', ty: 'select', req: true, options: reviewActions },
    { l: 'Note|Note', ty: 'textarea', hint: 'Kept with a critical result.|Conservée avec un résultat critique.' },
    { l: 'I have read this result back and checked the patient|J’ai relu ce résultat à voix haute et vérifié le patient', ty: 'checkbox' },
  ],
  check: (v, _ctx, row) => (isCritical(row) && v[2] !== 'yes' ? ['Tick that you have read this critical result back.|Cochez que vous avez relu ce résultat critique.'] : []),
  async submit({ values, row, key, ctx }) {
    const r = rawOf(row) as ResultRaw, note = values[1]?.trim() ? { note: values[1].trim().slice(0, 500) } : {};
    let version = '';
    await told(ctx, async () => {
      if (r.source === 'LAB_CRITICAL') await mx.command('clinical', 'POST', `clinical/lab/critical/${seg(str(r.notificationId))}/acknowledge`, { commandId: key, readBackConfirmed: values[2] === 'yes', ...note }, key);
      else if (r.source === 'IMAGING') {
        version = str(r.versionId);
        // A critical finding has its own alert, closed only by reading it back.
        const alerts = r.critical ? await readOnce(key, async () => rows((await mx.get<Raw>('clinical', `imaging/requests/${seg(r.sourceId)}`)).criticalAlerts).filter((x) => str(x.status) === 'OPEN' && x.canAcknowledge === true)) : [];
        for (const [i, x] of alerts.entries()) { const id = stepKey(key, 20 + i); await mx.command('clinical', 'POST', `imaging/critical-alerts/${seg(str(x.alertId))}/acknowledge`, { commandId: id, readBackConfirmed: values[2] === 'yes', expectedVersion: int(x.version), ...note }, id); }
        await mx.command('clinical', 'POST', `imaging/reports/${seg(version)}/acknowledge`, { commandId: key }, key);
      } else {
        const reports = rows((await mx.get<{ reports?: Raw[] }>('clinical', `clinical/lab/orders/${seg(r.sourceId)}/reports`)).reports).sort((a, b) => int(b.reportVersion) - int(a.reportVersion));
        // A value no report holds yet is kept under its own version, as on the web.
        version = str(r.unreported);
        if (reports[0]) { const report = str(reports[0].reportId); version ||= report; if (!reports[0].acknowledgedAt) await mx.command('clinical', 'POST', `clinical/lab/reports/${seg(report)}/acknowledge`, { commandId: key }, key); }
      }
      const id = stepKey(key, 1);
      await mx.command('clinical', 'POST', 'clinical/orders/result-reviews', {
        commandId: id, source: r.source, sourceId: r.sourceId, ...(version ? { versionRef: version } : {}), patientId: r.patientId, resultName: (r.name || 'Result').slice(0, 200), critical: r.critical, actionCode: values[0],
      }, id);
    });
    return sent('Marked as read, with your action.|Marqué comme lu, avec votre action.');
  },
};

// ---------------------------------------------------------------- chart

async function myPatients(ctx: Ctx): Promise<WireRow[]> {
  const v = await myVisits(), who = await people(v.map((x) => x.patientId), ctx);
  return v.map((x) => ({
    id: str(x.encounterId), title: who(x.patientId).name, sub: join(who(x.patientId).line, showDate(str(x.startedAt), ctx.lang)),
    status: x.admissionAwaitingApproval === true ? { label: 'Admission asked|Hospitalisation demandée', tone: 'warn' } : { label: 'Open visit|Visite ouverte', tone: 'ok' },
    facts: [['Visit started|Début de la visite', showDateTime(str(x.startedAt), ctx.lang)], ['Last change|Dernière modification', showDateTime(str(x.updatedAt), ctx.lang)]], raw: x,
  }));
}
async function findPatients(ctx: Ctx, name: string): Promise<WireRow[]> {
  const r = await mx.command<Raw>('clinical', 'POST', 'clinical/patients/search', { legalName: name });
  const ids = (Array.isArray(r) ? r : rows(r.items ?? r.patients ?? r.matches)).map((x) => (typeof x === 'string' ? x : str((x as Raw).patientId))).filter(Boolean), who = await people(ids, ctx);
  return ids.map((id) => ({ id, title: who(id).name, sub: who(id).line, raw: { patientId: id } }));
}
const VITALS: Record<string, Bi> = {
  BODY_TEMPERATURE: 'Temperature|Température', HEART_RATE: 'Pulse|Pouls', BP_SYSTOLIC: 'Blood pressure, top|Tension, maximum', BP_DIASTOLIC: 'Blood pressure, bottom|Tension, minimum',
  RESPIRATORY_RATE: 'Breathing rate|Fréquence respiratoire', BODY_WEIGHT: 'Weight|Poids', BODY_HEIGHT: 'Height|Taille',
};
async function readingsOf(row: WireRow | null, ctx: Ctx): Promise<Reading[]> {
  const p = str(rawOf(row).patientId), e = str(rawOf(row).encounterId) || (await openVisit(p, ctx));
  const got = await Promise.all(VITAL_CODES.map((code) => mx.get<{ observations?: Reading[] }>('clinical', `${visitPath(p, e)}/observations`, { code, limit: 5 }).then((r) => r.observations ?? [])));
  return got.flat();
}
const correctIntake: FormWire = {
  fields: [
    { l: 'What is wrong|Ce qui est faux', ty: 'select', req: true, hint: 'The measures of this visit|Les mesures de cette visite',
      options: async (ctx, row) => {
        const found = await readingsOf(row, ctx);
        if (!found.length) refuse(ctx, 'No measure is written in this visit. A measure taken at triage cannot be corrected here: measure again and write it in the note.|Aucune mesure n’est notée dans cette visite. Une mesure prise au triage ne se corrige pas ici : mesurez de nouveau et notez-la dans la note.');
        return found.map((x) => ({ value: x.id, label: join(say(VITALS[x.code] ?? words(x.code), ctx), `${x.value} ${x.unit}`, showDateTime(x.measuredAt, ctx.lang)) }));
      } },
    { l: 'Correct value|Valeur correcte', ty: 'number', req: true }, { l: 'Reason|Motif', ty: 'text', req: true },
  ],
  note: 'The first value stays in the record next to the corrected one. Where the hospital asks for it, a second person then confirms the correction.|La première valeur reste au dossier à côté de la valeur corrigée. Si l’hôpital le demande, une deuxième personne confirme ensuite la correction.',
  async submit({ values, row, key, ctx }) {
    const p = str(rawOf(row).patientId), e = str(rawOf(row).encounterId) || (await openVisit(p, ctx));
    const prior = (await readingsOf(row, ctx)).find((x) => x.id === values[0]) ?? refuse(ctx, 'This measure is no longer in the visit. Open the form again.|Cette mesure n’est plus dans la visite. Rouvrez le formulaire.');
    const observationId = stepKey(key, 50).toLowerCase();
    const steps: [string, Record<string, string>][] = [
      ['observation.capture_correction', { observationId, priorId: prior.id, code: prior.code, unit: prior.unit, value: String(num(values[1])), measuredAt: prior.measuredAt }],
      ['observation.add_metadata', { observationId, key: 'correction-reason', metadata: values[2].trim() }],
      ['observation.attach_source', { observationId, source: 'MANUAL_ENTRY' }], ['observation.request_verification', { observationId }],
    ];
    const revision = await onVisit(ctx, p, e, steps, key), id = stepKey(key, steps.length);
    // The author confirms it at once unless the hospital asks for a second person (rule observation.verification_second_person): the service decides.
    try {
      await mx.command('clinical', 'POST', `${visitPath(p, e)}/commands`, { commandId: id, expectedRevision: revision, operation: 'observation.verify_correction', inputs: { observationId } }, id);
      return sent('Correction recorded and confirmed.|Correction enregistrée et confirmée.');
    } catch (err) {
      // Only a clear refusal means that another person is needed; a lost answer is sent again with the same key.
      if (!(err instanceof ApiError && [403, 409, 422].includes(err.status))) throw err;
    }
    return sent('Correction recorded. Another person still has to confirm it.|Correction enregistrée. Une autre personne doit encore la confirmer.');
  },
};

// ---------------------------------------------------------------- follow-ups

const FOLLOW: Record<string, [Bi, Tone]> = {
  DUE: ['Due|À faire', 'warn'], BOOKED: ['Booked|Rendez-vous pris', 'info'], MISSED: ['Missed|Manqué', 'bad'], DONE: ['Done|Fait', 'ok'], CANCELLED: ['Cancelled|Annulé', 'plain'],
};
export const followUps = () => mx.get<Raw[] | { items?: Raw[] }>('scheduling', 'scheduling/follow-ups', { limit: 200 }).then((r) => rows(Array.isArray(r) ? r : r.items));
const followRows = async (ctx: Ctx): Promise<WireRow[]> => {
  const all = await followUps(), who = await people(all.map((r) => r.patientRef), ctx);
  return all.map((r) => ({
    id: str(r.followUpId), title: who(r.patientRef).name, sub: join(showDate(str(r.dueOn), ctx.lang), str(r.reason)), status: status(FOLLOW, r.stands),
    facts: [['Due on|Prévu le', showDate(str(r.dueOn), ctx.lang)], ['Reason|Motif', str(r.reason)], ['Telephone|Téléphone', str(r.contactPhone)], ['Appointment|Rendez-vous', showDateTime(str(r.appointmentAt), ctx.lang)]], raw: r,
  }));
};
const stillOpen = (row: WireRow) => str(rawOf(row).status) === 'OPEN';
const followStep = (body: (v: Record<string, string>) => Raw, message: Bi) => async ({ values, row, key, ctx }: Parameters<FormWire['submit']>[0]) => {
  const r = rawOf(row);
  await told(ctx, () => mx.command('scheduling', 'POST', `scheduling/follow-ups/${seg(str(r.followUpId))}/actions`, { ...body(values), expectedVersion: int(r.version) }, key));
  return sent(message);
};
const followScreen = {
  list: { load: followRows, empty: 'No follow-up is planned.|Aucun suivi n’est prévu.' },
  actions: {
    'Book follow-up': {
      fields: [
        PATIENT, { l: 'Date|Date', ty: 'date', req: true }, { l: 'Why|Motif', ty: 'text', req: true },
        { l: 'Telephone for the reminder|Téléphone pour le rappel', ty: 'tel' },
      ],
      check: (v) => ((isoDate(v[1]) ?? '') < hospitalToday() ? ['Choose today or a later day.|Choisissez aujourd’hui ou un jour suivant.'] : []),
      async submit({ values, key, ctx }) {
        await told(ctx, () => mx.command('scheduling', 'POST', 'scheduling/follow-ups', { patientRef: values[0], dueOn: isoDate(values[1]), reason: values[2].trim(), ...(values[3]?.trim() ? { contactPhone: values[3].trim() } : {}) }, key));
        return sent('Follow-up planned. Reception gives the time.|Suivi prévu. L’accueil donne l’heure.');
      },
    } satisfies FormWire,
  },
  rowActions: {
    'Open full profile': profile,
    'Appointment slip': { ...doc(async (ctx, row) => {
      const r = rawOf(row), who = await people([r.patientRef], ctx);
      return { facts: [['Patient|Patient', who(r.patientRef).name], ['Day|Jour', showDate(str(r.dueOn), ctx.lang)], ['Appointment|Rendez-vous', showDateTime(str(r.appointmentAt), ctx.lang)], ['Reason|Motif', str(r.reason)]] };
    }) },
    'Record follow-up': {
      when: (row: WireRow) => stillOpen(row) && rawOf(row).viewerMayClose !== false,
      note: 'This closes the follow-up. The note is written in the patient’s open visit.|Ceci termine le suivi. La note est écrite dans la visite ouverte du patient.',
      async submit(a) {
        const body = wholeNote(a.ctx, a.values[0].trim()), p = str(rawOf(a.row).patientRef), e = await openVisit(p, a.ctx), noteId = stepKey(a.key, 50).toLowerCase();
        await onVisit(a.ctx, p, e, [['note.create_draft', { noteId }], ['note.write_draft', { noteId, body }]], a.key);
        return followStep(() => ({ action: 'DONE' }), 'Follow-up done. Your note is a draft in the visit: sign it there.|Suivi terminé. Votre note est un brouillon dans la visite : signez-la.')({ ...a, key: stepKey(a.key, 5) });
      },
    } satisfies FormWire & { when: (r: WireRow) => boolean },
    'Done, no note|Terminé, sans note': { when: (row: WireRow) => stillOpen(row) && rawOf(row).viewerMayClose !== false, title: 'Follow-up done|Suivi terminé', fields: [], submit: followStep(() => ({ action: 'DONE' }), 'Follow-up done.|Suivi terminé.') } satisfies FormWire & { when: (r: WireRow) => boolean },
    'Move to another day|Changer de jour': {
      when: stillOpen, title: 'Move to another day|Changer de jour', fields: [{ l: 'New day|Nouveau jour', ty: 'date', req: true }],
      submit: followStep((v) => ({ action: 'MOVE', dueOn: isoDate(v[0]) }), 'Follow-up moved.|Suivi déplacé.'),
    } satisfies FormWire & { when: (r: WireRow) => boolean },
  },
};

// The programmes desk's follow-ups are the patients enrolled in a programme.
const EPISODE: Record<string, [Bi, Tone]> = {
  REGISTERED: ['Enrolled|Inscrit', 'info'], ASSESSED: ['Assessed|Évalué', 'info'], TREATMENT_FOLLOWUP: ['In treatment|En traitement', 'ok'], CLOSED: ['Finished|Terminé', 'plain'], CANCELLED: ['Cancelled|Annulé', 'plain'],
};
type Config = { packages?: Raw[]; pathways?: Raw[]; closureReasons?: Raw[] };
const programmes = () => mx.get<Config>('specialty', 'specialty/config');
export const episodes = () => mx.get<Raw[]>('specialty', 'specialty/episodes', { limit: 100 }).then(rows);
const nextVisit = async (r: Raw): Promise<Raw | undefined> => rows((await mx.get<Raw>('specialty', `specialty/episodes/${seg(str(r.id))}`)).followups).find((f) => str(f.status) === 'SCHEDULED');
const late = (r: Raw) => int(r.followups_due) > 0;
const enrolled = {
  list: {
    empty: 'Nobody is enrolled in a programme yet.|Personne n’est encore inscrit à un programme.' as Bi,
    async load(ctx: Ctx): Promise<WireRow[]> {
      const [all, cfg] = await Promise.all([episodes(), programmes()]), who = await people(all.map((r) => r.patient_ref), ctx);
      const name = (code: unknown) => { const p = rows(cfg.pathways).find((x) => x.package_code === code); return p ? by(ctx, p.label_en, p.label_fr) : words(code); };
      return all.map((r) => ({
        id: str(r.id), title: who(r.patient_ref).name, sub: join(name(r.package_code), showDate(str(r.next_followup_due), ctx.lang)), status: late(r) ? { label: 'Visit due|Visite à faire', tone: 'warn' } : status(EPISODE, r.status),
        facts: [['Programme|Programme', name(r.package_code)], ['Since|Depuis', showDate(str(r.episode_start), ctx.lang)], ['Next visit|Prochaine visite', showDate(str(r.next_followup_due), ctx.lang)]], raw: r,
      }));
    },
  },
  actions: {
    'Enrol a patient': {
      fields: [
        PATIENT,
        { l: 'Programme|Programme', ty: 'select', req: true, options: async (ctx: Ctx) => { const c = await programmes(), on = new Set(rows(c.packages).filter((p) => str(p.status) === 'ACTIVE').map((p) => str(p.package_code)));
          return rows(c.pathways).filter((p) => str(p.status) === 'APPROVED' && on.has(str(p.package_code))).map((p) => ({ value: `${str(p.package_code)}~${str(p.id)}`, label: by(ctx, p.label_en, p.label_fr) })); } },
        { l: 'The patient agreed|Le patient est d’accord', ty: 'checkbox', req: true },
      ],
      note: 'You are recorded as the person following this patient. The next visit is planned once treatment has started.|Vous êtes enregistré comme la personne qui suit ce patient. La prochaine visite est prévue une fois le traitement commencé.',
      async submit({ values, key, ctx }) {
        const [packageCode, pathwayId] = values[1].split('~');
        await told(ctx, () => mx.command('specialty', 'POST', 'specialty/episodes', { patientRef: values[0], packageCode, pathwayId, responsibleClinician: ctx.userId, teamNote: say('The patient agreed.|Le patient est d’accord.', ctx), episodeStart: hospitalToday() }, key));
        return sent('Patient enrolled.|Patient inscrit.');
      },
    } satisfies FormWire,
  },
  rowActions: {
    'Record the visit': {
      when: (row: WireRow) => str(rawOf(row).status) === 'TREATMENT_FOLLOWUP',
      fields: [
        { l: 'Outcome|Issue', ty: 'select', req: true, o: ['Seen, continues|Vu, continue', 'Did not come|N’est pas venu'] }, { l: 'Next visit|Prochaine visite', ty: 'date', req: true },
      ],
      async submit({ values, row, key, ctx }) {
        const r = rawOf(row), planned = await readOnce(key, () => nextVisit(r));
        await told(ctx, async () => {
          if (planned) await mx.command('specialty', 'POST', `specialty/followups/${seg(str(planned.id))}/resolve`, { result: values[0].startsWith('Seen') ? 'COMPLETED' : 'MISSED' }, key);
          await mx.command('specialty', 'POST', `specialty/episodes/${seg(str(r.id))}/followups`, { dueOn: isoDate(values[1]), purposeCode: 'ROUTINE_REVIEW' }, stepKey(key, 1));
        });
        return sent('Visit recorded and the next one planned.|Visite enregistrée et la prochaine prévue.');
      },
    } satisfies FormWire & { when: (r: WireRow) => boolean },
    'Finish the programme|Terminer le programme': {
      when: (row: WireRow) => str(rawOf(row).status) === 'TREATMENT_FOLLOWUP', title: 'Finish the programme|Terminer le programme',
      fields: [
        { l: 'Outcome|Issue', ty: 'select', req: true, options: async (ctx: Ctx) => rows((await programmes()).closureReasons).filter((x) => x.active !== false).map((x) => ({ value: str(x.code), label: by(ctx, x.label_en, x.label_fr) })) },
        { l: 'Note|Note', ty: 'textarea', req: true },
      ],
      async submit({ values, row, key, ctx }) {
        const r = rawOf(row);
        await told(ctx, () => mx.command('specialty', 'POST', `specialty/episodes/${seg(str(r.id))}/close`, { expectedVersion: int(r.version), closureReasonCode: values[0], outcome: { note: values[1].trim() } }, key));
        return sent('Programme finished for this patient.|Programme terminé pour ce patient.');
      },
    } satisfies FormWire & { when: (r: WireRow) => boolean },
    'Trace a missed patient': {
      when: when_hasPatient,
      fields: [
        { l: 'How|Comment', ty: 'select', req: true, o: ['Telephone|Téléphone'], hint: 'Home visits and community workers are recorded on the computer for now.|Les visites à domicile et les agents communautaires se notent sur l’ordinateur pour l’instant.' },
        { l: 'Result|Résultat', ty: 'select', req: true, o: ['Reached|Joint', 'No answer|Pas de réponse', 'Message left|Message laissé', 'Wrong number|Mauvais numéro'] }, { l: 'Note|Note', ty: 'text' },
      ],
      async submit({ values, row, key, ctx }) {
        const outcome = { Reached: 'REACHED', 'No answer': 'NO_ANSWER', 'Message left': 'MESSAGE_LEFT', 'Wrong number': 'WRONG_NUMBER' }[values[1]];
        await told(ctx, () => mx.command('clinical', 'POST', 'triage/patient-calls', { commandId: key, patientId: str(rawOf(row).patient_ref), outcome, ...(values[2]?.trim() ? { message: values[2].trim() } : {}) }, key));
        return sent('Call recorded.|Appel enregistré.');
      },
    } satisfies FormWire & { when: (r: WireRow) => boolean },
  },
};
function when_hasPatient(row: WireRow) { return !!rawOf(row).patient_ref; }

export const CLINIC: ScreenMap = {
  'w-patient-queue': {
    list: { load: async (ctx) => queueRows(await queue(), ctx), empty: 'Nobody is in line.|Personne dans la file.' },
    rowActions: { 'Call patient': call, 'Start consultation|Commencer la consultation': start, 'No answer|Pas de réponse': noAnswer, 'Open the consultation|Ouvrir la consultation': goTo(), 'Resume|Reprendre': resume, 'Open full profile|Ouvrir le dossier complet': profile },
  },
  consult: {
    list: {
      empty: 'You have no patient in consultation. Call the next one from the waiting line.|Vous n’avez pas de patient en consultation. Appelez le suivant depuis la file d’attente.',
      load: async (ctx) => queueRows(await queue({ scope: 'mine-in-consultation' }), ctx),
    },
    rowActions: { 'Write note and diagnosis': goTo(), 'Order laboratory test': goTo('lab'), Prescribe: goTo('rx'), 'Order imaging|Demander une imagerie': goTo('img'), 'Finish consultation': goTo(), 'Pause|Mettre en pause': pause, 'Resume|Reprendre': resume, 'Open full profile|Ouvrir le dossier complet': profile },
  },
  chart: {
    list: { load: myPatients, search: { label: 'Full name of the patient|Nom complet du patient', min: 4, load: findPatients }, empty: 'You have no open visit. Search the patient by full name.|Vous n’avez pas de visite ouverte. Cherchez le patient par son nom complet.' },
    rowActions: { 'Open full profile|Ouvrir le dossier complet': profile, 'Correct intake answers': correctIntake },
  },
  'w-results-inbox': {
    list: { load: results, empty: 'No result is waiting for you.|Aucun résultat ne vous attend.' },
    rowActions: { 'Laboratory report': { ...labReport, when: (row) => rawOf(row).source !== 'IMAGING' }, 'Print result': { ...labReport, when: (row) => rawOf(row).source !== 'IMAGING' }, 'Imaging report|Compte rendu d’imagerie': imagingReport, 'Mark read and act': { ...markRead, when: mayAnswer }, 'Open full profile|Ouvrir le dossier complet': profile },
  },
  'w-follow-ups': followScreen,
  'programmes:w-follow-ups': enrolled,
};
