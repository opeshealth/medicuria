/**
 * Doctor consultation on Medicuria clinical-core: the visit (encounter) behind a consultation-queue entry, its note, its coded diagnoses,
 * its disposition and the read-only chart. Used by g8/api getNote, saveNote, searchIcd, getWards, complete and getChart.
 *
 * - Encounter commands: POST clinical/patients/{p}/encounters/{e}/commands {commandId, expectedRevision, operation, inputs}
 *   (LongitudinalHttpHandler + LongitudinalStrictJson; inputs are string → string; each command moves the encounter revision by one).
 * - A queue entry with no encounter gets one the way the web StartVisit does (POST .../provision, empty body), which is then linked
 *   to the live queue entry by re-posting the entry (ConsultationJdbc.enqueue refreshes encounter_id, never duplicates the entry).
 * - Diagnoses: clinical/encounters/{e}/diagnoses (DiagnosisHttpHandler): GET lineage, POST record.
 * - ICD search: content/concepts?q= (clinical-content-core terminology, m30:terminology_read).
 */
import { ApiError, currentRequestLanguage } from '../api/client';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';
import { getSession } from '../shell/session';
import { mxFindEntry, mxQueueAction, type MxQueueRow } from '../staff/api';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const WORDS = {
  en: {
    noLink: 'A visit was opened for this patient but could not be linked to the queue entry. Ask a nurse or reception to re-queue the patient, then try again.',
    needPlan: 'Write the plan before completing the consultation: it is saved as the discharge plan.',
    dischargeReason: 'Outpatient consultation completed',
    authority: 'Treating clinician',
  },
  fr: {
    noLink: 'Une visite a été ouverte pour ce patient mais n’a pas pu être liée à la file d’attente. Demandez à un infirmier ou à l’accueil de remettre le patient en file, puis réessayez.',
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
export interface DiagnosisRow { diagnosisId: string; codeSystem: string; code: string; display: string; certainty: string; role: string; status: string; recordedAt?: string }
export interface WorklistRow { patientId: string; encounterId: string; stage: string; revision: number; startedAt: string | null; updatedAt: string }

const base = (p: string, e: string) => `clinical/patients/${seg(p)}/encounters/${seg(e)}`;

export const summary = (p: string, e: string) => mx.get<Summary>('clinical', `${base(p, e)}/summary`);
export const noteIndex = (p: string, e: string) => mx.get<{ notes: NoteIndexRow[] }>('clinical', `${base(p, e)}/note-index`, { limit: 50 }).then((r) => r.notes ?? []);
export const readNote = (p: string, e: string, n: string) => mx.get<NoteRead>('clinical', `${base(p, e)}/notes/${seg(n)}`);
export const diagnosesOf = (e: string) => mx.get<{ diagnoses: DiagnosisRow[] }>('clinical', `clinical/encounters/${seg(e)}/diagnoses`).then((r) => r.diagnoses ?? []);

/** One encounter command; returns the new encounter revision. The command id doubles as the Idempotency-Key. */
export async function encounterCommand(p: string, e: string, expectedRevision: number, operation: string, inputs: Record<string, string> = {}): Promise<number> {
  const commandId = idempotencyKey();
  const r = await mx.command<{ revision: number; replay?: boolean }>('clinical', 'POST', `${base(p, e)}/commands`, { commandId, expectedRevision, operation, inputs }, commandId);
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

/** The visit behind a queue entry. With create, a missing encounter is provisioned, linked to the entry and activated; without, null. */
export async function visitFor(entryId: string, create: boolean): Promise<Visit | null> {
  const row = await mxFindEntry(entryId);
  if (row.encounterId) return { row, patientId: row.patientId, encounterId: row.encounterId };
  if (!create) return null;
  const encounterId = idempotencyKey().toLowerCase();
  await mx.command('clinical', 'POST', `${base(row.patientId, encounterId)}/provision`);
  const source = ['SCAN', 'TRIAGE', 'REGISTRATION'].includes(row.source) ? row.source : 'REGISTRATION';
  try {
    await mx.command('clinical', 'POST', 'triage/consultation-queue', { patientId: row.patientId, source, pointId: row.pointId, encounterId });
  } catch (err) {
    throw new ApiError(err instanceof ApiError ? err.status : 409, w().noLink, err instanceof ApiError ? err.data : undefined);
  }
  await activate(row.patientId, encounterId);
  const fresh = await mxFindEntry(entryId);
  return { row: fresh, patientId: fresh.patientId, encounterId: fresh.encounterId ?? encounterId };
}

/** The consultation note this clinician is drafting: the newest DRAFT note in the visit, or null. */
export async function draftNote(p: string, e: string): Promise<NoteRead | null> {
  const draft = (await noteIndex(p, e)).filter((n) => n.status === 'DRAFT' && !n.parent).pop();
  return draft ? readNote(p, e, draft.id) : null;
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

/** Records the diagnoses not already active on the visit. Removing or re-ranking a recorded diagnosis is done on the web workbench. */
export async function recordDiagnoses(v: Visit, list: { code: string; title: string; primary: boolean; system?: string }[]): Promise<void> {
  const active = new Set((await diagnosesOf(v.encounterId)).filter((d) => d.status === 'ACTIVE').map((d) => `${d.codeSystem}|${d.code}`));
  for (const d of list) {
    const codeSystem = d.system ?? 'ICD-10';
    if (active.has(`${codeSystem}|${d.code}`)) continue;
    const commandId = idempotencyKey();
    await mx.command('clinical', 'POST', `clinical/encounters/${seg(v.encounterId)}/diagnoses`, {
      commandId, patientId: v.patientId, codeSystem, code: d.code, display: d.title, certainty: 'CONFIRMED', role: d.primary ? 'PRIMARY' : 'SECONDARY',
    }, commandId);
  }
}

/** Admission: encounter.request_admission {reason} (the ward is named in the reason: the command carries no ward field). */
export async function requestAdmission(v: Visit, revision: number, reason: string, wardName?: string | null): Promise<number> {
  const text = wardName ? `${reason.trim()} — ${wardName}` : reason.trim();
  return encounterCommand(v.patientId, v.encounterId, revision, 'encounter.request_admission', { reason: text.slice(0, 4096) });
}

/** Discharge: discharge plan → authorize (stage DISCHARGED) → ADT outcome DISCHARGED (PROPOSED; a second person confirms it). */
export async function discharge(v: Visit, revision: number, plan: string): Promise<void> {
  if (!plan.trim()) throw new ApiError(422, w().needPlan);
  let rev = await encounterCommand(v.patientId, v.encounterId, revision, 'encounter.submit_discharge_plan', { plan: plan.trim().slice(0, 4096) });
  const authority = (getSession().name ?? w().authority).slice(0, 256);
  rev = await encounterCommand(v.patientId, v.encounterId, rev, 'encounter.authorize_discharge', { authority });
  const commandId = idempotencyKey();
  await mx.command('clinical', 'POST', `clinical/adt/encounters/${seg(v.encounterId)}/outcome`,
    { commandId, patientId: v.patientId, outcome: 'DISCHARGED', reason: w().dischargeReason }, commandId);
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
