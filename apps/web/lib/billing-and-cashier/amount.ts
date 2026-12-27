// M19 typed-amount safety. The billing service takes whole numbers in the smallest currency unit and cannot tell
// whether the screen multiplied a typed amount by the right power of ten. So the screen must never assume a number of
// decimal places: it comes only from the hospital's approved currency list, and when it is not known nothing is converted
// and nothing is sent. Conversion is done on digit strings; no floating point and no rounding anywhere.
export type DecimalsMap = Record<string, number>;
export type DecimalsListState = "loading" | "failed" | "ready";
export type AmountRefusal = "unknown_decimals" | "empty" | "format" | "too_many_decimals" | "too_large";
export type AmountResult = { ok: true; minor: number; decimals: number } | { ok: false; reason: AmountRefusal };

/** The largest amount the billing service accepts (Body.minor: 0 to 1,000,000,000,000,000 smallest units). */
export const MAX_MINOR_TEXT = "1000000000000000";

function validDecimals(d: unknown): d is number {
 return typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 4;
}

/**
 * Decimal places per currency, read from the service's currency list (GET config/currencies).
 * Only approved entries count (ACTIVE, or RETIRED for older records); a DRAFT entry has not been checked by a second
 * person. A row whose code or number of decimal places is missing or malformed is left out, never defaulted.
 */
export function decimalsFromCurrencyList(rows: unknown): DecimalsMap {
 const out: DecimalsMap = {};
 if (!Array.isArray(rows)) return out;
 for (const r of rows) {
  if (!r || typeof r !== "object") continue;
  const row = r as Record<string, unknown>;
  const code = row.code, status = row.status;
  if (typeof code !== "string" || !/^[A-Z]{3}$/.test(code)) continue;
  if (status !== "ACTIVE" && status !== "RETIRED") continue;
  const raw = row.minor_digits ?? row.minorDigits ?? row.decimals;
  const d = typeof raw === "string" && /^[0-4]$/.test(raw) ? Number(raw) : raw;
  if (!validDecimals(d)) continue;
  out[code] = d;
 }
 return out;
}

/** Decimal places of one currency, or null when they are not known. Never a default. */
export function decimalsFor(map: DecimalsMap | null | undefined, currency: string | null | undefined): number | null {
 if (!map || typeof currency !== "string" || currency === "") return null;
 if (!Object.prototype.hasOwnProperty.call(map, currency)) return null;
 const d = map[currency];
 return validDecimals(d) ? d : null;
}

/** Takes the spaces out only where they separate thousands ("25 000", any kind of space); "2 5" stays as written and is refused. */
export const joinThousands = (text: string): string => { const s = text.trim(); return /^\d{1,3}(\s\d{3})+([.,]\d+)?$/.test(s) ? s.replace(/\s/g, "") : s; };

/**
 * Converts a typed amount ("5000", "25 000", "12.50", "12,5") to the smallest currency unit.
 * Refuses, with a reason, when the decimal places are not known, when the text is not a plain amount, when it has more
 * decimal places than the currency allows (no rounding), or when it is above what the service accepts.
 */
export function toMinor(input: string, decimals: number | null | undefined): AmountResult {
 if (!validDecimals(decimals)) return { ok: false, reason: "unknown_decimals" };
 const s = typeof input === "string" ? joinThousands(input) : "";
 if (s === "") return { ok: false, reason: "empty" };
 const m = /^(\d+)(?:[.,](\d+))?$/.exec(s);
 if (!m) return { ok: false, reason: "format" };
 const frac = m[2] ?? "";
 if (frac.length > decimals) return { ok: false, reason: "too_many_decimals" };
 const digits = (m[1] + frac.padEnd(decimals, "0")).replace(/^0+(?=\d)/, "");
 if (digits.length > MAX_MINOR_TEXT.length || (digits.length === MAX_MINOR_TEXT.length && digits > MAX_MINOR_TEXT)) return { ok: false, reason: "too_large" };
 return { ok: true, minor: Number(digits), decimals };   // at most 10^15, so the number is exact
}

/**
 * The name of the first amount of a form that no currency of the hospital can read ("25.000" where nothing has three decimal places), or that the form
 * itself refused with "Fill in" although it is filled; null when the amounts are not the problem. The caller then says how to write an amount.
 */
export function unreadAmount(fields: readonly { k: string; label: string; type: string }[], typed: Record<string, string>, map: DecimalsMap, refusedLabel?: string): string | null {
 const most = Math.max(-1, ...Object.values(map));
 for (const f of fields) {
  const text = (typed[f.k] ?? "").trim();
  if (f.type !== "money" || text === "") continue;
  if (most >= 0 && !toMinor(text, most).ok) return f.label;
  if (f.label === refusedLabel && !/^\d+$/.test(joinThousands(text))) return f.label;
 }
 return null;
}

/** The smallest-unit value to send, or null when nothing may be sent. */
export function minorOrNull(r: AmountResult): number | null {
 return r.ok ? r.minor : null;
}

export type AmountProblem = { key: string; vars: Record<string, string | number>; tone: "error" | "hint"; retry: boolean; blocked: boolean };

/**
 * The plain message to show next to an amount field, as a dictionary key. `blocked` means the field must be disabled
 * because the decimal places are not known; `retry` means offer to read the currency list again.
 */
export function amountProblem(r: AmountResult, currency: string | null | undefined, listState: DecimalsListState, decimals: number | null): AmountProblem | null {
 if (r.ok) return null;
 const cur = typeof currency === "string" ? currency : "";
 const vars: Record<string, string | number> = { currency: cur, n: decimals ?? "" };
 if (r.reason === "unknown_decimals") {
  if (cur === "") return { key: "amount.needCurrency", vars, tone: "hint", retry: false, blocked: true };
  if (listState === "loading") return { key: "amount.reading", vars, tone: "hint", retry: false, blocked: true };
  if (listState === "failed") return { key: "amount.listFailed", vars, tone: "error", retry: true, blocked: true };
  return { key: "amount.notListed", vars, tone: "error", retry: true, blocked: true };
 }
 if (r.reason === "empty") return { key: "amount.empty", vars, tone: "hint", retry: false, blocked: false };
 if (r.reason === "format") return { key: "amount.format", vars, tone: "error", retry: false, blocked: false };
 if (r.reason === "too_large") return { key: "amount.tooLarge", vars, tone: "error", retry: false, blocked: false };
 return { key: decimals === 0 ? "amount.whole" : "amount.tooManyDecimals", vars, tone: "error", retry: false, blocked: false };
}
