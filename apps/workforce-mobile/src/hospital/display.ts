/**
 * How the hospital writes a day, the name of its currency and how long a paused form is kept, for every page of the staff app
 * (GET operations/M29/facility-profile/display: any signed-in member may read it). Without an answer what is in use stays.
 */
import { getToken } from '../api/client';
import { setPausedFormHours } from '../drawn/paused';
import { setCurrency, setDayOrder } from '../drawn/wire/util';
import { mx } from '../medicuria/gateway';

const AGAIN_MS = 60_000;
let triedAt = 0;
type Display = { values?: { dateFormat?: unknown; defaultCurrency?: unknown }; pausedFormHours?: unknown };

/** Reads the profile now; a refusal, a lost network or an unknown value changes nothing. */
export async function refreshHospitalDisplay(): Promise<void> {
  try {
    const { values, pausedFormHours } = await mx.get<Display>('operations', 'operations/M29/facility-profile/display');
    const day = values?.dateFormat, money = values?.defaultCurrency;
    if (day === 'DD/MM/YYYY' || day === 'MM/DD/YYYY' || day === 'YYYY-MM-DD') setDayOrder(day);
    if (typeof money === 'string' && /^[A-Z]{3}$/.test(money)) setCurrency(money);
    if (typeof pausedFormHours === 'number') await setPausedFormHours(pausedFormHours);
  } catch { /* what is in use stays */ }
}

/** Only when signed in, and at most once a minute. */
export async function followHospitalDisplay(): Promise<void> {
  if (Date.now() - triedAt < AGAIN_MS || !(await getToken().catch(() => null))) return;
  triedAt = Date.now();
  await refreshHospitalDisplay();
}
