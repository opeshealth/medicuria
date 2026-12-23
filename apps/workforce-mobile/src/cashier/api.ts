/**
 * Cashier desk calls to Medicuria M19 billing (services/operations-core billing/BillingApi.java, PrintApi.java).
 * Paths go through the mobile gateway: mx('operations', rest) -> operations/api/v1/<rest>. Everything that
 * records something keeps its key until it is answered (money/once). Refusals are not caught here: screens say them in plain words (plain).
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { seg } from '../medicuria/gateway';
import { once, seen } from '../money/once';
import { mxMoney as mx } from '../money/units';

const B = 'operations/M19/billing';
const post = <T>(entry: string, path: string, body: Record<string, unknown>) => once(entry, body, (b, key) => mx.command<T>('operations', 'POST', `${B}/${path}`, b, key));
const cur = (c: string | undefined | null) => (c ?? 'XAF').trim();

// ---------- shift (CashierService.openShift / shifts / submitShift) ----------
export type Shift = {
  shiftId: string; cashierId: string; currency: string; openingFloatMinor: number; status: 'OPEN' | 'SUBMITTED' | 'CLOSED';
  openedAt: string; submittedAt?: string | null; closedAt?: string | null; expectedCashMinor?: number | null; countedCashMinor?: number | null;
  varianceMinor?: number | null; version: number; mine: boolean; canSubmit: boolean; canClose: boolean;
};
/** GET shifts (m19:read): the caller's own drawer that is not closed yet (OPEN or SUBMITTED), or null. */
export async function myShift(): Promise<Shift | null> {
  const rows = await mx.get<Shift[]>('operations', `${B}/shifts`);
  const mine = rows.find((s) => s.mine && s.status !== 'CLOSED') ?? null;
  if (mine) seen('open|');
  return mine;
}
/** POST shifts {currency, openingFloatMinor} (m19:cashier). 409 shift_already_open when a drawer is already open. */
export async function openShift(currency: string, openingFloatMinor: number): Promise<{ shiftId: string; status: string }> {
  return post(`open|${cur(currency)}|${openingFloatMinor}`, 'shifts', { currency: cur(currency), openingFloatMinor });
}
/**
 * POST shifts/{id}/submit {expectedVersion} (m19:cashier, owner only). The service accepts no other field (Body.of rejects unknown keys),
 * so the cashier's own count cannot be sent: the independent approver (m19:shift_approve, a different person) counts and closes.
 */
export async function submitShift(s: Shift): Promise<{ status: string; expectedCashMinor: number }> {
  return post(`submit|${s.shiftId}|${s.version}`, `shifts/${seg(s.shiftId)}/submit`, { expectedVersion: s.version });
}

// ---------- shift totals by payment method (GET payments?status=CONFIRMED, filtered to the shift) ----------
export type MxPaymentRow = { paymentId: string; invoiceId: string; shiftId?: string | null; tenderCode: string; amountMinor: number; currency: string; status: string; receiptNumber?: string | null; createdAt?: string };
export async function shiftPayments(shiftId: string): Promise<MxPaymentRow[]> {
  const rows = await mx.get<MxPaymentRow[]>('operations', `${B}/payments`, { status: 'CONFIRMED' });
  return rows.filter((p) => p.shiftId === shiftId);
}

// ---------- receipts (CashierService.receipt, BillingPrintService.printReceipt) ----------
export type Receipt = {
  receiptNumber: string; paymentId: string; invoiceId: string; invoiceNumber?: string | null; amountMinor: number; currency: string; tenderCode: string;
  receivedMinor?: number | null; changeMinor?: number | null; balanceAfterMinor?: number | null; issuedBy?: string; issuedAt?: string;
};
/** GET payments/{id}/receipt (m19:read). */
export async function getReceipt(paymentId: string): Promise<Receipt> {
  const r = await mx.get<Receipt>('operations', `${B}/payments/${seg(paymentId)}/receipt`);
  return { ...r, currency: cur(r.currency) };
}
export type PrintedDocument = { documentId: string; docCode: string; locale: string; copyNo: number; duplicate: boolean; official: boolean; contentDigest: string; html: string };
/** POST payments/{id}/receipt/print {locale} (m19:cashier or m19:print). Returns the rendered HTML; 409 payment_not_printable unless CONFIRMED. */
export async function printReceipt(paymentId: string, locale: 'en' | 'fr'): Promise<PrintedDocument> {
  return mx.command('operations', 'POST', `${B}/payments/${seg(paymentId)}/receipt/print`, { locale });
}
/** POST print/daily-reports {locale, from, until} (m19:print). */
export async function printDailyReport(locale: 'en' | 'fr', from: Date, until: Date): Promise<PrintedDocument> {
  return mx.command('operations', 'POST', `${B}/print/daily-reports`, { locale, from: from.toISOString(), until: until.toISOString() });
}
/**
 * Hands the printed HTML to the phone's share sheet (print / save / send to a printer app). Returns false when sharing is not available,
 * in which case the screen shows the document text instead.
 */
export async function shareDocument(doc: PrintedDocument): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const dir = new Directory(Paths.cache, 'medicuria-print');
  if (!dir.exists) dir.create();
  const f = new File(dir, `${doc.docCode}-${doc.documentId}.html`);
  if (!f.exists) f.create();
  f.write(doc.html);
  await Sharing.shareAsync(f.uri, { mimeType: 'text/html', dialogTitle: doc.docCode, UTI: 'public.html' });
  return true;
}
/** Plain text of the printed HTML, for showing on screen when it cannot be shared. */
export const htmlText = (html: string) => {
  // Shown only in a React Native <Text>, never rendered as HTML. Strip until stable so nested fragments cannot survive,
  // then decode entities in one pass so "&amp;lt;" becomes "&lt;" and not "<".
  let s = html.replace(/<(br|\/p|\/div|\/tr|\/h\d|\/li)[^>]*>/gi, '\n');
  for (let prev = ''; prev !== s; ) { prev = s; s = s.replace(/<style[\s\S]*?<\/style\s*>/gi, '').replace(/<[^<>]*>/g, ' '); }
  s = s.replace(/[<>]/g, ' ');
  const ent: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&#39;': "'", '&apos;': "'", '&quot;': '"' };
  return s.replace(/&(nbsp|amp|lt|gt|#39|apos|quot);/g, (m) => ent[m] ?? m).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
};

// ---------- discount request (BillingService.requestDiscount; decision by a second person on the web) ----------
/** POST charges/{id}/discount {discountMinor, basisRef} (m19:capture). Only CALCULATED charges; 409 discount_exceeds_charge / invalid_state. */
export async function requestDiscount(chargeId: string, discountMinor: number, basisRef: string): Promise<unknown> {
  return post(`discount|${chargeId}|${discountMinor}|${basisRef}`, `charges/${seg(chargeId)}/discount`, { discountMinor, basisRef });
}

// ---------- invoice lookup + coverage split (BillingService.invoices / invoiceDetail) ----------
export type InvoiceHit = { invoiceId: string; invoiceNumber?: string | null; status: string; patientRef?: string | null; patientDueMinor: number; totalMinor: number; currency: string };
/**
 * The service has no patient search on invoices (GET invoices takes only status and limit), so this reads the latest 200 and matches
 * the invoice number or the patient reference / Health ID the patient gives.
 */
export async function findInvoices(query: string): Promise<InvoiceHit[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const rows = await mx.get<InvoiceHit[]>('operations', `${B}/invoices`, { limit: 200 });
  return rows.filter((r) => (r.invoiceNumber ?? '').toLowerCase().includes(q) || (r.patientRef ?? '').toLowerCase().includes(q) || r.invoiceId.toLowerCase() === q);
}
export type Allocation = { allocationId: string; payerRef: string; claimRef?: string | null; amountMinor: number; status: string };
export type InvoiceDetail = {
  invoiceId: string; invoiceNumber?: string | null; currency: string; totalMinor: number; patientDueMinor: number;
  lines?: { chargeId?: string | null; description?: string; discountMinor?: number | null }[]; allocations?: Allocation[];
};
/** GET invoices/{id}: payer allocations (insurer share) next to the patient share. Read-only. */
export async function invoiceDetail(invoiceId: string): Promise<InvoiceDetail> {
  const d = await mx.get<InvoiceDetail>('operations', `${B}/invoices/${seg(invoiceId)}`);
  return { ...d, currency: cur(d.currency) };
}

// ---------- refunds (CashierService.requestRefund / refunds / settleRefund; decision by a second person) ----------
export type RefundStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'SETTLED';
export type Refund = {
  refundId: string; paymentId: string; invoiceId: string; amountMinor: number; currency: string; reason: string; status: RefundStatus;
  requestedBy: string; requestedAt: string; decidedBy?: string | null; decisionNote?: string | null; settledAt?: string | null; settlementRef?: string | null; version: number;
  /** NOT_RECEIVED: the payment never arrived; no money was paid back. */
  kind?: string | null;
};
/** GET refunds (m19:read): the facility's latest 200 refunds, newest first. */
export async function listRefunds(): Promise<Refund[]> {
  const rows = await mx.get<Refund[]>('operations', `${B}/refunds`);
  return rows.map((r) => ({ ...r, currency: cur(r.currency) }));
}
/** GET payments?status=CONFIRMED (m19:read): confirmed payments a refund may be requested against. */
export async function confirmedPayments(): Promise<MxPaymentRow[]> {
  const rows = await mx.get<MxPaymentRow[]>('operations', `${B}/payments`, { status: 'CONFIRMED' });
  return rows.map((p) => ({ ...p, currency: cur(p.currency) }));
}
/** What is still refundable on a payment: paid amount less refunds that are not REJECTED (requested, approved or settled). */
export function refundableMinor(p: MxPaymentRow, refunds: Refund[]): number {
  const held = refunds.filter((r) => r.paymentId === p.paymentId && r.status !== 'REJECTED').reduce((a, r) => a + r.amountMinor, 0);
  return Math.max(0, p.amountMinor - held);
}
/**
 * POST payments/{id}/refunds {amountMinor, reason} (m19:refund_request). The service accepts only these two fields and amountMinor > 0;
 * the screen also refuses more than refundableMinor. A different person decides (m19:refund_approve, maker-checker on the service).
 */
export async function requestRefund(paymentId: string, amountMinor: number, reason: string): Promise<{ refundId: string; status: RefundStatus }> {
  return post(`refund|${paymentId}|${amountMinor}|${reason.trim()}`, `payments/${seg(paymentId)}/refunds`, { amountMinor, reason: reason.trim() });
}
/** POST refunds/{id}/settle {settlementRef} (m19:cashier): pays out an APPROVED refund; cash comes from the caller's open drawer. */
export async function settleRefund(refundId: string, settlementRef: string): Promise<{ refundId: string; status: RefundStatus }> {
  return post(`settle|${refundId}|${settlementRef.trim()}`, `refunds/${seg(refundId)}/settle`, { settlementRef: settlementRef.trim() });
}

// ---------- end-of-shift cash-up (CashierService.shifts / closeShift) ----------
/** GET shifts (m19:read) with the variance reason the list returns. */
export type ShiftRow = Shift & { varianceReason?: string | null };
export async function listShifts(status?: 'OPEN' | 'SUBMITTED' | 'CLOSED'): Promise<ShiftRow[]> {
  const rows = await mx.get<ShiftRow[]>('operations', `${B}/shifts`, { status });
  return rows.map((s) => ({ ...s, currency: cur(s.currency) }));
}
/**
 * POST shifts/{id}/close {countedCashMinor, varianceReason?, expectedVersion} (m19:shift_approve). With the hospital's second-person setting on, the
 * service refuses the drawer's own cashier; it always refuses a stale version and a non-zero variance without a reason (variance_reason_required).
 */
export async function closeShiftCount(s: ShiftRow, countedCashMinor: number, varianceReason?: string): Promise<{ status: string; expectedCashMinor: number; countedCashMinor: number; varianceMinor: number }> {
  const body: Record<string, unknown> = { countedCashMinor, expectedVersion: s.version };
  if (varianceReason && varianceReason.trim()) body.varianceReason = varianceReason.trim();
  return post(`close|${s.shiftId}|${JSON.stringify(body)}`, `shifts/${seg(s.shiftId)}/close`, body);
}
