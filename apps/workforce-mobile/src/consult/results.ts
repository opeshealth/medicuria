/**
 * The doctor's results inbox: expected laboratory results assigned to me, open critical results, released laboratory reports to
 * acknowledge, and verified imaging reports I requested that I have not yet acknowledged. Every acknowledgement is an explicit,
 * attributed command; opening the screen never counts as reading a result.
 */
import { withIntent } from '../api/intents';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

/** One acknowledgement: the same command id until the server answers, so a second press after a lost answer is not a second acknowledgement. */
const acknowledge = (path: string, fields: Record<string, unknown> = {}): Promise<unknown> =>
  withIntent(`acknowledge|${path}|${JSON.stringify(fields)}`, () => {
    const id = idempotencyKey();
    return { id, body: { commandId: id, ...fields } };
  }, (id, body) => mx.command('clinical', 'POST', path, body, id));

// ---- laboratory (clinical-core LabHttpHandler, LabExpectedResultService, LabCriticalService, LabReportService)

/** GET /clinical/lab/expected-results/assigned -> {items}. */
export interface ExpectedResult {
  itemId: string; orderId: string; patientId: string; encounterId?: string | null; testCode: string; dueAt?: string | null;
  revision: number; timing?: string | null; lastChaseOutcome?: string | null; relationship?: string | null;
}
export async function assignedExpected(): Promise<ExpectedResult[]> {
  return (await mx.get<{ items?: ExpectedResult[] }>('clinical', 'clinical/lab/expected-results/assigned')).items ?? [];
}

/** GET /clinical/lab/critical/open -> {notifications}. */
export interface CriticalResult {
  notificationId: string; resultId: string; orderId: string; patientId: string; interpretation?: string | null; status: string;
  createdAt?: string | null; dueAt?: string | null; escalatedAt?: string | null; testCode?: string | null; analyteCode?: string | null; value?: string | null; unit?: string | null;
}
export async function openCritical(): Promise<CriticalResult[]> {
  return (await mx.get<{ notifications?: CriticalResult[] }>('clinical', 'clinical/lab/critical/open')).notifications ?? [];
}
/** POST /clinical/lab/critical/{id}/acknowledge {commandId, readBackConfirmed, note?} (lab:critical_ack). The read-back must be confirmed by the clinician. */
export async function acknowledgeCritical(notificationId: string, note?: string): Promise<void> {
  await acknowledge(`clinical/lab/critical/${seg(notificationId)}/acknowledge`, { readBackConfirmed: true, ...(note?.trim() ? { note: note.trim() } : {}) });
}

export interface LabOrderRow { orderId: string; patientId: string; priority: string; status: string; requestedAt?: string | null; testCodes?: string[] | null }
export interface LabReport { reportId: string; reportVersion: number; releasedAt?: string | null; acknowledgedAt?: string | null; acknowledgedBy?: string | null }
export interface LabResultRow {
  resultId: string; testCode: string; analyteCode: string; valueNumeric?: number | string | null; valueText?: string | null; unit?: string | null;
  interpretation?: string | null; status: string; verifiedAt?: string | null; referenceLower?: string | number | null; referenceUpper?: string | number | null;
}
/** GET /clinical/lab/patients/{id}/orders -> {orders} (newest first). */
export async function patientLabOrders(patientId: string): Promise<LabOrderRow[]> {
  return (await mx.get<{ orders?: LabOrderRow[] }>('clinical', `clinical/lab/patients/${seg(patientId)}/orders`)).orders ?? [];
}
/** GET /clinical/lab/orders/{id}/results -> {results}. */
export async function orderResults(orderId: string): Promise<LabResultRow[]> {
  return (await mx.get<{ results?: LabResultRow[] }>('clinical', `clinical/lab/orders/${seg(orderId)}/results`)).results ?? [];
}
/** GET /clinical/lab/orders/{id}/reports -> {reports}. */
export async function orderReports(orderId: string): Promise<LabReport[]> {
  return (await mx.get<{ reports?: LabReport[] }>('clinical', `clinical/lab/orders/${seg(orderId)}/reports`)).reports ?? [];
}
/** POST /clinical/lab/reports/{id}/acknowledge {commandId, note?} (lab:order, patient in scope). */
export async function acknowledgeLabReport(reportId: string): Promise<void> {
  await acknowledge(`clinical/lab/reports/${seg(reportId)}/acknowledge`);
}

// ---- imaging (clinical-core ImagingHttpHandler)

/** GET /imaging/worklists/results -> {items}: latest VERIFIED report of each request I made that I have not acknowledged (imaging:read). */
export interface ImagingResult {
  requestId: string; accessionNumber?: string | null; patientId: string; procedureDisplay?: string | null; modalityCode?: string | null;
  versionId: string; versionNo?: number | null; kind?: string | null; criticalFinding?: boolean | null; verifiedAt?: string | null;
}
export async function imagingResults(): Promise<ImagingResult[]> {
  return (await mx.get<{ items?: ImagingResult[] }>('clinical', 'imaging/worklists/results')).items ?? [];
}
/** POST /imaging/reports/{versionId}/acknowledge {commandId}. */
export async function acknowledgeImagingReport(versionId: string): Promise<void> {
  await acknowledge(`imaging/reports/${seg(versionId)}/acknowledge`);
}
