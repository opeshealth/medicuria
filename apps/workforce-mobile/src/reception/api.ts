/**
 * Reception booking for an existing patient, the same chain as the web (apps/web/components/registry/IdentityProofIssue.tsx):
 *  1. M01 exact patient lookup: POST /clinical/patients/search {legalName, dateOfBirth?} -> {items:[{patientId, identityStatus, revision}]}.
 *  2. M01 signed identity proof: POST /clinical/patients/{id}/identity-proofs {commandId, purpose:'BOOK', evidenceKind:'DEMOGRAPHICS',
 *     legalName, dateOfBirth} -> {proofId, token, assurance}. The service decides the match, the assurance and the second-person rule.
 *  3. M02 redeem: POST /scheduling/patient-proofs {token} -> {proofId, patientRef}.
 *  4. M02 book: POST /scheduling/appointments {patientRef, proofId, slotId} (Idempotency-Key) -> {id, status:'REQUESTED', version}.
 * Free slots and moving an appointment reuse src/clinic/api.ts.
 */
import { idempotencyKey, mx } from '../medicuria/gateway';
import { searchPatient, type PatientMatch } from '../triage/triageFlow';

export type { PatientMatch };
export const findPatient = (legalName: string, dateOfBirth: string) => searchPatient(legalName, dateOfBirth);

/** GET /scheduling/resources?limit=100: raw rows (snake_case); only ACTIVE resources take bookings. */
export interface ResourceRow { id: string; resource_code: string; resource_type: string; status: string; name_en?: string | null; name_fr?: string | null }
export async function activeResources(): Promise<ResourceRow[]> {
  const rows = await mx.get<ResourceRow[]>('scheduling', 'scheduling/resources', { limit: 100 });
  return (Array.isArray(rows) ? rows : []).filter((r) => r.status === 'ACTIVE');
}

export interface IssuedProof { proofId: string; token: string; assurance: 'VERIFIED' | 'PROVISIONAL' }
export function issueBookingProof(patientId: string, legalName: string, dateOfBirth: string, commandId: string = idempotencyKey()) {
  return mx.command<IssuedProof>('clinical', 'POST', `clinical/patients/${encodeURIComponent(patientId)}/identity-proofs`,
    { commandId, purpose: 'BOOK', evidenceKind: 'DEMOGRAPHICS', legalName: legalName.trim(), dateOfBirth }, commandId);
}
export function redeemProof(token: string, key: string = idempotencyKey()) {
  return mx.command<{ proofId: string; patientRef: string; assurance: string; validUntil: string }>('scheduling', 'POST', 'scheduling/patient-proofs', { token }, key);
}
export function bookSlot(patientRef: string, proofId: string, slotId: string, key: string = idempotencyKey()) {
  return mx.command<{ id: string; status: string; version: number }>('scheduling', 'POST', 'scheduling/appointments', { patientRef, proofId, slotId }, key);
}
