// M38 native adapters. The native modules (expo-secure-store, AsyncStorage) are test doubles that mimic their contracts; AES-GCM runs the REAL
// @noble/ciphers (the library the apps ship) and is checked for interoperability against Node's WebCrypto. Run with @noble/ciphers resolvable.
import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto, createHash, randomBytes } from "node:crypto";
import {
 createSecureStorage, createKeyValueBackend, createAesGcmCrypto, installCryptoProvider, cryptoSelfTest, BackendStore, SecureKeyVault, KeyManager,
 MobileOfflineDevice, SECURE_VALUE_MAX_BYTES, KV_VALUE_MAX_CHARS
} from "../src/index.ts";
import { FakeServer, DEVICE, USER, SCOPE, input } from "./helpers.mjs";

const { gcm } = await import("@noble/ciphers/aes");
const prim = () => ({ gcm, randomBytes: n => new Uint8Array(randomBytes(n)), sha256: async d => { const h = createHash("sha256").update(d).digest(); return h.buffer.slice(h.byteOffset, h.byteOffset + h.byteLength); } });

class FakeSecureStore {                         // expo-secure-store contract: key charset, device-only class required, string values
 constructor() { this.m = new Map(); this.WHEN_UNLOCKED_THIS_DEVICE_ONLY = 6; this.calls = []; this.available = true; }
 async isAvailableAsync() { return this.available; }
 async getItemAsync(k, o) { this.calls.push(o); return this.m.has(k) ? this.m.get(k) : null; }
 async setItemAsync(k, v, o) { this.calls.push(o); if (!/^[\w.-]+$/.test(k)) throw new Error("Invalid key"); this.m.set(k, v); }
 async deleteItemAsync(k, o) { this.calls.push(o); this.m.delete(k); }
}
class FakeAsyncStorage {
 constructor() { this.m = new Map(); this.failSet = null; this.n = 0; }
 async getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
 async setItem(k, v) { this.n++; if (this.failSet !== null && this.n === this.failSet) throw new Error("injected_native_failure"); this.m.set(k, v); }
 async removeItem(k) { this.m.delete(k); }
 async getAllKeys() { return [...this.m.keys()]; }
}

test("secure storage adapter: device-only class enforced, key charset, size cap, availability, no silent fallback", async () => {
 const mod = new FakeSecureStore(), s = createSecureStorage(mod);
 await s.set("data_key_v1", "abc");
 assert.equal(await s.get("data_key_v1"), "abc");
 assert.equal(mod.calls.at(-1).keychainAccessible, 6, "WHEN_UNLOCKED_THIS_DEVICE_ONLY");
 assert.equal(mod.calls.at(-1).requireAuthentication, false);
 await s.delete("data_key_v1");
 assert.equal(await s.get("data_key_v1"), null);
 await assert.rejects(s.set("bad key!", "x"), /secure_key_invalid/);
 await assert.rejects(s.set("k", "x".repeat(SECURE_VALUE_MAX_BYTES + 1)), /secure_value_too_large/);
 await s.set("k", "x".repeat(SECURE_VALUE_MAX_BYTES));
 mod.available = false;
 await assert.rejects(createSecureStorage(mod).get("k"), /secure_storage_unavailable/);
 const noClass = new FakeSecureStore(); delete noClass.WHEN_UNLOCKED_THIS_DEVICE_ONLY;
 assert.throws(() => createSecureStorage(noClass), /secure_storage_no_device_only_class/);
 assert.throws(() => createSecureStorage(null), /secure_storage_unavailable/);
 // Android has no keychain classes: expo-secure-store keeps values under an Android Keystore key that never leaves the device.
 // The adapter must start there, and must not pass an iOS-only option.
 assert.throws(() => createSecureStorage(noClass, "synq.m38", "ios"), /secure_storage_no_device_only_class/);
 const android = createSecureStorage(noClass, "synq.m38", "android");
 await android.set("k", "v");
 assert.equal(await android.get("k"), "v");
 assert.equal("keychainAccessible" in noClass.calls.at(-1), false);
 assert.throws(() => createSecureStorage(noClass, "synq.m38", "windows"), /secure_storage_no_device_only_class/);
});

test("kv adapter: contract, oversize refused before writing, missing methods refused", async () => {
 const a = new FakeAsyncStorage(), kv = createKeyValueBackend(a);
 await kv.setItem("a", "1");
 assert.equal(await kv.getItem("a"), "1"); assert.equal(await kv.getItem("zz"), null);
 assert.deepEqual(await kv.getAllKeys(), ["a"]);
 await assert.rejects(kv.setItem("big", "x".repeat(KV_VALUE_MAX_CHARS + 1)), /kv_value_too_large/);
 assert.equal(a.m.has("big"), false);
 await kv.removeItem("a"); assert.equal(await kv.getItem("a"), null);
 assert.throws(() => createKeyValueBackend({ getItem() {} }), /kv_storage_unavailable/);
 assert.throws(() => createKeyValueBackend(undefined), /kv_storage_unavailable/);
});

test("AsyncStorage + BackendStore: a crash mid-commit is finished on reopen, never half a transaction", async () => {
 const a = new FakeAsyncStorage(), store = new BackendStore(createKeyValueBackend(a));
 await store.put("q/1", "one");
 a.n = 0; a.failSet = 3;                                  // journal (1), first key (2), second key (3) fails
 await assert.rejects(store.transaction(async tx => { await tx.put("q/2", "two"); await tx.put("q/3", "three"); }), /injected_native_failure/);
 const reopened = new BackendStore(createKeyValueBackend(a));
 assert.deepEqual(await reopened.keys("q/"), ["q/1", "q/2", "q/3"], "journal replayed on open");
});

test("AES-GCM provider: interoperates with Node WebCrypto both ways, AAD bound, tamper rejected, non-extractable", async () => {
 const c = createAesGcmCrypto(prim());
 const k = await c.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
 const raw = new Uint8Array(await c.subtle.exportKey("raw", k));
 assert.equal(raw.length, 32);
 const nk = await webcrypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
 const iv = c.getRandomValues(new Uint8Array(12)), aad = new TextEncoder().encode("slot/a"), pt = new TextEncoder().encode("clinical-synthetic-text");
 const ct = new Uint8Array(await c.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, k, pt));
 assert.equal(ct.length, pt.length + 16, "ciphertext || 128-bit tag");
 assert.equal(new TextDecoder().decode(await webcrypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, nk, ct)), "clinical-synthetic-text");
 const ct2 = new Uint8Array(await webcrypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, nk, pt));
 assert.deepEqual(ct2, ct, "byte-identical to the platform implementation");
 assert.equal(new TextDecoder().decode(await c.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, k, ct2)), "clinical-synthetic-text");
 await assert.rejects(c.subtle.decrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode("slot/b") }, k, ct), /decryption failed/);
 const bad = ct.slice(); bad[0] ^= 1;
 await assert.rejects(c.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, k, bad), /decryption failed/);
 await assert.rejects(c.subtle.encrypt({ name: "AES-GCM", iv: new Uint8Array(8) }, k, pt), /12-byte iv/);
 await assert.rejects(c.subtle.generateKey({ name: "AES-GCM", length: 128 }, false, ["encrypt"]), /only AES-GCM 256/);
 const nx = await c.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
 await assert.rejects(c.subtle.exportKey("raw", nx), /not extractable/);
 assert.ok(!JSON.stringify(nx).includes(Buffer.from(raw).toString("base64")) && !Object.values(nx).some(v => v instanceof Uint8Array), "key bytes are not reachable as a property");
 const enc = await c.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt"]);
 await assert.rejects(c.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, enc, ct), /usage not permitted/);
 assert.equal(Buffer.from(await c.subtle.digest("SHA-256", pt)).toString("hex"), createHash("sha256").update(pt).digest("hex"));
 await assert.rejects(c.subtle.digest("SHA-1", pt), /SHA-256 only/);
 assert.match(c.randomUUID(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.throws(() => c.getRandomValues(new Uint8Array(65537)), /at most 65536/);
 assert.deepEqual(await cryptoSelfTest({ crypto: c }), { ok: true });
});

test("installCryptoProvider: keeps a working engine crypto, installs the provider when absent, removes a broken one", async () => {
 const c = createAesGcmCrypto(prim());
 const t1 = {}; assert.deepEqual(await installCryptoProvider(t1, c), { ok: true, source: "provider" }); assert.equal(t1.crypto, c);
 const eng = { crypto: webcrypto }; assert.deepEqual(await installCryptoProvider(eng, c), { ok: true, source: "engine" }); assert.equal(eng.crypto, webcrypto);
 const weak = { ...c, subtle: { ...c.subtle, decrypt: async () => new ArrayBuffer(3) } };       // does not enforce AAD/authentication
 const t2 = {}; const r = await installCryptoProvider(t2, weak);
 assert.deepEqual(r, { ok: false, code: "crypto_unavailable" }); assert.equal(t2.crypto, undefined, "broken provider removed");
});

test("SecureKeyVault on the secure-store adapter: key persisted as 32 bytes, device-only, erased on destroy", async () => {
 const mod = new FakeSecureStore(), c = createAesGcmCrypto(prim());
 const km = new KeyManager(new SecureKeyVault(createSecureStorage(mod), c.subtle), c.subtle);
 await km.unlock();
 assert.equal(Buffer.from(mod.m.get("data_key_v1"), "base64").length, 32);
 const km2 = new KeyManager(new SecureKeyVault(createSecureStorage(mod), c.subtle), c.subtle);
 await km2.unlock(); assert.ok(km2.unlocked, "same key reloaded");
 await km.destroy(); assert.equal(mod.m.has("data_key_v1"), false);
});

test("full runtime on the native adapters (P02: only SDK-admitted offline-approved commands; sealed at rest; wipe destroys the key)", async () => {
 const NOW = Date.parse("2026-11-07T10:00:00Z"), BASE = "https://api.medicuria.test/api/offline/proxy";
 const c = createAesGcmCrypto(prim());
 assert.equal((await installCryptoProvider(globalThis, c)).source, "engine", "Node has WebCrypto; the SDK uses the engine's");
 Object.defineProperty(globalThis, "crypto", { value: c, configurable: true, writable: true });      // force the provider path like Hermes: SDK internals use globalThis.crypto
 try {
  const server = new FakeServer(); server.addContract({ operationType: "note.add", recordType: "note" }); server.addHead("note", "rec-1");
  const ss = new FakeSecureStore(), as = new FakeAsyncStorage();
  const id = { session: () => ({ userId: USER, scope: SCOPE, expiresAt: NOW + 3600_000 }), deviceId: () => DEVICE, authHeaders: () => ({ Authorization: "Bearer tok-synthetic" }), apiBase: () => BASE };
  const q = []; const timers = { set: (fn, ms) => { q.push(fn); return q.length; }, clear() {} };
  const mk = () => new MobileOfflineDevice({ identity: id, kv: createKeyValueBackend(as), secure: createSecureStorage(ss), fetch: (u, i) => server.fetch(u, i), timers, clock: () => NOW, rng: () => 0.5, subtle: c.subtle });
  const dev = mk();
  assert.equal((await dev.init()).indicator, "LOCKED");
  assert.deepEqual(await dev.unlock(), { ok: true });
  const r = await dev.createCommand(input({ payload: { text: "secret-clinical-synthetic" }, recordKey: "rec-1" }));
  assert.equal(r.ok, true);
  const at = [...as.m.entries()].join("\n");
  assert.ok(!at.includes("secret-clinical-synthetic") && !at.includes("tok-synthetic"), "sealed at rest; token never stored");
  const dev2 = mk();                                       // restart: key comes back from secure storage, queue decrypts
  await dev2.init(); assert.deepEqual(await dev2.unlock(), { ok: true });
  assert.equal((await dev2.view()).counts.queued + (await dev2.view()).counts.submitted >= 1, true);
  const rep = await dev2.syncNow(); assert.equal(rep.applied, 1);
  await dev2.eraseDevice("device_revoked");
  assert.equal(ss.m.has("data_key_v1"), false, "crypto-shred: key gone");
  assert.equal((await mk().init()).indicator, "WIPED");
 } finally { Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true, writable: true }); }
});
