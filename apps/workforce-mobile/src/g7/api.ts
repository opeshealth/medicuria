import { mx, notYet, seg } from '../medicuria/gateway';

export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === '1';

// ---------- types (server: InvoiceResource, PaymentResource, VisitorPassResource, VisitorResource) ----------
export type InvoiceStatus = 'unpaid' | 'part_paid' | 'paid' | 'waived' | 'deferred' | 'void';
export type InvoiceLine = { billable_item_id: number | null; kind: string; description: string; qty: number; unit_amount: number; amount: number };
export type Payment = { receipt_number: string; invoice_number?: string; amount: number; currency: string; display: string; method: string; reference?: string | null; voided: boolean; created_at?: string };
export type Invoice = {
  /** Printed invoice number (falls back to the Medicuria invoice id while still a draft). */
  number: string; status: InvoiceStatus; currency: string; total: number; outstanding: number;
  display: { total: string; outstanding: string };
  ticket?: string | null; priority?: string | null; department?: { id: string; name: string } | null;
  patient?: { id: number; medical_id?: string | null; full_name: string };
  lines?: InvoiceLine[]; payments?: Payment[];
  waived_reason?: string | null; deferred_reason?: string | null;
};
export type PaymentIntent = { id: number | string; status: string; provider: string; invoice_number: string; display: string; msisdn_last4?: string; failure_reason?: string | null; receipt_number?: string | null };
export type ShiftTotals = { currency: string; total: number; by_method: Record<string, number>; count: number };
export type ShiftReport = { from: string; to: string; totals: ShiftTotals[] };

export type Visitor = { id: number; full_name: string | null; phone: string | null; id_number?: string | null; blocked: boolean; blocked_reason?: string | null; blocked_at?: string | null };
export type PassStatus = 'registered' | 'checked_in' | 'checked_out' | 'denied' | 'expired';
export type VisitorPass = {
  id: number; pass_code: string; status: PassStatus; visitor?: Visitor | null; patient?: { id: number; full_name: string } | null;
  host_name?: string | null; ward?: string | null; relationship?: string | null; denial_reason?: string | null;
  overstayed: boolean; expires_at?: string | null; checked_in_at?: string | null; checked_out_at?: string | null;
};
export type OnSite = { passes: VisitorPass[]; headcount: number; overstaying: number };

// ---------- helpers ----------
export function errorMessage(data: unknown): string | undefined {
  const e = data as { error?: { message?: string }; message?: string } | null;
  return e?.error?.message ?? e?.message;
}

/** Amounts are integers in minor units (1/100 XAF). */
export const money = (minor: number, currency = 'XAF') => `${Math.round(minor / 100).toLocaleString('fr-FR')} ${currency}`;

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
};
type MxPayment = {
  paymentId: string; invoiceId: string; tenderCode: string; amountMinor: number; currency: string; status: string;
  receiptNumber?: string | null; failureCode?: string | null; externalRef?: string | null; createdAt?: string;
};
type MxTender = { code: string; kind: string; status: string; requires_gateway?: boolean };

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
function toPayment(p: { receiptNumber?: string | null; amountMinor: number; tenderCode: string; status: string; externalRef?: string | null; createdAt?: string }, currency: string, invoiceNumber?: string): Payment {
  return {
    receipt_number: p.receiptNumber ?? '', invoice_number: invoiceNumber, amount: p.amountMinor, currency, display: money(p.amountMinor, currency),
    method: p.tenderCode, reference: p.externalRef ?? null, voided: p.status !== 'CONFIRMED', created_at: p.createdAt,
  };
}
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
    lines: i.lines?.map((l) => ({ billable_item_id: null, kind: 'charge', description: l.description ?? '', qty: Number(l.quantity ?? 1), unit_amount: l.unitPriceMinor ?? 0, amount: (l.netMinor ?? 0) + (l.taxMinor ?? 0) })),
    payments: i.payments?.map((p) => toPayment(p, c, number)),
    waived_reason: null, deferred_reason: null,
  };
}
async function invoiceId(number: string): Promise<string> {
  const known = idByNumber.get(number);
  if (known) return known;
  if (UUID_RE.test(number)) return number;
  const rows = await mx.get<MxInvoice[]>('operations', `${B}/invoices`, { limit: 200 });
  rows.forEach(toInvoice);
  const id = idByNumber.get(number);
  if (!id) throw new Error(`Invoice ${number} not found`);
  return id;
}
async function tenderOfKind(kind: string): Promise<MxTender> {
  const rows = await mx.get<MxTender[]>('operations', `${B}/config/tender-types`);
  const t = rows.find((r) => r.kind === kind && r.status === 'ACTIVE');
  if (!t) throw new Error(`No active ${kind.toLowerCase().replace('_', ' ')} payment method is configured`);
  return t;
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
  const businessKey = `mobile-${inv.invoiceId}-${Date.now().toString(36)}`;
  const p = await mx.command<MxPayment>('operations', 'POST', `${B}/payments`, {
    invoiceId: inv.invoiceId, tenderCode: tender.code, amountMinor, receivedMinor: amountMinor, businessKey, externalRef: reference || undefined,
  });
  return toPayment(p, cur(p.currency), inv.invoiceNumber || inv.invoiceId);
}
/** POST payments with the active gateway MOBILE_MONEY tender; the phone number goes as externalRef. Full patient balance. */
export async function requestMobileMoney(number: string, msisdn: string, provider?: string): Promise<PaymentIntent> {
  const inv = await mx.get<MxInvoice>('operations', `${B}/invoices/${seg(await invoiceId(number))}`);
  const rows = await mx.get<MxTender[]>('operations', `${B}/config/tender-types`);
  const active = rows.filter((r) => r.kind === 'MOBILE_MONEY' && r.status === 'ACTIVE');
  const tender = (provider && active.find((r) => r.code.toLowerCase().includes(provider.toLowerCase()))) || active[0];
  if (!tender) throw new Error('No active mobile money payment method is configured');
  const p = await mx.command<MxPayment>('operations', 'POST', `${B}/payments`, {
    invoiceId: inv.invoiceId, tenderCode: tender.code, amountMinor: inv.patientDueMinor, businessKey: `mobile-${inv.invoiceId}-${Date.now().toString(36)}`, externalRef: msisdn,
  });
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
export async function shiftReport(): Promise<ShiftReport> {
  return notYet('the cashier shift totals by payment method');
}

// ---------- security gate ----------
export async function findPass(_code: string): Promise<VisitorPass | null> { return notYet('visitor passes'); }
export async function checkIn(_pass: VisitorPass): Promise<VisitorPass> { return notYet('visitor gate check-in'); }
export async function checkOut(_pass: VisitorPass): Promise<VisitorPass> { return notYet('visitor gate check-out'); }
export async function onSite(): Promise<OnSite> { return notYet('the list of visitors on site'); }
export async function listBlocked(): Promise<Visitor[]> { return notYet('the visitor blocklist'); }
export async function blockVisitor(_input: { phone: string; full_name?: string; id_number?: string; reason: string }): Promise<Visitor> { return notYet('the visitor blocklist'); }
export async function unblockVisitor(_id: number): Promise<void> { return notYet('the visitor blocklist'); }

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
    const day = (c.service_date ?? c.created_at).slice(0, 10);
    return {
      number: c.id, status, payer: { id: null, code: null, name: null }, period_from: day, period_to: day, currency: cur(c.currency),
      total_claimed: c.total_minor, total_paid: paid, total_written_off: status === 'rejected' ? c.total_minor : 0,
      outstanding: status === 'rejected' || status === 'paid' ? 0 : c.total_minor - paid, submitted_at: c.submitted_at ?? null,
    };
  });
}
/**
 * Hands over the caller's own OPEN cash drawer: POST shifts/{id}/submit {expectedVersion}. In Medicuria the cash is counted
 * and the shift closed by a different approver, so the counted amount entered here is not sent.
 */
export async function closeShift(_countedCashMinor: number, _note?: string): Promise<{ id: number | string }> {
  const rows = await mx.get<{ shiftId: string; version: number; canSubmit?: boolean }[]>('operations', `${B}/shifts`, { status: 'OPEN' });
  const mine = rows.find((r) => r.canSubmit);
  if (!mine) throw new Error('You have no open cash drawer to hand over');
  const r = await mx.command<{ shiftId: string }>('operations', 'POST', `${B}/shifts/${seg(mine.shiftId)}/submit`, { expectedVersion: mine.version });
  return { id: r.shiftId };
}
