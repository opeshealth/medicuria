/**
 * Billing and insurance officer: claim status and payer replies, read-only (insurance-core InsuranceApi, m20:read).
 * GET /api/v1/insurance/claims?status&limit, GET /api/v1/insurance/claims/{id} (versions, validations, adjudications, appeals, settlement),
 * GET /api/v1/insurance/claims/{id}/history. No commands are sent from this screen.
 */
import { seg } from '../medicuria/gateway';
import { mxMoney as mx } from '../money/units';

export type ClaimRow = { id: string; status: string; payer_id: string; currency: string; total_minor: number; approved_minor?: number | null; service_date?: string | null; created_at: string; submitted_at?: string | null };
export type Adjudication = { id: string; claim_version: number; outcome: 'PAID' | 'PARTIAL' | 'DENIED'; approved_minor: number; denied_lines: unknown[]; remittance_ref: string; status: 'RECORDED' | 'CONFIRMED'; recorded_at: string; confirmed_at?: string | null };
export type Appeal = { id: string; ground_code: string; status: 'SUBMITTED' | 'DECIDED'; outcome?: string | null; approved_minor?: number | null; decision_ref?: string | null; created_at: string; decided_at?: string | null };
export type Settlement = { amount_minor: number; currency: string; payment_ref: string; settled_at: string };
export type ClaimDetail = ClaimRow & { adjudications: Adjudication[]; appeals: Appeal[]; settlement: Settlement | null };
export type Transition = { from_status: string | null; to_status: string; version: number; occurred_at: string };
export type Payer = { id: string; name: string };

export const listClaims = (status?: string) => mx.get<ClaimRow[]>('insurance', 'insurance/claims', { status, limit: 50 });
export const getClaim = (id: string) => mx.get<ClaimDetail>('insurance', `insurance/claims/${seg(id)}`);
export const claimHistory = (id: string) => mx.get<Transition[]>('insurance', `insurance/claims/${seg(id)}/history`, { limit: 25 });
export const listPayers = () => mx.get<Payer[]>('insurance', 'insurance/payers', { limit: 100 });
