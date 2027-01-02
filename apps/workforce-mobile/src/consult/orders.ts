/**
 * Doctor orders from the phone: laboratory, imaging and prescribing, sent to the same Medicuria services the web consultation uses
 * (apps/web/components/consultation/ConsultationDrawers.tsx). Nothing clinical is decided here: catalogues come from the hospital's
 * governed lists and every safety check (allergy, dose rule, interaction, screening) is the service's. A refusal is shown, never bypassed.
 *
 * Paths go through the mobile gateway: mx(service, rest) -> <service>/api/v1/<rest>.
 */
import { ApiError } from '../api/client';
import { serviceCode as codeOf, unclearNumber } from '../drawn/wire/util';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';
import { mxFindEntry } from '../staff/api';

/** The patient and encounter of a consultation-queue entry; orders need both (lab, imaging and medication all require encounterId). */
export interface ConsultScope { patientId: string; encounterId: string }

export async function consultScope(entryId: string): Promise<ConsultScope> {
  const row = await mxFindEntry(entryId);
  if (!row.encounterId) throw new ApiError(409, 'no_encounter', { code: 'no_encounter' });
  return { patientId: row.patientId.toLowerCase(), encounterId: row.encounterId.toLowerCase() };
}

export const PRIORITIES = ['ROUTINE', 'URGENT', 'ASAP', 'STAT'] as const;
export type Priority = (typeof PRIORITIES)[number];

// ---------------------------------------------------------------- laboratory (clinical-core LabHttpHandler)

/** One ACTIVE test of the governed TEST configuration (M11): GET /clinical/lab/config/TEST -> {versions}. */
export interface LabCatalogTest { testCode: string; display?: string | null; specimenTypeCode?: string | null; status?: string; requiredAnalytes?: string[] | null }

export async function labCatalogue(): Promise<LabCatalogTest[]> {
  const r = await mx.get<{ versions?: LabCatalogTest[] }>('clinical', 'clinical/lab/config/TEST');
  return (r.versions ?? []).filter((v) => v.status === 'ACTIVE' && Array.isArray(v.requiredAnalytes) && v.requiredAnalytes.length > 0);
}

/** POST /clinical/lab/orders {commandId, patientId, encounterId, priority, tests[], indication?, collectionConstraints?} -> 201 {id, replay}. */
export async function orderLabTests(scope: ConsultScope, tests: string[], priority: Priority, indication?: string, collectionConstraints?: string, commandId = idempotencyKey()): Promise<{ id: string }> {
  const body = {
    commandId, patientId: scope.patientId, encounterId: scope.encounterId, priority, tests,
    ...(indication?.trim() ? { indication: indication.trim().slice(0, 500) } : {}),
    ...(collectionConstraints?.trim() ? { collectionConstraints: collectionConstraints.trim() } : {}),
  };
  return mx.command<{ id: string }>('clinical', 'POST', 'clinical/lab/orders', body, commandId);
}

// ---------------------------------------------------------------- imaging (clinical-core ImagingHttpHandler, offered list from M30 content)

export interface OfferedExam { refCode: string; examEn: string; examFr: string | null; modality: string; modalityCode: string }
export async function offeredImaging(): Promise<OfferedExam[]> {
  return (await mx.get<{ items?: OfferedExam[] }>('content', 'content/stock-list/imaging/offered')).items ?? [];
}

export interface ScreeningProtocol { configKey: string; status?: string; content?: Record<string, unknown> }
export async function screeningProtocols(): Promise<ScreeningProtocol[]> {
  const r = await mx.get<{ items?: ScreeningProtocol[] }>('clinical', 'imaging/config/screening-protocols');
  return (r.items ?? []).filter((p) => !p.status || p.status === 'ACTIVE');
}

export const SCREEN_OUTCOMES = ['CLEARED', 'NOT_CLEARED', 'UNKNOWN', 'REFERRED_TO_REVIEWER'] as const;
export type ScreenOutcome = (typeof SCREEN_OUTCOMES)[number];

/** Same reading as apps/web/lib/imaging/screening.ts protocolQuestions. */
export function protocolQuestions(content: Record<string, unknown> | undefined, lang: 'en' | 'fr'): { code: string; label: string }[] {
  const label = (v: unknown, fallback: string) => {
    if (typeof v === 'string' && v.trim()) return v;
    if (v && typeof v === 'object') { const o = v as Record<string, unknown>; for (const k of [lang, 'en', 'label', 'text', 'question']) if (typeof o[k] === 'string' && o[k]) return o[k] as string; }
    return fallback.replaceAll('_', ' ');
  };
  const list = content?.questions;
  if (Array.isArray(list)) {
    return list.map((q, i) => {
      const code = typeof q === 'string' ? q : q && typeof q === 'object' && typeof (q as Record<string, unknown>).code === 'string' ? (q as Record<string, string>).code : `Q${i + 1}`;
      return { code, label: label(q, code) };
    });
  }
  return Object.entries(content ?? {}).map(([code, v]) => ({ code, label: label(v, code) }));
}

export interface ImagingOrder {
  exam: OfferedExam; display: string; priority: Priority; indication: string; contrastRequired: boolean;
  screeningOutcome: ScreenOutcome; screeningAnswers: Record<string, string>;
  /** Only after the service asked (screening_reason_required): why the examination goes ahead although the patient is or may be pregnant. */
  confirmReason?: string;
}
/** POST /imaging/requests {commandId, patientId, encounterId, procedureSystem, procedureCode, procedureDisplay, modalityCode, priority, indication, contrastRequired, screeningOutcome, screeningAnswers} -> {requestId}. */
export async function orderImaging(scope: ConsultScope, o: ImagingOrder, commandId = idempotencyKey()): Promise<{ requestId: string; accessionNumber?: string }> {
  const body = {
    commandId, patientId: scope.patientId, encounterId: scope.encounterId, procedureSystem: 'LOCAL', procedureCode: o.exam.refCode,
    procedureDisplay: o.display.slice(0, 200), modalityCode: o.exam.modalityCode, priority: o.priority, indication: o.indication.trim(),
    contrastRequired: o.contrastRequired, screeningOutcome: o.screeningOutcome, screeningAnswers: o.screeningAnswers,
    ...(o.confirmReason?.trim() ? { screeningConfirmReason: o.confirmReason.trim() } : {}),
  };
  const r = await mx.command<{ requestId: string }>('clinical', 'POST', 'imaging/requests', body, commandId);
  // The accession number is the service's: read back, never made up here.
  const d = await mx.get<{ accessionNumber?: string }>('clinical', `imaging/requests/${seg(r.requestId)}`).catch(() => null);
  return { requestId: r.requestId, accessionNumber: d?.accessionNumber };
}

// ---------------------------------------------------------------- allergies (clinical-core AllergyHttpHandler)

export interface AllergyEntry {
  allergyId: string; type?: string | null; category?: string | null; criticality?: string | null; clinicalStatus?: string | null; verificationStatus?: string | null;
  substance?: { display?: string | null; text?: string | null; code?: string | null } | null;
  reactions?: { display?: string | null; severity?: string | null }[];
}
/** assessmentState: NOT_ASSESSED (never recorded, not "none"), NO_KNOWN_ALLERGIES, UNKNOWN, HAS_ALLERGIES. */
export interface AllergySummary { patientId: string; assessmentState: string; listVersion: number; entries: AllergyEntry[] }

/** GET /clinical/patients/{id}/allergies (allergy:read). */
export async function allergies(patientId: string): Promise<AllergySummary> {
  const r = await mx.get<AllergySummary>('clinical', `clinical/patients/${seg(patientId)}/allergies`);
  return { ...r, entries: Array.isArray(r.entries) ? r.entries : [] };
}
const OVER = ['inactive', 'resolved', 'refuted', 'entered-in-error'];
/** Entries that still count. The service writes its states in small letters; a state that is not recorded counts as live. */
export const liveAllergies = (entries: AllergyEntry[]) =>
  entries.filter((e) => ![e.clinicalStatus, e.verificationStatus].some((s) => OVER.includes((s ?? '').toLowerCase().replace(/_/g, '-'))));
export const allergyName = (e: AllergyEntry) => e.substance?.display || e.substance?.text || e.substance?.code || '?';
/**
 * What the prescriber reads before signing (medication service, medication:read). `allergyListDigest` names exactly the list shown: it is sent back only
 * after the prescriber's tick. An empty list means "none" only when allergyStatus is NO_KNOWN_ALLERGIES. statusMustBeRecorded: a tick is not enough here.
 */
export interface AllergyCheck {
  allergies: { allergyId: string; substance: string | null; coded?: boolean }[]; confirmationRequired: boolean; allergyListDigest: string | null;
  allergyStatus?: string; statusMustBeRecorded?: boolean;
}
export async function allergyCheck(patientId: string): Promise<AllergyCheck> {
  const r = await mx.get<AllergyCheck>('clinical', `medication/patients/${seg(patientId)}/allergy-check`);
  if (!r || !Array.isArray(r.allergies)) throw new Error('invalid_response');
  return r;
}
/** Allergies recorded, or nobody ever asked: the prescriber ticks. Nothing is asked when "no known allergies" is recorded. */
export const allergyTickAsked = (c: AllergyCheck) => c.allergies.length > 0 || (!!c.allergyStatus && c.allergyStatus !== 'NO_KNOWN_ALLERGIES');
export const allergiesReady = (c: AllergyCheck | null, ticked: boolean) =>
  !!c && (!allergyTickAsked(c) || (!c.statusMustBeRecorded && (ticked || !c.confirmationRequired)));

// ---------------------------------------------------------------- formulary and terminology (clinical-content-core, m30:formulary_read)

export interface FormularyEntry { id: string; entryKey?: string; versionNo: number; productCode?: string; productDisplayEn?: string | null; productDisplayFr?: string | null; formulation?: string | null; route?: string | null }
/** GET /content/formulary?status=APPROVED&q= -> {items,total}. */
export async function searchApprovedFormulary(q: string): Promise<FormularyEntry[]> {
  return (await mx.get<{ items?: FormularyEntry[] }>('content', 'content/formulary', { status: 'APPROVED', size: 50, q: q.trim() || undefined })).items ?? [];
}
export const entryName = (e: FormularyEntry, lang: 'en' | 'fr') =>
  [(lang === 'fr' ? e.productDisplayFr : null) || e.productDisplayEn || e.productCode || e.entryKey, e.formulation].filter(Boolean).join(' · ');

export interface CodeSystem { id: string; systemUri: string; name: string; effectiveVersion: { id: string } | null }
export interface Concept { code: string; displayEn: string; displayFr: string | null }
export async function codeSystems(): Promise<CodeSystem[]> {
  return ((await mx.get<{ items?: CodeSystem[] }>('content', 'content/code-systems', { size: 100 })).items ?? []).filter((s) => s.effectiveVersion);
}
export async function concepts(systemId: string): Promise<Concept[]> {
  return (await mx.get<{ items?: Concept[] }>('content', 'content/concepts', { size: 100, systemId })).items ?? [];
}

// ---------------------------------------------------------------- medication orders (clinical-core MedicationHttpHandler)

/** A typed quantity as the service takes it: "2,5" and "2.5" are the same number. Null when it is not one. */
export const decimal = (typed: string): string | null => { if (unclearNumber(typed)) return null; const v = typed.trim().replace(',', '.'); return /^[0-9]{1,6}([.][0-9]{1,4})?$/.test(v) ? v : null; };
export interface Coding { system: string; code: string }
export interface Quantity { value: string; unitSystem: string; unitCode: string }
export interface MedicationOrderInput {
  entry: FormularyEntry; priority: 'routine' | 'urgent' | 'asap' | 'stat'; dose: Quantity; route: Coding; frequency: Coding; asNeeded: boolean;
  duration?: Quantity; dispenseQuantity: Quantity; indicationText?: string;
}
/** `unknown`: with reason inputs_unknown, the missing safety information as the service names it. */
export type SendOutcome = { sent: true; orderId: string } | { sent: false; orderId: string; reason: string; unknown?: string[]; matches?: string[]; reasons?: string[] };
/** Units a dose is measured in; the pharmacy hands over tablets, bottles or boxes, never "20 mg". Same list as the web (send-to-pharmacy.mjs). */
const MEASURED = new Set(['KG', 'G', 'MG', 'MCG', 'UG', 'NG', 'L', 'DL', 'ML', 'CL', 'UL', 'IU', '[IU]', 'MIU', 'U', 'MEQ', 'MMOL', 'MOL', '%']);
export const dispenseUnitNeeded = (doseUnit: string) => MEASURED.has(doseUnit.trim().toUpperCase());
/** What the prescriber ticked. Nothing here is ever filled in by the program. `draftId`: the order that waited only for a tick, so no second one is written. */
export interface PrescriberTicks { allergiesReadDigest?: string; interactionsChecked?: boolean; acceptedUnknown?: string[]; draftId?: string; allergyMatchReason?: string; ruleReason?: string }
/** What the prescriber's interactions tick was given for: another medicine or another route asks for it again. */
export const tickedFor = (entry: Pick<FormularyEntry, 'id' | 'versionNo'> | null, route: Coding) => (entry ? JSON.stringify([entry.id, entry.versionNo, route.system, route.code]) : '');
export const INTERACTION_ACK = 'SCREENING_NOT_CONFIGURED';

/**
 * Prescribe as one action, the same as the web (send-to-pharmacy.mjs): POST /medication/orders (draft), then authorise it with
 * POST /medication/orders/{id}/authorize {commandId, ifVersion, basisRevision, interactionAcknowledgement?, allergiesReadDigest?, acceptedUnknownInputs?}. The service runs the allergy,
 * dose-rule and interaction checks inside authorize; a refusal leaves the draft and its code is returned for display.
 */
export async function prescribeMedication(scope: ConsultScope, o: MedicationOrderInput, commandId = idempotencyKey(), ticks: PrescriberTicks = {}): Promise<SendOutcome> {
  const body = {
    commandId, patientId: scope.patientId, encounterId: scope.encounterId, formularyEntryId: o.entry.id, formularyVersion: o.entry.versionNo,
    priority: o.priority, dose: o.dose, route: o.route, frequency: o.frequency, asNeeded: o.asNeeded,
    ...(o.duration ? { duration: o.duration } : {}), dispenseQuantity: o.dispenseQuantity,
    ...(o.indicationText?.trim() ? { indicationText: o.indicationText.trim().slice(0, 390) } : {}),
  };
  const orderId = ticks.draftId ?? (await mx.command<{ orderId: string }>('clinical', 'POST', 'medication/orders', body, commandId)).orderId;
  const detail = await mx.get<{ status?: string; version?: number; currentRevision?: number; allergyMatches?: { substance: string }[]; allergyMatchReasonRequired?: boolean }>('clinical', `medication/orders/${seg(orderId)}`);
  if (detail.status === 'AUTHORIZED') return { sent: true, orderId };
  if (!Number.isInteger(detail.version) || !Number.isInteger(detail.currentRevision)) return { sent: false, orderId, reason: 'unavailable' };
  let screen: { blocked?: boolean; overrideRequired?: boolean; acknowledgementRequired?: boolean; ruleOverrideReasonCodes?: string[] };
  try {
    screen = await mx.get('clinical', `medication/orders/${seg(orderId)}/interaction-screen`);
  } catch (e) {
    return { sent: false, orderId, reason: e instanceof ApiError && e.status === 403 ? 'not_permitted' : codeOf(e) };
  }
  if (screen.blocked) return { sent: false, orderId, reason: 'interaction_blocked' };
  if (screen.overrideRequired) return { sent: false, orderId, reason: 'interaction_override' };
  // With no interaction list nothing was checked: the order waits as a draft until the prescriber ticks that they checked.
  if (screen.acknowledgementRequired && !ticks.interactionsChecked) return { sent: false, orderId, reason: 'interaction_not_acknowledged' };
  // The medicine matches a recorded allergy by name or family: the prescriber writes why they go on. Never answered on their behalf.
  const why = (ticks.allergyMatchReason ?? '').trim();
  const matches = detail.allergyMatches ?? [];
  if (matches.length && detail.allergyMatchReasonRequired && !why) return { sent: false, orderId, reason: 'allergy_match_reason_required', matches: matches.map((m) => m.substance) };
  const accepted = ticks.acceptedUnknown ?? [];
  const authKey = idempotencyKey();
  try {
    await mx.command('clinical', 'POST', `medication/orders/${seg(orderId)}/authorize`, {
      commandId: authKey, ifVersion: detail.version, basisRevision: detail.currentRevision,
      ...(screen.acknowledgementRequired ? { interactionAcknowledgement: INTERACTION_ACK } : {}),
      ...(ticks.allergiesReadDigest ? { allergiesReadDigest: ticks.allergiesReadDigest } : {}),
      ...(matches.length && why ? { allergyMatchReason: why } : {}),
      ...(accepted.length ? { acceptedUnknownInputs: accepted } : {}),
      ...(ticks.ruleReason ? { overrideReasonCode: ticks.ruleReason } : {}),
    }, authKey);
    return { sent: true, orderId };
  } catch (e) {
    const reason = e instanceof ApiError && e.status === 403 ? 'not_permitted' : codeOf(e);
    if (reason === 'safety_inputs_incomplete' || reason === 'review_required') {
      const unknown = await missingInputs(orderId, detail.version as number);
      if (unknown.some((id) => !accepted.includes(id))) return { sent: false, orderId, reason: 'inputs_unknown', unknown };
    }
    // A dose or allergy rule asks why: the doctor has the final say and picks one of the hospital's reasons. Never picked for them.
    if (reason === 'review_required' && screen.ruleOverrideReasonCodes?.length) return { sent: false, orderId, reason: 'rule_reason_needed', reasons: screen.ruleOverrideReasonCodes };
    return { sent: false, orderId, reason };
  }
}
/** Asks the service what could not be checked; empty when it does not let the prescriber go on or cannot say. */
async function missingInputs(orderId: string, version: number): Promise<string[]> {
  const key = idempotencyKey();
  try {
    const r = await mx.command<{ unknownInputs?: string[]; doctorMayProceed?: boolean }>('clinical', 'POST', `medication/orders/${seg(orderId)}/assessments`, { commandId: key, ifVersion: version }, key);
    return r.doctorMayProceed && Array.isArray(r.unknownInputs) ? r.unknownInputs : [];
  } catch { return []; }
}
const MISSING_WORDS: Record<string, [string, string]> = {
  'm07.allergy_status': ['allergies', 'allergies'], 'medication.active_orders': ['current medicines', 'médicaments en cours'],
  'medication.reconciled_history': ['medicines taken before', 'médicaments pris auparavant'], 'm09.dose_event': ['doses already given', 'doses déjà administrées'],
};
/** The missing information in words; "rule:CODE" is a safety rule that could not be decided because a value is missing. Same wording as the web. */
export function missingWords(ids: string[], fr: boolean): string {
  const plain = (s: string) => s.replace(/^m[0-9]{2}\.|^medication\./, '').replace(/[_.:-]+/g, ' ').trim().toLowerCase();
  return ids.map((id) => MISSING_WORDS[id]?.[fr ? 1 : 0] ?? (id.startsWith('rule:') ? (fr ? 'contrôle impossible : ' : 'check not possible: ') + plain(id.slice(5)) : plain(id))).join(', ');
}

export { codeOf };
