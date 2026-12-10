import { api, API_URL, ApiError, getToken, currentRequestLanguage } from '../api/client';
import { errorMessage } from '../staff/api';
import { newIdempotencyKey } from '../g5/api';

/** Ward (inpatient) API: GET /ward/patients, /ward/admissions/{id}, POST observations / mar, handover. */

export interface WardPatientRef { id: string; full_name?: string | null; medical_id?: string | null; age?: number | null; allergies?: string | null }
export interface Observation {
  id: number; recorded_at: string | null; vitals: Record<string, number | string | boolean>;
  tews_score: number | null; tews_colour: string | null; notes?: string | null; recorded_by?: string | null;
}
export interface WardAdmission {
  id: number; status: string; patient: WardPatientRef; ward: { id: number; name: string } | null; bed: { id: number; label: string } | null;
  reason: string; admitted_at: string | null;
  pregnancy: { gestation_weeks: number | null; gestation_label: string; edd: string } | null;
  latest_observation?: Observation | null; doses_due?: number; doses_overdue?: number;
}
export interface Dose {
  id: number; prescription_item_id: number; medicine: string | null; directions: string | null; scheduled_at: string | null;
  is_prn: boolean; status: 'due' | 'given' | 'held' | 'refused' | 'omitted'; overdue: boolean;
  administered_at: string | null; nurse: string | null; dose_given: string | null; reason: string | null;
}
export interface PrnItem { id: number; medicine: string | null; directions: string | null; max_per_24h: number | null }
export interface Handover {
  id: number; body: string; priority: 'normal' | 'high' | 'urgent'; author: string | null;
  patient: { id: string; full_name: string | null } | null; admission_id: number | null; created_at: string | null;
  acknowledged_by_me: boolean; acknowledgements: { user: string | null; at: string | null }[];
}
export interface InpatientRecord extends WardAdmission {
  encounter_queue_id: string | null; observations: Observation[]; mar: Dose[]; prn_items: PrnItem[];
  nursing_notes: { id: number; kind: string; body: string; author: string | null; created_at: string | null }[];
  handovers: Handover[];
}

export type ObservationInput = Partial<{
  respiratory_rate: number; heart_rate: number; systolic_bp: number; diastolic_bp: number; temperature: number; spo2: number;
  avpu: 'alert' | 'confused' | 'voice' | 'pain' | 'unresponsive'; mobility: 'walking' | 'with_help' | 'stretcher'; pain_score: number; notes: string;
}>;

async function post<T>(path: string, body: unknown, key = newIdempotencyKey()): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    Accept: 'application/json', 'Content-Type': 'application/json', 'Accept-Language': currentRequestLanguage(), 'Idempotency-Key': key,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/${path.replace(/^\/+/, '')}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) throw new ApiError(res.status, errorMessage(data) ?? `Request failed (${res.status})`, data);
  return data as T;
}

export async function getWardPatients(wardId?: number): Promise<WardAdmission[]> {
  return (await api.get<{ data: WardAdmission[] }>(`ward/patients${wardId ? `?ward_id=${wardId}` : ''}`)).data;
}

export async function getInpatient(id: number | string): Promise<InpatientRecord> {
  return (await api.get<{ data: InpatientRecord }>(`ward/admissions/${id}`)).data;
}

export async function recordObservation(id: number | string, input: ObservationInput, key?: string): Promise<Observation> {
  return (await post<{ data: Observation }>(`ward/admissions/${id}/observations`, input, key)).data;
}

export async function chartDose(id: number | string, body: { administration_id?: number; prescription_item_id?: number; outcome: Dose['status']; reason?: string; dose_given?: string }, key?: string): Promise<Dose> {
  return (await post<{ data: Dose }>(`ward/admissions/${id}/mar`, body, key)).data;
}

export async function getHandovers(unacknowledged = false): Promise<Handover[]> {
  return (await api.get<{ data: Handover[] }>(`handover${unacknowledged ? '?unacknowledged=1' : ''}`)).data;
}

export async function addHandover(body: { body: string; admission_id?: number; priority?: Handover['priority'] }, key?: string): Promise<Handover> {
  return (await post<{ data: Handover }>('handover', body, key)).data;
}

export async function acknowledgeHandover(id: number, key?: string): Promise<void> {
  await post<unknown>(`handover/${id}/acknowledge`, {}, key);
}

export const tewsTone = (colour?: string | null): 'danger' | 'warning' | 'success' | 'neutral' =>
  colour === 'red' ? 'danger' : colour === 'orange' || colour === 'yellow' ? 'warning' : colour ? 'success' : 'neutral';
