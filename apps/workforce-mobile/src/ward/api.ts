import { mx, notYet, seg, idempotencyKey } from '../medicuria/gateway';

/** Ward (inpatient) API on Medicuria clinical-core: ward occupancy/beds and nursing handovers; the rest is not in Medicuria yet. */

export interface WardPatientRef { id: string; full_name?: string | null; medical_id?: string | null; age?: number | null; allergies?: string | null }
export interface Observation {
  id: number; recorded_at: string | null; vitals: Record<string, number | string | boolean>;
  tews_score: number | null; tews_colour: string | null; notes?: string | null; recorded_by?: string | null;
}
export interface WardAdmission {
  id: number | string; status: string; patient: WardPatientRef; ward: { id: number | string; name: string } | null; bed: { id: number | string; label: string } | null;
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
  id: number | string; body: string; priority: 'normal' | 'high' | 'urgent'; author: string | null;
  patient: { id: string; full_name: string | null } | null; admission_id: number | string | null; created_at: string | null;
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

type MxWard = { wardId: string; ward: string; name: string | null; wardNumber?: string | null };
type MxBed = { bedId: string; bed: string; status: string; assignmentId: string | null; encounterId: string | null; patientId: string | null; assignedAt: string | null };
type MxHandover = {
  handoverId: string; encounterId: string; patientId: string; situation: string; background: string; assessment: string; recommendation: string;
  status: string; submittedAt: string | null; decidedAt: string | null;
};

/**
 * GET clinical/wards/occupancy, then GET clinical/wards/{wardId}/beds for each ward: one row per occupied bed (admission id = encounter id).
 * Bed rows carry ids only: no patient name, admission reason, observations or dose counts.
 */
export async function getWardPatients(wardId?: number | string): Promise<WardAdmission[]> {
  const { wards } = await mx.get<{ wards: MxWard[] }>('clinical', 'clinical/wards/occupancy');
  const pick = (wards ?? []).filter((w) => wardId == null || w.wardId === String(wardId));
  const perWard = await Promise.all(pick.map(async (w) => {
    const { beds } = await mx.get<{ beds: MxBed[] }>('clinical', `clinical/wards/${seg(w.wardId)}/beds`);
    return (beds ?? []).filter((b) => b.encounterId && b.patientId).map((b): WardAdmission => ({
      id: b.encounterId!, status: 'admitted', patient: { id: b.patientId!, full_name: null, medical_id: null },
      ward: { id: w.wardId, name: w.name ?? w.ward }, bed: { id: b.bedId, label: b.bed },
      reason: '', admitted_at: b.assignedAt, pregnancy: null, latest_observation: null,
    }));
  }));
  return perWard.flat();
}

export async function getInpatient(id: number | string): Promise<InpatientRecord> {
  void id;
  return notYet('inpatient chart (observations, medication record and nursing notes) in one view');
}

export async function recordObservation(id: number | string, input: ObservationInput, key?: string): Promise<Observation> {
  void id; void input; void key;
  return notYet('ward observations with an early-warning score from the mobile app');
}

/** Medicuria charts a dose only after a bedside dose check (patient and product identity); this action does not perform one. */
export async function chartDose(id: number | string, body: { administration_id?: number | string; prescription_item_id?: number | string; outcome: Dose['status']; reason?: string; dose_given?: string }, key?: string): Promise<Dose> {
  void id; void body; void key;
  return notYet('dose charting with bedside dose check');
}

const sbar = (h: MxHandover) => [h.situation, h.background, h.assessment, h.recommendation].filter((x) => x && x.trim()).join(' / ');
/** GET clinical/nursing/my-handovers: handovers addressed to me that still wait for my acknowledgement (Medicuria lists no other inbox). */
export async function getHandovers(unacknowledged = false): Promise<Handover[]> {
  void unacknowledged;
  const { handovers } = await mx.get<{ handovers: MxHandover[] }>('clinical', 'clinical/nursing/my-handovers');
  return (handovers ?? []).map((h) => ({
    id: h.handoverId, body: sbar(h), priority: 'normal', author: null,
    patient: { id: h.patientId, full_name: null }, admission_id: h.encounterId, created_at: h.submittedAt,
    acknowledged_by_me: h.status === 'ACKNOWLEDGED', acknowledgements: h.status === 'ACKNOWLEDGED' ? [{ user: null, at: h.decidedAt }] : [],
  }));
}

/** Medicuria handovers are per encounter, in SBAR form, to a named receiving nurse; a free-text broadcast note has no equivalent. */
export async function addHandover(body: { body: string; admission_id?: number | string; priority?: Handover['priority'] }, key?: string): Promise<Handover> {
  void body; void key;
  return notYet('free-text handover note without a patient and receiving nurse');
}

/** POST clinical/nursing/handovers/{id}/acknowledge {commandId}. */
export async function acknowledgeHandover(id: number | string, key?: string): Promise<void> {
  const k = key ?? idempotencyKey();
  await mx.command('clinical', 'POST', `clinical/nursing/handovers/${seg(id)}/acknowledge`, { commandId: k }, k);
}

export const tewsTone = (colour?: string | null): 'danger' | 'warning' | 'success' | 'neutral' =>
  colour === 'red' ? 'danger' : colour === 'orange' || colour === 'yellow' ? 'warning' : colour ? 'success' : 'neutral';
