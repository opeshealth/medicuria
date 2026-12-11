import data from "./stores-stock-classes.json";

/** Closed M22 stock-class list and localized refusal messages. Source: StockClassGuard.java (parity-tested). */
export const STOCK_CLASSES: ReadonlyArray<{id:string;en:string;fr:string}> = data.classes;
const CODES: Record<string,{en:string;fr:string}> = data.refusalCodes;

/**
 * Returns the localized message for a known M22 refusal code (EN or FR when `lang` is given), or "EN / FR" without `lang`;
 * null for an unknown code so callers keep their generic handling.
 */
export function m22RefusalMessage(code: string, lang?: "en" | "fr"): string | null {
 const m = Object.prototype.hasOwnProperty.call(CODES, code) ? CODES[code] : null;
 if (!m) return null;
 return lang ? m[lang] : m.en + " / " + m.fr;
}
