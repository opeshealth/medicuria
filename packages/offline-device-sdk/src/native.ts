// M38 native adapters (React Native / Expo). Platform-neutral: the native modules are INJECTED, so this file imports nothing and the SDK keeps
// zero dependencies. The apps pass in expo-secure-store, @react-native-async-storage/async-storage, expo-crypto and @noble/ciphers.
//  - createSecureStorage : SecureStorage over expo-secure-store (Keychain / Keystore). Device-only, no backup, fail closed.
//  - createKeyValueBackend: KeyValueBackend over AsyncStorage, to be wrapped by BackendStore (journaled, crash-atomic).
//  - createAesGcmCrypto  : the WebCrypto surface the SDK uses (AES-256-GCM with AAD, SHA-256, random bytes, UUID) when the JS engine has none (Hermes).
//  - installCryptoProvider: installs it on globalThis ONLY when the engine's own crypto fails cryptoSelfTest(); the result is re-verified.
// Honest limits: SecureStore holds the key as bytes; the JS-side AES provider necessarily sees the key bytes in memory, so CryptoKey objects here are
// opaque handles whose bytes are unreachable through the public API (WeakMap) but are NOT hardware-isolated. A native WebCrypto module would be stronger.
import { cryptoSelfTest } from "./mobile.ts";
import type { KeyValueBackend, SecureStorage } from "./mobile.ts";

// ---------------------------------------------------------------- secure storage

export interface ExpoSecureStoreLike {
 getItemAsync(key: string, options?: Record<string, unknown>): Promise<string | null>;
 setItemAsync(key: string, value: string, options?: Record<string, unknown>): Promise<void>;
 deleteItemAsync(key: string, options?: Record<string, unknown>): Promise<void>;
 isAvailableAsync?(): Promise<boolean>;
 /** expo-secure-store constant: item readable only while unlocked and never migrated to another device or backup. */
 WHEN_UNLOCKED_THIS_DEVICE_ONLY?: number;
}
export const SECURE_VALUE_MAX_BYTES = 2048;
const SECURE_KEY = /^[A-Za-z0-9._-]{1,128}$/;

/** `platform` is the React Native Platform.OS of the app. On iOS the item must carry the "this device only" keychain class. Android has no keychain
 * classes: expo-secure-store keeps every value under an Android Keystore key that cannot leave the device, and its backup rules leave the store out. */
export function createSecureStorage(mod: ExpoSecureStoreLike | null | undefined, service = "synq.m38", platform = "ios"): SecureStorage {
 if (!mod || typeof mod.getItemAsync !== "function" || typeof mod.setItemAsync !== "function" || typeof mod.deleteItemAsync !== "function") throw new Error("secure_storage_unavailable");
 const android = platform === "android";
 if (!android && typeof mod.WHEN_UNLOCKED_THIS_DEVICE_ONLY !== "number") throw new Error("secure_storage_no_device_only_class");     // never fall back to a backup-able class
 const opts: Record<string, unknown> = android ? { keychainService: service, requireAuthentication: false }
  : { keychainService: service, keychainAccessible: mod.WHEN_UNLOCKED_THIS_DEVICE_ONLY, requireAuthentication: false };
 let avail: Promise<void> | null = null;
 const ready = () => avail ??= (async () => { if (mod.isAvailableAsync && !(await mod.isAvailableAsync())) throw new Error("secure_storage_unavailable"); })();
 const k = (key: string) => { if (!SECURE_KEY.test(key)) throw new Error("secure_key_invalid"); return key; };
 return {
  async get(key) { await ready(); return mod.getItemAsync(k(key), opts); },
  async set(key, value) {
   await ready();
   if (typeof value !== "string" || new TextEncoder().encode(value).length > SECURE_VALUE_MAX_BYTES) throw new Error("secure_value_too_large");
   await mod.setItemAsync(k(key), value, opts);
  },
  async delete(key) { await ready(); await mod.deleteItemAsync(k(key), opts); }
 };
}

// ---------------------------------------------------------------- key/value backend

/** The AsyncStorage surface used. `multi*` and `clear` are deliberately not required (clear would erase other features' data). */
export interface AsyncStorageLike {
 getItem(key: string): Promise<string | null>;
 setItem(key: string, value: string): Promise<void>;
 removeItem(key: string): Promise<void>;
 getAllKeys(): Promise<readonly string[]>;
}
/** Android's AsyncStorage rows fail above ~2 MB with an opaque error; refuse earlier with a clear one (nothing is written). */
export const KV_VALUE_MAX_CHARS = 1_900_000;

export function createKeyValueBackend(storage: AsyncStorageLike | null | undefined): KeyValueBackend {
 if (!storage || typeof storage.getItem !== "function" || typeof storage.setItem !== "function" || typeof storage.removeItem !== "function" || typeof storage.getAllKeys !== "function") throw new Error("kv_storage_unavailable");
 return {
  async getItem(key) { const v = await storage.getItem(key); return v === null || v === undefined ? null : String(v); },
  async setItem(key, value) {
   if (typeof value !== "string" || value.length > KV_VALUE_MAX_CHARS) throw new Error("kv_value_too_large");
   await storage.setItem(key, value);
  },
  async removeItem(key) { await storage.removeItem(key); },
  async getAllKeys() { return [...(await storage.getAllKeys())]; }
 };
}

// ---------------------------------------------------------------- AES-256-GCM provider

export interface GcmCipher { encrypt(plaintext: Uint8Array): Uint8Array; decrypt(ciphertextWithTag: Uint8Array): Uint8Array }
/** @noble/ciphers `gcm`: (key, nonce, aad?) => cipher. encrypt returns ciphertext || 16-byte tag, decrypt throws when the tag does not verify. */
export type GcmFactory = (key: Uint8Array, nonce: Uint8Array, aad?: Uint8Array) => GcmCipher;
export interface CryptoPrimitives {
 gcm: GcmFactory;
 /** Cryptographically secure random bytes (expo-crypto getRandomBytes). */
 randomBytes(n: number): Uint8Array;
 /** SHA-256 (expo-crypto digest). */
 sha256(data: Uint8Array): Promise<ArrayBuffer>;
}
export type CryptoLike = { subtle: SubtleCrypto; getRandomValues: Crypto["getRandomValues"]; randomUUID: () => `${string}-${string}-${string}-${string}-${string}` };

const KEYS = new WeakMap<object, Uint8Array>();
const err = (name: string, message: string) => { const e = new Error(message); e.name = name; return e; };
const bytes = (d: BufferSource): Uint8Array => d instanceof ArrayBuffer ? new Uint8Array(d.slice(0)) : new Uint8Array((d as ArrayBufferView).buffer.slice((d as ArrayBufferView).byteOffset, (d as ArrayBufferView).byteOffset + (d as ArrayBufferView).byteLength));
const algName = (a: unknown) => typeof a === "string" ? a : (a as { name?: string } | null)?.name;

/**
 * The encryption the offline store needs, built from the phone's own primitives. Only 256-bit AES-GCM with a 12-byte start value is
 * accepted.
 */
export function createAesGcmCrypto(p: CryptoPrimitives): CryptoLike {
 const mkKey = (raw: Uint8Array, extractable: boolean, usages: readonly string[]): CryptoKey => {
  const key = Object.freeze({ type: "secret", extractable, algorithm: Object.freeze({ name: "AES-GCM", length: 256 }), usages: Object.freeze([...usages]) });
  KEYS.set(key, raw);
  return key as unknown as CryptoKey;
 };
 const raw = (key: CryptoKey, usage: "encrypt" | "decrypt") => {
  const r = KEYS.get(key as unknown as object);
  if (!r) throw err("InvalidAccessError", "not a key of this provider");
  if (!(key.usages as readonly string[]).includes(usage)) throw err("InvalidAccessError", "key usage not permitted");
  return r;
 };
 const params = (a: AlgorithmIdentifier | AesGcmParams) => {
  const x = a as AesGcmParams;
  if (algName(a) !== "AES-GCM" || !(x.iv instanceof Uint8Array) || x.iv.length !== 12) throw err("OperationError", "AES-GCM requires a 12-byte iv");
  if (x.tagLength !== undefined && x.tagLength !== 128) throw err("OperationError", "only 128-bit tags");
  return { iv: x.iv, aad: x.additionalData ? bytes(x.additionalData) : undefined };
 };
 const getRandomValues = (<T extends ArrayBufferView | null>(arr: T): T => {
  if (!arr || !ArrayBuffer.isView(arr) || arr instanceof Float32Array || arr instanceof Float64Array || arr instanceof DataView) throw err("TypeMismatchError", "integer typed array required");
  if (arr.byteLength > 65536) throw err("QuotaExceededError", "at most 65536 bytes");
  new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength).set(p.randomBytes(arr.byteLength));
  return arr;
 }) as Crypto["getRandomValues"];
 const subtle = {
  async generateKey(a: unknown, extractable: boolean, usages: readonly string[]) {
   if (algName(a) !== "AES-GCM" || (a as { length?: number }).length !== 256) throw err("NotSupportedError", "only AES-GCM 256");
   return mkKey(p.randomBytes(32), extractable, usages);
  },
  async importKey(format: string, data: BufferSource, a: unknown, extractable: boolean, usages: readonly string[]) {
   if (format !== "raw" || algName(a) !== "AES-GCM") throw err("NotSupportedError", "raw AES-GCM only");
   const r = bytes(data);
   if (r.length !== 32) throw err("DataError", "256-bit key required");
   return mkKey(r, extractable, usages);
  },
  async exportKey(format: string, key: CryptoKey) {
   const r = KEYS.get(key as unknown as object);
   if (format !== "raw" || !r) throw err("NotSupportedError", "raw export of own keys only");
   if (!key.extractable) throw err("InvalidAccessError", "key is not extractable");
   return r.slice().buffer;
  },
  async encrypt(a: AesGcmParams, key: CryptoKey, data: BufferSource) {
   const { iv, aad } = params(a);
   const out = p.gcm(raw(key, "encrypt"), iv, aad).encrypt(bytes(data));
   return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
  },
  async decrypt(a: AesGcmParams, key: CryptoKey, data: BufferSource) {
   const { iv, aad } = params(a);
   const c = bytes(data);
   if (c.length < 16) throw err("OperationError", "decryption failed");
   const k = raw(key, "decrypt");
   let out: Uint8Array;
   try { out = p.gcm(k, iv, aad).decrypt(c); } catch { throw err("OperationError", "decryption failed"); }     // authentication failure: never reveal why
   return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
  },
  async digest(a: unknown, data: BufferSource) {
   if (algName(a) !== "SHA-256") throw err("NotSupportedError", "SHA-256 only");
   return p.sha256(bytes(data));
  }
 } as unknown as SubtleCrypto;
 const randomUUID = () => {
  const b = p.randomBytes(16);
  b[6] = (b[6]! & 0x0f) | 0x40; b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as const;
 };
 return { subtle, getRandomValues, randomUUID };
}

/**
 * Keeps the engine's own crypto when it passes cryptoSelfTest(); otherwise installs `provider` as globalThis.crypto and verifies it again.
 * A provider that fails the self-test is removed again: the runtime then stays closed (crypto_unavailable) rather than running on weak crypto.
 */
export async function installCryptoProvider(target: { crypto?: unknown }, provider: CryptoLike): Promise<{ ok: true; source: "engine" | "provider" } | { ok: false; code: string }> {
 if ((await cryptoSelfTest(target as { crypto?: Crypto })).ok) return { ok: true, source: "engine" };
 const prev = Object.getOwnPropertyDescriptor(target, "crypto");
 Object.defineProperty(target, "crypto", { value: provider, configurable: true, writable: true, enumerable: false });
 const r = await cryptoSelfTest(target as { crypto?: Crypto });
 if (r.ok) return { ok: true, source: "provider" };
 if (prev) Object.defineProperty(target, "crypto", prev); else delete target.crypto;
 return r;
}
