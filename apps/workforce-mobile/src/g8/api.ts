import { mx, notYet, seg } from '../medicuria/gateway';
import { acuityOf, getRooms as staffRooms, mxFindEntry, mxPoints, rowLabel } from '../staff/api';
import type { Acuity, PresenceState } from '../staff/types';
import * as consult from './consultEncounter';
import { getWardBoard } from '../ward/board';
import * as orders from '../consult/orders';
import * as labResults from '../consult/results';

import { USE_MOCKS } from '../medicuria/flags';
export { USE_MOCKS };
const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms));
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
export interface LabTest { id: number; code: string; name: string; snomed?: string | null; department?: string }
export interface FormularyItem {
  id: number; code: string; generic_name: string; strength?: string | null;
  default_dose?: number | null; default_frequency?: string | null; default_duration_days?: number | null;
  name_fr?: string | null; strength_value?: number | null; strength_unit?: string | null; concentration?: number | null;
  is_controlled?: boolean; high_alert?: boolean; programme?: string | null;
}
export interface Bed { id: Id; label: string; status: string; admission_id?: number | null; patient?: { id: string; full_name: string; medical_id: string | null } | null }
export interface Ward { id: Id; name: string; code?: string | null; counts: Record<string, number>; beds: Bed[] }

const mockVisit: ConsultVisit = {
  id: 'q-1', ticket: 'A-012', status: 'in_consultation', chief_complaint: 'Fever and cough',
  patient: { id: 'p-1', medical_id: 'OP-0001', full_name: 'Ama Mensah', age: 34, gender: 'female' },
  acuity: { colour: 'yellow', label: 'Yellow · Urgent' },
  vitals: { temperature: 38.4, pulse: 104, bp_sys: 124, bp_dia: 80, spo2: 96, rr: 20, weight: 62 },
  pre_consult: {
    questionnaire: 'general_opd',
    answers: { symptom_duration: '1_3d', pain_level: 4 },
    summary: [
      { key: 'symptom_duration', label: 'How long have you had this problem?', answer: '1 to 3 days' },
      { key: 'pain_level', label: 'How bad is your pain? (0 = no pain, 10 = worst ever)', answer: '4' },
    ],
    assessment: { priority: 'normal', reasons: [] },
  },
};
let mockNote: Note = { status: 'draft', version: 1, sections: {}, diagnoses: [] };

/** Existing GET /queue/{id} (QueueItemResource). */
export async function getVisit(id: Id): Promise<ConsultVisit> {
  if (USE_MOCKS) { await delay(); return mockVisit; }
  // Queue row (no name: see staff/api rowLabel) + GET triage/consultation-queue/{entryId}/triage for the triage summary.
  const row = await mxFindEntry(String(id));
  const tri = await mx.get<{ arrivalReason?: string | null; narrative?: string | null; observations?: { code: string; value: string; unit?: string | null }[] }>(
    'clinical', `triage/consultation-queue/${seg(row.entryId)}/triage`).catch(() => null);
  // Opening the patient makes the one audited name read, as the web platform does (lists show number, age and sex only).
  const who = await mx.get<{ demographics?: { legalName?: string | null } }>('clinical', `triage/consultation-patients/${seg(row.entryId)}`).catch(() => null);
  const acuity = acuityOf(row.priorityCode);
  return {
    id: row.entryId, ticket: String(row.queueNumber ?? ''), status: row.state.toLowerCase(),
    chief_complaint: tri?.arrivalReason ?? tri?.narrative ?? null,
    patient: { id: row.patientId, full_name: who?.demographics?.legalName || rowLabel(row), age: row.ageYears ?? null, gender: row.administrativeSex ?? null },
    acuity: acuity ? { colour: acuity, label: row.priorityLabelEn ?? acuity } : null,
    vitals: tri?.observations?.length ? Object.fromEntries(tri.observations.map((o) => [o.code, o.unit ? `${o.value} ${o.unit}` : o.value])) : null,
    pre_consult: null,
  };
}

/** POST /queue/{id}/intake-review — nurse corrections to the patient's submitted answers. */
export async function reviewIntake(id: Id, corrections: Record<string, unknown>, justification?: string): Promise<ConsultVisit> {
  if (USE_MOCKS) { await delay(); return mockVisit; }
  return notYet('correcting intake answers');
}

/** The visit's DRAFT note (LongitudinalHttpHandler note-index + notes/{id}) and its active coded diagnoses (DiagnosisHttpHandler lineage). */
export async function getNote(id: Id): Promise<Note> {
  if (USE_MOCKS) { await delay(); return mockNote; }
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

const dx = (d: Diagnosis[]) => d.map((x) => ({ code: x.code, primary: x.primary }));

/**
 * Draft save: opens the visit if the queue entry has none, then note.create_draft / set_section / remove_section on the encounter
 * (expectedRevision = the encounter revision; `version` is that revision) and records new diagnoses. Signing needs review on the web.
 */
export async function saveNote(id: Id, sections: Sections, diagnoses: Diagnosis[], version?: number): Promise<Note> {
  if (USE_MOCKS) { await delay(); mockNote = { status: 'draft', version: (version ?? 0) + 1, sections, diagnoses }; return mockNote; }
  const v = await consult.visitFor(String(id), true);
  if (!v) throw new Error('visit');
  const start = version ?? (await consult.summary(v.patientId, v.encounterId)).revision;
  const rev = await consult.writeNote(v, start, sections as Record<string, string>, NOTE_SECTIONS);
  await consult.recordDiagnoses(v, diagnoses);
  return { status: 'draft', version: rev, sections, diagnoses };
}

export async function searchIcd(q: string): Promise<IcdCode[]> {
  if (USE_MOCKS) {
    await delay();
    return [{ code: 'J06.9', title: 'Acute upper respiratory infection' }, { code: 'B54', title: 'Malaria, unspecified' }]
      .filter((c) => (c.code + c.title).toLowerCase().includes(q.toLowerCase()));
  }
  return consult.searchConcepts(q);
}

export async function getLabTests(): Promise<LabTest[]> {
  if (USE_MOCKS) { await delay(); return [{ id: 1, code: 'FBC', name: 'Full blood count' }, { id: 2, code: 'MPS', name: 'Malaria smear' }]; }
  // Governed M11 TEST configuration (GET /clinical/lab/config/TEST); id is the position in this list, code is the testCode sent on order.
  return (await orders.labCatalogue()).map((x, i) => ({ id: i + 1, code: x.testCode, name: x.display || x.testCode, department: x.specimenTypeCode ?? undefined }));
}

/**
 * POST /clinical/lab/orders {commandId, patientId, encounterId, priority, tests[testCode], indication?} -> 201 {id}. `tests` are ids from getLabTests().
 * The consult screen uses src/consult/OrderPanels (LabOrderCard) directly; this keeps the older signature working.
 */
export async function orderLab(queueId: Id, tests: number[], priority: 'routine' | 'urgent', notes?: string): Promise<{ number?: string }> {
  if (USE_MOCKS) { await delay(); return { number: 'LAB-0001' }; }
  const catalogue = await getLabTests();
  const codes = tests.map((n) => catalogue.find((x) => x.id === n)?.code).filter((c): c is string => !!c);
  const scope = await orders.consultScope(String(queueId));
  const r = await orders.orderLabTests(scope, codes, priority === 'urgent' ? 'URGENT' : 'ROUTINE', notes);
  return { number: r.id };
}

export async function searchFormulary(q: string): Promise<FormularyItem[]> {
  if (USE_MOCKS) {
    await delay();
    return [{ id: 1, code: 'PCM500', generic_name: 'Paracetamol', strength: '500 mg', default_dose: 1000, default_frequency: 'TDS', default_duration_days: 3 }];
  }
  // Medicuria's formulary (GET /content/formulary, UUID ids, coded route) does not fit this older numeric shape: the consult screen
  // searches it through src/consult/orders searchApprovedFormulary (PrescribeCard). Kept for mocks and older callers only.
  return notYet('medicine search for prescribing (use the consult Prescribe panel)');
}

export type DurationUnit = 'hours' | 'days' | 'weeks' | 'months' | 'until_review';
export interface RxLine {
  formulary_item_id: number; dose?: number; dose_amount?: number; frequency: string; duration_days?: number;
  duration_value?: number; duration_unit?: DurationUnit; prn_max_per_24h?: number; instructions?: string;
  order_type?: 'medication' | 'infusion';
  infusion?: { fluid?: string; volume_ml: number; rate_ml_h?: number; drops_per_min?: number; additive?: string };
}
/** Frequencies accepted by the API (Dosing::FREQUENCIES). */
export const RX_FREQUENCIES = ['OD', 'BD', 'TDS', 'QDS', 'Q4H', 'Q6H', 'Q8H', 'Q12H', 'NOCTE', 'ALTDAYS', 'WEEKLY', 'MONTHLY', 'PRN', 'STAT'] as const;
/**
 * POST /pharmacy/visits/{queue}/prescriptions (idempotent) {items[], allergy_override_reason?, dose_override_reason?} → 201;
 * 422 with errors.allergy_override_reason / errors.dose_override_reason when an override reason is needed.
 */
export async function prescribe(queueId: Id, items: RxLine[], allergyOverride?: string, doseOverride?: string): Promise<{ number?: string }> {
  if (USE_MOCKS) { await delay(); return { number: 'RX-0001' }; }
  // Medicuria prescribing needs coded dose unit, route and frequency (POST /medication/orders then /authorize), which RxLine cannot carry:
  // the consult screen uses src/consult/orders prescribeMedication (PrescribeCard). Kept for mocks and older callers only.
  return notYet('prescribing from the phone (use the consult Prescribe panel)');
}

/** GET /wards → bed board. Bed status: free | occupied | cleaning | out_of_service. */
export async function getWards(): Promise<Ward[]> {
  if (USE_MOCKS) {
    await delay();
    return [{
      id: 1, name: 'Medical ward', code: 'MED', counts: { free: 2, occupied: 1, cleaning: 1, out_of_service: 0 },
      beds: [{ id: 1, label: 'M1', status: 'occupied' }, { id: 2, label: 'M2', status: 'free' }, { id: 3, label: 'M3', status: 'cleaning' }, { id: 4, label: 'M4', status: 'free' }],
    }];
  }
  // BedOccupancyHttpHandler clinical/wards/occupancy + clinical/wards/{id}/beds, via the ward board.
  return (await getWardBoard()).map((w) => ({ ...w, beds: w.beds.map((b) => ({ id: b.id, label: b.label, status: b.status, patient: null })) }));
}

export type Disposition = { type: 'discharged' } | { type: 'admitted'; ward_id: Id; ward_name?: string | null; reason: string };
/**
 * Saves the note and diagnoses, then: admit = encounter.request_admission {reason}; discharge = submit_discharge_plan {plan} +
 * authorize_discharge {authority} + ADT outcome DISCHARGED (proposed for a second person to confirm). Last, the queue entry is COMPLETEd.
 */
export async function complete(queueId: Id, sections: Sections, diagnoses: Diagnosis[], disposition: Disposition): Promise<void> {
  if (USE_MOCKS) { await delay(); return; }
  const saved = await saveNote(queueId, sections, diagnoses);
  const v = await consult.visitFor(String(queueId), false);
  if (!v) throw new Error('visit');
  if (disposition.type === 'admitted') await consult.requestAdmission(v, saved.version, disposition.reason, disposition.ward_name);
  else await consult.discharge(v, saved.version, sections.plan ?? sections.advice ?? '');
  await consult.completeEntry(String(queueId));
}

// ---------- chart ----------

export interface ChartVisit { id: Id; ticket: string; date?: string | null; department?: string | null; status: string; chief_complaint?: string | null; diagnoses: Diagnosis[] }
export interface ChartMedicine { prescription?: string | null; drug: string; directions: string; days_left: number | null; ends_at?: string | null }
export interface Chart { patient: ConsultPatient; visits: ChartVisit[]; medicines: ChartMedicine[] }
export interface LabResult {
  id: number; test?: { name: string; code: string } | null; status: string;
  result?: Record<string, unknown> | null; flags?: Record<string, unknown> | null;
  resulted_at?: string | null; released_at?: string | null;
}

/**
 * Read-only chart: visits from clinical/encounters/worklist?patient= (newest 10), each with its active diagnoses (DiagnosisHttpHandler lineage)
 * and its first note title (LongitudinalHttpHandler note-index). Name and medicines are not read here (the name read is the audited consult read).
 */
export async function getChart(patientId: Id): Promise<Chart> {
  if (USE_MOCKS) {
    await delay();
    return {
      patient: mockVisit.patient!,
      visits: [{ id: 'q-0', ticket: 'A-004', date: '2026-09-01T09:00:00Z', department: 'General OPD', status: 'completed', chief_complaint: 'Headache', diagnoses: [{ code: 'R51', title: 'Headache', primary: true }] }],
      medicines: [{ prescription: 'RX-0001', drug: 'Paracetamol 500 mg', directions: '1000 mg three times a day for 3 days', days_left: 2 }],
    };
  }
  const rows = (await consult.visitsOf(String(patientId)))
    .sort((a, b) => (b.startedAt ?? b.updatedAt).localeCompare(a.startedAt ?? a.updatedAt)).slice(0, 10);
  const visits = await Promise.all(rows.map(async (r): Promise<ChartVisit> => {
    const [dx, notes] = await Promise.all([
      consult.diagnosesOf(r.encounterId).catch(() => []),
      consult.noteIndex(r.patientId, r.encounterId).catch(() => []),
    ]);
    return {
      id: r.encounterId, ticket: '', date: r.startedAt ?? r.updatedAt, department: null,
      status: r.stage.toLowerCase(), chief_complaint: notes.find((n) => n.title)?.title ?? null,
      diagnoses: dx.filter((d) => d.status === 'ACTIVE').map((d) => ({ code: d.code, title: d.display, primary: d.role === 'PRIMARY', system: d.codeSystem })),
    };
  }));
  return { patient: { id: patientId }, visits, medicines: [] };
}

/** GET /clinical/lab/patients/{id}/orders, then GET /clinical/lab/orders/{id}/results for the latest orders; VERIFIED results only. */
export async function getResults(patientId: Id): Promise<LabResult[]> {
  if (USE_MOCKS) {
    await delay();
    return [
      { id: 1, test: { name: 'Haemoglobin', code: 'HB' }, status: 'released', result: { hb: 11.2 }, flags: { hb: 'low' }, released_at: '2026-09-01T10:00:00Z' },
      { id: 2, test: { name: 'Haemoglobin', code: 'HB' }, status: 'released', result: { hb: 12.4 }, flags: {}, released_at: '2026-10-01T10:00:00Z' },
    ];
  }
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

export interface Overview {
  generated_at: string;
  completed_today: number;
  totals: { open: number; by_status: Record<string, number>; by_priority: Record<string, number> };
  departments: { department: string | null; waiting: number; oldest_wait_minutes: number }[];
}
export interface Department { id: string; name: string }
export interface AdminRoom { id: Id; name: string; door?: string | null; waiting: number; doctor: { name: string } | null; presence: { state: PresenceState; label: string } | null }
export interface Incident {
  id: Id; name: string; type: string; status?: string; declared_at?: string | null;
  reference?: string | null; location?: string | null; expected_casualties?: number | null;
  /** By tag: untriaged, immediate, delayed, minimal, expectant, dead, total. */
  counts?: Record<string, number> | null;
}
export type CasualtyTag = 'immediate' | 'delayed' | 'minimal' | 'expectant' | 'dead';
export interface Casualty {
  id: Id; tag_number: string | null; tag: CasualtyTag | null; sex?: string | null; estimated_age?: number | null; age_group?: string | null;
  description?: string | null; disposition?: string | null; disposition_detail?: string | null;
  patient?: { id: string; full_name: string; medical_id?: string | null } | null;
}

/** New GET /mobile/admin/overview (G8). */
export async function getOverview(): Promise<Overview> {
  if (USE_MOCKS) {
    await delay();
    return {
      generated_at: new Date().toISOString(), completed_today: 18,
      totals: { open: 9, by_status: { awaiting_vitals: 3, awaiting_consultation: 4, in_consultation: 2 }, by_priority: {} },
      departments: [{ department: 'General OPD', waiting: 6, oldest_wait_minutes: 42 }, { department: 'Eye Clinic', waiting: 3, oldest_wait_minutes: 15 }],
    };
  }
  return notYet('facility overview figures');
}

export type DiseaseStats = {
  top_diagnoses: { code: string; title: string; count: number }[];
  top_drugs: { name: string; quantity: number }[];
  returning_rate: number;
  returning_patients: number;
  total_patients: number;
};

export async function getDiseaseStats(): Promise<DiseaseStats> {
  if (USE_MOCKS) {
    await delay();
    return {
      top_diagnoses: [{ code: 'J06.9', title: 'Acute upper respiratory infection', count: 12 }, { code: 'M54.5', title: 'Low back pain', count: 7 }],
      top_drugs: [{ name: 'Paracetamol', quantity: 40 }, { name: 'Amoxicillin', quantity: 18 }],
      returning_rate: 34.5, returning_patients: 12, total_patients: 35,
    };
  }
  return notYet('disease statistics');
}

export async function getDepartments(): Promise<Department[]> {
  if (USE_MOCKS) return [{ id: 'd-1', name: 'General OPD' }];
  // Departments named on Medicuria consultation points.
  const pts = (await mxPoints()).filter((p) => p.active && p.department);
  return [...new Set(pts.map((p) => p.department))].map((d) => ({ id: d, name: d }));
}

/** Existing GET /triage/rooms?department_id= (counts + doctor presence). */
export async function getRooms(departmentId: string): Promise<AdminRoom[]> {
  if (USE_MOCKS) {
    await delay();
    return [
      { id: 1, name: 'Room 1', door: 'C1', waiting: 3, doctor: { name: 'Dr Ndi' }, presence: { state: 'on_seat', label: 'At desk' } },
      { id: 2, name: 'Room 2', door: 'C2', waiting: 1, doctor: null, presence: null },
    ];
  }
  // Consultation points of the department with their waiting count; Medicuria has no doctor presence.
  return (await staffRooms(departmentId)).map((r) => ({ id: r.id, name: r.name, door: r.door ?? null, waiting: r.waitingCount, doctor: r.doctor, presence: null }));
}

let mockIncident: Incident | null = null;
export async function getActiveIncident(): Promise<Incident | null> {
  if (USE_MOCKS) return mockIncident;
  return notYet('mass-casualty incidents');
}

/** GET /incidents/{id} — any incident (history view). */
export async function getIncident(id: Id): Promise<Incident | null> {
  if (USE_MOCKS) return mockIncident;
  return notYet('mass-casualty incidents');
}

/** POST /incidents {name, type, expected_casualties, location?} → 201. */
export async function declareIncident(name: string, type: string, expected: number, location?: string): Promise<Incident> {
  if (USE_MOCKS) { await delay(); mockIncident = { id: 'i-1', name, type, status: 'active' }; return mockIncident; }
  return notYet('mass-casualty incidents');
}

/** GET /incidents/{id}/casualties (incident:read). */
export async function getCasualties(incidentId: Id): Promise<Casualty[]> {
  if (USE_MOCKS) {
    await delay();
    return [
      { id: 1, tag_number: 'MC-001', tag: 'immediate', sex: 'male', estimated_age: 30, disposition: 'theatre', disposition_detail: 'Theatre 1' },
      { id: 2, tag_number: 'MC-002', tag: 'minimal', sex: 'female', estimated_age: 12, patient: { id: 'p', full_name: 'Brigitte Ondoa' }, disposition: 'in_department' },
    ];
  }
  return notYet('mass-casualty incidents');
}

/** POST /incidents/{id}/stand-down {debrief_notes?} (declare roles). */
export async function standDownIncident(incidentId: Id, notes?: string): Promise<Incident> {
  if (USE_MOCKS) { await delay(); mockIncident = null; return { id: incidentId, name: '', type: '', status: 'stood_down' }; }
  return notYet('mass-casualty incidents');
}
