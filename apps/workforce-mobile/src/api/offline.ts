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
 *
 * Shared phones: each entry carries the person, the hospital and the sign-in
 * that made it. It goes out only with a token of that same person at that same
 * hospital (the gateway checks it again), and only that person sees it, sends
 * it or discards it. Others are told how many wait, nothing more.
 */
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { hospitalClaims } from '../medicuria/claims';
import { MEDICURIA } from '../medicuria/config';
import { refusalWords } from '../drawn/wire/util';
import { deviceLanguage } from '../i18n/release';

/** Why the hospital refused a waiting entry, in words: its own sentence, or ours for its status or code. */
export function refusedReason(status: number, text: string): string {
  let data = null as { code?: unknown; error?: unknown } | null;
  try { data = JSON.parse(text) as typeof data; } catch { /* not json */ }
  const own = (data?.error as { message?: unknown } | undefined)?.message;
  if (typeof own === 'string') return own;
  const code = data?.code ?? data?.error;
  return refusalWords(status, typeof code === 'string' ? code : undefined, deviceLanguage() === 'fr');
}

const KEY = 'opes.sync.queue.v1';
/** On the phone each entry has its own place in the secure storage: one long text for the whole queue can be refused by it. INDEX lists them in order. */
const INDEX = 'opes.sync.index.v2';
const ITEM = 'opes.sync.item.';
/** A full queue refuses a new entry, with words on the screen. An entry already kept is never pushed out. */
const MAX_ITEMS = 200;
/** How often waiting entries are tried while the app is open; also when it comes to the front and, on the web, when the connection returns. */
const RETRY_MS = 30_000;
const EXPIRED = 'expired (older than 3 days)';
/** An entry that got no answer in this time is tried again later with the same key. */
const SEND_LIMIT_MS = 20_000;

export type QueuedWrite = {
  cid: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  headers: Record<string, string>;
  /** epoch ms when the write was born offline → _offline_submitted_at at replay. */
  born_at: number;
  tries: number;
  /** Who wrote it. Another person signed in on this phone never sends it: it would be recorded under the wrong name. */
  by?: string | null;
  /** The hospital it was made for, "cell/facility". */
  scope?: string | null;
  /** The sign-in that made it, named by the time that sign-in ends (epoch ms). */
  session?: number | null;
  blocked_reason?: string | null;
  /** A command that got no answer before its person signed out (api/intents.ts): what they asked, and what the page had filled in. */
  intent?: string;
  made?: unknown;
};

let cache: QueuedWrite[] | null = null;
const listeners = new Set<(items: QueuedWrite[]) => void>();
let flushBus: ((byPerson: boolean) => Promise<void>) | null = null;
let stored = true;
/** False when the phone could not keep the queue: it is only in memory, and closing the app loses it. The banner says so. */
export const queueIsStored = (): boolean => stored;

/** The paths whose writes ride out an outage (nurse + front-desk clinical writes). */
export const OFFLINE_PATHS = /queue\/[^/]+\/(vitals|intake-review|red-flag-ack|recall|start)$|^queue\/walk-in$|^patient\/ticket$/;

export function isOfflinePath(path: string): boolean {
  return OFFLINE_PATHS.test(path.replace(/^\/+/, '').replace(/\/$/, ''));
}

async function load(): Promise<QueuedWrite[]> {
  if (cache) return cache;
  try {
    const raw = Platform.OS === 'web' ? (globalThis as { localStorage?: Storage }).localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    const items = raw ? (JSON.parse(raw) as QueuedWrite[]) : [];
    if (Platform.OS !== 'web') {
      const index = await SecureStore.getItemAsync(INDEX);
      for (const cid of index ? (JSON.parse(index) as string[]) : []) {
        const one = await SecureStore.getItemAsync(ITEM + cid);
        if (one && !items.some((i) => i.cid === cid)) items.push(JSON.parse(one) as QueuedWrite);
      }
    }
    cache ??= items;
  } catch {
    // Not remembered as empty: the stored entries are read again at the next call.
    stored = false;
    return cache ?? [];
  }
  return cache;
}

let writing: Promise<void> = Promise.resolve();
async function persist(items: QueuedWrite[]): Promise<void> {
  cache = items;
  // One write at a time, so that an older one never ends last.
  writing = writing.then(() => store(items));
  await writing;
  listeners.forEach((l) => l(items.filter(mine)));
}
async function store(items: QueuedWrite[]): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      (globalThis as { localStorage?: Storage }).localStorage?.setItem(KEY, JSON.stringify(items));
    } else {
      const before = JSON.parse((await SecureStore.getItemAsync(INDEX)) ?? '[]') as string[];
      const now = items.map((i) => i.cid);
      // The entries first, then the list that names them: a stop in between loses nothing.
      for (const i of items) await SecureStore.setItemAsync(ITEM + i.cid, JSON.stringify(i));
      await SecureStore.setItemAsync(INDEX, JSON.stringify(now));
      for (const cid of before) if (!now.includes(cid)) await SecureStore.deleteItemAsync(ITEM + cid);
      await SecureStore.deleteItemAsync(KEY);
    }
    stored = true;
  } catch { stored = false; }
}

/** Changes the queue in one step on what it is at that moment: two callers at once never write over each other. */
async function change(to: (items: QueuedWrite[]) => QueuedWrite[]): Promise<void> {
  const read = await load();
  // Entries that could not be read are still on the phone: nothing is written over them.
  if (!cache) throw new Error(UNREAD[lang()]);
  const now = cache ?? read, next = to(now);
  if (next !== now) await persist(next);
}

/** Sync-status listeners (the banner). */
export function onSyncChange(listener: (items: QueuedWrite[]) => void): () => void {
  listeners.add(listener);
  // What was kept before the app was closed is shown at once.
  void load().then((items) => { if (listeners.has(listener)) listener(items.filter(mine)); });

  return () => listeners.delete(listener);
}

/** Wire a flush trigger that the transport layer calls when it sees a network recovery. */
export function setFlushTrigger(fn: ((byPerson: boolean) => Promise<void>) | null): void {
  flushBus = fn;
}

/** byPerson: somebody pressed "Send now". Entries older than three days, which wait for a person, are then sent too; the server still checks them. */
export async function triggerFlush(byPerson = false): Promise<void> {
  await flushBus?.(byPerson);
}

/** The signed-in person's own entries. */
export async function countWaiting(): Promise<{ pending: number; blocked: number }> {
  const items = (await load()).filter(mine);
  return {
    pending: items.filter((i) => !i.blocked_reason).length,
    blocked: items.filter((i) => !!i.blocked_reason).length,
  };
}

/** Entries kept on this phone that are not the signed-in person's: another person's, or with no known author. Only the number. */
export async function countOthers(): Promise<number> {
  return (await load()).filter((i) => !mine(i)).length;
}

const FULL = {
  en: 'Not saved: this phone already keeps 200 entries that were not sent. Write it on paper and send the waiting entries first.',
  fr: 'Non enregistré : ce téléphone garde déjà 200 saisies non envoyées. Notez-le sur papier et envoyez d’abord les saisies en attente.',
} as const;
const UNREAD = {
  en: 'Not saved: this phone could not read its waiting entries. Close the app, open it again and retry. Until then, write on paper.',
  fr: 'Non enregistré : ce téléphone n’a pas pu lire ses saisies en attente. Fermez l’application, rouvrez-la et réessayez. En attendant, notez sur papier.',
} as const;
// Read when needed: client and session import this file's neighbours, and a direct import would create a cycle.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const lang = (): 'en' | 'fr' => (require('./client').currentRequestLanguage as () => 'en' | 'fr')();
function signedIn(): string | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const id = (require('../shell/session').getSession as () => { id?: unknown })().id;
  return id ? String(id).toLowerCase() : null;
}

const NOBODY = {
  en: 'Not saved: nobody is signed in. Sign in again, then send it once more.',
  fr: 'Non enregistré : personne n’est connecté. Reconnectez-vous, puis envoyez-le de nouveau.',
} as const;

export type Author = { by: string; scope: string | null; session: number | null };
const scopeOf = (c: { cell: string | null; facility: string | null }) => (c.cell && c.facility ? `${c.cell}/${c.facility}`.toLowerCase() : null);
/**
 * Who is entering something now, read from their sign-in (also one that has just run out). Ask BEFORE sending: by the time a send
 * gives up, somebody else may have signed in on this phone.
 */
export async function currentAuthor(): Promise<Author | null> {
  const token = await readToken();
  const c = token ? hospitalClaims(token, MEDICURIA.gatewayAudience, 0) : null;
  if (c?.ok) return { by: c.value.sub.toLowerCase(), scope: scopeOf(c.value), session: c.value.exp };
  const by = signedIn();
  return by ? { by, scope: null, session: null } : null;
}
/** The signed-in person's own entries: the only ones they see, send again or discard. */
const mine = (i: QueuedWrite): boolean => { const me = signedIn(); return !!me && i.by === me; };

export async function enqueue(entry: Omit<QueuedWrite, 'tries' | 'blocked_reason'>): Promise<void> {
  const author = entry.by ? null : await currentAuthor();
  if (!entry.by && !author) throw new Error(NOBODY[lang()]);
  const item = { ...entry, ...author };
  await change((items) => {
    if (items.some((i) => i.cid === item.cid)) return items;
    if (items.length >= MAX_ITEMS) throw new Error(FULL[lang()]);
    return [...items, { ...item, tries: 0 }];
  });
}

async function remove(cid: string): Promise<void> {
  await change((items) => items.filter((i) => i.cid !== cid));
}

/** The answer came after all: the kept command is done. */
export const settleKept = remove;
/** This person's own kept command for the same request, still without an answer. Pressing again repeats it instead of making a second one. */
export async function keptCommand(intent: string, author: Author): Promise<QueuedWrite | undefined> {
  return (await load()).find((i) => i.intent === intent && i.by === author.by && (i.scope ?? null) === author.scope && (!i.blocked_reason || i.blocked_reason === EXPIRED));
}

async function block(cid: string, reason: string): Promise<void> {
  await change((items) => items.map((i) => (i.cid === cid ? { ...i, blocked_reason: reason } : i)));
}

/** The signed-in person's entries waiting on this phone, oldest first (drawing 20, "Offline entries on this phone"). */
export async function listQueued(): Promise<QueuedWrite[]> {
  return (await load()).filter(mine);
}

/** The person discards one entry they chose, with a reason given on screen. Never called automatically. */
export async function discardQueued(cid: string): Promise<void> {
  await change((items) => items.filter((i) => i.cid !== cid || !mine(i)));
}

/** Drops the person's own items they reconciled (after they saw the conflict). */
export async function dropBlocked(): Promise<void> {
  await change((items) => items.filter((i) => !i.blocked_reason || !mine(i)));
}

/**
 * Replays the queue in order through the same sender the caller provides
 * (raw fetch against the API). Stops on auth expiry (keeps everything) and
 * on network loss (keeps the rest for the next trigger).
 */
let running: Promise<void> | null = null;
/** One round at a time: a second trigger waits for the round under way. */
function flush(byPerson: boolean): Promise<void> {
  running ??= round(byPerson).finally(() => { running = null; });
  return running;
}
async function round(byPerson: boolean): Promise<void> {
  if (byPerson) {
    await change((all) => (all.some((i) => i.blocked_reason === EXPIRED && mine(i)) ? all.map((i) => (i.blocked_reason === EXPIRED && mine(i) ? { ...i, blocked_reason: null } : i)) : all));
  }
  const items = [...(await load())];
  for (const item of items) {
    if (item.blocked_reason) continue;
    // The person is read from the very token this entry is sent with, never from the screen: a sign-out or a change of person in the
    // middle of a round cannot put one person's entry under another's name.
    const token = await readToken();
    const who = token ? hospitalClaims(token, MEDICURIA.gatewayAudience) : null;
    if (!token || !who?.ok) break; // nobody is signed in: everything is kept
    // Waits for the person, and the hospital, it was made for. An entry with no known author is never sent.
    if (item.by !== who.value.sub.toLowerCase() || (item.scope && item.scope !== scopeOf(who.value))) continue;
    if (!byPerson && Date.now() - item.born_at > 1000 * 60 * 60 * 24 * 3) {
      // Older than three days: a person looks at it before it is sent.
      await block(item.cid, EXPIRED);
      continue;
    }
    const stop = new AbortController();
    const limit = setTimeout(() => stop.abort(), SEND_LIMIT_MS);
    try {
      const res = await fetch(`${baseUrl()}/${item.path.replace(/^\/+/, '')}`, {
        method: item.method,
        headers: {
          ...item.headers,
          // The current sign-in, never a stored token: a replay after sign-out waits for the next sign-in (401 keeps the queue).
          Authorization: `Bearer ${token}`,
          // The gateway refuses the entry when these are not the token's own (apps/web/lib/mobile-gateway.mjs).
          'X-Medicuria-Entry-Author': item.by,
          ...(item.scope ? { 'X-Medicuria-Entry-Scope': item.scope } : {}),
          // Recovery audit: the original offline time (Batch 7/8).
          'X-OPES-Offline-Submitted-At': new Date(item.born_at).toISOString(),
        },
        body: item.body === undefined ? undefined : JSON.stringify(item.body),
        signal: stop.signal,
      });
      const text = await res.text();
      if (res.ok) {
        await remove(item.cid);
      } else if (res.status === 401) {
        break; // signed out or token moved on: keep everything
      } else if (res.status >= 400 && res.status < 500 && ![408, 425, 429].includes(res.status)) {
        // Refused: it stays on the phone, with the reason, and the entries behind it go on.
        await block(item.cid, refusedReason(res.status, text));
      } else {
        break; // 500s: server trouble, keep for next time
      }
    } catch {
      await change((all) => all.map((i) => (i.cid === item.cid ? { ...i, tries: i.tries + 1 } : i)));
      break; // still offline, or no answer in time: the same entry goes again with the same key
    } finally { clearTimeout(limit); }
  }
}

function readToken(): Promise<string | null> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('./client').getToken as () => Promise<string | null>)();
}

/** What a person is told when they sign out and something of theirs has not reached the hospital. Null when nothing is left. */
export function signOutWords(entries: number, scans: number, fr: boolean, notKept = 0): string | null {
  const said: string[] = [];
  if (entries > 0) {
    said.push(fr
      ? (entries === 1 ? 'Une saisie n’a pas encore atteint l’hôpital. Elle reste gardée sur ce téléphone, cachée aux autres.' : `${entries} saisies n’ont pas encore atteint l’hôpital. Elles restent gardées sur ce téléphone, cachées aux autres.`)
        + ' Reconnectez-vous sur ce téléphone pour l’envoi. Ne ressaisissez rien.'
      : (entries === 1 ? 'One entry has not reached the hospital yet. It is kept on this phone, hidden from others.' : `${entries} entries have not reached the hospital yet. They are kept on this phone, hidden from others.`)
        + ' Sign in again on this phone to send. Do not enter anything twice.');
  }
  if (scans > 0) said.push(fr ? 'Un pointage à l’entrée n’a pas été confirmé et n’est plus gardé. Vérifiez votre présence, puis scannez de nouveau si besoin.' : 'A gate scan was not confirmed and is no longer kept. Check your attendance, then scan again if needed.');
  if (notKept > 0) said.push(fr ? 'Une action n’a pas été confirmée et n’a pas pu être gardée. Vérifiez le dossier avant de la refaire.' : 'An action was not confirmed and could not be kept. Check the record before doing it again.');
  return said.length ? said.join('\n\n') : null;
}

function baseUrl(): string {
  // API_URL lives in ../api/client; importing it would create a cycle with
  // the token helper — read the same public constant via a direct import.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('./client').API_URL as string;
}

setFlushTrigger(flush);

/** Waiting entries go out by themselves: every half minute while the app is open, when it comes to the front, and when the connection returns. */
const sendWaiting = () => { void countWaiting().then((n) => (n.pending > 0 ? flush(false) : undefined)).catch(() => undefined); };
setInterval(sendWaiting, RETRY_MS);
AppState.addEventListener('change', (state) => { if (state === 'active') sendWaiting(); });
if (Platform.OS === 'web') (globalThis as { addEventListener?: (type: string, fn: () => void) => void }).addEventListener?.('online', sendWaiting);
