/** After how many minutes the app locks itself, as the person chose. */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/** Staff screen-saver timeout (minutes). Read by the lock. */
// The old name stays: phones already in use have their choice saved under it.
const KEY = 'opes.g9.lockMinutes';
export const DEFAULT_LOCK_MINUTES = 2;
export const LOCK_CHOICES = [1, 2, 5, 10];

const webStore = (): Storage | undefined => (globalThis as { localStorage?: Storage }).localStorage;

export async function getLockMinutes(): Promise<number> {
  try {
    const raw = Platform.OS === 'web' ? webStore()?.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : DEFAULT_LOCK_MINUTES;
  } catch {
    return DEFAULT_LOCK_MINUTES;
  }
}

export async function setLockMinutes(n: number): Promise<void> {
  const v = String(Math.max(1, Math.round(n)));
  try {
    if (Platform.OS === 'web') webStore()?.setItem(KEY, v);
    else await SecureStore.setItemAsync(KEY, v);
  } catch {
    /* ignore storage failures */
  }
}
