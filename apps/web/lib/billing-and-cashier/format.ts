// M19 money helpers. Amounts are integers in MINOR units end to end; these functions never use floating point.
export function formatMinor(minor: number | string | bigint, digits: number, currency = "", lang: "en" | "fr" = "en"): string {
 const neg = String(minor).startsWith("-");
 const abs = String(minor).replace("-", "");
 const d = Math.max(0, Math.min(4, Math.trunc(digits)));
 const padded = abs.padStart(d + 1, "0");
 const whole = padded.slice(0, padded.length - d).replace(/\B(?=(\d{3})+(?!\d))/g, " "); // thousands grouped by a narrow space in both languages, as drawn ("5 000 FCFA"; SI/ISO 80000-1 grouping)
 const frac = d > 0 ? padded.slice(padded.length - d) : "";
 const sep = lang === "fr" ? "," : ".";
 return (neg ? "-" : "") + whole + (frac ? sep + frac : "") + (currency ? " " + currency : "");
}
/** Parses a user-typed major-unit amount ("12.50") into minor units; returns null for anything ambiguous. */
export function parseMajor(input: string, digits: number): number | null {
 const s = input.trim().replace(",", ".");
 const d = Math.max(0, Math.min(4, Math.trunc(digits)));
 if (!new RegExp("^\\d{1,12}(\\.\\d{1,4})?$").test(s)) return null;
 const [w, f = ""] = s.split(".");
 if (f.length > d) return null;
 const minor = Number(w + f.padEnd(d, "0"));
 return Number.isSafeInteger(minor) ? minor : null;
}
/** Formats minor integer units into a plain editable major-unit input string ("10.50" or "15000") without floats. */
export function minorToMajorInput(minor: number | string | bigint | null | undefined, digits: number): string {
 if (minor === null || minor === undefined || minor === "") return "";
 const raw = String(minor).trim();
 if (!/^-?\d+$/.test(raw)) return "";
 const neg = raw.startsWith("-");
 const abs = neg ? raw.slice(1) : raw;
 const d = Math.max(0, Math.min(4, Math.trunc(digits)));
 if (d === 0) return (neg ? "-" : "") + abs;
 const padded = abs.padStart(d + 1, "0");
 const whole = padded.slice(0, padded.length - d);
 const frac = padded.slice(padded.length - d);
 return (neg ? "-" : "") + whole + "." + frac;
}
/* Colour meanings (owner's COLOURS.md, 17 Dec 2026), taken from the stored status value, never from the word shown:
   green = finished or in order, amber = waiting or late, red tint = refused or to act on, blue = under way,
   grey ("off") = not live (draft, cancelled, closed, retired). */
export const STATUS_TONE: Record<string, "ok" | "warn" | "bad" | "info" | "off"> = {
 DRAFT: "off", CALCULATED: "info", OPEN: "info", ACTIVE: "ok", POSTED: "ok", INVOICED: "ok", ISSUED: "ok", SETTLED: "ok", CONFIRMED: "ok", APPROVED: "ok",
 INITIATED: "warn", UNKNOWN_PENDING_LOOKUP: "warn", REQUESTED: "warn", OVERDUE: "warn", REVERSED: "bad", FAILED: "bad", REJECTED: "bad", DENIED: "bad", DISPUTED: "bad", REFUSED: "bad",
 CANCELLED: "off", RETIRED: "off", REVOKED: "off", CLOSED: "off", EXPIRED: "off"
};
/**
 * The name a hospital shows for a currency (facility setting "currency_display_names" of M19, edited in Setup and the admin panel):
 * for example the code XAF shown as "FCFA". With no entry for the code, or before the setting is read, the ISO code itself is shown;
 * no name is assumed.
 */
export function currencyDisplayName(settings: unknown, code: string, lang: "en" | "fr" = "en"): string {
 const list = (settings as { settings?: { key?: string; value?: unknown }[] } | null)?.settings;
 const row = Array.isArray(list) ? list.find(s => s?.key === "currency_display_names") : undefined;
 const entries = Array.isArray(row?.value) ? row!.value as { code?: unknown; en?: unknown; fr?: unknown }[] : [];
 const hit = entries.find(e => e && e.code === code);
 const name = hit ? (lang === "fr" ? hit.fr : hit.en) : null;
 return typeof name === "string" && name.trim() !== "" ? name.trim() : code;
}
