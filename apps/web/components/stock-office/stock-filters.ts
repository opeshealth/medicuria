/**
 * The drawn list filters of the stock office pages (7-stock-office.html: Category, Store, Department, Supplier, From, To), worked out
 * from the rows the service returns. Pure functions; the page keeps the chosen values. A filter whose field no row carries is shown
 * disabled, never filled with invented options. Round 3, 2026-12-19.
 */
export type FilterRow = Record<string, unknown>;
export type FilterKind = "category" | "store" | "department" | "supplier" | "supplierCategory" | "contract" | "from" | "to";
export type BinStores = Record<string, string>;

const KIND: Record<string, FilterKind> = {
 "Category": "category", "Store": "store", "Department": "department", "Supplier": "supplier",
 "Supplier category": "supplierCategory", "Contract": "contract", "From": "from", "To": "to"};

/** English drawn label (the spec's en list, same index as the shown label) to its kind; unknown labels stay inert. */
export function filterKind(enLabel: string): FilterKind | null { return KIND[enLabel] ?? null; }

const s = (v: unknown) => typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
const list = (v: unknown): string[] => Array.isArray(v) ? v.map(s).filter(Boolean) : s(v) ? s(v).split(",").map(x => x.trim()).filter(Boolean) : [];
const DATE_KEYS = ["occurredAt", "transferredAt", "dispatchedAt", "submittedAt", "createdAt", "recordedAt", "receivedAt", "inspectedAt", "reportedAt", "date", "expiryDate"];

/** Row date (yyyy-mm-dd) for From/To, from the first date field the row carries. */
export function rowDate(r: FilterRow): string {
 for (const k of DATE_KEYS) { const v = s(r[k]); if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10); }
 return "";
}

/** Values a row has for a select filter (a row may sit in several stores or classes). */
export function rowValues(kind: FilterKind, r: FilterRow, bins: BinStores): string[] {
 switch (kind) {
  case "category": return [...new Set([...list(r.stockClass), ...list(r.stockClasses), ...list(r.category)])];
  case "store": {
   const out = [...list(r.store), ...list(r.storeCode)];
   for (const b of [...list(r.bin), ...list(r.fromBin), ...list(r.toBin), ...list(r.bins)]) { const st = bins[b.toUpperCase()]; if (st) out.push(st); }
   return [...new Set(out)];
  }
  case "department": return list(r.unitCode ?? r.department);
  case "supplier": return list(r.supplier ?? r.supplierName ?? r.counterparty);
  case "supplierCategory": return list(r.supplierCategory);
  // Supplier rows carry the M21 contract state (UNDER_CONTRACT, ENDING_SOON, NO_CONTRACT); other rows their contract reference.
  case "contract": return list(r.contractState ?? r.contractRef ?? r.contract);
  default: return [];
 }
}

/** Options for a select filter: distinct values found in the rows, sorted. Empty means the service gives no such field. */
export function filterOptions(kind: FilterKind, rows: FilterRow[], bins: BinStores): string[] {
 return [...new Set(rows.flatMap(r => rowValues(kind, r, bins)))].sort((a, b) => a.localeCompare(b));
}

/** Whether a date filter can work: at least one row carries a date. */
export function datesAvailable(rows: FilterRow[]): boolean { return rows.some(r => rowDate(r) !== ""); }

/** Applies the chosen values (kind -> value; empty means All). */
export function applyFilters<T extends FilterRow>(rows: T[], chosen: Partial<Record<FilterKind, string>>, bins: BinStores): T[] {
 return rows.filter(r => Object.entries(chosen).every(([k, v]) => {
  if (!v) return true;
  const kind = k as FilterKind;
  if (kind === "from") { const d = rowDate(r); return !!d && d >= v; }
  if (kind === "to") { const d = rowDate(r); return !!d && d <= v; }
  return rowValues(kind, r, bins).includes(v);
 }));
}

const CONTRACT_STATE: Record<string, [string, string]> = {
 UNDER_CONTRACT: ["Under contract", "Sous contrat"], ENDING_SOON: ["Contract ending soon", "Contrat bientôt échu"], NO_CONTRACT: ["No contract", "Sans contrat"]};

/** CODE_LIKE_THIS -> "Code like this" for class codes; contract states in the reader's language; other values are shown as given. */
export function optionLabel(v: string, lang: "en" | "fr" = "en"): string {
 const c = CONTRACT_STATE[v]; if (c) return lang === "fr" ? c[1] : c[0];
 if (!/^[A-Z0-9_]+$/.test(v)) return v;
 const l = v.replace(/_/g, " ").toLowerCase();
 return l.charAt(0).toUpperCase() + l.slice(1);
}

/** Bin-store rows from GET M22/stores/office/bin-stores into a lookup. */
export function toBinStores(rows: unknown): BinStores {
 const out: BinStores = {};
 if (Array.isArray(rows)) for (const r of rows) { const b = s((r as FilterRow)?.bin).toUpperCase(), st = s((r as FilterRow)?.store); if (b && st) out[b] = st; }
 return out;
}
