/**
 * The hospital's time zone for every page of the staff app (GET scheduling/facility/settings: {configured, timeZone, version}).
 * Until it is read, the install default of wire/util.ts stays; the phone's own zone is never used.
 */
import { getToken } from '../api/client';
import { setWireZone } from '../drawn/wire/util';
import { mx } from '../medicuria/gateway';

const AGAIN_MS = 60_000;
let readAt = 0;
let triedAt = 0;

/** Reads the setting, and keeps it for a minute; a refusal, a lost network or an unknown zone changes nothing and may be tried again. */
export async function refreshHospitalZone(): Promise<void> {
  if (Date.now() - readAt < AGAIN_MS) return;
  try {
    const { timeZone } = await mx.get<{ timeZone?: string }>('scheduling', 'scheduling/facility/settings');
    if (!timeZone) return;
    new Intl.DateTimeFormat('en-GB', { timeZone });
    setWireZone(timeZone);
    readAt = Date.now();
  } catch { /* the zone in use stays */ }
}

/** For pages that open often: only when signed in, and at most once a minute, so a zone changed on the settings page is followed without a restart. */
export async function followHospitalZone(): Promise<void> {
  if (Date.now() - triedAt < AGAIN_MS || !(await getToken().catch(() => null))) return;
  triedAt = Date.now();
  await refreshHospitalZone();
}
