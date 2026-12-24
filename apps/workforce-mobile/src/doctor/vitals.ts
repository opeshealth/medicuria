/** The vital signs the doctor sees beside the patient: read from the triage record, and when a value is said to be high or low. No React Native here, so node can test it. */

import { currentRequestLanguage } from '../api/client';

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
/** Outside the usual range, in words: oxygen is "low", everything else "high". `key` is the tile's. */
export function vitalFlag(key: string, value: string | null | undefined, age?: number | null): 'high' | 'low' | null {
  const n = Number(value);
  if (!value || Number.isNaN(n)) return null;
  const child = typeof age === 'number' && age < CHILD;
  if (key === 'spo2') return n < 94 ? 'low' : null;
  if (key === 'temp') return n >= 37.5 ? 'high' : null;
  if (key === 'bp') return n >= 140 ? 'high' : null;
  if (key === 'hr') return !child && n > 100 ? 'high' : null;
  if (key === 'rr') return !child && n > 20 ? 'high' : null;
  return null;
}
export const flagWord = (flag: 'high' | 'low') => { const fr = currentRequestLanguage() === 'fr'; return flag === 'low' ? (fr ? 'basse' : 'low') : fr ? 'élevé' : 'high'; };
