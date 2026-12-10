import { api, API_URL, ApiError, getToken } from '../api/client';

export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === '1';
const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms));

// ---------- types (server: InvoiceResource, PaymentResource, VisitorPassResource, VisitorResource) ----------
export type InvoiceStatus = 'unpaid' | 'part_paid' | 'paid' | 'waived' | 'deferred' | 'void';
export type InvoiceLine = { billable_item_id: number | null; kind: string; description: string; qty: number; unit_amount: number; amount: number };
export type Payment = { receipt_number: string; invoice_number?: string; amount: number; currency: string; display: string; method: string; reference?: string | null; voided: boolean; created_at?: string };
export type Invoice = {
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

/** Write with an Idempotency-Key (routes under the `idempotent` middleware). Same pattern as src/staff/api.ts postIdempotent. */
async function sendIdempotent<T>(method: 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Idempotency-Key': `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/${path.replace(/^\/+/, '')}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) throw new ApiError(res.status, errorMessage(data) ?? `Request failed (${res.status})`, data);
  return data as T;
}
function postIdempotent<T>(path: string, body?: unknown): Promise<T> {
  return sendIdempotent<T>('POST', path, body);
}
const enc = encodeURIComponent;

/** Amounts are integers in minor units (1/100 XAF). */
export const money = (minor: number, currency = 'XAF') => `${Math.round(minor / 100).toLocaleString('fr-FR')} ${currency}`;

// ---------- mocks ----------
const mkInvoice = (n: string, name: string, ticket: string, lines: [string, number][]): Invoice => {
  const total = lines.reduce((s, [, a]) => s + a, 0);
  return {
    number: n, status: 'unpaid', currency: 'XAF', total, outstanding: total, display: { total: money(total), outstanding: money(total) },
    ticket, priority: 'normal', department: { id: 'd1', name: 'General OPD' }, patient: { id: 1, medical_id: 'OPC-0001', full_name: name },
    lines: lines.map(([d, a]) => ({ billable_item_id: 1, kind: 'fee', description: d, qty: 1, unit_amount: a, amount: a })), payments: [],
  };
};
const mockInvoices: Invoice[] = [
  { ...mkInvoice('INV-2026-00151', 'Junior Biya', 'P-008', [['Paediatric consultation', 300000], ['Malaria rapid test', 150000], ['Paracetamol syrup 120 mg/5 ml', 200000]]), department: { id: 'd2', name: 'Paediatrics' } },
  mkInvoice('INV-2026-00152', 'Grace Nkeng', 'A-016', [['General consultation', 300000]]),
  mkInvoice('INV-2026-00153', 'Samuel Tabi', 'A-017', [['General consultation', 300000], ['Full blood count', 450000]]),
  { ...mkInvoice('INV-2026-00154', 'Lydia Fru', 'B-002', [['Antenatal review', 200000]]), department: { id: 'd3', name: 'Maternity' } },
];
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const mkIn = (id: number, v: string, p: string, ward: string, min: number, overstayed = false): VisitorPass =>
  ({ id, pass_code: `VP-${1100 + id}`, status: 'checked_in', visitor: { id, full_name: v, phone: null, blocked: false }, patient: { id, full_name: p }, ward, overstayed, checked_in_at: ago(min) });
const mockPasses: VisitorPass[] = [
  { id: 1, pass_code: 'VP-4821', status: 'registered', visitor: { id: 1, full_name: 'Marie Etoa', phone: '677000111', blocked: false }, patient: { id: 1, full_name: 'Paul Etoa' }, ward: 'Ward 2 · Bed 4', relationship: 'Wife', overstayed: false, expires_at: new Date(new Date().setHours(18, 0, 0, 0)).toISOString() },
  mkIn(2, 'Jean Biya', 'Junior Biya', 'Paeds · Bed 1', 70),
  mkIn(3, 'Sister Nkeng', 'Grace Nkeng', 'Ward 1 · Bed 7', 118, true),
  mkIn(4, 'Alain Tabi', 'Samuel Tabi', 'Ward 3 · Bed 2', 15),
  mkIn(5, 'Lucie Fru', 'Lydia Fru', 'Maternity · Bed 3', 5),
];
const mockBlocked: Visitor[] = [{ id: 9, full_name: 'Audit Blocked', phone: '0201 11 22 22', blocked: true, blocked_reason: 'aggressive behaviour', blocked_at: new Date(new Date().getFullYear(), 9, 3).toISOString() }];

function mockSettle(number: string, status: InvoiceStatus, method?: string, amount?: number): Invoice {
  const inv = mockInvoices.find((i) => i.number === number)!;
  const paid = amount ?? inv.outstanding;
  if (method) inv.payments = [...(inv.payments ?? []), { receipt_number: `RC-${Date.now() % 10000}`, amount: paid, currency: 'XAF', display: money(paid), method, voided: false }];
  inv.outstanding = status === 'unpaid' ? Math.max(0, inv.outstanding - paid) : 0;
  inv.display.outstanding = money(inv.outstanding);
  inv.status = status === 'unpaid' ? (inv.outstanding <= 0 ? 'paid' : 'part_paid') : status;
  return inv;
}

// ---------- cashier (routes/api_billing.php, scope billing:read / billing:write, role cashier|admin) ----------
export async function listWaiting(): Promise<Invoice[]> {
  if (USE_MOCKS) { await delay(); return mockInvoices.filter((i) => i.status === 'unpaid' || i.status === 'part_paid' || i.status === 'deferred'); }
  return (await api.get<{ data: Invoice[] }>('/billing/invoices?per_page=100')).data ?? [];
}
export async function getInvoice(number: string): Promise<Invoice> {
  if (USE_MOCKS) { await delay(); return mockInvoices.find((i) => i.number === number)!; }
  return (await api.get<{ data: Invoice }>(`/billing/invoices/${enc(number)}`)).data;
}
/** POST /billing/invoices/{n}/payments {method, reference?, amount? (minor units)} → 201 PaymentResource. */
export async function recordPayment(number: string, method: 'cash' | 'insurance', amount?: number, reference?: string): Promise<Payment> {
  if (USE_MOCKS) { await delay(); const i = mockSettle(number, 'unpaid', method, amount); return i.payments![i.payments!.length - 1]; }
  return (await postIdempotent<{ data: Payment }>(`/billing/invoices/${enc(number)}/payments`, { method, amount, reference })).data;
}
/** POST /billing/invoices/{n}/mobile-money {msisdn, provider?} → 201 {data: intent}. */
export async function requestMobileMoney(number: string, msisdn: string, provider?: string): Promise<PaymentIntent> {
  if (USE_MOCKS) { await delay(); return { id: 77, status: 'pending', provider: provider ?? 'mtn', invoice_number: number, display: mockInvoices.find((i) => i.number === number)!.display.outstanding, msisdn_last4: msisdn.slice(-4) }; }
  return (await postIdempotent<{ data: PaymentIntent }>(`/billing/invoices/${enc(number)}/mobile-money`, { msisdn, provider })).data;
}
/** GET /billing/payment-intents/{id} (refreshes from the provider). */
export async function getIntent(id: number | string): Promise<PaymentIntent> {
  if (USE_MOCKS) { await delay(); return { id, status: 'succeeded', provider: 'mtn', invoice_number: '', display: '', receipt_number: 'RC-MOCK' }; }
  return (await api.get<{ data: PaymentIntent }>(`/billing/payment-intents/${enc(String(id))}`)).data;
}
/** POST /billing/invoices/{n}/waive {reason} (admin only on the server: 403 for a cashier). */
export async function waiveInvoice(number: string, reason: string): Promise<Invoice> {
  if (USE_MOCKS) { await delay(); return mockSettle(number, 'waived'); }
  return (await postIdempotent<{ data: Invoice }>(`/billing/invoices/${enc(number)}/waive`, { reason })).data;
}
/** POST /billing/invoices/{n}/defer {reason} (G7 route, routes/api_mobile_g7.php) → InvoiceResource; 409 when not unpaid. */
export async function deferInvoice(number: string, reason: string): Promise<Invoice> {
  if (USE_MOCKS) { await delay(); return mockSettle(number, 'deferred'); }
  return (await postIdempotent<{ data: Invoice }>(`/billing/invoices/${enc(number)}/defer`, { reason })).data;
}
/** GET /billing/reports/shift (defaults to today). */
export async function shiftReport(): Promise<ShiftReport> {
  if (USE_MOCKS) { await delay(); return { from: '', to: '', totals: [{ currency: 'XAF', total: 18450000, count: 41, by_method: { mobile_money: 11200000, cash: 5850000, insurance: 1400000, card: 0 } }] }; }
  return (await api.get<{ data: ShiftReport }>('/billing/reports/shift')).data;
}

// ---------- security gate (routes/api_visitors.php, scope visitors:read / visitors:write, role security|admin) ----------
/** GET /visitors/passes/{code} → pass, or null when 404. */
export async function findPass(code: string): Promise<VisitorPass | null> {
  if (USE_MOCKS) { await delay(); return mockPasses.find((p) => p.pass_code.toLowerCase() === code.trim().toLowerCase()) ?? null; }
  try {
    return (await api.get<{ data: VisitorPass }>(`/visitors/passes/${enc(code.trim())}`)).data;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}
export async function checkIn(pass: VisitorPass): Promise<VisitorPass> {
  if (USE_MOCKS) { await delay(); pass.status = 'checked_in'; pass.checked_in_at = new Date().toISOString(); return { ...pass }; }
  return (await postIdempotent<{ data: VisitorPass }>(`/visitors/passes/${enc(pass.pass_code)}/check-in`)).data;
}
export async function checkOut(pass: VisitorPass): Promise<VisitorPass> {
  if (USE_MOCKS) { await delay(); pass.status = 'checked_out'; pass.checked_out_at = new Date().toISOString(); return { ...pass }; }
  return (await postIdempotent<{ data: VisitorPass }>(`/visitors/passes/${enc(pass.pass_code)}/check-out`)).data;
}
/** GET /visitors/on-site → data + meta.headcount / meta.overstaying. */
export async function onSite(): Promise<OnSite> {
  if (USE_MOCKS) { await delay(); const p = mockPasses.filter((x) => x.status === 'checked_in'); return { passes: p, headcount: p.length, overstaying: p.filter((x) => x.overstayed).length }; }
  const r = await api.get<{ data: VisitorPass[]; meta?: { headcount?: number; overstaying?: number } }>('/visitors/on-site');
  return { passes: r.data ?? [], headcount: r.meta?.headcount ?? r.data?.length ?? 0, overstaying: r.meta?.overstaying ?? 0 };
}
export async function listBlocked(): Promise<Visitor[]> {
  if (USE_MOCKS) { await delay(); return [...mockBlocked]; }
  return (await api.get<{ data: Visitor[] }>('/visitors/blocked')).data ?? [];
}
/** POST /visitors/blocked {phone, full_name?, id_number?, reason} → 201 VisitorResource. */
export async function blockVisitor(input: { phone: string; full_name?: string; id_number?: string; reason: string }): Promise<Visitor> {
  if (USE_MOCKS) { await delay(); const v: Visitor = { id: Date.now(), full_name: input.full_name ?? null, phone: input.phone, blocked: true, blocked_reason: input.reason }; mockBlocked.unshift(v); return v; }
  return (await postIdempotent<{ data: Visitor }>('/visitors/blocked', input)).data;
}
/** DELETE /visitors/blocked/{id}. */
export async function unblockVisitor(id: number): Promise<void> {
  if (USE_MOCKS) { await delay(); const i = mockBlocked.findIndex((v) => v.id === id); if (i >= 0) mockBlocked.splice(i, 1); return; }
  await sendIdempotent('DELETE', `/visitors/blocked/${id}`);
}

// ---------- insurance claims + shift close (routes/api_billing.php; claims list = billing:read) ----------
export type ClaimStatus = 'draft' | 'submitted' | 'partially_paid' | 'paid' | 'rejected';
export type Claim = {
  number: string; status: ClaimStatus; payer: { id: number | null; code?: string | null; name?: string | null };
  period_from: string; period_to: string; currency: string;
  total_claimed: number; total_paid: number; total_written_off: number; outstanding: number; submitted_at?: string | null;
};
/** GET /billing/claims?per_page= → paginated {data: Claim[]}. */
export async function listClaims(): Promise<Claim[]> {
  if (USE_MOCKS) {
    await delay();
    return [
      { number: 'CLM-26-0091', status: 'submitted', payer: { id: 1, name: 'CNPS' }, period_from: '2026-10-01', period_to: '2026-10-15', currency: 'XAF', total_claimed: 750000, total_paid: 0, total_written_off: 0, outstanding: 750000 },
      { number: 'CLM-26-0090', status: 'paid', payer: { id: 2, name: 'Activa Assurances' }, period_from: '2026-09-01', period_to: '2026-09-30', currency: 'XAF', total_claimed: 4200000, total_paid: 4200000, total_written_off: 0, outstanding: 0 },
      { number: 'CLM-26-0089', status: 'draft', payer: { id: 1, name: 'CNPS' }, period_from: '2026-09-16', period_to: '2026-09-30', currency: 'XAF', total_claimed: 1850000, total_paid: 0, total_written_off: 0, outstanding: 1850000 },
      { number: 'CLM-26-0088', status: 'rejected', payer: { id: 3, name: 'Saham' }, period_from: '2026-09-01', period_to: '2026-09-30', currency: 'XAF', total_claimed: 900000, total_paid: 0, total_written_off: 900000, outstanding: 0 },
      { number: 'CLM-26-0087', status: 'paid', payer: { id: 1, name: 'CNPS' }, period_from: '2026-09-01', period_to: '2026-09-15', currency: 'XAF', total_claimed: 650000, total_paid: 650000, total_written_off: 0, outstanding: 0 },
    ];
  }
  return (await api.get<{ data: Claim[] }>('/billing/claims?per_page=50')).data ?? [];
}
/** POST /billing/shifts {counted: {cash, ...}, note?} (minor units) → 201 shift row. */
export async function closeShift(countedCashMinor: number, note?: string): Promise<{ id: number }> {
  if (USE_MOCKS) { await delay(); return { id: 1 }; }
  return (await postIdempotent<{ data: { id: number } }>('/billing/shifts', { counted: { cash: countedCashMinor }, note: note || undefined })).data;
}
