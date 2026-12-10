// M38 native adapters and the sign-in controller for the Expo app. Root.tsx is the only caller; the runtime exists only after a verified sign-in and an ACTIVE server-side device.
// Without identity, session, enrolled device id or a working AES-GCM provider the runtime fails closed (see MobileOfflineDevice).
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ExpoCrypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { gcm } from '@noble/ciphers/aes';
import { MobileOfflineDevice, createAesGcmCrypto, createKeyValueBackend, createSecureStorage, installCryptoProvider } from '../../packages/offline-device-sdk/src/index';
import type { MobileIdentitySeam } from '../../packages/offline-device-sdk/src/index';
import { MobileController, readConfig } from '../../packages/mobile-runtime/src/index';
import type { HttpLike } from '../../packages/mobile-runtime/src/index';

const primitives = {
  randomBytes: (n: number) => ExpoCrypto.getRandomBytes(n),
  sha256: (data: Uint8Array) => ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data as Uint8Array<ArrayBuffer>)
};

export async function createNativeOfflineDevice(identity: MobileIdentitySeam): Promise<{ ok: true; device: MobileOfflineDevice } | { ok: false; code: string }> {
  const provider = createAesGcmCrypto({ gcm, randomBytes: primitives.randomBytes, sha256: primitives.sha256 });
  const installed = await installCryptoProvider(globalThis as { crypto?: unknown }, provider);
  if (!installed.ok) return installed;
  const device = new MobileOfflineDevice({
    identity,
    kv: createKeyValueBackend(AsyncStorage),
    secure: createSecureStorage(SecureStore, 'synq.m38', Platform.OS),
    fetch: (url, init) => fetch(url, init as RequestInit) as never,
    timers: { set: (fn: () => void, ms: number) => setTimeout(fn, ms), clear: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>) } as never,
    subtle: (globalThis as { crypto: Crypto }).crypto.subtle
  });
  return { ok: true, device };
}

// Expo inlines EXPO_PUBLIC_* only for static member access, so each name is spelled out.
const env = {
  EXPO_PUBLIC_MEDICURIA_HR_API: process.env.EXPO_PUBLIC_MEDICURIA_HR_API,
  EXPO_PUBLIC_MEDICURIA_HR_AUDIENCE: process.env.EXPO_PUBLIC_MEDICURIA_HR_AUDIENCE,
  EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER: process.env.EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER,
  EXPO_PUBLIC_MEDICURIA_STAFF_CLIENT_ID: process.env.EXPO_PUBLIC_MEDICURIA_STAFF_CLIENT_ID,
  EXPO_PUBLIC_MEDICURIA_PATIENT_CLIENT_ID: process.env.EXPO_PUBLIC_MEDICURIA_PATIENT_CLIENT_ID,
  EXPO_PUBLIC_MEDICURIA_OFFLINE_API: process.env.EXPO_PUBLIC_MEDICURIA_OFFLINE_API,
  EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE: process.env.EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE,
  EXPO_PUBLIC_MEDICURIA_PORTAL_API: process.env.EXPO_PUBLIC_MEDICURIA_PORTAL_API,
  EXPO_PUBLIC_MEDICURIA_PORTAL_AUDIENCE: process.env.EXPO_PUBLIC_MEDICURIA_PORTAL_AUDIENCE,
  // "false" only on a build pointed at the live issuer; unset keeps the synthetic-stack warning (audit PM-02).
  EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK: process.env.EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK
};

/** Ephemeral browser session (audit PM-03): on iOS no cookie of the sign-in page is kept, so the next person on a shared
 * phone starts from an empty sign-in page. Android Custom Tabs share the browser's cookies; there the issuer session is
 * ended by the end-session page at sign-out, and prompt=login asks for the password again at every sign-in. */
const EPHEMERAL = { preferEphemeralSession: true } as const;

export const newUuid = () => ExpoCrypto.randomUUID();

export function createController(app: 'staff' | 'patient', attachRuntime: (d: MobileOfflineDevice | null) => void): MobileController {
  return new MobileController({
    config: readConfig(env, app), http: ((url, init) => fetch(url, init)) as HttpLike, crypto: primitives,
    secure: createSecureStorage(SecureStore, 'synq.mobile', Platform.OS), uuid: newUuid, clock: Date.now,
    openAuth: async (url, redirectUri) => { const r = await WebBrowser.openAuthSessionAsync(url, redirectUri, EPHEMERAL); return r.type === 'success' ? r.url : null; },
    openLogout: async (url, redirectUri) => { await WebBrowser.openAuthSessionAsync(url, redirectUri, EPHEMERAL); },
    createDevice: createNativeOfflineDevice, attachRuntime
  });
}
