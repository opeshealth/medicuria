// M38 native adapters composition for the Expo shell. NOT wired into App.tsx: no clinical offline write path is enabled here (P02 lock stays).
// A host calls createNativeOfflineDevice(identity) only after the P03 identity seam exists, then hands the result to configureOfflineRuntime().
// Without identity, session, enrolled device id or a working AES-GCM provider the runtime fails closed (see MobileOfflineDevice).
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ExpoCrypto from 'expo-crypto';
import { gcm } from '@noble/ciphers/aes';
import { MobileOfflineDevice, createAesGcmCrypto, createKeyValueBackend, createSecureStorage, installCryptoProvider } from '../../packages/offline-device-sdk/src/index';
import type { MobileIdentitySeam } from '../../packages/offline-device-sdk/src/index';

export async function createNativeOfflineDevice(identity: MobileIdentitySeam): Promise<{ ok: true; device: MobileOfflineDevice } | { ok: false; code: string }> {
  const provider = createAesGcmCrypto({
    gcm,
    randomBytes: (n: number) => ExpoCrypto.getRandomBytes(n),
    sha256: (data: Uint8Array) => ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data)
  });
  const installed = await installCryptoProvider(globalThis as { crypto?: unknown }, provider);
  if (!installed.ok) return installed;
  const device = new MobileOfflineDevice({
    identity,
    kv: createKeyValueBackend(AsyncStorage),
    secure: createSecureStorage(SecureStore),
    fetch: (url, init) => fetch(url, init as RequestInit) as never,
    timers: { set: (fn: () => void, ms: number) => setTimeout(fn, ms), clear: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>) } as never,
    subtle: (globalThis as { crypto: Crypto }).crypto.subtle
  });
  return { ok: true, device };
}
