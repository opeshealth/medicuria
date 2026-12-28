/**
 * Theatre / caesarean section (M14), the same calls the web makes (apps/web/components/surgery-and-theatre/M14Workbench.tsx, apps/web/lib/surgery-and-theatre/theatre-workflow.ts).
 * Server: services/operations-core/.../M14Api.java, M14Service.java, M14OperativeSummaryApi.java, M14OperativeSummaryService.java.
 *
 *  GET  operations/M14/config                       (m14:read)   approved facility configuration (checklist items, emergency reasons...)
 *  GET  operations/M14/cases?state&from&to&limit    (m14:read)   from/to are ISO instants on scheduledStart; limit 1..200
 *  GET  operations/M14/cases/{id}                   (m14:read)   case, checklist answers, phaseStatus, consent proofs, exceptions, readiness...
 *  POST operations/M14/cases/{id}/checklist         (m14:checklist)  {commandId, phase SIGN_IN|TIME_OUT|SIGN_OUT, itemCode, result CONFIRMED|NOT_APPLICABLE, note}
 *                                                    NOT_APPLICABLE needs a note; the item must be configured for the phase and the case state must allow it.
 *  POST operations/M14/cases/{id}/readiness         (m14:readiness)  {commandId, expectedVersion, identityConfirmed=true, confirmedLaterality,
 *                                                    exactly one of consentProofId / consentExceptionId (usableConsentExceptions), investigationsNote?, equipmentNote?}; case must be BOOKED.
 *  POST operations/M14/cases/{id}/exceptions        (m14:perform, m14:anaesthesia or m14:emergency_record) {commandId, scope CONSENT|CHECKLIST, phase (only for CHECKLIST), reasonCode, rationale}
 *                                                    only an open EMERGENCY-priority case; stays PENDING until a different person approves.
 *  POST operations/M14/cases/{id}/exception-approvals (m14:emergency_approve) {commandId, exceptionId, note (needed for a consent exception)}; never the person who recorded it.
 *  GET  operations/M14/cases/{id}/operative-summary (m14:read)   summary version and verified signatures. Signing (m14:sign) needs a
 *                                                    signing-key attestation the phone cannot produce, so it is shown read-only here.
 * Every command carries a commandId (idempotency key); a retry of the same command reuses it.
 */
import { mx, seg } from '../medicuria/gateway';

export type Phase = 'SIGN_IN' | 'TIME_OUT' | 'SIGN_OUT';
export const PHASES: Phase[] = ['SIGN_IN', 'TIME_OUT', 'SIGN_OUT'];
export const LATERALITY = ['LEFT', 'RIGHT', 'BILATERAL', 'MIDLINE', 'NOT_APPLICABLE'] as const;

export type CaseRow = {
  caseId: string; patientRef: string; procedureCode: string; laterality: string; surgeonId: string; priority: string; roomCode: string | null;
  scheduledStart: string | null; scheduledEnd: string | null; state: string; version: number; signIn?: string; readinessConfirmed?: boolean;
  resourceNeeds?: string | null; cancelReason?: string | null;
  /** When an emergency took the room: the planned time and room no longer stand until the case is booked again. */
  displacedAt?: string | null;
  /** The registry says the patient has died: the lists say so, a person cancels. */
  patientDeceased?: boolean;
};
export const DECEASED = 'Patient deceased|Patient décédé' as const;
export const needsNewTime = (c: CaseRow): boolean => !!c.displacedAt && ['PROPOSED', 'BOOKED', 'PRE_OP_VERIFIED'].includes(c.state);
export type ConfigRow = { kind: string; code: string; phase: string | null; labelEn: string; labelFr: string; requiresLaterality: boolean; status: string };
export type ChecklistAnswer = { phase: string; itemCode: string; result: string; note: string | null; recordedBy: string; recordedAt: string };
export type ConsentProof = { proofId: string; externalRef: string; issuerRef: string; validFrom: string; validUntil: string | null; revokedAt: string | null };
export type Exception = { exceptionId: string; scope: 'CONSENT' | 'CHECKLIST'; phase: string | null; reasonCode: string; rationale: string; recordedBy: string; approvedBy: string | null };
export type Readiness = { reviewId: string; reviewerId: string; confirmedLaterality: string; reviewedAt: string };
export type Details = {
  case: CaseRow; checklist: ChecklistAnswer[]; phaseStatus: Record<string, string>; consentProofs: ConsentProof[]; exceptions: Exception[];
  /** The hospital lets an emergency go on with a consent exception that the second person confirms afterwards (setting, on by default). */
  exceptionBeforeConfirmation?: boolean;
  /** The hospital asks for the readiness check (setting theatre_readiness_check, on by default). Only false means it does not. */
  readinessCheckRequired?: boolean;
  readiness: Readiness[]; outcome: { completedAt: string; summary: string } | null;
};
export type OperativeSummary = {
  caseId: string; surgeonId: string; mine: boolean; canPrepare: boolean;
  current: { version: number; language: string; preparedAt: string; contentDigest: string } | null;
  signatures: unknown[] | null;
};

const BASE = 'operations/M14';

export const getConfig = () => mx.get<ConfigRow[]>('operations', `${BASE}/config`);
export const listCases = (p: { state?: string; from?: string; to?: string; limit?: number }) =>
  mx.get<CaseRow[]>('operations', `${BASE}/cases`, { state: p.state, from: p.from, to: p.to, limit: p.limit ?? 100 });
export const getCase = (id: string) => mx.get<Details>('operations', `${BASE}/cases/${seg(id)}`);
export const getOperativeSummary = (id: string) => mx.get<OperativeSummary>('operations', `${BASE}/cases/${seg(id)}/operative-summary`);

export const recordChecklist = (id: string, b: { phase: Phase; itemCode: string; result: 'CONFIRMED' | 'NOT_APPLICABLE'; note?: string }, commandId: string) =>
  mx.command('operations', 'POST', `${BASE}/cases/${seg(id)}/checklist`, { ...b, commandId }, commandId);

export const confirmReadiness = (id: string, b: {
  expectedVersion: number; confirmedLaterality: string; consentProofId?: string; consentExceptionId?: string; investigationsNote?: string; equipmentNote?: string;
}, commandId: string) =>
  mx.command('operations', 'POST', `${BASE}/cases/${seg(id)}/readiness`, { ...b, identityConfirmed: true, commandId }, commandId);

/** The hospital does not ask for the readiness check: the theatre nurse or the surgeon marks the case ready alone. Refused while the check is on. */
export const markReady = (id: string, expectedVersion: number, commandId: string) =>
  mx.command('operations', 'POST', `${BASE}/cases/${seg(id)}/readiness`, { withoutCheck: true, expectedVersion, commandId }, commandId);

export const recordException = (id: string, b: { scope: 'CONSENT' | 'CHECKLIST'; phase?: Phase; reasonCode: string; rationale: string }, commandId: string) =>
  mx.command<{ exceptionId: string; status: string }>('operations', 'POST', `${BASE}/cases/${seg(id)}/exceptions`, { ...b, commandId }, commandId);

/** `note`: the second person's words. The service refuses a consent exception without them. */
export const approveException = (id: string, exceptionId: string, commandId: string, note?: string) =>
  mx.command('operations', 'POST', `${BASE}/cases/${seg(id)}/exception-approvals`, { exceptionId, ...(note ? { note } : {}), commandId }, commandId);

/** Approved checklist items for one phase, in the configured (code) order the web uses. */
export const itemsForPhase = (config: ConfigRow[], phase: Phase) =>
  config.filter((c) => c.kind === 'CHECKLIST_ITEM' && c.phase === phase && c.status === 'ACTIVE').sort((a, b) => a.code.localeCompare(b.code));
export const activeOf = (config: ConfigRow[], kind: string) =>
  config.filter((c) => c.kind === kind && c.status === 'ACTIVE').sort((a, b) => a.code.localeCompare(b.code));
/** Consent exceptions the readiness check accepts now: confirmed ones, and waiting ones when the hospital allows the confirmation afterwards. */
export const usableConsentExceptions = (d: Pick<Details, 'exceptions' | 'exceptionBeforeConfirmation'>) =>
  d.exceptions.filter((e) => e.scope === 'CONSENT' && (!!e.approvedBy || d.exceptionBeforeConfirmation === true));
/** The service answers OK for a finished checklist phase. */
export const phaseDone = (status: string | undefined) => status === 'OK' || status === 'COMPLETE';
/** Consent proofs still usable: not revoked and not expired at `now`. The server re-checks this. */
export const liveProofs = (proofs: ConsentProof[], now: number) =>
  proofs.filter((p) => !p.revokedAt && (!p.validUntil || Date.parse(p.validUntil) > now) && Date.parse(p.validFrom) <= now);
