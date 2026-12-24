/**
 * Laboratory bench on the phone, wired to clinical-core LabHttpHandler (services/clinical-core/.../laboratory/LabHttpHandler.java).
 * Paths go through the mobile gateway: mx('clinical', 'clinical/lab/...') -> clinical/api/v1/clinical/lab/...
 * Every command carries commandId = Idempotency-Key, so a retried tap is replayed by the server, never duplicated.
 * The handler refuses unknown body keys (400 invalid_request), so bodies carry exactly the listed fields.
 * Nothing is decided here: identity, label, receipt by a second person, result validity and critical limits are the service's checks.
 */
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

const L = 'clinical/lab';

// ------------------------------------------------------------------ reads

/** GET /worklist -> {specimens}: RECEIVED specimens of unfinished orders (LabOrderService.worklist). */
export interface BenchSpecimen {
  specimenId: string; orderId: string; accessionNo: string; specimenTypeCode: string | null; receivedAt: string | null;
  priority: string; orderStatus: string; enteredResults: number | string; verifiedResults: number | string; patientId: string; testCodes: string[] | null;
}
export async function benchWorklist(): Promise<BenchSpecimen[]> {
  return (await mx.get<{ specimens?: BenchSpecimen[] }>('clinical', `${L}/worklist`)).specimens ?? [];
}

/** GET /orders/status/REQUESTED -> orders waiting to be accepted by the lab. */
export interface LabOrderRow { orderId: string; patientId: string; priority: string; indication: string | null; status: string; version: number; requestedAt: string | null; testCodes?: string[] | null }
export async function ordersToAccept(): Promise<LabOrderRow[]> {
  return (await mx.get<{ orders?: LabOrderRow[] }>('clinical', `${L}/orders/status/REQUESTED`)).orders ?? [];
}

export interface Specimen {
  specimenId: string; orderId: string; accessionNo: string; specimenTypeCode: string | null; replacesSpecimenId: string | null; status: string; version: number;
  containerCode: string | null; collectedAt: string | null; receivedAt: string | null; rejectedAt: string | null; rejectReasonCode: string | null;
  identifiersVerified: string[] | null; collectedByName: string | null; collectedByMe: boolean;
}
export interface Panel { testCode: string; version: number; requiredAnalytes: string[] | null; missingAnalytes: string[] | null }
export interface OrderDetail extends LabOrderRow { tests: string[]; panels: Panel[]; specimens: Specimen[]; /** This person may receive a sample they collected (a hospital setting). */ mayReceiveOwn?: boolean }

/** GET /orders/{id} -> order with tests, panels (requiredAnalytes from the TEST configuration the order was placed against) and specimens. */
export async function orderDetail(orderId: string): Promise<OrderDetail> {
  const o = await mx.get<OrderDetail>('clinical', `${L}/orders/${seg(orderId)}`);
  return { ...o, tests: o.tests ?? [], panels: o.panels ?? [], specimens: o.specimens ?? [] };
}

export interface LabResultRow { resultId: string; specimenId: string | null; testCode: string; analyteCode: string; valueKind?: string; valueNumeric: number | string | null; valueText: string | null; unit?: string | null; interpretation: string | null; status: string; methodCode?: string | null; observedAt?: string | null; amendsResultId?: string | null }
/** GET /orders/{id}/results. */
export async function orderResults(orderId: string): Promise<LabResultRow[]> {
  return (await mx.get<{ results?: LabResultRow[] }>('clinical', `${L}/orders/${seg(orderId)}/results`)).results ?? [];
}

/** GET /config/TEST -> active tests with requiredAnalytes (the analytes entered per test). */
export interface TestConfig { testCode: string; display?: string | null; specimenTypeCode?: string | null; status?: string; requiredAnalytes?: string[] | null; unit?: string | null }
export async function testCatalogue(): Promise<TestConfig[]> {
  const r = await mx.get<{ versions?: TestConfig[] }>('clinical', `${L}/config/TEST`);
  return (r.versions ?? []).filter((v) => v.status === 'ACTIVE');
}

/** GET /config/REJECTION_REASON -> the hospital's governed rejection reasons (reject refuses any other code). */
export interface ReasonConfig { reasonCode: string; display?: string | null; status?: string }
export async function rejectionReasons(): Promise<ReasonConfig[]> {
  const r = await mx.get<{ versions?: ReasonConfig[] }>('clinical', `${L}/config/REJECTION_REASON`);
  return (r.versions ?? []).filter((v) => v.status === 'ACTIVE' && !!v.reasonCode);
}

/** GET /critical/open -> {notifications} (lab:read). */
export interface CriticalNotice {
  notificationId: string; resultId: string; orderId: string; patientId: string; recipientId: string | null; interpretation: string | null; status: string;
  createdAt: string | null; dueAt: string | null; escalateToRoleCode: string | null; escalatedAt: string | null; attempts: number | string | null;
  testCode: string | null; analyteCode: string | null; value: string | null; unit: string | null;
  /** Whether the service will take this person's call entry. */
  canRecordCall?: boolean;
  /** The value that replaced this one since, or nothing. */
  resultState?: string | null; replacedByValue?: string | null; replacedByUnit?: string | null; replacedByKind?: string | null;
  /** The doctor of a paper request, who has no account here. */
  outsideDoctorName?: string | null; outsideDoctorPhone?: string | null; callNeedsColleague?: boolean;
}
export async function openCriticals(): Promise<CriticalNotice[]> {
  return (await mx.get<{ notifications?: CriticalNotice[] }>('clinical', `${L}/critical/open`)).notifications ?? [];
}

// ------------------------------------------------------------------ commands (each -> 201 {id, replay})

type Done = { id: string; replay?: boolean };

/** POST /orders/{id}/accept {commandId, expectedVersion?} (lab:specimen). Creates one specimen per specimen type. */
export function acceptOrder(orderId: string, expectedVersion?: number, commandId = idempotencyKey()): Promise<Done> {
  return mx.command<Done>('clinical', 'POST', `${L}/orders/${seg(orderId)}/accept`, { commandId, ...(Number.isSafeInteger(expectedVersion) ? { expectedVersion } : {}) }, commandId);
}

/** Patient identifiers checked at the bedside; the server needs 2 to 6 different codes (same list as apps/web LabSpecimenSteps). */
export const IDENTITY_CHECKS = ['NAME', 'BIRTH_DATE', 'HOSPITAL_NUMBER', 'NATIONAL_ID'] as const;
export const ACCESSION = /^LAB[A-HJ-NP-Z2-9]{10}$/;

/** POST /specimens/{id}/collect {commandId, identifiersVerified[], labelReadback, containerCode, collectedAt, expectedVersion?} (lab:specimen). */
export function collectSpecimen(s: Specimen, identifiersVerified: string[], labelReadback: string, containerCode: string, collectedAt: Date, commandId = idempotencyKey()): Promise<Done> {
  const body = {
    commandId, identifiersVerified, labelReadback: labelReadback.trim().toUpperCase(), containerCode: containerCode.trim(), collectedAt: collectedAt.toISOString(),
    ...(Number.isSafeInteger(s.version) ? { expectedVersion: s.version } : {}),
  };
  return mx.command<Done>('clinical', 'POST', `${L}/specimens/${seg(s.specimenId)}/collect`, body, commandId);
}

/** POST /specimens/{id}/receive {commandId, labelReadback, conditionAcceptable, expectedVersion?}. Refused for the collector (self_receipt_refused). */
export function receiveSpecimen(s: Specimen, labelReadback: string, conditionAcceptable: boolean, commandId = idempotencyKey()): Promise<Done> {
  const body = { commandId, labelReadback: labelReadback.trim().toUpperCase(), conditionAcceptable, ...(Number.isSafeInteger(s.version) ? { expectedVersion: s.version } : {}) };
  return mx.command<Done>('clinical', 'POST', `${L}/specimens/${seg(s.specimenId)}/receive`, body, commandId);
}

/** POST /specimens/{id}/reject {commandId, reasonCode, note?, expectedVersion?}. The server creates the replacement (recollection) specimen in the same step. */
export function rejectSpecimen(s: Specimen, reasonCode: string, note: string | undefined, commandId = idempotencyKey()): Promise<Done> {
  const n = note?.trim();
  const body = { commandId, reasonCode, ...(n ? { note: n.slice(0, 300) } : {}), ...(Number.isSafeInteger(s.version) ? { expectedVersion: s.version } : {}) };
  return mx.command<Done>('clinical', 'POST', `${L}/specimens/${seg(s.specimenId)}/reject`, body, commandId);
}

export type ValueKind = 'QUANTITY' | 'TEXT' | 'NOT_PERFORMED';
export interface ResultEntry { testCode: string; analyteCode: string; valueKind: ValueKind; value: string; unit?: string; observedAt: Date }
const entryBody = (e: ResultEntry) => ({
  testCode: e.testCode, analyteCode: e.analyteCode, valueKind: e.valueKind, value: e.value.trim(), observedAt: e.observedAt.toISOString(),
  ...(e.valueKind === 'QUANTITY' && e.unit?.trim() ? { unit: e.unit.trim() } : {}),
});

/** POST /specimens/{id}/results {commandId, testCode, analyteCode, valueKind, value, observedAt, unit?} (lab:result_enter). */
export function enterAnalyte(specimenId: string, e: ResultEntry, commandId = idempotencyKey()): Promise<Done> {
  return mx.command<Done>('clinical', 'POST', `${L}/specimens/${seg(specimenId)}/results`, { commandId, ...entryBody(e) }, commandId);
}

/** POST /results/{id}/supersede — corrects an ENTERED (not yet verified) result; same body as entry, same test and analyte. */
export function supersedeAnalyte(resultId: string, e: ResultEntry, commandId = idempotencyKey()): Promise<Done> {
  return mx.command<Done>('clinical', 'POST', `${L}/results/${seg(resultId)}/supersede`, { commandId, ...entryBody(e) }, commandId);
}

/** Contact methods and outcomes for critical-result calls (same codes as apps/web lab-text.ts). REACHED needs the reached staff id. */
export const ATTEMPT_METHODS = ['PHONE', 'PAGER', 'IN_PERSON', 'SECURE_MESSAGE'] as const;
export const ATTEMPT_OUTCOMES = ['NO_ANSWER', 'LEFT_MESSAGE', 'WRONG_CONTACT', 'REACHED'] as const;

/** POST /critical/{id}/attempts {commandId, methodCode, outcomeCode, reachedStaffId?} (lab:critical_ack). Acknowledgement is the clinician's. */
export function recordAttempt(notificationId: string, methodCode: string, outcomeCode: string, reachedStaffId?: string, commandId = idempotencyKey()): Promise<Done> {
  const body = { commandId, methodCode, outcomeCode, ...(outcomeCode === 'REACHED' && reachedStaffId?.trim() ? { reachedStaffId: reachedStaffId.trim().toLowerCase() } : {}) };
  return mx.command<Done>('clinical', 'POST', `${L}/critical/${seg(notificationId)}/attempts`, body, commandId);
}
