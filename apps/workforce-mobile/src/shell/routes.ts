import type { StaffRole } from './session';

export type MenuItem = { key: string; href: string; en: string; fr: string };

const item = (key: string, href: string, en: string, fr: string): MenuItem => ({ key, href, en, fr });

const ROLE_ITEMS: Record<StaffRole, MenuItem[]> = {
  doctor: [
    item('queue', '/(staff)/doctor-queue', 'My queue', 'Ma file'),
    item('antenatal', '/(staff)/antenatal', 'Antenatal (ANC)', 'Prénatal (CPN)'),
    item('wards', '/(staff)/wards', 'Wards', 'Services'),
    item('ward-patients', '/(staff)/ward-patients', 'Ward patients', 'Patients hospitalisés'),
  ],
  nurse: [
    item('triage', '/(staff)/triage', 'Triage worklist', 'Liste de triage'),
    item('walk-in', '/(staff)/walk-in', 'Walk-in', 'Patient sans rendez-vous'),
    item('rooms', '/(staff)/nurse-rooms', 'Room balance', 'Équilibre des salles'),
  ],
  ward_nurse: [
    item('wards', '/(staff)/wards', 'Wards', 'Services'),
    item('ward-patients', '/(staff)/ward-patients', 'Ward patients', 'Patients hospitalisés'),
    item('handover', '/(staff)/handover', 'Handover', 'Transmissions'),
    item('rooms', '/(staff)/nurse-rooms', 'Room balance', 'Équilibre des salles'),
    item('antenatal', '/(staff)/antenatal', 'Antenatal (ANC)', 'Prénatal (CPN)'),
    item('timetable', '/(staff)/timetable', 'Duty timetable', 'Planning des gardes'),
  ],
  lab: [item('lab', '/(staff)/lab', 'Lab board', 'Tableau du labo')],
  radiologist: [item('imaging', '/(staff)/lab', 'Imaging board', 'Tableau imagerie')],
  sonographer: [item('echo', '/(staff)/lab', 'Echography board', 'Tableau échographie')],
  pediatrician: [item('queue', '/(staff)/doctor-queue', 'My queue', 'Ma file'), item('wards', '/(staff)/wards', 'Wards', 'Services'), item('ward-patients', '/(staff)/ward-patients', 'Ward patients', 'Patients hospitalisés')],
  obstetrician: [item('queue', '/(staff)/doctor-queue', 'My queue', 'Ma file'), item('wards', '/(staff)/wards', 'Wards', 'Services'), item('ward-patients', '/(staff)/ward-patients', 'Ward patients', 'Patients hospitalisés')],
  pharmacist: [item('pharmacy', '/(staff)/pharmacy', 'Pharmacy', 'Pharmacie')],
  cashier: [item('cashier', '/(staff)/cashier', 'Cashier', 'Caisse'), item('cashier-claims', '/(staff)/cashier-claims', 'Claims & shift report', 'Réclamations et rapport')],
  security: [
    item('gate', '/(staff)/gate', 'Gate', 'Entrée'),
    item('visitors', '/(staff)/visitors', 'Visitors', 'Visiteurs'),
    item('badge-scan', '/(staff)/gate-attendance?mode=badge', 'Scan staff badges', 'Scanner les badges'),
  ],
  admin: [
    item('admin', '/(staff)/admin', 'Overview', 'Vue d’ensemble'),
    item('admin-staff', '/(staff)/admin-staff', 'Staff, rooms & rota', 'Personnel, salles et planning'),
    item('admin-questionnaires', '/(staff)/admin-questionnaires', 'Questionnaires', 'Questionnaires'),
    item('admin-reports', '/(staff)/admin-reports', 'Reports', 'Rapports'),
    item('timetable', '/(staff)/timetable', 'Duty timetable', 'Planning des gardes'),
    item('wards', '/(staff)/wards', 'Wards', 'Services'),
    item('rooms', '/(staff)/nurse-rooms', 'Room balance', 'Équilibre des salles'),
    item('cashier', '/(staff)/cashier', 'Cashier', 'Caisse'),
    item('gate', '/(staff)/gate', 'Gate', 'Entrée'),
    item('visitors', '/(staff)/visitors', 'Visitors', 'Visiteurs'),
    item('badge-scan', '/(staff)/gate-attendance?mode=badge', 'Scan staff badges', 'Scanner les badges'),
  ],
};

const COMMON: MenuItem[] = [
  item('reports', '/(staff)/reports', 'My performance', 'Ma performance'),
  item('verify-id', '/(staff)/staff-id-verify', 'Verify a Staff ID', 'Vérifier un ID du personnel'),
  item('alerts', '/(staff)/alerts', 'Alerts', 'Alertes'),
  item('shifts', '/(staff)/shifts', 'Shifts', 'Gardes'),
  item('attendance', '/(staff)/gate-attendance', 'Gate attendance', 'Pointage'),
  item('offline', '/(staff)/offline-sync', 'Offline sync', 'Synchro hors ligne'),
  item('registration', '/(staff)/registration-preview', 'Patient registration', 'Enregistrement du patient'),
  item('about', '/(staff)/about', 'About Medicuria', 'À propos de Medicuria'),
  item('profile', '/(staff)/profile', 'Profile', 'Profil'),
];

/** Role menu: only that role's screens, then alerts / shifts / profile. */
export function staffMenu(role: StaffRole | null): MenuItem[] {
  return [...(role ? ROLE_ITEMS[role] : []), ...COMMON];
}

/** Home screen after staff sign-in, by role. */
export function staffHome(role: StaffRole | null): string {
  return role ? ROLE_ITEMS[role][0].href : '/(staff)/sign-in';
}

/** Patient tabs; "Visits" opens appointments (book and see upcoming visits). */
export const PATIENT_TABS: MenuItem[] = [
  item('home', '/(patient)/home', 'Home', 'Accueil'),
  item('visits', '/(patient)/book', 'Visits', 'Visites'),
  item('records', '/(patient)/records', 'Records', 'Dossier'),
  item('profile', '/(patient)/profile', 'Profile', 'Profil'),
];
