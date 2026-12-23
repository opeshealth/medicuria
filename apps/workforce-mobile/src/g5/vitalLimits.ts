/**
 * The limits for typed vital signs, the same as the triage page of the computer (apps/web/lib/triage-vitals.mjs VITAL_FIELDS and canConfirm);
 * tests/vital-limits.test.mjs fails when the two differ. They only catch a slip of the finger: the triage service itself sets no limits.
 */
export const VITAL_LIMITS = {
  temp: [30, 45], pulse: [20, 300], bp_sys: [40, 300], bp_dia: [20, 200], spo2: [50, 100], rr: [4, 80], pain: [0, 10], weight: [0.3, 400], height: [20, 250],
} as const satisfies Record<string, readonly [number, number]>;
export type VitalKey = keyof typeof VITAL_LIMITS;

const CONFIRMABLE: readonly VitalKey[] = ['bp_sys', 'bp_dia', 'pulse', 'rr', 'spo2', 'temp'];
export const insideLimits = (k: VitalKey, n: number): boolean => n >= VITAL_LIMITS[k][0] && n <= VITAL_LIMITS[k][1];
/** A real reading can lie outside (a very cold patient, a pulse of 0): the person may then confirm it. Weight and height never; a saturation never above 100. */
export const canConfirm = (k: VitalKey, n: number): boolean =>
  CONFIRMABLE.includes(k) && n >= 0 && n < 1000 && (k === 'temp' || Number.isInteger(n)) && !insideLimits(k, n) && !(k === 'spo2' && n > 100);
