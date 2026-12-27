/** Bills, payments and visitor passes: calls for the cashier and the gate. */
import { ApiError, currentRequestLanguage } from '../api/client';
import { hospitalToday } from '../drawn/wire/util';
import { notYet, seg } from '../medicuria/gateway';
import { once } from '../money/once';
import { money, mxMoney as mx } from '../money/units';
export { money };


// ---------- types (server: InvoiceResource, PaymentResource, VisitorPassResource, VisitorResource) ----------
export type InvoiceStatus = 'unpaid' | 'part_paid' | 'paid' | 'waived' | 'deferred' | 'void';
export type InvoiceLine = { charge_id?: string | null; billable_item_id: number | null; kind: string; description: string; qty: number; unit_amount: number; amount: number };
export type Payment = { payment_id?: string; receipt_number: string; invoice_number?: string; amount: number; currency: string; display: string; method: string; reference?: string | null; voided: boolean; created_at?: string };
export type Invoice = {
  /** Printed invoice number (falls back to the Medicuria invoice id while still a draft). */
  number: string; status: InvoiceStatus; currency: string; total: number; outstanding: number;
  display: { total: string; outstanding: string };
  ticket?: string | null; priority?: string | null; department?: { id: string; name: string } | null;
  patient?: { id: number; medical_id?: string | null; full_name: string };
  lines?: InvoiceLine[]; payments?: Payment[];
  waived_reason?: string | null; deferred_reason?: string | null;
  /** Medicuria invoice id and payer (insurer) share, read-only (GET invoices/{id} payerAllocatedMinor + allocations). */
  invoice_id?: string; patient_ref?: string | null;
  coverage?: { payer_minor: number; patient_minor: number; allocations: { payer: string; amount: number; status: string }[] } | null;
};
export type PaymentIntent = { id: number | string; status: string; provider: string; invoice_number: string; display: string; msisdn_last4?: string; failure_reason?: string | null; receipt_number?: string | null };
export type ShiftTotals = { currency: string; total: number; by_method: Record<string, number>; count: number };
export type ShiftReport = { from: string; to: string; totals: ShiftTotals[] };

export type Visitor = { id: number | string; full_name: string | null; phone: string | null; id_number?: string | null; blocked: boolean; blocked_reason?: string | null; blocked_at?: string | null };
export type PassStatus = 'registered' | 'checked_in' | 'checked_out' | 'denied' | 'expired';
export type VisitorPass = {
  id: number | string; pass_code: string; status: PassStatus; visitor?: Visitor | null; patient?: { id: number; full_name: string } | null;
  host_name?: string | null; ward?: string | null; relationship?: string | null; denial_reason?: string | null;
  overstayed: boolean; expires_at?: string | null; checked_in_at?: string | null; checked_out_at?: string | null;
};
export type OnSite = { passes: VisitorPass[]; headcount: number; overstaying: number };

// ---------- helpers ----------
export function errorMessage(data: unknown): string | undefined {
  const e = data as { error?: { message?: string }; message?: string } | null;
  return e?.error?.message ?? e?.message;
}

/*
 * Medicuria M19 billing (operations service, path operations/M19/billing/*). Billing may answer
 * 503 module_not_authorized where the hospital has not enabled it: that error is left to surface.
 */
const B = 'operations/M19/billing';
type MxLine = { description?: string; quantity?: number; unitPriceMinor?: number; netMinor?: number; taxMinor?: number; chargeId?: string | null };
type MxInvPay = { paymentId: string; tenderCode: string; amountMinor: number; status: string; receiptNumber?: string | null };
type MxInvoice = {
  invoiceId: string; invoiceNumber?: string | null; status: string; currency: string; totalMinor: number; paidMinor: number;
  patientDueMinor: number; patientRef?: string; lines?: MxLine[]; payments?: MxInvPay[];
  payerAllocatedMinor?: number; allocations?: { payerRef: string; amountMinor: number; status: string }[];
};
type MxPayment = {
  paymentId: string; invoiceId: string; tenderCode: string; amountMinor: number; currency: string; status: string;
  receiptNumber?: string | null; failureCode?: string | null; externalRef?: string | null; createdAt?: string;
};
type MxTender = { code: string; kind: string; status: string; requires_gateway?: boolean };

/** Said to the person before anything is sent. */
const refuse = (en: string, fr: string): never => { throw new ApiError(422, currentRequestLanguage() === 'fr' ? fr : en); };
const cur = (c: string | undefined) => (c ?? 'XAF').trim();
/** Printed number -> invoice id, learnt from every invoice read (screens address invoices by number). */
const idByNumber = new Map<string, string>();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invoiceStatus(i: MxInvoice): InvoiceStatus {
  switch (i.status) {
    case 'SETTLED': return 'paid';
    case 'CANCELLED': return 'void';
    default: return i.paidMinor > 0 ? 'part_paid' : 'unpaid';
  }
}
function toPayment(p: { paymentId?: string; receiptNumber?: string | null; amountMinor: number; tenderCode: string; status: string; externalRef?: string | null; createdAt?: string }, currency: string, invoiceNumber?: string): Payment {
  return {
    payment_id: p.paymentId, receipt_number: p.receiptNumber ?? '', invoice_number: invoiceNumber, amount: p.amountMinor, currency, display: money(p.amountMinor, currency),
    method: p.tenderCode, reference: p.externalRef ?? null, voided: p.status !== 'CONFIRMED', created_at: p.createdAt,
  };
}
/** An invoice of the billing service in the form the cashier page shows. */
function toInvoice(i: MxInvoice): Invoice {
  const number = i.invoiceNumber || i.invoiceId;
  idByNumber.set(number, i.invoiceId);
  const c = cur(i.currency);
  const outstanding = Math.max(0, i.patientDueMinor ?? 0);
  return {
    number, status: invoiceStatus(i), currency: c, total: i.totalMinor, outstanding,
    display: { total: money(i.totalMinor, c), outstanding: money(outstanding, c) },
    // Medicuria invoices carry a patient reference only (no name, ticket or department on the invoice).
    ticket: null, priority: null, department: null,
    lines: i.lines?.map((l) => ({ charge_id: l.chargeId ?? null, billable_item_id: null, kind: 'charge', description: l.description ?? '', qty: Number(l.quantity ?? 1), unit_amount: l.unitPriceMinor ?? 0, amount: (l.netMinor ?? 0) + (l.taxMinor ?? 0) })),
    payments: i.payments?.map((p) => toPayment(p, c, number)),
    waived_reason: null, deferred_reason: null,
    invoice_id: i.invoiceId, patient_ref: i.patientRef ?? null,
    coverage: (i.payerAllocatedMinor ?? 0) > 0 || (i.allocations?.length ?? 0) > 0
      ? { payer_minor: i.payerAllocatedMinor ?? 0, patient_minor: outstanding, allocations: (i.allocations ?? []).map((a) => ({ payer: a.payerRef, amount: a.amountMinor, status: a.status })) }
      : null,
  };
}
async function invoiceId(number: string): Promise<string> {
  const known = idByNumber.get(number);
  if (known) return known;
  if (UUID_RE.test(number)) return number;
  const rows = await mx.get<MxInvoice[]>('operations', `${B}/invoices`, { limit: 200 });
  rows.forEach(toInvoice);
  const id = idByNumber.get(number);
  return id ?? refuse(`Invoice ${number} was not found.`, `La facture ${number} est introuvable.`);
}
/**
 * Sends one payment. The entry is what the cashier chose, not the amount the bill shows now: after a lost answer a bill paid in full shows
 * nothing more to pay, and the same press must still repeat the first payment.
 */
type PaymentBody = { invoiceId: string; tenderCode: string; amountMinor: number; receivedMinor?: number; externalRef?: string };
const sendPayment = (amount: string, body: PaymentBody): Promise<MxPayment> => once(['pay', body.invoiceId, body.tenderCode, amount, body.externalRef ?? ''].join('|'), body,
  (b, key) => mx.command<MxPayment>('operations', 'POST', `${B}/payments`, { ...b, businessKey: `mobile-${key}` }, key));
async function tenderOfKind(kind: string): Promise<MxTender> {
  const rows = await mx.get<MxTender[]>('operations', `${B}/config/tender-types`);
  const t = rows.find((r) => r.kind === kind && r.status === 'ACTIVE');
  return t ?? refuse('This way of paying is not set up at this hospital.', 'Ce mode de paiement n’est pas configuré dans cet hôpital.');
}
function toIntent(p: MxPayment, invoiceNumber: string, msisdn?: string): PaymentIntent {
  const status = p.status === 'CONFIRMED' ? 'succeeded' : p.status === 'FAILED' ? 'failed' : 'pending';
  return {
    id: p.paymentId, status, provider: p.tenderCode, invoice_number: invoiceNumber, display: money(p.amountMinor, cur(p.currency)),
    msisdn_last4: msisdn?.slice(-4), failure_reason: p.failureCode ?? null, receipt_number: p.receiptNumber ?? null,
  };
}

// ---------- cashier ----------
/** GET invoices?status=ISSUED: issued invoices still owing a patient balance. */
export async function listWaiting(): Promise<Invoice[]> {
  const rows = await mx.get<MxInvoice[]>('operations', `${B}/invoices`, { status: 'ISSUED', limit: 200 });
  return rows.map(toInvoice).filter((i) => i.outstanding > 0);
}
/** GET invoices/{id} (with lines and payments). */
export async function getInvoice(number: string): Promise<Invoice> {
  return toInvoice(await mx.get<MxInvoice>('operations', `${B}/invoices/${seg(await invoiceId(number))}`));
}
/** POST payments {invoiceId, tenderCode (active CASH tender), amountMinor, receivedMinor, businessKey}. Needs the cashier's open drawer. */
export async function recordPayment(number: string, method: 'cash' | 'insurance', amount?: number, reference?: string): Promise<Payment> {
  if (method === 'insurance') return notYet('recording an insurance settlement at the cashier desk');
  const inv = await mx.get<MxInvoice>('operations', `${B}/invoices/${seg(await invoiceId(number))}`);
  const amountMinor = amount ?? inv.patientDueMinor;
  const tender = await tenderOfKind('CASH');
  const p = await sendPayment(amount === undefined ? 'full' : String(amount), { invoiceId: inv.invoiceId, tenderCode: tender.code, amountMinor, receivedMinor: amountMinor, externalRef: reference || undefined });
  return toPayment(p, cur(p.currency), inv.invoiceNumber || inv.invoiceId);
}
/** The hospital's shortest transaction number (M19 transaction_number_min_length); the registered 6 while it cannot be read. The service checks it again. */
async function shortestTransactionNumber(): Promise<number> {
  const read = await mx.get<{ settings?: { key?: string; value?: unknown }[] }>('operations', 'operations/M19/facility-settings').catch(() => null);
  const set = Number(read?.settings?.find((x) => x.key === 'transaction_number_min_length')?.value);
  return Number.isInteger(set) && set >= 1 && set <= 40 ? set : 6;
}
/**
 * POST payments for the full patient balance, with the active mobile money way of paying of the chosen operator. Where the operator is
 * connected (requires_gateway) the phone number is sent and the patient approves; where it is not, the service records the payment at once,
 * so the operator's own transaction number is needed and a phone number is never recorded in its place.
 */
export async function requestMobileMoney(number: string, msisdn: string, provider?: string, transaction?: string): Promise<PaymentIntent> {
  const inv = await mx.get<MxInvoice>('operations', `${B}/invoices/${seg(await invoiceId(number))}`);
  const rows = await mx.get<MxTender[]>('operations', `${B}/config/tender-types`);
  const active = rows.filter((r) => r.kind === 'MOBILE_MONEY' && r.status === 'ACTIVE');
  const chosen = provider?.toLowerCase(), names = (r: MxTender, operator: string) => r.code.toLowerCase().includes(operator);
  // A way of paying that names the other operator is never used in place of the chosen one.
  const tender = (chosen && active.find((r) => names(r, chosen))) || active.find((r) => !chosen || !['mtn', 'orange'].some((o) => names(r, o)))
    || refuse('This operator is not set up at this hospital. Choose another way of paying.', 'Cet opérateur n’est pas configuré dans cet hôpital. Choisissez un autre mode de paiement.');
  const typed = transaction?.trim() ?? '';
  if (!tender.requires_gateway && typed.length < await shortestTransactionNumber()) return refuse('This hospital records mobile money by hand. Write the full transaction number of the operator.', 'Cet hôpital enregistre le mobile money à la main. Écrivez le numéro de transaction complet de l’opérateur.');
  if (tender.requires_gateway && !msisdn) return refuse('Write the patient’s phone number.', 'Écrivez le numéro de téléphone du patient.');
  const p = await sendPayment('full', { invoiceId: inv.invoiceId, tenderCode: tender.code, amountMinor: inv.patientDueMinor, externalRef: tender.requires_gateway ? msisdn : typed });
  return toIntent(p, inv.invoiceNumber || inv.invoiceId, msisdn);
}
/** POST payments/{id}/lookup: asks the provider again while the payment is pending, else returns it as recorded. */
export async function getIntent(id: number | string): Promise<PaymentIntent> {
  const p = await mx.command<MxPayment>('operations', 'POST', `${B}/payments/${seg(id)}/lookup`);
  return toIntent(p, '');
}
export async function waiveInvoice(_number: string, _reason: string): Promise<Invoice> {
  return notYet('waiving an invoice (Medicuria uses discount requests on charges instead)');
}
export async function deferInvoice(_number: string, _reason: string): Promise<Invoice> {
  return notYet('deferring an invoice');
}
/**
 * The caller's own drawer (GET shifts, mine and not CLOSED) with what the service counts on it by way of paying: takenByTender also holds
 * mobile money, card and deposits, which carry no shift of their own. Empty totals when no drawer is open.
 */
export async function shiftReport(): Promise<ShiftReport> {
  const shifts = await mx.get<{ shiftId: string; mine: boolean; status: string; currency: string; openedAt: string; receiptsCount?: number; takenByTender?: { tenderCode: string; amountMinor: number }[] }[]>('operations', `${B}/shifts`);
  const s = shifts.find((x) => x.mine && x.status !== 'CLOSED');
  const now = new Date().toISOString();
  if (!s) return { from: now, to: now, totals: [] };
  const by_method = Object.fromEntries((s.takenByTender ?? []).map((x) => [x.tenderCode, x.amountMinor]));
  return { from: s.openedAt, to: now, totals: [{ currency: cur(s.currency), total: Object.values(by_method).reduce((a, v) => a + v, 0), by_method, count: s.receiptsCount ?? 0 }] };
}
// ---------- security gate ----------
/** HR visitor pass as the service returns it (services/hr-payroll-core VisitorService). */
type MxPass = {
  id: string; code: string; visitorName: string; phone: string | null; patientRef: string | null; wardLabel: string | null;
  validFrom: string; validUntil: string; status: string; gateStatus?: string; checkedInAt: string | null; checkedOutAt: string | null; revokeReason?: string | null;
};
type MxBlock = { id: string; name: string | null; phone: string | null; reason: string; status: string; blockedAt: string };
const DENIED: Record<string, string> = { BLOCKED: 'blocked', REVOKED: 'revoked', NOT_YET_VALID: 'not yet valid' };
function toPass(p: MxPass): VisitorPass {
  const g = p.gateStatus ?? p.status;
  const status: PassStatus = g === 'VALID' ? 'registered' : g === 'CHECKED_IN' ? 'checked_in' : g === 'CHECKED_OUT' ? 'checked_out' : g === 'EXPIRED' ? 'expired' : 'denied';
  return {
    id: p.id, pass_code: p.code, status,
    visitor: { id: p.id, full_name: p.visitorName, phone: p.phone, blocked: g === 'BLOCKED' },
    patient: null, host_name: p.patientRef, ward: p.wardLabel, relationship: null,
    denial_reason: DENIED[g] ?? null,
    overstayed: g === 'CHECKED_IN' && Date.parse(p.validUntil) < Date.now(),
    expires_at: p.validUntil, checked_in_at: p.checkedInAt, checked_out_at: p.checkedOutAt,
  };
}
const toVisitor = (b: MxBlock): Visitor => ({ id: b.id, full_name: b.name, phone: b.phone, blocked: b.status === 'ACTIVE', blocked_reason: b.reason, blocked_at: b.blockedAt });
const V = 'hr/visitors';

// ---------- gate ----------
/** GET hr/visitors/passes/{code}; null when no pass has that code in this hospital. */
export async function findPass(code: string): Promise<VisitorPass | null> {
  try {
    return toPass(await mx.get<MxPass>('hr', `${V}/passes/${seg(code.trim())}`));
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null;
    throw e;
  }
}
/** POST hr/visitors/passes/{code}/check-in; refused (409) when blocked, expired, revoked or already inside. */
export async function checkIn(pass: VisitorPass): Promise<VisitorPass> {
  return toPass(await once(`in|${pass.pass_code}`, undefined, (b, key) => mx.command<MxPass>('hr', 'POST', `${V}/passes/${seg(pass.pass_code)}/check-in`, b, key)));
}
/** POST hr/visitors/passes/{code}/check-out. */
export async function checkOut(pass: VisitorPass): Promise<VisitorPass> {
  return toPass(await once(`out|${pass.pass_code}`, undefined, (b, key) => mx.command<MxPass>('hr', 'POST', `${V}/passes/${seg(pass.pass_code)}/check-out`, b, key)));
}
/** GET hr/visitors/on-site. */
export async function onSite(): Promise<OnSite> {
  const r = await mx.get<{ items: MxPass[] }>('hr', `${V}/on-site`);
  const passes = r.items.map((p) => toPass({ ...p, gateStatus: 'CHECKED_IN' }));
  return { passes, headcount: passes.length, overstaying: passes.filter((p) => p.overstayed).length };
}
/** POST hr/visitors/passes (reception). The service rejects blocked visitors and returns the issued code. */
export async function issuePass(input: { visitorName: string; phone?: string; patientRef?: string; wardLabel?: string; hours: number }): Promise<VisitorPass> {
  const body = { visitorName: input.visitorName, phone: input.phone || null, patientRef: input.patientRef || null, wardLabel: input.wardLabel || null, validFrom: null, validUntil: new Date(Date.now() + input.hours * 3_600_000).toISOString() };
  const r = await once(`pass|${hospitalToday()}|${JSON.stringify(input)}`, body, (b, key) => mx.command<MxPass | { pass: MxPass }>('hr', 'POST', `${V}/passes`, b, key));
  return toPass((r as { pass?: MxPass }).pass ?? (r as MxPass));
}
/** GET hr/visitors/blocked (active entries). */
export async function listBlocked(): Promise<Visitor[]> {
  return (await mx.get<{ items: MxBlock[] }>('hr', `${V}/blocked`)).items.map(toVisitor);
}
/** POST hr/visitors/blocked {name, phone, reason}. The service keeps no ID-document number, so id_number is not sent. */
export async function blockVisitor(input: { phone: string; full_name?: string; id_number?: string; reason: string }): Promise<Visitor> {
  const body = { name: input.full_name || null, phone: input.phone || null, reason: input.reason };
  return toVisitor(await once(`block|${hospitalToday()}|${JSON.stringify(body)}`, body, (b, key) => mx.command<MxBlock>('hr', 'POST', `${V}/blocked`, b, key)));
}
/** POST hr/visitors/blocked/{id}/remove. */
export async function unblockVisitor(id: number | string): Promise<void> {
  await once(`unblock|${id}`, undefined, (b, key) => mx.command<MxBlock>('hr', 'POST', `${V}/blocked/${seg(id)}/remove`, b, key));
}

// ---------- insurance claims + shift close (routes/api_billing.php; claims list = billing:read) ----------
export type ClaimStatus = 'draft' | 'submitted' | 'partially_paid' | 'paid' | 'rejected';
export type Claim = {
  number: string; status: ClaimStatus; payer: { id: number | null; code?: string | null; name?: string | null };
  period_from: string; period_to: string; currency: string;
  total_claimed: number; total_paid: number; total_written_off: number; outstanding: number; submitted_at?: string | null;
};
type MxClaim = { id: string; status: string; payer_id: string; currency: string; total_minor: number; approved_minor?: number | null; service_date?: string | null; created_at: string; submitted_at?: string | null };
function claimStatus(c: MxClaim): ClaimStatus {
  switch (c.status) {
    case 'SUBMITTED': case 'ADJUDICATED': case 'APPEALED': return 'submitted';
    case 'SETTLED': return (c.approved_minor ?? 0) >= c.total_minor ? 'paid' : 'partially_paid';
    case 'CANCELLED': return 'rejected';
    default: return 'draft';
  }
}
/** Insurance service GET claims?limit=50 (M20; 503 module_not_authorized surfaces where not enabled). */
export async function listClaims(): Promise<Claim[]> {
  const rows = await mx.get<MxClaim[]>('insurance', 'insurance/claims', { limit: 50 });
  return rows.map((c) => {
    const status = claimStatus(c);
    const paid = status === 'paid' || status === 'partially_paid' ? (c.approved_minor ?? 0) : 0;
    const day = c.service_date?.slice(0, 10) ?? hospitalToday(new Date(c.created_at));
    return {
      number: c.id, status, payer: { id: null, code: null, name: null }, period_from: day, period_to: day, currency: cur(c.currency),
      total_claimed: c.total_minor, total_paid: paid, total_written_off: status === 'rejected' ? c.total_minor : 0,
      outstanding: status === 'rejected' || status === 'paid' ? 0 : c.total_minor - paid, submitted_at: c.submitted_at ?? null,
    };
  });
}
/**
 * Hands over the caller's own OPEN cash drawer: POST shifts/{id}/submit {expectedVersion}. The service accepts no count from the cashier
 * (Body.of rejects unknown fields, CashierService.submitShift); a different person with m19:shift_approve counts the cash and closes the
 * shift (POST shifts/{id}/close {countedCashMinor, varianceReason}, maker-checker). Returns the expected cash the approver will count against.
 */
export async function closeShift(): Promise<{ id: string; expectedCashMinor: number }> {
  const rows = await mx.get<{ shiftId: string; version: number; canSubmit?: boolean }[]>('operations', `${B}/shifts`, { status: 'OPEN' });
  const mine = rows.find((r) => r.canSubmit);
  if (!mine) return refuse('You have no open cash drawer to hand over.', 'Vous n’avez aucune caisse ouverte à remettre.');
  const r = await once(`submit|${mine.shiftId}|${mine.version}`, { expectedVersion: mine.version }, (body, key) => mx.command<{ shiftId: string; expectedCashMinor: number }>('operations', 'POST', `${B}/shifts/${seg(mine.shiftId)}/submit`, body, key));
  return { id: r.shiftId, expectedCashMinor: r.expectedCashMinor };
}
