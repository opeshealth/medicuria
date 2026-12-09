// SM-04: the one place that keeps an unconfirmed gate scan in device secure storage, and the one place that clears it.
// A scan is saved per user, site and handset so that only an explicit retry resubmits it with the same idempotency key.
// It must not outlive the person who made it: sign-out and any device wipe or revocation remove every saved scan.
// Session expiry does NOT clear it, so the same person can sign in again and retry with the same key (one key per intent).
import * as SecureStore from 'expo-secure-store';
import type { MobileController, Status } from '../../packages/mobile-runtime/src/index';
import type { MobileOfflineDevice } from '../../packages/offline-device-sdk/src/index';

/** Lists every slot that may still hold a scan, so the slots can be found again after the session fields are cleared. */
const INDEX = 'attendance_v1.pending_index';
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
/** Bumped by every clear. A write that started before a clear (an in-flight retry) is dropped instead of bringing the scan back. */
let generation = 0;

export function gateScanSlot(userId: string | null, scope: string | null, deviceId: string | null): string {
 return ['attendance_v1', userId, scope, deviceId].map(x => encodeURIComponent(x ?? '').replace(/%/g, '_')).join('.');
}
export function gateScanGeneration(): number { return generation; }

async function readIndex(): Promise<string[]> {
 const raw = await SecureStore.getItemAsync(INDEX, OPTIONS);
 if (!raw) return [];
 try { const list: unknown = JSON.parse(raw); return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && x.startsWith('attendance_v1.')) : []; }
 catch { return []; }
}

/** Saves the scan only if no clear happened since the caller's screen opened (`since` = gateScanGeneration() at mount). */
export async function saveGateScan(slot: string, value: string, since: number): Promise<void> {
 if (since !== generation) return;
 const index = await readIndex();
 if (!index.includes(slot)) await SecureStore.setItemAsync(INDEX, JSON.stringify([...index, slot]), OPTIONS);
 if (since !== generation) return;
 await SecureStore.setItemAsync(slot, value, OPTIONS);
}

export async function forgetGateScan(slot: string): Promise<void> {
 await SecureStore.deleteItemAsync(slot, OPTIONS);
 const index = await readIndex();
 if (index.includes(slot)) await SecureStore.setItemAsync(INDEX, JSON.stringify(index.filter(x => x !== slot)), OPTIONS);
}

/** Removes every saved scan on this handset. `extra` covers the slot of the current session in case it predates the index. */
export async function clearAllGateScans(extra?: string | null): Promise<void> {
 generation++;
 const slots = new Set(await readIndex().catch(() => [] as string[]));
 if (extra) slots.add(extra);
 for (const slot of slots) await SecureStore.deleteItemAsync(slot, OPTIONS).catch(() => undefined);
 await SecureStore.deleteItemAsync(INDEX, OPTIONS);
}

const SIGNED_OUT: readonly Status[] = ['SIGNED_OUT', 'NOT_CONFIGURED'];
/**
 * Clears saved scans when the controller reports an explicit sign-out (SIGNED_OUT or NOT_CONFIGURED with no error, coming from
 * another state) or a revoked device. Session expiry and sign-in failures carry an error code and keep the scan for a retry.
 */
export function clearGateScansOnSignOut(controller: MobileController): () => void {
 let previous = controller.snapshot();
 return controller.subscribe(() => {
  const next = controller.snapshot(), before = previous;
  previous = next;
  if (next.status === before.status) return;
  const signedOut = SIGNED_OUT.includes(next.status) && next.error === null && !SIGNED_OUT.includes(before.status);
  if (signedOut || next.status === 'DEVICE_REVOKED') void clearAllGateScans(gateScanSlot(before.userId, before.scope, before.deviceId)).catch(() => undefined);
 });
}

/** Clears saved scans when the offline runtime reports that this device was wiped (server erase request or revocation). */
export function clearGateScansOnWipe(device: MobileOfflineDevice): () => void {
 let wiped = false;
 return device.subscribe(() => {
  void device.view().then(v => {
   const now = v.indicator === 'WIPED';
   if (now && !wiped) void clearAllGateScans().catch(() => undefined);
   wiped = now;
  }).catch(() => undefined);
 });
}
