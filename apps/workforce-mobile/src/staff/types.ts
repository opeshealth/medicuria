// ---- Server shapes (A10 + existing /api/v1 endpoints) ----

export type Acuity = 'red' | 'orange' | 'yellow' | 'green' | 'blue';
export type PresenceState = 'in_consultation' | 'on_seat' | 'stepped_out' | 'away' | 'offline';
export interface Presence { state: PresenceState; label: string }
export type Seat = 'seated' | 'stepped_out';

export interface ServerRoom {
  id: number | string;
  name: string;
  door?: string | null;
  block?: string | null;
  floor?: string | number | null;
  wayfinding?: string | null;
}

/** GET/POST doctor/presence, POST doctor/seat → { data } */
export interface DoctorPresenceBody {
  data: { presence: Presence & { seat?: Seat | null; since?: string | null }; rooms: ServerRoom[] };
}

/** GET triage/rooms → { data: TriageRoom[] } */
export interface TriageRoom extends ServerRoom {
  waiting: number;
  open?: boolean;
  status?: string;
  receives?: unknown;
  doctor: { name: string } | null;
  presence: Presence | null;
}

/** One answered pre-consult question (server: Questionnaire::summarize), labels in the patient's language. */
export interface PreConsultSummaryRow { key: string; label: string; answer: string }
/** QueueItemResource.pre_consult. `summary` is a list of rows (older visits may hold a string). */
export interface PreConsult {
  questionnaire?: string | null;
  answers?: unknown;
  summary?: PreConsultSummaryRow[] | string | null;
  assessment?: { priority?: string | null; reasons?: string[] | null } | null;
}

/** Existing GET queue (QueueItemResource), staff view. */
export interface QueueItem {
  id: string;
  ticket: string;
  status: string;
  chief_complaint?: string | null;
  consult_point?: { id?: string; slug: string; name: string; room_code?: string | null } | null;
  patient?: { id: number; full_name?: string | null } | null;
  pre_consult?: PreConsult | null;
  vitals?: Record<string, unknown> | null;
  acuity?: { colour: Acuity; label: string } | null;
  timestamps?: { joined_at?: string | null };
  visit_type?: { code: string; name: string; prefix?: string | null } | null;
}

export interface TransferResponse { message: string; consult_point: ServerRoom }

// ---- View models used by the screens ----

export interface PreConsultAnswer { question: string; answer: string }

export interface QueueEntry {
  id: string;
  ticket: string;
  patient_name: string;
  acuity: Acuity | null;
  wait_minutes: number;
  status: string;
  vitals: Record<string, unknown> | null;
  answers: PreConsultAnswer[];
  /** QueueItem.chief_complaint / patient.id (doctor console list + chart link). */
  chief_complaint?: string | null;
  /** Medicuria patient ids are UUIDs. */
  patient_id?: string | number | null;
  visit_type?: { code: string; name: string; prefix?: string | null } | null;
}

export interface DoctorQueueResponse {
  presence: Presence & { seat?: Seat | null };
  room: ServerRoom | null;
  entries: QueueEntry[];
}

export interface WaitingPatient { id: string; ticket: string; patient_name: string; acuity: Acuity | null }

export interface RoomCard extends ServerRoom {
  waitingCount: number;
  doctor: { name: string } | null;
  presence: Presence | null;
  waiting: WaitingPatient[];
}

export interface TransferRecord { id: number; ticket: string; from_room: string; to_room: string; at: string }

export interface TokenResponse { access_token: string; refresh_token?: string; expires_in?: number }
