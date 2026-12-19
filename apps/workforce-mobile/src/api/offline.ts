/**
 * Batch 7 — offline-first nurse operations.
 *
 * The nurse's crucial writes (walk-in registration, vitals, recall,
 * intake review, flag ack) are POSTed with an Idempotency-Key. When the
 * network is down they are stored locally WITH their exact headers, then
 * replayed in order when connectivity returns. The server is idempotent per
 * key, so a replay is always safe. A conflict (409) or validation rejection
 * (422) is NEVER replayed: it is surfaced as "blocked" in the sync banner
 * until a human reconciles it — clinical records are never silently
 * overwritten. TheOriginally recorded offline time travels in the body as
 * _offline_submitted_at for the server-side recovery audit (Batch 8).
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const KEY = 'opes.sync.queue.v1';
const MAX_ITEMS = 200;

export type QueuedWrite = {
  cid: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  headers: Record<string, string>;
  /** epoch ms when the write was born offline → _offline_submitted_at at replay. */
  born_at: number;
  tries: number;
  blocked_reason?: string | null;
};

let cache: QueuedWrite[] | null = null;
const listeners = new Set<(items: QueuedWrite[]) => void>();
let flushBus: (() => Promise<void>) | null = null;

/** The paths whose writes ride out an outage (nurse + front-desk clinical writes). */
export const OFFLINE_PATHS = /queue\/[^/]+\/(vitals|intake-review|red-flag-ack|recall|start)$|^queue\/walk-in$|^patient\/ticket$/;

export function isOfflinePath(path: string): boolean {
  return OFFLINE_PATHS.test(path.replace(/^\/+/, '').replace(/\/$/, ''));
}

async function load(): Promise<QueuedWrite[]> {
  if (cache) return cache;
  try {
    const raw = Platform.OS === 'web' ? (globalThis as { localStorage?: Storage }).localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    cache = raw ? (JSON.parse(raw) as QueuedWrite[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

async function persist(items: QueuedWrite[]): Promise<void> {
  cache = items;
  try {
    if (Platform.OS === 'web') (globalThis as { localStorage?: Storage }).localStorage?.setItem(KEY, JSON.stringify(items));
    else await SecureStore.setItemAsync(KEY, JSON.stringify(items));
  } catch { /* storage full: keep in memory */ }
  listeners.forEach((l) => l(items));
}

/** Sync-status listeners (the banner). */
export function onSyncChange(listener: (items: QueuedWrite[]) => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

/** Wire a flush trigger that the transport layer calls when it sees a network recovery. */
export function setFlushTrigger(fn: (() => Promise<void>) | null): void {
  flushBus = fn;
}

export async function triggerFlush(): Promise<void> {
  await flushBus?.();
}

export async function countWaiting(): Promise<{ pending: number; blocked: number }> {
  const items = await load();
  return {
    pending: items.filter((i) => !i.blocked_reason).length,
    blocked: items.filter((i) => !!i.blocked_reason).length,
  };
}

export async function enqueue(item: Omit<QueuedWrite, 'tries' | 'blocked_reason'>): Promise<void> {
  const items = await load();
  if (items.some((i) => i.cid === item.cid)) return;
  items.push({ ...item, tries: 0 });
  await persist(items.slice(-MAX_ITEMS));
}

async function remove(cid: string): Promise<void> {
  await persist((await load()).filter((i) => i.cid !== cid));
}

async function block(cid: string, reason: string): Promise<void> {
  const items = await load();
  const found = items.find((i) => i.cid === cid);
  if (found) {
    found.blocked_reason = reason;
    await persist(items);
  }
}

/** Everything waiting on this phone, oldest first (drawing 20, "Offline entries on this phone"). */
export async function listQueued(): Promise<QueuedWrite[]> {
  return [...(await load())];
}

/** The person discards one entry they chose, with a reason given on screen. Never called automatically. */
export async function discardQueued(cid: string): Promise<void> {
  await remove(cid);
}

/** Drops items the user reconciled (after they saw the conflict). */
export async function dropBlocked(): Promise<void> {
  await persist((await load()).filter((i) => !i.blocked_reason));
}

/**
 * Replays the queue in order through the same sender the caller provides
 * (raw fetch against the API). Stops on auth expiry (keeps everything) and
 * on network loss (keeps the rest for the next trigger).
 */
async function flush(): Promise<void> {
  const items = await load();
  for (const item of items) {
    if (item.blocked_reason) continue;
    if (Date.now() - item.born_at > 1000 * 60 * 60 * 24 * 3) {
      // Writes older than three days are expired: the hospital day is over.
      await block(item.cid, 'expired (older than 3 days)');
      continue;
    }
    try {
      const res = await fetch(`${baseUrl()}/${item.path.replace(/^\/+/, '')}`, {
        method: item.method,
        headers: {
          ...item.headers,
          // The current sign-in, never a stored token: a replay after sign-out waits for the next sign-in (401 keeps the queue).
          ...(await authHeader()),
          // Recovery audit: the original offline time (Batch 7/8).
          'X-OPES-Offline-Submitted-At': new Date(item.born_at).toISOString(),
        },
        body: item.body === undefined ? undefined : JSON.stringify(item.body),
      });
      const text = await res.text();
      if (res.ok) {
        await remove(item.cid);
      } else if (res.status === 401) {
        break; // signed out or token moved on: keep everything
      } else if (res.status === 409 || res.status === 422) {
        let message = `HTTP ${res.status}`;
        try {
          const data = JSON.parse(text) as { error?: { message?: string } };
          message = data.error?.message ?? message;
        } catch { /* not json */ }
        await block(item.cid, message);
      } else {
        break; // 500s: server trouble, keep for next time
      }
    } catch {
      item.tries += 1;
      await persist(items);
      break; // still offline
    }
  }
}

async function authHeader(): Promise<Record<string, string>> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const token = await (require('./client').getToken as () => Promise<string | null>)();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function baseUrl(): string {
  // API_URL lives in ../api/client; importing it would create a cycle with
  // the token helper — read the same public constant via a direct import.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('./client').API_URL as string;
}

setFlushTrigger(flush);
