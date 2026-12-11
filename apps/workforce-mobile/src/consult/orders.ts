/**
 * Doctor orders from the phone: laboratory, imaging and prescribing, sent to the same Medicuria services the web consultation uses
 * (apps/web/components/consultation/ConsultationDrawers.tsx). Nothing clinical is decided here: catalogues come from the hospital's
 * governed lists and every safety check (allergy, dose rule, interaction, screening) is the service's. A refusal is shown, never bypassed.
 *
 * Paths go through the mobile gateway: mx(service, rest) -> <service>/api/v1/<rest>.
 */
import { ApiError } from '../api/client';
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
}
/** POST /imaging/requests {commandId, patientId, encounterId, procedureSystem, procedureCode, procedureDisplay, modalityCode, priority, indication, contrastRequired, screeningOutcome, screeningAnswers} -> {requestId}. */
export async function orderImaging(scope: ConsultScope, o: ImagingOrder, commandId = idempotencyKey()): Promise<{ requestId: string; accessionNumber?: string }> {
  const body = {
    commandId, patientId: scope.patientId, encounterId: scope.encounterId, procedureSystem: 'LOCAL', procedureCode: o.exam.refCode,
    procedureDisplay: o.display.slice(0, 200), modalityCode: o.exam.modalityCode, priority: o.priority, indication: o.indication.trim(),
    contrastRequired: o.contrastRequired, screeningOutcome: o.screeningOutcome, screeningAnswers: o.screeningAnswers,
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
export const allergyName = (e: AllergyEntry) => e.substance?.display || e.substance?.text || e.substance?.code || '?';
/** The medication service refuses authorisation while the allergy assessment is NOT_ASSESSED (safety_inputs_incomplete). */
export const allergiesReviewed = (s: AllergySummary | null) => !!s && s.assessmentState !== 'NOT_ASSESSED';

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

export interface Coding { system: string; code: string }
export interface Quantity { value: string; unitSystem: string; unitCode: string }
export interface MedicationOrderInput {
  entry: FormularyEntry; priority: 'routine' | 'urgent' | 'asap' | 'stat'; dose: Quantity; route: Coding; frequency: Coding; asNeeded: boolean;
  duration?: Quantity; dispenseQuantity: Quantity; indicationText?: string;
}
export type SendOutcome = { sent: true; orderId: string } | { sent: false; orderId: string; reason: string };
export const INTERACTION_ACK = 'SCREENING_NOT_CONFIGURED';

/**
 * Prescribe as one action, the same as the web (send-to-pharmacy.mjs): POST /medication/orders (draft), then authorise it with
 * POST /medication/orders/{id}/authorize {commandId, ifVersion, basisRevision, interactionAcknowledgement?}. The service runs the allergy,
 * dose-rule and interaction checks inside authorize; a refusal leaves the draft and its code is returned for display.
 */
export async function prescribeMedication(scope: ConsultScope, o: MedicationOrderInput, commandId = idempotencyKey()): Promise<SendOutcome> {
  const body = {
    commandId, patientId: scope.patientId, encounterId: scope.encounterId, formularyEntryId: o.entry.id, formularyVersion: o.entry.versionNo,
    priority: o.priority, dose: o.dose, route: o.route, frequency: o.frequency, asNeeded: o.asNeeded,
    ...(o.duration ? { duration: o.duration } : {}), dispenseQuantity: o.dispenseQuantity,
    ...(o.indicationText?.trim() ? { indicationText: o.indicationText.trim().slice(0, 390) } : {}),
  };
  const draft = await mx.command<{ orderId: string }>('clinical', 'POST', 'medication/orders', body, commandId);
  const orderId = draft.orderId;
  const detail = await mx.get<{ status?: string; version?: number; currentRevision?: number }>('clinical', `medication/orders/${seg(orderId)}`);
  if (detail.status === 'AUTHORIZED') return { sent: true, orderId };
  if (!Number.isInteger(detail.version) || !Number.isInteger(detail.currentRevision)) return { sent: false, orderId, reason: 'unavailable' };
  let screen: { blocked?: boolean; overrideRequired?: boolean; acknowledgementRequired?: boolean };
  try {
    screen = await mx.get('clinical', `medication/orders/${seg(orderId)}/interaction-screen`);
  } catch (e) {
    return { sent: false, orderId, reason: e instanceof ApiError && e.status === 403 ? 'not_permitted' : codeOf(e) };
  }
  if (screen.blocked) return { sent: false, orderId, reason: 'interaction_blocked' };
  if (screen.overrideRequired) return { sent: false, orderId, reason: 'interaction_override' };
  const authKey = idempotencyKey();
  try {
    await mx.command('clinical', 'POST', `medication/orders/${seg(orderId)}/authorize`, {
      commandId: authKey, ifVersion: detail.version, basisRevision: detail.currentRevision,
      ...(screen.acknowledgementRequired ? { interactionAcknowledgement: INTERACTION_ACK } : {}),
    }, authKey);
    return { sent: true, orderId };
  } catch (e) {
    return { sent: false, orderId, reason: e instanceof ApiError && e.status === 403 ? 'not_permitted' : codeOf(e) };
  }
}

/** The service's refusal code ({status, code}) from an ApiError, else 'unavailable'. */
export function codeOf(e: unknown): string {
  if (e instanceof ApiError && e.data && typeof e.data === 'object') {
    const c = (e.data as { code?: unknown }).code;
    if (typeof c === 'string') return c;
  }
  return 'unavailable';
}
