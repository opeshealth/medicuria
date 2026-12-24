// Pure queue-visibility helpers for the M38 panel: counts, which actions are legal per local state, and a guarded discard.
// Discard works through the SDK's public Store transaction (same key layout as DurableQueue); it re-reads the entry inside the transaction and
// refuses anything in flight, conflicted (needs the server conflict screen) or already applied. No SDK source is changed.
export type LocalState = "QUEUED" | "SUBMITTED" | "PENDING_DOMAIN" | "APPLIED" | "DUPLICATE" | "CONFLICTED" | "DENIED" | "EXPIRED";
export type EntryLike = { seq: number; state: LocalState; code?: string | null; bytes?: number };
export type Counts = { pending: number; failed: number; conflict: number };

export function countQueue(entries: EntryLike[]): Counts {
 const c = { pending: 0, failed: 0, conflict: 0 };
 for (const e of entries) {
  if (e.state === "QUEUED" || e.state === "SUBMITTED") c.pending++;
  else if (e.state === "DENIED" || e.state === "EXPIRED") c.failed++;
  else if (e.state === "CONFLICTED") c.conflict++;
 }
 return c;
}
/** Retry = send again; only meaningful for work that still holds its content (QUEUED). */
export function canRetry(e: EntryLike): boolean { return e.state === "QUEUED"; }
/** Discard is allowed for unsent or failed work only. */
export function canDiscard(e: EntryLike): boolean { return e.state === "QUEUED" || e.state === "DENIED" || e.state === "EXPIRED"; }

type Tx = { get(k: string): Promise<string | undefined>; put(k: string, v: string): Promise<void>; delete(k: string): Promise<void> };
export type TxStore = { transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> };
const META = "q/meta";
const slot = (seq: number) => "q/e/" + String(seq).padStart(12, "0");

/** Removes one entry from the offline queue if its state allows it. Its number is never used again. */
export async function discardEntry(store: TxStore, seq: number): Promise<{ ok: true } | { ok: false; code: "not_found" | "not_discardable" }> {
 return store.transaction(async tx => {
  const raw = await tx.get(slot(seq));
  if (!raw) return { ok: false as const, code: "not_found" as const };
  const e = JSON.parse(raw) as EntryLike;
  if (!canDiscard(e)) return { ok: false as const, code: "not_discardable" as const };
  const metaRaw = await tx.get(META);
  if (metaRaw) {
   const m = JSON.parse(metaRaw) as { nextSeq: number; bytes: number; count: number };
   await tx.put(META, JSON.stringify({ ...m, bytes: Math.max(0, m.bytes - (e.bytes ?? 0)), count: Math.max(0, m.count - 1) }));   // nextSeq is never reduced
  }
  await tx.delete(slot(seq));
  return { ok: true as const };
 });
}
