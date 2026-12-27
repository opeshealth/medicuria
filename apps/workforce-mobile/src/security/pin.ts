/** Rules for PINs, the kiosk's PIN and the sign-in name kept for the lock. */
import { readKey, writeKey } from '../shell/storage';

/**
 * What the lock page needs on this phone. The PIN is the person's own account PIN: the hospital checks it, and it is never kept here.
 * Kept until sign-out: the staff ID or e-mail typed at sign-in, with the person it belongs to, and the number of wrong tries.
 */
const NAME_KEY = 'medicuria.signin.name';
const TRIES_KEY = 'opes.lock.attempts';
/** The separate phone PIN of older versions: removed wherever it is still found. */
const OLD_PIN_KEY = 'opes.lock.pin';
/** Kiosk exit PIN (set by staff when the tablet is put in kiosk mode; survives sign-out). */
export const KIOSK_PIN_KEY = 'opes.kiosk.pin';
/** Wrong tries in a row at the lock page before the person is signed out, until the hospital's setting (m33.screenLock.unlockTries) has been read. */
export const MAX_PIN_ATTEMPTS = 5;
const HOSPITAL_TRIES_KEY = 'medicuria.hospital.unlockTries';
/** Keeps the hospital's number, as read by profile/hospitalLock.ts; it is no secret and stays after sign-out. */
export const setHospitalTries = (n: number): Promise<void> => writeKey(HOSPITAL_TRIES_KEY, String(n));

/** The kiosk PIN: 4 to 6 digits. */
export const isValidPin = (pin: string): boolean => /^\d{4,6}$/.test(pin);

export async function saveSignInName(person: string, typed: string): Promise<void> {
  await writeKey(NAME_KEY, JSON.stringify({ person, typed }));
}
/** What this person typed at sign-in; null after a sign-in on the web page, or when it belongs to somebody else. */
export async function readSignInName(person: string | number | null): Promise<string | null> {
  await writeKey(OLD_PIN_KEY, null);
  try {
    const v = JSON.parse((await readKey(NAME_KEY)) ?? 'null') as { person?: unknown; typed?: unknown } | null;
    return v && person != null && v.person === String(person) && typeof v.typed === 'string' && v.typed ? v.typed : null;
  } catch { return null; }
}

/** Counts a wrong try (kept, so restarting the app does not reset it) and answers how many are left. */
export async function countWrongTry(): Promise<number> {
  const used = (parseInt((await readKey(TRIES_KEY)) ?? '0', 10) || 0) + 1;
  await writeKey(TRIES_KEY, String(used));
  const most = parseInt((await readKey(HOSPITAL_TRIES_KEY)) ?? '', 10) || MAX_PIN_ATTEMPTS;
  return Math.max(0, most - used);
}
export const clearWrongTries = (): Promise<void> => writeKey(TRIES_KEY, null);

/** Sign-out: nothing of the lock page stays for the next person. */
export async function clearLockPin(): Promise<void> {
  await writeKey(NAME_KEY, null);
  await writeKey(OLD_PIN_KEY, null);
  await clearWrongTries();
}

export function getKioskPin(): Promise<string | null> { return readKey(KIOSK_PIN_KEY); }
export async function setKioskPin(pin: string | null): Promise<void> { await writeKey(KIOSK_PIN_KEY, pin); }
