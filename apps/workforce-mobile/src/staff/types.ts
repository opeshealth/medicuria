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

