export type TicketStatus = 'waiting' | 'vitals_done' | 'in_consultation' | 'completed' | 'cancelled' | string;

/** Subset of App\Http\Resources\V1\QueueItemResource (patient view), returned as { data } by GET /patient/ticket. */
export interface Ticket {
  id: number;
  ticket: string;
  code: string;
  status: TicketStatus;
  priority: string;
  position?: number;
  consult_point?: { slug: string; name: string; room_code: string | null } | null;
  payment?: { status: string; cleared: boolean } | null;
  timestamps?: {
    joined_at?: string | null;
    vitals_recorded_at?: string | null;
    consultation_started_at?: string | null;
    completed_at?: string | null;
  };
  /** Optional wait estimate in minutes, if the API adds it. */
  eta_minutes?: number | null;
}

export type PresenceState = 'present' | 'away' | 'busy' | 'offline' | string;
export interface Presence { state: PresenceState; label: string }
export interface DoctorInfo { name: string; presence: Presence }

export interface ConsultPointInfo {
  id: number;
  name: string;
  door: string;
  block: string;
  floor: string;
  wayfinding: string[] | string | null;
}

export interface RoomInfo {
  consult_point: ConsultPointInfo | null;
  doctor: DoctorInfo | null;
  offer: (ConsultPointInfo & { waiting: number; doctor?: DoctorInfo | null }) | null;
}

export type TextSize = 'standard' | 'large' | 'xlarge';
export interface AccessibilityPrefs {
  text_size: TextSize;
  high_contrast: boolean;
  read_aloud: boolean;
  vibrate: boolean;
}
