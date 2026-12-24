// SM-04 (port of apps/staff-mobile/gateScanStore.ts): the one place that keeps an unconfirmed gate scan in device secure storage,
// and the one place that clears it. A scan is saved per user, site and handset so that only an explicit retry resubmits it with
// the same idempotency key. It must not outlive the person who made it: sign-out and any device wipe or revocation remove every
// saved scan. Session expiry does NOT clear it, so the same person can sign in again and retry with the same key (one key per intent).
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { MobileOfflineDevice } from '../../../../packages/offline-device-sdk/src/index.ts';

/** Lists every slot that may still hold a scan, so the slots can be found again after the session fields are cleared. */
const INDEX = 'attendance_v1.pending_index';
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
/** Bumped by every clear. A write that started before a clear (an in-flight retry) is dropped instead of bringing the scan back. */
let generation = 0;
/** Secure storage exists on the phone only; on web a scan is never persisted (and so can only be confirmed in one go). */
const native = Platform.OS === 'ios' || Platform.OS === 'android';

export function gateScanSlot(userId: string | null, scope: string | null, deviceId: string | null): string {
  return ['attendance_v1', userId, scope, deviceId].map((x) => encodeURIComponent(x ?? '').replace(/%/g, '_')).join('.');
}
export function gateScanGeneration(): number { return generation; }

export async function readGateScan(slot: string): Promise<string | null> {
  if (!native) throw new Error('secure_storage_unavailable');
  return SecureStore.getItemAsync(slot, OPTIONS);
}

async function readIndex(): Promise<string[]> {
  const raw = await SecureStore.getItemAsync(INDEX, OPTIONS);
  if (!raw) return [];
  try { const list: unknown = JSON.parse(raw); return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && x.startsWith('attendance_v1.')) : []; }
  catch { return []; }
}

/** Saves the scan only if no clear happened since the caller's screen opened (`since` = gateScanGeneration() at mount). */
export async function saveGateScan(slot: string, value: string, since: number): Promise<void> {
  if (!native) throw new Error('secure_storage_unavailable');
  if (since !== generation) return;
  const index = await readIndex();
  if (!index.includes(slot)) await SecureStore.setItemAsync(INDEX, JSON.stringify([...index, slot]), OPTIONS);
  if (since !== generation) return;
  await SecureStore.setItemAsync(slot, value, OPTIONS);
}

export async function forgetGateScan(slot: string): Promise<void> {
  if (!native) return;
  await SecureStore.deleteItemAsync(slot, OPTIONS);
  const index = await readIndex();
  if (index.includes(slot)) await SecureStore.setItemAsync(INDEX, JSON.stringify(index.filter((x) => x !== slot)), OPTIONS);
}

/** How many scans still wait for a confirmation. Asked at sign-out, so that none disappears without a word. */
export async function countGateScans(): Promise<number> { return native ? (await readIndex().catch(() => [] as string[])).length : 0; }

/** Removes every saved scan on this handset. `extra` covers the slot of the current session in case it predates the index. */
export async function clearAllGateScans(extra?: string | null): Promise<void> {
  generation++;
  if (!native) return;
  const slots = new Set(await readIndex().catch(() => [] as string[]));
  if (extra) slots.add(extra);
  for (const slot of slots) await SecureStore.deleteItemAsync(slot, OPTIONS).catch(() => undefined);
  await SecureStore.deleteItemAsync(INDEX, OPTIONS);
}

/** Clears saved scans when the offline runtime reports that this device was wiped (server erase request or revocation). */
export function clearGateScansOnWipe(device: MobileOfflineDevice): () => void {
  let wiped = false;
  return device.subscribe(() => {
    void device.view().then((v) => {
      const now = v.indicator === 'WIPED';
      if (now && !wiped) void clearAllGateScans().catch(() => undefined);
      wiped = now;
    }).catch(() => undefined);
  });
}
