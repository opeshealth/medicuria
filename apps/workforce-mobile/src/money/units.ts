/**
 * How many decimals an amount has. The service keeps whole numbers in the smallest unit of a currency; how many decimals that is comes
 * from the hospital's own currency list (GET operations/M19/billing/config/currencies) and from nowhere else: the CFA franc has none there.
 * An amount whose currency is unknown is shown as a dash and cannot be sent, because a wrong guess is wrong by a hundred times.
 */
import { ApiError } from '../api/client';
import { showNumber } from '../drawn/wire/util';
import { minorOf } from '../drawn/wire/money/kit';
import { mx } from '../medicuria/gateway';

let digits: Record<string, number> = {};
export const forgetUnits = () => { digits = {}; };
/** Reads the list once. A job that may not read it still opens its page, without amounts. */
export async function ensureUnits(): Promise<void> {
  if (Object.keys(digits).length) return;
  try {
    const r = await mx.get<unknown>('operations', 'operations/M19/billing/config/currencies');
    const rows = (Array.isArray(r) ? r : (r as { items?: unknown[] } | null)?.items ?? []) as { code?: string; status?: string; minor_digits?: number; minorDigits?: number }[];
    const out: Record<string, number> = {};
    for (const c of rows) {
      const d = Number(c.minor_digits ?? c.minorDigits);
      if (c.code && c.status !== 'DRAFT' && Number.isInteger(d) && d >= 0 && d <= 4) out[c.code.trim()] = d;
    }
    digits = out;
  } catch (e) { if (!(e instanceof ApiError)) throw e; }
}
/** The gateway for screens that show or send amounts: the currency list is read first. */
export const mxMoney: typeof mx = {
  ...mx,
  get: async (...a: Parameters<typeof mx.get>) => { await ensureUnits(); return mx.get(...a); },
  command: async (...a: Parameters<typeof mx.command>) => { await ensureUnits(); return mx.command(...a); },
} as typeof mx;

const at = (currency: string) => digits[currency.trim()];
/** "5 000", or a dash when the currency is not in the hospital's list. */
export function figure(minor: number, currency = 'XAF'): string {
  const d = at(currency);
  return d === undefined ? '—' : showNumber(minor / 10 ** d, 'fr', { min: d, max: d });
}
export const money = (minor: number, currency = 'XAF') => `${figure(minor, currency)} ${currency}`;
/** A typed amount as the service keeps it, "25.000" and "25 000" being twenty-five thousand; null when it cannot be read, is not positive, or the currency is unknown. */
export function toMinor(typed: string, allowZero = false, currency = 'XAF'): number | null {
  const d = at(currency), minor = d === undefined ? null : minorOf(typed, d);
  return minor === 0 && !allowZero ? null : minor;
}
