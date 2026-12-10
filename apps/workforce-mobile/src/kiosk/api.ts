import { API_URL, ApiError, currentRequestLanguage } from '../api/client';
import { readKey, writeKey } from '../shell/storage';

/**
 * Kiosk device API (/api/v1/kiosk/*). Authenticated only by the device token
 * (X-Kiosk-Token) that an admin creates in Admin > Kiosks. Never sends a
 * patient or staff bearer token: the next person at the tablet must not
 * inherit anybody's session.
 */
export const KIOSK_DEVICE_KEY = 'opes.kiosk.device';

export type KioskVisitType = { code: string; name: string; description?: string | null; departments: { id: string; name: string }[] };
export type KioskConfig = {
  device: { id: string; name: string; locale?: string | null };
  visit_types: KioskVisitType[];
  red_flags: string[];
  idle_seconds: number;
  ticket_seconds: number;
};
export type KioskLookup = { ref: string; greeting: string };
export type KioskTicket = { ticket: string; queue_code: string; emergency?: boolean; visit_type?: string; department?: string };
export type KioskTicketBody = {
  visit_type: string; department_id?: string; red_flags?: string[]; patient_ref?: string;
  full_name?: string; gender?: 'male' | 'female'; age?: number; phone?: string;
};

export const getDeviceToken = (): Promise<string | null> => readKey(KIOSK_DEVICE_KEY);
export const setDeviceToken = (token: string | null): Promise<void> => writeKey(KIOSK_DEVICE_KEY, token);

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const device = await getDeviceToken();
  if (!device) throw new ApiError(401, 'Kiosk device token missing');
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Language': currentRequestLanguage(),
    'X-Kiosk-Token': device,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method === 'POST') headers['Idempotency-Key'] = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/kiosk/${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new ApiError(0, 'Network error', e);
  }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const b = data && typeof data === 'object' ? (data as { message?: unknown; error?: { message?: unknown } }) : undefined;
    const m = b?.error?.message ?? b?.message;
    throw new ApiError(res.status, typeof m === 'string' ? m : `Request failed (${res.status})`, data);
  }
  return (data as { data: T }).data;
}

export const getKioskConfig = (): Promise<KioskConfig> => call<KioskConfig>('GET', 'config');
export const kioskLookup = (identifier: string, birthYear: number): Promise<KioskLookup> =>
  call<KioskLookup>('POST', 'lookup', { identifier, birth_year: birthYear });
export const kioskTicket = (body: KioskTicketBody): Promise<KioskTicket> =>
  call<KioskTicket>('POST', 'tickets', { ...body, qr_svg: false });
