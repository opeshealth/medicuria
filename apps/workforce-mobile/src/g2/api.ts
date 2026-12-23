/** Calls and types for check-in and the patient's ticket. */
import { api, ApiError } from '../api/client';
import type { Ticket } from '../patient/types';

import { USE_MOCKS } from '../medicuria/flags';
export { USE_MOCKS };

export type VisitType = {
  code: string;
  name: string;
  prefix: string;
  description: string | null;
  requires_department: boolean;
  department_tier: 'general' | 'specialist' | null;
  default_department_id: string | null;
  requires_questionnaire: boolean;
  requires_vitals: boolean;
  requires_doctor: boolean;
  captures_referral: boolean;
};
export type Department = { id: string; name: string; code: string; description: string | null };
export type QuestionType = 'single' | 'multi' | 'yes_no' | 'scale' | 'number' | 'text' | 'textarea';
export type Question = {
  key: string;
  label: string;
  type: QuestionType;
  options?: Record<string, string>;
  required?: boolean;
  help?: string;
  min?: number;
  max?: number;
  show_if?: { key: string; in: string[] };
};
export type Questionnaire = { code: string; title: string; danger_signs_only?: boolean; questions: Question[] };
export type AnswerValue = string | number | string[];
export type Submission = {
  visit_type: string;
  department_id?: string;
  chief_complaint?: string;
  referring_facility?: string;
  answers?: Record<string, AnswerValue>;
};
export type InvoiceLine = { kind: string; description: string; qty: number; unit_amount: number; amount: number };
export type Invoice = {
  number: string;
  status: string;
  currency: string;
  total: number;
  outstanding: number;
  display: { total: string; outstanding: string };
  ticket: string | null;
  lines: InvoiceLine[];
};
export type PaymentStatus = 'pending' | 'succeeded' | 'failed' | 'expired' | 'cancelled' | 'unapplied' | 'refunded';
export type PaymentIntent = {
  id: string;
  status: PaymentStatus;
  provider: string;
  amount: number;
  currency: string;
  display: string;
  msisdn_last4: string;
  redirect_url: string | null;
  failure_reason: string | null;
  receipt_number: string | null;
};
export type Provider = 'mtn' | 'orange';

function wait<T>(v: T, ms = 300): Promise<T> {
  return new Promise((r) => setTimeout(() => r(v), ms));
}
function data<T>(r: { data: T }): T {
  return r.data;
}

/* ---------- mocks ---------- */
const mockTypes: VisitType[] = [
  { code: 'general', name: 'See a doctor', prefix: 'G', description: 'Illness, pain, a new problem.', requires_department: false, department_tier: 'general', default_department_id: 'd-gen', requires_questionnaire: true, requires_vitals: true, requires_doctor: true, captures_referral: false },
  { code: 'specialist', name: 'Specialist clinic', prefix: 'S', description: 'Eye, dental and other clinics.', requires_department: true, department_tier: 'specialist', default_department_id: null, requires_questionnaire: true, requires_vitals: true, requires_doctor: true, captures_referral: false },
  { code: 'lab', name: 'Laboratory test', prefix: 'L', description: 'Bring your lab request.', requires_department: false, department_tier: null, default_department_id: null, requires_questionnaire: false, requires_vitals: false, requires_doctor: false, captures_referral: false },
];
const mockDepts: Department[] = [
  { id: 'd-eye', name: 'Eye Clinic', code: 'ophthalmology', description: 'Red eye, eye injuries.' },
  { id: 'd-dent', name: 'Dental', code: 'dental', description: 'Toothache, swelling.' },
];
const mockQ: Questionnaire = {
  code: 'general',
  title: 'Questions',
  questions: [
    { key: 'red_flags', label: 'Do you have any of these right now?', type: 'multi', required: true, options: { breathing: 'Difficulty breathing', chest_pain: 'Chest pain', bleeding: 'Heavy bleeding', none: 'None of these' } },
    { key: 'symptom_duration', label: 'Since when?', type: 'single', required: true, options: { lt_24h: 'Less than a day', '1_3d': '1 to 3 days', gt_3d: 'More than 3 days' } },
    { key: 'pain_level', label: 'How much pain?', type: 'scale', required: true, min: 0, max: 10 },
  ],
};
let mockPollCount = 0;
const mockInvoice: Invoice = {
  number: 'INV-0042', status: 'unpaid', currency: 'XAF', total: 750000, outstanding: 750000,
  display: { total: 'XAF 7,500', outstanding: 'XAF 7,500' }, ticket: 'G-014',
  lines: [
    { kind: 'registration', description: 'Registration', qty: 1, unit_amount: 250000, amount: 250000 },
    { kind: 'consultation', description: 'General consultation', qty: 1, unit_amount: 500000, amount: 500000 },
  ],
};
function mockIntent(status: PaymentStatus, receipt: string | null, last4 = '1234'): PaymentIntent {
  return { id: 'pi-mock', status, provider: 'mtn', amount: mockInvoice.outstanding, currency: 'XAF', display: mockInvoice.display.outstanding, msisdn_last4: last4, redirect_url: null, failure_reason: null, receipt_number: receipt };
}

/* ---------- endpoints ---------- */

/** GET /visit-types (public). */
export async function listVisitTypes(): Promise<VisitType[]> {
  if (USE_MOCKS) return wait(mockTypes);
  return data(await api.get<{ data: VisitType[] }>('/visit-types'));
}

/** GET /departments (public). */
export async function listDepartments(): Promise<Department[]> {
  if (USE_MOCKS) return wait(mockDepts);
  return data(await api.get<{ data: Department[] }>('/departments'));
}

/**
 * GET /departments/{id}/questionnaire (public). With visitType (a type that skips the
 * questionnaire) the server returns only the danger-sign questions (danger_signs_only).
 */
export async function getQuestionnaire(departmentId: string, visitType?: string): Promise<Questionnaire> {
  if (USE_MOCKS) return wait(visitType ? { ...mockQ, danger_signs_only: true, questions: mockQ.questions.filter((q) => q.key === 'red_flags') } : mockQ);
  const qs = visitType ? `?visit_type=${encodeURIComponent(visitType)}` : '';
  return data(await api.get<{ data: Questionnaire }>(`/departments/${encodeURIComponent(departmentId)}/questionnaire${qs}`));
}

/** POST /patient/ticket: submit the pre-consult and join the queue (201 QueueItem; 409 already queued; 422 invalid). */
export async function joinQueue(s: Submission): Promise<Ticket> {
  if (USE_MOCKS) {
    const red = s.answers?.red_flags;
    const urgent = Array.isArray(red) && red.some((v) => v !== 'none');
    return wait({ id: 'mock', ticket: 'G-014', status: 'self_registered', priority: urgent ? 'emergency' : 'normal', position: 4 } as unknown as Ticket);
  }
  return data(await api.post<{ data: Ticket }>('/patient/ticket', s));
}

// ---------- Batch 1: intake drafts (save & resume) ----------

export interface IntakeDraft {
  visit_type?: string | null;
  department_id?: string | null;
  questionnaire_code?: string | null;
  chief_complaint?: string | null;
  answers: Record<string, unknown>;
  updated_at?: string | null;
}

export async function getIntakeDraft(): Promise<IntakeDraft | null> {
  if (USE_MOCKS) return null;
  try {
    return data(await api.get<{ data: IntakeDraft | null }>('/patient/ticket/intake'));
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null;
    throw e;
  }
}

export async function saveIntakeDraft(d: { visit_type?: string; department_id?: string | null; questionnaire_code?: string | null; chief_complaint?: string | null; answers: Record<string, unknown> }): Promise<void> {
  if (USE_MOCKS) return;
  await api.put('/patient/ticket/intake', d);
}

export async function dropIntakeDraft(): Promise<void> {
  if (USE_MOCKS) return;
  await api.delete('/patient/ticket/intake');
}

/** GET /patient/invoice (G2 mobile endpoint): open-visit bill or null. */
export async function getMyInvoice(): Promise<Invoice | null> {
  if (USE_MOCKS) return wait(mockInvoice);
  return data(await api.get<{ data: Invoice | null }>('/patient/invoice'));
}

/** POST /patient/payments { msisdn, provider }: needs the payments:initiate scope on the patient token. */
export async function startMobileMoney(msisdn: string, provider: Provider): Promise<PaymentIntent> {
  if (USE_MOCKS) {
    mockPollCount = 0;
    return wait({ ...mockIntent('pending', null, msisdn.slice(-4)), provider });
  }
  return data(await api.post<{ data: PaymentIntent }>('/patient/payments', { msisdn, provider }));
}

/** GET /patient/payments/{id}: poll until the status is final. */
export async function getPayment(id: string): Promise<PaymentIntent> {
  if (USE_MOCKS) {
    mockPollCount += 1;
    const done = mockPollCount >= 3;
    return wait({ ...mockIntent(done ? 'succeeded' : 'pending', done ? 'RCT-0099' : null), id });
  }
  return data(await api.get<{ data: PaymentIntent }>(`/patient/payments/${encodeURIComponent(id)}`));
}

export const isFinal = (s: PaymentStatus) => s !== 'pending';

/** Minor units to "7 500 XAF" (the billing API uses 1/100 minor units also for XAF). */
export function xaf(minor: number): string {
  const units = Math.round(minor / 100);
  return `${units.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} XAF`;
}
