/**
 * M07 allergy commands on the phone (clinical-core org.medicuria.allergy.AllergyHttpHandler / AllergyJdbc). Every rule (terminology
 * bindings, reason codes, maker-checker, list version) is the service's; the phone sends one command and shows any refusal.
 *   POST  clinical/patients/{id}/allergies                 allergy:record   {commandId,type,verificationStatus,substance,sourceType,...}
 *   PATCH clinical/allergies/{allergyId}  If-Match "<v>"   allergy:correct  same entry body, reasonCode required
 *   POST  clinical/patients/{id}/allergy-assessments       allergy:assess   {commandId,kind,sourceType,reasonCode?}
 *   GET   clinical/patients/{id}/allergy-reconciliations   allergy:read
 *   POST  clinical/patients/{id}/allergy-reconciliations   allergy:reconcile {commandId,contextType,declaredState,sourceType,lines}
 *   POST  clinical/allergy-reconciliations/{id}/decision   allergy:reconcile:check (CONFIRM|REJECT, never the maker) / allergy:reconcile (CANCEL, maker)
 */
import { api } from '../api/client';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

/** One current entry as the summary returns it (AllergyJdbc.itemMap). */
export interface AllergyEntry {
  allergyId: string; version: number; type: string; category: string | null; criticality: string | null; verificationStatus: string; clinicalStatus: string | null;
  substance: { system?: string | null; code?: string | null; version?: string | null; display?: string | null; text?: string | null };
  reactions: { system: string; code: string; display?: string | null; severity?: string | null }[];
  onsetOn: string | null; sourceType: string; sourceRef: string | null; reasonCode: string | null;
}
export interface AllergySummary { patientId: string; assessmentState: string; listVersion: number; entries: AllergyEntry[]; openReconciliationId: string | null }
export async function allergySummary(patientId: string): Promise<AllergySummary> {
  const r = await mx.get<AllergySummary>('clinical', `clinical/patients/${seg(patientId)}/allergies`);
  return { ...r, entries: r.entries ?? [] };
}
export const allergyName = (e: AllergyEntry) => e.substance?.display || e.substance?.text || e.substance?.code || '?';
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));
export const TYPES = ['allergy', 'intolerance'] as const;
export const CATEGORIES = ['medication', 'food', 'environment', 'biologic'] as const;
export const CRITICALITY = ['low', 'high', 'unable-to-assess'] as const;
export const NEW_VERIFICATION = ['unconfirmed', 'presumed', 'confirmed'] as const;
export const CORRECT_VERIFICATION = ['unconfirmed', 'presumed', 'confirmed', 'refuted', 'entered-in-error'] as const;
export const CLINICAL = ['active', 'inactive', 'resolved'] as const;
export const SOURCES = ['PATIENT', 'CAREGIVER', 'CLINICIAN', 'EXTERNAL_RECORD', 'TRANSFER_DOCUMENT'] as const;
/** Reason codes the phone offers; each matches the service pattern ^[A-Z][A-Z0-9_]{2,63}$. */
export const REASONS = ['CLINICAL_REVIEW', 'PATIENT_REPORT', 'TEST_RESULT', 'ENTERED_IN_ERROR', 'DUPLICATE'] as const;
export const DISPOSITIONS = ['CONFIRM_CURRENT', 'RESOLVE', 'REFUTE', 'ENTER_IN_ERROR'] as const;
export const CONTEXTS = ['ADMISSION', 'TRANSFER', 'DISCHARGE'] as const;
export const DECLARED = ['HAS_ALLERGIES', 'NO_KNOWN_ALLERGIES', 'UNKNOWN'] as const;

export interface EntryInput {
  type: string; category?: string; criticality?: string; verificationStatus: string; clinicalStatus?: string | null;
  substanceText: string; sourceType: string; reasonCode?: string;
}
export interface CommandResult { allergyId: string; version: number; listVersion: number; assessmentState: string; replay: boolean }

function entryBody(e: EntryInput, correcting: boolean, prior?: AllergyEntry) {
  // A coded substance keeps its code when corrected; new entries from the phone are free text (the hospital's terminology binding decides).
  const sub = prior?.substance?.system ? clean(prior.substance) : { text: e.substanceText.trim().slice(0, 200) };
  const erroneous = e.verificationStatus === 'entered-in-error';
  return {
    type: e.type, verificationStatus: e.verificationStatus, substance: sub, sourceType: e.sourceType,
    ...(e.category ? { category: e.category } : {}), ...(e.criticality ? { criticality: e.criticality } : {}),
    ...(correcting ? { clinicalStatus: erroneous ? null : (e.clinicalStatus ?? 'active') } : {}),
    ...(e.reasonCode ? { reasonCode: e.reasonCode } : {}),
    // A correction keeps what the phone does not edit (coded reactions, onset, source reference) so nothing is silently dropped.
    ...(prior?.reactions?.length ? { reactions: prior.reactions.map((r) => clean(r)) } : {}),
    ...(prior?.onsetOn ? { onsetOn: prior.onsetOn } : {}), ...(prior?.sourceRef ? { sourceRef: prior.sourceRef } : {}),
  };
}

export function recordAllergy(patientId: string, e: EntryInput, commandId = idempotencyKey()): Promise<CommandResult> {
  return mx.command('clinical', 'POST', `clinical/patients/${seg(patientId)}/allergies`, { commandId, ...entryBody(e, false) }, commandId);
}

/** Correction is versioned: If-Match carries the entry version the person saw; a stale version is refused (409). */
export function correctAllergy(prior: AllergyEntry, e: EntryInput, commandId = idempotencyKey()): Promise<CommandResult> {
  if (!Number.isInteger(prior.version)) return Promise.reject(new Error('version'));
  return api.send<CommandResult>('PATCH', `/clinical/clinical/allergies/${seg(prior.allergyId)}`, { commandId, ...entryBody(e, true, prior) },
    { 'Idempotency-Key': commandId, 'If-Match': `"${prior.version}"` });
}

export function assessAllergies(patientId: string, kind: 'NO_KNOWN_ALLERGIES' | 'UNKNOWN', sourceType: string, reasonCode?: string, commandId = idempotencyKey()) {
  return mx.command<{ assessmentId: string; assessmentState: string }>('clinical', 'POST', `clinical/patients/${seg(patientId)}/allergy-assessments`,
    { commandId, kind, sourceType, ...(reasonCode ? { reasonCode } : {}) }, commandId);
}

export interface ReconLine { lineNo: number; allergyId: string | null; observedVersion: number | null; disposition: string; reasonCode: string | null }
export interface Reconciliation {
  reconciliationId: string; contextType: string; declaredState: string; status: string; preparedBy: string; preparedAt: string;
  decidedBy: string | null; decidedAt: string | null; lines: ReconLine[];
}
export async function reconciliations(patientId: string): Promise<Reconciliation[]> {
  return (await mx.get<{ reconciliations?: Reconciliation[] }>('clinical', `clinical/patients/${seg(patientId)}/allergy-reconciliations`)).reconciliations ?? [];
}
export function prepareReconciliation(patientId: string, contextType: string, declaredState: string, sourceType: string,
  lines: { allergyId: string; observedVersion: number; disposition: string; reasonCode?: string }[], commandId = idempotencyKey()) {
  return mx.command<{ reconciliationId: string; status: string; advisories: string[] }>('clinical', 'POST', `clinical/patients/${seg(patientId)}/allergy-reconciliations`, {
    commandId, contextType, declaredState, sourceType,
    lines: lines.map((l) => ({ disposition: l.disposition, allergyId: l.allergyId, observedVersion: l.observedVersion, ...(l.reasonCode ? { reasonCode: l.reasonCode } : {}) })),
  }, commandId);
}
export function decideReconciliation(reconciliationId: string, decision: 'CONFIRM' | 'REJECT' | 'CANCEL', reasonCode?: string, commandId = idempotencyKey()) {
  return mx.command<{ status: string }>('clinical', 'POST', `clinical/allergy-reconciliations/${seg(reconciliationId)}/decision`,
    { commandId, decision, ...(reasonCode ? { reasonCode } : {}) }, commandId);
}
