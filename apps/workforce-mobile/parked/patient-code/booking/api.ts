import { api } from '../../../src/api/client';

/* Group g4 data: booking, Health ID, profile, registration. Mocks with EXPO_PUBLIC_USE_MOCKS=1. */
import { USE_MOCKS } from '../flags';
import { daysAfter, hospitalInstant, hospitalToday, typedDate } from '../../../src/drawn/wire/util';
export { USE_MOCKS };
const delay = <T,>(v: T, ms = 300) => new Promise<T>((r) => setTimeout(() => r(v), ms));

export type Clinic = { id: string; name: string; description?: string | null };
export type Slot = { clinic_session_id: number; starts_at: string; ends_at: string; capacity: number; available: number };
export type Appointment = { id: number | string; reference: string; status: string; starts_at: string; department?: { id: string; name: string } | null; can_change_online?: boolean };
export type AppointmentDetail = {
  id: number | string; reference: string; status: string; source?: string;
  starts_at: string; ends_at: string | null; clinic_session_id?: number;
  department?: { id: string; name: string } | null;
  visit_type?: { code: string; name: string } | null;
  doctor?: { id: number; name: string } | null;
  patient?: { id: string; full_name: string; medical_id: string | null } | null;
  notes?: string | null;
  can_change_online?: boolean;
  checked_in_at?: string | null;
  queue_id?: number | null;
  cancelled_at?: string | null;
};
export type HealthCard = {
  full_name: string; medical_id: string | null; health_id: string | null; pending_health_id: string | null; verified: boolean;
  dob: string | null; gender: string | null; blood_group: string | null; allergies: string | null;
  address?: string | null; profession?: string | null; marital_status?: string | null;
  emergency_contact_name?: string | null; emergency_contact_phone?: string | null; emergency_contact_relation?: string | null;
  photo?: string | null;
};
export type Receipt = { number: string; status: 'unpaid' | 'paid' | 'waived' | 'deferred'; total: number; currency: string; paid_at: string | null; created_at: string | null };
export type ConsentItem = { purpose: string; description?: string | null; granted: boolean; recorded_at?: string | null };
export type Registration = {
  full_name: string; phone: string; email?: string; gender?: 'male' | 'female'; dob?: string;
  address?: string; profession?: string;
  blood_group?: string; allergies?: string;
  marital_status?: 'single' | 'married' | 'divorced' | 'widowed' | 'separated' | 'other';
  emergency_contact_name?: string; emergency_contact_phone?: string;
  emergency_contact_relation?: 'spouse' | 'father' | 'mother' | 'parent' | 'sibling' | 'child' | 'friend' | 'guardian' | 'other';
  /** Optional small JPEG/PNG data URI the patient chose to take. */
  photo?: string;
  consent: { care: boolean; sms_notifications?: boolean; opescare_sharing?: boolean };
};

function mockSlots(): Slot[] {
  const out: Slot[] = [];
  for (let d = 0; d < 5; d++) {
    for (const h of [8, 9, 10, 11, 14, 15]) {
      const s = new Date(hospitalInstant(typedDate(daysAfter(hospitalToday(), d)), `${h}:00`)!);
      const e = new Date(s.getTime() + 30 * 60000);
      out.push({ clinic_session_id: 1, starts_at: s.toISOString(), ends_at: e.toISOString(), capacity: 4, available: (h + d) % 3 === 0 ? 0 : 2 });
    }
  }
  return out;
}

export async function getClinics(): Promise<Clinic[]> {
  if (USE_MOCKS) return delay([{ id: 'c1', name: 'General medicine' }, { id: 'c2', name: 'Maternity' }, { id: 'c3', name: 'Paediatrics' }]);
  return (await api.get<{ data: Clinic[] }>('/departments')).data;
}

/** All slots (full ones included, so they show as disabled). */
export async function getSlots(departmentId: string, from: string, to: string): Promise<Slot[]> {
  if (USE_MOCKS) return delay(mockSlots());
  const q = `department_id=${encodeURIComponent(departmentId)}&from=${from}&to=${to}&only_available=0`;
  return (await api.get<{ data: Slot[] }>(`/patient/appointments/slots?${q}`)).data;
}

export async function getAppointments(): Promise<Appointment[]> {
  if (USE_MOCKS) return delay([]);
  return (await api.get<{ data: Appointment[] }>('/patient/appointments')).data;
}

export async function book(slot: Slot): Promise<Appointment> {
  if (USE_MOCKS) return delay({ id: 1, reference: 'APT-MOCK1', status: 'booked', starts_at: slot.starts_at });
  return (await api.post<{ data: Appointment }>('/patient/appointments', { clinic_session_id: slot.clinic_session_id, starts_at: slot.starts_at })).data;
}

export async function cancelAppointment(id: Appointment['id']): Promise<Appointment> {
  if (USE_MOCKS) return delay({ id, reference: 'APT-MOCK1', status: 'cancelled', starts_at: new Date().toISOString() });
  return (await api.post<{ data: Appointment }>(`/patient/appointments/${id}/cancel`, {})).data;
}

export async function getAppointment(id: Appointment['id']): Promise<AppointmentDetail> {
  if (USE_MOCKS) return delay({ id, reference: 'APT-MOCK1', status: 'booked', starts_at: new Date().toISOString(), ends_at: null, notes: null, department: { id: 'd1', name: 'General medicine' }, visit_type: { code: 'CONS', name: 'Consultation' }, doctor: { id: 1, name: 'Dr Demo' }, patient: null, queue_id: null, can_change_online: true, checked_in_at: null, cancelled_at: null });
  return (await api.get<{ data: AppointmentDetail }>(`/patient/appointments/${id}`)).data;
}

export async function rescheduleAppointment(id: Appointment['id'], slot: Slot): Promise<Appointment> {
  if (USE_MOCKS) return delay({ id, reference: 'APT-MOCK1', status: 'booked', starts_at: slot.starts_at });
  return (await api.post<{ data: Appointment }>(`/patient/appointments/${id}/reschedule`, { clinic_session_id: slot.clinic_session_id, starts_at: slot.starts_at })).data;
}

export async function getHealthCard(): Promise<HealthCard> {
  if (USE_MOCKS) return delay({ full_name: 'Ngozi Bello', medical_id: 'MRN-000123', health_id: 'CM-HID-4F2A-9K7B-21QX', pending_health_id: null, verified: true, dob: '1990-04-02', gender: 'female', blood_group: 'O+', allergies: 'Penicillin' });
  return (await api.get<{ data: HealthCard }>('/patient/health-id')).data;
}

export async function startHealthIdLink(healthId: string): Promise<{ challenge_id?: string; destination?: string; linked?: boolean }> {
  if (USE_MOCKS) return delay({ challenge_id: 'mock', destination: '••••233' });
  // 202 → SMS code sent (default); 200 {linked:true} → admin allows linking without verification.
  return (await api.post<{ data: { challenge_id?: string; destination?: string; linked?: boolean } }>('/patient/health-id/verify', { health_id: healthId })).data;
}

export async function confirmHealthIdLink(challengeId: string, code: string): Promise<void> {
  if (USE_MOCKS) { await delay(null); return; }
  await api.post('/patient/health-id/confirm', { challenge_id: challengeId, code });
}

export async function getReceipts(): Promise<Receipt[]> {
  if (USE_MOCKS) return delay([{ number: 'INV-2026-000042', status: 'paid', total: 5000, currency: 'XAF', paid_at: new Date().toISOString(), created_at: new Date().toISOString() }]);
  return (await api.get<{ data: Receipt[] }>('/patient/receipts')).data;
}

export async function getConsents(): Promise<ConsentItem[]> {
  if (USE_MOCKS) return delay([{ purpose: 'care', granted: true }, { purpose: 'sms_notifications', granted: true }, { purpose: 'opescare_sharing', granted: false }, { purpose: 'research', granted: false }]);
  return (await api.get<{ data: ConsentItem[] }>('/patient/consents')).data;
}

export async function setConsent(purpose: string, granted: boolean): Promise<ConsentItem[]> {
  if (USE_MOCKS) return delay((await getConsents()).map((c) => (c.purpose === purpose ? { ...c, granted } : c)));
  return (await api.post<{ data: ConsentItem[] }>('/patient/consents', { purpose, granted })).data;
}

export async function exportMyData(): Promise<unknown> {
  if (USE_MOCKS) return delay({ patient: { full_name: 'Ngozi Bello' } });
  return (await api.get<{ data: unknown }>('/patient/my-data')).data;
}

export type FamilyRelationship = 'child' | 'parent' | 'spouse' | 'sibling' | 'grandparent' | 'other';
export type FamilyMember = { id: number; full_name: string; relationship: FamilyRelationship; dob: string | null; sex: 'male' | 'female' | null; linked_patient_id: string | null; linked_medical_id: string | null };
export type NewFamilyMember = { full_name: string; relationship: FamilyRelationship; dob?: string | null; sex?: FamilyMember['sex']; linked_medical_id?: string | null };
let mockFamily: FamilyMember[] = [];

export async function getFamily(): Promise<FamilyMember[]> {
  if (USE_MOCKS) return delay([...mockFamily]);
  return (await api.get<{ data: FamilyMember[] }>('/patient/family')).data;
}

export async function addFamilyMember(m: NewFamilyMember): Promise<FamilyMember> {
  if (USE_MOCKS) {
    const f: FamilyMember = { id: Date.now(), full_name: m.full_name, relationship: m.relationship, dob: m.dob ?? null, sex: m.sex ?? null, linked_patient_id: null, linked_medical_id: m.linked_medical_id ?? null };
    mockFamily = [...mockFamily, f];
    return delay(f);
  }
  return (await api.post<{ data: FamilyMember }>('/patient/family', m)).data;
}

export async function removeFamilyMember(id: number): Promise<void> {
  if (USE_MOCKS) { mockFamily = mockFamily.filter((f) => f.id !== id); return delay(undefined); }
  await api.delete(`/patient/family/${id}`);
}

export async function signOutServer(): Promise<void> {
  if (USE_MOCKS) return;
  try { await api.post('/auth/logout', {}); } catch { /* token may already be invalid */ }
}

/** Register, then an SMS code is sent: finish with verifyOtp(challengeId, code) from parked/patient-code/shared/api. */
export async function register(r: Registration): Promise<{ challenge_id: string; destination?: string }> {
  if (USE_MOCKS) return delay({ challenge_id: 'mock-challenge', destination: '••••566' });
  return (await api.post<{ data: { challenge_id: string; destination?: string } }>('/patient/auth/register', r)).data;
}

/** GET /patient/profile (scope profile) — full identity used by the edit screen. */
export async function getProfile(): Promise<HealthCard & Partial<Registration>> {
  if (USE_MOCKS) return delay({ full_name: 'Ngozi Bello', medical_id: 'MRN-000123', health_id: 'CM-HID-4F2A-9K7B-21QX', pending_health_id: null, verified: true, dob: '1990-04-02', gender: 'female', blood_group: 'O+', allergies: 'Penicillin', address: 'Bonamoussadi', profession: 'Teacher', marital_status: 'married', emergency_contact_name: 'Chidi Bello', emergency_contact_phone: '+237670000000', emergency_contact_relation: 'spouse', photo: null } as HealthCard & Partial<Registration>);
  return (await api.get<{ data: HealthCard & Partial<Registration> }>('/patient/profile')).data;
}

/** PUT /patient/profile (scope profile). */
export async function updateProfile(r: Partial<Omit<Registration, 'consent'>>): Promise<HealthCard & Partial<Registration>> {
  if (USE_MOCKS) return delay({ ...r, full_name: r.full_name ?? 'Ngozi Bello', medical_id: 'MRN-000123', health_id: null, pending_health_id: null, verified: false, dob: r.dob ?? null, gender: r.gender ?? null, blood_group: r.blood_group ?? null, allergies: r.allergies ?? null } as HealthCard & Partial<Registration>);
  return (await api.put<{ data: HealthCard & Partial<Registration> }>('/patient/profile', r)).data;
}

