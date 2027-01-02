/**
 * Doctor consultation on Medicuria clinical-core: the visit (encounter) behind a consultation-queue entry, its note, its coded diagnoses,
 * its disposition and the read-only chart. Used by src/doctor/api getNote, saveNote, searchIcd, getWards, complete and getChart.
 *
 * - Encounter commands: POST clinical/patients/{p}/encounters/{e}/commands {commandId, expectedRevision, operation, inputs}
 *   (LongitudinalHttpHandler + LongitudinalStrictJson; inputs are string → string; each command moves the encounter revision by one).
 * - A queue entry with no encounter gets one the way the web StartVisit does (POST .../provision, empty body), which is then linked
 *   to the live queue entry by re-posting the entry (ConsultationJdbc.enqueue refreshes encounter_id, never duplicates the entry).
 * - Diagnoses: clinical/encounters/{e}/diagnoses (DiagnosisHttpHandler): GET lineage, POST record; clinical/diagnoses/{id}/correction and /error.
 * - ICD search: content/concepts?q= (clinical-content-core terminology, m30:terminology_read).
 */
import { ApiError, currentRequestLanguage } from '../api/client';
import { withIntent } from '../api/intents';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';
import { getSession } from '../shell/session';
import { mxFindEntry, mxQueueAction, type MxQueueRow } from '../staff/api';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const WORDS = {
  en: {
    noLink: 'A visit was opened for this patient but could not be linked to the queue entry. Ask a nurse or reception to re-queue the patient, then try again.',
    planTooLong: 'The plan is {n} characters too long. Shorten it. Nothing was saved.',
    needPlan: 'Write the plan before completing the consultation: it is saved as the discharge plan.',
    dischargeReason: 'Outpatient consultation completed',
    authority: 'Treating clinician',
  },
  fr: {
    noLink: 'Une visite a été ouverte pour ce patient mais n’a pas pu être liée à la file d’attente. Demandez à un infirmier ou à l’accueil de remettre le patient en file, puis réessayez.',
    planTooLong: 'Le plan compte {n} caractères de trop. Raccourcissez-le. Rien n’a été enregistré.',
    needPlan: 'Rédigez le plan avant de terminer la consultation : il est enregistré comme plan de sortie.',
    dischargeReason: 'Consultation externe terminée',
    authority: 'Clinicien traitant',
  },
} as const;
const w = () => WORDS[currentRequestLanguage()];

export interface Visit { row: MxQueueRow; patientId: string; encounterId: string }
export interface Summary { encounterId: string; revision: number; stage: string; admissionRequested?: boolean }
export interface NoteIndexRow { id: string; status: string; title: string | null; confidential: boolean; parent: string | null }
export interface NoteRead { id: string; status: string; author: string; title: string | null; body: string | null; sections: Record<string, string> }
export interface DiagnosisRow {
  diagnosisId: string; codeSystem: string; code: string; display: string; certainty: string; role: string; status: string; recordedAt?: string;
  differentialOf?: string | null; onsetOn?: string | null; codeVersion?: string | null;
}
export interface WorklistRow { patientId: string; encounterId: string; stage: string; revision: number; startedAt: string | null; updatedAt: string }

const base = (p: string, e: string) => `clinical/patients/${seg(p)}/encounters/${seg(e)}`;

export const summary = (p: string, e: string) => mx.get<Summary>('clinical', `${base(p, e)}/summary`);
export const noteIndex = (p: string, e: string) => mx.get<{ notes: NoteIndexRow[] }>('clinical', `${base(p, e)}/note-index`, { limit: 50 }).then((r) => r.notes ?? []);
export const readNote = (p: string, e: string, n: string) => mx.get<NoteRead>('clinical', `${base(p, e)}/notes/${seg(n)}`);
export const diagnosesOf = (e: string) => mx.get<{ diagnoses: DiagnosisRow[] }>('clinical', `clinical/encounters/${seg(e)}/diagnoses`).then((r) => r.diagnoses ?? []);

/** One encounter command; returns the new encounter revision. The command id doubles as the Idempotency-Key and stays the same until the server answers. */
export async function encounterCommand(p: string, e: string, expectedRevision: number, operation: string, inputs: Record<string, string> = {}): Promise<number> {
  const r = await withIntent(`encounter|${p}|${e}|${operation}|${JSON.stringify(inputs)}`, () => {
    const id = idempotencyKey();
    return { id, body: { commandId: id, expectedRevision, operation, inputs } };
  }, (id, body) => mx.command<{ revision: number; replay?: boolean }>('clinical', 'POST', `${base(p, e)}/commands`, body, id));
  return r.revision;
}

const conflict = (e: unknown) => e instanceof ApiError && (e.status === 409 || e.status === 422);

/** Brings a just-provisioned (PLANNED) encounter to ACTIVE with the signed-in clinician responsible. Returns the revision. */
async function activate(p: string, e: string): Promise<number> {
  let s = await summary(p, e);
  let rev = s.revision;
  if (s.stage === 'PLANNED') {
    try { rev = await encounterCommand(p, e, rev, 'encounter.checkin'); } catch (err) { if (!conflict(err)) throw err; rev = (await summary(p, e)).revision; }
    rev = await encounterCommand(p, e, rev, 'encounter.activate');
    s = await summary(p, e);
    rev = s.revision;
  }
  const me = String(getSession().id ?? '').toLowerCase();
  if (s.stage === 'ACTIVE' && UUID.test(me)) {
    // Already assigned (409) is fine: someone is responsible.
    try { rev = await encounterCommand(p, e, rev, 'encounter.assign_clinician', { clinicianId: me }); } catch (err) { if (!conflict(err)) throw err; rev = (await summary(p, e)).revision; }
  }
  return rev;
}

/** Visits being opened for a queue entry whose opening has not finished yet: entry -> encounter. */
const opening = new Map<string, string>();

/** The visit behind a queue entry. With create, a missing encounter is provisioned, linked to the entry and activated; without, null. */
export async function visitFor(entryId: string, create: boolean): Promise<Visit | null> {
  const row = await mxFindEntry(entryId);
  if (row.encounterId) return { row, patientId: row.patientId, encounterId: row.encounterId };
  if (!create) return null;
  // The same visit is opened again after a lost answer, never a second one.
  const encounterId = opening.get(entryId) ?? idempotencyKey().toLowerCase();
  const again = opening.has(entryId);
  opening.set(entryId, encounterId);
  try {
    await mx.command('clinical', 'POST', `${base(row.patientId, encounterId)}/provision`);
  } catch (err) {
    // 409 on a second try: the first one did open it. Anything the server refuses outright ends the attempt.
    const opened = again && err instanceof ApiError && err.status === 409 && await summary(row.patientId, encounterId).then(() => true, () => false);
    if (!opened) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) opening.delete(entryId);
      throw err;
    }
  }
  const source = ['SCAN', 'TRIAGE', 'REGISTRATION'].includes(row.source) ? row.source : 'REGISTRATION';
  try {
    await mx.command('clinical', 'POST', 'triage/consultation-queue', { patientId: row.patientId, source, pointId: row.pointId, encounterId });
  } catch (err) {
    throw new ApiError(err instanceof ApiError ? err.status : 409, w().noLink, err instanceof ApiError ? err.data : undefined);
  }
  await activate(row.patientId, encounterId);
  opening.delete(entryId);
  const fresh = await mxFindEntry(entryId);
  return { row: fresh, patientId: fresh.patientId, encounterId: fresh.encounterId ?? encounterId };
}

/**
 * The consultation note this clinician is drafting, or null: a draft of the visit that they wrote themself and that has sections,
 * else one that is still untouched. The index is sorted by id, not by time, so "the newest" cannot be known. A colleague's draft and a free note of the notes panel are never opened or written in from here.
 */
export async function draftNote(p: string, e: string): Promise<NoteRead | null> {
  const me = String(getSession().id ?? '').toLowerCase();
  let untouched: NoteRead | null = null;
  for (const row of (await noteIndex(p, e)).filter((n) => n.status === 'DRAFT' && !n.parent).reverse()) {
    // A draft this person may not read is not theirs.
    const note = await readNote(p, e, row.id).catch((err: unknown) => { if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return null; throw err; });
    if (!note || !me || note.author.toLowerCase() !== me) continue;
    if (Object.keys(note.sections ?? {}).length) return note;
    if (!note.body && (!note.title || note.title === 'Untitled draft')) untouched ??= note;
  }
  return untouched;
}

/** Writes the sections that changed (set_section / remove_section), creating the draft first. Returns the encounter revision. */
export async function writeNote(v: Visit, revision: number, sections: Record<string, string>, keys: readonly string[]): Promise<number> {
  const { patientId: p, encounterId: e } = v;
  const existing = await draftNote(p, e);
  let rev = revision;
  let noteId = existing?.id;
  if (!noteId) {
    noteId = idempotencyKey().toLowerCase();
    rev = await encounterCommand(p, e, rev, 'note.create_draft', { noteId });
  }
  const before = existing?.sections ?? {};
  for (const section of keys) {
    const text = (sections[section] ?? '').trim();
    if (text && text !== (before[section] ?? '').trim()) rev = await encounterCommand(p, e, rev, 'note.set_section', { noteId, section, text });
    else if (!text && before[section] != null) rev = await encounterCommand(p, e, rev, 'note.remove_section', { noteId, section });
  }
  return rev;
}

type Dx = { code: string; title: string; primary: boolean; system?: string };
const dxKey = (d: Dx) => `${d.system ?? 'ICD-10'}|${d.code}`;
/**
 * Sends what the doctor changed on diagnoses already recorded: `read` is the list as it was read, `list` as it stands on the screen.
 * One taken off is marked as entered in error; a changed main diagnosis is corrected, the old one first (a visit has one at most).
 * What a colleague recorded or changed meanwhile is left alone. Trying again after a failure sends only what is still missing.
 */
export async function settleDiagnoses(entryId: string, read: Dx[], list: Dx[]): Promise<void> {
  const now = new Map(list.map((d) => [dxKey(d), d]));
  const gone = read.filter((d) => !now.has(dxKey(d)));
  const moved = read.filter((d) => now.has(dxKey(d)) && now.get(dxKey(d))!.primary !== d.primary).map((d) => now.get(dxKey(d))!).sort((a, b) => Number(a.primary) - Number(b.primary));
  if (!gone.length && !moved.length) return;
  const row = await mxFindEntry(entryId);
  if (!row.encounterId) return;
  const live = new Map((await diagnosesOf(row.encounterId)).filter((d) => d.status === 'ACTIVE').map((d) => [`${d.codeSystem}|${d.code}`, d]));
  for (const d of gone) {
    const r = live.get(dxKey(d));
    if (!r) continue;
    await mx.command('clinical', 'POST', `clinical/diagnoses/${seg(r.diagnosisId)}/error`, { reasonCode: 'WRONG_DIAGNOSIS' });
    live.delete(dxKey(d));
  }
  for (const d of moved) {
    const r = live.get(dxKey(d)), role = d.primary ? 'PRIMARY' : 'SECONDARY';
    if (!r || (r.role === 'PRIMARY') === d.primary) continue;
    const leads = r.differentialOf && [...live.values()].some((x) => x.diagnosisId === r.differentialOf) ? { differentialOf: r.differentialOf } : {};
    const { diagnosisId } = await withIntent(`diagnosis-role|${r.diagnosisId}|${role}`, () => {
      const id = idempotencyKey();
      return { id, body: { commandId: id, codeSystem: r.codeSystem, code: r.code, display: r.display, certainty: r.certainty, role, ...leads, ...(r.onsetOn ? { onsetOn: r.onsetOn } : {}), ...(r.codeVersion ? { codeVersion: r.codeVersion } : {}) } };
    }, (id, body) => mx.command<{ diagnosisId: string }>('clinical', 'POST', `clinical/diagnoses/${seg(r.diagnosisId)}/correction`, body, id));
    live.set(dxKey(d), { ...r, diagnosisId, role });
  }
}

/** Records the diagnoses not already active on the visit. Those already recorded are changed by settleDiagnoses, before this. */
export async function recordDiagnoses(v: Visit, list: { code: string; title: string; primary: boolean; system?: string }[]): Promise<void> {
  const active = new Set((await diagnosesOf(v.encounterId)).filter((d) => d.status === 'ACTIVE').map((d) => `${d.codeSystem}|${d.code}`));
  for (const d of list) {
    const codeSystem = d.system ?? 'ICD-10';
    if (active.has(`${codeSystem}|${d.code}`)) continue;
    const role = d.primary ? 'PRIMARY' : 'SECONDARY';
    await withIntent(`diagnosis|${v.encounterId}|${codeSystem}|${d.code}|${role}`, () => {
      const id = idempotencyKey();
      return { id, body: { commandId: id, patientId: v.patientId, codeSystem, code: d.code, display: d.title, certainty: 'CONFIRMED', role } };
    }, (id, body) => mx.command('clinical', 'POST', `clinical/encounters/${seg(v.encounterId)}/diagnoses`, body, id));
  }
}

/** Admission: encounter.request_admission {reason} (the ward is named in the reason: the command carries no ward field). */
export async function requestAdmission(v: Pick<Visit, 'patientId' | 'encounterId'>, revision: number, reason: string, wardName?: string | null, wardId?: string | number | null): Promise<void> {
  const { patientId, encounterId } = v, text = (wardName ? `${reason.trim().slice(0, 850)} — ${wardName}` : reason.trim()).slice(0, 1000);
  // Trying again after a later step failed: what was asked is not asked twice.
  if ((await summary(patientId, encounterId)).admissionRequested !== true) await encounterCommand(patientId, encounterId, revision, 'encounter.request_admission', { reason: text });
  const ward = String(wardId ?? '').toLowerCase();
  if (!UUID.test(ward)) return;
  // The bed service keeps the ward asked: without this the ward's list shows no ward.
  await withIntent(`admission-ward|${encounterId}|${ward}|${text}`, () => { const id = idempotencyKey(); return { id, body: { commandId: id, patientId, reason: text.slice(0, 1000).trim(), wardId: ward } }; },
    (id, body) => mx.command('clinical', 'POST', `clinical/adt/encounters/${seg(encounterId)}/admission-request`, body, id));
}

/** Discharges under way: the revision after each step the server answered. */
const discharging = new Map<string, { plan?: number; authorized?: number; outcome?: string }>();

/** The most characters the service keeps in a discharge plan (EncounterActions.java). A longer one is refused in words, never cut. */
const PLAN_MAX = 4096;
/** Discharge: discharge plan → authorize (stage DISCHARGED) → ADT outcome DISCHARGED (PROPOSED), confirmed at once unless the hospital asks for a second person (rule encounter.outcome_second_person). */
export async function discharge(v: Visit, revision: number, plan: string): Promise<void> {
  if (!plan.trim()) throw new ApiError(422, w().needPlan);
  if (plan.trim().length > PLAN_MAX) throw new ApiError(422, w().planTooLong.replace('{n}', String(plan.trim().length - PLAN_MAX)));
  // A step that was answered is not sent again when a later one is retried: the server would refuse it, and the discharge would never finish.
  const flowKey = `${v.encounterId}|${plan.trim()}`;
  const done = discharging.get(flowKey) ?? {};
  discharging.set(flowKey, done);
  done.plan ??= await encounterCommand(v.patientId, v.encounterId, revision, 'encounter.submit_discharge_plan', { plan: plan.trim() });
  const authority = (getSession().name ?? w().authority).slice(0, 256);
  done.authorized ??= await encounterCommand(v.patientId, v.encounterId, Math.max(done.plan, revision), 'encounter.authorize_discharge', { authority });
  done.outcome ??= (await withIntent(`outcome|${v.encounterId}`, () => {
    const id = idempotencyKey();
    return { id, body: { commandId: id, patientId: v.patientId, outcome: 'DISCHARGED', reason: w().dischargeReason } };
  }, (id, body) => mx.command<{ outcomeId?: string }>('clinical', 'POST', `clinical/adt/encounters/${seg(v.encounterId)}/outcome`, body, id))).outcomeId ?? '';
  if (done.outcome) {
    const outcome = done.outcome;
    try {
      await withIntent(`outcome-confirm|${outcome}`, () => { const id = idempotencyKey(); return { id, body: { commandId: id } }; },
        (id, body) => mx.command('clinical', 'POST', `clinical/adt/outcomes/${seg(outcome)}/confirm`, body, id));
    } catch (e) {
      // Another person or the cashier still has a step to do: the outcome waits on their list, and the discharge itself is signed.
      if (!(e instanceof ApiError && [403, 409, 422].includes(e.status))) throw e;
    }
  }
  discharging.delete(flowKey);
}

/** Ends the queue entry (COMPLETE) so the patient leaves the doctor's queue. */
export async function completeEntry(entryId: string): Promise<void> {
  await mxQueueAction(await mxFindEntry(entryId), 'COMPLETE');
}

/** ICD concepts from the content terminology service (all published code systems whose name or URI says ICD). */
export async function searchConcepts(q: string): Promise<{ code: string; title: string; system: string }[]> {
  type Hit = { code: string; displayEn: string; displayFr: string | null; systemUri?: string; systemName?: string; status?: string };
  const page = await mx.get<{ items: Hit[] }>('content', 'content/concepts', { q, page: 0, size: 50 });
  const fr = currentRequestLanguage() === 'fr';
  return (page.items ?? [])
    .map((h) => {
      const id = `${h.systemName ?? ''} ${h.systemUri ?? ''}`.toLowerCase();
      const system = id.includes('icd-11') || id.includes('icd11') || id.includes('/icd/release/11') ? 'ICD-11'
        : id.includes('icd') ? 'ICD-10' : id.includes('snomed') ? 'SNOMED-CT' : 'LOCAL';
      return { code: h.code, title: (fr && h.displayFr) || h.displayEn, system };
    })
    .filter((c) => c.system === 'ICD-10' || c.system === 'ICD-11');
}

/** The patient's visits (newest first) from the encounter worklist, for the read-only chart. */
export const visitsOf = (patientId: string) =>
  mx.get<{ items: WorklistRow[] }>('clinical', 'clinical/encounters/worklist', { patient: patientId.toLowerCase(), limit: 20 }).then((r) => r.items ?? []);
