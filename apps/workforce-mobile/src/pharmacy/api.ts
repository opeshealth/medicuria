/**
 * Pharmacist dispensing from the phone, against the same Medicuria pharmacy service the web workbench uses
 * (services/pharmacy-core Api.java, apps/web/components/pharmacy/PharmacyWorkbench.tsx). The phone decides nothing clinical:
 * preparation checks, recipient checks and controlled-medicine limits are the hospital's governed configuration, and every refusal
 * from the service is shown as it is.
 *
 * Flow (DispenseService.java): reserve (RESERVED) -> release-request (RELEASE_REQUESTED) -> preparation (PREPARED)
 *   -> release-consumption (AUTHORIZED | DENIED; CONSUME_PENDING -> status-lookup) -> handover (HANDED_OVER) -> handover-confirmation retry.
 * reservation-release cancels from RESERVED, RELEASE_REQUESTED, PREPARED or DENIED.
 *
 * Every command carries an Idempotency-Key (Api.java key()); one key is kept per step until the step succeeds or is definitely refused,
 * so a retry after a lost connection replays instead of repeating.
 */
import { ApiError } from '../api/client';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

export type DispenseStatus =
  | 'RESERVED' | 'RELEASE_REQUESTED' | 'PREPARED' | 'CONSUME_PENDING' | 'AUTHORIZED' | 'DENIED' | 'HANDED_OVER' | 'RECONCILED' | 'RESERVATION_RELEASED';

/** GET pharmacy/queue row (DispenseService.queue). */
export interface QueueRow {
  orderRef: string; patientRef: string; patientLabel: string | null; orderVersion: number; productCode: string; quantity: number | string;
  unit: string | null; priority: string | null; status: string; dispenseCount: number; latestDispenseStatus: string | null; latestDispenseId: string | null;
  /** Set when another medicine was approved in place of the prescribed one. */
  approvedSubstitutionId?: string | null;
}
/** GET pharmacy/orders/{order}/dispenses row (DispenseService.dispensesOf). */
export interface DispenseRow {
  dispenseId: string; orderRef: string; productCode: string; batchId: string; batchNo: string; expiryDate: string; locationCode: string;
  quantity: number | string; unit: string; status: DispenseStatus; stopRequested: boolean; witnessRequired: boolean; reservedAt: string;
  givenInErrorAt?: string | null;
}
/** GET pharmacy/stock row. */
export interface StockRow {
  batchId: string; productCode: string; batchNo: string; expiryDate: string; unit: string | null; status: string;
  locationCode: string | null; onHand: number | string | null; reserved: number | string | null; available: number | string | null;
  /** Every code that names this medicine (the list's entry and its product code). */
  medicineCodes?: string[] | null;
}
/** A batch may be saved under the medicine's other code than the prescription. */
export const sameMedicine = (b: StockRow, productCode: string) => [b.productCode, ...(b.medicineCodes ?? [])].some((c) => c.toUpperCase() === productCode.toUpperCase());

// ---------------------------------------------------------------- reads

/** The last queue read, so opening one prescription does not read the whole queue again. */
const queueCache = new Map<string, QueueRow>();

export async function queue(): Promise<QueueRow[]> {
  const rows = (await mx.get<QueueRow[]>('pharmacy', 'pharmacy/queue')) ?? [];
  queueCache.clear();
  for (const r of rows) queueCache.set(r.orderRef, r);
  return rows;
}

/**
 * One order: the service has no single-order read (Api.java has only GET /queue), so the line comes from the last queue read and the
 * queue is read only when the order was not in it. Its dispenses are read per order (GET /orders/{order}/dispenses).
 */
export async function order(orderRef: string): Promise<{ row: QueueRow; dispenses: DispenseRow[] }> {
  let row = queueCache.get(orderRef);
  if (!row) row = (await queue()).find((r) => r.orderRef === orderRef);
  if (!row) throw new ApiError(404, 'not_found', { error: 'not_found' });
  const dispenses = (await mx.get<DispenseRow[]>('pharmacy', `pharmacy/orders/${seg(orderRef)}/dispenses`)) ?? [];
  return { row, dispenses };
}

export async function stock(): Promise<StockRow[]> {
  return (await mx.get<StockRow[]>('pharmacy', 'pharmacy/stock')) ?? [];
}

/** Why less than the ordered quantity is given, when the hospital has no list of its own (DispenseService.DEFAULT_PARTIAL_REASONS). */
const LESS_REASONS = ['LOW_STOCK', 'PATIENT_ASKED_PART', 'DOCTOR_CHANGED', 'ALLERGY_DOCTOR_ASKED'];
/** The hospital's rules for giving less: is a reason needed (yes until it is switched off), and which reasons (GET pharmacy/config/DISPENSING). */
export async function lessRules(): Promise<{ required: boolean; reasons: string[] }> {
  const rows = (await mx.get<{ status: string; configKey: string; body: unknown }[]>('pharmacy', 'pharmacy/config/DISPENSING')) ?? [];
  const value = (key: string) => {
    const body = rows.find((r) => r.status === 'ACTIVE' && r.configKey === key)?.body;
    return (typeof body === 'string' ? JSON.parse(body) : body) as { required?: unknown; codes?: unknown } | undefined;
  };
  const codes = value('PARTIAL_REASONS')?.codes;
  return { required: value('PARTIAL_REASON_REQUIRED')?.required !== false, reasons: Array.isArray(codes) && codes.length ? codes.map(String) : LESS_REASONS };
}

/** Codes of the hospital's ACTIVE governed list (GET pharmacy/config/{kind}, key DEFAULT); empty when none is in use. */
export async function activeCodes(kind: 'PREPARATION_CHECKS' | 'RECIPIENT_CHECKS', key = 'DEFAULT'): Promise<string[]> {
  const rows = (await mx.get<{ status: string; configKey: string; body: unknown }[]>('pharmacy', `pharmacy/config/${kind}`)) ?? [];
  const body = rows.find((r) => r.status === 'ACTIVE' && r.configKey === key)?.body;
  const value = (typeof body === 'string' ? JSON.parse(body) : body) as { codes?: unknown } | undefined;
  return Array.isArray(value?.codes) ? value.codes.map(String) : [];
}

// ---------------------------------------------------------------- commands

/** One key per step until it succeeds or is refused for good; a lost connection (status 0) keeps the key so the retry replays. */
const keys = new Map<string, string>();
async function send<T>(step: string, path: string, body?: unknown): Promise<T> {
  const key = keys.get(step) ?? idempotencyKey();
  keys.set(step, key);
  try {
    const r = await mx.command<T>('pharmacy', 'POST', path, body, key);
    keys.delete(step);
    return r;
  } catch (e) {
    if (!(e instanceof ApiError && (e.status === 0 || e.status >= 500))) keys.delete(step);
    throw e;
  }
}

/** POST pharmacy/dispenses {orderRef, productCode, quantity, unit, locationCode, substitutionId?, partialReasonCode?} (pharmacy.reserve). Quantity may be part of the order. */
export async function reserve(row: QueueRow, quantity: string, locationCode: string, partialReasonCode = '') {
  // The changed medicine has its own checks to read, which only the computer shows: the phone never prepares the replaced one instead.
  if (row.approvedSubstitutionId) throw new ApiError(422, 'substitution_on_computer', { error: 'substitution_on_computer' });
  return send<{ dispenseId: string; batchId: string; status: DispenseStatus }>(`reserve:${row.orderRef}`, 'pharmacy/dispenses',
    { orderRef: row.orderRef, productCode: row.productCode, quantity, unit: row.unit, locationCode, ...(partialReasonCode ? { partialReasonCode } : {}) });
}
/** POST pharmacy/dispenses/{id}/release-request {allergyReason?} (medication:release:request). */
export const requestRelease = (id: string, allergyReason = '') => send<{ status: DispenseStatus }>(`release:${id}`, `pharmacy/dispenses/${seg(id)}/release-request`, allergyReason.trim() ? { allergyReason: allergyReason.trim() } : undefined);
/** POST pharmacy/dispenses/{id}/preparation {checks[]} (pharmacy.dispense). */
export const prepare = (id: string, checks: string[]) => send<{ status: DispenseStatus }>(`prep:${id}`, `pharmacy/dispenses/${seg(id)}/preparation`, { checks });
/** POST pharmacy/dispenses/{id}/release-consumption, no body (medication:release:consume). */
export const consume = (id: string) => send<{ status: DispenseStatus; denialCode?: string | null }>(`consume:${id}`, `pharmacy/dispenses/${seg(id)}/release-consumption`);
/** POST pharmacy/dispenses/{id}/status-lookup, no body (medication:release:read). */
export const statusLookup = (id: string) => send<{ status: DispenseStatus }>(`lookup:${id}`, `pharmacy/dispenses/${seg(id)}/status-lookup`);
/** POST pharmacy/dispenses/{id}/handover {recipientRef, recipientCheckCode, quantity, instructionsAcknowledged, collectedBy, recipientName?} (pharmacy.dispense). A medicine that needs a witness is handed over on the pharmacy computer. */
/** Who takes the medicine: the service asks for a name when it is not the patient, as the hospital's rule RECIPIENT_NAME_REQUIRED says. */
export type Collector = 'PATIENT' | 'RELATIVE' | 'WARD_STAFF';
export function handover(id: string, h: { recipientRef: string; recipientCheckCode: string; quantity: string; instructionsAcknowledged: boolean; collectedBy: Collector; recipientName?: string }) {
  return send<{ status: DispenseStatus }>(`handover:${id}`, `pharmacy/dispenses/${seg(id)}/handover`, {
    recipientRef: h.recipientRef.trim(), recipientCheckCode: h.recipientCheckCode, quantity: h.quantity,
    instructionsAcknowledged: h.instructionsAcknowledged, witnessId: null, collectedBy: h.collectedBy,
    ...(h.collectedBy !== 'PATIENT' && h.recipientName?.trim() ? { recipientName: h.recipientName.trim() } : {}),
  });
}
/** POST pharmacy/dispenses/{id}/handover-confirmation, no body (medication:release:confirm): resend the confirmation to the prescriber. */
export const retryConfirmation = (id: string) => send<unknown>(`confirm:${id}`, `pharmacy/dispenses/${seg(id)}/handover-confirmation`);
/** POST pharmacy/dispenses/{id}/reservation-release, no body (pharmacy.reserve): cancel and return the stock. */
export const releaseReservation = (id: string) => send<{ status: DispenseStatus }>(`cancel:${id}`, `pharmacy/dispenses/${seg(id)}/reservation-release`);

/** POST pharmacy/batches/{id}/quarantine {reason} and /recall {reason} (pharmacy.stock.propose). */
export const quarantineBatch = (batchId: string, reason: string) => send<unknown>(`quarantine:${batchId}`, `pharmacy/batches/${seg(batchId)}/quarantine`, { reason: reason.trim() });
export const recallBatch = (batchId: string, reason: string) => send<unknown>(`recall:${batchId}`, `pharmacy/batches/${seg(batchId)}/recall`, { reason: reason.trim() });
/** POST pharmacy/batches/{id}/quarantine-release, no body (pharmacy.stock.approve; refused for the person who quarantined it). */
export const releaseQuarantine = (batchId: string) => send<unknown>(`unquarantine:${batchId}`, `pharmacy/batches/${seg(batchId)}/quarantine-release`);

// ---------------------------------------------------------------- stores reorder report (operations-core M22)

/** GET operations/M22/stores/reports/reorder?limit= (StockControlService.reorderReport, m22:read). */
export interface ReorderRow { itemId: string; title: string | null; sku: string | null; reorderPoint: number | string; usableAvailable: number | string; belowReorderPoint: boolean }
export async function reorderReport(limit = 100): Promise<ReorderRow[]> {
  return (await mx.get<ReorderRow[]>('operations', 'operations/M22/stores/reports/reorder', { limit })) ?? [];
}

/** The pharmacy service's refusal code ({error, details}); null when the failure carried none. */
export function refusalCode(e: unknown): string | null {
  if (e instanceof ApiError && e.data && typeof e.data === 'object') {
    const d = e.data as { error?: unknown; code?: unknown };
    if (typeof d.error === 'string') return d.error;
    if (typeof d.code === 'string') return d.code;
  }
  return null;
}
