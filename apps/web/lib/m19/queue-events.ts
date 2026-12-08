// "The cashier queue changed": a charge, invoice or payment was made somewhere. The browser event reaches this tab; the
// BroadcastChannel reaches the other tabs of the same browser (a cashier often keeps billing open beside another workstation).
// Producers call announceQueueChanged(); billing screens listen with onQueueChanged(). Polling still runs, so a missed message only
// delays the refresh.
export const QUEUE_EVENT = "medicuria:m19-queue-changed";
const CHANNEL = "medicuria-m19-queue";

function channel(): BroadcastChannel | null {
 return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
}

export function announceQueueChanged(): void {
 if (typeof window === "undefined") return;
 window.dispatchEvent(new Event(QUEUE_EVENT));
 const ch = channel();
 if (ch) { ch.postMessage({ type: "queue-changed" }); ch.close(); }
}

/** Calls `refresh` when the queue changes in this tab or in another tab; returns the clean-up for useEffect. */
export function onQueueChanged(refresh: () => void): () => void {
 if (typeof window === "undefined") return () => {};
 const local = () => refresh();
 window.addEventListener(QUEUE_EVENT, local);
 const ch = channel();
 if (ch) ch.onmessage = e => { if (e?.data?.type === "queue-changed") refresh(); };
 return () => { window.removeEventListener(QUEUE_EVENT, local); ch?.close(); };
}
