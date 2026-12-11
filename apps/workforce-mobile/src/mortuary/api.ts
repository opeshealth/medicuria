/**
 * Mortuary (M27) calls, matched to services/operations-core mortuary/MortuaryApi.java (/api/v1/operations/M27) and MortuaryModels.java,
 * and to the web screen apps/web/components/MortuaryWorkbench.tsx. No names or free text: references only. Every step re-checks
 * independently issued proofs (identity, death, authority, recipient), the on-shift receiver, and that release reviewer, authoriser and
 * witness are different people. Commands carry commandId (also sent as Idempotency-Key) and the case's expectedVersion.
 */
import { mx, seg } from '../medicuria/gateway';

const B = 'operations/M27';

export type CaseView = {
  caseId: string; decedentRef: string; originatingUnitRef: string; belongingsSealRef: string; intakeReceivingStaff: string;
  state: 'RECEIVED' | 'IDENTIFIED' | 'STORED' | 'RELEASE_REVIEWED' | 'RELEASE_AUTHORIZED' | 'RELEASED'; version: number;
  currentStorage: string | null; receivedAt: string; releasedAt: string | null;
};
export type CustodyView = {
  version: number; eventType: string; fromStorage: string | null; toStorage: string | null; actorId: string; receivingStaffId: string | null;
  evidenceRef: string | null; occurredAt: string; sealRef: string | null; conditionCode: string | null; witnessStaffId: string | null; belongingsRef: string | null;
};
export type Receiver = { staffId: string; shiftUntil: string };
export type Candidate = { decedentRef: string; currentProofs: number };
export type EvidenceOption = {
  forAction: string; proofKind: string; externalRef: string; authorityIssuer: string; validUntil: string;
  storageCode: string | null; receivingStaffId: string | null; witnessStaffId: string | null; recipientRef: string | null;
};
export type Intake = {
  decedentRef: string; intakeRef: string; deathRef: string; originatingUnitRef: string; authorizationRef: string;
  belongingsSealRef: string; receivingStaffId: string;
};
export type Action = 'IDENTIFY' | 'STORE' | 'TRANSFER' | 'REVIEW_RELEASE' | 'AUTHORIZE_RELEASE' | 'HANDOVER';
export type Change = Partial<Record<'evidenceRef' | 'storageCode' | 'receivingStaffId' | 'recipientRef' | 'authorityRef' | 'sealRef' | 'conditionCode' | 'witnessStaffId' | 'belongingsReleaseRef', string>>;

export const listCases = () => mx.get<CaseView[]>('operations', `${B}/cases`, { limit: 100 });
export const custody = (c: CaseView) => mx.get<CustodyView[]>('operations', `${B}/cases/${seg(c.caseId)}/custody`);
export const receivers = () => mx.get<Receiver[]>('operations', `${B}/custody-receivers`);
export const candidates = () => mx.get<Candidate[]>('operations', `${B}/intake-candidates`);
export const intakeEvidence = (decedentRef: string) => mx.get<EvidenceOption[]>('operations', `${B}/decedents/${seg(decedentRef)}/intake-evidence`);
export const evidenceOptions = (c: CaseView) => mx.get<EvidenceOption[]>('operations', `${B}/cases/${seg(c.caseId)}/evidence-options`);

export const receive = (i: Intake, key: string) => mx.command<CaseView>('operations', 'POST', `${B}/cases`, { ...i, commandId: key }, key);
export const act = (c: CaseView, action: Action, change: Change, key: string) => {
  const v = (k: keyof Change) => change[k]?.trim() || null;
  return mx.command<CaseView>('operations', 'POST', `${B}/cases/${seg(c.caseId)}/actions`, {
    action, expectedVersion: c.version, commandId: key,
    evidenceRef: v('evidenceRef'), storageCode: v('storageCode'), receivingStaffId: v('receivingStaffId'), recipientRef: v('recipientRef'),
    authorityRef: v('authorityRef'), sealRef: v('sealRef'), conditionCode: v('conditionCode'), witnessStaffId: v('witnessStaffId'),
    belongingsReleaseRef: v('belongingsReleaseRef'),
  }, key);
};

/** State each step starts from (mortuary/MortuaryWorkflow.java). */
export const FROM: Record<Action, CaseView['state']> = {
  IDENTIFY: 'RECEIVED', STORE: 'IDENTIFIED', TRANSFER: 'STORED', REVIEW_RELEASE: 'STORED', AUTHORIZE_RELEASE: 'RELEASE_REVIEWED', HANDOVER: 'RELEASE_AUTHORIZED',
};
/** Fields each step sends (web MortuaryWorkbench `fields`). */
export const FIELDS: Record<Action, (keyof Change)[]> = {
  IDENTIFY: ['evidenceRef'],
  STORE: ['storageCode', 'receivingStaffId', 'sealRef', 'conditionCode', 'evidenceRef'],
  TRANSFER: ['storageCode', 'receivingStaffId', 'sealRef', 'conditionCode', 'evidenceRef'],
  REVIEW_RELEASE: ['authorityRef', 'recipientRef'],
  AUTHORIZE_RELEASE: ['authorityRef', 'recipientRef'],
  HANDOVER: ['authorityRef', 'recipientRef', 'witnessStaffId', 'belongingsReleaseRef', 'evidenceRef'],
};
/** The proof kind each reference field must name, by step (web EVIDENCE_FOR). The officer picks the issued proof rather than typing it. */
export const PROOF: Record<string, { kind: string; forAction?: string }> = {
  'RECEIVE|intakeRef': { kind: 'IDENTITY_ATTESTED' }, 'RECEIVE|deathRef': { kind: 'DEATH_CONFIRMED' }, 'RECEIVE|authorizationRef': { kind: 'INTAKE_AUTHORIZED' },
  'RECEIVE|belongingsSealRef': { kind: 'BELONGINGS_SEALED' }, 'IDENTIFY|evidenceRef': { kind: 'IDENTITY_VERIFIED' }, 'STORE|evidenceRef': { kind: 'STORAGE_SAFE' },
  'TRANSFER|evidenceRef': { kind: 'CUSTODY_ACCEPTED' }, 'REVIEW_RELEASE|authorityRef': { kind: 'LEGAL_RELEASE' }, 'REVIEW_RELEASE|recipientRef': { kind: 'RECIPIENT_VERIFIED' },
  'AUTHORIZE_RELEASE|authorityRef': { kind: 'RELEASE_AUTHORIZATION' }, 'AUTHORIZE_RELEASE|recipientRef': { kind: 'RECIPIENT_VERIFIED' },
  'HANDOVER|authorityRef': { kind: 'RELEASE_AUTHORIZATION', forAction: 'AUTHORIZE_RELEASE' }, 'HANDOVER|recipientRef': { kind: 'RECIPIENT_VERIFIED' },
  'HANDOVER|evidenceRef': { kind: 'HANDOVER_RECEIPT' }, 'HANDOVER|belongingsReleaseRef': { kind: 'BELONGINGS_RELEASED' },
};
