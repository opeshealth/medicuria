/**
 * What the signed-in person may do, for hiding menu items and buttons. The services still check every call; this only avoids offering
 * actions that would be refused.
 *
 * Claim: Medicuria tokens carry grants in `medicuria_permissions` (deploy/synthetic/oidc-issuer/Issuer.java; read by every service, e.g.
 * services/audit-core/.../AuditPlatform.java). The app keeps only the gateway token (audience medicuria-synthetic-mobile-gateway), and
 * deploy/synthetic/init/mobile-gateway.sh gives that audience just `mobile:gateway`: the person's real service grants are only put into the
 * service token the gateway exchanges for, which the phone never sees. So when the gateway token holds nothing beyond mobile:gateway we fall
 * back to role defaults below (same approach as gate-attendance.tsx). If the issuer later includes the service grants, they are used as-is.
 */
import { useEffect, useState } from 'react';
import { readClaims } from '../../../../packages/mobile-runtime/src/oidc.ts';
import { getToken } from '../api/client';
import { MEDICURIA } from './config';
import { useSession, type StaffRole } from '../shell/session';

/** Permission strings as the services check them (see report / per-line comments). */
export const P = {
  bedRead: 'bed:read', // clinical-core facility/BedOccupancyJdbc, WardBoardJdbc
  triageQueue: 'triage:queue', // clinical-core triage worklist
  triageRead: 'triage:read',
  labRead: 'lab:read', // clinical-core laboratory/LabOrderService
  labSpecimen: 'lab:specimen',
  labResultEnter: 'lab:result_enter',
  labResultSubmit: 'lab:result_submit',
  labVerify: 'lab:verify', // laboratory result verification
  labRelease: 'lab:release', // laboratory/LabReportService
  imagingRead: 'imaging:read', // clinical-core imaging
  pharmacyRead: 'pharmacy.read', // pharmacy service
  pharmacyDispense: 'pharmacy.dispense',
  billingRead: 'm19:read', // billing (M19)
  billingCashier: 'm19:cashier',
  claimsRead: 'm20:read', // insurance claims (M20)
  gateRecord: 'm24:gate_record', // hr-core M24 gate
  visitorRead: 'm24:visitor_read', // hr-core M24 visitors
} as const;

const DOCTOR = [P.triageRead, P.bedRead, P.labRead, P.imagingRead];
const LAB = [P.labRead, P.labSpecimen, P.labResultEnter, P.labResultSubmit, P.labVerify, P.labRelease];

/** Fallback grants per app role, used only when the token does not list the person's own grants. */
export const ROLE_DEFAULTS: Record<StaffRole, readonly string[]> = {
  doctor: DOCTOR,
  pediatrician: DOCTOR,
  obstetrician: DOCTOR,
  nurse: [P.triageQueue, P.triageRead],
  ward_nurse: [P.bedRead, P.triageRead],
  lab: LAB,
  radiologist: [P.imagingRead],
  sonographer: [P.imagingRead],
  pharmacist: [P.pharmacyRead, P.pharmacyDispense],
  cashier: [P.billingRead, P.billingCashier, P.claimsRead],
  security: [P.gateRecord, P.visitorRead],
  admin: [P.bedRead, P.billingRead, P.claimsRead, P.gateRecord, P.visitorRead],
};

const GATEWAY_ONLY = 'mobile:gateway';

export function roleDefaults(role: StaffRole | null): readonly string[] {
  return role ? ROLE_DEFAULTS[role] : [];
}

/** Grants from a gateway token, or null when it carries none beyond mobile:gateway (or cannot be read). */
export function tokenPermissions(token: string | null, now = Date.now()): string[] | null {
  if (!token) return null;
  const c = readClaims(token, MEDICURIA.issuer, MEDICURIA.gatewayAudience, now);
  if (!c.ok) return null;
  const own = c.value.permissions.filter((p) => p !== GATEWAY_ONLY);
  return own.length ? own : null;
}

export const hasAny = (held: readonly string[], required?: readonly string[]): boolean =>
  !required || required.length === 0 || required.some((r) => held.includes(r));

/** Current grants: role defaults immediately, replaced by the token's own grants once read (if it has any). */
export function usePermissions(): readonly string[] {
  const { role } = useSession();
  const [fromToken, setFromToken] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    void getToken().then((t) => { if (live) setFromToken(tokenPermissions(t)); }).catch(() => undefined);
    return () => { live = false; };
  }, [role]);
  return fromToken ?? roleDefaults(role);
}

export function useCan(...required: string[]): boolean {
  return hasAny(usePermissions(), required);
}
