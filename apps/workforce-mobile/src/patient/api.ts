import { api } from '../api/client';
import type { AccessibilityPrefs, ConsultPointInfo, DoctorInfo, RoomInfo, Ticket } from './types';
import { mockPrefs, mockRoom, mockTicket, mockTransfer, setMockPrefs } from './mocks';

import { USE_MOCKS } from '../medicuria/flags';
export { USE_MOCKS };

function delay<T>(v: T): Promise<T> {
  return new Promise((r) => setTimeout(() => r(v), 250));
}

function unwrap<T>(r: unknown): T {
  if (r && typeof r === 'object' && 'data' in r) return (r as { data: T }).data;
  return r as T;
}

/** GET /patient/ticket (existing; QueueItemResource, or { data: null } when none). */
export async function getMyTicket(): Promise<Ticket | null> {
  if (USE_MOCKS) return delay(mockTicket);
  return unwrap<Ticket | null>(await api.get<unknown>('/patient/ticket'));
}

type RawRoom = {
  consult_point: ConsultPointInfo | null;
  doctor: DoctorInfo | null;
  offer: null | { consult_point: ConsultPointInfo; doctor: DoctorInfo | null; waiting: number };
};

/** GET /patient/room (A10, top-level JSON; offer is nested and flattened here). */
export async function getMyRoom(): Promise<RoomInfo> {
  if (USE_MOCKS) return delay(mockRoom());
  const r = await api.get<RawRoom>('/patient/room');
  return {
    consult_point: r.consult_point,
    doctor: r.doctor,
    offer: r.offer ? { ...r.offer.consult_point, waiting: r.offer.waiting, doctor: r.offer.doctor } : null,
  };
}

/** POST /patient/transfer { consult_point_id } (A10). Returns the new room state. */
export async function acceptTransfer(consultPointId: number): Promise<RoomInfo> {
  if (USE_MOCKS) return delay(mockTransfer(consultPointId));
  // 200 {message, consult_point}; 409 conflict surfaces as a thrown ApiError. Re-read the full room state.
  await api.post<{ message: string; consult_point: ConsultPointInfo }>('/patient/transfer', { consult_point_id: consultPointId });
  return getMyRoom();
}

/** GET /patient/accessibility (A10). */
export async function getAccessibility(): Promise<AccessibilityPrefs> {
  if (USE_MOCKS) return delay(mockPrefs());
  return unwrap<AccessibilityPrefs>(await api.get<unknown>('/patient/accessibility'));
}

/** PUT /patient/accessibility (A10). */
export async function saveAccessibility(p: Partial<AccessibilityPrefs>): Promise<AccessibilityPrefs> {
  if (USE_MOCKS) {
    const next = { ...mockPrefs(), ...p };
    setMockPrefs(next);
    return delay(next);
  }
  return unwrap<AccessibilityPrefs>(await api.put<unknown>('/patient/accessibility', p));
}

/*
 * Patient SMS sign-in (server: PatientAuthController).
 *   POST /patient/auth/otp    { phone }                -> 202 { data: { challenge_id, expires_at, destination } }
 *   POST /patient/auth/verify { challenge_id, code }   -> { access_token, token_type, expires_at, scopes, patient }
 * The OTP answer is the same for unknown numbers (no account probing); a wrong or
 * expired code returns 409 with a generic message.
 */
export async function requestOtp(phone: string): Promise<string> {
  if (USE_MOCKS) return delay('mock-challenge');
  const r = await api.post<{ data: { challenge_id: string } }>('/patient/auth/otp', { phone });
  return r.data.challenge_id;
}

export async function verifyOtp(challengeId: string, code: string): Promise<string> {
  if (USE_MOCKS) return delay('mock-token');
  const r = await api.post<{ access_token: string }>('/patient/auth/verify', { challenge_id: challengeId, code, device_name: 'Medicuria app' });
  return r.access_token;
}

export function wayfindingSteps(w: string[] | string | null | undefined): string[] {
  if (!w) return [];
  if (Array.isArray(w)) return w;
  return w.split(/\n|\.\s+/).map((s) => s.trim()).filter(Boolean);
}
