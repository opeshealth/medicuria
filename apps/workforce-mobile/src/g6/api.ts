import { api, API_URL, ApiError, getToken } from '../api/client';

export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === '1';
const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms));

// ---------- types (server shapes: LabOrderResource / LabItemResource / Pharmacy Transform) ----------

export type LabItemStatus = 'ordered' | 'collected' | 'in_progress' | 'resulted' | 'verified' | 'released' | 'cancelled';
export type LabFlag = 'L' | 'H' | 'LL' | 'HH' | 'A' | 'AA';

export type LabItem = {
  id: number;
  /** name is already localised by the server (FR when the app sends Accept-Language: fr). */
  test: { id: number; code: string; name: string; name_fr?: string | null; loinc?: string | null; department: string; kind?: 'lab' | 'imaging' } | null;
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
export type LabTest = { id: number; code: string; name: string; specimen: string | null; department: string; parameters: LabParameter[] };

export type RxItem = {
  id: number; formulary_item_id: number; medicine: string | null; dose: string | null; frequency: string | null;
  duration_days: number | null; quantity: number; quantity_dispensed: number; directions: string | null; status: string;
};
export type Prescription = {
  number: string; status: string; patient: { id: string; name: string | null; medical_id: string | null };
  ticket: string | null; prescriber: string | null; signed_at: string | null; payment_cleared: boolean;
  warnings: unknown[]; items: RxItem[]; notes?: string | null;
};
export type Batch = { id: number; formulary_item_id: number; batch_no: string; expiry_date: string; quantity: number; expired: boolean };
export type FormularyItem = {
  id: number; code: string; generic_name: string; form: string | null; strength: string | null; unit: string | null;
  reorder_level: number | null; on_hand: number; batches?: Batch[]; price?: number | null; is_active?: boolean;
};
export type ExpiryBatch = Batch & { item: FormularyItem };
export type DispenseLine = { prescription_item_id: number; quantity: number; stock_batch_id?: number | null };

// ---------- http ----------

export function errorMessage(data: unknown): string | undefined {
  const e = data as { error?: { message?: string }; message?: string; errors?: Record<string, string[]> } | null;
  const first = e?.errors ? Object.values(e.errors)[0]?.[0] : undefined;
  return e?.error?.message ?? first ?? e?.message;
}

/** POST with an Idempotency-Key header: lab and pharmacy writes use the `idempotent` middleware. */
async function postIdempotent<T>(path: string, body?: unknown): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Idempotency-Key': `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/${path.replace(/^\/+/, '')}`, {
    method: 'POST', headers, body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) throw new ApiError(res.status, errorMessage(data) ?? `Request failed (${res.status})`, data);
  return data as T;
}

// ---------- mocks (sample data taken from the LabTablet / LabResultEntry / PharmacyTablet / PharmacyStock designs) ----------

const at = (h: number, m: number) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };
const num = (key: string, label: string, unit: string, low: number, high: number, extra: Partial<LabParameter> = {}): LabParameter =>
  ({ key, label, type: 'numeric', unit, ranges: [{ low, high }], ...extra });

const mockTests: LabTest[] = [
  { id: 1, code: 'FBC', name: 'Full blood count', specimen: 'EDTA tube', department: 'haematology', parameters: [
    num('hb', 'Haemoglobin', 'g/dL', 12, 15.5, { critical_low: 7, critical_high: 20 }),
    num('wbc', 'White cells', '×10⁹/L', 4, 11),
    num('plt', 'Platelets', '×10⁹/L', 150, 400),
    num('mcv', 'MCV', 'fL', 80, 100),
    num('hct', 'Haematocrit', '%', 36, 46),
    num('neu', 'Neutrophils', '%', 40, 75),
  ] },
  { id: 2, code: 'MRDT', name: 'Malaria RDT', specimen: 'Capillary blood', department: 'parasitology', parameters: [
    { key: 'result', label: 'Malaria antigen', type: 'choice', options: ['Negative', 'Positive'], normal: ['Negative'] },
  ] },
  { id: 3, code: 'GLU', name: 'Blood glucose', specimen: 'Fluoride tube', department: 'biochemistry', parameters: [num('glu', 'Glucose', 'mmol/L', 3.9, 7.8, { critical_low: 2.5, critical_high: 25 })] },
  { id: 4, code: 'WID', name: 'Widal test', specimen: 'Serum', department: 'serology', parameters: [{ key: 'result', label: 'Widal', type: 'choice', options: ['Negative', 'Positive'], normal: ['Negative'] }] },
  { id: 5, code: 'URI', name: 'Urinalysis', specimen: 'Urine', department: 'biochemistry', parameters: [{ key: 'result', label: 'Urinalysis', type: 'text' }] },
  { id: 6, code: 'STO', name: 'Stool exam', specimen: 'Stool', department: 'parasitology', parameters: [{ key: 'result', label: 'Stool exam', type: 'text' }] },
  { id: 7, code: 'HIV', name: 'HIV screening', specimen: 'Serum', department: 'serology', parameters: [{ key: 'result', label: 'HIV 1/2', type: 'choice', options: ['Non-reactive', 'Reactive'], normal: ['Non-reactive'] }] },
  { id: 8, code: 'HB', name: 'Haemoglobin', specimen: 'EDTA tube', department: 'haematology', parameters: [num('hb', 'Haemoglobin', 'g/dL', 12, 15.5, { critical_low: 7, critical_high: 20 })] },
];
const P = {
  ama: { id: 'p1', medical_id: 'OP-1001', full_name: 'Ama Mensah' },
  paul: { id: 'p2', medical_id: 'OP-1002', full_name: 'Paul Etoa' },
  lydia: { id: 'p3', medical_id: 'OP-1003', full_name: 'Lydia Fru' },
  junior: { id: 'p4', medical_id: 'OP-1004', full_name: 'Junior Biya' },
  grace: { id: 'p5', medical_id: 'OP-1005', full_name: 'Grace Nkeng' },
  samuel: { id: 'p6', medical_id: 'OP-1006', full_name: 'Samuel Tabi' },
};
let itemSeq = 10;
const mkItem = (testId: number, status: LabItemStatus, extra: Partial<LabItem> = {}): LabItem => {
  const t = mockTests.find((x) => x.id === testId)!;
  return { id: ++itemSeq, test: { id: t.id, code: t.code, name: t.name, department: t.department }, status, specimen_id: null, collected_at: null,
    result: null, flags: null, is_critical: null, comment: null, resulted_by: null, verified_by: null, ...extra };
};
const mkOrder = (number: string, ticket: string, patient: LabOrder['patient'], by: string, time: string, priority: string, items: LabItem[]): LabOrder =>
  ({ number, status: items[0].status, priority, clinical_notes: null, queue_id: null, ticket, patient, ordered_by: { id: 9, name: by }, created_at: time, items });
let mockOrders: LabOrder[] = [
  mkOrder('LAB-26-01490', 'E-003', P.paul, 'Dr. Ngo', at(8, 52), 'stat', [mkItem(3, 'ordered')]),
  mkOrder('LAB-26-01488', 'A-014', P.ama, 'Dr. Ngo', at(8, 47), 'routine', [mkItem(4, 'ordered')]),
  mkOrder('LAB-26-01480', 'B-002', P.lydia, 'Dr. Atem', at(8, 30), 'routine', [mkItem(5, 'ordered')]),
  mkOrder('LAB-26-01484', 'P-008', P.junior, 'Tech. Ewane', at(8, 41), 'routine', [mkItem(2, 'in_progress', { specimen_id: 'LAB-26-01484', collected_at: at(8, 41) })]),
  mkOrder('LAB-26-01482', 'A-014', P.ama, 'Dr. Ngo', at(8, 44), 'routine', [mkItem(1, 'collected', { specimen_id: 'LAB-26-01482', collected_at: at(8, 44), comment: 'Microcytic picture. Suggest iron studies.' })]),
  mkOrder('LAB-26-01478', 'A-016', P.grace, 'Tech. Ewane', at(8, 20), 'routine', [mkItem(6, 'collected', { specimen_id: 'LAB-26-01478', collected_at: at(8, 20) })]),
  mkOrder('LAB-26-01476', 'A-014', P.ama, 'Tech. Ewane', at(8, 55), 'routine', [mkItem(1, 'resulted', { specimen_id: 'LAB-26-01476', collected_at: at(8, 30),
    result: { hb: 10.8, wbc: 7.2, plt: 245, mcv: 74, hct: 33, neu: 58 }, flags: { hb: 'L', mcv: 'L', hct: 'L' }, resulted_by: 3, comment: 'Microcytic picture. Suggest iron studies.' })]),
  mkOrder('LAB-26-01474', 'A-017', P.samuel, 'Tech. Mbah', at(8, 38), 'routine', [mkItem(7, 'resulted', { specimen_id: 'LAB-26-01474', collected_at: at(8, 10), result: { result: 'Non-reactive' }, resulted_by: 4 })]),
  mkOrder('LAB-26-01470', 'A-014', P.ama, 'Tech. Mbah', at(8, 40), 'routine', [mkItem(2, 'released', { specimen_id: 'LAB-26-01470', collected_at: at(8, 5), result: { result: 'Negative' }, resulted_by: 3, verified_by: 4 })]),
  mkOrder('LAB-26-01468', 'B-002', P.lydia, 'Tech. Mbah', at(8, 12), 'routine', [mkItem(8, 'released', { specimen_id: 'LAB-26-01468', collected_at: at(7, 50), result: { hb: 12.6 }, resulted_by: 3, verified_by: 4 })]),
];

const rxItem = (id: number, fid: number, medicine: string, directions: string, quantity: number): RxItem =>
  ({ id, formulary_item_id: fid, medicine, dose: null, frequency: null, duration_days: null, quantity, quantity_dispensed: 0, directions, status: 'pending' });
const mkRx = (number: string, name: string, ticket: string | null, prescriber: string, paid: boolean, items: RxItem[]): Prescription =>
  ({ number, status: 'issued', patient: { id: number, name, medical_id: null }, ticket, prescriber, signed_at: at(9, 2), payment_cleared: paid, warnings: [], notes: null, items });
let mockRx: Prescription[] = [
  mkRx('RX-26-0412', 'Ama Mensah', 'A-014', 'Dr. Ngo', true, [
    rxItem(21, 1, 'Paracetamol 500 mg tablets', '2 tablets · 3 times a day · 5 days', 30),
    rxItem(22, 2, 'Ferrous sulfate 200 mg tablets', '1 tablet · once daily with food · 30 days', 30),
  ]),
  mkRx('RX-26-0413', 'Paul Etoa', 'E-003', 'Emergency', false, [
    rxItem(23, 3, 'Artemether-lumefantrine 20/120', '4 tablets · twice a day · 3 days', 24),
    rxItem(24, 1, 'Paracetamol 500 mg tablets', '2 tablets · 3 times a day · 3 days', 18),
    rxItem(25, 5, 'ORS sachets', '1 sachet after each loose stool', 10),
  ]),
  mkRx('RX-26-0414', 'Junior Biya', 'P-008', 'Paediatrics', true, [rxItem(26, 4, 'Amoxicillin 250 mg/5 ml syrup', '5 ml · 3 times a day · 7 days', 1)]),
  mkRx('RX-26-0415', 'Lydia Fru', 'B-002', 'Maternity', false, [rxItem(27, 6, 'Oxytocin 10 IU injection', '10 IU IM once', 1)]),
];
const stk = (id: number, code: string, name: string, strength: string, form: string, reorder: number, batch: string, expiry: string, qty: number): FormularyItem =>
  ({ id, code, generic_name: name, form, strength: strength || null, unit: form, reorder_level: reorder, on_hand: qty,
    batches: [{ id: 100 + id, formulary_item_id: id, batch_no: batch, expiry_date: expiry, quantity: qty, expired: false }] });
const mockStock: FormularyItem[] = [
  stk(1, 'PCM', 'Paracetamol', '500 mg', 'tablets', 300, 'PCM-2408', '2027-08-31', 1240),
  stk(2, 'FES', 'Ferrous sulfate', '200 mg', 'tablets', 100, 'FES-2406', '2027-06-30', 46),
  stk(3, 'ALU', 'Artemether-lumefantrine', '20/120', 'tablets', 60, 'ALU-2501', '2026-12-31', 180),
  stk(4, 'AMX', 'Amoxicillin', '250 mg/5 ml', 'syrup', 20, 'AMX-2409', '2027-09-30', 64),
  stk(5, 'ORS', 'ORS', '', 'sachets', 50, 'ORS-2407', '2028-07-31', 25),
  stk(6, 'OXY', 'Oxytocin', '10 IU', 'injection', 10, 'OXY-2412', '2027-01-15', 38),
  stk(7, 'MET', 'Metformin', '500 mg', 'tablets', 200, 'MET-2410', '2027-10-31', 880),
];
/** Batches that expire within 90 days (server view=expiry). */
const soon = (d: string) => new Date(d).getTime() - Date.now() < 90 * 864e5;

// ---------- lab ----------

export async function listLabOrders(kind?: 'lab' | 'imaging'): Promise<LabOrder[]> {
  if (USE_MOCKS) { await delay(); return mockOrders; }
  const qs = kind ? `?kind=${kind}&per_page=100` : '?per_page=100';
  const r = await api.get<{ data: LabOrder[] }>(`/lab/orders${qs}`);
  return r.data ?? [];
}

export async function getLabOrder(number: string): Promise<LabOrder> {
  if (USE_MOCKS) { await delay(); const o = mockOrders.find((x) => x.number === number); if (!o) throw new ApiError(404, 'Not found', null); return o; }
  return (await api.get<{ data: LabOrder }>(`/lab/orders/${encodeURIComponent(number)}`)).data;
}

let testsCache: LabTest[] | null = null;
export async function getLabTests(): Promise<LabTest[]> {
  if (USE_MOCKS) return mockTests;
  if (!testsCache) testsCache = (await api.get<{ data: LabTest[] }>('/lab/tests')).data ?? [];
  return testsCache;
}

function mockSetItem(itemId: number, patch: Partial<LabItem>) {
  mockOrders = mockOrders.map((o) => ({ ...o, items: o.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) }));
}

/** POST /lab/orders/{number}/collect (all items when none given). */
export async function collectSample(number: string, items?: number[]): Promise<LabOrder> {
  if (USE_MOCKS) {
    await delay();
    mockOrders = mockOrders.map((o) => (o.number === number ? { ...o, status: 'collected', items: o.items.map((i) => (i.status === 'ordered' ? { ...i, status: 'collected' as const, collected_at: new Date().toISOString() } : i)) } : o));
    return getLabOrder(number);
  }
  return (await postIdempotent<{ data: LabOrder }>(`/lab/orders/${encodeURIComponent(number)}/collect`, items ? { items } : {})).data;
}

/** POST /lab/items/{id}/result {values, comment} → 201 LabItem (flags computed by the server). */
export async function enterResult(itemId: number, values: Record<string, string | number>, comment?: string): Promise<LabItem> {
  if (USE_MOCKS) { await delay(); mockSetItem(itemId, { status: 'resulted', result: values, comment: comment ?? null, resulted_by: 1 }); return mockOrders.flatMap((o) => o.items).find((i) => i.id === itemId)!; }
  return (await postIdempotent<{ data: LabItem }>(`/lab/items/${itemId}/result`, { values, comment: comment || null })).data;
}

/** POST /lab/items/{id}/verify. The server refuses (422/409) when the verifier entered the result. */
export async function verifyResult(itemId: number): Promise<LabItem> {
  if (USE_MOCKS) { await delay(); mockSetItem(itemId, { status: 'verified', verified_by: 2 }); return mockOrders.flatMap((o) => o.items).find((i) => i.id === itemId)!; }
  return (await postIdempotent<{ data: LabItem }>(`/lab/items/${itemId}/verify`)).data;
}

export async function releaseResult(itemId: number): Promise<LabItem> {
  if (USE_MOCKS) { await delay(); mockSetItem(itemId, { status: 'released' }); return mockOrders.flatMap((o) => o.items).find((i) => i.id === itemId)!; }
  return (await postIdempotent<{ data: LabItem }>(`/lab/items/${itemId}/release`)).data;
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
    return null;
  }
  if (p.type === 'choice') {
    if (p.critical?.includes(raw)) return 'AA';
    if (p.normal && !p.normal.includes(raw)) return 'A';
  }
  return null;
}

// ---------- pharmacy ----------

export async function listPrescriptions(): Promise<Prescription[]> {
  if (USE_MOCKS) { await delay(); return mockRx.filter((r) => r.status === 'issued' || r.status === 'partially_dispensed'); }
  return (await api.get<{ data: Prescription[] }>('/pharmacy/prescriptions?per_page=100')).data ?? [];
}

export async function getPrescription(number: string): Promise<Prescription> {
  if (USE_MOCKS) { await delay(); const r = mockRx.find((x) => x.number === number); if (!r) throw new ApiError(404, 'Not found', null); return r; }
  return (await api.get<{ data: Prescription }>(`/pharmacy/prescriptions/${encodeURIComponent(number)}`)).data;
}

/** GET /pharmacy/stock (view=all, with FEFO batches) filtered by a search term. */
export async function searchStock(q: string): Promise<FormularyItem[]> {
  if (USE_MOCKS) { await delay(); return mockStock; }
  return (await api.get<{ data: FormularyItem[] }>(`/pharmacy/stock?per_page=100&q=${encodeURIComponent(q)}`)).data ?? [];
}

export async function lowStock(): Promise<FormularyItem[]> {
  if (USE_MOCKS) { await delay(); return mockStock.filter((i) => i.reorder_level != null && i.on_hand <= i.reorder_level); }
  return (await api.get<{ data: FormularyItem[] }>('/pharmacy/stock?view=low')).data ?? [];
}

export async function nearExpiry(): Promise<ExpiryBatch[]> {
  if (USE_MOCKS) { await delay(); return mockStock.flatMap((i) => (i.batches ?? []).filter((b) => soon(b.expiry_date)).map((b) => ({ ...b, item: i }))); }
  return (await api.get<{ data: ExpiryBatch[] }>('/pharmacy/stock?view=expiry')).data ?? [];
}

/** POST /pharmacy/prescriptions/{number}/dispense → 201 {data:{id, prescription, lines:[{batch_no, expiry_date, quantity}]}}. */
export async function dispense(number: string, lines: DispenseLine[], counselling_notes?: string): Promise<Prescription> {
  if (USE_MOCKS) {
    await delay();
    mockRx = mockRx.map((r) => (r.number === number ? { ...r, status: 'dispensed', items: r.items.map((i) => ({ ...i, quantity_dispensed: i.quantity, status: 'dispensed' })) } : r));
    return getPrescription(number);
  }
  const r = await postIdempotent<{ data: { prescription: Prescription } }>(`/pharmacy/prescriptions/${encodeURIComponent(number)}/dispense`, {
    lines, counselling_notes: counselling_notes || null,
  });
  return r.data.prescription;
}
