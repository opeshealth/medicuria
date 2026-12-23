import { ApiError, currentRequestLanguage } from '../api/client';
import { patientNames, type PatientName } from '../drawn/wire/shared/common';
import { showSex, showTime } from '../drawn/wire/util';
import { mx, notYet } from '../medicuria/gateway';
import type { Acuity } from '../staff/types';
import { openArrival, waitingArrivals } from './waitingArrivals';

import { USE_MOCKS } from '../medicuria/flags';
export { USE_MOCKS };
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
  /** null: nobody has set a priority yet (never shown as normal). */
  status: string; priority: Priority | null; chief_complaint: string | null; department: string | null;
  visit_type: string | null; joined_at: string | null; acuity: Acuity | null; acuity_label: string | null;
  /** Triage case revision and raw stage (Medicuria facility queue); commands send expectedRevision. */
  revision?: number; stage?: string;
  /** An emergency is already raised on the case and not yet resolved. */
  escalated?: boolean;
}

// ---------- Batch 2: red-flag rule book + mandatory acknowledgement ----------

export interface RedFlag { id: string; source: 'questionnaire' | 'vitals'; level: string; cite: string; detail?: string | null }
export interface RedFlagBoard { protocol_version: number; priority: string; flags: RedFlag[]; needs_ack: boolean; ack?: { name?: string | null; at?: string | null } | null }

/** Medicuria has no red-flag rule book with read-back acknowledgement for the phone; the board is hidden (null) rather than shown empty. */
export async function getRedFlags(_queueId: string): Promise<RedFlagBoard | null> {
  return null;
}

export async function ackRedFlags(_queueId: string, _ruleIds: string[], _readback: string): Promise<void> {
  notYet('red-flag acknowledgement with read-back');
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

/** One item of GET clinical triage/facility-queue (TriageFacilityQueueHttpHandler). The names come from clinical/patients/names when the nurse may read them. */
type MxCase = { patientId: string; caseId: string; stage: string; revision: number; arrivedAt: string; priorityCode?: string | null; consultationPoint?: string | null; emergency?: boolean; manualEscalation?: boolean; firstLook?: string | null; visitReason?: string | null };
const COLOURS: Acuity[] = ['red', 'orange', 'yellow', 'green', 'blue'];
const PRIORITY_OF: Partial<Record<Acuity, Priority>> = { red: 'emergency', orange: 'very_urgent', yellow: 'urgent', green: 'normal' };
/** Work item id is `<patientId>|<caseId>`, both Medicuria UUIDs. */
function caseToWork(c: MxCase, who?: PatientName): WorkItem {
  const lang = currentRequestLanguage();
  const code = (c.priorityCode ?? '').toLowerCase();
  const acuity = (COLOURS as string[]).includes(code) ? (code as Acuity) : null;
  return {
    id: `${c.patientId}|${c.caseId}`, ticket: '', 
    patient_name: who?.legalName || `${lang === 'fr' ? 'Arrivée' : 'Arrived'} ${showTime(c.arrivedAt, lang)}`, age: who?.estimatedAgeYears ?? null, gender: who ? showSex(who.administrativeSex ?? '', lang) : null,
    status: c.stage.toLowerCase(), priority: c.emergency || c.manualEscalation || c.firstLook === 'EMERGENCY' ? 'emergency' : (acuity && PRIORITY_OF[acuity]) ?? null,
    chief_complaint: c.visitReason ?? null, department: c.consultationPoint ?? null,
    visit_type: null, joined_at: c.arrivedAt, acuity, acuity_label: acuity ? ACUITY_LABEL[acuity] : null,
    revision: c.revision, stage: c.stage, escalated: c.manualEscalation === true,
  };
}
const facilityQueue = async (view: 'AWAITING_PRIORITY' | 'FACILITY_QUEUE') =>
  (await mx.get<{ items?: MxCase[] }>('clinical', 'triage/facility-queue', { view })).items ?? [];
const withNames = async (cases: MxCase[]): Promise<WorkItem[]> => {
  const names = await patientNames(cases.map((c) => c.patientId));
  return cases.map((c) => caseToWork(c, names.get(c.patientId)));
};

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
  const fr = currentRequestLanguage() === 'fr';
  const add = (k: string, p: number | undefined) => { if (p === undefined) missing.push(k); else score += p; };
  add('mobility', v.mobility ? { walking: 0, with_help: 1, stretcher: 2 }[v.mobility] : undefined);
  add('rr', v.rr != null ? band([[9, 2], [15, 0], [21, 1], [30, 2], [null, 3]], v.rr) : undefined);
  add('hr', v.pulse != null ? band([[41, 2], [51, 1], [101, 0], [111, 1], [130, 2], [null, 3]], v.pulse) : undefined);
  add('sbp', v.bp_sys != null ? band([[71, 3], [81, 2], [101, 1], [200, 0], [null, 2]], v.bp_sys) : undefined);
  add('temp', v.temp != null ? band([[35, 2], [38.5, 0], [null, 2]], v.temp) : undefined);
  add('avpu', v.avpu ? { alert: 0, confused: 1, voice: 1, pain: 2, unresponsive: 3 }[v.avpu] : undefined);
  add('trauma', v.trauma === undefined ? undefined : v.trauma ? 1 : 0);
  const tews = fromScore(score); let colour = tews;
  if (v.spo2 != null && v.spo2 < 92) { colour = 'red'; overrides.push(fr ? 'SpO2 inférieure à 92 % (signe d’urgence)' : 'SpO2 below 92% (emergency sign)'); }
  if (v.discriminator && v.discriminator !== 'none' && RANK[v.discriminator] > RANK[colour]) { colour = v.discriminator; overrides.push(fr ? 'Signe d’urgence signalé par le soignant' : 'Emergency sign marked by the nurse'); }
  return { age_band: 'adult', score, tews_colour: tews, colour, label: ACUITY_LABEL[colour], overrides, missing, source: 'device' };
}

/** What the preview may show: while a sign is missing the score is only "at least", and green (routine) is not shown at all. */
export function tewsShown(r: TewsResult): { colour: Acuity | null; complete: boolean } {
  const complete = !r.missing.length;
  return { colour: !complete && r.colour === 'green' ? null : r.colour, complete };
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

/** Medicuria GET triage/facility-queue?view=FACILITY_QUEUE: arrived, waiting, called or being assessed, so still to be measured; and those
 * registered at reception who have no triage case yet (their id carries the arrival's number, which the case will take). */
export async function getWorklist(): Promise<WorkItem[]> {
  if (USE_MOCKS) { await delay(); return mockWork.filter((w) => w.status === 'awaiting_vitals'); }
  const [cases, signed] = await Promise.all([facilityQueue('FACILITY_QUEUE'), facilityQueue('AWAITING_PRIORITY').catch(() => [] as MxCase[])]);
  return withNames([...cases, ...await waitingArrivals([...cases, ...signed], currentRequestLanguage() === 'fr')].sort((a, b) => a.arrivedAt.localeCompare(b.arrivedAt)));
}

/** An arrival's id → the id of the case it got, when a colleague had already opened another one. */
const openedAs = new Map<string, string>();
/**
 * Read from the Medicuria facility queue (both views); the id is `<patientId>|<caseId>`. Opening somebody registered at reception who has no
 * case yet starts their triage: the case is opened here, once.
 */
export async function getItem(id: string): Promise<WorkItem> {
  if (USE_MOCKS) {
    await delay();
    const w = mockWork.find((m) => m.id === id);
    if (!w) throw new ApiError(404, 'Not found', null);
    return w;
  }
  const [patientId, caseId] = (openedAs.get(id) ?? id).split('|');
  for (const view of ['FACILITY_QUEUE', 'AWAITING_PRIORITY'] as const) {
    const hit = (await facilityQueue(view)).find((c) => c.patientId === patientId && c.caseId === caseId);
    if (hit) return (await withNames([hit]))[0];
  }
  const waiting = openedAs.has(id) ? undefined : (await waitingArrivals([])).find((w) => w.patientId === patientId && w.caseId === caseId);
  if (waiting) {
    openedAs.set(id, `${patientId}|${await openArrival(waiting)}`);
    return getItem(id);
  }
  throw new ApiError(404, currentRequestLanguage() === 'fr' ? 'Ce patient n’est plus dans la file de triage.' : 'This patient is no longer in the triage queue.', null);
}

/** Medicuria has no server TEWS preview: the device preview is shown, marked as from the device. Medicuria sets the priority itself. */
export async function previewTews(_id: string, v: VitalsInput): Promise<TewsResult> {
  return localTews(v);
}

/**
 * Mock path only. Live, VitalsForm saves in one go through triageFlow.runSteps: opening steps (first look, call, begin), then one
 * OBSERVATION_RECORD per sign, SpO2 coded as room air or oxygen from the form's choice. This one-call form has no live server route.
 */
export async function saveVitals(id: string, v: VitalsInput, _key: string, _overrideReason?: string): Promise<WorkItem> {
  if (USE_MOCKS) {
    await delay();
    const t = localTews(v);
    const w = mockWork.find((m) => m.id === id);
    if (!w) throw new ApiError(404, 'Not found', null);
    w.status = 'awaiting_consultation'; w.acuity = t.colour; w.acuity_label = t.label;
    return w;
  }
  return notYet('recording triage signs from the phone (use the triage board on the web)');
}

/** Medicuria patient search is an exact legal-name match and returns no names; not usable as a phone search box. */
export async function searchPatients(q: string): Promise<PatientHit[]> {
  if (USE_MOCKS) {
    await delay();
    const s = q.toLowerCase();
    return mockPatients.filter((p) => p.full_name.toLowerCase().includes(s) || (p.phone ?? '').includes(q));
  }
  return notYet('patient search from the phone');
}

export async function getVisitTypes(): Promise<VisitType[]> {
  if (USE_MOCKS) return [
    { code: 'general', name: 'General consultation', prefix: 'G', requires_department: false },
    { code: 'emergency', name: 'Emergency', prefix: 'E', requires_department: false },
    { code: 'specialist', name: 'Specialist clinic', prefix: 'S', requires_department: true },
  ];
  return notYet('visit types');
}

/** Departments named on Medicuria consultation points (GET triage/consultation-points). */
export async function getDepartments(): Promise<Department[]> {
  if (USE_MOCKS) return [{ id: 'd1', name: 'General medicine' }, { id: 'd2', name: 'Eye Clinic' }];
  const { points } = await mx.get<{ points?: { department: string; active: boolean }[] }>('clinical', 'triage/consultation-points');
  return [...new Set((points ?? []).filter((p) => p.active && p.department).map((p) => p.department))].map((d) => ({ id: d, name: d }));
}

/** Walk-in registration is not available through the Medicuria mobile gateway yet. */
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
  void key;
  return notYet('walk-in registration from the phone');
}
