// M38 mobile (React Native / Expo) device runtime. Platform-neutral: every native capability is INJECTED, so the same code runs in the Node test-suite
// and in the apps. Nothing here authenticates anyone: the session, the enrolled device id and the request credentials come from the P03 identity seam
// (MobileIdentitySeam). With no seam, no session, no device id, no secure storage or no working AES-GCM, the runtime fails CLOSED: it never syncs,
// never creates commands, and anything already stored stays sealed.
//  - BackendStore: a crash-atomic Store over any async key/value backend (AsyncStorage-like), using a write-ahead journal that is replayed on open.
//  - SecureKeyVault: the AES-256 data key lives ONLY in the OS secure storage (Keychain / Keystore) and is imported as a non-extractable CryptoKey.
//  - MobileOfflineDevice: lifecycle (unlock / lock / logout / session expiry / revocation wipe), offline command creation through the SDK admission gate,
//    and a view model for the status indicator and the queue screen.
import { ContractCache } from "./admission.ts";
import type { ContractView, HeadView } from "./admission.ts";
import { EncryptedStore, KeyManager } from "./crypto.ts";
import type { KeyVault } from "./crypto.ts";
import { Diagnostics } from "./diagnostics.ts";
import { LeaderElector } from "./leader.ts";
import { applyLockPolicy, DEFAULT_DEVICE_POLICY } from "./policy.ts";
import { DurableQueue } from "./queue.ts";
import type { EnqueueInput } from "./queue.ts";
import { DEFAULT_SCHEDULER, SyncScheduler } from "./scheduler.ts";
import type { SchedulerConfig, Timers } from "./scheduler.ts";
import type { Store, Tx } from "./store.ts";
import { SyncEngine } from "./sync.ts";
import type { SyncReport } from "./sync.ts";
import { Transport } from "./transport.ts";
import type { FetchLike } from "./transport.ts";
import type { DeviceBinding, QueueEntry, Session } from "./types.ts";
import { verifyBinding } from "./binding.ts";

// ---------------------------------------------------------------- storage

/** The subset of AsyncStorage the runtime needs. Values are strings. */
export interface KeyValueBackend {
 getItem(key: string): Promise<string | null>;
 setItem(key: string, value: string): Promise<void>;
 removeItem(key: string): Promise<void>;
 getAllKeys(): Promise<readonly string[]>;
}
/** The subset of expo-secure-store the runtime needs (Keychain / Keystore backed). */
export interface SecureStorage {
 get(key: string): Promise<string | null>;
 set(key: string, value: string): Promise<void>;
 delete(key: string): Promise<void>;
}

const NS = "synq.m38.";
const JOURNAL = NS + "~journal";
type Journal = { set: Record<string, string>; del: string[] };

/**
 * Crash-atomic transactions on a backend that only guarantees single-key writes. A transaction runs on a staged copy; on commit the whole diff is first
 * written as ONE journal item (atomic), then applied key by key, then the journal is removed. An interrupted commit is finished (replayed) the next time
 * the store is opened, so a process kill never exposes half a transaction. A failure while applying poisons the in-memory view, which is reloaded
 * (and the journal replayed) before the next operation.
 */
export class BackendStore implements Store {
 private backend: KeyValueBackend;
 private cache: Map<string, string> | null = null;
 private chain: Promise<unknown> = Promise.resolve();
 constructor(backend: KeyValueBackend) { this.backend = backend; }

 private async load(): Promise<Map<string, string>> {
  if (this.cache) return this.cache;
  const raw = await this.backend.getItem(JOURNAL);
  if (raw !== null) {
   let j: Journal | null = null;
   try { j = JSON.parse(raw) as Journal; } catch { j = null; }
   if (j && typeof j === "object" && j.set && Array.isArray(j.del)) {
    for (const [k, v] of Object.entries(j.set)) await this.backend.setItem(NS + k, v);
    for (const k of j.del) await this.backend.removeItem(NS + k);
   }
   await this.backend.removeItem(JOURNAL);                       // a corrupt journal was never fully written, so nothing was applied: discard it
  }
  const m = new Map<string, string>();
  for (const k of await this.backend.getAllKeys()) {
   if (!k.startsWith(NS) || k === JOURNAL) continue;
   const v = await this.backend.getItem(k);
   if (v !== null) m.set(k.slice(NS.length), v);
  }
  this.cache = m;
  return m;
 }
 private serial<T>(run: () => Promise<T>): Promise<T> {
  const next = this.chain.then(run, run);
  this.chain = next.catch(() => undefined);
  return next;
 }
 async get(key: string) { return this.serial(async () => (await this.load()).get(key)); }
 async keys(prefix: string) { return this.serial(async () => [...(await this.load()).keys()].filter(k => k.startsWith(prefix)).sort()); }
 async put(key: string, value: string) { await this.transaction(async tx => tx.put(key, value)); }
 async delete(key: string) { await this.transaction(async tx => tx.delete(key)); }
 async clear() {
  await this.serial(async () => {
   this.cache = null;
   for (const k of await this.backend.getAllKeys()) if (k.startsWith(NS)) await this.backend.removeItem(k);
   this.cache = new Map();
  });
 }
 transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return this.serial(async () => {
   const base = await this.load();
   const staged = new Map(base);
   const tx: Tx = {
    async get(k) { return staged.get(k); },
    async put(k, v) { staged.set(k, v); },
    async delete(k) { staged.delete(k); },
    async keys(p) { return [...staged.keys()].filter(k => k.startsWith(p)).sort(); }
   };
   const out = await fn(tx);                                      // if fn throws nothing was written
   const j: Journal = { set: {}, del: [] };
   for (const [k, v] of staged) if (base.get(k) !== v) j.set[k] = v;
   for (const k of base.keys()) if (!staged.has(k)) j.del.push(k);
   if (Object.keys(j.set).length === 0 && j.del.length === 0) return out;
   try {
    await this.backend.setItem(JOURNAL, JSON.stringify(j));     // commit point
    for (const [k, v] of Object.entries(j.set)) await this.backend.setItem(NS + k, v);
    for (const k of j.del) await this.backend.removeItem(NS + k);
    await this.backend.removeItem(JOURNAL);
   } catch (e) {
    this.cache = null;                                             // reload from the backend (replaying the journal if it was written) before the next use
    throw e;
   }
   this.cache = staged;
   return out;
  });
 }
}

// ---------------------------------------------------------------- key custody

const b64 = (u: Uint8Array) => { let s = ""; for (const b of u) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const KEY_SLOT = "data_key_v1";

/** AES-256-GCM data key kept in the OS secure storage. The in-memory CryptoKey handed to the SDK is non-extractable. */
export class SecureKeyVault implements KeyVault {
 private secure: SecureStorage;
 private subtle: SubtleCrypto;
 constructor(secure: SecureStorage, subtle: SubtleCrypto) { this.secure = secure; this.subtle = subtle; }
 private imp(raw: Uint8Array) { return this.subtle.importKey("raw", raw as Uint8Array<ArrayBuffer>, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]); }
 async load(): Promise<CryptoKey | null> {
  const v = await this.secure.get(KEY_SLOT);
  if (v === null) return null;
  const raw = unb64(v);
  if (raw.length !== 32) throw new Error("key_corrupt");
  return this.imp(raw);
 }
 async create(): Promise<CryptoKey> {
  const gen = await this.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const raw = new Uint8Array(await this.subtle.exportKey("raw", gen));
  await this.secure.set(KEY_SLOT, b64(raw));
  raw.fill(0);
  return this.imp(unb64((await this.secure.get(KEY_SLOT)) ?? ""));      // read back: if secure storage did not persist the key, fail now rather than seal data nobody can open
 }
 async save(_k: CryptoKey): Promise<void> { throw new Error("secure_vault_generates_its_own_key"); }
 async erase(): Promise<void> { await this.secure.delete(KEY_SLOT); }
}

/** The runtime needs AES-GCM with additional data, SHA-256, random bytes and UUIDs. Anything less => the store is not opened. */
export async function cryptoSelfTest(g: { crypto?: Crypto } = globalThis as { crypto?: Crypto }): Promise<{ ok: true } | { ok: false; code: string }> {
 try {
  const c = g.crypto;
  if (!c?.subtle || typeof c.getRandomValues !== "function" || typeof c.randomUUID !== "function") return { ok: false, code: "crypto_unavailable" };
  const k = await c.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const iv = c.getRandomValues(new Uint8Array(12)), aad = new Uint8Array([1, 2, 3]), pt = new Uint8Array([9, 8, 7]);
  const ct = await c.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, k, pt);
  const back = new Uint8Array(await c.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, k, ct));
  if (back.length !== 3 || back[0] !== 9 || back[2] !== 7) return { ok: false, code: "crypto_unavailable" };
  let rejected = false;
  try { await c.subtle.decrypt({ name: "AES-GCM", iv, additionalData: new Uint8Array([4]) }, k, ct); } catch { rejected = true; }
  if (!rejected) return { ok: false, code: "crypto_unavailable" };      // the AAD binding must be enforced, otherwise slots could be swapped
  const d = await c.subtle.digest("SHA-256", pt);
  return d.byteLength === 32 ? { ok: true } : { ok: false, code: "crypto_unavailable" };
 } catch { return { ok: false, code: "crypto_unavailable" }; }
}

// ---------------------------------------------------------------- identity seam (P03; NOT implemented here)

/**
 * What the P03 identity layer must supply. This package does not sign anyone in and never mints, stores or refreshes a credential: it asks the seam.
 * Every method may return null, and null always means "do not sync, do not create commands".
 */
export interface MobileIdentitySeam {
 /** Server-verified session snapshot (userId, scope = cell/facility, expiry epoch ms). null = signed out / expired / not integrated. */
 session(): Session | null;
 /** The server-enrolled M38 device id bound to this session's user (from P03/M38 enrollment). null = not enrolled. */
 deviceId(): string | null;
 /** Request headers carrying the device/session token, e.g. { Authorization: "Bearer ..." }. The token is never copied into storage by this package. */
 authHeaders(): Record<string, string> | null;
 /** Absolute https URL of the M38 API (or its proxy), without trailing slash. */
 apiBase(): string | null;
}
/** Default: nothing integrated. Everything stays locked. */
export const NO_IDENTITY: MobileIdentitySeam = { session: () => null, deviceId: () => null, authHeaders: () => null, apiBase: () => null };

export function secureBase(url: string | null): string | null {
 if (!url) return null;
 try {
  const u = new URL(url);
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;       // cleartext only to a local development host
  if (u.username || u.password || u.search || u.hash) return null;
  return u.origin + u.pathname.replace(/\/+$/, "");
 } catch { return null; }
}

// ---------------------------------------------------------------- view model

export type Indicator = "NO_IDENTITY" | "UNAVAILABLE" | "LOCKED" | "READY" | "SYNCING" | "OFFLINE" | "RETRY_LATER" | "SUSPENDED" | "WIPED";
export type QueueRow = { seq: number; operationType: string; recordType: string; recordTag: string; idempotencyRef: string; state: string; code: string | null; attempts: number; createdLocalAt: string; expiresAt: string };
export type OfflineView = {
 indicator: Indicator; reason: string | null; unlocked: boolean;
 counts: { queued: number; submitted: number; pendingDomain: number; applied: number; duplicate: number; conflicted: number; denied: number; expired: number } | null;
 lastSyncAt: number | null; referenceAt: number | null; rows: QueueRow[]; operations: { operationType: string; recordType: string; maxQueueAgeMinutes: number }[];
};
const emptyView = (indicator: Indicator, reason: string | null): OfflineView => ({ indicator, reason, unlocked: false, counts: null, lastSyncAt: null, referenceAt: null, rows: [], operations: [] });
export const toRow = (e: QueueEntry): QueueRow => ({ seq: e.seq, operationType: e.operationType, recordType: e.recordType, recordTag: e.recordKeyHash, idempotencyRef: e.commandId.slice(-8),
 state: e.state, code: e.code, attempts: e.attempts, createdLocalAt: e.createdLocalAt, expiresAt: e.expiresAt });

// ---------------------------------------------------------------- the device runtime

export type MobileConfig = {
 identity: MobileIdentitySeam | null; kv: KeyValueBackend | null; secure: SecureStorage | null; fetch: FetchLike | null;
 timers: Timers; clock?: () => number; rng?: () => number; online?: () => boolean; onLog?: (line: string) => void;
 /** How long persisted contracts/heads may admit commands while the device cannot reach the server. Configuration, not a clinical value. */
 referenceMaxAgeMs?: number; scheduler?: SchedulerConfig; cryptoCheck?: () => Promise<{ ok: true } | { ok: false; code: string }>;
 subtle?: SubtleCrypto;
};
export const DEFAULT_REFERENCE_MAX_AGE_MS = 12 * 3600_000;
const BINDING_SLOT = "binding_v1", WIPE_SLOT = "wipe_pending_v1";
const REF_SLOT = "ref/cache", LAST_SYNC = "app/last_sync";
type Built = { plain: Store; km: KeyManager; enc: EncryptedStore; queue: DurableQueue; cache: ContractCache; diag: Diagnostics };

export class MobileOfflineDevice {
 private c: MobileConfig;
 private built: Built | null = null;
 private engine: SyncEngine | null = null;
 private scheduler: SyncScheduler | null = null;
 private binding: DeviceBinding | null = null;
 private last: SyncReport | null = null;
 private listeners = new Set<() => void>();
 private failure: string | null = null;
 private busy = false;
 private refAt: number | null = null;
 constructor(c: MobileConfig) { this.c = c; }

 private now() { return (this.c.clock ?? Date.now)(); }
 subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
 private emit() { for (const l of [...this.listeners]) { try { l(); } catch { /* a listener must not break the runtime */ } } }
 private secureStore(): SecureStorage { if (!this.c.secure) throw new Error("secure_storage_unavailable"); return this.c.secure; }

 /** Storage objects. Opening them is passive: it neither reads the data key nor decrypts anything. */
 private async build(): Promise<Built | { code: string }> {
  if (this.built) return this.built;
  if (!this.c.kv || !this.c.secure) return { code: "storage_unavailable" };
  const chk = await (this.c.cryptoCheck ?? (() => cryptoSelfTest()))();
  if (!chk.ok) return { code: chk.code };
  const subtle = this.c.subtle ?? globalThis.crypto.subtle;
  const plain = new BackendStore(this.c.kv);
  const km = new KeyManager(new SecureKeyVault(this.c.secure, subtle), subtle);
  const enc = new EncryptedStore(plain, km);
  this.built = { plain, km, enc, queue: new DurableQueue(enc, () => this.now()), cache: new ContractCache(), diag: new Diagnostics(this.c.onLog) };
  return this.built;
 }

 /** Cold start / identity change. Completes any interrupted erase first, then reports the state. Never unlocks the key. */
 async init(): Promise<OfflineView> {
  const b = await this.build();
  if ("code" in b) { this.failure = b.code; this.emit(); return this.view(); }
  this.failure = null;
  try {
   if ((await this.secureStore().get(WIPE_SLOT)) !== null || (await b.plain.get("sync/suspended")) === "device_revoked") await this.finishErase(b);
  } catch { this.failure = "erase_incomplete"; }
  this.emit();
  return this.view();
 }

 private identity(): MobileIdentitySeam { return this.c.identity ?? NO_IDENTITY; }
 private validSession(): Session | null {
  const s = this.identity().session();
  return s && s.expiresAt > this.now() && typeof s.userId === "string" && typeof s.scope === "string" ? s : null;
 }
 private transport(): Transport | null {
  const base = secureBase(this.identity().apiBase());
  if (!base || !this.c.fetch) return null;
  const f = this.c.fetch, id = this.identity();
  const wrapped: FetchLike = async (url, init) => {
   const h = id.authHeaders();
   if (!h) return { ok: false, status: 401, json: async () => ({ error: "no_credentials" }) };         // no token => behave as an expired session (suspend and lock)
   return f(url, { ...init, headers: { ...init.headers, ...h } });
  };
  return new Transport({ fetch: wrapped, basePath: base, csrf: () => "", timeoutMs: 20_000 });
 }

 /** Verified-sign-in unlock: opens the data key, verifies (or reuses) the server binding, loads reference data, starts the scheduler. Fails closed. */
 async unlock(): Promise<{ ok: true } | { ok: false; code: string }> {
  if (this.busy) return { ok: false, code: "busy" };
  this.busy = true;
  try {
   const b = await this.build();
   if ("code" in b) { this.failure = b.code; return { ok: false, code: b.code }; }
   if ((await this.secureStore().get(WIPE_SLOT)) !== null) return { ok: false, code: "erase_pending" };
   if ((await b.plain.get("sync/suspended")) === "device_revoked") return { ok: false, code: "device_revoked" };
   const sess = this.validSession(), deviceId = this.identity().deviceId();
   if (!sess) return { ok: false, code: "no_session" };
   if (!deviceId) return { ok: false, code: "device_not_enrolled" };
   const tr = this.transport();
   let binding: DeviceBinding | null = null;
   const saved = await this.secureStore().get(BINDING_SLOT);
   if (saved) { try { const x = JSON.parse(saved) as DeviceBinding; if (x.deviceId === deviceId && x.userId === sess.userId && x.scope === sess.scope) binding = x; } catch { /* re-verify */ } }
   if (!binding) {
    if (!tr) return { ok: false, code: "api_unavailable" };
    const v = await verifyBinding(tr, deviceId, sess, this.now());               // the binding is a SERVER fact; a different user/scope never reuses this queue
    if (!v.ok) return { ok: false, code: v.code };
    binding = v.binding;
    await this.secureStore().set(BINDING_SLOT, JSON.stringify(binding));
   }
   if (this.binding && (this.binding.userId !== binding.userId || this.binding.scope !== binding.scope || this.binding.deviceId !== binding.deviceId)) { this.stopScheduler(); this.engine = null; }
   this.binding = binding;
   if (!this.engine) {
    if (!tr) return { ok: false, code: "api_unavailable" };
    const sink = b.diag;
    this.engine = new SyncEngine({ store: b.enc, plain: b.plain, km: b.km, queue: b.queue, transport: tr, cache: b.cache, binding, session: () => this.validSession(),
     clock: () => this.now(), rng: this.c.rng ?? Math.random, diag: sink, leader: new LeaderElector(b.plain, () => this.now(), globalThis.crypto.randomUUID()), online: this.c.online });
   }
   try { await this.engine.resume(); }
   catch (e) { return { ok: false, code: (e as Error).message === "device_revoked" ? "device_revoked" : "session_not_valid" }; }
   this.failure = null;
   await this.loadReference(b);
   this.startScheduler();
   return { ok: true };
  } catch (e) {
   const code = (e as Error).message;
   return { ok: false, code: /^[a-z][a-z0-9_]{2,40}$/.test(code) ? code : "unlock_failed" };
  } finally { this.busy = false; this.emit(); }
 }

 private startScheduler() {
  if (!this.engine) return;
  if (!this.scheduler) {
   const engine = this.engine;
   const facade = { drain: async () => { const rep = await engine.drain(); await this.record(rep); return rep; } } as unknown as SyncEngine;     // every scheduled drain passes through record()
   this.scheduler = new SyncScheduler(facade, this.c.timers, this.c.scheduler ?? DEFAULT_SCHEDULER, null);
  }
  this.scheduler.start();
 }
 private stopScheduler() { this.scheduler?.stop(); this.scheduler = null; }

 /** Fetches contracts + heads online and persists them sealed; offline, falls back to the persisted copy while it is fresh enough. */
 private async loadReference(b: Built): Promise<void> {
  if (this.engine && (await this.engine.refreshReference())) {
   const stamp = this.now(); this.refAt = stamp;
   await b.enc.put(REF_SLOT, JSON.stringify({ at: stamp, contracts: b.cache.contracts(), heads: b.cache.headList() }));
   return;
  }
  try {
   const raw = await b.enc.get(REF_SLOT);
   if (!raw) return;
   const r = JSON.parse(raw) as { at: number; contracts: ContractView[]; heads: HeadView[] };
   if (typeof r.at === "number" && this.now() - r.at <= (this.c.referenceMaxAgeMs ?? DEFAULT_REFERENCE_MAX_AGE_MS) && r.at <= this.now()) {
    b.cache.loadContracts(r.contracts); b.cache.loadHeads(r.heads); this.refAt = r.at;
   }
  } catch { /* unreadable reference data => stay at "contracts_not_loaded": nothing can be created */ }
 }

 /** Manual "Sync now" and the foreground/online hook. Returns the report; revocation wipes, expiry locks. */
 async syncNow(): Promise<SyncReport | null> {
  if (!this.engine || !this.built || !this.built.km.unlocked) return null;
  const rep = await this.engine.drain();
  await this.record(rep);
  return rep;
 }
 /** Applies the consequences of a sync report: remember it, stamp the last successful contact, complete a revocation wipe, stop on suspension. */
 private async record(rep: SyncReport) {
  this.last = rep;
  const b = this.built;
  if (b && (rep.status === "PROGRESS" || rep.status === "IDLE") && b.km.unlocked) { try { await b.enc.put(LAST_SYNC, String(this.now())); } catch { /* indicator only */ } }
  if (b && rep.status === "WIPED") await this.finishErase(b);
  else if (rep.status === "SUSPENDED") this.scheduler?.stop();
  this.emit();
 }
 /** Call when the app returns to the foreground or connectivity returns. */
 nudge() { if (this.scheduler) this.scheduler.nudge(); else void this.syncNow(); }

 /** Call whenever the P03 seam signals a change (sign-out, expiry, other user). A session that is no longer valid for the bound device locks the store. */
 async identityChanged(): Promise<void> {
  const s = this.validSession();
  if (!this.built) return;
  if (!s || !this.binding || s.userId !== this.binding.userId || s.scope !== this.binding.scope || this.identity().deviceId() !== this.binding.deviceId) await this.lock("session_ended");
  this.emit();
 }

 /** Logout / session expiry / background policy: drop the in-memory key and stop syncing. Queued data stays sealed. */
 async lock(reason = "locked"): Promise<void> {
  this.stopScheduler();
  if (this.built) { await applyLockPolicy(this.built.km, this.built.plain, DEFAULT_DEVICE_POLICY.onLogout); this.built.cache.loadContracts([]); }
  this.engine = null;
  this.failure = reason;
  this.emit();
 }

 /**
  * Crypto-shred + erase. The single entry point for revocation (server reports REVOKED / unknown device) and for any erase request the server reports.
  * A marker in secure storage is written FIRST so an interrupted erase is completed on the next start.
  */
 async eraseDevice(reason: string): Promise<void> {
  const b = await this.build();
  if ("code" in b) throw new Error(b.code);
  await this.secureStore().set(WIPE_SLOT, reason);
  await this.finishErase(b, reason);
 }
 private async finishErase(b: Built, reason = "device_revoked") {
  this.stopScheduler();
  await applyLockPolicy(b.km, b.plain, "WIPE");                     // destroys the data key (crypto-shred) and clears the store; idempotent
  await b.plain.put("sync/suspended", reason === "erase_requested" ? "erase_requested" : "device_revoked");       // survives restart: the device stays dead until re-enrolled
  await this.secureStore().delete(BINDING_SLOT);
  await this.secureStore().delete(WIPE_SLOT);
  b.cache.loadContracts([]);
  this.engine = null; this.binding = null; this.last = null;
  this.emit();
 }

 /** Safe offline command creation: SDK admission (session, binding, approved offline contract, no safety gate, epoch) then an atomic durable enqueue. */
 async createCommand(input: EnqueueInput): Promise<{ ok: true; entry: QueueRow } | { ok: false; code: string }> {
  if (!this.engine || !this.built) return { ok: false, code: this.identity().session() ? "store_locked" : "no_session" };
  const r = await this.engine.submit(input);
  if (!r.ok) return r;
  this.scheduler?.nudge();
  this.emit();
  return { ok: true, entry: toRow(r.entry) };
 }

 /** Current indicator + queue. Reading rows needs the unlocked key; locked => counts are unknown, never guessed. */
 async view(): Promise<OfflineView> {
  const b = this.built;
  if (!this.c.identity && !b) return emptyView(this.failure ? "UNAVAILABLE" : "NO_IDENTITY", this.failure ?? "identity_not_integrated");
  if (!b) return emptyView("UNAVAILABLE", this.failure ?? "storage_unavailable");
  const sus = (await b.plain.get("sync/suspended")) ?? null;                // plain on purpose: a reason code is readable while locked
  if (sus === "device_revoked" || sus === "erase_requested") return emptyView("WIPED", sus);
  if (sus && !b.km.unlocked) return emptyView("SUSPENDED", sus);
  if (!this.validSession() && !b.km.unlocked) return emptyView(this.identity().session() ? "SUSPENDED" : "NO_IDENTITY", this.identity().session() ? "session_expired" : "no_session");
  if (!b.km.unlocked || !this.engine) return emptyView("LOCKED", this.failure);
  let entries: QueueEntry[] = [];
  try { entries = await b.queue.list(); } catch { return emptyView("SUSPENDED", "store_unreadable"); }
  const n = (s: string) => entries.filter(e => e.state === s).length;
  const counts = { queued: n("QUEUED"), submitted: n("SUBMITTED"), pendingDomain: n("PENDING_DOMAIN"), applied: n("APPLIED"), duplicate: n("DUPLICATE"), conflicted: n("CONFLICTED"), denied: n("DENIED"), expired: n("EXPIRED") };
  let lastSyncAt: number | null = null;
  try { const v = await b.enc.get(LAST_SYNC); lastSyncAt = v ? Number(v) : null; } catch { /* indicator only */ }
  let indicator: Indicator = "READY", reason: string | null = sus;
  const r = this.scheduler?.last ?? this.last;
  if (sus) indicator = "SUSPENDED";
  else if (r?.status === "OFFLINE" || (r?.status === "RETRY_LATER" && r.reason === "network")) { indicator = "OFFLINE"; reason = r.reason ?? null; }
  else if (r?.status === "RETRY_LATER") { indicator = "RETRY_LATER"; reason = r.reason ?? null; }
  else if (this.busy || counts.submitted > 0) indicator = "SYNCING";
  const ops = b.cache.contracts().filter(c => c.status === "APPROVED" && c.offlineAllowed && !c.requiresSafetyGate)
   .map(c => ({ operationType: c.operationType, recordType: c.recordType, maxQueueAgeMinutes: c.maxQueueAgeMinutes }));
  return { indicator, reason, unlocked: true, counts, lastSyncAt, referenceAt: this.refAt, rows: entries.map(toRow), operations: ops };
 }
}
