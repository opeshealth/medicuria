/** Calls of the older administration screens: staff, wards, prices, laboratory tests and payers. */
import { idempotencyKey, mx, notYet, seg } from '../medicuria/gateway';
import { stepKey } from '../drawn/wire/util';
import { mxPoints } from '../staff/api';
import { backupList } from '../admin/api';

// ---- Staff management (admin:write) ----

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
  return notYet('formulary editing');
}

export async function updateFormularyItem(id: string | number, patch: { reorder_level?: number; price?: string; is_active?: boolean }): Promise<FormularyItemFull> {
  return notYet('formulary editing');
}

// ---- Audit + compliance console (compliance:read) ----

// ---- Incident history (incident:read) ----

// ---- Configuration: departments / rooms / visit types / prices / insurance / ops ----

export interface Dept { id: string; name: string; code?: string | null; is_active?: boolean }
export interface ConsultPoint { id: number | string; name: string; name_fr?: string; revision?: number; door?: string | null; department?: { id: string; name: string } | null; is_active?: boolean }
export interface VisitTypeRow { id: number; code: string; prefix?: string | null; name: string; is_active?: boolean }

/** hr-payroll-core GET /hr/organisation (m24:staff_read): {departments:[{id,code,name}], positions}. */
export async function getDepartmentsAdmin(): Promise<Dept[]> {
  const r = await mx.get<{ departments?: { id: string; code: string; name: string }[] }>('hr', 'hr/organisation');
  return (r.departments ?? []).map((d) => ({ id: d.id, name: d.name, code: d.code, is_active: true }));
}
/** POST /hr/departments {code, name} (m24:staff_manage). Code: [A-Z0-9_-]{1,32}, derived from the name. */
export async function createDepartment(name: string, key = idempotencyKey()): Promise<Dept> {
  const code = name.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || 'DEPT';
  const r = await mx.command<{ id: string; code: string; name: string }>('hr', 'POST', 'hr/departments', { code, name: name.trim() }, key);
  return { id: r.id, name: r.name, code: r.code, is_active: true };
}

/** clinical-core GET triage/consultation-points (ConsultationHttpHandler). */
export async function getRoomsAdmin(): Promise<ConsultPoint[]> {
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
  return notYet('visit types');
}
export async function createVisitType(prefix: string, name: string): Promise<VisitTypeRow> {
  return notYet('visit types');
}
export async function updateVisitType(id: number, patch: { name?: string; is_active?: boolean }): Promise<VisitTypeRow> {
  return notYet('visit types');
}

export interface PriceRow { id: number | string; code: string; name: string; kind: string; amount: number; currency?: string; charge: string; is_active: boolean; reviewed?: boolean; status?: string; proposed_by_me?: boolean }

/**
 * operations-core M19 GET operations/M19/billing/config/tariff-prices (m19:read), names from config/charge-codes.
 * DRAFT = waiting for sign-off, ACTIVE = signed off, RETIRED = no longer used. amount is kept in hundredths (screen divides by 100).
 */
type MxTariff = { price_id: string; charge_code: string; currency: string; unit_price_minor: number; status: string; proposedByMe?: boolean };
const M19 = 'operations/M19/billing';
export async function getPriceList(): Promise<PriceRow[]> {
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
  for (const x of ids) { await mx.command('operations', 'POST', `${M19}/config/tariff-prices/${seg(x)}/approve`, { replacesCurrent: true }, stepKey(key, parseInt(String(x).slice(-6), 16) || 0)); n++; }
  return { signed_off: n };
}

// ---- Lab / imaging catalogue (admin) ----

export type LabTestRow = {
  id: number; code: string; loinc?: string | null; name: string; name_fr?: string | null;
  department: string; kind: string; specimen: string; turnaround_minutes: number; is_active: boolean;
  result_type: string; has_template: boolean;
  price: { billable_item_id: number; amount: number; is_active: boolean } | null;
};

/**
 * clinical-core GET clinical/lab/config/TEST (lab:read): governed test versions {configId, testCode, display, specimenTypeCode, status, version}.
 * New tests need terminology, specimen, required analytes and a source reference, then a second reviewer: done on the web lab configuration page.
 */
type MxLabCfg = { configId: string; testCode: string; display: string | null; specimenTypeCode: string | null; status: string; terminologyCode?: string | null };
export async function getLabTests(): Promise<LabTestRow[]> {
  const { versions } = await mx.get<{ versions?: MxLabCfg[] }>('clinical', 'clinical/lab/config/TEST');
  return (versions ?? []).filter((v) => v.status === 'ACTIVE' || v.status === 'PROPOSED').map((v) => ({
    id: v.configId as unknown as number, code: v.testCode, loinc: v.terminologyCode ?? null, name: v.display ?? v.testCode, department: v.specimenTypeCode ?? '',
    kind: 'lab', specimen: v.specimenTypeCode ?? '', turnaround_minutes: 0, is_active: v.status === 'ACTIVE', result_type: '', has_template: false, price: null,
  }));
}

/** POST clinical/lab/config/versions/{id}/retire {commandId} (lab:config_review). Retired, never deleted. */
export async function deleteLabTest(id: number | string, key = idempotencyKey()): Promise<{ note?: string | null }> {
  await mx.command('clinical', 'POST', `clinical/lab/config/versions/${seg(id)}/retire`, { commandId: key }, key);
  return { note: null };
}

export interface PayerRow { id: number | string; name: string; code?: string | null; type?: string | null; is_active?: boolean; status?: string; version?: number; schemes?: { id: number; code: string; name: string }[] }

/** insurance-core GET /insurance/payers (m20:read). Rows: id (uuid), name, status DRAFT|ACTIVE|SUSPENDED, version. */
type MxPayer = { id: string; name: string; status: string; version: number };
const toPayer = (p: MxPayer): PayerRow => ({ id: p.id, name: p.name, status: p.status, version: Number(p.version), is_active: p.status === 'ACTIVE' });

export async function getPayers(): Promise<PayerRow[]> {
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

// ---- Ops: backups ----

export interface BackupFile { file: string; bytes: number; modified_at: string; status?: string }
/** reliability-core GET reliability/backups (m40:backup_read), via src/admin/api backupList. */
export async function getBackups(): Promise<BackupFile[]> {
  const r = await backupList(0, 10);
  return r.items.map((b) => ({ file: b.snapshotId ?? b.id, bytes: b.sizeBytes ?? 0, modified_at: b.finishedAt, status: b.status }));
}

// ---- DSAR review (compliance:read) ----

// ---- Patient record merge (admin) ----

export interface OutboxMessageRow { id: number | string; event_type: string; aggregate_key: string; status: string; attempts: number; last_error: string | null; occurred_at: string | null; published_at: string | null }

/**
 * clinical-core POST /clinical/patients/merge-requests {commandId, sourcePatientId, targetPatientId, evidenceRef} (patient:merge-request).
 * Records a request only (PENDING); a different person decides it (POST /merge-requests/{id}/decision), as the server enforces.
 */
export async function requestPatientMerge(sourcePatientId: string, targetPatientId: string, evidenceRef: string, key = idempotencyKey()): Promise<{ requestId: string; status: string }> {
  return mx.command<{ requestId: string; status: string }>('clinical', 'POST', 'clinical/patients/merge-requests',
    { commandId: key, sourcePatientId, targetPatientId, evidenceRef }, key);
}

/**
 * programmes-core GET programmes/outbox (programmes:outbox:read): {items, counts:[{state,n}], ...}. Delivery data only, no payload.
 * There is no single-message retry route (failed deliveries go through the exceptions queue on the web).
 */
type MxOutbox = { event_id: string; dataset: string; aggregate_type: string | null; source_record_ref: string | null; state: string; attempts: number; last_code: string | null; created_at: string | null; received_at: string | null };
export async function getOutbox(): Promise<{ counts: Record<string, number>; recent: OutboxMessageRow[] }> {
  const r = await mx.get<{ items?: MxOutbox[]; counts?: { state: string; n: number }[] }>('programmes', 'programmes/outbox', { page: 0, size: 20 });
  return {
    counts: Object.fromEntries((r.counts ?? []).map((c) => [c.state, Number(c.n)])),
    recent: (r.items ?? []).map((m) => ({ id: m.event_id, event_type: m.dataset, aggregate_key: m.source_record_ref ?? m.aggregate_type ?? '', status: m.state, attempts: Number(m.attempts ?? 0), last_error: m.last_code, occurred_at: m.created_at, published_at: m.received_at })),
  };
}

// ---- Staff ID (ST-0001): verification card, clock, badges ----

export interface AttendanceToday { day: string | null; checked_in: boolean; checked_in_at: string | null; checked_out_at: string | null; check_in_source: string | null; result?: string }
export async function getMyAttendance(): Promise<AttendanceToday> {
  // Medicuria GET hr/me/workday: today's attendance as recorded at the gate.
  const w = await mx.get<{ date: string; attendance: { startsAt: string | null; endsAt: string | null; status: string | null }[]; lastGate: { enteredAt: string; exitedAt: string | null } | null }>('hr', 'hr/me/workday');
  const first = w.attendance.find((a) => a.startsAt) ?? null;
  const inAt = first?.startsAt ?? w.lastGate?.enteredAt ?? null;
  const open = w.attendance.some((a) => a.startsAt && !a.endsAt) || (!!w.lastGate && !w.lastGate.exitedAt);
  const lastOut = [...w.attendance].reverse().find((a) => a.endsAt)?.endsAt ?? w.lastGate?.exitedAt ?? null;
  return { day: w.date, checked_in: open, checked_in_at: inAt, checked_out_at: open ? null : lastOut, check_in_source: w.lastGate ? 'gate' : null };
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
  return notYet('questionnaire set-up');
}

/** PATCH /admin/questionnaires/{id} (admin:write). */
export async function updateQuestionnaire(id: string | number, patch: Partial<Pick<Questionnaire, 'title' | 'title_fr' | 'is_active' | 'questions'>>): Promise<Questionnaire> {
  return notYet('questionnaire set-up');
}

export interface ReportKpi { label: string; value: number | string | null; unit?: string; hint?: string }
export interface ReportChart { type: string; title: string; unit: string; data: Record<string, number> }
export interface Report { report: string; title: string; kpis: ReportKpi[]; charts: ReportChart[] }

