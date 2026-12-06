export function codeLabel(code?: string | null, _lang?: string): string { return code ? String(code).replace(/_/g, " ") : "—"; }
export function cellText(v: unknown, _lang?: string): string { return v === null || v === undefined || v === "" ? "—" : String(v); }
