/**
 * M06 vital-sign correction on the phone, mirroring web M06-S02/S05 (apps/web/lib/longitudinal-observation-lifecycle.mjs, ObservationLifecycle).
 * Reads: GET clinical/patients/{p}/encounters/{e}/observations?code= (one call per vital-sign code; the service needs a code).
 * Writes are ObservationActions encounter commands (expectedRevision read from summary before each):
 *   correct: capture_correction(observationId, priorId, code, unit, value, measuredAt) -> add_metadata(key "correction-reason")
 *            -> attach_source(MANUAL_ENTRY) -> request_verification; a different person then verify_correction (observation.verify)
 *   entered in error: invalidate(observationId, reason) (observation.invalidate)
 * The service re-validates every value and decides who may verify (never the author).
 */
import { unanswered } from '../api/intents';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';
import { encounterCommand, summary } from '../doctor/consultEncounter';
import { OBS } from '../triage/triageFlow';

export interface Reading { id: string; code: string; value: string; unit: string; measuredAt: string; status: string; replaces: string | null; sourceType: string }

/** The vital signs that are figures, so that a corrected figure can replace them. */
export const VITAL_CODES: string[] = [...Object.values(OBS).map((o) => o.code), 'SPO2_ROOM_AIR', 'SPO2_ON_OXYGEN'];
const base = (p: string, e: string) => `clinical/patients/${seg(p)}/encounters/${seg(e)}`;

/** Recent readings of every vital-sign code, newest first. */
export async function readings(p: string, e: string): Promise<Reading[]> {
  const pages = await Promise.all(VITAL_CODES.map((code) => mx.get<{ observations: Reading[] }>('clinical', `${base(p, e)}/observations`, { code, limit: 20 }).then((r) => r.observations ?? [])));
  return pages.flat().sort((x, y) => y.measuredAt.localeCompare(x.measuredAt));
}

async function run(p: string, e: string, steps: [string, Record<string, string>][]): Promise<void> {
  for (const [op, inputs] of steps) await encounterCommand(p, e, (await summary(p, e)).revision, op, inputs);
}

/** Corrections begun and not finished, with the next step: a retry goes on from there, it never starts a second correction. */
const begun = new Map<string, { observationId: string; next: number }>();

/** Records a corrected value replacing `prior`, with the reason, and asks a second person to verify it. */
export async function correctReading(p: string, e: string, prior: Reading, value: string, reason: string, measuredAt: string): Promise<void> {
  const key = JSON.stringify([p, e, prior.id, value, reason, measuredAt]);
  const work = begun.get(key) ?? { observationId: idempotencyKey().toLowerCase(), next: 0 };
  begun.set(key, work);
  const { observationId } = work;
  const steps: [string, Record<string, string>][] = [
    ['observation.capture_correction', { observationId, priorId: prior.id, code: prior.code, unit: prior.unit, value, measuredAt }],
    ['observation.add_metadata', { observationId, key: 'correction-reason', metadata: reason }],
    ['observation.attach_source', { observationId, source: 'MANUAL_ENTRY' }],
    ['observation.request_verification', { observationId }],
  ];
  try {
    while (work.next < steps.length) { await run(p, e, [steps[work.next]]); work.next++; }
    begun.delete(key);
  } catch (err) {
    if (work.next === 0 && !unanswered(err)) begun.delete(key);
    throw err;
  }
}
export const verifyCorrection = (p: string, e: string, observationId: string) => run(p, e, [['observation.verify_correction', { observationId }]]);
export const markInError = (p: string, e: string, observationId: string, reason: string) => run(p, e, [['observation.invalidate', { observationId, reason }]]);
