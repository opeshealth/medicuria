import { api, API_URL, ApiError, getToken } from '../api/client';
import { enqueue, isOfflinePath } from '../api/offline';
import type { Acuity, QueueItem } from '../staff/types';

export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === '1';
const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms));

// ---------- types ----------

export type Mobility = 'walking' | 'with_help' | 'stretcher';
export type Avpu = 'alert' | 'confused' | 'voice' | 'pain' | 'unresponsive';
/** Queue priority; 'very_urgent' = SATS Orange (between emergency and urgent). */
export type Priority = 'normal' | 'urgent' | 'very_urgent' | 'emergency';

/** VitalsInput of POST /queue/{id}/vitals. */
export interface VitalsInput {
  temp?: number; bp_sys?: number; bp_dia?: number; spo2?: number; pulse?: number; rr?: number;
  weight?: number; height?: number; mobility?: Mobility; avpu?: Avpu; trauma?: boolean;
  discriminator?: 'none' | 'yellow' | 'orange' | 'red'; chief_complaint?: string; priority?: Priority;
}

export interface TewsResult {
  age_band: string; score: number; tews_colour: Acuity; colour: Acuity; label: string;
  overrides: string[]; missing: string[]; source: 'server' | 'device';
}

export interface WorkItem {
  id: string; ticket: string; patient_name: string; age?: number | null; gender?: string | null;
  status: string; priority: Priority; chief_complaint: string | null; department: string | null;
  visit_type: string | null; joined_at: string | null; acuity: Acuity | null; acuity_label: string | null;
}

// ---------- Batch 2: red-flag rule book + mandatory acknowledgement ----------

export interface RedFlag { id: string; source: 'questionnaire' | 'vitals'; level: string; cite: string; detail?: string | null }
export interface RedFlagBoard { protocol_version: number; priority: string; flags: RedFlag[]; needs_ack: boolean; ack?: { name?: string | null; at?: string | null } | null }

export async function getRedFlags(queueId: string): Promise<RedFlagBoard | null> {
  try {
    return (await api.get<{ data: RedFlagBoard }>(`/queue/${queueId}/red-flags`)).data ?? null;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) return null;
    throw e;
  }
}

/** Mandatory read-back acknowledgement (critical-communication practice). */
export async function ackRedFlags(queueId: string, ruleIds: string[], readback: string): Promise<void> {
  await api.post(`/queue/${queueId}/red-flag-ack`, { rule_ids: ruleIds, readback });
}

export interface PatientHit { id: string; medical_id: string | null; full_name: string; phone: string | null; gender: string | null; age: number | null }
export interface VisitType { code: string; name: string; prefix: string; requires_department: boolean; requires_vitals?: boolean; default_department_id?: string | null }
export interface Department { id: string; name: string }

export interface WalkInInput {
  patient_id?: string; full_name?: string; gender?: 'male' | 'female'; age?: number; phone?: string;
  visit_type: string; department_id?: string; chief_complaint?: string; red_flags?: string[];
}

/** Server enum of POST /queue/walk-in red_flags (values are sent as-is). */
export const RED_FLAGS = ['Chest pain', 'Difficulty breathing', 'Severe bleeding', 'Loss of consciousness', 'Severe injury', 'Stroke signs (face/arm/speech)'] as const;

// ---------- transport ----------

export function newIdempotencyKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}



/** POST with an Idempotency-Key header; a network failure on an eligible nurse write queues offline (Batch 7). */
async function postIdempotent<T>(path: string, body: unknown, key = newIdempotencyKey()): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json', 'Idempotency-Key': key };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`${API_URL}/${path.replace(/^\/+/, '')}`, { method: 'POST', headers, body: JSON.stringify(body) });
    const text = await res.text();
    const data = text ? (JSON.parse(text) as unknown) : null;
    if (!res.ok) throw new ApiError(res.status, errorMessage(data) ?? `Request failed (${res.status})`, data);
    return data as T;
  } catch (e) {
    // Offline-first (Batch 7): a network failure on a nurse write is stored
    // locally with its exact headers and replayed when the network returns.
    if (e instanceof ApiError && e.status === 0 && isOfflinePath(path) && /network|offline|timed/i.test(e.message)) {
      await enqueue({ cid: `POST ${path} ${key}`, method: 'POST', path: path.replace(/^\/+/, ''), body, headers, born_at: Date.now() });
      throw new ApiError(-2, savedOfflineMessage(), e);
    }
    throw e;
  }
}

let savedOfflineCache: string | null = null;
export function savedOfflineMessage(): string {
  return savedOfflineCache ?? 'Offline — saved locally and will sync when back online.';
}
export function setSavedOfflineMessage(m: string | null): void {
  savedOfflineCache = m;
}

export function errorMessage(data: unknown): string | undefined {
  const e = data as { error?: { message?: string }; message?: string } | null;
  return e?.error?.message ?? e?.message;
}

type ServerItem = Omit<QueueItem, 'patient' | 'id'> & {
  id: string | number; priority?: Priority; department?: { name?: string } | null; visit_type?: { name?: string } | null;
  patient?: { id: string | number; full_name?: string | null; age?: number | null; gender?: string | null } | null;
};

function toWork(q: ServerItem): WorkItem {
  return {
    id: String(q.id), ticket: q.ticket, patient_name: q.patient?.full_name ?? 'Patient', age: q.patient?.age, gender: q.patient?.gender,
    status: q.status, priority: q.priority ?? 'normal', chief_complaint: q.chief_complaint ?? null,
    department: q.department?.name ?? null, visit_type: q.visit_type?.name ?? null, joined_at: q.timestamps?.joined_at ?? null,
    acuity: q.acuity?.colour ?? null, acuity_label: q.acuity?.label ?? null,
  };
}

// ---------- mocks ----------

const now = Date.now();
const mockWork: WorkItem[] = [
  { id: 'q-101', ticket: 'A-014', patient_name: 'Ama Mensah', age: 29, gender: 'F', status: 'awaiting_vitals', priority: 'normal', chief_complaint: 'Fever, headache', department: 'General OPD', visit_type: 'Consultation', joined_at: new Date(now - 6 * 60e3).toISOString(), acuity: null, acuity_label: null },
  { id: 'q-102', ticket: 'P-008', patient_name: 'Junior Biya', age: 6, gender: 'M', status: 'awaiting_vitals', priority: 'normal', chief_complaint: 'With mother', department: 'Paediatrics', visit_type: 'Consultation', joined_at: new Date(now - 9 * 60e3).toISOString(), acuity: null, acuity_label: null },
  { id: 'q-103', ticket: 'A-016', patient_name: 'Grace Nkeng', age: 41, gender: 'F', status: 'awaiting_vitals', priority: 'normal', chief_complaint: 'Walk-in · no phone', department: 'General OPD', visit_type: 'Walk-in', joined_at: new Date(now - 12 * 60e3).toISOString(), acuity: null, acuity_label: null },
  { id: 'q-104', ticket: 'A-017', patient_name: 'Samuel Tabi', age: 52, gender: 'M', status: 'awaiting_vitals', priority: 'normal', chief_complaint: 'Deferred payment', department: 'General OPD', visit_type: 'Consultation', joined_at: new Date(now - 15 * 60e3).toISOString(), acuity: null, acuity_label: null },
];
const mockPatients: PatientHit[] = [
  { id: 'p1', medical_id: 'OP-000231', full_name: 'Grace Nkeng', phone: null, gender: 'F', age: 41 },
  { id: 'p2', medical_id: 'OP-000232', full_name: 'Jean Mbarga', phone: '+237670000002', gender: 'male', age: 45 },
];

// ---------- device preview (adult chart; mirrors app/Domain/Triage/Acuity/TewsCalculator.php) ----------

const band = (bands: [number | null, number][], v: number) => { for (const [ub, p] of bands) if (ub === null || v < ub) return p; return 0; };
const fromScore = (s: number): Acuity => (s >= 7 ? 'red' : s >= 5 ? 'orange' : s >= 3 ? 'yellow' : 'green');
export const ACUITY_LABEL: Record<Acuity, string> = { red: 'Red · Emergency', orange: 'Orange · Very urgent', yellow: 'Yellow · Urgent', green: 'Green · Routine', blue: 'Blue · Deceased' };
const RANK: Record<Acuity, number> = { blue: 0, green: 1, yellow: 2, orange: 3, red: 4 };

/** Offline / mock preview only. The server result (tews-preview, then save) always wins. */
export function localTews(v: VitalsInput): TewsResult {
  let score = 0; const missing: string[] = []; const overrides: string[] = [];
  const add = (k: string, p: number | undefined) => { if (p === undefined) missing.push(k); else score += p; };
  add('mobility', v.mobility ? { walking: 0, with_help: 1, stretcher: 2 }[v.mobility] : undefined);
  add('rr', v.rr != null ? band([[9, 2], [15, 0], [21, 1], [30, 2], [null, 3]], v.rr) : undefined);
  add('hr', v.pulse != null ? band([[41, 2], [51, 1], [101, 0], [111, 1], [130, 2], [null, 3]], v.pulse) : undefined);
  add('sbp', v.bp_sys != null ? band([[71, 3], [81, 2], [101, 1], [200, 0], [null, 2]], v.bp_sys) : undefined);
  add('temp', v.temp != null ? band([[35, 2], [38.5, 0], [null, 2]], v.temp) : undefined);
  add('avpu', v.avpu ? { alert: 0, confused: 1, voice: 1, pain: 2, unresponsive: 3 }[v.avpu] : undefined);
  add('trauma', v.trauma === undefined ? undefined : v.trauma ? 1 : 0);
  const tews = fromScore(score); let colour = tews;
  if (v.spo2 != null && v.spo2 < 92) { colour = 'red'; overrides.push('SpO2 below 92% (emergency sign)'); }
  if (v.discriminator && v.discriminator !== 'none' && RANK[v.discriminator] > RANK[colour]) { colour = v.discriminator; overrides.push(`Nurse-identified ${v.discriminator} clinical discriminator`); }
  return { age_band: 'adult', score, tews_colour: tews, colour, label: ACUITY_LABEL[colour], overrides, missing, source: 'device' };
}

export type TewsPart = 'temp' | 'hr' | 'rr' | 'sbp' | 'mobility' | 'avpu' | 'trauma';

/** Points each entered sign adds on the adult chart (same bands as localTews). Used for the live breakdown. */
export function tewsBreakdown(v: VitalsInput): { key: TewsPart; points: number }[] {
  const out: { key: TewsPart; points: number }[] = [];
  const add = (key: TewsPart, p: number | undefined) => { if (p !== undefined) out.push({ key, points: p }); };
  add('temp', v.temp != null ? band([[35, 2], [38.5, 0], [null, 2]], v.temp) : undefined);
  add('hr', v.pulse != null ? band([[41, 2], [51, 1], [101, 0], [111, 1], [130, 2], [null, 3]], v.pulse) : undefined);
  add('rr', v.rr != null ? band([[9, 2], [15, 0], [21, 1], [30, 2], [null, 3]], v.rr) : undefined);
  add('sbp', v.bp_sys != null ? band([[71, 3], [81, 2], [101, 1], [200, 0], [null, 2]], v.bp_sys) : undefined);
  add('mobility', v.mobility ? { walking: 0, with_help: 1, stretcher: 2 }[v.mobility] : undefined);
  add('avpu', v.avpu ? { alert: 0, confused: 1, voice: 1, pain: 2, unresponsive: 3 }[v.avpu] : undefined);
  add('trauma', v.trauma === undefined ? undefined : v.trauma ? 1 : 0);
  return out;
}

// ---------- endpoints ----------

/** Existing GET /queue?view=worklist&status[]=awaiting_vitals (scope queue:read). */
export async function getWorklist(): Promise<WorkItem[]> {
  if (USE_MOCKS) { await delay(); return mockWork.filter((w) => w.status === 'awaiting_vitals'); }
  const r = await api.get<{ data: ServerItem[] }>('/queue?view=worklist&status[]=awaiting_vitals&per_page=100');
  return (r.data ?? []).map(toWork);
}

/** Existing GET /queue/{id}. */
export async function getItem(id: string): Promise<WorkItem> {
  if (USE_MOCKS) {
    await delay();
    const w = mockWork.find((m) => m.id === id);
    if (!w) throw new ApiError(404, 'Not found', null);
    return w;
  }
  return toWork((await api.get<{ data: ServerItem }>(`/queue/${id}`)).data);
}

/** G5 POST /triage/{id}/tews-preview: server TEWS rules, nothing saved. Device preview when offline. */
export async function previewTews(id: string, v: VitalsInput): Promise<TewsResult> {
  if (USE_MOCKS) return localTews(v);
  try {
    const r = await api.post<{ data: Omit<TewsResult, 'source'> }>(`/triage/${id}/tews-preview`, v);
    return { ...r.data, source: 'server' };
  } catch {
    return localTews(v);
  }
}

/** Existing POST /queue/{id}/vitals (scope vitals:write, idempotent). Returns the item with the server acuity. */
export async function saveVitals(id: string, v: VitalsInput, key: string, overrideReason?: string): Promise<WorkItem> {
  if (USE_MOCKS) {
    await delay();
    const t = localTews(v);
    const w = mockWork.find((m) => m.id === id);
    if (!w) throw new ApiError(404, 'Not found', null);
    w.status = 'awaiting_consultation'; w.acuity = t.colour; w.acuity_label = t.label;
    return w;
  }
  return toWork((await postIdempotent<{ data: ServerItem }>(`/queue/${id}/vitals`, {
    ...v,
    ...(overrideReason ? { vitals_override_reason: overrideReason } : {}),
  }, key)).data);
}

/** G5 GET /triage/patients?q= (scope queue:write). */
export async function searchPatients(q: string): Promise<PatientHit[]> {
  if (USE_MOCKS) {
    await delay();
    const s = q.toLowerCase();
    return mockPatients.filter((p) => p.full_name.toLowerCase().includes(s) || (p.phone ?? '').includes(q));
  }
  return (await api.get<{ data: PatientHit[] }>(`/triage/patients?q=${encodeURIComponent(q)}`)).data ?? [];
}

/** Existing public GET /visit-types. */
export async function getVisitTypes(): Promise<VisitType[]> {
  if (USE_MOCKS) return [
    { code: 'general', name: 'General consultation', prefix: 'G', requires_department: false },
    { code: 'emergency', name: 'Emergency', prefix: 'E', requires_department: false },
    { code: 'specialist', name: 'Specialist clinic', prefix: 'S', requires_department: true },
  ];
  return (await api.get<{ data: VisitType[] }>('/visit-types')).data ?? [];
}

/** Existing public GET /departments. */
export async function getDepartments(): Promise<Department[]> {
  if (USE_MOCKS) return [{ id: 'd1', name: 'General medicine' }, { id: 'd2', name: 'Eye Clinic' }];
  return (await api.get<{ data: Department[] }>('/departments')).data ?? [];
}

/** Existing POST /queue/walk-in (scope queue:write, idempotent) → 201 {data: QueueItem}; 409 visit already in progress. */
export async function issueWalkIn(body: WalkInInput, key: string): Promise<WorkItem> {
  if (USE_MOCKS) {
    await delay();
    const p = mockPatients.find((m) => m.id === body.patient_id);
    const emergency = !!body.red_flags?.length;
    const w: WorkItem = {
      id: `q-${200 + mockWork.length}`, ticket: `${emergency ? 'E' : 'G'}-0${20 + mockWork.length}`,
      patient_name: p?.full_name ?? body.full_name ?? 'Patient', status: 'awaiting_vitals', priority: emergency ? 'emergency' : 'normal',
      chief_complaint: body.chief_complaint ?? null, department: null, visit_type: body.visit_type,
      joined_at: new Date().toISOString(), acuity: null, acuity_label: null,
    };
    mockWork.push(w);
    return w;
  }
  return toWork((await postIdempotent<{ data: ServerItem }>('/queue/walk-in', body, key)).data);
}
