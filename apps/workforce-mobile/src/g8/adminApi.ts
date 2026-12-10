/** Admin staff directory + reports (AdminStaff, AdminReports designs). Real API with mocks when EXPO_PUBLIC_USE_MOCKS=1. */
import { api, ApiError } from '../api/client';
import { USE_MOCKS } from './api';

export interface StaffMember {
  id: string | number; name: string; email?: string | null; role: string;
  is_active: boolean; two_factor_enabled: boolean; locked?: boolean;
  phone?: string | null; version?: number; staff_id?: string | null; badge?: string | null;
}

// ---- Staff management (admin:write) ----

export async function createStaff(payload: { name: string; email: string; phone?: string; role: string; password?: string }): Promise<{ temporary_password: string | null }> {
  if (USE_MOCKS) return { temporary_password: 'Temp1234' };
  const res = await api.post<{ meta?: { temporary_password?: string | null } }>('/admin/staff', payload);
  return { temporary_password: res.meta?.temporary_password ?? null };
}

export async function updateStaff(id: string | number, patch: { name?: string; email?: string; phone?: string | null; role?: string; is_active?: boolean; version?: number }): Promise<StaffMember> {
  if (USE_MOCKS) return { id, name: patch.name ?? 'Mock', role: patch.role ?? 'nurse', is_active: true, two_factor_enabled: false };
  return (await api.patch<{ data: StaffMember }>(`/admin/staff/${id}`, patch)).data;
}

export async function resetStaffPassword(id: string | number, password?: string): Promise<{ temporary_password: string | null }> {
  if (USE_MOCKS) return { temporary_password: 'Temp5678' };
  const res = await api.post<{ meta?: { temporary_password?: string | null } }>(`/admin/staff/${id}/reset-password`, password ? { password } : {});
  return { temporary_password: res.meta?.temporary_password ?? null };
}

export async function requireStaffPasswordChange(id: string | number): Promise<void> {
  if (USE_MOCKS) return;
  await api.post(`/admin/staff/${id}/require-password-change`, {});
}

// ---- Ward + bed management (admin: write; housekeeping: admissions:write) ----

export interface Bed { id: number; label: string; status: string; admission_id?: number | null; patient?: { id: string; full_name: string; medical_id: string | null } | null }
export interface WardFull { id: number; name: string; code?: string | null; is_active: boolean; department?: { id: string; name: string } | null; counts: Record<string, number>; beds: Bed[] }

export async function createWard(payload: { name: string; beds?: number }): Promise<WardFull> {
  if (USE_MOCKS) return { id: 999, name: payload.name, code: null, is_active: true, department: null, counts: { free: payload.beds ?? 0 }, beds: [] };
  return (await api.post<{ data: WardFull }>('/admin/wards', payload)).data;
}

export async function updateWard(id: number, patch: { name?: string; is_active?: boolean }): Promise<WardFull> {
  if (USE_MOCKS) return { id, name: patch.name ?? 'Mock', code: null, is_active: patch.is_active ?? true, department: null, counts: {}, beds: [] };
  return (await api.patch<{ data: WardFull }>(`/admin/wards/${id}`, patch)).data;
}

export async function addBed(wardId: number, label: string): Promise<Bed> {
  if (USE_MOCKS) return { id: Date.now(), label, status: 'free' };
  return (await api.post<{ data: Bed }>(`/admin/wards/${wardId}/beds`, { label })).data;
}

export async function deleteBed(bedId: number): Promise<{ note?: string | null }> {
  if (USE_MOCKS) return {};
  const res = await api.delete<{ data: null; meta?: { note?: string } }>(`/admin/beds/${bedId}`);
  return { note: res.meta?.note ?? null };
}

export async function setBedStatus(bedId: number, status: 'free' | 'cleaning' | 'out_of_service'): Promise<Bed> {
  if (USE_MOCKS) return { id: bedId, label: 'M1', status };
  return (await api.post<{ data: Bed }>(`/beds/${bedId}/status`, { status })).data;
}

// ---- Formulary management (pharmacy:write) ----

export interface FormularyItemFull {
  id: number | string; code: string; generic_name: string; label?: string | null;
  form?: string | null; strength?: string | null; route?: string | null;
  unit?: string | null; dose_unit?: string | null; is_controlled?: boolean; high_alert?: boolean;
  reorder_level?: number; price?: number | null; is_active?: boolean;
}

export async function createFormularyItem(payload: { code: string; generic_name: string; label?: string; form: string; strength: string; route?: string; unit: string; dose_unit: string; is_controlled?: boolean; high_alert?: boolean; reorder_level?: number; price?: string }): Promise<FormularyItemFull> {
  if (USE_MOCKS) return { id: 9999, code: payload.code, generic_name: payload.generic_name };
  return (await api.post<{ data: FormularyItemFull }>('/pharmacy/formulary', payload)).data;
}

export async function updateFormularyItem(id: string | number, patch: { reorder_level?: number; price?: string; is_active?: boolean }): Promise<FormularyItemFull> {
  if (USE_MOCKS) return { id, code: 'MOCK', generic_name: 'Mock' };
  return (await api.patch<{ data: FormularyItemFull }>(`/pharmacy/formulary/${id}`, patch)).data;
}

// ---- Audit + compliance console (compliance:read) ----

export interface AuditEventRow {
  id: number; occurred_at: string; action: string;
  actor: { type: string; id: string | null; role: string | null };
  subject: { type: string; id: string | null } | null;
  route?: string | null;
}

export async function getAuditFeed(page = 1): Promise<{ data: AuditEventRow[]; current_page: number; last_page: number }> {
  if (USE_MOCKS) return { data: [], current_page: 1, last_page: 1 };
  return (await api.get<{ data: AuditEventRow[]; current_page: number; last_page: number }>(`/compliance/audit?per_page=30&page=${page}`)).data as never;
}

export async function getAuditChainStatus(): Promise<{ ok: boolean; checked: number; broken_id: number | null; reason: string | null }> {
  if (USE_MOCKS) return { ok: true, checked: 0, broken_id: null, reason: null };
  return (await api.get<{ data: { ok: boolean; checked: number; broken_id: number | null; reason: string | null } }>('/compliance/audit/verify')).data;
}

// ---- Incident history (incident:read) ----

export interface IncidentRow { id: string | number; reference: string; name: string; type: string; status: string; expected_casualties: number; location: string | null; declared_at: string; stood_down_at: string | null }

export async function getIncidentHistory(): Promise<IncidentRow[]> {
  if (USE_MOCKS) return [];
  return (await api.get<{ data: IncidentRow[] }>('/incidents?per_page=50')).data ?? [];
}

// ---- Configuration: departments / rooms / visit types / prices / insurance / ops ----

export interface Dept { id: string; name: string; code?: string | null; is_active?: boolean }
export interface ConsultPoint { id: number | string; name: string; door?: string | null; department?: { id: string; name: string } | null; is_active?: boolean }
export interface VisitTypeRow { id: number; code: string; prefix?: string | null; name: string; is_active?: boolean }

export async function getDepartmentsAdmin(): Promise<Dept[]> {
  if (USE_MOCKS) return [];
  return (await api.get<{ data: Dept[] }>('/admin/departments?per_page=100')).data ?? [];
}
export async function createDepartment(name: string): Promise<Dept> {
  return (await api.post<{ data: Dept }>('/admin/departments', { name })).data;
}
export async function updateDepartment(id: string, patch: { name?: string; is_active?: boolean }): Promise<Dept> {
  return (await api.patch<{ data: Dept }>(`/admin/departments/${id}`, patch)).data;
}

export async function getRoomsAdmin(): Promise<ConsultPoint[]> {
  if (USE_MOCKS) return [];
  return (await api.get<{ data: ConsultPoint[] }>('/admin/consult-points?per_page=100')).data ?? [];
}
export async function createRoom(payload: { name: string; department_id?: string }): Promise<ConsultPoint> {
  return (await api.post<{ data: ConsultPoint }>('/admin/consult-points', payload)).data;
}
export async function updateRoom(id: string | number, patch: { name?: string; door?: string | null; department_id?: string | null; is_active?: boolean }): Promise<ConsultPoint> {
  return (await api.patch<{ data: ConsultPoint }>(`/admin/consult-points/${id}`, patch)).data;
}

export async function getVisitTypesAdmin(): Promise<VisitTypeRow[]> {
  if (USE_MOCKS) return [];
  return (await api.get<{ data: VisitTypeRow[] }>('/admin/visit-types?per_page=100')).data ?? [];
}
export async function createVisitType(prefix: string, name: string): Promise<VisitTypeRow> {
  return (await api.post<{ data: VisitTypeRow }>('/admin/visit-types', { prefix, name })).data;
}
export async function updateVisitType(id: number, patch: { name?: string; is_active?: boolean }): Promise<VisitTypeRow> {
  return (await api.patch<{ data: VisitTypeRow }>(`/admin/visit-types/${id}`, patch)).data;
}

export interface PriceRow { id: number; code: string; name: string; kind: string; amount: number; currency?: string; charge: string; is_active: boolean; reviewed?: boolean }
export const PRICE_KINDS = ['consultation_general', 'consultation_specialist', 'lab_order', 'medicine', 'folder_fee', 'bed_day'] as const;

export async function getPriceList(): Promise<PriceRow[]> {
  if (USE_MOCKS) return [];
  return (await api.get<{ data: PriceRow[] }>('/admin/price-list')).data ?? [];
}
export async function createPrice(payload: { name: string; kind: string; amount: string; charge: string }): Promise<PriceRow> {
  return (await api.post<{ data: PriceRow }>('/admin/price-list', payload)).data;
}
export async function updatePrice(id: number, patch: { name?: string; amount?: string; is_active?: boolean }): Promise<PriceRow> {
  return (await api.patch<{ data: PriceRow }>(`/admin/price-list/${id}`, patch)).data;
}
export async function deletePrice(id: number): Promise<{ note?: string | null }> {
  const res = await api.delete<{ data: null; meta?: { note?: string } }>(`/admin/price-list/${id}`);
  return { note: res.meta?.note ?? null };
}
export async function signOffPrices(all = true, id?: number): Promise<{ signed_off?: number }> {
  return (await api.post<{ data: { signed_off: number } }>('/admin/price-list/sign-off', { all, id })).data;
}

// ---- Lab / imaging catalogue (admin) ----

export type LabTestRow = {
  id: number; code: string; loinc?: string | null; name: string; name_fr?: string | null;
  department: string; kind: string; specimen: string; turnaround_minutes: number; is_active: boolean;
  result_type: string; has_template: boolean;
  price: { billable_item_id: number; amount: number; is_active: boolean } | null;
};
export const LAB_DEPARTMENTS = ['haematology', 'chemistry', 'microbiology', 'parasitology', 'serology', 'imaging'] as const;

export async function getLabTests(): Promise<LabTestRow[]> {
  if (USE_MOCKS) return [];
  return (await api.get<{ data: LabTestRow[] }>('/admin/lab-tests')).data ?? [];
}
export async function createLabTest(payload: { code: string; name: string; department: string; price_amount?: string }): Promise<LabTestRow> {
  return (await api.post<{ data: LabTestRow }>('/admin/lab-tests', payload)).data;
}
export async function updateLabTest(id: number, patch: { is_active?: boolean; price_amount?: string }): Promise<LabTestRow> {
  return (await api.patch<{ data: LabTestRow }>(`/admin/lab-tests/${id}`, patch)).data;
}
export async function deleteLabTest(id: number): Promise<{ note?: string | null }> {
  const res = await api.delete<{ data: null; meta?: { note?: string } }>(`/admin/lab-tests/${id}`);
  return { note: res.meta?.note ?? null };
}
/** rows: "CODE;Name;department;price[;French name]" lines (semicolon separated). */
export async function importLabTests(rows: string[]): Promise<{ created: number; updated: number; skipped: Record<string, string> }> {
  return (await api.post<{ data: { created: number; updated: number; skipped: Record<string, string> } }>('/admin/lab-tests/import', { rows })).data;
}

export interface PayerRow { id: number; name: string; code?: string | null; type?: string | null; is_active?: boolean; schemes?: { id: number; code: string; name: string }[] }
export const PAYER_TYPES = ['public_scheme', 'private', 'employer', 'other'] as const;

export async function getPayers(): Promise<PayerRow[]> {
  if (USE_MOCKS) return [];
  return (await api.get<{ data: PayerRow[] }>('/admin/insurance/pay')).data ?? [];
}
export async function createPayer(payload: { name: string; code?: string; type?: string }): Promise<PayerRow> {
  return (await api.post<{ data: PayerRow }>('/admin/insurance/pay', payload)).data;
}
export async function updatePayer(id: number, patch: { name?: string; is_active?: boolean }): Promise<PayerRow> {
  return (await api.patch<{ data: PayerRow }>(`/admin/insurance/pay/${id}`, patch)).data;
}
export async function addScheme(payerId: number, payload: { code: string; name: string }): Promise<{ id: number }> {
  return (await api.post<{ data: { id: number } }>(`/admin/insurance/pay/${payerId}/schemes`, payload)).data;
}

// ---- Kiosk devices (kiosk scope) ----

export interface KioskDeviceRow { id: number | string; name: string; last_seen_at?: string | null; status?: string | null }
export async function getKioskDevices(): Promise<KioskDeviceRow[]> {
  if (USE_MOCKS) return [];
  try { return (await api.get<{ data: KioskDeviceRow[] }>('/kiosk/admin/devices')).data ?? []; } catch { return []; }
}
export async function kioskTestPrint(kioskId: string | number): Promise<boolean> {
  try { await api.post(`/kiosk/admin/devices/${kioskId}/test-print`, {}); return true; } catch { return false; }
}

// ---- Ops: backups ----

export async function runBackupNow(): Promise<{ ok: boolean; file: string | null; output: string }> {
  if (USE_MOCKS) return { ok: true, file: null, output: '' };
  return (await api.post<{ data: { ok: boolean; file: string | null; output: string } }>('/admin/ops/backup', {})).data;
}

export interface BackupFile { file: string; bytes: number; modified_at: string }
export async function getBackups(): Promise<BackupFile[]> {
  if (USE_MOCKS) return [];
  try { return (await api.get<{ data: BackupFile[] }>('/admin/ops/backups')).data ?? []; } catch { return []; }
}

// ---- DSAR review (compliance:read) ----

export interface DsarRow { id: number; patient_id?: string | null; patient?: { id: string; full_name: string; medical_id: string | null } | null; type: string; status: string; submitted_at: string | null }
export async function getDataRequests(status?: 'pending' | 'approved' | 'rejected'): Promise<DsarRow[]> {
  if (USE_MOCKS) return [];
  const q = status ? `&status=${status}` : '';
  return (await api.get<{ data: DsarRow[] }>(`/compliance/requests?per_page=30${q}`)).data ?? [];
}
export async function reviewDsar(id: number, decision: 'approved' | 'rejected', resolution: string): Promise<void> {
  await api.post(`/compliance/requests/${id}/review`, { decision, resolution });
}

// ---- Patient record merge (admin) ----

export interface PatientRow { id: string; full_name: string; medical_id: string; phone?: string | null; gender?: string | null; dob?: string | null; external_health_id?: string | null; age?: number | null }
export interface MergePreview { loser: PatientRow & { ever_checkedin?: boolean }; keeper: PatientRow; fills: Record<string, string>; health_id_transfer: { health_id: string; verified: boolean } | null }
export interface OutboxMessageRow { id: number; event_type: string; aggregate_key: string; status: string; attempts: number; last_error: string | null; occurred_at: string | null; published_at: string | null }

export async function searchPatientsByPhone(phone: string): Promise<PatientRow[]> {
  if (USE_MOCKS || !phone.trim()) return [];
  return (await api.get<{ data: PatientRow[] }>(`/admin/patient-merge?phone=${encodeURIComponent(phone.trim())}`)).data ?? [];
}
export async function previewMerge(loserId: string, keeperId: string): Promise<MergePreview> {
  return (await api.get<{ data: MergePreview }>(`/admin/patient-merge/preview?loser_id=${loserId}&keeper_id=${keeperId}`)).data;
}
export async function mergePatients(loserId: string, keeperId: string): Promise<{ moved: Record<string, number> }> {
  return (await api.post<{ data: { moved: Record<string, number> } }>('/admin/patient-merge', { loser_id: loserId, keeper_id: keeperId })).data;
}
export async function getOutbox(): Promise<{ counts: Record<string, number>; recent: OutboxMessageRow[] }> {
  if (USE_MOCKS) return { counts: {}, recent: [] };
  return (await api.get<{ data: { counts: Record<string, number>; recent: OutboxMessageRow[] } }>('/admin/ops/outbox')).data;
}
export async function retryOutbox(id: number): Promise<void> {
  await api.post(`/admin/ops/outbox/${id}/retry`, {});
}

// ---- Staff ID (ST-0001): verification card, clock, badges ----

export interface StaffIdCard {
  id: number; staff_id: string; full_name: string; role: string; specialty?: string | null;
  license_number?: string | null; is_active: boolean; on_shift: boolean; clocked_in_at?: string | null;
  badge?: string | null; photo?: string | null;
}

export async function lookupStaffId(input: string): Promise<StaffIdCard | null> {
  if (USE_MOCKS) return null;
  const digits = input.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const padded = 'ST-' + digits.padStart(4, '0');
  try {
    return (await api.get<{ data: StaffIdCard }>(`/staff-ids/${encodeURIComponent(padded)}`)).data ?? null;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export async function verifyStaffId(input: string, context: string, what?: string): Promise<StaffIdCard | null> {
  if (USE_MOCKS) return null;
  const digits = input.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const padded = 'ST-' + digits.padStart(4, '0');
  return (await api.post<{ data: StaffIdCard }>(`/staff-ids/${encodeURIComponent(padded)}/verify`, { context, what: what ?? null })).data ?? null;
}

export interface AttendanceToday { day: string | null; checked_in: boolean; checked_in_at: string | null; checked_out_at: string | null; check_in_source: string | null; result?: string }
export async function getMyAttendance(): Promise<AttendanceToday> {
  if (USE_MOCKS) return { day: null, checked_in: false, checked_in_at: null, checked_out_at: null, check_in_source: null };
  return (await api.get<{ data: AttendanceToday }>('/me/attendance/today')).data;
}
export async function checkInWork(): Promise<AttendanceToday> {
  return (await api.post<{ data: AttendanceToday }>('/me/attendance/check-in', {})).data;
}
export async function checkOutWork(): Promise<AttendanceToday> {
  return (await api.post<{ data: AttendanceToday }>('/me/attendance/check-out', {})).data;
}

export async function linkBadge(userId: number, code: string): Promise<{ code: string; staff_id: string; holder: string }> {
  return (await api.post<{ data: { code: string; staff_id: string; holder: string } }>('/admin/staff-ids/badge', { user_id: userId, code })).data;
}
export async function unlinkBadge(userId: number): Promise<void> {
  await api.post('/admin/staff-ids/badge/unlink', { user_id: userId });
}

/** GET /admin/staff (admin:read). */
export interface Questionnaire {
  id: string | number;
  department_id?: string | null;
  department?: { id: string | number; name: string; code: string } | null;
  code: string;
  title: string;
  title_fr?: string | null;
  questions?: unknown[];
  rules?: unknown[] | null;
  is_active: boolean;
}

/** GET /admin/questionnaires (admin:read). */
export async function getQuestionnaires(): Promise<Questionnaire[]> {
  if (USE_MOCKS) {
    return [
      { id: 1, code: '_common', title: 'General health questions', title_fr: 'Questions generales', questions: [], rules: [], is_active: true },
    ];
  }
  return (await api.get<{ data: Questionnaire[] }>('/admin/questionnaires?per_page=100')).data ?? [];
}

/** PATCH /admin/questionnaires/{id} (admin:write). */
export async function updateQuestionnaire(id: string | number, patch: Partial<Pick<Questionnaire, 'title' | 'title_fr' | 'is_active' | 'questions'>>): Promise<Questionnaire> {
  if (USE_MOCKS) {
    return { id, code: 'mock', title: patch.title ?? 'Mock', title_fr: patch.title_fr ?? null, questions: [], rules: [], is_active: patch.is_active ?? true };
  }
  const res = await api.patch<{ data: Questionnaire }>(`/admin/questionnaires/${id}`, patch);
  return res.data;
}

/** Facility settings (admin:read/admin:write). Only the fields the app edits are typed. */
export interface FacilitySettings {
  allow_unverified_health_id_link: boolean;
  version: number;
}

export async function getSettings(): Promise<FacilitySettings> {
  if (USE_MOCKS) return { allow_unverified_health_id_link: false, version: 1 };
  return (await api.get<{ data: FacilitySettings }>('/admin/settings')).data;
}

/** PATCH one settings flag; optimistic concurrency via lock_version. */
export async function updateSettings(patch: Partial<Pick<FacilitySettings, 'allow_unverified_health_id_link'>>, version: number): Promise<FacilitySettings> {
  if (USE_MOCKS) return { allow_unverified_health_id_link: patch.allow_unverified_health_id_link ?? false, version: version + 1 };
  return (await api.patch<{ data: FacilitySettings }>('/admin/settings', { ...patch, version })).data;
}

/** Go-live readiness (admin:read): demo/placeholder values still set, with where to fix each. */
export interface GoLiveItem { key: string; ok: boolean; label: string | null; where: string | null }
export interface GoLiveReadinessData { ready: boolean; pending: GoLiveItem[]; total: number }

export async function getGoLiveReadiness(): Promise<GoLiveReadinessData> {
  if (USE_MOCKS) return { ready: true, pending: [], total: 12 };
  return (await api.get<{ data: GoLiveReadinessData }>('/admin/go-live')).data;
}

export async function getStaff(): Promise<StaffMember[]> {
  if (USE_MOCKS) {
    const s = (id: number, name: string, role: string, tf: boolean, active = true): StaffMember => ({ id, name, role, two_factor_enabled: tf, is_active: active });
    return [s(1, 'Dr. Ngo', 'doctor', true), s(2, 'Dr. Atem', 'doctor', true), s(3, 'Dr. Ekane', 'doctor', true), s(4, 'Nurse Fon', 'nurse', true),
      s(5, 'Tech. Ewane', 'lab', false), s(6, 'Pharm. Mbah', 'pharmacist', true, false), s(7, 'Cashier Kamga', 'cashier', true), s(8, 'Officer Tchana', 'security', false)];
  }
  return (await api.get<{ data: StaffMember[] }>('/admin/staff?per_page=100')).data ?? [];
}

export interface ReportKpi { label: string; value: number | string | null; unit?: string; hint?: string }
export interface ReportChart { type: string; title: string; unit: string; data: Record<string, number> }
export interface Report { report: string; title: string; kpis: ReportKpi[]; charts: ReportChart[] }

const MOCK_DAYS = [104, 118, 96, 122, 131, 92, 99, 112, 125, 129, 117, 101, 95, 120, 133, 127, 141, 108, 97, 119, 126, 128];
const MOCKS: Record<string, Report> = {
  census: { report: 'census', title: 'Census', kpis: [{ label: 'Visits', value: 2486, hint: '+9% vs September' }],
    charts: [{ type: 'bar', title: 'Arrivals by day', unit: 'patients', data: Object.fromEntries(MOCK_DAYS.map((n, i) => [`${i + 1} Oct`, n])) }] },
  wait_times: { report: 'wait_times', title: 'Wait times', kpis: [{ label: 'Door-to-doctor (median)', value: 34, unit: 'min', hint: '−6 min' }], charts: [] },
  diagnoses: { report: 'diagnoses', title: 'Diagnoses', kpis: [], charts: [{ type: 'hbar', title: 'Top diagnoses', unit: 'cases',
    data: { 'B54 Malaria': 412, 'J06.9 Upper respiratory infection': 288, 'I10 Hypertension': 174, 'A09 Gastroenteritis': 151, 'Z34 Antenatal supervision': 139 } }] },
};

/** GET /reports/{key}?period=month. Returns null when the role may not run it. */
export async function getReport(key: 'census' | 'wait_times' | 'diagnoses'): Promise<Report | null> {
  if (USE_MOCKS) return MOCKS[key];
  const d = new Date();
  const ymd = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const from = ymd(new Date(d.getFullYear(), d.getMonth(), 1));
  try { return (await api.get<{ data: Report }>(`/reports/${key}?from=${from}&to=${ymd(d)}`)).data; } catch { return null; }
}
