import type { StaffRole } from '../shell/session';
/**
 * Demo sign-in: each app role signs in as the matching hospital job account of the demo server (apps/web/lib/job-cards.json),
 * passed to the issuer as login_hint. Only the demo server honours it; the account's grants, not this list, decide what it may do.
 */
export const DEMO_ACCOUNTS: Readonly<Record<StaffRole, string>> = Object.freeze({
  doctor: 'jobdoctor',
  nurse: 'jobtriagenurse',
  ward_nurse: 'jobnurse',
  lab: 'joblaboratoryscientist',
  radiologist: 'jobradiologist',
  sonographer: 'jobradiologist',
  pediatrician: 'jobspecialistdoctor',
  obstetrician: 'jobspecialistdoctor',
  pharmacist: 'jobpharmacist',
  cashier: 'jobcashier',
  security: 'jobgateattendant',
  admin: 'jobitadministrator',
});
export const DEMO_LABELS: Readonly<Record<StaffRole, string>> = Object.freeze({
  doctor: 'Doctor', nurse: 'Triage nurse', ward_nurse: 'Ward nurse', lab: 'Laboratory', radiologist: 'Radiologist', sonographer: 'Sonographer (radiologist)',
  pediatrician: 'Paediatrician', obstetrician: 'Obstetrician', pharmacist: 'Pharmacist', cashier: 'Cashier', security: 'Gate attendant', admin: 'IT administrator',
});
export const DEMO_LABELS_FR: Readonly<Record<StaffRole, string>> = Object.freeze({
  doctor: 'Médecin', nurse: 'Infirmier(ère) de triage', ward_nurse: 'Infirmier(ère) de service', lab: 'Laboratoire', radiologist: 'Radiologue', sonographer: 'Échographiste (radiologue)',
  pediatrician: 'Pédiatre', obstetrician: 'Obstétricien(ne)', pharmacist: 'Pharmacien(ne)', cashier: 'Caissier(ère)', security: 'Agent d’accueil', admin: 'Administrateur informatique',
});
