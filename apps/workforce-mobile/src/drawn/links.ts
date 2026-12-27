/**
 * Drawn screens that already exist in the app. The drawing (NAV comment): "a name that already exists in the app keeps its
 * layout" — so these are never rebuilt. OPEN: the menu entry opens the existing screen directly. WORK: the drawn page is
 * shown (its buttons and forms) with "Open the working screen", the app's connected screen for the same job.
 */
import { useMemo } from 'react';
import { pageIsOff, staffMenu } from '../shell/routes';
import { useSession } from '../shell/session';
import { usePermissions } from '../medicuria/permissions';
import type { StaffRole } from '../shell/session';

export const OPEN: Record<string, string> = {
  'w-emergency-status': '/(staff)/emergency',
  'w-emergency-access': '/(staff)/emergency-access',
  'w-casualty-board': '/(staff)/casualties',
  'w-staff-directory': '/(staff)/directory',
  'w-gate-attendance': '/(staff)/gate-attendance',
  'w-offline-sync': '/(staff)/offline-sync',
  'w-user-manual': '/(staff)/manual',
  'w-about': '/(staff)/about',
  'w-language-and-accessibility': '/(staff)/profile',
  'w-duty-timetable': '/(staff)/timetable',
};

/** Menu entries that are actions, not pages. */
export const ACTIONS = new Set(['w-change-pin', 'w-lock-now', 'w-sign-out']);

export const WORK: Record<string, string> = {
  'w-patient-queue': '/(staff)/doctor-queue', consult: '/(staff)/doctor-queue', 'w-results-inbox': '/(staff)/my-results',
  'w-appointments': '/(staff)/clinic-day', 'w-ward-round': '/(staff)/ward-round', 'w-inpatients': '/(staff)/ward-patients',
  'w-ward-beds': '/(staff)/wards', 'w-referrals': '/(staff)/referrals', 'w-handover': '/(staff)/handover', 'w-tasks': '/(staff)/my-tasks',
  'w-theatre-today': '/(staff)/theatre', 'w-in-theatre-now': '/(staff)/periop', 'w-blood-transfusion': '/(staff)/transfusion',
  'w-diet-orders': '/(staff)/diet', 'w-antenatal-anc-': '/(staff)/antenatal', walkin: '/(staff)/walk-in', vitals: '/(staff)/triage',
  search: '/(staff)/triage', 'w-room-balance': '/(staff)/nurse-rooms', 'w-medication-round': '/(staff)/mar-worklist',
  'w-awaiting-my-witness': '/(staff)/witness-inbox', collect: '/(staff)/lab', result: '/(staff)/lab', 'w-worklist': '/(staff)/lab',
  'w-critical-results': '/(staff)/lab-critical', 'w-blood-bank': '/(staff)/blood-bank', 'w-grouping-and-crossmatch': '/(staff)/blood-bank-lab',
  'w-request-queue-radiology': '/(staff)/imaging', 'w-reporting-queue': '/(staff)/imaging', 'w-arrival-queue': '/(staff)/imaging',
  'w-scanning-queue': '/(staff)/imaging', dispense: '/(staff)/pharmacy', 'w-prescription-queue': '/(staff)/pharmacy',
  stock: '/(staff)/pharmacy-stock', 'w-stock-expiry': '/(staff)/pharmacy-stock', invoice: '/(staff)/cashier', 'w-take-payment': '/(staff)/cashier',
  'w-refunds': '/(staff)/cashier-refunds', 'w-my-shift': '/(staff)/cashier-cashup', 'w-visitor-check': '/(staff)/gate',
  'w-visitors': '/(staff)/visitors', 'w-scan-staff-badges': '/(staff)/gate-attendance?mode=badge', overview: '/(staff)/director',
  privacy: '/(staff)/admin-privacy', 'w-facility-setup': '/(staff)/admin-setup', 'w-staff-records': '/(staff)/admin-staff',
  'w-insurance-claims': '/(staff)/billing-office', 'w-sessions-and-access': '/(staff)/admin-sessions', 'w-it-incidents': '/(staff)/admin-incidents',
  'w-my-shifts': '/(staff)/shifts', 'w-my-leave': '/(staff)/my-leave', cert: '/(staff)/certifications',
  'w-hospital-today': '/(staff)/director', 'w-reports': '/(staff)/admin-reports', 'w-meal-delivery': '/(staff)/kitchen',
  'w-backups': '/(staff)/admin-backups', 'w-audit-search': '/(staff)/admin-audit', badge: '/(staff)/staff-id-verify',
};

/** Screens with no permission rule in the app's menu (help pages, profile). */
const FREE = new Set(['/(staff)/manual', '/(staff)/about', '/(staff)/profile', '/(staff)/timetable', '/(staff)/certifications', '/(staff)/shifts', '/(staff)/my-leave', '/(staff)/edit-profile', '/(staff)/desk/w-gate-code']);
const base = (h: string) => h.split('?')[0];

/** Existing app routes a person may open (the same rule the app menu uses). A link is only shown when allowed. */
export function routesFor(role: StaffRole | null, held: readonly string[]): (href: string) => boolean {
  const ok = new Set(staffMenu(role, held).map((i) => base(i.href)));
  return (href) => !pageIsOff(href) && (FREE.has(base(href)) || ok.has(base(href)));
}
export function useAllowedRoutes() {
  const { role } = useSession();
  const perms = usePermissions();
  return useMemo(() => routesFor(role, perms), [role, perms]);
}
