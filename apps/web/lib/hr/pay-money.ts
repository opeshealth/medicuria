// Exact decimal arithmetic for pay figures shown on payroll screens. Amounts are decimal strings from the service and are never converted to a
// JavaScript number; a sum of service figures is added as integers of the smallest shown unit.
const AMOUNT = /^(-)?(\d{1,15})(?:\.(\d{1,6}))?$/;

export function parseAmount(value: string | number | null | undefined): { negative: boolean; units: bigint; scale: number } | null {
 if (value === null || value === undefined) return null;
 const m = AMOUNT.exec(String(value).trim());
 if (!m) return null;
 const frac = m[3] ?? "";
 return { negative: !!m[1], units: BigInt(m[2] + frac), scale: frac.length };
}

/** The exact sum of the amounts, or null when any of them is missing or not a plain decimal (a total is never guessed). */
export function sumAmounts(values: (string | number | null | undefined)[]): string | null {
 const parsed = values.map(parseAmount);
 if (parsed.some(p => p === null)) return null;
 const scale = parsed.reduce((n, p) => Math.max(n, p!.scale), 0);
 let total = 0n;
 for (const p of parsed) {
  const v = p!.units * 10n ** BigInt(scale - p!.scale);
  total += p!.negative ? -v : v;
 }
 const negative = total < 0n;
 const digits = (negative ? -total : total).toString().padStart(scale + 1, "0");
 const int = digits.slice(0, digits.length - scale);
 const frac = digits.slice(digits.length - scale).replace(/0+$/, "");
 return (negative ? "-" : "") + int + (frac ? "." + frac : "");
}

/** -1, 0 or 1 for a<b, a=b, a>b; null when either is not a plain decimal. */
export function compareAmounts(a: string | number | null | undefined, b: string | number | null | undefined): number | null {
 const x = parseAmount(a), y = parseAmount(b);
 if (!x || !y) return null;
 const scale = Math.max(x.scale, y.scale);
 const sx = (x.negative ? -1n : 1n) * x.units * 10n ** BigInt(scale - x.scale);
 const sy = (y.negative ? -1n : 1n) * y.units * 10n ** BigInt(scale - y.scale);
 return sx < sy ? -1 : sx > sy ? 1 : 0;
}

/** Plain-text cell for a spreadsheet or print: a value that could be read as a formula is quoted. */
export function csvCell(value: unknown): string {
 let v = String(value ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
 if (/^[=+\-@]/.test(v)) v = "'" + v;
 return '"' + v.replace(/"/g, '""') + '"';
}
export function toCsv(rows: unknown[][]): string {
 return "\uFEFF" + rows.map(r => r.map(csvCell).join(";")).join("\r\n");
}
