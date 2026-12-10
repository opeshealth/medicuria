/** Admin staff directory + reports (AdminStaff, AdminReports designs). Real API with mocks when EXPO_PUBLIC_USE_MOCKS=1. */
import { mx, notYet } from '../medicuria/gateway';
import { mxPoints } from '../staff/api';
import { USE_MOCKS } from './api';

export interface StaffMember {
  id: string | number; name: string; email?: string | null; role: string;
  is_active: boolean; two_factor_enabled: boolean; locked?: boolean;
  phone?: string | null; version?: number; staff_id?: string | null; badge?: string | null;
}

// ---- Staff management (admin:write) ----

export async function createStaff(payload: { name: string; email: string; phone?: string; role: string; password?: string }): Promise<{ temporary_password: string | null }> {
  if (USE_MOCKS) return { temporary_password: 'Temp1234' };
  return notYet('staff accounts (managed in Medicuria identity and HR)');
}

export async function updateStaff(id: string | number, patch: { name?: string; email?: string; phone?: string | null; role?: string; is_active?: boolean; version?: number }): Promise<StaffMember> {
  if (USE_MOCKS) return { id, name: patch.name ?? 'Mock', role: patch.role ?? 'nurse', is_active: true, two_factor_enabled: false };
  return notYet('staff accounts (managed in Medicuria identity and HR)');
}

export async function resetStaffPassword(id: string | number, password?: string): Promise<{ temporary_password: string | null }> {
  if (USE_MOCKS) return { temporary_password: 'Temp5678' };
  return notYet('password resets (managed on the Medicuria sign-in service)');
}

export async function requireStaffPasswordChange(id: string | number): Promise<void> {
  if (USE_MOCKS) return;
  return notYet('password resets (managed on the Medicuria sign-in service)');
}

// ---- Ward + bed management (admin: write; housekeeping: admissions:write) ----

export interface Bed { id: number; label: string; status: string; admission_id?: number | null; patient?: { id: string; full_name: string; medical_id: string | null } | null }
export interface WardFull { id: number; name: string; code?: string | null; is_active: boolean; department?: { id: string; name: string } | null; counts: Record<string, number>; beds: Bed[] }

export async function createWard(payload: { name: string; beds?: number }): Promise<WardFull> {
  if (USE_MOCKS) return { id: 999, name: payload.name, code: null, is_active: true, department: null, counts: { free: payload.beds ?? 0 }, beds: [] };
  return notYet('ward and bed set-up');
}

export async function updateWard(id: number, patch: { name?: string; is_active?: boolean }): Promise<WardFull> {
  if (USE_MOCKS) return { id, name: patch.name ?? 'Mock', code: null, is_active: patch.is_active ?? true, department: null, counts: {}, beds: [] };
  return notYet('ward and bed set-up');
}

export async function addBed(wardId: number, label: string): Promise<Bed> {
  if (USE_MOCKS) return { id: Date.now(), label, status: 'free' };
  return notYet('ward and bed set-up');
}

export async function deleteBed(bedId: number): Promise<{ note?: string | null }> {
  if (USE_MOCKS) return {};
  return notYet('ward and bed set-up');
}

export async function setBedStatus(bedId: number, status: 'free' | 'cleaning' | 'out_of_service'): Promise<Bed> {
  if (USE_MOCKS) return { id: bedId, label: 'M1', status };
  return notYet('bed status changes from the phone');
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
  return notYet('formulary editing');
}

export async function updateFormularyItem(id: string | number, patch: { reorder_level?: number; price?: string; is_active?: boolean }): Promise<FormularyItemFull> {
  if (USE_MOCKS) return { id, code: 'MOCK', generic_name: 'Mock' };
  return notYet('formulary editing');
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
  return notYet('audit feed in the phone app');
}

export async function getAuditChainStatus(): Promise<{ ok: boolean; checked: number; broken_id: number | null; reason: string | null }> {
  if (USE_MOCKS) return { ok: true, checked: 0, broken_id: null, reason: null };
  return notYet('audit chain check in the phone app');
}

// ---- Incident history (incident:read) ----

export interface IncidentRow { id: string | number; reference: string; name: string; type: string; status: string; expected_casualties: number; location: string | null; declared_at: string; stood_down_at: string | null }

export async function getIncidentHistory(): Promise<IncidentRow[]> {
  if (USE_MOCKS) return [];
  return notYet('mass-casualty incidents');
}

// ---- Configuration: departments / rooms / visit types / prices / insurance / ops ----

export interface Dept { id: string; name: string; code?: string | null; is_active?: boolean }
export interface ConsultPoint { id: number | string; name: string; door?: string | null; department?: { id: string; name: string } | null; is_active?: boolean }
export interface VisitTypeRow { id: number; code: string; prefix?: string | null; name: string; is_active?: boolean }

export async function getDepartmentsAdmin(): Promise<Dept[]> {
  if (USE_MOCKS) return [];
  return notYet('department set-up');
}
export async function createDepartment(name: string): Promise<Dept> {
  return notYet('department set-up');
}
export async function updateDepartment(id: string, patch: { name?: string; is_active?: boolean }): Promise<Dept> {
  return notYet('department set-up');
}

export async function getRoomsAdmin(): Promise<ConsultPoint[]> {
  if (USE_MOCKS) return [];
  // Medicuria GET triage/consultation-points (read only here).
  return (await mxPoints()).map((p) => ({ id: p.pointId, name: p.nameEn, door: p.code, department: p.department ? { id: p.department, name: p.department } : null, is_active: p.active }));
}
export async function createRoom(payload: { name: string; department_id?: string }): Promise<ConsultPoint> {
  return notYet('consultation point set-up from the phone');
}
export async function updateRoom(id: string | number, patch: { name?: string; door?: string | null; department_id?: string | null; is_active?: boolean }): Promise<ConsultPoint> {
  return notYet('consultation point set-up from the phone');
}

export async function getVisitTypesAdmin(): Promise<VisitTypeRow[]> {
  if (USE_MOCKS) return [];
  return notYet('visit types');
}
export async function createVisitType(prefix: string, name: string): Promise<VisitTypeRow> {
  return notYet('visit types');
}
export async function updateVisitType(id: number, patch: { name?: string; is_active?: boolean }): Promise<VisitTypeRow> {
  return notYet('visit types');
}

export interface PriceRow { id: number; code: string; name: string; kind: string; amount: number; currency?: string; charge: string; is_active: boolean; reviewed?: boolean }
export const PRICE_KINDS = ['consultation_general', 'consultation_specialist', 'lab_order', 'medicine', 'folder_fee', 'bed_day'] as const;

export async function getPriceList(): Promise<PriceRow[]> {
  if (USE_MOCKS) return [];
  return notYet('price list');
}
export async function createPrice(payload: { name: string; kind: string; amount: string; charge: string }): Promise<PriceRow> {
  return notYet('price list');
}
export async function updatePrice(id: number, patch: { name?: string; amount?: string; is_active?: boolean }): Promise<PriceRow> {
  return notYet('price list');
}
export async function deletePrice(id: number): Promise<{ note?: string | null }> {
  return notYet('price list');
}
export async function signOffPrices(all = true, id?: number): Promise<{ signed_off?: number }> {
  return notYet('price list');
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
  return notYet('lab test set-up in the phone app');
}
export async function createLabTest(payload: { code: string; name: string; department: string; price_amount?: string }): Promise<LabTestRow> {
  return notYet('lab test set-up in the phone app');
}
export async function updateLabTest(id: number, patch: { is_active?: boolean; price_amount?: string }): Promise<LabTestRow> {
  return notYet('lab test set-up in the phone app');
}
export async function deleteLabTest(id: number): Promise<{ note?: string | null }> {
  return notYet('lab test set-up in the phone app');
}
/** rows: "CODE;Name;department;price[;French name]" lines (semicolon separated). */
export async function importLabTests(rows: string[]): Promise<{ created: number; updated: number; skipped: Record<string, string> }> {
  return notYet('lab test set-up in the phone app');
}

export interface PayerRow { id: number; name: string; code?: string | null; type?: string | null; is_active?: boolean; schemes?: { id: number; code: string; name: string }[] }
export const PAYER_TYPES = ['public_scheme', 'private', 'employer', 'other'] as const;

export async function getPayers(): Promise<PayerRow[]> {
  if (USE_MOCKS) return [];
  return notYet('insurer set-up in the phone app');
}
export async function createPayer(payload: { name: string; code?: string; type?: string }): Promise<PayerRow> {
  return notYet('insurer set-up in the phone app');
}
export async function updatePayer(id: number, patch: { name?: string; is_active?: boolean }): Promise<PayerRow> {
  return notYet('insurer set-up in the phone app');
}
export async function addScheme(payerId: number, payload: { code: string; name: string }): Promise<{ id: number }> {
  return notYet('insurer set-up in the phone app');
}

// ---- Kiosk devices (kiosk scope) ----

export interface KioskDeviceRow { id: number | string; name: string; last_seen_at?: string | null; status?: string | null }
export async function getKioskDevices(): Promise<KioskDeviceRow[]> {
  if (USE_MOCKS) return [];
  return notYet('kiosk devices');
}
export async function kioskTestPrint(kioskId: string | number): Promise<boolean> {
  return notYet('kiosk devices');
}

// ---- Ops: backups ----

export async function runBackupNow(): Promise<{ ok: boolean; file: string | null; output: string }> {
  if (USE_MOCKS) return { ok: true, file: null, output: '' };
  return notYet('backups from the phone');
}

export interface BackupFile { file: string; bytes: number; modified_at: string }
export async function getBackups(): Promise<BackupFile[]> {
  if (USE_MOCKS) return [];
  return notYet('backups from the phone');
}

// ---- DSAR review (compliance:read) ----

export interface DsarRow { id: number; patient_id?: string | null; patient?: { id: string; full_name: string; medical_id: string | null } | null; type: string; status: string; submitted_at: string | null }
export async function getDataRequests(status?: 'pending' | 'approved' | 'rejected'): Promise<DsarRow[]> {
  if (USE_MOCKS) return [];
  return notYet('data requests in the phone app');
}
export async function reviewDsar(id: number, decision: 'approved' | 'rejected', resolution: string): Promise<void> {
  return notYet('data requests in the phone app');
}

// ---- Patient record merge (admin) ----

export interface PatientRow { id: string; full_name: string; medical_id: string; phone?: string | null; gender?: string | null; dob?: string | null; external_health_id?: string | null; age?: number | null }
export interface MergePreview { loser: PatientRow & { ever_checkedin?: boolean }; keeper: PatientRow; fills: Record<string, string>; health_id_transfer: { health_id: string; verified: boolean } | null }
export interface OutboxMessageRow { id: number; event_type: string; aggregate_key: string; status: string; attempts: number; last_error: string | null; occurred_at: string | null; published_at: string | null }

export async function searchPatientsByPhone(phone: string): Promise<PatientRow[]> {
  return notYet('patient merge');
}
export async function previewMerge(loserId: string, keeperId: string): Promise<MergePreview> {
  return notYet('patient merge');
}
export async function mergePatients(loserId: string, keeperId: string): Promise<{ moved: Record<string, number> }> {
  return notYet('patient merge');
}
export async function getOutbox(): Promise<{ counts: Record<string, number>; recent: OutboxMessageRow[] }> {
  if (USE_MOCKS) return { counts: {}, recent: [] };
  return notYet('outbox monitor in the phone app');
}
export async function retryOutbox(id: number): Promise<void> {
  return notYet('outbox monitor in the phone app');
}

// ---- Staff ID (ST-0001): verification card, clock, badges ----

export interface StaffIdCard {
  id: number; staff_id: string; full_name: string; role: string; specialty?: string | null;
  license_number?: string | null; is_active: boolean; on_shift: boolean; clocked_in_at?: string | null;
  badge?: string | null; photo?: string | null;
}

export async function lookupStaffId(input: string): Promise<StaffIdCard | null> {
  if (USE_MOCKS) return null;
  return notYet('staff ID card check');
}

export async function verifyStaffId(input: string, context: string, what?: string): Promise<StaffIdCard | null> {
  if (USE_MOCKS) return null;
  return notYet('staff ID card check');
}

export interface AttendanceToday { day: string | null; checked_in: boolean; checked_in_at: string | null; checked_out_at: string | null; check_in_source: string | null; result?: string }
export async function getMyAttendance(): Promise<AttendanceToday> {
  if (USE_MOCKS) return { day: null, checked_in: false, checked_in_at: null, checked_out_at: null, check_in_source: null };
  // Medicuria GET hr/me/workday: today's attendance as recorded at the gate.
  const w = await mx.get<{ date: string; attendance: { startsAt: string | null; endsAt: string | null; status: string | null }[]; lastGate: { enteredAt: string; exitedAt: string | null } | null }>('hr', 'hr/me/workday');
  const first = w.attendance.find((a) => a.startsAt) ?? null;
  const inAt = first?.startsAt ?? w.lastGate?.enteredAt ?? null;
  const open = w.attendance.some((a) => a.startsAt && !a.endsAt) || (!!w.lastGate && !w.lastGate.exitedAt);
  const lastOut = [...w.attendance].reverse().find((a) => a.endsAt)?.endsAt ?? w.lastGate?.exitedAt ?? null;
  return { day: w.date, checked_in: open, checked_in_at: inAt, checked_out_at: open ? null : lastOut, check_in_source: w.lastGate ? 'gate' : null };
}
export async function checkInWork(): Promise<AttendanceToday> {
  return notYet('checking in from the phone (Medicuria records attendance at the gate)');
}
export async function checkOutWork(): Promise<AttendanceToday> {
  return notYet('checking in from the phone (Medicuria records attendance at the gate)');
}

export async function linkBadge(userId: number, code: string): Promise<{ code: string; staff_id: string; holder: string }> {
  return notYet('badge linking');
}
export async function unlinkBadge(userId: number): Promise<void> {
  return notYet('badge linking');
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
  return notYet('questionnaire set-up');
}

/** PATCH /admin/questionnaires/{id} (admin:write). */
export async function updateQuestionnaire(id: string | number, patch: Partial<Pick<Questionnaire, 'title' | 'title_fr' | 'is_active' | 'questions'>>): Promise<Questionnaire> {
  if (USE_MOCKS) {
    return { id, code: 'mock', title: patch.title ?? 'Mock', title_fr: patch.title_fr ?? null, questions: [], rules: [], is_active: patch.is_active ?? true };
  }
  return notYet('questionnaire set-up');
}

/** Facility settings (admin:read/admin:write). Only the fields the app edits are typed. */
export interface FacilitySettings {
  allow_unverified_health_id_link: boolean;
  version: number;
}

export async function getSettings(): Promise<FacilitySettings> {
  if (USE_MOCKS) return { allow_unverified_health_id_link: false, version: 1 };
  return notYet('facility settings in the phone app');
}

/** PATCH one settings flag; optimistic concurrency via lock_version. */
export async function updateSettings(patch: Partial<Pick<FacilitySettings, 'allow_unverified_health_id_link'>>, version: number): Promise<FacilitySettings> {
  if (USE_MOCKS) return { allow_unverified_health_id_link: patch.allow_unverified_health_id_link ?? false, version: version + 1 };
  return notYet('facility settings in the phone app');
}

/** Go-live readiness (admin:read): demo/placeholder values still set, with where to fix each. */
export interface GoLiveItem { key: string; ok: boolean; label: string | null; where: string | null }
export interface GoLiveReadinessData { ready: boolean; pending: GoLiveItem[]; total: number }

export async function getGoLiveReadiness(): Promise<GoLiveReadinessData> {
  if (USE_MOCKS) return { ready: true, pending: [], total: 12 };
  return notYet('go-live readiness');
}

export async function getStaff(): Promise<StaffMember[]> {
  if (USE_MOCKS) {
    const s = (id: number, name: string, role: string, tf: boolean, active = true): StaffMember => ({ id, name, role, two_factor_enabled: tf, is_active: active });
    return [s(1, 'Dr. Ngo', 'doctor', true), s(2, 'Dr. Atem', 'doctor', true), s(3, 'Dr. Ekane', 'doctor', true), s(4, 'Nurse Fon', 'nurse', true),
      s(5, 'Tech. Ewane', 'lab', false), s(6, 'Pharm. Mbah', 'pharmacist', true, false), s(7, 'Cashier Kamga', 'cashier', true), s(8, 'Officer Tchana', 'security', false)];
  }
  return notYet('staff list in the phone app');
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
  return notYet('reports in the phone app');
}
