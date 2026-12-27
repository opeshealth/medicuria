/** Follows the hospital's screen lock (GET screen-lock at the mobile gateway): the person's own time is never longer, and the wrong PINs allowed are the same as on the web. */
import { api, getToken } from '../api/client';
import { setHospitalTries } from '../security/pin';
import { setHospitalLockMinutes } from './prefs';

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1;

const FRESH_MS = 5 * 60_000;
let triedAt = 0;

/** At most once in five minutes, and only when signed in. Without an answer the last known time stays. */
export async function followHospitalLock(): Promise<void> {
  if (Date.now() - triedAt < FRESH_MS || !(await getToken().catch(() => null))) return;
  triedAt = Date.now();
  try {
    const { idleMinutes, unlockTries } = await api.get<{ idleMinutes?: unknown; unlockTries?: unknown }>('screen-lock');
    if (whole(idleMinutes)) await setHospitalLockMinutes(idleMinutes);
    if (whole(unlockTries)) await setHospitalTries(unlockTries);
  } catch { /* the time in use stays */ }
}
