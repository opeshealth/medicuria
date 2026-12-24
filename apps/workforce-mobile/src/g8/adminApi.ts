/** Admin staff directory + reports (AdminStaff, AdminReports designs). Real API with mocks when EXPO_PUBLIC_USE_MOCKS=1. */
import { idempotencyKey, mx, notYet, seg } from '../medicuria/gateway';
import { stepKey } from '../drawn/wire/util';
import { mxPoints } from '../staff/api';
import { auditEvents, auditVerify, backupList, privacyCases, staffList } from '../admin/api';
import { statusHistory } from '../emergency/api';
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

/** Server codes: ^[A-Z0-9][A-Z0-9_-]{0,31}$ (BedOccupancyJdbc.CODE). */
const toCode = (label: string) => label.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '-').replace(/^[-_]+/, '').slice(0, 32);

/**
 * clinical-core POST /clinical/wards {code, name} (bed:manage), then POST /clinical/wards/{id}/beds {code} per bed (BedOccupancyHttpHandler).
 * The server returns only ids; the board reloads afterwards.
 */
export async function createWard(payload: { name: string; code?: string; beds?: number }): Promise<WardFull> {
  const code = toCode(payload.code ?? payload.name);
  const { wardId } = await mx.command<{ wardId: string }>('clinical', 'POST', 'clinical/wards', { code, name: payload.name.trim() });
  const beds: Bed[] = [];
  for (let i = 1; i <= Math.min(payload.beds ?? 0, 60); i++) {
    const label = `${code.slice(0, 28)}-${i}`;
    const r = await mx.command<{ bedId: string }>('clinical', 'POST', `clinical/wards/${seg(wardId)}/beds`, { code: label });
    beds.push({ id: r.bedId as unknown as number, label, status: 'free' });
  }
  return { id: wardId as unknown as number, name: payload.name.trim(), code, is_active: true, counts: { free: beds.length }, beds };
}

/** No server route renames or closes a ward (only floor/wing/number via /clinical/wards/{id}/details). */
export async function updateWard(id: number | string, patch: { name?: string; is_active?: boolean }): Promise<WardFull> {
  return notYet('renaming or closing a ward');
}

export async function addBed(wardId: number | string, label: string): Promise<Bed> {
  const code = toCode(label);
  const r = await mx.command<{ bedId: string }>('clinical', 'POST', `clinical/wards/${seg(wardId)}/beds`, { code });
  return { id: r.bedId as unknown as number, label: code, status: 'free' };
}

type MxBedRow = { bedId: string; bed: string; status: string; revision: number; encounterId: string | null };
async function bedRevision(wardId: string | number, bedId: string | number): Promise<number> {
  const { beds } = await mx.get<{ beds: MxBedRow[] }>('clinical', `clinical/wards/${seg(wardId)}/beds`);
  const b = (beds ?? []).find((x) => x.bedId === String(bedId));
  if (!b) throw new Error('not_found');
  return Number(b.revision);
}
/** POST /clinical/beds/{id}/service {expectedRevision, inService} (bed:manage). Refused by the server while the bed is occupied. */
async function setService(wardId: string | number, bedId: string | number, inService: boolean): Promise<void> {
  const expectedRevision = await bedRevision(wardId, bedId);
  await mx.command('clinical', 'POST', `clinical/beds/${seg(bedId)}/service`, { expectedRevision, inService });
}

/** Beds are never deleted: "remove" takes the bed out of service (history kept). */
export async function deleteBed(bedId: number | string, wardId?: number | string): Promise<{ note?: string | null }> {
  if (wardId === undefined) return notYet('removing a bed');
  await setService(wardId, bedId, false);
  return { note: null };
}

/** Free and out of service map to the server's in/out of service. "Cleaning" has no server state of its own. */
export async function setBedStatus(bedId: number | string, status: 'free' | 'cleaning' | 'out_of_service', wardId?: number | string): Promise<Bed> {
  if (status === 'cleaning' || wardId === undefined) return notYet('a cleaning state for beds');
  await setService(wardId, bedId, status === 'free');
  return { id: bedId as unknown as number, label: '', status };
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

/** audit-core GET audit/events (m34:search) via src/admin/api auditEvents; 25 a page. */
export async function getAuditFeed(page = 1): Promise<{ data: AuditEventRow[]; current_page: number; last_page: number }> {
  if (USE_MOCKS) return { data: [], current_page: 1, last_page: 1 };
  const size = 25;
  const rows = await auditEvents(size + 1, (page - 1) * size);
  return {
    data: rows.slice(0, size).map((e) => ({ id: e.sequence, occurred_at: e.occurred_at, action: e.action, actor: { type: 'staff', id: e.source_actor ?? null, role: null }, subject: e.subject_ref ? { type: 'record', id: e.subject_ref } : null, route: e.stream_id })),
    current_page: page, last_page: rows.length > size ? page + 1 : page,
  };
}
/** audit-core verifies one stream at a time (GET audit/streams/{id}/verify, m34:timeline); without a stream there is no facility-wide check. */
export async function getAuditChainStatus(streamId?: string): Promise<{ ok: boolean; checked: number; broken_id: number | null; reason: string | null }> {
  if (USE_MOCKS) return { ok: true, checked: 0, broken_id: null, reason: null };
  if (!streamId) return notYet('a facility-wide audit chain check');
  const r = await auditVerify(streamId);
  return { ok: r.verified, checked: r.count ?? 0, broken_id: null, reason: r.reason ?? null };
}

// ---- Incident history (incident:read) ----

export interface IncidentRow { id: string | number; reference: string; name: string; type: string; status: string; expected_casualties: number; location: string | null; declared_at: string; stood_down_at: string | null }

/** operations-core emergency status history (src/emergency/api statusHistory): each declared alert or mass-casualty level, newest first. */
export async function getIncidentHistory(): Promise<IncidentRow[]> {
  if (USE_MOCKS) return [];
  const { changes } = await statusHistory();
  return (changes ?? []).filter((c) => c.level !== 'NORMAL').map((c, i) => ({
    id: `${c.recordedAt}-${i}`, reference: c.incident ?? '', name: c.incident ?? c.kind ?? c.level, type: c.kind ?? 'OTHER', status: c.level,
    expected_casualties: c.expectedCasualties ?? 0, location: c.location ?? null, declared_at: c.changedAt ?? c.recordedAt, stood_down_at: null,
  }));
}

// ---- Configuration: departments / rooms / visit types / prices / insurance / ops ----

export interface Dept { id: string; name: string; code?: string | null; is_active?: boolean }
export interface ConsultPoint { id: number | string; name: string; name_fr?: string; revision?: number; door?: string | null; department?: { id: string; name: string } | null; is_active?: boolean }
export interface VisitTypeRow { id: number; code: string; prefix?: string | null; name: string; is_active?: boolean }

/** hr-payroll-core GET /hr/organisation (m24:staff_read): {departments:[{id,code,name}], positions}. */
export async function getDepartmentsAdmin(): Promise<Dept[]> {
  if (USE_MOCKS) return [];
  const r = await mx.get<{ departments?: { id: string; code: string; name: string }[] }>('hr', 'hr/organisation');
  return (r.departments ?? []).map((d) => ({ id: d.id, name: d.name, code: d.code, is_active: true }));
}
/** POST /hr/departments {code, name} (m24:staff_manage). Code: [A-Z0-9_-]{1,32}, derived from the name. */
export async function createDepartment(name: string, key = idempotencyKey()): Promise<Dept> {
  const code = name.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || 'DEPT';
  const r = await mx.command<{ id: string; code: string; name: string }>('hr', 'POST', 'hr/departments', { code, name: name.trim() }, key);
  return { id: r.id, name: r.name, code: r.code, is_active: true };
}
/** No server route renames or closes an HR department. */
export async function updateDepartment(id: string, patch: { name?: string; is_active?: boolean }): Promise<Dept> {
  return notYet('renaming or closing a department');
}

/** clinical-core GET triage/consultation-points (ConsultationHttpHandler). */
export async function getRoomsAdmin(): Promise<ConsultPoint[]> {
  if (USE_MOCKS) return [];
  return (await mxPoints()).map((p) => ({ id: p.pointId, name: p.nameEn, name_fr: p.nameFr, door: p.code, department: p.department ? { id: p.department, name: p.department } : null, is_active: p.active, revision: p.revision }));
}
/** POST triage/consultation-points {commandId, code [A-Z][A-Z0-9_]{1,39}, nameEn, nameFr, department} (consultation:manage). */
export async function createRoom(payload: { name: string; name_fr?: string; department_id?: string }, key = idempotencyKey()): Promise<ConsultPoint> {
  const code = ('P_' + payload.name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')).replace(/_+$/g, '').slice(0, 40);
  const r = await mx.command<{ pointId: string; revision: number }>('clinical', 'POST', 'triage/consultation-points',
    { commandId: key, code, nameEn: payload.name.trim(), nameFr: (payload.name_fr ?? payload.name).trim(), department: payload.department_id ?? '' }, key);
  return { id: r.pointId, name: payload.name.trim(), door: code, is_active: true, revision: r.revision };
}
/** POST triage/consultation-points/{id} {expectedRevision, nameEn, nameFr, department, active} (consultation:manage). Needs the row as listed. */
export async function updateRoom(id: string | number, patch: { name?: string; door?: string | null; department_id?: string | null; is_active?: boolean; current?: ConsultPoint }, key = idempotencyKey()): Promise<ConsultPoint> {
  const cur = patch.current ?? (await getRoomsAdmin()).find((p) => String(p.id) === String(id));
  if (!cur || cur.revision === undefined) throw new Error('not_found');
  const body = {
    expectedRevision: cur.revision, nameEn: patch.name ?? cur.name, nameFr: cur.name_fr ?? cur.name,
    department: patch.department_id ?? cur.department?.name ?? '', active: patch.is_active ?? cur.is_active !== false,
  };
  const r = await mx.command<{ pointId: string; revision: number }>('clinical', 'POST', `triage/consultation-points/${seg(id)}`, body, key);
  return { ...cur, name: body.nameEn, is_active: body.active, revision: r.revision };
}

/** No Medicuria service has visit types (searched services/*, contracts/openapi, apps/web). */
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

export interface PriceRow { id: number | string; code: string; name: string; kind: string; amount: number; currency?: string; charge: string; is_active: boolean; reviewed?: boolean; status?: string; proposed_by_me?: boolean }
export const PRICE_KINDS = ['consultation_general', 'consultation_specialist', 'lab_order', 'medicine', 'folder_fee', 'bed_day'] as const;

/**
 * operations-core M19 GET operations/M19/billing/config/tariff-prices (m19:read), names from config/charge-codes.
 * DRAFT = waiting for sign-off, ACTIVE = signed off, RETIRED = no longer used. amount is kept in hundredths (screen divides by 100).
 */
type MxTariff = { price_id: string; charge_code: string; currency: string; unit_price_minor: number; status: string; proposedByMe?: boolean };
const M19 = 'operations/M19/billing';
export async function getPriceList(): Promise<PriceRow[]> {
  if (USE_MOCKS) return [];
  const [prices, codes] = await Promise.all([
    mx.get<MxTariff[]>('operations', `${M19}/config/tariff-prices`),
    mx.get<{ code: string; description: string }[]>('operations', `${M19}/config/charge-codes`).catch(() => [] as { code: string; description: string }[]),
  ]);
  const names = new Map(codes.map((c) => [c.code, c.description]));
  return prices.map((p) => ({
    id: p.price_id, code: p.charge_code, name: names.get(p.charge_code) ?? p.charge_code, kind: p.charge_code, amount: Number(p.unit_price_minor) * 100,
    currency: p.currency, charge: 'per_visit', status: p.status, is_active: p.status !== 'RETIRED', reviewed: p.status === 'ACTIVE', proposed_by_me: p.proposedByMe === true,
  }));
}
/** A tariff needs an approved charge code, currency, effective date and a basis reference: set up on the web billing configuration page. */
export async function createPrice(payload: { name: string; kind: string; amount: string; charge: string }): Promise<PriceRow> {
  return notYet('adding prices from the phone (use billing configuration on the web)');
}
/** Tariffs are never edited in place; a new tariff replaces the old one. */
export async function updatePrice(id: number | string, patch: { name?: string; amount?: string; is_active?: boolean }): Promise<PriceRow> {
  return notYet('changing a price in place');
}
/** POST config/tariff-prices/{id}/retire (m19:config_approve). Retired, never deleted. */
export async function deletePrice(id: number | string, key = idempotencyKey()): Promise<{ note?: string | null }> {
  await mx.command('operations', 'POST', `${M19}/config/tariff-prices/${seg(id)}/retire`, undefined, key);
  return { note: null };
}
/** POST config/tariff-prices/{id}/approve (m19:config_approve); the server refuses the person who proposed it. */
export async function signOffPrices(all = true, id?: number | string, key = idempotencyKey()): Promise<{ signed_off?: number }> {
  const ids = all
    ? (await getPriceList()).filter((p) => p.status === 'DRAFT' && !p.proposed_by_me).map((p) => p.id)
    : id === undefined ? [] : [id];
  let n = 0;
  // Each price has its own key, made from its id: when the rest is sent again, no price takes the key of another.
  for (const x of ids) { await mx.command('operations', 'POST', `${M19}/config/tariff-prices/${seg(x)}/approve`, undefined, stepKey(key, parseInt(String(x).slice(-6), 16) || 0)); n++; }
  return { signed_off: n };
}

// ---- Lab / imaging catalogue (admin) ----

export type LabTestRow = {
  id: number; code: string; loinc?: string | null; name: string; name_fr?: string | null;
  department: string; kind: string; specimen: string; turnaround_minutes: number; is_active: boolean;
  result_type: string; has_template: boolean;
  price: { billable_item_id: number; amount: number; is_active: boolean } | null;
};
export const LAB_DEPARTMENTS = ['haematology', 'chemistry', 'microbiology', 'parasitology', 'serology', 'imaging'] as const;

/**
 * clinical-core GET clinical/lab/config/TEST (lab:read): governed test versions {configId, testCode, display, specimenTypeCode, status, version}.
 * New tests need terminology, specimen, required analytes and a source reference, then a second reviewer: done on the web lab configuration page.
 */
type MxLabCfg = { configId: string; testCode: string; display: string | null; specimenTypeCode: string | null; status: string; terminologyCode?: string | null };
export async function getLabTests(): Promise<LabTestRow[]> {
  if (USE_MOCKS) return [];
  const { versions } = await mx.get<{ versions?: MxLabCfg[] }>('clinical', 'clinical/lab/config/TEST');
  return (versions ?? []).filter((v) => v.status === 'ACTIVE' || v.status === 'PROPOSED').map((v) => ({
    id: v.configId as unknown as number, code: v.testCode, loinc: v.terminologyCode ?? null, name: v.display ?? v.testCode, department: v.specimenTypeCode ?? '',
    kind: 'lab', specimen: v.specimenTypeCode ?? '', turnaround_minutes: 0, is_active: v.status === 'ACTIVE', result_type: '', has_template: false, price: null,
  }));
}
export async function createLabTest(payload: { code: string; name: string; department: string; price_amount?: string }): Promise<LabTestRow> {
  return notYet('adding lab tests from the phone (use lab configuration on the web)');
}
export async function updateLabTest(id: number | string, patch: { is_active?: boolean; price_amount?: string }): Promise<LabTestRow> {
  return notYet('reactivating a lab test (propose a new version on the web)');
}
/** POST clinical/lab/config/versions/{id}/retire {commandId} (lab:config_review). Retired, never deleted. */
export async function deleteLabTest(id: number | string, key = idempotencyKey()): Promise<{ note?: string | null }> {
  await mx.command('clinical', 'POST', `clinical/lab/config/versions/${seg(id)}/retire`, { commandId: key }, key);
  return { note: null };
}
/** rows: "CODE;Name;department;price[;French name]" lines (semicolon separated). */
export async function importLabTests(rows: string[]): Promise<{ created: number; updated: number; skipped: Record<string, string> }> {
  return notYet('lab test set-up in the phone app');
}

export interface PayerRow { id: number | string; name: string; code?: string | null; type?: string | null; is_active?: boolean; status?: string; version?: number; schemes?: { id: number; code: string; name: string }[] }
export const PAYER_TYPES = ['public_scheme', 'private', 'employer', 'other'] as const;

/** insurance-core GET /insurance/payers (m20:read). Rows: id (uuid), name, status DRAFT|ACTIVE|SUSPENDED, version. */
type MxPayer = { id: string; name: string; status: string; version: number };
const toPayer = (p: MxPayer): PayerRow => ({ id: p.id, name: p.name, status: p.status, version: Number(p.version), is_active: p.status === 'ACTIVE' });

export async function getPayers(): Promise<PayerRow[]> {
  if (USE_MOCKS) return [];
  return (await mx.get<MxPayer[]>('insurance', 'insurance/payers', { limit: 200 })).map(toPayer);
}
/** POST /insurance/payers {name} (m20:configure). New payers start DRAFT; the server has no code/type fields. */
export async function createPayer(payload: { name: string; code?: string; type?: string }, key = idempotencyKey()): Promise<PayerRow> {
  const r = await mx.command<{ id: string; status: string; version: number }>('insurance', 'POST', 'insurance/payers', { name: payload.name }, key);
  return toPayer({ id: r.id, name: payload.name, status: r.status ?? 'DRAFT', version: r.version ?? 1 });
}
/**
 * POST /insurance/payers/{id}/status {expectedVersion, target ACTIVE|SUSPENDED} (m20:payer_activate).
 * The server requires a second person (not the creator) and at least one configured code before ACTIVE. Renaming is not offered.
 */
export async function updatePayer(id: number | string, patch: { name?: string; is_active?: boolean; version?: number }, key = idempotencyKey()): Promise<PayerRow> {
  if (patch.is_active === undefined || patch.version === undefined) return notYet('renaming insurers');
  const r = await mx.command<{ id: string; status: string; version: number }>('insurance', 'POST', `insurance/payers/${seg(id)}/status`,
    { expectedVersion: patch.version, target: patch.is_active ? 'ACTIVE' : 'SUSPENDED' }, key);
  return { id, name: patch.name ?? '', status: r.status, version: Number(r.version), is_active: r.status === 'ACTIVE' };
}
export async function addScheme(payerId: number | string, payload: { code: string; name: string }): Promise<{ id: number }> {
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

/** reliability POST backup-runs needs a target and a key reference chosen by the operator: use the Backups screen (admin-backups). */
export async function runBackupNow(): Promise<{ ok: boolean; file: string | null; output: string }> {
  if (USE_MOCKS) return { ok: true, file: null, output: '' };
  return notYet('backups from this screen (use the Backups screen)');
}

export interface BackupFile { file: string; bytes: number; modified_at: string; status?: string }
/** reliability-core GET reliability/backups (m40:backup_read), via src/admin/api backupList. */
export async function getBackups(): Promise<BackupFile[]> {
  if (USE_MOCKS) return [];
  const r = await backupList(0, 10);
  return r.items.map((b) => ({ file: b.snapshotId ?? b.id, bytes: b.sizeBytes ?? 0, modified_at: b.finishedAt, status: b.status }));
}

// ---- DSAR review (compliance:read) ----

export interface DsarRow { id: number; patient_id?: string | null; patient?: { id: string; full_name: string; medical_id: string | null } | null; type: string; status: string; submitted_at: string | null }
/** privacy-core GET privacy/cases (m32:read) via src/admin/api privacyCases. OPEN = pending; CLOSED cases carry their close reason. */
export async function getDataRequests(status?: 'pending' | 'approved' | 'rejected'): Promise<DsarRow[]> {
  if (USE_MOCKS) return [];
  const rows = await privacyCases(status === undefined ? undefined : status === 'pending' ? 'OPEN' : 'CLOSED');
  return rows.map((c) => ({ id: c.id as unknown as number, type: c.category, status: c.status === 'OPEN' ? 'pending' : (c.close_reason ?? 'closed'), submitted_at: c.created_at }));
}
/** privacy-core has no approve/reject decision for a case from this client. */
export async function reviewDsar(id: number | string, decision: 'approved' | 'rejected', resolution: string): Promise<void> {
  return notYet('deciding data requests from the phone');
}

// ---- Patient record merge (admin) ----

export interface PatientRow { id: string; full_name: string; medical_id: string; phone?: string | null; gender?: string | null; dob?: string | null; external_health_id?: string | null; age?: number | null }
export interface MergePreview { loser: PatientRow & { ever_checkedin?: boolean }; keeper: PatientRow; fills: Record<string, string>; health_id_transfer: { health_id: string; verified: boolean } | null }
export interface OutboxMessageRow { id: number | string; event_type: string; aggregate_key: string; status: string; attempts: number; last_error: string | null; occurred_at: string | null; published_at: string | null }

/**
 * clinical-core POST /clinical/patients/merge-requests {commandId, sourcePatientId, targetPatientId, evidenceRef} (patient:merge-request).
 * Records a request only (PENDING); a different person decides it (POST /merge-requests/{id}/decision), as the server enforces.
 */
export async function requestPatientMerge(sourcePatientId: string, targetPatientId: string, evidenceRef: string, key = idempotencyKey()): Promise<{ requestId: string; status: string }> {
  if (USE_MOCKS) return { requestId: 'mock-request', status: 'PENDING' };
  return mx.command<{ requestId: string; status: string }>('clinical', 'POST', 'clinical/patients/merge-requests',
    { commandId: key, sourcePatientId, targetPatientId, evidenceRef }, key);
}
/** Medicuria has no phone-number patient search, no merge preview and no one-step merge (merges need a second person). */
export async function searchPatientsByPhone(phone: string): Promise<PatientRow[]> {
  return notYet('patient merge');
}
export async function previewMerge(loserId: string, keeperId: string): Promise<MergePreview> {
  return notYet('patient merge');
}
export async function mergePatients(loserId: string, keeperId: string): Promise<{ moved: Record<string, number> }> {
  return notYet('patient merge');
}
/**
 * programmes-core GET programmes/outbox (programmes:outbox:read): {items, counts:[{state,n}], ...}. Delivery data only, no payload.
 * There is no single-message retry route (failed deliveries go through the exceptions queue on the web).
 */
type MxOutbox = { event_id: string; dataset: string; aggregate_type: string | null; source_record_ref: string | null; state: string; attempts: number; last_code: string | null; created_at: string | null; received_at: string | null };
export async function getOutbox(): Promise<{ counts: Record<string, number>; recent: OutboxMessageRow[] }> {
  if (USE_MOCKS) return { counts: {}, recent: [] };
  const r = await mx.get<{ items?: MxOutbox[]; counts?: { state: string; n: number }[] }>('programmes', 'programmes/outbox', { page: 0, size: 20 });
  return {
    counts: Object.fromEntries((r.counts ?? []).map((c) => [c.state, Number(c.n)])),
    recent: (r.items ?? []).map((m) => ({ id: m.event_id, event_type: m.dataset, aggregate_key: m.source_record_ref ?? m.aggregate_type ?? '', status: m.state, attempts: Number(m.attempts ?? 0), last_error: m.last_code, occurred_at: m.created_at, published_at: m.received_at })),
  };
}
export async function retryOutbox(id: number | string): Promise<void> {
  return notYet('retrying one outbound message (use the exceptions queue on the web)');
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

/** hr-payroll-core GET hr/staff (m24:staff_read) via src/admin/api staffList. Sign-in roles and 2-step status live in the sign-in service, not here. */
export async function getStaff(): Promise<StaffMember[]> {
  if (USE_MOCKS) {
    const s = (id: number, name: string, role: string, tf: boolean, active = true): StaffMember => ({ id, name, role, two_factor_enabled: tf, is_active: active });
    return [s(1, 'Dr. Ngo', 'doctor', true), s(2, 'Dr. Atem', 'doctor', true), s(3, 'Dr. Ekane', 'doctor', true), s(4, 'Nurse Fon', 'nurse', true),
      s(5, 'Tech. Ewane', 'lab', false), s(6, 'Pharm. Mbah', 'pharmacist', true, false), s(7, 'Cashier Kamga', 'cashier', true), s(8, 'Officer Tchana', 'security', false)];
  }
  const r = await staffList(undefined, 0, 100);
  return r.items.map((x) => ({ id: x.id, name: `${x.givenName} ${x.familyName}`.trim(), role: x.positionTitle ?? x.classification ?? '', is_active: x.status === 'ACTIVE', two_factor_enabled: false, version: x.version, staff_id: x.staffId ?? null }));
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
