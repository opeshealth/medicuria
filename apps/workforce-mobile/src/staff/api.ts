import { api, API_URL, ApiError, getToken, setToken } from '../api/client';
import { mockPresence, mockQueueItems, mockRooms } from './mocks';
import type {
  Acuity, DoctorPresenceBody, DoctorQueueResponse, PreConsultAnswer, QueueEntry, QueueItem, RoomCard,
  Seat, ServerRoom, TokenResponse, TransferResponse, TriageRoom, WaitingPatient,
} from './types';

export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === '1';
const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms));

export class TwoFactorRequired extends Error {}

export type StaffRole = 'doctor' | 'nurse' | 'ward_nurse' | 'lab' | 'pharmacist' | 'cashier' | 'security' | 'admin';

type SignInResponse = Partial<TokenResponse> & { two_factor_required?: boolean; challenge_id?: string; user?: { role: string; id?: string | number; name?: string | null } };

// Pending two-step challenge between the password step and the code step.
let pendingChallenge: string | null = null;

/**
 * Staff sign-in (server: StaffAuthController), two steps when the account uses
 * two-step verification:
 *   POST /staff/auth/login      { email, password }               -> token | { two_factor_required, challenge_id }
 *   POST /staff/auth/two-factor { challenge_id, code }            -> token
 * Scopes come from the server by the user's role. Returns the signed-in role.
 * 401 wrong credentials, 403 role not supported / must enrol 2-step on the web,
 * 422 wrong code, 409 challenge expired (start again).
 */
export async function signIn(email: string, password: string, code?: string): Promise<{ role: string; name: string | null; id: string | number | null }> {
  if (USE_MOCKS) {
    await delay();
    if (!code) throw new TwoFactorRequired('two_factor_required');
    await setToken('mock-token');
    return { role: process.env.EXPO_PUBLIC_MOCK_ROLE || 'doctor', name: null, id: null };
  }
  let data: SignInResponse;
  if (code && pendingChallenge) {
    try {
      data = await api.post<SignInResponse>('/staff/auth/two-factor', { challenge_id: pendingChallenge, code });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) pendingChallenge = null; // expired: back to the password step
      throw e;
    }
  } else {
    data = await api.post<SignInResponse>('/staff/auth/login', { email, password, device_name: 'Medicuria app' });
  }
  if (data.two_factor_required && data.challenge_id) {
    pendingChallenge = data.challenge_id;
    throw new TwoFactorRequired('two_factor_required');
  }
  if (!data.access_token) throw new Error('invalid_grant');
  pendingChallenge = null;
  // The role always comes from the server; without it the app cannot pick screens, so refuse the sign-in.
  if (!data.user?.role) throw new ApiError(403, 'Your account has no role for the app. Please contact the administrator.');
  await setToken(data.access_token);
  return { role: data.user.role, name: data.user.name ?? null, id: data.user.id ?? null };
}

export async function signOut(): Promise<void> {
  if (!USE_MOCKS) await api.post('/auth/logout').catch(() => undefined);
  await setToken(null);
}

/** POST with an Idempotency-Key header (client.ts cannot set headers). */
async function postIdempotent<T>(path: string, body?: unknown): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Idempotency-Key': `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/${path.replace(/^\/+/, '')}`, {
    method: 'POST', headers, body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) throw new ApiError(res.status, errorMessage(data) ?? `Request failed (${res.status})`, data);
  return data as T;
}

export function errorMessage(data: unknown): string | undefined {
  const e = (data as { error?: { message?: string }; message?: string } | null);
  return e?.error?.message ?? e?.message;
}

// ---------- mapping helpers ----------

const minutesSince = (iso?: string | null) => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000)) : 0);

function toAnswers(raw: unknown): PreConsultAnswer[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((a, i) => {
      if (a && typeof a === 'object') {
        const o = a as Record<string, unknown>;
        return { question: String(o.question ?? o.label ?? o.key ?? `Question ${i + 1}`), answer: String(o.answer ?? o.value ?? '') };
      }
      return { question: `Question ${i + 1}`, answer: String(a) };
    });
  }
  if (typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>).map(([k, v]) => ({
      question: k.replace(/_/g, ' '),
      answer: Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v),
    }));
  }
  return [];
}

function toEntry(q: QueueItem): QueueEntry {
  return {
    id: q.id,
    ticket: q.ticket,
    patient_name: q.patient?.full_name ?? 'Patient',
    acuity: (q.acuity?.colour as Acuity | undefined) ?? null,
    wait_minutes: minutesSince(q.timestamps?.joined_at),
    status: q.status,
    vitals: q.vitals ?? null,
    chief_complaint: q.chief_complaint ?? null,
    patient_id: q.patient?.id ?? null,
    visit_type: q.visit_type ?? null,
    // Prefer the labelled summary rows; fall back to raw answers for older visits.
    answers: Array.isArray(q.pre_consult?.summary) && q.pre_consult.summary.length ? toAnswers(q.pre_consult.summary) : toAnswers(q.pre_consult?.answers),
  };
}

async function listQueue(params: string): Promise<QueueItem[]> {
  if (USE_MOCKS) { await delay(); return mockQueueItems; }
  const r = await api.get<{ data: QueueItem[] }>(`/queue?${params}`);
  return r.data ?? [];
}

// ---------- doctor ----------

export async function getDoctorPresence(): Promise<DoctorPresenceBody['data']> {
  if (USE_MOCKS) { await delay(); return mockPresence.data; }
  return (await api.get<DoctorPresenceBody>('/doctor/presence')).data;
}

/**
 * Doctor queue: A10 did not build GET /doctor/queue. Uses the existing
 * GET /queue?view=consult (DoctorQueueQuery, scope queue:read) plus
 * GET /doctor/presence for my status and room.
 */
export async function getDoctorQueue(): Promise<DoctorQueueResponse> {
  const [presence, items] = await Promise.all([getDoctorPresence(), listQueue('view=consult&per_page=100')]);
  return { presence: presence.presence, room: presence.rooms[0] ?? null, entries: items.map(toEntry) };
}

/** POST /doctor/presence → 204. */
export async function sendPresence(): Promise<void> {
  if (USE_MOCKS) return;
  await api.post('/doctor/presence');
}

export async function setSeat(seat: Seat): Promise<DoctorPresenceBody['data']> {
  if (USE_MOCKS) {
    await delay();
    mockPresence.data.presence = seat === 'seated'
      ? { state: 'on_seat', label: 'At desk', seat, since: new Date().toISOString() }
      : { state: 'stepped_out', label: 'Stepped out', seat, since: new Date().toISOString() };
    return mockPresence.data;
  }
  return (await api.post<DoctorPresenceBody>('/doctor/seat', { seat })).data;
}

/** Existing POST /queue/{id}/start (idempotent middleware) — Batch 5: sends the doctor's handoff ack. */
export async function startConsultation(queueId: string, handoffAck = true): Promise<void> {
  if (USE_MOCKS) { await delay(); return; }
  await postIdempotent(`/queue/${queueId}/start`, { handoff_ack: handoffAck });
}

// ---------- nurse ----------

const roomKey = (r: { door?: string | null; name: string }) => (r.door ?? r.name).trim().toLowerCase();

/**
 * GET /triage/rooms?department_id= (required uuid) gives counts only.
 * Waiting patients per room come from the existing GET /queue (worklist
 * view, department filter), matched to rooms by consult_point.id
 * (fallback for older servers: room_code === door, then name).
 */
export async function getRooms(departmentId: string): Promise<RoomCard[]> {
  const [rooms, items] = await Promise.all([
    USE_MOCKS ? delay().then(() => mockRooms) : api.get<{ data: TriageRoom[] }>(`/triage/rooms?department_id=${encodeURIComponent(departmentId)}`).then((r) => r.data ?? []),
    listQueue(`view=worklist&per_page=100&department_id=${encodeURIComponent(departmentId)}`).catch(() => [] as QueueItem[]),
  ]);
  const byRoom = new Map<string, WaitingPatient[]>();
  for (const q of items) {
    if (!q.consult_point || q.status === 'in_consultation' || q.status === 'completed') continue;
    // Exact match by room id (QueueItemResource.consult_point.id); door/name kept for older servers.
    const k = q.consult_point.id ?? (q.consult_point.room_code ?? q.consult_point.name).trim().toLowerCase();
    const e = toEntry(q);
    byRoom.set(k, [...(byRoom.get(k) ?? []), { id: e.id, ticket: e.ticket, patient_name: e.patient_name, acuity: e.acuity }]);
  }
  return rooms.map((r) => ({
    ...r,
    waitingCount: r.waiting,
    doctor: r.doctor,
    presence: r.presence,
    waiting: byRoom.get(String(r.id)) ?? byRoom.get(roomKey(r)) ?? byRoom.get(r.name.trim().toLowerCase()) ?? [],
  }));
}

/** POST /triage/{queue}/transfer → 200 {message, consult_point}; 409 {error:{code:'conflict',message}}. */
export async function transfer(queueId: string, consultPointId: number | string): Promise<TransferResponse> {
  if (USE_MOCKS) {
    await delay();
    const to = mockRooms.find((r) => r.id === consultPointId);
    const item = mockQueueItems.find((q) => q.id === queueId);
    if (!to || !item) throw new ApiError(409, 'Conflict', { error: { code: 'conflict', message: 'Room not available' } });
    const from = mockRooms.find((r) => r.door === item.consult_point?.room_code);
    if (from) from.waiting = Math.max(0, from.waiting - 1);
    to.waiting += 1;
    item.consult_point = { slug: `consult-${to.id}`, name: to.name, room_code: to.door ?? null };
    return { message: 'Moved', consult_point: to as ServerRoom };
  }
  return api.post<TransferResponse>(`/triage/${queueId}/transfer`, { consult_point_id: consultPointId });
}
