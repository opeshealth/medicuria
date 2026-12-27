/** The vital signs the doctor sees beside the patient: read from the triage record, and when a value is said to be high or low. No React Native here, so node can test it. */

import { currentRequestLanguage } from '../api/client';
import { mx } from '../medicuria/gateway';

/** The hospital's codes (src/triage/triageFlow OBS and the two oxygen codes) under the names the tiles look for. */
const NAME: Record<string, string> = {
  BODY_TEMPERATURE: 'temp', HEART_RATE: 'pulse', BP_SYSTOLIC: 'bp_sys', BP_DIASTOLIC: 'bp_dia', RESPIRATORY_RATE: 'rr', BODY_WEIGHT: 'weight',
  SPO2_ROOM_AIR: 'spo2', SPO2_ON_OXYGEN: 'spo2',
};
export interface Taken { code: string; value: string | number; unit?: string | null; takenAt?: string | null }

/** The latest value of each sign, without its unit (the tile adds it). Null when triage measured none of them. */
export function fromObservations(list: Taken[] | null | undefined): Record<string, string> | null {
  const out: Record<string, string> = {};
  for (const o of [...(list ?? [])].sort((a, b) => Date.parse(a.takenAt ?? '') - Date.parse(b.takenAt ?? '') || 0)) if (NAME[o.code]) out[NAME[o.code]] = String(o.value);
  return Object.keys(out).length ? out : null;
}

/** Under this age a fast pulse and fast breathing are normal, so the adult limits say nothing. */
const CHILD = 12;
/** The hospital's own usual ranges by age (setting m03.triage.vitalRanges, "SIGN:fromMonths:toMonths:low:high"), as the web reads them. A hospital that set none gets the limits below. */
let ranges: string[] = [];
let readAt = 0;
/** Reads the hospital's ranges, at most once a minute. When they cannot be read the last known ones stay. */
export async function followVitalRanges(): Promise<void> {
  if (Date.now() - readAt < 60_000) return;
  readAt = Date.now();
  try {
    const { vitalRanges } = await mx.get<{ vitalRanges?: unknown }>('clinical', 'triage/consultation-arrivals/settings');
    if (Array.isArray(vitalRanges)) setVitalRanges(vitalRanges.filter((x): x is string => typeof x === 'string'));
  } catch { /* the ranges in use stay */ }
}
export const setVitalRanges = (lines: string[]) => { ranges = lines; };
const SIGN: Record<string, string> = { spo2: 'SPO2', temp: 'TEMP', bp: 'BPS', hr: 'HR', rr: 'RR' };
/** The hospital's line for this sign and age, or null. An age that is not recorded reads as adult. The lines for pregnancy are left out: this page does not know it. */
function hospitalRange(key: string, age?: number | null): [number, number] | null {
  const months = typeof age === 'number' ? age * 12 : 13 * 12;
  for (const line of ranges) {
    const [sign, from, to, low, high] = line.split(':');
    if (sign === SIGN[key] && from !== 'PREGNANT' && months >= Number(from) && months < Number(to)) return [Number(low), Number(high)];
  }
  return null;
}
/** Outside the usual range, in words. Without a range of the hospital the limits below count. `key` is the tile's. */
export function vitalFlag(key: string, value: string | null | undefined, age?: number | null): 'high' | 'low' | null {
  const n = Number(value);
  if (!value || Number.isNaN(n)) return null;
  const own = hospitalRange(key, age);
  if (own) return n < own[0] ? 'low' : n > own[1] ? 'high' : null;
  const child = typeof age === 'number' && age < CHILD;
  // Oxygen and temperature: the range of the web at every age (lib/triage/vital-range.mjs), so the same reading is flagged on both.
  if (key === 'spo2') return n < 95 ? 'low' : null;
  if (key === 'temp') return n > 37.9 ? 'high' : n < 36 ? 'low' : null;
  if (key === 'bp') return n >= 140 ? 'high' : null;
  if (key === 'hr') return !child && n > 100 ? 'high' : null;
  if (key === 'rr') return !child && n > 20 ? 'high' : null;
  return null;
}
export const flagWord = (flag: 'high' | 'low') => { const fr = currentRequestLanguage() === 'fr'; return flag === 'low' ? (fr ? 'basse' : 'low') : fr ? 'élevé' : 'high'; };
