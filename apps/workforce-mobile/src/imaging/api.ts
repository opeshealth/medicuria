/**
 * Imaging (radiology and echography) on the phone, wired to clinical-core ImagingHttpHandler
 * (services/clinical-core/src/main/java/org/medicuria/imaging/ImagingHttpHandler.java) and ImagingJdbc.
 * Paths go through the mobile gateway: mx('clinical', 'imaging/...') -> clinical/api/v1/imaging/...
 * The handler refuses query strings and unknown body keys (400 invalid_request), so bodies carry exactly the listed fields.
 * Every command carries commandId = Idempotency-Key, so a retried tap is replayed by the server, never duplicated.
 * Nothing is decided here: screening, separation of duties (no self-verification), templates and PACS launch are the service's checks.
 */
import { idempotencyKey, mx, seg } from '../medicuria/gateway';
import type { ArrivalScreening } from './words';

const I = 'imaging';

export type Worklist = 'requests' | 'screening' | 'schedule' | 'acquisition' | 'verification' | 'results';

/** REQ_COLS of ImagingJdbc, camel-cased by the service. */
export interface ImagingRequestRow {
  requestId: string; accessionNumber: string | null; patientId: string; encounterId: string | null; requesterId: string | null;
  procedureSystem: string | null; procedureCode: string | null; procedureDisplay: string | null; modalityCode: string | null; priority: string | null;
  indication: string | null; contrastRequired: boolean | null; screeningState: string | null; lifecycleState: string | null; version: number;
  cancelledAt: string | null; cancelReasonCode: string | null; createdAt: string | null; updatedAt: string | null; worklistStudyUid?: string | null;
  /** Payment before the examination, said by the service while it is not done: holds is never true for an admitted or emergency patient. */
  arrivedAt?: string | null; paymentState?: string | null; paysLater?: boolean | null; paymentHolds?: boolean | null;
}
/** Verification worklist row: SUBMITTED report versions. */
export interface VerificationRow {
  versionId: string; requestId: string; accessionNumber: string | null; patientId: string; procedureDisplay: string | null; versionNo: number; kind: string;
  authorId: string | null; submittedAt: string | null; criticalFinding: boolean | null; rowVersion: number;
}
/** Results worklist row: latest VERIFIED version not yet acknowledged by the requester. */
export interface ResultRow {
  requestId: string; accessionNumber: string | null; patientId: string; procedureDisplay: string | null; modalityCode: string | null; versionId: string;
  versionNo: number; kind: string; amendmentReasonCode: string | null; criticalFinding: boolean | null; verifiedAt: string | null;
}
export type WorklistRow = ImagingRequestRow | VerificationRow | ResultRow;

/** GET imaging/worklists/{name} -> {items} (imaging:read). */
export async function worklist<T extends WorklistRow = WorklistRow>(name: Worklist): Promise<T[]> {
  return (await mx.get<{ items?: T[] }>('clinical', `${I}/worklists/${seg(name)}`)).items ?? [];
}

export interface ReportVersion {
  versionId: string; versionNo: number; kind: string; amendsVersionId: string | null; amendmentReasonCode: string | null; status: string;
  findings: string | null; impression: string | null; comparison: string | null; criticalFinding: boolean | null; criticalDefinitionId: string | null;
  authorId: string | null; authoredAt: string | null; submittedAt: string | null; verifiedBy: string | null; verifiedAt: string | null;
  returnedBy: string | null; returnedAt: string | null; returnReasonCode: string | null; rowVersion: number;
}
export interface Booking { bookingId: string; appointmentRef: string; resourceRef: string | null; startsAt: string | null; endsAt: string | null; status: string; bookedAt: string | null; releaseReasonCode: string | null }
export interface Acquisition {
  acquisitionId: string; outcome: string; modalityCode: string | null; studyInstanceUid: string | null; numberOfSeries: number; numberOfInstances: number;
  performedAt: string | null; contrastGiven: boolean | null; contrastAgent: string | null; contrastVolumeMl: string | null;
}
export interface ImagingEvent { seq: number; eventType: string; actorId: string | null; occurredAt: string | null }
export interface ImagingDetail extends ImagingRequestRow {
  bookings: Booking[]; acquisition: Acquisition | null; screeningReview: { decision: string; reasonCode: string; reviewedAt: string | null } | null;
  reports: ReportVersion[]; events: ImagingEvent[];
  /** The safety answers given with the request, and those asked and decided on arrival. */
  screeningAnswers?: Record<string, unknown> | null; arrivalScreenings?: ArrivalScreening[] | null;
}

/** GET imaging/requests/{id} (imaging:read). */
export async function requestDetail(requestId: string): Promise<ImagingDetail> {
  const d = await mx.get<ImagingDetail>('clinical', `${I}/requests/${seg(requestId)}`);
  return { ...d, bookings: d.bookings ?? [], reports: d.reports ?? [], events: d.events ?? [], acquisition: d.acquisition ?? null, screeningReview: d.screeningReview ?? null };
}

/** Governed configuration item (ImagingJdbc.listConfig). */
export interface ConfigItem { configId: string; configKind: string; configKey: string; version: number; status: string; content: Record<string, unknown> | null }
/** GET imaging/config/critical-finding-definitions -> ACTIVE definitions only (empty by default: then no definition is offered). */
export async function criticalDefinitions(): Promise<ConfigItem[]> {
  const r = await mx.get<{ items?: ConfigItem[] }>('clinical', `${I}/config/critical-finding-definitions`);
  return (r.items ?? []).filter((c) => c.status === 'ACTIVE');
}

// ------------------------------------------------------------------ commands

type Done = Record<string, unknown> & { replay?: boolean };
const post = <T = Done>(path: string, body: Record<string, unknown>, commandId: string) => mx.command<T>('clinical', 'POST', `${I}/${path}`, { commandId, ...body }, commandId);

/** POST requests/{id}/book {commandId, appointmentRef, expectedVersion} (imaging:schedule). appointmentRef is an M02 appointment id. */
export function book(requestId: string, appointmentRef: string, expectedVersion: number, commandId = idempotencyKey()) {
  return post(`requests/${seg(requestId)}/book`, { appointmentRef: appointmentRef.trim().toLowerCase(), expectedVersion }, commandId);
}

export const ACQUISITION_OUTCOMES = ['COMPLETED', 'PARTIAL'] as const;
export interface AcquireInput {
  outcome: (typeof ACQUISITION_OUTCOMES)[number]; numberOfSeries: number; numberOfInstances: number; performedAt: Date; identityConfirmed: boolean;
  studyInstanceUid?: string; contrastGiven?: boolean; contrastAgent?: string; contrastVolumeMl?: string;
}
/** POST requests/{id}/acquire (imaging:acquire). Study UID defaults to the scanner worklist one when left out. */
export function acquire(requestId: string, a: AcquireInput, expectedVersion: number, commandId = idempotencyKey()) {
  const uid = a.studyInstanceUid?.trim();
  const agent = a.contrastAgent?.trim();
  const vol = a.contrastVolumeMl?.trim();
  return post(`requests/${seg(requestId)}/acquire`, {
    outcome: a.outcome, numberOfSeries: a.numberOfSeries, numberOfInstances: a.numberOfInstances, performedAt: a.performedAt.toISOString(),
    identityConfirmed: a.identityConfirmed, expectedVersion,
    ...(uid ? { studyInstanceUid: uid } : {}),
    ...(a.contrastGiven !== undefined ? { contrastGiven: a.contrastGiven } : {}),
    ...(a.contrastGiven && agent ? { contrastAgent: agent } : {}),
    ...(a.contrastGiven && vol ? { contrastVolumeMl: vol } : {}),
  }, commandId);
}

/** POST requests/{id}/viewer-launch {commandId} (imaging:pacs-launch) -> {pacs:{available, reason, launchReference?}, study}. */
export interface ViewerLaunch { pacs: { available: boolean; reason: string | null; launchReference?: string }; study: Record<string, unknown> | null }
export function viewerLaunch(requestId: string, commandId = idempotencyKey()) {
  return post<ViewerLaunch>(`requests/${seg(requestId)}/viewer-launch`, {}, commandId);
}
/** Only an https address without credentials or fragment is opened (same rule as apps/web lib/imaging/proxy-policy pinnedViewer). */
export function safeViewerUrl(ref: unknown): string | null {
  if (typeof ref !== 'string') return null;
  try { const u = new URL(ref); return u.protocol === 'https:' && !u.username && !u.password && !u.hash ? u.toString() : null; } catch { return null; }
}

export const REVIEW_DECISIONS = ['APPROVED', 'DECLINED'] as const;
/** POST requests/{id}/screening-review {commandId, decision, reasonCode} (imaging:screening-review; refused for the requester). */
export function screeningReview(requestId: string, decision: string, reasonCode: string, commandId = idempotencyKey()) {
  return post(`requests/${seg(requestId)}/screening-review`, { decision, reasonCode }, commandId);
}

export interface ReportText { findings: string; impression: string; comparison: string; criticalFinding: boolean; criticalDefinitionId?: string | null }
const reportBody = (r: ReportText) => ({
  findings: r.findings, impression: r.impression, comparison: r.comparison, criticalFinding: r.criticalFinding,
  ...(r.criticalFinding && r.criticalDefinitionId ? { criticalDefinitionId: r.criticalDefinitionId } : {}),
});
/** POST requests/{id}/reports (imaging:report). With amends, an amendment of the latest VERIFIED version. */
export function draftReport(requestId: string, r: ReportText, amends?: { versionId: string; reasonCode: string }, commandId = idempotencyKey()) {
  return post(`requests/${seg(requestId)}/reports`, { ...reportBody(r), ...(amends ? { amendsVersionId: amends.versionId, amendmentReasonCode: amends.reasonCode } : {}) }, commandId);
}
/** POST reports/{id}/edit (imaging:report). */
export function editReport(versionId: string, r: ReportText, expectedRowVersion: number, commandId = idempotencyKey()) {
  return post(`reports/${seg(versionId)}/edit`, { ...reportBody(r), expectedRowVersion }, commandId);
}
/** POST reports/{id}/submit (imaging:report). */
export function submitReport(versionId: string, expectedRowVersion: number, commandId = idempotencyKey()) {
  return post(`reports/${seg(versionId)}/submit`, { expectedRowVersion }, commandId);
}
/** POST reports/{id}/verify (imaging:verify; the author is refused: separation_of_duties). */
export function verifyReport(versionId: string, expectedRowVersion: number, commandId = idempotencyKey()) {
  return post(`reports/${seg(versionId)}/verify`, { expectedRowVersion }, commandId);
}
/** POST reports/{id}/return {reasonCode} (imaging:verify; the author is refused). */
export function returnReport(versionId: string, reasonCode: string, expectedRowVersion: number, commandId = idempotencyKey()) {
  return post(`reports/${seg(versionId)}/return`, { reasonCode, expectedRowVersion }, commandId);
}

/** Reason codes offered on the phone; the service accepts any ^[A-Z][A-Z0-9_]{2,63}$ code and records it. */
export const RETURN_REASONS = ['CLARIFICATION_NEEDED', 'INCOMPLETE_REPORT', 'WRONG_STUDY_OR_PATIENT', 'OTHER'] as const;
export const REVIEW_REASONS = ['RISK_ACCEPTABLE', 'PRECAUTIONS_IN_PLACE', 'CONTRAINDICATED', 'ALTERNATIVE_EXAM_ADVISED'] as const;
export const AMEND_REASONS = ['ADDENDUM', 'CORRECTION'] as const;
