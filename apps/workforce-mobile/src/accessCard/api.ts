/** Patient access cards: checks a card code and joins its holder to the triage list. */
import { notYet } from '../medicuria/gateway';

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

/** Medicuria has no access-card service yet: redeeming a card is not available. */
export async function redeemAccessCard(_code: string, _body: { holder_name?: string } = {}, _key?: string): Promise<AccessCardRedemption> {
  return notYet('redeeming a visit access card');
}
