/** The menu of the older pages and the first page of each job. */
import { asStaffRole, getSession, type StaffRole } from './session';
import { hasAny, P, PRIVACY_OFFICE } from '../medicuria/permissions';
import { desksOf, jobOf } from '../medicuria/jobs';
import { moduleIsOff } from '../medicuria/modulesOff';
import type { IconName } from '../components/Icon';

/** `requires`: any one of these permissions shows the item (none = always shown). `roles`: also limited to these roles. */
export type MenuItem = { key: string; href: string; en: string; fr: string; icon: IconName; requires?: readonly string[]; roles?: readonly StaffRole[] };

const item = (key: string, icon: IconName, href: string, en: string, fr: string, requires?: readonly string[], roles?: readonly StaffRole[]): MenuItem => ({ key, href, en, fr, icon, requires, roles });

// Shared items with the permissions their screen's API calls need.
const QUEUE = item('queue', 'stethoscope', '/(staff)/doctor-queue', 'My queue', 'Ma file', [P.triageRead]);
const ANTENATAL = item('antenatal', 'heart', '/(staff)/antenatal', 'Antenatal (ANC)', 'Prénatal (CPN)', ['maternity:read', 'maternity:write'], ['doctor', 'obstetrician']);
const MY_RESULTS = item('my-results', 'records', '/(staff)/my-results', 'My results', 'Mes résultats', [P.labRead, P.imagingRead]);
const WARDS = item('wards', 'bed', '/(staff)/wards', 'Wards', 'Services', [P.bedRead]);
const WARD_PATIENTS = item('ward-patients', 'users', '/(staff)/ward-patients', 'Ward patients', 'Patients hospitalisés', [P.bedRead]);
const CASHIER = item('cashier', 'cash', '/(staff)/cashier', 'Cashier', 'Caisse', [P.billingRead, P.billingCashier]);
const GATE = item('gate', 'door', '/(staff)/gate', 'Gate', 'Entrée', [P.gateRecord, P.visitorRead]);
const VISITORS = item('visitors', 'users', '/(staff)/visitors', 'Visitors', 'Visiteurs', [P.gateRecord, P.visitorRead]);
const BADGE = item('badge-scan', 'qr', '/(staff)/gate-attendance?mode=badge', 'Scan staff badges', 'Scanner les badges', [P.gateRecord]);

const TRANSFUSION = item('transfusion', 'drop', '/(staff)/transfusion', 'Blood transfusion', 'Transfusion sanguine', [P.bloodRead, P.bloodBedsideVerify, P.bloodMonitor, P.bloodReactionReview]);
const REFERRALS = item('referrals', 'share', '/(staff)/referrals', 'Referrals', 'Références', [P.referralRead]);
const CLINIC_DAY = item('clinic-day', 'calendar', '/(staff)/clinic-day', 'Clinic day', 'Journée de consultation', [P.apptRead]);
const THEATRE = item('theatre', 'scalpel', '/(staff)/theatre', 'Theatre today', 'Bloc opératoire aujourd’hui', [P.theatreRead]);
const BED_BOARD = item('bed-board', 'bed', '/(staff)/bed-board', 'Bed board', 'Tableau des lits', [P.bedRead]);

const ROLE_ITEMS: Record<StaffRole, MenuItem[]> = {
  doctor: [
    item('ward-round', 'bed', '/(staff)/ward-round', 'Ward round', 'Visite en service', [P.encounterWorklist]),
    item('periop', 'scalpel', '/(staff)/periop', 'In theatre now', 'Au bloc maintenant', [P.theatreAnaesthesia, P.theatreIntraop]),
    QUEUE, CLINIC_DAY, MY_RESULTS, REFERRALS, THEATRE, ANTENATAL, WARDS, WARD_PATIENTS, TRANSFUSION,
  ],
  nurse: [
    item('reception-book', 'calendar', '/(staff)/reception-book', 'Book an appointment', 'Prendre un rendez-vous', [P.apptBook]),
    item('triage', 'pulse', '/(staff)/triage', 'Triage worklist', 'Liste de triage', [P.triageQueue]),
    item('walk-in', 'plus', '/(staff)/walk-in', 'Walk-in', 'Patient sans rendez-vous', [P.triageIntake, P.emergencyIntake]),
    item('rooms', 'mapPin', '/(staff)/nurse-rooms', 'Room balance', 'Équilibre des salles'),
  ],
  ward_nurse: [
    item('manager-approvals', 'tick', '/(staff)/manager-approvals', 'Approvals', 'Approbations', [P.leaveRead, P.rosterRead]),
    item('diet', 'meal', '/(staff)/diet', 'Diet orders', 'Régimes', [P.nutritionWorklistRead]),
    item('kitchen', 'meal', '/(staff)/kitchen', 'Meal delivery', 'Distribution des repas', [P.nutritionDeliveryRead]),
    item('mar-worklist', 'syringe', '/(staff)/mar-worklist', 'Doses due', 'Doses prévues', [P.medicationRead]),
    WARDS, WARD_PATIENTS, BED_BOARD, TRANSFUSION,
    item('witness-inbox', 'eye', '/(staff)/witness-inbox', 'Awaiting my witness', 'En attente de mon témoignage', [P.medicationWitness]),
    item('my-tasks', 'clipboard', '/(staff)/my-tasks', 'My tasks', 'Mes tâches', [P.nursingTaskRead]),
    item('handover', 'swap', '/(staff)/handover', 'Handover', 'Transmissions', [P.handoverRead]),
    item('rooms', 'mapPin', '/(staff)/nurse-rooms', 'Room balance', 'Équilibre des salles'),
    // Antenatal removed for ward nurses: it is a doctor/obstetrician screen.
    item('timetable', 'clock', '/(staff)/timetable', 'Duty timetable', 'Planning des gardes'),
  ],
  lab: [item('blood-bank', 'drop', '/(staff)/blood-bank', 'Blood bank', 'Banque de sang', [P.bloodRead]), item('blood-bank-lab', 'flask', '/(staff)/blood-bank-lab', 'Grouping and crossmatch', 'Groupage et épreuve de compatibilité', [P.bloodIntake, P.bloodScreenReview]), item('lab', 'flask', '/(staff)/lab', 'Lab board', 'Tableau du labo', [P.labRead]), item('lab-critical', 'alert', '/(staff)/lab-critical', 'Critical results', 'Résultats critiques', [P.labRead])],
  radiologist: [item('imaging', 'scan', '/(staff)/imaging', 'Imaging board', 'Tableau imagerie', [P.imagingRead])],
  sonographer: [item('echo', 'wave', '/(staff)/imaging', 'Echography board', 'Tableau échographie', [P.imagingRead])],
  pediatrician: [QUEUE, CLINIC_DAY, MY_RESULTS, REFERRALS, THEATRE, WARDS, WARD_PATIENTS, TRANSFUSION],
  obstetrician: [QUEUE, CLINIC_DAY, MY_RESULTS, REFERRALS, THEATRE, ANTENATAL, WARDS, WARD_PATIENTS, TRANSFUSION],
  pharmacist: [
    item('pharmacy', 'pill', '/(staff)/pharmacy', 'Pharmacy', 'Pharmacie', [P.pharmacyRead]),
    item('pharmacy-stock', 'box', '/(staff)/pharmacy-stock', 'Stock', 'Stock', [P.pharmacyRead, P.storesRead]),
  ],
  cashier: [CASHIER, item('cashier-refunds', 'undo', '/(staff)/cashier-refunds', 'Refunds', 'Remboursements', [P.billingRead]), item('cashier-cashup', 'cash', '/(staff)/cashier-cashup', 'Cash-up', 'Arrêté de caisse', [P.billingCashier, P.billingShiftApprove]), item('cashier-claims', 'card', '/(staff)/cashier-claims', 'Claims & shift report', 'Réclamations et rapport', [P.claimsRead])],
  security: [
    GATE, VISITORS, BADGE,
  ],
  // IT administrator: only screens with a Medicuria backend the job can reach. Questionnaires, visit types, kiosk devices, patient merge,
  // facility settings and go-live readiness have no service function for this role and are not listed.
  admin: [
    item('director', 'dashboard', '/(staff)/director', 'Hospital today', 'L’hôpital aujourd’hui', [P.clinicalStatRead, P.opsStatRead]),
    item('billing-office', 'cash', '/(staff)/billing-office', 'Insurance claims', 'Demandes de remboursement', [P.claimsRead]),
    item('mortuary', 'archive', '/(staff)/mortuary', 'Mortuary', 'Morgue', [P.mortuaryRead]),
    item('maintenance', 'wrench', '/(staff)/maintenance', 'Maintenance', 'Maintenance', [P.maintRead]),
    item('stores', 'box', '/(staff)/stores', 'Stores', 'Magasin', [P.storesRead, P.procReceive, P.procApprove, P.storesCount]),
    item('transport', 'amb', '/(staff)/transport', 'Transport', 'Transport', [P.transportRead]),
    item('admin', 'dashboard', '/(staff)/admin', 'Overview', 'Vue d’ensemble'),
    item('admin-staff', 'users', '/(staff)/admin-staff', 'Staff records', 'Dossiers du personnel', [P.staffRead]),
    item('admin-sessions', 'lock', '/(staff)/admin-sessions', 'Sessions and access', 'Sessions et accès', [P.accessRead]),
    item('verify-id', 'shieldCheck', '/(staff)/staff-id-verify', 'Verify a Staff ID', 'Vérifier un ID du personnel', [P.staffRead]),
    item('admin-incidents', 'siren', '/(staff)/admin-incidents', 'IT incidents', 'Incidents informatiques', [P.healthRead]),
    item('admin-backups', 'archive', '/(staff)/admin-backups', 'Backups', 'Sauvegardes', [P.backupRead]),
    item('admin-reports', 'book', '/(staff)/admin-reports', 'Reports', 'Rapports', [P.reportRead]),
    item('admin-audit', 'search', '/(staff)/admin-audit', 'Audit search', 'Recherche d’audit', [P.auditSearch]),
    item('admin-privacy', 'lock', '/(staff)/admin-privacy', 'Privacy requests', 'Demandes de confidentialité', PRIVACY_OFFICE),
    item('admin-setup', 'settings', '/(staff)/admin-setup', 'Facility setup', 'Configuration de l’établissement'),
    item('admin-patients', 'users', '/(staff)/admin-patients', 'Request a merge', 'Demander une fusion', [P.patientMergeRequest]),
    WARDS,
  ],
};

// "My performance" (reports) is hidden: every call on those screens ends in notYet()
// (no Medicuria server function yet). Re-add them when a later batch wires the real calls. The duty toggle is hidden for the same reason.
const COMMON: MenuItem[] = [
  // Desk home of the staff phone drawing (22-staff-phone-app.html): every desk's drawn pages and forms.
  item('desk', 'home', '/(staff)/desk', 'My desk', 'Mon poste'),
  item('alerts', 'bell', '/(staff)/alerts', 'Alerts', 'Alertes'),
  item('emergency', 'alert', '/(staff)/emergency', 'Emergency status', 'État d’urgence'),
  item('emergency-access', 'shield', '/(staff)/emergency-access', 'Emergency access', 'Accès d’urgence', [P.emergencyPatientAccess]),
  item('casualties', 'users', '/(staff)/casualties', 'Casualty board', 'Tableau des victimes', [P.casualtyRecord, P.casualtyRead, P.emergencyDeclare]),
  item('shifts', 'calendar', '/(staff)/shifts', 'Shifts', 'Gardes'),
  item('my-leave', 'calendar', '/(staff)/my-leave', 'My leave', 'Mes congés'),
  item('directory', 'users', '/(staff)/directory', 'Staff directory', 'Annuaire du personnel'),
  item('attendance', 'clock', '/(staff)/gate-attendance', 'Gate attendance', 'Pointage'),
  item('offline', 'swap', '/(staff)/offline-sync', 'Offline sync', 'Synchro hors ligne'),
];

/** Working pages that live on the roster and the gate records, open to every job: not offered while human resources is switched off. */
const HR_PAGES = new Set(['/(staff)/shifts', '/(staff)/timetable', '/(staff)/gate-attendance']);
/** The rooms of the waiting patients belong to reception and triage, and the page asks for no right of its own. */
export const pageIsOff = (href: string): boolean => (HR_PAGES.has(href.split('?')[0]) && moduleIsOff('M24')) || (href.split('?')[0] === '/(staff)/nurse-rooms' && moduleIsOff('M03'));

const allowed = (role: StaffRole | null, permissions?: readonly string[]) => (i: MenuItem) =>
  !pageIsOff(i.href) && (!i.roles || (role != null && i.roles.includes(role))) && (permissions === undefined || hasAny(permissions, i.requires));

/** Drawn desks without older screens of their own that use those of a close one. */
const LIKE: Record<string, StaffRole[]> = { emergency: ['nurse'], maternity: ['ward_nurse', 'obstetrician'], kiosk: [] };

/** Role items the person may open (filtered by permissions when given). */
export function roleItems(role: StaffRole | null, permissions?: readonly string[]): MenuItem[] {
  const own = (role ? ROLE_ITEMS[role] : []).filter(allowed(role, permissions));
  // Every job sees every screen its own permissions open, whichever desk it signed in at: the desk only sets the
  // home screen and the order. Items with no required permission stay with their desk, so nothing opens by default.
  if (permissions === undefined) return own;
  const seen = new Set(own.map((i) => i.href.split('?')[0]));
  const extra: MenuItem[] = [];
  // A job the hospital's sign-in named sees the screens of the desks it works at, not of every desk whose records it may read: a ward nurse
  // may read a laboratory result, which does not make the laboratory board theirs to work. Desks without older screens of their own keep all.
  const desks = desksOf(getSession().job).flatMap((d) => LIKE[d] ?? [asStaffRole(d)]);
  const near = desks.length && desks.every(Boolean) ? (desks as StaffRole[]).map((r) => ROLE_ITEMS[r]) : Object.values(ROLE_ITEMS);
  for (const list of near) for (const i of list) {
    const path = i.href.split('?')[0];
    if (seen.has(path) || !i.requires?.length || i.roles || !hasAny(permissions, i.requires)) continue;
    seen.add(path); extra.push(i);
  }
  return [...own, ...extra];
}

/** Role menu: only that role's screens the person may open, then alerts / shifts / profile. */
export function staffMenu(role: StaffRole | null, permissions?: readonly string[]): MenuItem[] {
  return [...roleItems(role, permissions), ...COMMON.filter(allowed(role, permissions))];
}

/** Home screen after staff sign-in, by role: the first role screen the person may open, else Alerts. */
export function staffHome(role: StaffRole | null, permissions?: readonly string[]): string {
  if (!role && getSession().kind !== 'staff') return '/(staff)/sign-in';
  // Every staff role has a drawn desk (src/drawn/spec.ts DESK_FOR_ROLE): its home lists the role's screens.
  void permissions;
  // A job without a drawn desk opens its own working page.
  return jobOf(getSession().job)?.home ?? '/(staff)/desk';
}
