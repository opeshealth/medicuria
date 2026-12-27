/**
 * M16 referrals for the phone (referrals-core ReferralApi / ReferralStore / ReferralEvidenceApi). The service decides every permission,
 * state transition, proof binding and the independent-checker rule (the creator may not authorize, the authorizer may not send, …); this
 * file only shapes requests. Paths: gateway `referrals/<rest>` -> /api/v1/<rest>, so `referrals/referrals/...` -> /api/v1/referrals/...
 */
import { idempotencyKey, mx, seg } from '../medicuria/gateway';


export const CODE_RE = /^[A-Z][A-Z0-9_]{1,63}$/;

export type ReferralStatus = 'DRAFT' | 'AUTHORIZED' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'TRANSFERRED' | 'ATTENDED' | 'CLOSED' | 'CANCELLED' | 'WITHDRAWN';

/** GET /referrals/page -> {items, nextCursor?} (columns of ReferralStore.page). */
export interface Referral {
  id: string; patient_ref: string; recipient_facility: string; reason_code: string; summary_sha256: string; status: ReferralStatus;
  version: number; created_at: string; updated_at: string; urgency: string | null; response_deadline: string | null; owner_side: string;
}
export interface ReferralDetail extends Referral {
  decision?: string | null; decision_at?: string | null; transferred_at?: string | null; attended_at?: string | null; closed_at?: string | null;
  link: { encounter_ref: string | null; appointment_ref: string | null; linked_at: string } | null;
  openEscalations: number; lastTransitionReason: string | null;
  attachments: { document_ref: string; kind_code: string; digest_sha256: string }[];
}
export interface Transition { from_status: string; to_status: string; actor_id: string; version: number; occurred_at: string; reason_code?: string | null }

export async function referralPage(status?: ReferralStatus, after?: string): Promise<{ items: Referral[]; nextCursor?: string }> {
  const r = await mx.get<{ items?: Referral[]; nextCursor?: string }>('referrals', 'referrals/page', { limit: 50, status, after });
  return { items: r.items ?? [], nextCursor: r.nextCursor };
}
export const referralDetail = (id: string) => mx.get<ReferralDetail>('referrals', `referrals/${seg(id)}`);
/**
 * Whether the hospital lets this person answer a received referral (setting m16.doctor.mayEscalateAnswerClose, worked out by the service for the
 * reader). A server that does not say it, or could not be read, counts as yes: the service still refuses.
 */
export const mayAnswerReferrals = () => mx.get<{ mayEscalateAnswerClose?: unknown }>('referrals', 'referrals/registers/settings').then((r) => r?.mayEscalateAnswerClose !== false, () => true);
export const referralHistory = (id: string) => mx.get<Transition[]>('referrals', `referrals/${seg(id)}/history`, { limit: 25 });

/** Issued authority proofs (GET /referrals/evidence/requests?state=ISSUED). Only a narrowing aid: the service re-checks the binding. */
export interface EvidenceRow { request_id: string; kind: string; state: string; proof_id?: string | null; claim: Record<string, unknown> }
export type ProofKind = 'RECEIVING_DECISION' | 'HANDOVER_RECEIPT' | 'FOLLOWUP_VERIFICATION';
export interface IssuedProof { proofId: string; validUntil: string }
export async function issuedProofs(kind: ProofKind, referralId: string): Promise<IssuedProof[]> {
  const rows = await mx.get<EvidenceRow[]>('referrals', 'referrals/evidence/requests', { state: 'ISSUED' });
  const s = (v: unknown) => (typeof v === 'string' ? v : '');
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r.state === 'ISSUED' && r.kind === kind && !!r.proof_id && s(r.claim?.referral_id) === referralId && Date.parse(s(r.claim?.valid_until)) > Date.now())
    .map((r) => ({ proofId: r.proof_id as string, validUntil: s(r.claim.valid_until) }));
}

export type ReferralAction = 'authorize' | 'send' | 'accept' | 'reject' | 'attend' | 'cancel' | 'withdraw' | 'reopen';
export interface ActionBody { expectedVersion: number; proofId?: string | null; reasonCode?: string | null; capacityCode?: string | null }

/**
 * POST /referrals/{id}/{action} with Idempotency-Key. One key per attempt; the caller keeps it while retrying the same intent so a lost
 * answer is not executed twice. transfer and close are not offered on the phone (see the screen): close needs the returned-advice digest,
 * which only the web server step computes.
 */
export function referralAction(id: string, action: ReferralAction, body: ActionBody, key: string = idempotencyKey()) {
  return mx.command<{ id: string; status: ReferralStatus; version: number }>('referrals', 'POST', `referrals/${seg(id)}/${action}`,
    { proofId: null, reasonCode: null, ...body }, key);
}

/** Which actions the state machine allows (ReferralStore.act), before permissions. The service remains the authority. */
export function allowedActions(status: ReferralStatus): ReferralAction[] {
  switch (status) {
    case 'DRAFT': return ['authorize', 'cancel'];
    case 'AUTHORIZED': return ['send', 'cancel', 'withdraw'];
    case 'SENT': return ['accept', 'reject', 'withdraw'];
    case 'REJECTED': return ['reopen', 'withdraw'];
    case 'TRANSFERRED': return ['attend'];
    default: return [];
  }
}

