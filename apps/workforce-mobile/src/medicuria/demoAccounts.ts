/**
 * Demo sign-in on a training server: the staff jobs of the web sign-in page (apps/web/lib/demo-login.mjs, DRAWN_SIGN_IN_GROUPS), in the same
 * groups and order, never a patient. `account` goes to the sign-in service as login_hint. Only a training server honours it; the hospital's
 * server decides whether an account may be opened and what it may do, not this list.
 * `role` is one of the app's twelve older roles where the job has one, otherwise the job's id on the web page. Sonographer, paediatrician and
 * obstetrician have no job of their own on the web page: they open the app's own desk with the account of the radiologist or specialist doctor.
 */
export type DemoJob = { readonly role: string; readonly account: string; readonly en: string; readonly fr: string };
export type DemoGroup = { readonly en: string; readonly fr: string; readonly jobs: readonly DemoJob[] };

export const DEMO_GROUPS: readonly DemoGroup[] = [
  { en: 'Cashier, billing and finance', fr: 'Caisse, facturation et finances', jobs: [
    { role: 'cashier', account: 'jobcashier', en: 'Cashier', fr: 'Caissier ou caissière' },
    { role: 'job-billingandinsuranceofficer', account: 'jobbillingandinsuranceofficer', en: 'Billing officer', fr: 'Agent de facturation' },
    { role: 'job-financemanager', account: 'jobfinancemanager', en: 'Finance manager', fr: 'Responsable financier' },
  ] },
  { en: 'Doctor', fr: 'Médecin', jobs: [
    { role: 'doctor', account: 'jobdoctor', en: 'Doctor', fr: 'Médecin' },
  ] },
  { en: 'Nurse', fr: 'Infirmier ou infirmière', jobs: [
    { role: 'ward_nurse', account: 'jobnurse', en: 'Nurse', fr: 'Infirmier ou infirmière' },
  ] },
  { en: 'Reception', fr: 'Accueil', jobs: [
    { role: 'job-receptionist', account: 'jobreceptionist', en: 'Receptionist', fr: 'Réceptionniste' },
  ] },
  { en: 'Pharmacy', fr: 'Pharmacie', jobs: [
    { role: 'pharmacist', account: 'jobpharmacist', en: 'Pharmacist', fr: 'Pharmacien ou pharmacienne' },
    { role: 'job-pharmacytechnician', account: 'jobpharmacytechnician', en: 'Pharmacy technician', fr: 'Préparateur en pharmacie' },
  ] },
  { en: 'Laboratory', fr: 'Laboratoire', jobs: [
    { role: 'lab', account: 'joblaboratoryscientist', en: 'Laboratory scientist', fr: 'Technicien de laboratoire' },
    { role: 'job-laboratorymanager', account: 'joblaboratorymanager', en: 'Laboratory manager', fr: 'Responsable du laboratoire' },
  ] },
  { en: 'Stock office', fr: 'Magasin', jobs: [
    { role: 'job-storekeeper', account: 'jobstorekeeper', en: 'Storekeeper', fr: 'Magasinier' },
    { role: 'job-procurementofficer', account: 'jobprocurementofficer', en: 'Procurement officer', fr: 'Agent des achats' },
  ] },
  { en: 'Imaging', fr: 'Imagerie', jobs: [
    { role: 'job-radiographer', account: 'jobradiographer', en: 'Radiographer', fr: 'Manipulateur en radiologie' },
    { role: 'radiologist', account: 'jobradiologist', en: 'Radiologist', fr: 'Radiologue' },
    { role: 'sonographer', account: 'jobradiologist', en: 'Sonographer', fr: 'Échographiste' },
  ] },
  { en: 'Human resources', fr: 'Ressources humaines', jobs: [
    { role: 'job-hrofficer', account: 'jobhrofficer', en: 'HR officer', fr: 'Agent des ressources humaines' },
    { role: 'security', account: 'jobgateattendant', en: 'Gate attendant', fr: 'Agent de portail' },
  ] },
  { en: 'Emergency', fr: 'Urgences', jobs: [
    { role: 'nurse', account: 'jobtriagenurse', en: 'Triage nurse', fr: 'Infirmier ou infirmière de triage' },
  ] },
  { en: 'Payroll', fr: 'Paie', jobs: [
    { role: 'job-payrollofficer', account: 'jobpayrollofficer', en: 'Payroll officer', fr: 'Agent de la paie' },
  ] },
  { en: 'Director', fr: 'Direction', jobs: [
    { role: 'job-hospitaldirector', account: 'jobhospitaldirector', en: 'Hospital director', fr: 'Directeur de l’hôpital' },
    { role: 'acting-director', account: 'actingdirector', en: 'Acting director', fr: 'Directeur par intérim' },
  ] },
  { en: 'Theatre', fr: 'Bloc opératoire', jobs: [
    { role: 'job-surgeon', account: 'jobsurgeon', en: 'Surgeon', fr: 'Chirurgien' },
    { role: 'job-anaesthetist', account: 'jobanaesthetist', en: 'Anaesthetist', fr: 'Anesthésiste' },
    { role: 'job-theatrenurse', account: 'jobtheatrenurse', en: 'Theatre nurse', fr: 'Infirmier ou infirmière de bloc opératoire' },
  ] },
  { en: 'Wards and maternity', fr: 'Services et maternité', jobs: [
    { role: 'job-wardmanager', account: 'jobwardmanager', en: 'Ward manager', fr: 'Responsable de service' },
    { role: 'midwife', account: 'midwife', en: 'Midwife', fr: 'Sage-femme' },
  ] },
  { en: 'Administration and IT', fr: 'Administration et informatique', jobs: [
    { role: 'admin', account: 'jobitadministrator', en: 'IT administrator', fr: 'Administrateur informatique' },
    { role: 'job-privacyandauditofficer', account: 'jobprivacyandauditofficer', en: 'Privacy and audit officer', fr: 'Responsable de la confidentialité et de l’audit' },
  ] },
  { en: 'Blood bank and mortuary', fr: 'Banque de sang et morgue', jobs: [
    { role: 'job-bloodbankscientist', account: 'jobbloodbankscientist', en: 'Blood bank scientist', fr: 'Technicien de la banque de sang' },
    { role: 'job-mortuaryattendant', account: 'jobmortuaryattendant', en: 'Mortuary attendant', fr: 'Agent de la morgue' },
  ] },
  { en: 'Insurance, referrals and transport', fr: 'Assurances, références et transport', jobs: [
    { role: 'job-insuranceofficer', account: 'jobinsuranceofficer', en: 'Insurance officer', fr: 'Agent d’assurance' },
    { role: 'job-transportofficer', account: 'jobtransportofficer', en: 'Transport officer', fr: 'Responsable du transport' },
    { role: 'job-driverambulancecrew', account: 'jobdriverambulancecrew', en: 'Driver / ambulance crew', fr: 'Chauffeur ou ambulancier' },
  ] },
  { en: 'Diets, equipment, specialty clinics and analytics', fr: 'Diététique, équipements, consultations spécialisées et statistiques', jobs: [
    { role: 'job-dietitian', account: 'jobdietitian', en: 'Dietitian', fr: 'Diététicien ou diététicienne' },
    { role: 'job-kitchenstaff', account: 'jobkitchenstaff', en: 'Kitchen staff', fr: 'Personnel de cuisine' },
    { role: 'job-biomedicalandfacilitiestechnician', account: 'jobbiomedicalandfacilitiestechnician', en: 'Biomedical and facilities technician', fr: 'Technicien biomédical et des installations' },
    { role: 'job-specialistdoctor', account: 'jobspecialistdoctor', en: 'Specialist doctor', fr: 'Médecin spécialiste' },
    { role: 'pediatrician', account: 'jobspecialistdoctor', en: 'Paediatrician', fr: 'Pédiatre' },
    { role: 'obstetrician', account: 'jobspecialistdoctor', en: 'Obstetrician', fr: 'Obstétricien ou obstétricienne' },
    { role: 'job-statistician', account: 'jobstatistician', en: 'Statistician', fr: 'Statisticien ou statisticienne' },
  ] },
  { en: 'Health programmes', fr: 'Programmes de santé', jobs: [
    { role: 'programme-lead', account: 'programmelead', en: 'Programme lead', fr: 'Responsable de programme' },
  ] },
  { en: 'Records and corrections', fr: 'Dossiers et corrections', jobs: [
    { role: 'job-medicalrecordsofficer', account: 'jobmedicalrecordsofficer', en: 'Medical records officer', fr: 'Agent des dossiers médicaux' },
  ] },
];

export const DEMO_JOBS: readonly DemoJob[] = DEMO_GROUPS.flatMap((g) => g.jobs);
export const demoJob = (role: string): DemoJob | null => DEMO_JOBS.find((j) => j.role === role) ?? null;
