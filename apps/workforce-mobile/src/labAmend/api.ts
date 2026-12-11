/**
 * Lab report amendment (M11-S09) on the phone, wired to clinical-core LabHttpHandler:
 *  - POST clinical/lab/results/{resultId}/amendments {commandId, reasonCode, testCode, analyteCode, valueKind, value, observedAt, unit?, methodCode?}
 *    (lab:amend; only a VERIFIED result; one pending amendment at a time). The amendment is a NEW result in ENTERED state that a second
 *    person verifies (the service refuses self-verification).
 *  - POST clinical/lab/reports/{reportId}/amendments {commandId, reasonCode, note?} (lab:amend; needs a verified result amendment first).
 * Same shapes as apps/web components/lab/LabResultSteps.tsx. Every check is the service's.
 */
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

const L = 'clinical/lab';
type Done = { id: string; replay?: boolean };

/** Same pattern as LabKernel.REASON. */
export const REASON = /^[A-Z][A-Z0-9_]{2,63}$/;
/** Free text to a reason code, as apps/web lab-text asCode. */
export const asCode = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** The fields of a result row the amendment needs (GET /orders/{id}/results). */
export interface AmendableResult {
  resultId: string; testCode: string; analyteCode: string; valueKind?: string; unit?: string | null; methodCode?: string | null; observedAt?: string | null; status: string;
  amendsResultId?: string | null;
}

export function amendResult(r: AmendableResult, reasonCode: string, value: string, unit: string, commandId = idempotencyKey()): Promise<Done> {
  const kind = r.valueKind ?? 'QUANTITY';
  const body = {
    commandId, reasonCode, testCode: r.testCode, analyteCode: r.analyteCode, valueKind: kind, value: value.trim(),
    // A correction keeps the time and the method of the first measurement (as the web).
    observedAt: r.observedAt ?? new Date().toISOString(),
    ...(r.methodCode ? { methodCode: r.methodCode } : {}),
    ...(kind === 'QUANTITY' && unit.trim() ? { unit: unit.trim() } : {}),
  };
  return mx.command<Done>('clinical', 'POST', `${L}/results/${seg(r.resultId)}/amendments`, body, commandId);
}

export interface LabReport { reportId: string; reportVersion?: number | string; releasedAt: string | null; amendsReportId?: string | null; amendmentReasonCode?: string | null }
export async function orderReports(orderId: string): Promise<LabReport[]> {
  return (await mx.get<{ reports?: LabReport[] }>('clinical', `${L}/orders/${seg(orderId)}/reports`)).reports ?? [];
}

export function amendReport(reportId: string, reasonCode: string, note: string, commandId = idempotencyKey()): Promise<Done> {
  const n = note.trim();
  return mx.command<Done>('clinical', 'POST', `${L}/reports/${seg(reportId)}/amendments`, { commandId, reasonCode, ...(n ? { note: n.slice(0, 300) } : {}) }, commandId);
}
