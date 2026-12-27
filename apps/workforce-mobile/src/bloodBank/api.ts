/**
 * Blood bank laboratory side (M15), the same calls the web makes (apps/web/lib/blood-bank/client.ts via /api/blood-bank/proxy).
 * Server: services/operations-core/.../blood/BloodApi.java, BloodStore.java, BloodWorkflow.java.
 *
 *  GET  operations/M15/units?state=&limit=              (m15:read)
 *  GET  operations/M15/units/{id}                       (m15:read)
 *  GET  operations/M15/lab-results?limit=               (m15:read)  RECORDED first
 *  POST operations/M15/lab-results                      (m15:intake) {commandId, kind GROUPING|CROSSMATCH, patientRef, groupCode|unitId+resultCode, sampleRef, validUntil}
 *  POST operations/M15/lab-results/{id}/decision        (m15:screen_review) {expectedVersion, decision VERIFY|REJECT|REVOKE, note, reasonCode}; never the recorder
 *  GET  operations/M15/policies                         (m15:read)  COMPATIBILITY rows carry crossmatchAcceptedResult
 *  GET  operations/M15/policy-status                    (m15:read)
 *  GET  operations/M15/custody-receivers                (m15:issue) staff on shift with m15:custody_receive, caller excluded
 *  POST operations/M15/units/{id}/actions {action, expectedVersion, commandId, ...}
 *    RESERVE              m15:reserve        AVAILABLE  patientRef, requestRef; server checks verified grouping, compatibility policy and crossmatch
 *    RELEASE_RESERVATION  m15:reserve        RESERVED
 *    ISSUE                m15:issue          RESERVED   receiverId (on shift, not the issuer), transportRef; server re-checks live evidence
 *    RETURN               m15:return         ISSUED     conditionCode
 *    RETURN_REVIEW        m15:return_review  RETURNED   disposition AVAILABLE (+storageCode approved) | DISCARD, reasonCode; never the returner
 */
import { mx, seg } from '../medicuria/gateway';
import type { Unit } from '../transfusion/api';

export type { Unit } from '../transfusion/api';
export { UUID, REF, readWristband, shortRecord } from '../transfusion/api';

export type LabResult = {
  resultId: string; kind: 'GROUPING' | 'CROSSMATCH'; patientRef: string; groupCode: string | null; unitId: string | null; unitRef: string | null;
  resultCode: string | null; sampleRef: string; validUntil: string; recordedBy: string; recordedAt: string;
  status: 'RECORDED' | 'VERIFIED' | 'REJECTED' | 'REVOKED'; decidedBy: string | null; decidedAt: string | null; note: string | null;
  revokedBy: string | null; revokedAt: string | null; revokeReason: string | null; version: number;
};
export type PolicyRow = { kind: 'STORAGE' | 'SCREENING' | 'COMPATIBILITY'; policyId: string; label: string; validFrom: string; validUntil: string; crossmatchAcceptedResult?: string };
export type PolicyStatus = { storageLocations: number; screeningRules: number; compatibilityRules: number };
export type Receiver = { receiverId: string; shiftUntil: string };
export type UnitState = 'RECEIVED' | 'QUARANTINED' | 'AVAILABLE' | 'RESERVED' | 'ISSUED' | 'ADMINISTERED' | 'RETURNED' | 'DISCARDED';

export type LabRecord =
  | { kind: 'GROUPING'; patientRef: string; groupCode: string; sampleRef: string; validUntil: string; pastValidityReason?: string }
  | { kind: 'CROSSMATCH'; patientRef: string; unitId: string; resultCode: string; sampleRef: string; validUntil: string; pastValidityReason?: string };
export type LabDecision = { decision: 'VERIFY' } | { decision: 'REJECT'; note: string } | { decision: 'REVOKE'; reasonCode: string; note: string | null };

export type UnitAction =
  | { action: 'RESERVE'; patientRef: string; requestRef: string }
  | { action: 'RELEASE_RESERVATION' }
  | { action: 'ISSUE'; receiverId: string; transportRef: string }
  | { action: 'RETURN'; conditionCode: string }
  | { action: 'RETURN_REVIEW'; disposition: 'AVAILABLE'; storageCode: string; reasonCode: string }
  | { action: 'RETURN_REVIEW'; disposition: 'DISCARD'; reasonCode: string };

const B = 'operations/M15';
export const listUnits = (state: UnitState) => mx.get<Unit[]>('operations', `${B}/units`, { state, limit: 200 });
export const getUnit = (id: string) => mx.get<Unit>('operations', `${B}/units/${seg(id)}`);
export const listLabResults = () => mx.get<LabResult[]>('operations', `${B}/lab-results`, { limit: 200 });
export const getPolicies = () => mx.get<PolicyRow[]>('operations', `${B}/policies`);
export const getPolicyStatus = () => mx.get<PolicyStatus>('operations', `${B}/policy-status`);
export const getReceivers = () => mx.get<Receiver[]>('operations', `${B}/custody-receivers`);

/** `key` is the commandId and Idempotency-Key; reuse it (with the identical body) only to resend the same command. */
export const recordLab = (body: LabRecord, key: string) =>
  mx.command<LabResult>('operations', 'POST', `${B}/lab-results`, { ...body, commandId: key }, key);
export const decideLab = (r: Pick<LabResult, 'resultId' | 'version'>, body: LabDecision, key: string) =>
  mx.command<LabResult>('operations', 'POST', `${B}/lab-results/${seg(r.resultId)}/decision`, { ...body, expectedVersion: r.version }, key);
export const actOnUnit = (u: Pick<Unit, 'unitId' | 'version'>, body: UnitAction, key: string) =>
  mx.command<Unit>('operations', 'POST', `${B}/units/${seg(u.unitId)}/actions`, { ...body, expectedVersion: u.version, commandId: key }, key);

/** Server group pattern (BloodStore.group): codes such as A+, O-, AB+. */
export const GROUP = /^[A-Za-z0-9_.:/+-]{1,40}$/;
export const CODE = /^[A-Za-z0-9_.:/-]{1,80}$/;

/** Available stock counted by blood group and product, expired units kept apart. */
export function stockByGroup(units: Unit[]): { groupCode: string; productCode: string; usable: number; expired: number; soonest: string | null }[] {
  const m = new Map<string, { groupCode: string; productCode: string; usable: number; expired: number; soonest: string | null }>();
  for (const u of units) {
    const k = `${u.groupCode}|${u.productCode}`;
    const e = m.get(k) ?? { groupCode: u.groupCode, productCode: u.productCode, usable: 0, expired: 0, soonest: null };
    if (u.expired) e.expired += 1;
    else { e.usable += 1; if (!e.soonest || u.expiresAt < e.soonest) e.soonest = u.expiresAt; }
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => a.groupCode.localeCompare(b.groupCode) || a.productCode.localeCompare(b.productCode));
}
