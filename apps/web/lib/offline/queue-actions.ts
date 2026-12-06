export function canDiscard(entry: { status?: string }) { return entry?.status === "FAILED"; }
export function canRetry(entry: { status?: string }) { return entry?.status === "FAILED" || entry?.status === "PENDING"; }
export function countQueue(entries: Array<{ status?: string }>) {
  return { total: entries.length, pending: entries.filter(e => e.status === "PENDING").length, failed: entries.filter(e => e.status === "FAILED").length };
}
