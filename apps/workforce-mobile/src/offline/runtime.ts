/**
 * M38 offline runtime for the workforce app: the offline-audience token, the two-step device enrolment and the sealed queue.
 * Port of packages/mobile-runtime/src/controller.ts (enroll / revoked / startRuntime / lock / sign-out) without its own browser
 * sign-in: the token comes from the app's Medicuria sign-in (src/medicuria/signIn.ts), which exchanges the same session for the
 * offline audience. Every step fails closed and is reported as a state; nothing is shown as ready unless the server said so.
 */
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as ExpoCrypto from 'expo-crypto';
import { gcm } from '@noble/ciphers/aes';
import { MobileOfflineDevice, createAesGcmCrypto, createKeyValueBackend, createSecureStorage, installCryptoProvider } from '../../../../packages/offline-device-sdk/src/index.ts';
import type { MobileIdentitySeam, SecureStorage } from '../../../../packages/offline-device-sdk/src/index.ts';
import { deviceLogout, findDevice, registerDevice, renewDeviceSession } from '../../../../packages/mobile-runtime/src/enrollment.ts';
import type { Api } from '../../../../packages/mobile-runtime/src/enrollment.ts';
import { type Claims, type HttpLike } from '../../../../packages/mobile-runtime/src/oidc.ts';
import { OFFLINE } from '../medicuria/config';
import { hospitalClaims } from '../medicuria/claims';
import { createFileKv } from './fileKv';
import { clearAllGateScans, clearGateScansOnWipe } from '../attendance/gateScanStore';

export type OfflineStatus = 'NOT_CONFIGURED' | 'SIGNED_OUT' | 'ENROLLING' | 'AWAITING_VERIFICATION' | 'NOT_ENROLLED' | 'READY' | 'DEVICE_REVOKED';
export type OfflineSnapshot = { status: OfflineStatus; error: string | null; userId: string | null; scope: string | null; expiresAt: number | null; verificationCode: string | null; codeExpiresAt: string | null; deviceId: string | null };
type Stored = { userId: string; deviceKey: string; deviceId: string | null; registerKey: string };

const TOKEN_KEY = 'medicuria.offline.token';
const SLOT = 'device_enrollment_v1';
const LABEL = 'Medicuria workforce mobile';
const hex = (u: Uint8Array) => [...u].map((b) => b.toString(16).padStart(2, '0')).join('');
const http: HttpLike = (url, init) => fetch(url, init);
const primitives = {
  randomBytes: (n: number) => ExpoCrypto.getRandomBytes(n),
  sha256: (data: Uint8Array) => ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data as Uint8Array<ArrayBuffer>),
};
export const newUuid = () => ExpoCrypto.randomUUID();
const native = Platform.OS === 'ios' || Platform.OS === 'android';

/* ---------------------------------------------------------------- offline token (secure storage, like the gateway token) */

/** Kept in secure storage like the gateway token; never on web (the offline queue is phone-only). */
export async function setOfflineToken(token: string | null): Promise<void> {
  if (!native) return;
  try {
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch { /* unavailable secure storage => no offline use */ }
  // Device check runs in the background: sign-in never waits on the offline service.
  void offline.reload().catch(() => undefined);
}
async function getOfflineToken(): Promise<string | null> {
  if (!native) return null;
  try { return await SecureStore.getItemAsync(TOKEN_KEY); } catch { return null; }
}

/* ---------------------------------------------------------------- native device adapters (as apps/staff-mobile/nativeOffline.ts) */

async function createNativeOfflineDevice(identity: MobileIdentitySeam): Promise<{ ok: true; device: MobileOfflineDevice } | { ok: false; code: string }> {
  if (!native) return { ok: false, code: 'offline_runtime_unavailable' };
  const provider = createAesGcmCrypto({ gcm, randomBytes: primitives.randomBytes, sha256: primitives.sha256 });
  const installed = await installCryptoProvider(globalThis as { crypto?: unknown }, provider);
  if (!installed.ok) return installed;
  const device = new MobileOfflineDevice({
    identity,
    kv: createKeyValueBackend(createFileKv()),
    secure: createSecureStorage(SecureStore, 'synq.m38', Platform.OS),
    fetch: (url, init) => fetch(url, init as RequestInit) as never,
    timers: { set: (fn: () => void, ms: number) => setTimeout(fn, ms), clear: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>) } as never,
    subtle: (globalThis as unknown as { crypto: Crypto }).crypto.subtle,
  });
  return { ok: true, device };
}

/* ---------------------------------------------------------------- controller */

class OfflineRuntime {
  private snap: OfflineSnapshot = { status: OFFLINE ? 'SIGNED_OUT' : 'NOT_CONFIGURED', error: null, userId: null, scope: null, expiresAt: null, verificationCode: null, codeExpiresAt: null, deviceId: null };
  private listeners = new Set<() => void>();
  private deviceListeners = new Set<() => void>();
  private token: string | null = null;
  private claims: Claims | null = null;
  private deviceId: string | null = null;
  private device: MobileOfflineDevice | null = null;
  private secureStore: SecureStorage | null = null;
  private loading: Promise<void> | null = null;
  private expiry: ReturnType<typeof setTimeout> | null = null;
  private stopWipeWatch: () => void = () => undefined;
  readonly identity: MobileIdentitySeam = {
    session: () => { const c = this.live(); return c && c.cell && c.facility ? { userId: c.sub, scope: c.cell + '/' + c.facility, expiresAt: c.exp } : null; },
    deviceId: () => this.deviceId,
    authHeaders: () => (this.live() && this.token ? { Authorization: 'Bearer ' + this.token } : null),
    apiBase: () => OFFLINE?.api ?? null,
  };

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  snapshot = () => this.snap;
  /** Called when the runtime appears or goes away (the panel re-attaches to it). */
  onDevice(fn: () => void) { this.deviceListeners.add(fn); return () => { this.deviceListeners.delete(fn); }; }
  offlineDevice() { return this.device; }
  configured() { return !!OFFLINE; }
  private set(p: Partial<OfflineSnapshot>) { this.snap = { ...this.snap, ...p }; for (const l of [...this.listeners]) l(); }
  private live(): Claims | null { return this.claims && this.claims.exp > Date.now() ? this.claims : null; }
  private secure(): SecureStorage { return (this.secureStore ??= createSecureStorage(SecureStore, 'synq.mobile', Platform.OS)); }
  private api(): Api { return { base: OFFLINE!.api, token: () => (this.live() ? this.token : null), http, uuid: newUuid }; }
  /** Read client for the server lists (conflicts, transfers, history, record heads). */
  offlineApi(): Api | null { return OFFLINE && this.live() && this.token ? this.api() : null; }

  /** Picks up the stored offline token (after sign-in, at app start) and checks the device. Calls run one after another. */
  reload(): Promise<void> {
    const next = (this.loading ?? Promise.resolve()).then(() => this.load(), () => this.load());
    this.loading = next;
    return next;
  }
  private async load(): Promise<void> {
    if (!OFFLINE) return;
    const token = await getOfflineToken();
    const c = token ? hospitalClaims(token, OFFLINE.audience) : null;
    if (!token || !c) { await this.device?.lock('signed_out'); this.clear(); return this.set({ status: 'SIGNED_OUT', error: null }); }
    if (!c.ok) { this.clear(); return this.set({ status: 'SIGNED_OUT', error: c.code === 'token_expired' ? 'session_expired' : c.code }); }
    if (this.claims && this.claims.sub !== c.value.sub) await this.device?.identityChanged();
    this.token = token; this.claims = c.value;
    if (this.expiry) clearTimeout(this.expiry);
    this.expiry = setTimeout(() => { void this.expire(); }, Math.max(0, c.value.exp - Date.now()));
    this.set({ userId: c.value.sub, scope: (c.value.cell ?? '?') + '/' + (c.value.facility ?? '?'), expiresAt: c.value.exp });
    await this.enroll();
  }

  private clear() {
    if (this.expiry) { clearTimeout(this.expiry); this.expiry = null; }
    this.token = null; this.claims = null; this.deviceId = null;
    this.snap = { ...this.snap, userId: null, scope: null, expiresAt: null, verificationCode: null, codeExpiresAt: null, deviceId: null };
  }

  private async stored(userId: string): Promise<Stored> {
    const raw = await this.secure().get(SLOT).catch(() => null);
    if (raw) { try { const s = JSON.parse(raw) as Stored; if (s.userId === userId && s.deviceKey) return s; if (s.userId) throw new Error('device_bound_to_other_user'); } catch (e) { if ((e as Error).message === 'device_bound_to_other_user') throw e; /* unreadable: regenerate */ } }
    const s: Stored = { userId, deviceKey: 'synq-' + hex(primitives.randomBytes(16)), deviceId: null, registerKey: newUuid() };
    await this.secure().set(SLOT, JSON.stringify(s));
    return s;
  }

  /** Registers on first use, then checks the server's view of this device. Also the "check activation" action. */
  async enroll(): Promise<void> {
    const claims = this.live();
    if (!OFFLINE) return this.set({ status: 'NOT_CONFIGURED' });
    if (!claims || !this.token) { this.clear(); return this.set({ status: 'SIGNED_OUT', error: this.claims ? 'session_expired' : 'offline_not_entitled' }); }
    if (!native) return this.set({ status: 'NOT_ENROLLED', error: 'offline_runtime_unavailable' });
    this.set({ status: 'ENROLLING', error: null });
    let s: Stored;
    // The sealed queue belongs to the user it was enrolled for: a second user must not inherit or transmit it, so the phone refuses rather than re-enrolling.
    try { s = await this.stored(claims.sub); } catch (e) { return this.set({ status: 'NOT_ENROLLED', error: (e as Error).message === 'device_bound_to_other_user' ? 'device_bound_to_other_user' : 'secure_storage_unavailable' }); }
    if (!s.deviceId) {
      const r = await registerDevice(this.api(), s.deviceKey, LABEL, claims.sub, s.registerKey);
      if (!r.ok) return this.set({ status: 'NOT_ENROLLED', error: r.status === 403 ? 'device_registration_not_permitted' : r.code });
      s = { ...s, deviceId: r.value.id };
      await this.secure().set(SLOT, JSON.stringify(s));
      this.deviceId = r.value.id;
      return this.set({ status: 'AWAITING_VERIFICATION', deviceId: r.value.id, verificationCode: r.value.verificationCode, codeExpiresAt: r.value.expiresAt });
    }
    this.deviceId = s.deviceId;
    const f = await findDevice(this.api(), s.deviceId);
    if (!f.ok) return this.set({ status: 'NOT_ENROLLED', error: f.status === 403 ? 'device_read_not_permitted' : f.code, deviceId: s.deviceId });
    if (!f.value || f.value.status === 'REVOKED') return this.revoked(f.value ? 'device_revoked' : 'device_not_found', s.deviceId);
    if (f.value.boundUser !== claims.sub) return this.set({ status: 'NOT_ENROLLED', error: 'device_user_mismatch', deviceId: s.deviceId });
    if (f.value.status === 'PENDING') return this.set({ status: 'AWAITING_VERIFICATION', deviceId: s.deviceId });
    if (f.value.status !== 'ACTIVE') return this.set({ status: 'NOT_ENROLLED', error: 'device_not_active', deviceId: s.deviceId });
    if (Date.parse(f.value.sessionExpiresAt) <= Date.now()) {
      const renew = await renewDeviceSession(this.api(), f.value);
      if (!renew.ok) return this.set({ status: 'NOT_ENROLLED', error: renew.status === 403 ? 'device_renewal_not_permitted' : renew.code, deviceId: s.deviceId });
    }
    const device = await this.startRuntime();
    if (!device) return;
    const u = await device.unlock();
    if (!u.ok) return this.set({ status: 'NOT_ENROLLED', error: u.code, deviceId: s.deviceId });
    this.set({ status: 'READY', error: null, deviceId: s.deviceId, verificationCode: null, codeExpiresAt: null });
  }

  /** The server no longer recognises this device: destroy the sealed local queue through the SDK's single erase path. */
  private async revoked(reason: string, deviceId: string) {
    const device = await this.startRuntime();
    if (!device) return;
    try { await device.eraseDevice('device_revoked'); } catch { return this.set({ status: 'DEVICE_REVOKED', error: 'erase_incomplete', deviceId }); }
    // Only after a complete erase: forget the enrolment so the phone can be enrolled again. An incomplete erase keeps the record.
    try { await this.secure().delete(SLOT); } catch { return this.set({ status: 'DEVICE_REVOKED', error: 'erase_incomplete', deviceId }); }
    // SM-04: a revoked device keeps no unconfirmed gate scan.
    await clearAllGateScans().catch(() => undefined);
    this.stopWipeWatch(); this.stopWipeWatch = () => undefined;
    this.device = null; this.deviceId = null; this.emitDevice();
    this.set({ status: 'DEVICE_REVOKED', error: reason, deviceId });
  }

  private emitDevice() { for (const l of [...this.deviceListeners]) l(); }
  private async startRuntime(): Promise<MobileOfflineDevice | null> {
    if (this.device) return this.device;
    const r = await createNativeOfflineDevice(this.identity).catch(() => ({ ok: false as const, code: 'offline_runtime_unavailable' }));
    if (!r.ok) { this.set({ status: 'NOT_ENROLLED', error: r.code }); return null; }
    this.device = r.device;
    this.stopWipeWatch = clearGateScansOnWipe(r.device);
    await r.device.init();
    this.emitDevice();
    return r.device;
  }

  /** Background: the data key leaves memory and queued data stays sealed. */
  async background() { await this.device?.lock('background'); }
  /** Foreground: re-unlock only with a still-valid session; otherwise the person signs in again. */
  async foreground() {
    if (this.snap.status !== 'READY' || !this.device) return;
    if (!this.live()) return this.expire();
    const u = await this.device.unlock();
    if (u.ok) this.device.nudge(); else this.set({ status: 'NOT_ENROLLED', error: u.code });
  }
  async expire() { await this.device?.identityChanged(); this.clear(); this.set({ status: 'SIGNED_OUT', error: 'session_expired' }); }
  /** Sign-out: local lock and memory wipe first; the service is told on the side (best effort, limited in time), so a poor network never holds the phone. */
  async signOut() {
    const token = this.token, deviceId = this.deviceId;
    if (deviceId && token && this.live() && this.snap.status === 'READY') void deviceLogout({ ...this.api(), token: () => token }, deviceId);
    await this.device?.lock('signed_out').catch(() => undefined);
    this.clear();
    this.set({ status: OFFLINE ? 'SIGNED_OUT' : 'NOT_CONFIGURED', error: null });
    if (native) { try { await SecureStore.deleteItemAsync(TOKEN_KEY); } catch { /* already gone */ } }
  }
}

export const offline = new OfflineRuntime();

// Lock on background, re-check on return (as apps/staff-mobile/Root.tsx).
if (native) {
  void offline.reload().catch(() => undefined);
  AppState.addEventListener('change', (state) => { void (state === 'active' ? offline.foreground() : offline.background()); });
}
