import data from "./m22-stock-classes.json";

/** Closed M22 stock-class list and localized refusal messages. Source: StockClassGuard.java (parity-tested). */
export const STOCK_CLASSES: ReadonlyArray<{id:string;en:string;fr:string}> = data.classes;
const CODES: Record<string,{en:string;fr:string}> = data.refusalCodes;

/** Returns "EN / FR" for a known M22 refusal code, otherwise null so callers keep their generic handling. */
export function m22RefusalMessage(code: string): string | null {
 const m = Object.prototype.hasOwnProperty.call(CODES, code) ? CODES[code] : null;
 return m ? m.en + " / " + m.fr : null;
}
