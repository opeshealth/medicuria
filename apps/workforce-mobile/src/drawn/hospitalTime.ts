/**
 * Hospital time zone for the staff phone app. Reuses the existing facility setting m24.facilityTimeZone
 * (registers/facility-settings.d/gaps-forms.json), owned by scheduling (M02) and read from
 * GET /api/v1/scheduling/facility/settings. Until that answers, the install default Africa/Douala is used (AGENTS.md §4),
 * never the device's own zone.
 */
import { useEffect, useState } from 'react';
import { api } from '../api/client';

export const HOSPITAL_TIME_ZONE_SETTING = 'm24.facilityTimeZone';
export const DEFAULT_HOSPITAL_TIME_ZONE = 'Africa/Douala';

let cached: string | null = null;

function valid(z: unknown): z is string {
  if (typeof z !== 'string' || !z) return false;
  try { new Intl.DateTimeFormat('en-GB', { timeZone: z }); return true; } catch { return false; }
}

export function useHospitalTimeZone(): string {
  const [zone, setZone] = useState(cached ?? DEFAULT_HOSPITAL_TIME_ZONE);
  useEffect(() => {
    if (cached) return;
    let live = true;
    api.get<Record<string, unknown>>('/api/v1/scheduling/facility/settings')
      .then((s) => {
        const z = s?.[HOSPITAL_TIME_ZONE_SETTING] ?? s?.timeZone ?? s?.time_zone ?? s?.facilityTimeZone;
        if (valid(z)) { cached = z; if (live) setZone(z); }
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  return zone;
}

export function formatHospitalDate(d: Date, zone: string, fr: boolean, opts: Intl.DateTimeFormatOptions): string {
  try { return new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', { ...opts, timeZone: zone }).format(d); }
  catch { return new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', { ...opts, timeZone: DEFAULT_HOSPITAL_TIME_ZONE }).format(d); }
}
