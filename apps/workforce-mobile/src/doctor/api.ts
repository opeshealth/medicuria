/** Consultations, wards, the patient's chart and results: calls for the doctor's pages. */
import { mx, notYet, seg } from '../medicuria/gateway';
import { acuityOf, getRooms as staffRooms, mxFindEntry, rowLabel } from '../staff/api';
import type { Acuity, PresenceState } from '../staff/types';
import { currentRequestLanguage } from '../api/client';
import * as consult from './consultEncounter';
import { followVitalRanges, fromObservations, type Taken } from './vitals';
import { getWardBoard } from '../ward/board';
import * as labResults from '../consult/results';

export type Id = string | number;

// ---------- consult ----------

export interface ConsultPatient { id: Id; medical_id?: string | null; full_name?: string | null; age?: number | null; gender?: string | null }
/** One answered pre-consult question (server: Questionnaire::summarize), labels in the patient's language. */
export interface PreConsultSummaryRow { key: string; label: string; answer: string }
/** QueueItemResource.pre_consult. `summary` is a list of rows (older visits may hold a string). */
export interface PreConsult {
  questionnaire?: string | null;
  answers?: unknown;
  summary?: PreConsultSummaryRow[] | string | null;
  assessment?: { priority?: string | null; reasons?: string[] | null } | null;
}
export interface ConsultVisit {
  id: Id;
  ticket: string;
  status: string;
  chief_complaint?: string | null;
  patient?: ConsultPatient | null;
  acuity?: { colour: Acuity; label: string } | null;
  vitals?: Record<string, unknown> | null;
  pre_consult?: PreConsult | null;
}
export const NOTE_SECTIONS = ['presenting_complaint', 'history', 'examination', 'assessment', 'plan', 'advice'] as const;
export type NoteSection = (typeof NOTE_SECTIONS)[number];
export type Sections = Partial<Record<NoteSection, string>>;
export interface Diagnosis { code: string; title: string; primary: boolean; system?: string }
export interface Note { status: string; version: number; sections?: Partial<Record<NoteSection, string | null>>; diagnoses: Diagnosis[] }
export interface IcdCode { code: string; title: string; chapter?: string | null; system?: string }
export interface Bed { id: Id; label: string; status: string; admission_id?: number | null; patient?: { id: string; full_name: string; medical_id: string | null } | null }
export interface Ward { id: Id; name: string; code?: string | null; counts: Record<string, number>; beds: Bed[] }

/** Existing GET /queue/{id} (QueueItemResource). */
export async function getVisit(id: Id): Promise<ConsultVisit> {
  // Queue row (no name: see staff/api rowLabel) + GET triage/consultation-queue/{entryId}/triage for the triage summary.
  const [row] = await Promise.all([mxFindEntry(String(id)), followVitalRanges()]);
  const tri = await mx.get<{ arrivalReason?: string | null; narrative?: string | null; observations?: Taken[] }>(
    'clinical', `triage/consultation-queue/${seg(row.entryId)}/triage`).catch(() => null);
  // Opening the patient makes the one audited name read, as the web platform does (lists show number, age and sex only).
  const who = await mx.get<{ demographics?: { legalName?: string | null } }>('clinical', `triage/consultation-patients/${seg(row.entryId)}`).catch(() => null);
  const acuity = acuityOf(row.priorityCode);
  return {
    id: row.entryId, ticket: String(row.queueNumber ?? ''), status: row.state.toLowerCase(),
    chief_complaint: tri?.arrivalReason ?? tri?.narrative ?? null,
    patient: { id: row.patientId, full_name: who?.demographics?.legalName || rowLabel(row), age: row.ageYears ?? null, gender: row.administrativeSex ?? null },
    acuity: acuity ? { colour: acuity, label: (currentRequestLanguage() === 'fr' && row.priorityLabelFr) || row.priorityLabelEn || acuity } : null,
    vitals: fromObservations(tri?.observations),
    pre_consult: null,
  };
}

/** POST /queue/{id}/intake-review — nurse corrections to the patient's submitted answers. */
export async function reviewIntake(id: Id, corrections: Record<string, unknown>, justification?: string): Promise<ConsultVisit> {
  return notYet('correcting intake answers');
}

/** The visit's DRAFT note (LongitudinalHttpHandler note-index + notes/{id}) and its active coded diagnoses (DiagnosisHttpHandler lineage). */
export async function getNote(id: Id): Promise<Note> {
  const v = await consult.visitFor(String(id), false);
  if (!v) return { status: 'draft', version: 0, sections: {}, diagnoses: [] };
  const [s, note, dx] = await Promise.all([consult.summary(v.patientId, v.encounterId), consult.draftNote(v.patientId, v.encounterId), consult.diagnosesOf(v.encounterId)]);
  const sections: Sections = {};
  for (const k of NOTE_SECTIONS) if (note?.sections?.[k]) sections[k] = note.sections[k];
  return {
    status: (note?.status ?? 'DRAFT').toLowerCase(), version: s.revision, sections,
    diagnoses: dx.filter((d) => d.status === 'ACTIVE').map((d) => ({ code: d.code, title: d.display, primary: d.role === 'PRIMARY', system: d.codeSystem })),
  };
}

/**
 * Draft save: opens the visit if the queue entry has none, then note.create_draft / set_section / remove_section on the encounter
 * (expectedRevision = the encounter revision; `version` is that revision) and records new diagnoses. Signing needs review on the web.
 */
export async function saveNote(id: Id, sections: Sections, diagnoses: Diagnosis[], version?: number): Promise<Note> {
  const v = await consult.visitFor(String(id), true);
  if (!v) throw new Error('visit');
  const start = version ?? (await consult.summary(v.patientId, v.encounterId)).revision;
  const rev = await consult.writeNote(v, start, sections as Record<string, string>, NOTE_SECTIONS);
  await consult.recordDiagnoses(v, diagnoses);
  return { status: 'draft', version: rev, sections, diagnoses };
}

/** GET /wards → bed board. Bed status: free | occupied | cleaning | out_of_service. */
export async function getWards(): Promise<Ward[]> {
  // BedOccupancyHttpHandler clinical/wards/occupancy + clinical/wards/{id}/beds, via the ward board.
  return (await getWardBoard()).map((w) => ({ ...w, beds: w.beds.map((b) => ({ id: b.id, label: b.label, status: b.status, patient: null })) }));
}

export type Disposition = { type: 'discharged' } | { type: 'admitted'; ward_id: Id; ward_name?: string | null; reason: string };
/**
 * Saves the note and diagnoses, then: admit = encounter.request_admission {reason}; discharge = submit_discharge_plan {plan} +
 * authorize_discharge {authority} + ADT outcome DISCHARGED (confirmed at once unless the hospital asks for a second person). Last, the queue entry is COMPLETEd.
 */
export async function complete(queueId: Id, sections: Sections, diagnoses: Diagnosis[], disposition: Disposition): Promise<void> {
  const saved = await saveNote(queueId, sections, diagnoses);
  const v = await consult.visitFor(String(queueId), false);
  if (!v) throw new Error('visit');
  if (disposition.type === 'admitted') await consult.requestAdmission(v, saved.version, disposition.reason, disposition.ward_name, disposition.ward_id);
  else await consult.discharge(v, saved.version, sections.plan ?? sections.advice ?? '');
  await consult.completeEntry(String(queueId));
}

// ---------- chart ----------

/** `notRead`: parts of this visit that could not be read; the screen says so and never shows them as "none". */
export interface ChartVisit { id: Id; notRead: ('diagnoses' | 'notes')[]; ticket: string; date?: string | null; department?: string | null; status: string; chief_complaint?: string | null; diagnoses: Diagnosis[] }
export interface Chart { patient: ConsultPatient; visits: ChartVisit[] }
export interface LabResult {
  id: number; test?: { name: string; code: string } | null; status: string;
  result?: Record<string, unknown> | null; flags?: Record<string, unknown> | null;
  resulted_at?: string | null; released_at?: string | null;
}

/**
 * Read-only chart: visits from clinical/encounters/worklist?patient= (newest 10), each with its active diagnoses (DiagnosisHttpHandler lineage)
 * and its first note title (LongitudinalHttpHandler note-index). The name is not read here (it is the audited consult read); medicines come from medOrders/api.
 */
export async function getChart(patientId: Id): Promise<Chart> {
  const rows = (await consult.visitsOf(String(patientId)))
    .sort((a, b) => (b.startedAt ?? b.updatedAt).localeCompare(a.startedAt ?? a.updatedAt)).slice(0, 10);
  const visits = await Promise.all(rows.map(async (r): Promise<ChartVisit> => {
    const [dx, notes] = await Promise.all([
      consult.diagnosesOf(r.encounterId).catch(() => null),
      consult.noteIndex(r.patientId, r.encounterId).catch(() => null),
    ]);
    return {
      id: r.encounterId, notRead: [...(dx ? [] : ['diagnoses' as const]), ...(notes ? [] : ['notes' as const])], ticket: '', date: r.startedAt ?? r.updatedAt, department: null,
      status: r.stage.toLowerCase(), chief_complaint: notes?.find((n) => n.title)?.title ?? null,
      diagnoses: (dx ?? []).filter((d) => d.status === 'ACTIVE').map((d) => ({ code: d.code, title: d.display, primary: d.role === 'PRIMARY', system: d.codeSystem })),
    };
  }));
  return { patient: { id: patientId }, visits };
}

/** GET /clinical/lab/patients/{id}/orders, then GET /clinical/lab/orders/{id}/results for the latest orders; VERIFIED results only. */
export async function getResults(patientId: Id): Promise<LabResult[]> {
  const recent = (await labResults.patientLabOrders(String(patientId))).filter((o) => o.status !== 'CANCELLED').slice(0, 10);
  const perOrder = await Promise.all(recent.map((o) => labResults.orderResults(o.orderId)));
  let n = 0;
  return perOrder.flat().filter((r) => r.status === 'VERIFIED').map((r) => {
    const value = r.valueNumeric != null && r.valueNumeric !== '' ? Number(r.valueNumeric) : r.valueText ?? null;
    return {
      id: ++n, test: { name: `${r.testCode} · ${r.analyteCode}${r.unit ? ` (${r.unit})` : ''}`, code: `${r.testCode}.${r.analyteCode}` }, status: 'released',
      result: { [r.analyteCode]: value }, flags: r.interpretation && r.interpretation !== 'NOT_EVALUATED' && r.interpretation !== 'NORMAL' ? { [r.analyteCode]: r.interpretation.toLowerCase() } : {},
      resulted_at: r.verifiedAt ?? null, released_at: r.verifiedAt ?? null,
    };
  }).sort((a, b) => String(a.released_at).localeCompare(String(b.released_at)));
}

// ---------- admin ----------

export interface AdminRoom { id: Id; name: string; door?: string | null; waiting: number; doctor: { name: string } | null; presence: { state: PresenceState; label: string } | null }
export interface Incident {
  id: Id; name: string; type: string; status?: string; declared_at?: string | null;
  reference?: string | null; location?: string | null; expected_casualties?: number | null;
  /** By tag: untriaged, immediate, delayed, minimal, expectant, dead, total. */
  counts?: Record<string, number> | null;
}

/** Existing GET /triage/rooms?department_id= (counts + doctor presence). */
export async function getRooms(departmentId: string): Promise<AdminRoom[]> {
  // Consultation points of the department with their waiting count; Medicuria has no doctor presence.
  return (await staffRooms(departmentId)).map((r) => ({ id: r.id, name: r.name, door: r.door ?? null, waiting: r.waitingCount, doctor: r.doctor, presence: null }));
}

