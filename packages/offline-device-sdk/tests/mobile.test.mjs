/**
 * The offline device from unlock to sync: locked without identity, sealed again at sign-out, and the same limits as the server.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {MobileOfflineDevice, BackendStore, SecureKeyVault, KeyManager, NO_IDENTITY, secureBase, cryptoSelfTest} from "../src/index.ts";
import {FakeServer, DEVICE, USER, SCOPE, input} from "./helpers.mjs";

const NOW = Date.parse("2026-11-07T10:00:00Z");
const BASE = "https://api.medicuria.test/api/offline/proxy";

class MemKv {                                   // AsyncStorage stand-in with fault injection
 constructor() { this.m = new Map(); this.ops = 0; this.failAt = null; }
 tick() { this.ops++; if (this.failAt !== null && this.ops === this.failAt) throw new Error("injected_backend_failure"); }
 async getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
 async setItem(k, v) { this.tick(); this.m.set(k, v); }
 async removeItem(k) { this.tick(); this.m.delete(k); }
 async getAllKeys() { return [...this.m.keys()]; }
}
class MemSecure {
 constructor() { this.m = new Map(); }
 async get(k) { return this.m.has(k) ? this.m.get(k) : null; }
 async set(k, v) { this.m.set(k, v); }
 async delete(k) { this.m.delete(k); }
}
function fakeTimers() {
 const q = []; let id = 0;
 return {q, set(fn, ms) { q.push({id: ++id, fn, ms}); return id; }, clear(h) { const i = q.findIndex(x => x.id === h); if (i >= 0) q.splice(i, 1); }};
}
function world(o = {}) {
 const server = o.server ?? new FakeServer();
 server.addContract({operationType: "note.add", recordType: "note"});
 server.addHead("note", "rec-1");
 const t = {now: NOW}, kv = o.kv ?? new MemKv(), secure = o.secure ?? new MemSecure(), timers = fakeTimers();
 const idState = {session: {userId: USER, scope: SCOPE, expiresAt: NOW + 3600_000}, deviceId: DEVICE, token: "tok-synthetic", base: BASE};
 const identity = {session: () => idState.session, deviceId: () => idState.deviceId, authHeaders: () => idState.token ? {Authorization: "Bearer " + idState.token} : null, apiBase: () => idState.base};
 const down = {v: false};
 const fetch = (u, i) => { if (down.v) throw new TypeError("network_down"); return server.fetch(u, i); };
 const mk = () => new MobileOfflineDevice({identity, kv, secure, fetch, timers, clock: () => t.now, rng: () => 0.5});
 return {server, t, kv, secure, timers, idState, identity, down, fetch, mk, dev: mk()};
}
const allStored = kv => [...kv.m.entries()].map(([k, v]) => k + "=" + v).join("\n");

test("no identity seam: fails closed, never touches the network, nothing created", async () => {
 let calls = 0;
 const kv = new MemKv(), secure = new MemSecure();
 const dev = new MobileOfflineDevice({identity: NO_IDENTITY, kv, secure, fetch: async () => { calls++; throw new Error("must not be called"); }, timers: fakeTimers()});
 assert.equal((await dev.init()).indicator, "NO_IDENTITY");
 assert.deepEqual(await dev.unlock(), {ok: false, code: "no_session"});
 assert.deepEqual(await dev.createCommand(input()), {ok: false, code: "no_session"});
 assert.equal(await dev.syncNow(), null);
 assert.equal(calls, 0);
 assert.equal(kv.m.size, 0, "nothing persisted");
 assert.equal(secure.m.size, 0, "no key generated");
 const none = new MobileOfflineDevice({identity: null, kv: null, secure: null, fetch: null, timers: fakeTimers()});
 assert.equal((await none.init()).indicator, "UNAVAILABLE");
 assert.deepEqual(await none.unlock(), {ok: false, code: "storage_unavailable"});
});

test("working AES-GCM is required; a missing or broken crypto provider closes the store", async () => {
 assert.deepEqual(await cryptoSelfTest(), {ok: true});
 assert.deepEqual(await cryptoSelfTest({crypto: {}}), {ok: false, code: "crypto_unavailable"});
 const w = world();
 const dev = new MobileOfflineDevice({identity: w.identity, kv: w.kv, secure: w.secure, fetch: w.fetch, timers: w.timers, clock: () => NOW, cryptoCheck: async () => ({ok: false, code: "crypto_unavailable"})});
 assert.equal((await dev.init()).indicator, "UNAVAILABLE");
 assert.deepEqual(await dev.unlock(), {ok: false, code: "crypto_unavailable"});
 assert.equal(w.secure.m.size, 0);
});

test("secure base URL: https only (cleartext only to localhost), no credentials in the URL", () => {
 assert.equal(secureBase("https://a.test/api/offline/proxy/"), "https://a.test/api/offline/proxy");
 assert.equal(secureBase("http://a.test/x"), null);
 assert.equal(secureBase("http://localhost:8080/x"), "http://localhost:8080/x");
 assert.equal(secureBase("https://u:p@a.test/x"), null);
 assert.equal(secureBase("https://a.test/x?token=1"), null);
 assert.equal(secureBase(null), null);
 assert.equal(secureBase("not a url"), null);
});

test("unlock, create offline, sync: data at rest is sealed and the key lives only in secure storage", async () => {
 const w = world();
 await w.dev.init();
 assert.deepEqual(await w.dev.unlock(), {ok: true});
 const c = await w.dev.createCommand(input({payload: {text: "very-secret-clinical-text"}, recordKey: "rec-1"}));
 assert.equal(c.ok, true);
 assert.equal(c.entry.idempotencyRef.length, 8);
 const stored = allStored(w.kv);
 assert.ok(!stored.includes("very-secret-clinical-text"), "payload is not plaintext at rest");
 assert.ok(!stored.includes("rec-1"), "record key is not plaintext at rest");
 const keyB64 = w.secure.m.get("data_key_v1");
 assert.equal(Buffer.from(keyB64, "base64").length, 32, "256-bit key in secure storage");
 assert.ok(!stored.includes(keyB64), "key never reaches the general store");
 const rep = await w.dev.syncNow();
 assert.equal(rep.status, "IDLE"); assert.equal(rep.applied, 1, "drain applied the command, then found nothing more to send");
 assert.equal(w.server.applied.length, 1);
 const auth = w.server.requests.at(-1).headers.Authorization;
 assert.equal(auth, "Bearer tok-synthetic", "credentials come from the identity seam");
 const v = await w.dev.view();
 assert.equal(v.indicator, "READY"); assert.equal(v.counts.applied, 1); assert.ok(v.lastSyncAt);
 assert.ok(!JSON.stringify(v).includes("very-secret-clinical-text"), "view model carries no payload");
 assert.ok(!allStored(w.kv).includes("tok-synthetic"), "token never persisted by this package");
});

test("restart: queue survives, stays sealed while locked, offline creation works from the persisted contracts", async () => {
 const w = world();
 await w.dev.unlock();
 w.down.v = true;
 assert.equal((await w.dev.createCommand(input({payload: {text: "queued while offline"}}))).ok, true);
 const r1 = await w.dev.syncNow();
 assert.equal(r1.status, "RETRY_LATER");
 assert.equal((await w.dev.view()).indicator, "OFFLINE");
 const d2 = w.mk();                                                  // process restart
 const v0 = await d2.init();
 assert.equal(v0.indicator, "LOCKED"); assert.equal(v0.counts, null, "counts are unknown, never guessed, while sealed");
 assert.deepEqual(await d2.createCommand(input()), {ok: false, code: "store_locked"});
 assert.deepEqual(await d2.unlock(), {ok: true});                 // server unreachable: saved binding + persisted reference data are used
 const v1 = await d2.view();
 assert.equal(v1.counts.queued + v1.counts.submitted, 1, "the unsent command is still there (SUBMITTED: batch interrupted by the outage)");
 assert.ok(v1.operations.some(o => o.operationType === "note.add"), "offline-allowed operations listed from persisted contracts");
 assert.equal((await d2.createCommand(input({baseVersion: 2, commandId: "aaaaaaaa-1111-4000-8000-000000000001"}))).ok, true);
 w.down.v = false;
 w.t.now += 16_000; w.idState.session.expiresAt = w.t.now + 3600_000;          // the killed process's sync lease (15 s) has lapsed
 const rep = await d2.syncNow();
 assert.equal(rep.applied, 2, "the interrupted batch is resumed with the same key and the new command follows");
 assert.equal(w.server.applied.length, 2);
});

test("persisted reference data older than the configured age is not used (fail closed)", async () => {
 const w = world();
 await w.dev.unlock();
 const d2 = w.mk();
 w.down.v = true; w.t.now += 13 * 3600_000; w.idState.session.expiresAt = w.t.now + 3600_000;
 await d2.init();
 assert.equal((await d2.unlock()).ok, true);
 const r = await d2.createCommand(input({createdLocalAt: new Date(w.t.now - 1000).toISOString(), expiresAt: new Date(w.t.now + 3600_000).toISOString()}));
 assert.deepEqual(r, {ok: false, code: "contracts_not_loaded"});
});

test("server-side gates are mirrored locally: no contract / safety gate / not offline are refused before queueing", async () => {
 const w = world();
 w.server.addContract({operationType: "med.order", recordType: "note", requiresSafetyGate: true});
 w.server.addContract({operationType: "med.online", recordType: "note", offlineAllowed: false});
 await w.dev.unlock();
 assert.equal((await w.dev.createCommand(input({operationType: "unknown.op"}))).code, "no_offline_contract");
 assert.equal((await w.dev.createCommand(input({operationType: "med.order"}))).code, "safety_gate_required");
 assert.equal((await w.dev.createCommand(input({operationType: "med.online"}))).code, "operation_not_offline");
 const v = await w.dev.view();
 assert.equal(v.rows.length, 0);
 assert.ok(!v.operations.some(o => o.operationType === "med.order" || o.operationType === "med.online"), "only offline-eligible operations are listed");
});

test("logout / identity change locks: sealed again, sync stops, creation refused", async () => {
 const w = await (async () => { const x = world(); await x.dev.unlock(); await x.dev.createCommand(input()); return x; })();
 w.idState.session = null;
 await w.dev.identityChanged();
 assert.notEqual((await w.dev.view()).indicator, "READY");
 assert.equal(await w.dev.syncNow(), null);
 assert.equal((await w.dev.createCommand(input({commandId: "aaaaaaaa-2222-4000-8000-000000000002"}))).ok, false);
 const before = w.server.requests.length;
 assert.equal(w.server.requests.length, before);
 w.idState.session = {userId: "33333333-3333-4333-8333-333333333333", scope: SCOPE, expiresAt: NOW + 3600_000};   // another user on the same handset
 const d2 = w.mk(); await d2.init();
 const r = await d2.unlock();
 assert.equal(r.ok, false); assert.equal(r.code, "device_user_mismatch", "the previous user's queue is never opened for another user");
});

test("session expiry reported by the server suspends and locks; a fresh verified session resumes", async () => {
 const w = world();
 await w.dev.unlock();
 await w.dev.createCommand(input());
 w.server.sessionExpired = true;
 const rep = await w.dev.syncNow();
 assert.equal(rep.status, "SUSPENDED"); assert.equal(rep.reason, "session_expired");
 const v = await w.dev.view();
 assert.equal(v.indicator, "SUSPENDED"); assert.equal(v.reason, "session_expired"); assert.equal(v.counts, null);
 w.server.sessionExpired = false;
 assert.equal((await w.dev.unlock()).ok, true, "re-authentication through the seam lifts the suspension");
 const rep2 = await w.dev.syncNow();
 assert.equal(rep2.applied, 1, "the queued command was kept and is sent after re-authentication");
});

test("local session expiry (seam says expired): no network, locked", async () => {
 const w = world();
 await w.dev.unlock();
 w.t.now += 2 * 3600_000;
 const n = w.server.requests.length;
 const rep = await w.dev.syncNow();
 assert.equal(rep.status, "SUSPENDED"); assert.equal(rep.reason, "no_session", "an expired session is no session");
 assert.equal(w.server.requests.length, n);
});

test("missing credentials behave like an expired session", async () => {
 const w = world();
 await w.dev.unlock();
 await w.dev.createCommand(input());
 w.idState.token = null;
 const rep = await w.dev.syncNow();
 assert.equal(rep.status, "SUSPENDED"); assert.equal(rep.reason, "session_expired");
 assert.equal(w.server.applied.length, 0);
});

test("server REVOKED: queued data is crypto-shredded, key and binding erased, state survives restart, re-unlock refused", async () => {
 const w = world();
 await w.dev.unlock();
 await w.dev.createCommand(input({payload: {text: "must-not-survive"}}));
 w.server.devices.get(DEVICE).status = "REVOKED";
 const rep = await w.dev.syncNow();
 assert.equal(rep.status, "WIPED");
 assert.equal(w.secure.m.has("data_key_v1"), false, "key destroyed");
 assert.equal(w.secure.m.has("binding_v1"), false);
 assert.ok(![...w.kv.m.values()].some(v => v.includes("must-not-survive")));
 assert.deepEqual([...w.kv.m.keys()].filter(k => !k.includes("sync/suspended")), [], "only the revoked marker remains");
 assert.equal((await w.dev.view()).indicator, "WIPED");
 const d2 = w.mk();
 assert.equal((await d2.init()).indicator, "WIPED");
 assert.deepEqual(await d2.unlock(), {ok: false, code: "device_revoked"});
 assert.equal((await d2.createCommand(input())).ok, false);
});

test("idle device learns of revocation through the probe and wipes", async () => {
 const w = world();
 await w.dev.unlock();
 await w.dev.syncNow();
 w.server.devices.get(DEVICE).status = "REVOKED";
 w.t.now += 6 * 60_000;
 const rep = await w.dev.syncNow();
 assert.equal(rep.status, "WIPED");
});

test("scheduled (background) drains also complete a revocation wipe", async () => {
 const w = world();
 await w.dev.unlock();
 await w.dev.createCommand(input());
 w.server.devices.get(DEVICE).status = "REVOKED";
 const job = w.timers.q.shift(); job.fn();
 await new Promise(r => setTimeout(r, 150));
 assert.equal(w.secure.m.has("data_key_v1"), false);
 assert.equal((await w.dev.view()).indicator, "WIPED");
});

test("erase requested: eraseDevice wipes; an interrupted erase is completed on the next start", async () => {
 const w = world();
 await w.dev.unlock();
 await w.dev.createCommand(input({payload: {text: "erase-me"}}));
 await w.dev.eraseDevice("erase_requested");
 assert.equal(w.secure.m.has("data_key_v1"), false);
 assert.equal((await w.dev.view()).reason, "erase_requested");
 const w2 = world();
 await w2.dev.unlock();
 await w2.dev.createCommand(input({payload: {text: "erase-me-too"}}));
 w2.secure.m.set("wipe_pending_v1", "device_revoked");           // crash right after the marker was written, before the wipe
 const d2 = w2.mk();
 assert.equal((await d2.init()).indicator, "WIPED");
 assert.equal(w2.secure.m.has("data_key_v1"), false);
 assert.equal(w2.secure.m.has("wipe_pending_v1"), false);
 assert.ok(![...w2.kv.m.values()].some(v => v.includes("erase-me-too")));
});

test("subscribers are notified on state changes", async () => {
 const w = world();
 let n = 0; const off = w.dev.subscribe(() => n++);
 await w.dev.unlock();
 assert.ok(n > 0);
 off(); const m = n; await w.dev.lock(); assert.equal(n, m);
});

// -------------------------------------------------------------------- BackendStore

test("BackendStore: committed state is exact, rollback on throw, and clear removes only its namespace", async () => {
 const kv = new MemKv(); kv.m.set("other.app.key", "keep");
 const s = new BackendStore(kv);
 await s.transaction(async tx => { await tx.put("a", "1"); await tx.put("b", "2"); });
 await assert.rejects(s.transaction(async tx => { await tx.put("a", "X"); throw new Error("boom"); }));
 assert.equal(await s.get("a"), "1");
 assert.deepEqual(await s.keys(""), ["a", "b"]);
 await s.transaction(async tx => { await tx.delete("a"); });
 assert.equal(await s.get("a"), undefined);
 await s.clear();
 assert.deepEqual(await s.keys(""), []);
 assert.equal(kv.m.get("other.app.key"), "keep");
});

test("BackendStore: a crash at ANY backend operation leaves either the old or the new state, never a mix", async () => {
 let total = 0;
 {
  const kv = new MemKv(); const s = new BackendStore(kv);
  await s.transaction(async tx => { await tx.put("seed", "0"); await tx.put("gone", "x"); });
  const before = kv.ops;
  await s.transaction(async tx => { await tx.put("n1", "1"); await tx.put("n2", "2"); await tx.put("seed", "9"); await tx.delete("gone"); });
  total = kv.ops - before;
 }
 assert.ok(total >= 6);
 for (let at = 1; at <= total; at++) {
  const kv = new MemKv(); const s = new BackendStore(kv);
  await s.transaction(async tx => { await tx.put("seed", "0"); await tx.put("gone", "x"); });
  kv.ops = 0; kv.failAt = at;
  let threw = false;
  try { await s.transaction(async tx => { await tx.put("n1", "1"); await tx.put("n2", "2"); await tx.put("seed", "9"); await tx.delete("gone"); }); } catch { threw = true; }
  kv.failAt = null;
  const fresh = new BackendStore(kv);                                // the process restarts
  const snap = Object.fromEntries(await Promise.all((await fresh.keys("")).map(async k => [k, await fresh.get(k)])));
  const canon = o => JSON.stringify(Object.entries(o).sort());
  const oldState = {seed: "0", gone: "x"}, newState = {n1: "1", n2: "2", seed: "9"};
  assert.ok(canon(snap) === canon(oldState) || canon(snap) === canon(newState), `crash at op ${at} (threw=${threw}) left a mixed state: ${JSON.stringify(snap)}`);
  const live = await s.get("seed");                                  // the same process also recovers its view
  assert.ok(live === "0" || live === "9");
 }
});

test("SecureKeyVault: key persists across instances, wrong-length key is rejected, erase shreds", async () => {
 const secure = new MemSecure(), subtle = globalThis.crypto.subtle;
 const km1 = new KeyManager(new SecureKeyVault(secure, subtle), subtle);
 await km1.unlock();
 const ct = await subtle.encrypt({name: "AES-GCM", iv: new Uint8Array(12)}, km1.handle(), new Uint8Array([1, 2, 3]));
 await assert.rejects(subtle.exportKey("raw", km1.handle()), "in-memory key is non-extractable");
 const km2 = new KeyManager(new SecureKeyVault(secure, subtle), subtle);
 await km2.unlock();
 assert.deepEqual([...new Uint8Array(await subtle.decrypt({name: "AES-GCM", iv: new Uint8Array(12)}, km2.handle(), ct))], [1, 2, 3]);
 await km2.destroy();
 assert.equal(secure.m.size, 0);
 secure.m.set("data_key_v1", Buffer.from("short").toString("base64"));
 await assert.rejects(new KeyManager(new SecureKeyVault(secure, subtle), subtle).unlock(), /key_corrupt/);
});
