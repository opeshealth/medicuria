import { API_URL, ApiError, getToken } from '../api/client';
import { errorMessage, newIdempotencyKey } from '../g5/api';

/** Response `data` of POST /access-cards/{code}/redeem (201, or 409 when a visit is already open). */
export interface AccessCardRedemption {
  ticket: string; queue_id: string; queue_code?: string; status: string; priority: 'normal' | 'urgent' | 'very_urgent' | 'emergency';
  position: number | null; already_open: boolean; patient_created: boolean;
  visit_type: { code: string; name: string } | null; department: { id: string; name: string } | null;
  patient: { id: string; medical_id: string | null; full_name: string; needs_details: boolean };
  card: { code: string; serial: number; status: string; use_count: number; last_used_at: string | null };
}

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** Same rules as App\Domain\AccessCards\AccessCardCode: "AC-XXXX-XXXX", Luhn mod-31 check character. */
export function normaliseCardCode(input: string): string | null {
  let s = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.length === 10 && s.startsWith('AC')) s = s.slice(2);
  if (s.length !== 8 || [...s].some((c) => !ALPHABET.includes(c))) return null;
  let factor = 2;
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    const addend = factor * ALPHABET.indexOf(s[i]);
    factor = factor === 2 ? 1 : 2;
    sum += Math.floor(addend / 31) + (addend % 31);
  }
  return ALPHABET[(31 - (sum % 31)) % 31] === s[7] ? s : null;
}

/** Redeem a card. Reuse `key` to retry the same scan safely (Idempotency-Key). */
export async function redeemAccessCard(code: string, body: { holder_name?: string } = {}, key = newIdempotencyKey()): Promise<AccessCardRedemption> {
  const token = await getToken();
  const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json', 'Idempotency-Key': key };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/access-cards/${encodeURIComponent(code)}/redeem`, { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await res.text();
  const json = text ? (JSON.parse(text) as { data?: AccessCardRedemption }) : null;
  if (res.status === 409 && json?.data) return json.data;
  if (!res.ok || !json?.data) throw new ApiError(res.status, errorMessage(json) ?? `Request failed (${res.status})`, json);
  return json.data;
}
