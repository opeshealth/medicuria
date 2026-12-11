import type { StaffRole } from './session';
import { hasAny, P } from '../medicuria/permissions';

/** `requires`: any one of these permissions shows the item (none = always shown). `roles`: also limited to these roles. */
export type MenuItem = { key: string; href: string; en: string; fr: string; requires?: readonly string[]; roles?: readonly StaffRole[] };

const item = (key: string, href: string, en: string, fr: string, requires?: readonly string[], roles?: readonly StaffRole[]): MenuItem => ({ key, href, en, fr, requires, roles });

// Shared items with the permissions their screen's API calls need.
const QUEUE = item('queue', '/(staff)/doctor-queue', 'My queue', 'Ma file', [P.triageRead]);
const ANTENATAL = item('antenatal', '/(staff)/antenatal', 'Antenatal (ANC)', 'Prénatal (CPN)', [P.triageRead], ['doctor', 'obstetrician']);
const MY_RESULTS = item('my-results', '/(staff)/my-results', 'My results', 'Mes résultats', [P.labRead, P.imagingRead]);
const WARDS = item('wards', '/(staff)/wards', 'Wards', 'Services', [P.bedRead]);
const WARD_PATIENTS = item('ward-patients', '/(staff)/ward-patients', 'Ward patients', 'Patients hospitalisés', [P.bedRead]);
const CASHIER = item('cashier', '/(staff)/cashier', 'Cashier', 'Caisse', [P.billingRead, P.billingCashier]);
const GATE = item('gate', '/(staff)/gate', 'Gate', 'Entrée', [P.gateRecord, P.visitorRead]);
const VISITORS = item('visitors', '/(staff)/visitors', 'Visitors', 'Visiteurs', [P.gateRecord, P.visitorRead]);
const BADGE = item('badge-scan', '/(staff)/gate-attendance?mode=badge', 'Scan staff badges', 'Scanner les badges', [P.gateRecord]);

const ROLE_ITEMS: Record<StaffRole, MenuItem[]> = {
  doctor: [
    QUEUE, MY_RESULTS, ANTENATAL, WARDS, WARD_PATIENTS,
  ],
  nurse: [
    item('triage', '/(staff)/triage', 'Triage worklist', 'Liste de triage', [P.triageQueue]),
    item('walk-in', '/(staff)/walk-in', 'Walk-in', 'Patient sans rendez-vous', [P.triageIntake, P.emergencyIntake]),
    item('rooms', '/(staff)/nurse-rooms', 'Room balance', 'Équilibre des salles'),
  ],
  ward_nurse: [
    item('mar-worklist', '/(staff)/mar-worklist', 'Doses due', 'Doses prévues', [P.medicationRead]),
    WARDS, WARD_PATIENTS,
    item('witness-inbox', '/(staff)/witness-inbox', 'Awaiting my witness', 'En attente de mon témoignage', [P.medicationWitness]),
    item('my-tasks', '/(staff)/my-tasks', 'My tasks', 'Mes tâches', [P.nursingTaskRead]),
    item('handover', '/(staff)/handover', 'Handover', 'Transmissions', [P.handoverRead]),
    item('rooms', '/(staff)/nurse-rooms', 'Room balance', 'Équilibre des salles'),
    // Antenatal removed for ward nurses: it is a doctor/obstetrician screen.
    item('timetable', '/(staff)/timetable', 'Duty timetable', 'Planning des gardes'),
  ],
  lab: [item('lab', '/(staff)/lab', 'Lab board', 'Tableau du labo', [P.labRead]), item('lab-critical', '/(staff)/lab-critical', 'Critical results', 'Résultats critiques', [P.labRead])],
  radiologist: [item('imaging', '/(staff)/lab', 'Imaging board', 'Tableau imagerie', [P.imagingRead])],
  sonographer: [item('echo', '/(staff)/lab', 'Echography board', 'Tableau échographie', [P.imagingRead])],
  pediatrician: [QUEUE, MY_RESULTS, WARDS, WARD_PATIENTS],
  obstetrician: [QUEUE, MY_RESULTS, ANTENATAL, WARDS, WARD_PATIENTS],
  pharmacist: [item('pharmacy', '/(staff)/pharmacy', 'Pharmacy', 'Pharmacie', [P.pharmacyRead])],
  cashier: [CASHIER, item('cashier-claims', '/(staff)/cashier-claims', 'Claims & shift report', 'Réclamations et rapport', [P.claimsRead])],
  security: [
    GATE, VISITORS, BADGE,
  ],
  admin: [
    item('admin', '/(staff)/admin', 'Overview', 'Vue d’ensemble'),
    item('admin-staff', '/(staff)/admin-staff', 'Staff, rooms & rota', 'Personnel, salles et planning'),
    item('admin-questionnaires', '/(staff)/admin-questionnaires', 'Questionnaires', 'Questionnaires'),
    item('admin-reports', '/(staff)/admin-reports', 'Reports', 'Rapports'),
    item('timetable', '/(staff)/timetable', 'Duty timetable', 'Planning des gardes'),
    WARDS,
    item('rooms', '/(staff)/nurse-rooms', 'Room balance', 'Équilibre des salles'),
    CASHIER, GATE, VISITORS, BADGE,
  ],
};

// "My performance" (reports) and "Verify a Staff ID" (staff-id-verify) are hidden: every call on those screens ends in notYet()
// (no Medicuria server function yet). Re-add them when a later batch wires the real calls. The duty toggle is hidden for the same reason.
const COMMON: MenuItem[] = [
  item('alerts', '/(staff)/alerts', 'Alerts', 'Alertes'),
  item('shifts', '/(staff)/shifts', 'Shifts', 'Gardes'),
  item('attendance', '/(staff)/gate-attendance', 'Gate attendance', 'Pointage'),
  item('offline', '/(staff)/offline-sync', 'Offline sync', 'Synchro hors ligne'),
  item('registration', '/(staff)/registration-preview', 'Patient registration', 'Enregistrement du patient'),
  item('about', '/(staff)/about', 'About Medicuria', 'À propos de Medicuria'),
  item('profile', '/(staff)/profile', 'Profile', 'Profil'),
];

const allowed = (role: StaffRole | null, permissions?: readonly string[]) => (i: MenuItem) =>
  (!i.roles || (role != null && i.roles.includes(role))) && (permissions === undefined || hasAny(permissions, i.requires));

/** Role items the person may open (filtered by permissions when given). */
export function roleItems(role: StaffRole | null, permissions?: readonly string[]): MenuItem[] {
  return (role ? ROLE_ITEMS[role] : []).filter(allowed(role, permissions));
}

/** Role menu: only that role's screens the person may open, then alerts / shifts / profile. */
export function staffMenu(role: StaffRole | null, permissions?: readonly string[]): MenuItem[] {
  return [...roleItems(role, permissions), ...COMMON.filter(allowed(role, permissions))];
}

/** Home screen after staff sign-in, by role: the first role screen the person may open, else Alerts. */
export function staffHome(role: StaffRole | null, permissions?: readonly string[]): string {
  if (!role) return '/(staff)/sign-in';
  return roleItems(role, permissions)[0]?.href ?? '/(staff)/alerts';
}

/** Patient tabs; "Visits" opens appointments (book and see upcoming visits). */
export const PATIENT_TABS: MenuItem[] = [
  item('home', '/(patient)/home', 'Home', 'Accueil'),
  item('visits', '/(patient)/book', 'Visits', 'Visites'),
  item('records', '/(patient)/records', 'Records', 'Dossier'),
  item('profile', '/(patient)/profile', 'Profile', 'Profil'),
];
