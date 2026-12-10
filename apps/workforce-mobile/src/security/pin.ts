import { readKey, writeKey } from '../shell/storage';

/** Staff app-lock PIN (per device, cleared on sign-out). */
export const LOCK_PIN_KEY = 'opes.lock.pin';
const LOCK_ATTEMPTS_KEY = 'opes.lock.attempts';
/** Kiosk exit PIN (set by staff when the tablet is put in kiosk mode; survives sign-out). */
export const KIOSK_PIN_KEY = 'opes.kiosk.pin';
export const MAX_PIN_ATTEMPTS = 5;

export const isValidPin = (pin: string): boolean => /^\d{4,6}$/.test(pin);

export function getLockPin(): Promise<string | null> { return readKey(LOCK_PIN_KEY); }

export async function setLockPin(pin: string): Promise<void> {
  if (!isValidPin(pin)) throw new Error('PIN must be 4 to 6 digits');
  await writeKey(LOCK_PIN_KEY, pin);
  await writeKey(LOCK_ATTEMPTS_KEY, null);
}

export async function clearLockPin(): Promise<void> {
  await writeKey(LOCK_PIN_KEY, null);
  await writeKey(LOCK_ATTEMPTS_KEY, null);
}

export type PinCheck = { ok: true } | { ok: false; remaining: number };

/** Compares with the saved PIN and counts failures (persisted, so restarting the app does not reset them). */
export async function checkLockPin(pin: string): Promise<PinCheck> {
  const saved = await getLockPin();
  if (saved && pin === saved) {
    await writeKey(LOCK_ATTEMPTS_KEY, null);
    return { ok: true };
  }
  const used = (parseInt((await readKey(LOCK_ATTEMPTS_KEY)) ?? '0', 10) || 0) + 1;
  await writeKey(LOCK_ATTEMPTS_KEY, String(used));
  return { ok: false, remaining: Math.max(0, MAX_PIN_ATTEMPTS - used) };
}

export function getKioskPin(): Promise<string | null> { return readKey(KIOSK_PIN_KEY); }
export async function setKioskPin(pin: string | null): Promise<void> { await writeKey(KIOSK_PIN_KEY, pin); }
