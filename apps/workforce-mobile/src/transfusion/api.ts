/**
 * Blood transfusion at the bedside (M15-S05 / M15-S06), the same calls the web makes (apps/web/lib/blood-bank/client.ts, BloodBankWorkbench.tsx).
 * Server: services/operations-core/.../blood/BloodApi.java, BloodStore.java, BloodWorkflow.java.
 *
 *  GET  operations/M15/units?state=ISSUED|ADMINISTERED     (m15:read)
 *  GET  operations/M15/units/{id}                           (m15:read)
 *  GET  operations/M15/units/{id}/transfusion               (m15:read) START / OBSERVATION / REACTION / REACTION_REVIEW / COMPLETE events
 *  GET  operations/M15/open-reactions                       (m15:read)
 *  POST operations/M15/units/{id}/actions  {action, expectedVersion, commandId, ...}
 *    BEDSIDE_CHECK        m15:bedside_verify  ISSUED        scannedUnitRef + scannedPatientRef. Two PASS checks by two DIFFERENT people are needed;
 *                                                          a mismatch is recorded, escalated and answered 409 bedside_identity_mismatch (hard stop).
 *    ADMINISTER           m15:administer      ISSUED        refused until two independent checks passed and the lab evidence is still live.
 *    RECORD_OBSERVATION   m15:monitor         ADMINISTERED  observationCode (+ observationRef)
 *    REPORT_REACTION      m15:monitor         ADMINISTERED  reaction {category, severity, signs, onsetAt, transfusionStopped, note}
 *    REVIEW_REACTION      m15:reaction_review ADMINISTERED  review {imputability, category?, severity?, note?}; never the reporter.
 *    COMPLETE_TRANSFUSION m15:monitor         ADMINISTERED  volumeMl 1..2000; refused while a reaction is open.
 * Every command carries the unit's version (stale_version otherwise) and a commandId; retrying the same command reuses its key.
 */
import { mx, seg } from '../medicuria/gateway';

export type Reservation = {
  reservationId: string; patientRef: string; requestRef: string; status: string; reactionOpen: boolean; patientDeceased?: boolean;
  bedsideChecksPassed: number; issueReceiver: string | null; issuedAt: string | null;
};
export type Unit = {
  unitId: string; unitRef: string; productCode: string; groupCode: string; state: string; version: number; storageCode: string | null;
  receivedAt: string; expiresAt: string; expired: boolean; reservation: Reservation | null;
};
export type TxEvent = {
  kind: string; observationCode: string | null; observationRef: string | null; actorId: string; recordedAt: string;
  reactionCategory?: string | null; reactionSeverity?: string | null; reactionSigns?: string[] | null; reactionOnsetAt?: string | null;
  transfusionStopped?: boolean | null; imputability?: string | null; note?: string | null; volumeMl?: number | null;
};
export type OpenReaction = {
  unitId: string; unitRef: string; productCode: string; groupCode: string; patientRef: string; version: number; category: string | null;
  severity: string | null; transfusionStopped: boolean | null; onsetAt: string | null; reportedBy: string | null; reportedAt: string | null;
};
export type ReactionDetail = { category: string; severity: string; signs: string[]; onsetAt: string; transfusionStopped: boolean; note: string | null };
export type ReviewDetail = { imputability: string; category: string | null; severity: string | null; note: string | null };

export type Action =
  | { action: 'BEDSIDE_CHECK'; scannedUnitRef: string; scannedPatientRef: string }
  | { action: 'ADMINISTER' }
  | { action: 'RECORD_OBSERVATION'; observationCode: string; observationRef: string | null }
  | { action: 'REPORT_REACTION'; reaction: ReactionDetail }
  | { action: 'REVIEW_REACTION'; review: ReviewDetail }
  | { action: 'COMPLETE_TRANSFUSION'; volumeMl: number };

const B = 'operations/M15';
export const listUnits = (state: 'ISSUED' | 'ADMINISTERED') => mx.get<Unit[]>('operations', `${B}/units`, { state, limit: 200 });
export const getUnit = (id: string) => mx.get<Unit>('operations', `${B}/units/${seg(id)}`);
export const getEvents = (id: string) => mx.get<TxEvent[]>('operations', `${B}/units/${seg(id)}/transfusion`);
export const getOpenReactions = () => mx.get<OpenReaction[]>('operations', `${B}/open-reactions`);
/** One action on a unit at the version the screen shows. `key` is the commandId and Idempotency-Key; reuse it only to resend the same command. */
export const act = (unit: Pick<Unit, 'unitId' | 'version'>, body: Action, key: string) =>
  mx.command<Unit>('operations', 'POST', `${B}/units/${seg(unit.unitId)}/actions`, { ...body, expectedVersion: unit.version, commandId: key }, key);

// ---- same reference rules as the web and server
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const REF = /^[A-Za-z0-9_.:/-]{1,160}$/;

/**
 * Wristband scan, read exactly as apps/web/lib/blood-bank/bedside.ts: one full patient reference in the scan (bare, labelled or at the end of a link).
 * The whole hospital number (SPH-0000123, prefix included) stands for a patient only when it is the number the registry gave for exactly one of the
 * patients this screen has read. Any other number, a short record number, several references or none are never guessed: they are refused in words.
 */
const UUID_ANY = /[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}/gi;
/** One spelling of a whole number, so SPH-0000123, sph 123 and SPH123 are the same; '' for anything else. Without its dash, eight characters that could be a reference are not a number. */
function spelling(text: string): string {
  const flat = text.toUpperCase().replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, '');
  const m = /^([A-Z0-9]{1,6})-0*(\d{1,18})$/.exec(flat) ?? (/^[A-F0-9]{8}$/.test(flat) ? null : /^([A-Z]{1,6})0*(\d{1,18})$/.exec(flat));
  return m ? `${m[1]}|${m[2]}` : '';
}
export type WristbandRead = { kind: 'patient'; patientId: string } | { kind: 'recordNumberOnly' } | { kind: 'numberNotKnown' } | { kind: 'unreadable' } | { kind: 'empty' };
/** `known`: patient reference → hospital number, as the registry sent them for the patients on this screen. */
export function readWristband(scan: string, known: ReadonlyMap<string, string> = new Map()): WristbandRead {
  const raw = scan.trim();
  if (!raw) return { kind: 'empty' };
  if (raw.length > 512) return { kind: 'unreadable' };
  const found = [...new Set((raw.match(UUID_ANY) ?? []).map((x) => x.toLowerCase()))];
  if (found.length === 1) return { kind: 'patient', patientId: found[0] };
  if (found.length === 0 && /^[A-F0-9]{8}$/i.test(raw)) return { kind: 'recordNumberOnly' };
  const wanted = found.length === 0 ? spelling(raw) : '';
  if (wanted) {
    const hits = [...known].filter(([, number]) => spelling(number) === wanted);
    return hits.length === 1 ? { kind: 'patient', patientId: hits[0][0].toLowerCase() } : { kind: 'numberNotKnown' };
  }
  return { kind: 'unreadable' };
}
/** Short reference of a person who has no number here (staff). Patients: usePatientNumbers. */
export const shortRecord = (id: string) => id.slice(0, 8).toUpperCase();
/** "match" only when the full references are equal. Display aid only: the server makes the decision and records a mismatch. */
export function compareIdentity(reserved?: string | null, scanned?: string | null): 'match' | 'mismatch' | 'unknown' {
  if (!reserved || !scanned) return 'unknown';
  return reserved.toLowerCase() === scanned.toLowerCase() ? 'match' : 'mismatch';
}
