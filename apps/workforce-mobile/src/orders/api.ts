/** Laboratory orders, prescriptions and pharmacy stock: calls for those pages. */
import { ApiError, currentRequestLanguage } from '../api/client';
import { withIntent } from '../api/intents';
import { codeText } from '../consult/text';
import { mx, notYet, seg, idempotencyKey } from '../medicuria/gateway';
import { labCatalogue } from '../consult/orders';
import { order as rxOrder, queue as rxQueue, reorderReport } from '../pharmacy/api';

import { hospitalToday } from '../drawn/wire/util';

// ---------- types (server shapes: LabOrderResource / LabItemResource / Pharmacy Transform) ----------

export type LabItemStatus = 'ordered' | 'collected' | 'in_progress' | 'resulted' | 'verified' | 'released' | 'cancelled';
/** N = within the reference values, A = outside them; no flag = the laboratory system did not compare the value. */
export type LabFlag = 'N' | 'L' | 'H' | 'LL' | 'HH' | 'A' | 'AA';

export type LabItem = {
  /** Medicuria result id (UUID) once a result exists, else `<orderId>|<testCode>`. */
  id: number | string;
  /** name is already localised by the server (FR when the app sends Accept-Language: fr). */
  test: { id: number | string; code: string; name: string; name_fr?: string | null; loinc?: string | null; department: string; kind?: 'lab' | 'imaging' } | null;
  status: LabItemStatus;
  specimen_id: string | null;
  collected_at: string | null;
  result: Record<string, number | string> | null;
  flags: Record<string, LabFlag> | null;
  is_critical: boolean | null;
  comment: string | null;
  resulted_by: number | null;
  verified_by: number | null;
};

export type LabOrder = {
  number: string;
  status: string;
  priority: string;
  clinical_notes: string | null;
  queue_id: string | null;
  ticket: string | null;
  patient: { id: string; medical_id: string; full_name: string } | null;
  ordered_by: { id: number; name: string } | null;
  items: LabItem[];
  payment_status?: string | null;
  payment_cleared?: boolean;
  paid_at?: string | null;
  created_at: string | null;
};

export type LabRange = {
  sex?: 'male' | 'female'; age_min?: number; age_max?: number; age_min_days?: number; age_max_days?: number;
  pregnant?: boolean; trimester?: 1 | 2 | 3; low?: number; high?: number; critical_low?: number; critical_high?: number;
};
export type LabParameter = {
  key: string; label: string; label_fr?: string; loinc?: string; ucum?: string; calc?: string; type: 'numeric' | 'choice' | 'text'; unit?: string; decimals?: number;
  ranges?: LabRange[]; critical_low?: number; critical_high?: number; options?: string[]; normal?: string[]; critical?: string[]; optional?: boolean;
};
export type LabTest = { id: number | string; code: string; name: string; specimen: string | null; department: string; parameters: LabParameter[] };

export type RxItem = {
  id: number; formulary_item_id: number; medicine: string | null; dose: string | null; frequency: string | null;
  duration_days: number | null; quantity: number; quantity_dispensed: number; directions: string | null; status: string;
};
export type Prescription = {
  number: string; status: string; patient: { id: string; name: string | null; medical_id: string | null };
  ticket: string | null; prescriber: string | null; signed_at: string | null; /** null = payment state not known (Medicuria pharmacy queue carries none). */ payment_cleared: boolean | null;
  warnings: unknown[]; items: RxItem[]; notes?: string | null;
};
export type Batch = { id: number; formulary_item_id: number; batch_no: string; expiry_date: string; quantity: number; expired: boolean;
  /** Medicuria batch UUID and status (ACTIVE / QUARANTINED / RECALLED), for batch actions. */ batch_id?: string; batch_status?: string };
export type FormularyItem = {
  id: number; code: string; generic_name: string; form: string | null; strength: string | null; unit: string | null;
  reorder_level: number | null; on_hand: number; batches?: Batch[]; price?: number | null; is_active?: boolean;
};
export type ExpiryBatch = Batch & { item: FormularyItem };
export type DispenseLine = { prescription_item_id: number; quantity: number; stock_batch_id?: number | null };

// ---------- http ----------

export function errorMessage(data: unknown): string | undefined {
  const e = data as { error?: { message?: string }; message?: string; detail?: string; code?: string; errors?: Record<string, string[]> } | null;
  const first = e?.errors ? Object.values(e.errors)[0]?.[0] : undefined;
  return e?.error?.message ?? first ?? e?.message ?? e?.detail ?? (e?.code ? codeText(e.code, currentRequestLanguage()) : undefined);
}

/** Batches that expire within 90 days (server view=expiry). */
const soon = (d: string) => new Date(d).getTime() - Date.now() < 90 * 864e5;

// ---------- lab (Medicuria clinical-core, /clinical/lab/*) ----------

type MxOrderRow = { orderId: string; patientId: string; priority: string; indication: string | null; status: string; requestedAt: string | null; testCodes?: string[]; tests?: string[]; paymentState?: string | null; paymentHolds?: boolean | null };
type MxSpecimen = { specimenId: string; accessionNo: string | null; status: string; collectedAt: string | null };
type MxResult = { resultId: string; specimenId: string | null; testCode: string; analyteCode: string; valueNumeric: number | string | null; valueText: string | null; interpretation: string | null; status: string };
type MxReport = { reportId: string; releasedAt: string | null };

/** Result id → order id, filled whenever orders are read, so a per-result action can reach its order (report release). */
const orderOfResult = new Map<string, string>();

const ORDER_ITEM_STATUS: Record<string, LabItemStatus> = {
  REQUESTED: 'ordered', ACCEPTED: 'ordered', RECOLLECT_REQUIRED: 'ordered', COLLECTED: 'collected', RECEIVED: 'collected',
  PROCESSED: 'in_progress', VERIFIED: 'verified', CANCELLED: 'cancelled',
};
const FLAG: Record<string, LabFlag> = { LOW: 'L', HIGH: 'H', CRITICAL_LOW: 'LL', CRITICAL_HIGH: 'HH', WITHIN_REFERENCE: 'N', NORMAL: 'N', OUTSIDE_REFERENCE: 'A' };

/** A laboratory order of the service in the form the page shows. */
function toOrder(o: MxOrderRow, results: MxResult[], reports: MxReport[], specimens: MxSpecimen[] = []): LabOrder {
  const released = reports.length > 0;
  const live = results.filter((r) => r.status === 'ENTERED' || r.status === 'VERIFIED' || r.status === 'RETURNED');
  const spec = (id: string | null) => specimens.find((s) => s.specimenId === id);
  const items: LabItem[] = live.map((r) => {
    orderOfResult.set(r.resultId, o.orderId);
    const s = spec(r.specimenId);
    const value = r.valueNumeric != null ? Number(r.valueNumeric) : r.valueText ?? '';
    const flag = r.interpretation ? FLAG[r.interpretation] : undefined;
    return {
      id: r.resultId,
      test: { id: r.testCode, code: r.testCode, name: `${r.testCode} · ${r.analyteCode}`, department: '' },
      status: r.status === 'ENTERED' ? 'resulted' : r.status === 'RETURNED' ? 'in_progress' : released ? 'released' : 'verified',
      specimen_id: s?.accessionNo ?? r.specimenId, collected_at: s?.collectedAt ?? null,
      result: { [r.analyteCode]: value }, flags: flag ? { [r.analyteCode]: flag } : null,
      is_critical: r.interpretation ? r.interpretation.startsWith('CRITICAL') : null,
      comment: null, resulted_by: null, verified_by: null,
    };
  });
  const resultedTests = new Set(live.map((r) => r.testCode));
  const firstSpec = specimens.find((s) => s.status !== 'REJECTED');
  for (const code of o.testCodes ?? o.tests ?? []) {
    if (resultedTests.has(code)) continue;
    items.push({
      id: `${o.orderId}|${code}`, test: { id: code, code, name: code, department: '' },
      status: ORDER_ITEM_STATUS[o.status] ?? 'ordered', specimen_id: firstSpec?.accessionNo ?? null, collected_at: firstSpec?.collectedAt ?? null,
      result: null, flags: null, is_critical: null, comment: null, resulted_by: null, verified_by: null,
    });
  }
  // Lab rows carry the patient id only (no name or medical id), and the orderer as a staff id: shown as unknown rather than guessed.
  return {
    number: o.orderId, status: o.status.toLowerCase(), priority: o.priority.toLowerCase(), clinical_notes: o.indication ?? null,
    queue_id: null, ticket: null, patient: null, ordered_by: null, items, created_at: o.requestedAt,
    // Said by the service only while the sample is awaited; a patient who may pay later is not shown as unpaid.
    payment_status: o.paymentHolds === true ? 'unpaid' : o.paymentState === 'PAID' ? 'paid' : null,
  };
}

const RESULTS_STATES = new Set(['COLLECTED', 'RECEIVED', 'PROCESSED', 'VERIFIED']);
async function resultsOf(orderId: string, status: string): Promise<[MxResult[], MxReport[]]> {
  if (!RESULTS_STATES.has(status)) return [[], []];
  const [r, rep] = await Promise.all([
    mx.get<{ results: MxResult[] }>('clinical', `clinical/lab/orders/${seg(orderId)}/results`),
    status === 'VERIFIED' ? mx.get<{ reports: MxReport[] }>('clinical', `clinical/lab/orders/${seg(orderId)}/reports`) : Promise.resolve({ reports: [] as MxReport[] }),
  ]);
  return [r.results ?? [], rep.reports ?? []];
}

/** GET clinical/lab/orders (newest 100), with each order's results and reports. Imaging has no lab-style board in Medicuria. */
export async function listLabOrders(kind?: 'lab' | 'imaging'): Promise<LabOrder[]> {
  if (kind === 'imaging') return notYet('imaging work list on the lab board');
  const { orders } = await mx.get<{ orders: MxOrderRow[] }>('clinical', 'clinical/lab/orders');
  return Promise.all((orders ?? []).map(async (o) => { const [r, rep] = await resultsOf(o.orderId, o.status); return toOrder(o, r, rep); }));
}

/** GET clinical/lab/orders/{orderId} (with specimens) + its results and reports. `number` is the Medicuria order id. */
export async function getLabOrder(number: string): Promise<LabOrder> {
  const o = await mx.get<MxOrderRow & { specimens?: MxSpecimen[] }>('clinical', `clinical/lab/orders/${seg(number)}`);
  const [r, rep] = await resultsOf(o.orderId, o.status);
  return toOrder(o, r, rep, o.specimens ?? []);
}

export async function getLabTests(): Promise<LabTest[]> {
  // GET clinical/lab/config/TEST (ACTIVE tests with their required analytes). Id is the testCode, matching real order items.
  // The governed config carries no reference ranges, so analytes come back as plain text parameters with no flag preview.
  return (await labCatalogue()).map((x) => ({
    id: x.testCode, code: x.testCode, name: x.display || x.testCode, specimen: x.specimenTypeCode ?? null, department: '',
    parameters: (x.requiredAnalytes ?? []).map((a) => ({ key: a, label: a, type: 'text' as const })),
  }));
}

async function orderIdOf(resultId: string): Promise<string> {
  const known = orderOfResult.get(resultId);
  if (known) return known;
  const r = await mx.get<{ orderId: string }>('clinical', `clinical/lab/results/${seg(resultId)}`);
  orderOfResult.set(resultId, r.orderId);
  return r.orderId;
}
const resultIdOf = (itemId: number | string): string => {
  const id = String(itemId);
  if (id.includes('|')) throw new ApiError(409, 'This test has no result yet', null);
  return id;
};

/** One laboratory command: the same id and body until the hospital answers, so a press after a lost answer is not a second command. */
const labCommand = (path: string, fields: Record<string, unknown> = {}): Promise<unknown> =>
  withIntent(`lab|${path}`, () => {
    const id = idempotencyKey();
    return { id, body: { commandId: id, ...fields } };
  }, (id, body) => mx.command('clinical', 'POST', path, body, id));

/** POST clinical/lab/results/{resultId}/verifications {decision: VERIFIED}. The server refuses when the verifier entered the result (separation_of_duties). The caller reads the order again. */
export async function verifyResult(itemId: number | string): Promise<void> {
  await labCommand(`clinical/lab/results/${seg(resultIdOf(itemId))}/verifications`, { decision: 'VERIFIED' });
}

/** Release is per order in Medicuria: POST clinical/lab/orders/{orderId}/report (refused with results_incomplete until every result is verified). */
export async function releaseResult(itemId: number | string): Promise<void> {
  await labCommand(`clinical/lab/orders/${seg(await orderIdOf(resultIdOf(itemId)))}/report`);
}

/** Results validated here whose release is still to come: pressing again must not validate them twice (the service would refuse). */
const toRelease = new Set<string>();
/** The board's one button: validate, then release. */
export async function verifyAndReleaseResult(itemId: number | string): Promise<void> {
  const id = String(itemId);
  if (!toRelease.has(id)) { await verifyResult(itemId); toRelease.add(id); }
  await releaseResult(itemId);
  toRelease.delete(id);
}

/** Reference range shown for a parameter: first range without a sex/age condition, else the first one. */
export function rangeOf(p: LabParameter): LabRange | undefined {
  return p.ranges?.find((r) => !r.sex && r.age_min == null && r.age_max == null) ?? p.ranges?.[0];
}

/** Client-side preview of the flag the server will compute (ResultTemplate). */
export function previewFlag(p: LabParameter, raw: string): LabFlag | null {
  if (raw.trim() === '') return null;
  if (p.type === 'numeric') {
    const v = Number(raw.replace(',', '.'));
    if (Number.isNaN(v)) return null;
    if (p.critical_low != null && v < p.critical_low) return 'LL';
    if (p.critical_high != null && v > p.critical_high) return 'HH';
    const r = rangeOf(p);
    if (r?.low != null && v < r.low) return 'L';
    if (r?.high != null && v > r.high) return 'H';
    return r && (r.low != null || r.high != null) ? 'N' : null;
  }
  if (p.type === 'choice') {
    if (p.critical?.includes(raw)) return 'AA';
    if (p.normal) return p.normal.includes(raw) ? 'N' : 'A';
  }
  return null;
}

// ---------- pharmacy (Medicuria pharmacy-core, /pharmacy/*) ----------

type MxQueueRow = {
  orderRef: string; patientRef: string; patientLabel: string | null; orderVersion: number; productCode: string; quantity: number | string;
  unit: string | null; priority: string | null; status: string; dispenseCount: number; latestDispenseStatus: string | null;
};
type MxStockRow = {
  batchId: string; productCode: string; batchNo: string; expiryDate: string; unit: string | null; status: string;
  locationCode: string | null; onHand: number | string | null; reserved: number | string | null; available: number | string | null;
};

/** One Medicuria medication order (one product) is shown as a one-line prescription. Payment is not part of the pharmacy queue. */
/** Medicuria ids are text (order ref, product code): `id`/`formulary_item_id` here are list positions only, never sent back. */
function toRx(r: MxQueueRow, idx = 0): Prescription {
  const qty = Number(r.quantity) || 0;
  const done = r.latestDispenseStatus === 'HANDED_OVER' || r.latestDispenseStatus === 'RECONCILED';
  return {
    number: r.orderRef, status: done ? 'dispensed' : r.dispenseCount > 0 ? 'partially_dispensed' : 'issued',
    patient: { id: r.patientRef, name: r.patientLabel ?? null, medical_id: null }, ticket: null, prescriber: null, signed_at: null,
    payment_cleared: null, warnings: [], notes: null,
    items: [{ id: idx + 1, formulary_item_id: 0, medicine: r.productCode, dose: null, frequency: null, duration_days: null,
      quantity: qty, quantity_dispensed: done ? qty : 0, directions: null, status: (r.latestDispenseStatus ?? r.status).toLowerCase() }],
  };
}

/** GET pharmacy/queue: active medication orders waiting for the pharmacy. */
export async function listPrescriptions(): Promise<Prescription[]> {
  return (await rxQueue()).map((r, i) => toRx(r as MxQueueRow, i));
}

/** One order via src/pharmacy/api order(): the last queue read plus GET pharmacy/orders/{order}/dispenses (no single-order read exists). */
export async function getPrescription(number: string): Promise<Prescription> {
  const { row, dispenses } = await rxOrder(number);
  const p = toRx(row as MxQueueRow, 0);
  const handed = dispenses.filter((d) => d.status === 'HANDED_OVER' || d.status === 'RECONCILED').reduce((s, d) => s + (Number(d.quantity) || 0), 0);
  p.items[0].quantity_dispensed = Math.min(p.items[0].quantity, handed);
  if (handed > 0 && handed < p.items[0].quantity) p.status = 'partially_dispensed';
  return p;
}

const today = () => hospitalToday();
async function stockRows(): Promise<MxStockRow[]> {
  return (await mx.get<MxStockRow[]>('pharmacy', 'pharmacy/stock')) ?? [];
}
/** `id`/`formulary_item_id` are list positions (Medicuria uses a batch UUID and a product code); they are display keys, not server ids. */
const toBatch = (b: MxStockRow, id: number, itemId: number): Batch => ({
  id, formulary_item_id: itemId, batch_no: b.batchNo, expiry_date: b.expiryDate,
  quantity: Number(b.available ?? b.onHand ?? 0) || 0, expired: b.expiryDate <= today(), batch_id: b.batchId, batch_status: b.status,
});
/** Batches grouped by product code. Medicuria stock has no product name, form, strength or reorder level: the code is shown as the name. */
function toItems(rows: MxStockRow[]): FormularyItem[] {
  const by = new Map<string, FormularyItem>();
  for (const b of rows) {
    let it = by.get(b.productCode);
    if (!it) { it = { id: by.size + 1, code: b.productCode, generic_name: b.productCode, form: null, strength: null, unit: b.unit, reorder_level: null, on_hand: 0, batches: [] }; by.set(b.productCode, it); }
    it.on_hand += Number(b.onHand ?? 0) || 0;
    it.batches!.push(toBatch(b, rows.indexOf(b) + 1, it.id));
  }
  return [...by.values()];
}

/** GET pharmacy/stock (batches by expiry, up to 500) grouped per product, filtered on the client by code or batch number. */
export async function searchStock(q: string): Promise<FormularyItem[]> {
  const term = q.trim().toLowerCase();
  return toItems(await stockRows()).filter((i) => !term || i.code.toLowerCase().includes(term) || (i.batches ?? []).some((b) => b.batch_no.toLowerCase().includes(term)));
}

export async function lowStock(): Promise<FormularyItem[]> {
  // operations-core stores reorder report (m22:read): stores items, not pharmacy product codes; ids are offset so they never match a stock row.
  return (await reorderReport(100)).filter((r) => r.belowReorderPoint).map((r, i) => ({
    id: 100000 + i, code: r.sku ?? r.itemId, generic_name: r.title ?? r.sku ?? r.itemId, form: null, strength: null, unit: null,
    reorder_level: Number(r.reorderPoint) || 0, on_hand: Number(r.usableAvailable) || 0, batches: [],
  }));
}

/** Derived from GET pharmacy/stock: batches already expired or expiring within 90 days that still hold stock. */
export async function nearExpiry(): Promise<ExpiryBatch[]> {
  const items = toItems(await stockRows());
  return items.flatMap((i) => (i.batches ?? []).filter((b) => soon(b.expiry_date) && b.quantity > 0).map((b) => ({ ...b, item: i })));
}

/** Mock-only one-call dispense. Against Medicuria the step-by-step flow is src/pharmacy/DispenseFlow (reserve → release → preparation → decision → handover). */
export async function dispense(number: string, lines: DispenseLine[], counselling_notes?: string): Promise<Prescription> {
  void lines; void counselling_notes;
  return notYet('one-call dispensing (use the step-by-step dispensing flow)');
}
