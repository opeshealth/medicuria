/** After how many minutes the app locks itself: as the person chose, never longer than the hospital allows. */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/** Staff screen-saver timeout (minutes). Read by the lock. */
// The old name stays: phones already in use have their choice saved under it.
const KEY = 'opes.g9.lockMinutes';
/** The hospital's own lock time (setting m33.screenLock.idleMinutes), as last read by hospitalLock.ts. */
const HOSPITAL_KEY = 'medicuria.hospital.lockMinutes';
export const DEFAULT_LOCK_MINUTES = 2;
export const LOCK_CHOICES = [1, 2, 5, 10];

const webStore = (): Storage | undefined => (globalThis as { localStorage?: Storage }).localStorage;

async function read(key: string): Promise<number | null> {
  try {
    const raw = Platform.OS === 'web' ? webStore()?.getItem(key) : await SecureStore.getItemAsync(key);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}
async function write(key: string, n: number): Promise<void> {
  const v = String(Math.max(1, Math.round(n)));
  try {
    if (Platform.OS === 'web') webStore()?.setItem(key, v);
    else await SecureStore.setItemAsync(key, v);
  } catch {
    /* ignore storage failures */
  }
}

/** The person's choice, cut to the hospital's time. */
export async function getLockMinutes(): Promise<number> {
  const [own, hospital] = await Promise.all([read(KEY), read(HOSPITAL_KEY)]);
  return Math.min(own ?? DEFAULT_LOCK_MINUTES, hospital ?? Infinity);
}
/** The times a person may choose from: those the hospital allows, and the hospital's own time when it lies between them. */
export async function getLockChoices(): Promise<number[]> {
  const hospital = await read(HOSPITAL_KEY);
  if (!hospital) return LOCK_CHOICES;
  const longest = Math.min(hospital, LOCK_CHOICES[LOCK_CHOICES.length - 1]);
  return [...new Set([...LOCK_CHOICES.filter((n) => n <= longest), longest])];
}

export const setLockMinutes = (n: number): Promise<void> => write(KEY, n);
export const setHospitalLockMinutes = (n: number): Promise<void> => write(HOSPITAL_KEY, n);
