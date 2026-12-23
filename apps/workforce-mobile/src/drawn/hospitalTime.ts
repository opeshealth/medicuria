/**
 * The hospital's time zone on the pages that print a date. The setting itself is read in one place, hospital/zone.ts;
 * until it answers the install default Africa/Douala is used (AGENTS.md §4), never the device's own zone.
 */
import { useEffect, useState } from 'react';
import { refreshHospitalZone } from '../hospital/zone';
import { wireZone } from './wire/util';

export const DEFAULT_HOSPITAL_TIME_ZONE = 'Africa/Douala';

export function useHospitalTimeZone(): string {
  const [zone, setZone] = useState(wireZone());
  useEffect(() => {
    let live = true;
    void refreshHospitalZone().then(() => { if (live) setZone(wireZone()); });
    return () => { live = false; };
  }, []);
  return zone;
}

export function formatHospitalDate(d: Date, zone: string, fr: boolean, opts: Intl.DateTimeFormatOptions): string {
  try { return new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', { ...opts, timeZone: zone }).format(d); }
  catch { return new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', { ...opts, timeZone: DEFAULT_HOSPITAL_TIME_ZONE }).format(d); }
}
