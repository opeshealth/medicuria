/** One ledger journal line as the billing screens show it. */
export type JournalLine = {accountCode: string; label: string; debitMinor: number; creditMinor: number};
/** One ledger journal (billing step or manual entry) in the shape the journal lists and the reconciliation table use. */
export type JournalEntry = {
  entryId: string; entryNumber: string; journalCode: string; reference: string; label: string; postedAt: unknown; currency: unknown;
  kind: unknown; lines: JournalLine[]; [key: string]: unknown;
};
type Raw = Record<string, unknown>;

/** The lines of a journal as an array: the service sends a JSON array; an older service sent one JSON text, which is parsed, never trusted blindly. */
export function journalLines(raw: unknown): JournalLine[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try { list = JSON.parse(raw); } catch { list = []; }
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((l): l is Raw => l !== null && typeof l === "object")
    .map((l) => ({
      accountCode: String(l.accountCode ?? l.account ?? ""),
      label: String(l.label ?? ""),
      debitMinor: Number(l.debitMinor ?? 0),
      creditMinor: Number(l.creditMinor ?? 0),
    }));
}

/** GET ledger/journals answers a plain list or an {items} wrapper; anything else is an empty list. */
export function journalItems(data: unknown): Raw[] {
  if (Array.isArray(data)) return data as Raw[];
  const items = (data as Raw | null | undefined)?.items;
  return Array.isArray(items) ? (items as Raw[]) : [];
}

/** Normalises one journal from the service. */
export function toJournalEntry(j: Raw): JournalEntry {
  const id = String(j.entryId ?? j.journalId ?? "");
  return {
    ...j,
    entryId: id,
    entryNumber: String(j.entryNumber ?? id.slice(0, 8)),
    journalCode: String(j.journalCode ?? j.kind ?? ""),
    reference: String(j.reference ?? j.sourceType ?? ""),
    label: String(j.label ?? j.kind ?? ""),
    postedAt: j.postedAt,
    currency: j.currency,
    kind: j.kind,
    lines: journalLines(j.lines),
  };
}

/** Net movement (debit - credit) of one ledger account inside a journal. */
export function netOnAccount(entry: JournalEntry, accountCode: string): number {
  return entry.lines.filter((l) => l.accountCode === accountCode).reduce((s, l) => s + l.debitMinor - l.creditMinor, 0);
}
