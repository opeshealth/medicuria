import { api, API_URL, ApiError, getToken, currentRequestLanguage } from '../api/client';
import { errorMessage } from '../staff/api';
import type { Acuity, PresenceState } from '../staff/types';

export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === '1';
const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms));
export type Id = string | number;

/** POST/PUT with an Idempotency-Key header (client.ts cannot set headers). */
async function send<T>(method: 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Language': currentRequestLanguage(),
    'Content-Type': 'application/json',
    'Idempotency-Key': `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/${path.replace(/^\/+/, '')}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) throw new ApiError(res.status, errorMessage(data) ?? `Request failed (${res.status})`, data);
  return data as T;
}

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
export interface Diagnosis { code: string; title: string; primary: boolean }
export interface Note { status: string; version: number; sections?: Partial<Record<NoteSection, string | null>>; diagnoses: Diagnosis[] }
export interface IcdCode { code: string; title: string; chapter?: string | null }
export interface LabTest { id: number; code: string; name: string; snomed?: string | null; department?: string }
export interface FormularyItem {
  id: number; code: string; generic_name: string; strength?: string | null;
  default_dose?: number | null; default_frequency?: string | null; default_duration_days?: number | null;
  name_fr?: string | null; strength_value?: number | null; strength_unit?: string | null; concentration?: number | null;
  is_controlled?: boolean; high_alert?: boolean; programme?: string | null;
}
export interface Bed { id: number; label: string; status: string; admission_id?: number | null; patient?: { id: string; full_name: string; medical_id: string | null } | null }
export interface Ward { id: number; name: string; code?: string | null; counts: Record<string, number>; beds: Bed[] }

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
  return (await api.get<{ data: ConsultVisit }>(`/queue/${id}`)).data;
}

/** POST /queue/{id}/intake-review — nurse corrections to the patient's submitted answers. */
export async function reviewIntake(id: Id, corrections: Record<string, unknown>, justification?: string): Promise<ConsultVisit> {
  if (USE_MOCKS) { await delay(); return mockVisit; }
  return (await api.post<{ data: ConsultVisit }>(`/queue/${id}/intake-review`, {
    corrections, ...(justification ? { justification } : {}),
  })).data;
}

export async function getNote(id: Id): Promise<Note> {
  if (USE_MOCKS) { await delay(); return mockNote; }
  return (await api.get<{ data: Note }>(`/queue/${id}/note`)).data;
}

const dx = (d: Diagnosis[]) => d.map((x) => ({ code: x.code, primary: x.primary }));

/** PUT /queue/{id}/note — draft: section fields + diagnoses[{code,primary}] + version. */
export async function saveNote(id: Id, sections: Sections, diagnoses: Diagnosis[], version?: number): Promise<Note> {
  if (USE_MOCKS) { await delay(); mockNote = { status: 'draft', version: (version ?? 0) + 1, sections, diagnoses }; return mockNote; }
  return (await send<{ data: Note }>('PUT', `/queue/${id}/note`, { ...sections, diagnoses: dx(diagnoses), version })).data;
}

export async function searchIcd(q: string): Promise<IcdCode[]> {
  if (USE_MOCKS) {
    await delay();
    return [{ code: 'J06.9', title: 'Acute upper respiratory infection' }, { code: 'B54', title: 'Malaria, unspecified' }]
      .filter((c) => (c.code + c.title).toLowerCase().includes(q.toLowerCase()));
  }
  return (await api.get<{ data: IcdCode[] }>(`/icd-codes?q=${encodeURIComponent(q)}&limit=15`)).data ?? [];
}

export async function getLabTests(): Promise<LabTest[]> {
  if (USE_MOCKS) { await delay(); return [{ id: 1, code: 'FBC', name: 'Full blood count' }, { id: 2, code: 'MPS', name: 'Malaria smear' }]; }
  return (await api.get<{ data: LabTest[] }>('/lab/tests')).data ?? [];
}

/** POST /lab/orders {queue_id, tests[], priority, clinical_notes} → 201 {data: order}. */
export async function orderLab(queueId: Id, tests: number[], priority: 'routine' | 'urgent', notes?: string): Promise<{ number?: string }> {
  if (USE_MOCKS) { await delay(); return { number: 'LAB-0001' }; }
  return (await send<{ data: { number?: string } }>('POST', '/lab/orders', { queue_id: queueId, tests, priority, clinical_notes: notes || undefined })).data;
}

export async function searchFormulary(q: string): Promise<FormularyItem[]> {
  if (USE_MOCKS) {
    await delay();
    return [{ id: 1, code: 'PCM500', generic_name: 'Paracetamol', strength: '500 mg', default_dose: 1000, default_frequency: 'TDS', default_duration_days: 3 }];
  }
  return (await api.get<{ data: FormularyItem[] }>(`/pharmacy/formulary?q=${encodeURIComponent(q)}&per_page=15`)).data ?? [];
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
  return (await send<{ data: { number?: string } }>('POST', `/pharmacy/visits/${queueId}/prescriptions`, {
    items, allergy_override_reason: allergyOverride || undefined, dose_override_reason: doseOverride || undefined,
  })).data;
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
  return (await api.get<{ data: Ward[] }>('/wards')).data ?? [];
}

export type Disposition = { type: 'discharged' } | { type: 'admitted'; ward_id: number; reason: string };
/** POST /queue/{id}/complete {note{sections, diagnoses}, disposition}. Admit = disposition "admitted" (raises an admission request). */
export async function complete(queueId: Id, sections: Sections, diagnoses: Diagnosis[], disposition: Disposition): Promise<void> {
  if (USE_MOCKS) { await delay(); return; }
  await send('POST', `/queue/${queueId}/complete`, { note: { ...sections, diagnoses: dx(diagnoses) }, disposition });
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

/** New GET /mobile/patients/{patient}/chart (G8). */
export async function getChart(patientId: Id): Promise<Chart> {
  if (USE_MOCKS) {
    await delay();
    return {
      patient: mockVisit.patient!,
      visits: [{ id: 'q-0', ticket: 'A-004', date: '2026-09-01T09:00:00Z', department: 'General OPD', status: 'completed', chief_complaint: 'Headache', diagnoses: [{ code: 'R51', title: 'Headache', primary: true }] }],
      medicines: [{ prescription: 'RX-0001', drug: 'Paracetamol 500 mg', directions: '1000 mg three times a day for 3 days', days_left: 2 }],
    };
  }
  return (await api.get<{ data: Chart }>(`/mobile/patients/${patientId}/chart`)).data;
}

/** Existing GET /lab/patients/{patient}/results. */
export async function getResults(patientId: Id): Promise<LabResult[]> {
  if (USE_MOCKS) {
    await delay();
    return [
      { id: 1, test: { name: 'Haemoglobin', code: 'HB' }, status: 'released', result: { hb: 11.2 }, flags: { hb: 'low' }, released_at: '2026-09-01T10:00:00Z' },
      { id: 2, test: { name: 'Haemoglobin', code: 'HB' }, status: 'released', result: { hb: 12.4 }, flags: {}, released_at: '2026-10-01T10:00:00Z' },
    ];
  }
  return (await api.get<{ data: LabResult[] }>(`/lab/patients/${patientId}/results`)).data ?? [];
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
  return (await api.get<{ data: Overview }>('/mobile/admin/overview')).data;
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
  return (await api.get<{ data: DiseaseStats }>('/mobile/admin/disease-stats')).data;
}

export async function getDepartments(): Promise<Department[]> {
  if (USE_MOCKS) return [{ id: 'd-1', name: 'General OPD' }];
  return (await api.get<{ data: Department[] }>('/departments')).data ?? [];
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
  return (await api.get<{ data: AdminRoom[] }>(`/triage/rooms?department_id=${encodeURIComponent(departmentId)}`)).data ?? [];
}

let mockIncident: Incident | null = null;
export async function getActiveIncident(): Promise<Incident | null> {
  if (USE_MOCKS) return mockIncident;
  try { return (await api.get<{ data: Incident | null }>('/incidents/active')).data ?? null; } catch { return null; }
}

/** GET /incidents/{id} — any incident (history view). */
export async function getIncident(id: Id): Promise<Incident | null> {
  if (USE_MOCKS) return mockIncident;
  try { return (await api.get<{ data: Incident }>(`/incidents/${id}`)).data ?? null; } catch { return null; }
}

/** POST /incidents {name, type, expected_casualties, location?} → 201. */
export async function declareIncident(name: string, type: string, expected: number, location?: string): Promise<Incident> {
  if (USE_MOCKS) { await delay(); mockIncident = { id: 'i-1', name, type, status: 'active' }; return mockIncident; }
  return (await send<{ data: Incident }>('POST', '/incidents', { name, type, expected_casualties: expected, location: location || undefined })).data;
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
  return (await api.get<{ data: Casualty[] }>(`/incidents/${encodeURIComponent(String(incidentId))}/casualties`)).data ?? [];
}

/** POST /incidents/{id}/stand-down {debrief_notes?} (declare roles). */
export async function standDownIncident(incidentId: Id, notes?: string): Promise<Incident> {
  if (USE_MOCKS) { await delay(); mockIncident = null; return { id: incidentId, name: '', type: '', status: 'stood_down' }; }
  return (await send<{ data: Incident }>('POST', `/incidents/${encodeURIComponent(String(incidentId))}/stand-down`, { debrief_notes: notes || undefined })).data;
}
