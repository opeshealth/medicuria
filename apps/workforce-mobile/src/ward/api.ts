/** Ward patients, observations, medicine doses and handover: calls for the ward pages. */
import { ApiError } from '../api/client';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';
import { summary } from '../doctor/consultEncounter';
import { hospitalInstant, hospitalToday, typedDate } from '../drawn/wire/util';
import { maybeRecorded } from './answers';
import type { AdministrationSite, DoseDetails } from './doseDetails';

/**
 * Ward (inpatient) nursing on Medicuria clinical-core, through the mobile gateway (mx(service, rest) -> <service>/api/v1/<rest>).
 *
 * - Beds: clinical/wards/occupancy and clinical/wards/{id}/beds (bed:read).
 * - Medication (M09, DoseAdministrationHttpHandler): MAR, staff worklist, pick lists, bedside check, independent witness, administration,
 *   not-given outcomes. Every safety decision is the service's; a refusal is shown with its code, never bypassed or retried silently.
 * - Observations (M06): encounter commands observation.capture_* / attach_source / request_verification, the same sequence as the web
 *   bedside NEWS2 card (apps/web/lib/observations/bedside-capture.ts). The server computes no early-warning score: the NEWS2 shown here is
 *   a client preview, stored only inside the MANUAL_ENTRY source text exactly as the web does.
 * - Nursing (M10, NursingHttpHandler): care plans (read), my tasks (perform / not done), handovers (inbox, acknowledge, reject, SBAR submit).
 * - Allergies (M07): clinical/patients/{id}/allergies.
 * Every command sends a commandId that is also its Idempotency-Key; a retry of the same command reuses it.
 */

export type Coded = { system: string; code: string };
/**
 * The medicine service writes a code as "list | code" (DoseAdministrationJdbc.coded) and takes it back only as {system, code}. Without this the unit
 * and the route were not shown, and every bedside check sent from the phone was refused.
 */
function coded(v: unknown): Coded | null {
  if (v && typeof v === 'object') return v as Coded;
  if (typeof v !== 'string' || !v) return null;
  const i = v.indexOf(' | ');
  return i > 0 ? { system: v.slice(0, i), code: v.slice(i + 3) } : { system: '', code: v };
}

// ---------------------------------------------------------------- beds

export interface WardAdmission {
  /** Encounter id. */
  id: string; patientId: string; ward: { id: string; name: string } | null; bed: { id: string; label: string } | null;
  admittedAt: string | null; dosesDue?: number; dosesOverdue?: number;
}

type MxWard = { wardId: string; ward: string; name: string | null };
type MxBed = { bedId: string; bed: string; status: string; encounterId: string | null; patientId: string | null; assignedAt: string | null };

/** One row per occupied bed. Bed rows carry ids only (no patient name: no audited name read on this path). */
export async function getWardPatients(wardId?: string): Promise<WardAdmission[]> {
  const { wards } = await mx.get<{ wards: MxWard[] }>('clinical', 'clinical/wards/occupancy');
  const pick = (wards ?? []).filter((w) => wardId == null || w.wardId === wardId);
  const perWard = await Promise.all(pick.map(async (w) => {
    const { beds } = await mx.get<{ beds: MxBed[] }>('clinical', `clinical/wards/${seg(w.wardId)}/beds`);
    return (beds ?? []).filter((b) => b.encounterId && b.patientId).map((b): WardAdmission => ({
      id: b.encounterId!.toLowerCase(), patientId: b.patientId!.toLowerCase(), ward: { id: w.wardId, name: w.name ?? w.ward },
      bed: { id: b.bedId, label: b.bed }, admittedAt: b.assignedAt,
    }));
  }));
  return perWard.flat();
}

/** Ward rows with due/overdue dose counts from the M09 worklist. A worklist refusal is returned, not hidden. */
export async function getWardPatientsWithDoses(): Promise<{ rows: WardAdmission[]; doseError: unknown | null }> {
  const rows = await getWardPatients();
  try {
    const { items } = await getDueDoses();
    for (const r of rows) {
      const mine = items.filter((d) => d.patientId.toLowerCase() === r.patientId);
      r.dosesDue = mine.length; r.dosesOverdue = mine.filter((d) => d.overdue).length;
    }
    return { rows, doseError: null };
  } catch (e) { return { rows, doseError: e }; }
}

// ---------------------------------------------------------------- medication (M09)

export interface MarDose {
  doseId: string; orderId: string; orderVersion: number; orderStatus: string; medication: Coded; medicationDisplay: string | null;
  doseValue: string | null; unit: Coded | null; route: Coded | null; scheduledAt: string | null;
  /** DUE, CHECKED, or the recorded outcome (GIVEN, OMITTED, REFUSED, HELD). */
  status: string; late: boolean;
  record: { outcome?: string; occurredAt?: string; givenLate?: boolean; reasonCode?: string | null; actorId?: string } | null;
}
export interface Mar {
  patientId: string; doses: MarDose[];
  safety: { revision: number; registryConfigured: boolean; complete: boolean; missingInputIds: string[]; staleInputIds: string[]; displayOnly: boolean };
}
/** GET clinical/patients/{id}/medication-administration-record (medication:read). */
export const getMar = (patientId: string) => mx.get<Mar>('clinical', `clinical/patients/${seg(patientId)}/medication-administration-record`)
  .then((m): Mar => ({ ...m, doses: (m.doses ?? []).map((d) => ({ ...d, medication: coded(d.medication) ?? { system: '', code: '' }, unit: coded(d.unit), route: coded(d.route) })) }));

export interface WorklistDose {
  doseId: string; patientId: string; orderId: string; medicationDisplay: string | null; scheduledAt: string | null; overdue: boolean;
  encounterId?: string | null; doseValue?: string | null; unit?: Coded | null; route?: Coded | null;
  /** True or false when the service could work it out, else empty: the bedside check decides in every case. */
  witnessRequired?: boolean | null;
}
export interface Worklist { items: WorklistDose[]; page: number; size: number; total: number; overdue: number; truncated: boolean }
/** GET clinical/medication-administration-worklist?page=&size= (medication:read): due and overdue doses in my care scope. */
export const getWorklist = (page = 0, size = 100) => mx.get<Worklist>('clinical', 'clinical/medication-administration-worklist', { page, size })
  .then((w): Worklist => ({ ...w, items: (w.items ?? []).map((d) => ({ ...d, unit: coded(d.unit), route: coded(d.route) })) }));
/** Every dose due, page after page: the service gives a hundred at a time and keeps at most a thousand (`truncated`). */
export async function getDueDoses(): Promise<Worklist> {
  const out = new Map<string, WorklistDose>();
  let w = await getWorklist(0, 100), read = w.items.length;
  for (const d of w.items) out.set(d.doseId, d);
  for (let page = 1; page < 10 && w.items.length > 0 && read < w.total; page++) {
    w = await getWorklist(page, 100); read += w.items.length;
    for (const d of w.items) out.set(d.doseId, d);
  }
  return { ...w, items: [...out.values()], truncated: w.truncated || read < w.total };
}

export interface PickLists {
  policyVersion: number; identityMethods: { code: string; manual: boolean }[];
  reasonCodes: Record<'OMITTED' | 'REFUSED' | 'HELD' | 'LATE' | 'CORRECTION', string[]>;
  escalationRequiredOutcomes: string[]; labels: Record<string, { en?: string; fr?: string }>;
  /** Hospital settings: the places offered for an injection or a drip, and whether batch and expiry must be written. */
  administrationSites?: AdministrationSite[]; batchAndExpiryRequired?: boolean;
}
/** GET clinical/medication-administration-pick-lists (medication:read): identity methods and reason codes of the ACTIVE policy. */
export const getPickLists = () => mx.get<PickLists>('clinical', 'clinical/medication-administration-pick-lists');
export const pickLabel = (p: PickLists | null, code: string, lang: 'en' | 'fr') => p?.labels?.[code]?.[lang] || p?.labels?.[code]?.en || code;

export const SCAN_UNAVAILABLE = ['SCANNER_UNAVAILABLE', 'WRISTBAND_UNREADABLE', 'PRODUCT_CODE_UNREADABLE', 'VERIFICATION_SERVICE_UNAVAILABLE'] as const;
export type ScanUnavailable = (typeof SCAN_UNAVAILABLE)[number];

export interface DoseCheck { checkId: string; orderVersion: number; safetyRevision: number; validUntil: string; witnessRequired: boolean }
/**
 * POST clinical/medication-dose-checks (medication:check) {commandId, doseId, patientId, orderVersion, identityMethod, medication, doseValue,
 * unit, route, scanRef? | scanUnavailableReason?}. A manual identity method needs a scan-unavailable reason; a scan method needs a scanRef.
 */
export async function checkDose(patientId: string, d: MarDose, identityMethod: string, scan: { scanRef?: string; scanUnavailableReason?: ScanUnavailable }, commandId = idempotencyKey()): Promise<DoseCheck> {
  if (!d.doseValue || !d.unit || !d.route) throw new ApiError(422, 'invalid_check', { code: 'invalid_check' });
  const body = {
    commandId, doseId: d.doseId, patientId, orderVersion: d.orderVersion, identityMethod, medication: d.medication,
    doseValue: d.doseValue, unit: d.unit, route: d.route,
    ...(scan.scanRef ? { scanRef: scan.scanRef } : {}), ...(scan.scanUnavailableReason ? { scanUnavailableReason: scan.scanUnavailableReason } : {}),
  };
  return mx.command<DoseCheck>('clinical', 'POST', 'clinical/medication-dose-checks', body, commandId);
}

/** GET clinical/medication-dose-checks/{checkId}/witness (medication:check, checker only): has a second person witnessed my check yet. */
export const checkWitness = (checkId: string) =>
  mx.get<{ checkId: string; doseId: string; witnessRequired: boolean; validUntil: string; expired: boolean; attestation: { attestationId: string; witnessId: string; attestedAt: string } | null }>(
    'clinical', `clinical/medication-dose-checks/${seg(checkId)}/witness`);

export interface WitnessRequest {
  checkId: string; doseId: string; patientId: string; orderVersion: number; checkedBy: string; checkedAt: string; validUntil: string;
  verificationSource: string | null; scanUnavailableReason: string | null; medicationDisplay: string | null; doseValue: string | null;
  unit: Coded | null; route: Coded | null; scheduledAt: string | null; orderDescribed: boolean;
}
/** GET clinical/medication-witness-requests (medication:witness): other people's valid checks that need a second person. */
export const getWitnessRequests = () => mx.get<{ items: WitnessRequest[]; total: number; more: boolean }>('clinical', 'clinical/medication-witness-requests')
  .then((r) => ({ ...r, items: (r.items ?? []).map((x): WitnessRequest => ({ ...x, unit: coded(x.unit), route: coded(x.route) })) }));

/** POST clinical/medication-dose-witnesses (medication:witness, under the witness's own session) {commandId, doseId, patientId, purpose, checkId?}. */
export async function witnessDose(r: WitnessRequest, commandId = idempotencyKey()): Promise<{ attestationId: string }> {
  return mx.command('clinical', 'POST', 'clinical/medication-dose-witnesses', { commandId, doseId: r.doseId, patientId: r.patientId, purpose: 'ADMINISTRATION', checkId: r.checkId }, commandId);
}

/** When each entry was first sent. The service compares a repeat with the first one word for word, so the time must not move on a resend. */
const firstSent = new Map<string, string>();
function sentAt(commandId: string): string {
  const at = firstSent.get(commandId) ?? new Date().toISOString();
  firstSent.set(commandId, at);
  return at;
}

export interface DoseResult { doseId: string; outcome: string; checkedSafetyRevision: number; committedSafetyRevision: number; replay: boolean }
/**
 * POST clinical/medication-administrations (medication:administer) {commandId, doseId, patientId, checkId, orderVersion, safetyRevision,
 * medication, doseValue, unit, route, occurredAt, entryMode (REALTIME|LATE), lateReasonCode?, witnessAttestationId?, batchNumber?, productExpiry?, site?}. PRN doses use this path too.
 */
export async function administerDose(patientId: string, d: MarDose, check: DoseCheck, opts: { witnessAttestationId?: string; lateReasonCode?: string; details?: DoseDetails }, commandId = idempotencyKey()): Promise<DoseResult> {
  const late = !!opts.lateReasonCode;
  const body = {
    commandId, doseId: d.doseId, patientId, checkId: check.checkId, orderVersion: check.orderVersion, safetyRevision: check.safetyRevision,
    medication: d.medication, doseValue: d.doseValue, unit: d.unit, route: d.route, occurredAt: sentAt(commandId),
    entryMode: late ? 'LATE' : 'REALTIME', ...(late ? { lateReasonCode: opts.lateReasonCode } : {}),
    ...(opts.witnessAttestationId ? { witnessAttestationId: opts.witnessAttestationId } : {}), ...(opts.details ?? {}),
  };
  return mx.command<DoseResult>('clinical', 'POST', 'clinical/medication-administrations', body, commandId);
}

/** Who was told, in the characters the service keeps (no spaces or accents, 6 to 256 long). */
export const escalationRef = (told: string) => told.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9:/_.-]+/g, '-').replace(/^[^A-Za-z0-9]+|-+$/g, '').slice(0, 256);
/** The next time the hospital's clock shows the typed hour; null when it is not an hour. */
export function reviewTime(hour: string, now = new Date()): string | null {
  const on = (d: Date) => hospitalInstant(typedDate(hospitalToday(d)), hour);
  const today = on(now);
  return today && Date.parse(today) <= now.getTime() ? on(new Date(now.getTime() + 86_400_000)) : today;
}

export type NotGiven = 'OMITTED' | 'REFUSED' | 'HELD';
/** POST clinical/medication-dose-outcomes (medication:dose:outcome) {commandId, doseId, patientId, orderVersion, outcome, reasonCode, occurredAt, escalationRef?, reviewAt?}.
 * An outcome that must be escalated is refused without both escalationRef and reviewAt. */
export async function recordNotGiven(patientId: string, d: MarDose, outcome: NotGiven, reasonCode: string, escalation?: { told: string; reviewAt: string }, commandId = idempotencyKey()): Promise<DoseResult> {
  const body = {
    commandId, doseId: d.doseId, patientId, orderVersion: d.orderVersion, outcome, reasonCode, occurredAt: sentAt(commandId),
    ...(escalation ? { escalationRef: escalationRef(escalation.told), reviewAt: escalation.reviewAt } : {}),
  };
  return mx.command<DoseResult>('clinical', 'POST', 'clinical/medication-dose-outcomes', body, commandId);
}

// ---------------------------------------------------------------- observations (M06) and the NEWS2 preview

export interface Obs { id: string; code: string; value: string; unit: string; measuredAt: string; status: string; sourceType?: string | null }
export const VITAL_CODES = ['RESPIRATORY_RATE', 'SPO2_ROOM_AIR', 'SPO2_ON_OXYGEN', 'BP_SYSTOLIC', 'HEART_RATE', 'BODY_TEMPERATURE', 'CONSCIOUSNESS_AVPU'] as const;
export type Avpu = 'A' | 'C' | 'V' | 'P' | 'U';
export interface VitalsInput { rr?: number; spo2?: number; onOxygen?: boolean; sbp?: number; hr?: number; temp?: number; avpu?: Avpu }

/** NEWS2 (scale 1), the same arithmetic as the web bedside card (apps/web/components/dashboards/kit/clinical-scores.ts). A preview only. */
export function news2Preview(v: VitalsInput): { total: number; band: 'low' | 'low-medium' | 'medium' | 'high'; complete: boolean } {
  let total = 0; let extreme = false;
  const add = (s: number) => { total += s; if (s >= 3) extreme = true; };
  if (v.rr != null) add(v.rr <= 8 || v.rr >= 25 ? 3 : v.rr >= 21 ? 2 : v.rr <= 11 ? 1 : 0);
  if (v.spo2 != null) add(v.spo2 <= 91 ? 3 : v.spo2 <= 93 ? 2 : v.spo2 <= 95 ? 1 : 0);
  if (v.onOxygen) add(2);
  if (v.sbp != null) add(v.sbp <= 90 || v.sbp >= 220 ? 3 : v.sbp <= 100 ? 2 : v.sbp <= 110 ? 1 : 0);
  if (v.hr != null) add(v.hr <= 40 || v.hr >= 131 ? 3 : v.hr >= 111 ? 2 : v.hr <= 50 || v.hr >= 91 ? 1 : 0);
  if (v.avpu) add(v.avpu === 'A' ? 0 : 3);
  if (v.temp != null) add(v.temp <= 35 ? 3 : v.temp >= 39.1 ? 2 : v.temp <= 36 || v.temp >= 38.1 ? 1 : 0);
  const complete = [v.rr, v.spo2, v.sbp, v.hr, v.temp, v.avpu].every((x) => x != null);
  const band = total >= 7 ? 'high' : total >= 5 ? 'medium' : extreme ? 'low-medium' : 'low';
  return { total, band, complete };
}
export const bandTone = (b: string): 'danger' | 'warning' | 'success' => (b === 'high' ? 'danger' : b === 'low' ? 'success' : 'warning');

const enc = (p: string, e: string) => `clinical/patients/${seg(p)}/encounters/${seg(e)}`;

/** Latest value per vital code: GET .../observations?code=&limit= (observation.read), one call per code. */
export async function latestVitals(patientId: string, encounterId: string): Promise<Obs[]> {
  const lists = await Promise.all(VITAL_CODES.map((code) =>
    mx.get<{ observations?: Obs[] }>('clinical', `${enc(patientId, encounterId)}/observations`, { code, limit: 20 }).then((r) => r.observations ?? [])));
  const latest = lists.map((l) => l.filter((o) => o.status !== 'INVALIDATED' && o.status !== 'REJECTED')
    .sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt))[0]).filter((o): o is Obs => !!o);
  return latest;
}
/** The NEWS2 preview of the latest recorded values (labelled as a preview: the server does not compute one). */
export function previewFromObs(list: Obs[]): ReturnType<typeof news2Preview> & { at: string | null } {
  const val = (c: string) => { const o = list.find((x) => x.code === c); const n = o ? Number(o.value) : NaN; return Number.isFinite(n) ? n : undefined; };
  const air = list.find((x) => x.code === 'SPO2_ROOM_AIR'); const o2 = list.find((x) => x.code === 'SPO2_ON_OXYGEN');
  const onOxygen = !!o2 && (!air || Date.parse(o2.measuredAt) > Date.parse(air.measuredAt));
  const avpu = list.find((x) => x.code === 'CONSCIOUSNESS_AVPU')?.value as Avpu | undefined;
  const at = list.map((o) => o.measuredAt).sort().pop() ?? null;
  return { ...news2Preview({ rr: val('RESPIRATORY_RATE'), spo2: val(onOxygen ? 'SPO2_ON_OXYGEN' : 'SPO2_ROOM_AIR'), onOxygen, sbp: val('BP_SYSTOLIC'), hr: val('HEART_RATE'), temp: val('BODY_TEMPERATURE'), avpu }), at };
}

type Cmd = { operation: string; inputs: Record<string, string>; commandId: string; sentOn?: number };
/** A prepared set of observation commands; keep it to resume after a lost reply (same command ids, so the server replays). */
export interface ObsDraft { patientId: string; encounterId: string; commands: Cmd[]; next: number }

/** The readings of one round as entries, with their time fixed now so that sending again repeats the same ones. */
export function prepareObservations(patientId: string, encounterId: string, v: VitalsInput): ObsDraft {
  const measuredAt = new Date().toISOString();
  const entries: [string, string, string][] = [];
  if (v.rr != null) entries.push(['RESPIRATORY_RATE', String(v.rr), '/min']);
  if (v.spo2 != null) entries.push([v.onOxygen ? 'SPO2_ON_OXYGEN' : 'SPO2_ROOM_AIR', String(v.spo2), '%']);
  if (v.sbp != null) entries.push(['BP_SYSTOLIC', String(v.sbp), 'mmHg']);
  if (v.hr != null) entries.push(['HEART_RATE', String(v.hr), '/min']);
  if (v.temp != null) entries.push(['BODY_TEMPERATURE', String(v.temp), '°C']);
  if (v.avpu) entries.push(['CONSCIOUSNESS_AVPU', v.avpu, '{AVPU}']);
  const p = news2Preview(v);
  const source = p.complete ? `MANUAL_ENTRY:NEWS2=${p.total}` : 'MANUAL_ENTRY';
  const commands: Cmd[] = [];
  for (const [code, value, unit] of entries) {
    const observationId = idempotencyKey().toLowerCase();
    commands.push({ operation: code === 'CONSCIOUSNESS_AVPU' ? 'observation.capture_categorical' : 'observation.capture_numeric', inputs: { observationId, code, value, unit, measuredAt }, commandId: idempotencyKey() });
    commands.push({ operation: 'observation.attach_source', inputs: { observationId, source }, commandId: idempotencyKey() });
    commands.push({ operation: 'observation.request_verification', inputs: { observationId }, commandId: idempotencyKey() });
  }
  return { patientId, encounterId, commands, next: 0 };
}

/** The draft again after a stop, with the values now on the form: readings already recorded are not written twice, a corrected value replaces the old one. */
export function resumeObservations(d: ObsDraft, v: VitalsInput): ObsDraft {
  const commands: Cmd[] = [];
  const fresh = prepareObservations(d.patientId, d.encounterId, v).commands;
  for (let i = 0; i < fresh.length; i += 3) {
    const { code, value } = fresh[i].inputs;
    const was = d.commands.findIndex((c) => c.inputs.code === code && c.inputs.value === value);
    commands.push(...(was < 0 ? fresh.slice(i, i + 3) : d.commands.slice(was, was + 3)));
  }
  const done = new Set(d.commands.slice(0, d.next));
  return { ...d, commands: [...commands.filter((c) => done.has(c)), ...commands.filter((c) => !done.has(c))], next: commands.filter((c) => done.has(c)).length };
}

/**
 * Sends the remaining commands of a draft: POST clinical/patients/{p}/encounters/{e}/commands {commandId, expectedRevision, operation, inputs}
 * (LongitudinalHttpHandler; observation.write). The revision is read fresh from the encounter summary. Stops at the first refusal.
 * A command whose answer was lost goes again on the revision it was first sent on (`sentOn`): the service knows a repeat only when it is the
 * same. A conflict then proves it was never recorded, so it goes on the revision of now.
 */
export async function sendObservations(draft: ObsDraft): Promise<void> {
  let rev = (await summary(draft.patientId, draft.encounterId)).revision;
  while (draft.next < draft.commands.length) {
    const c = draft.commands[draft.next];
    const send = async (on: number) => {
      try {
        const r = await mx.command<{ revision: number }>('clinical', 'POST', `${enc(draft.patientId, draft.encounterId)}/commands`,
          { commandId: c.commandId, expectedRevision: on, operation: c.operation, inputs: c.inputs }, c.commandId);
        c.sentOn = undefined;
        return r.revision;
      } catch (e) { c.sentOn = maybeRecorded(e) ? on : undefined; throw e; }
    };
    if (c.sentOn === undefined || c.sentOn === rev) rev = await send(rev);
    else {
      try { rev = Math.max(rev, await send(c.sentOn)); } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 409) throw e;
        rev = await send(rev);
      }
    }
    draft.next++;
  }
}

// ---------------------------------------------------------------- allergies (M07)

export interface AllergyEntry { status?: string; criticality?: string | null; substance?: { code?: string; display?: string; text?: string } | null }
export interface Allergies { assessmentState: string; entries: AllergyEntry[] }
export async function getAllergies(patientId: string): Promise<Allergies> {
  const r = await mx.get<Allergies>('clinical', `clinical/patients/${seg(patientId)}/allergies`);
  return { assessmentState: r.assessmentState, entries: Array.isArray(r.entries) ? r.entries : [] };
}
export const allergyName = (e: AllergyEntry) => e.substance?.display || e.substance?.text || e.substance?.code || '?';

// ---------------------------------------------------------------- nursing (M10): care plans, tasks, handovers

export interface CarePlanRow { planId: string; status: string; latestRevision: number; approvedRevision: number | null; version: number; createdAt: string }
/** GET clinical/nursing/encounters/{id}/care-plans (nursing_plan:read). */
export const getCarePlans = (encounterId: string) =>
  mx.get<{ carePlans: CarePlanRow[] }>('clinical', `clinical/nursing/encounters/${seg(encounterId)}/care-plans`).then((r) => r.carePlans ?? []);


export interface NursingTask {
  taskId: string; encounterId: string | null; patientId: string | null; categoryDisplay: string | null; description: string; priority: string;
  dueAt: string; status: string; overdue?: boolean; version: number; instructions?: string | null; critical?: boolean;
}
/** GET clinical/nursing/my-tasks (nursing_task:read): open tasks assigned to me. */
export const getMyTasks = () => mx.get<{ tasks: NursingTask[] }>('clinical', 'clinical/nursing/my-tasks').then((r) => r.tasks ?? []);
/** POST clinical/nursing/tasks/{id}/perform {commandId, expectedVersion, note?} (nursing_task:perform). */
export async function performTask(t: NursingTask, note?: string, commandId = idempotencyKey()): Promise<void> {
  await mx.command('clinical', 'POST', `clinical/nursing/tasks/${seg(t.taskId)}/perform`, { commandId, expectedVersion: t.version, ...(note?.trim() ? { note: note.trim() } : {}) }, commandId);
}
/** POST clinical/nursing/tasks/{id}/not-done {commandId, expectedVersion, reasonCode, note?} (nursing_task:perform). */
export async function taskNotDone(t: NursingTask, reasonCode: string, note?: string, commandId = idempotencyKey()): Promise<void> {
  await mx.command('clinical', 'POST', `clinical/nursing/tasks/${seg(t.taskId)}/not-done`, { commandId, expectedVersion: t.version, reasonCode, ...(note?.trim() ? { note: note.trim() } : {}) }, commandId);
}

/** Same administrative reason lists as the web (apps/web/lib/nursing/reason-codes.ts). */
export const NURSING_REASONS = {
  task: [
    { code: 'PATIENT_DECLINED', en: 'Patient declined', fr: 'Refus du patient' },
    { code: 'PATIENT_OFF_WARD', en: 'Patient off the ward', fr: 'Patient hors du service' },
    { code: 'ORDER_CHANGED', en: 'Order or plan changed', fr: 'Prescription ou plan modifié' },
    { code: 'RESOURCE_UNAVAILABLE', en: 'Equipment or supplies unavailable', fr: 'Matériel ou fournitures indisponibles' },
    { code: 'DUPLICATE_TASK', en: 'Duplicate task', fr: 'Tâche en double' },
    { code: 'ENTERED_IN_ERROR', en: 'Entered in error', fr: 'Saisie erronée' },
  ],
  handover: [
    { code: 'HANDOVER_INCOMPLETE', en: 'Handover incomplete', fr: 'Transmission incomplète' },
    { code: 'WRONG_RECIPIENT', en: 'Wrong receiving nurse', fr: 'Mauvais infirmier destinataire' },
    { code: 'HANDOVER_SUPERSEDED', en: 'Replaced by a newer handover', fr: 'Remplacée par une transmission plus récente' },
    { code: 'ENTERED_IN_ERROR', en: 'Entered in error', fr: 'Saisie erronée' },
  ],
} as const;

export interface Handover {
  id: string; patientId: string; encounterId: string; status: string; submittedAt: string | null; decidedAt: string | null;
  situation: string; background: string; assessment: string; recommendation: string;
}
type MxHandover = { handoverId: string; encounterId: string; patientId: string; situation: string; background: string; assessment: string; recommendation: string; status: string; submittedAt: string | null; decidedAt: string | null };

/** GET clinical/nursing/my-handovers (nursing_handover:read): handovers addressed to me that wait for my decision. */
export async function getHandovers(): Promise<Handover[]> {
  const { handovers } = await mx.get<{ handovers: MxHandover[] }>('clinical', 'clinical/nursing/my-handovers');
  return (handovers ?? []).map((h) => ({ id: h.handoverId, patientId: h.patientId, encounterId: h.encounterId, status: h.status, submittedAt: h.submittedAt, decidedAt: h.decidedAt, situation: h.situation, background: h.background, assessment: h.assessment, recommendation: h.recommendation }));
}
/** POST clinical/nursing/handovers/{id}/acknowledge {commandId} (nursing_handover:acknowledge). */
export async function acknowledgeHandover(id: string, commandId = idempotencyKey()): Promise<void> {
  await mx.command('clinical', 'POST', `clinical/nursing/handovers/${seg(id)}/acknowledge`, { commandId }, commandId);
}
/** POST clinical/nursing/handovers/{id}/reject {commandId, reasonCode} (nursing_handover:acknowledge; designated receiver only). */
export async function rejectHandover(id: string, reasonCode: string, commandId = idempotencyKey()): Promise<void> {
  await mx.command('clinical', 'POST', `clinical/nursing/handovers/${seg(id)}/reject`, { commandId, reasonCode }, commandId);
}
export interface Sbar { situation: string; background: string; assessment: string; recommendation: string }
/**
 * POST clinical/nursing/encounters/{id}/handovers {commandId, patientId, receiverId, situation, background, assessment, recommendation,
 * outstandingTaskIds?, dueDoseIds?} (nursing_handover:submit; receiver must be on shift — the server checks).
 */
export async function submitHandover(encounterId: string, patientId: string, receiverId: string, s: Sbar, carry: { taskIds?: string[]; doseIds?: string[] } = {}, commandId = idempotencyKey()): Promise<{ handoverId: string; status: string }> {
  return mx.command('clinical', 'POST', `clinical/nursing/encounters/${seg(encounterId)}/handovers`, {
    commandId, patientId, receiverId: receiverId.toLowerCase(), situation: s.situation.trim(), background: s.background.trim(), assessment: s.assessment.trim(), recommendation: s.recommendation.trim(),
    ...(carry.taskIds?.length ? { outstandingTaskIds: carry.taskIds } : {}), ...(carry.doseIds?.length ? { dueDoseIds: carry.doseIds } : {}),
  }, commandId);
}

/** Receiving-nurse picker, the same source as the web StaffSelect: GET hr/staff-directory -> {items} (entries with a userRef can be picked). */
export interface StaffEntry { id: string; userRef: string | null; displayName: string; role: string; department: string; /** The employment has ended: never offered as a receiver. */ left?: boolean }
export const getStaffDirectory = () => mx.get<{ items: StaffEntry[] }>('hr', 'hr/staff-directory').then((r) => (r.items ?? []).filter((e) => e.userRef && e.left !== true));

// ---------------------------------------------------------------- inpatient view (composed)

export type Part<T> = { ok: true; data: T } | { ok: false; error: unknown };
const part = <T,>(p: Promise<T>): Promise<Part<T>> => p.then((data) => ({ ok: true as const, data }), (error) => ({ ok: false as const, error }));

export interface InpatientRecord {
  encounterId: string; patientId: string;
  mar: Part<Mar>; vitals: Part<Obs[]>; allergies: Part<Allergies>; carePlans: Part<CarePlanRow[]>;
}
/** Each part is read on its own: a refused or failed part is shown as such, the others still load. */
export async function getInpatient(encounterId: string, patientId: string): Promise<InpatientRecord> {
  const [mar, vitals, allergies, carePlans] = await Promise.all([
    part(getMar(patientId)), part(latestVitals(patientId, encounterId)), part(getAllergies(patientId)), part(getCarePlans(encounterId)),
  ]);
  return { encounterId, patientId, mar, vitals, allergies, carePlans };
}
