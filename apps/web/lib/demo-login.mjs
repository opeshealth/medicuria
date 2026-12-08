/**
 * Demo sign-in catalogue for the synthetic stack. Each role names one seeded persona of deploy/synthetic; the persona's grants live only in that seed.
 * Off unless MEDICURIA_DEMO_LOGIN is exactly "true" AND the OIDC issuer is exactly the synthetic one AND no production identity issuer is configured.
 */
export const SYNTHETIC_ISSUER="https://oidc-synthetic.test";
const role=(id,persona,home,en,fr,portal=false)=>Object.freeze({id,persona,home,portal,en,fr});
// Staff land on the role home (G-S04); the area orders that role's own work first.
import {homePath as home} from "./app-shell/workforce-routes.mjs";
export const DEMO_ROLES=Object.freeze([
 role("doctor","clinician",home("M05"),"Doctor","Médecin"),
 role("emergency-physician","clinician",home("M03"),"Emergency physician","Médecin urgentiste"),
 role("surgeon","clinician",home("M14"),"Surgeon","Chirurgien"),
 role("specialty-physician","clinician",home("M17"),"Specialty physician","Médecin spécialiste"),
 role("nurse","wardnurse",home("M10"),"Nurse","Infirmier ou infirmière"),
 role("triage-nurse","triagenurse",home("M03"),"Triage nurse","Infirmier ou infirmière de triage"),
 role("patient","patient","/portal/patient","Patient","Patient",true),
 role("pharmacist","pharmacist",home("M13"),"Pharmacist","Pharmacien"),
 role("pharmacy-technician","pharmtech",home("M13"),"Pharmacy technician","Technicien en pharmacie"),
 role("stock-approver","pharmacychecker",home("M13"),"Pharmacy stock approver","Approbateur du stock de pharmacie"),
 role("lab-technician","labtech",home("M11"),"Lab technician","Technicien de laboratoire"),
 role("radiographer","imagingtech",home("M12"),"Radiographer","Manipulateur en radiologie"),
 role("radiologist","imagingreporter",home("M12"),"Radiologist","Radiologue"),
 role("radiologist-verifier","imagingverifier",home("M12"),"Radiologist (report verifier)","Radiologue (vérificateur de comptes rendus)"),
 role("receptionist","registrar",home("M01"),"Receptionist","Réceptionniste"),
 role("identity-verifier","identityadmin",home("M01"),"Identity verifier (second person)","Vérificateur d’identité (seconde personne)"),
 role("ward-manager","wardmanager",home("M04"),"Ward manager","Responsable de service"),
 role("admission-approver","admissionapprover",home("M01"),"Admission approver","Approbateur des admissions"),
 role("ward-clerk","wardclerk",home("M04"),"Ward clerk","Secrétaire de service"),
 role("accountant","billing",home("M19"),"Accountant / Billing","Comptable / Facturation"),
 role("cashier","cashier",home("M19"),"Cashier","Caissier(ère)"),
 role("billing-approver","billingapprover",home("M19"),"Billing approver","Approbateur de facturation"),
 role("lab-verifier","labverifier",home("M11"),"Lab result verifier","Valideur de résultats de laboratoire"),
 role("lab-config-maker","labconfigmaker",home("M11"),"Laboratory settings proposer","Proposeur des paramètres du laboratoire"),
 role("lab-config-checker","labconfigchecker",home("M11"),"Laboratory settings approver","Approbateur des paramètres du laboratoire"),
 role("prescription-authorizer","medauthorizer",home("M08"),"Prescription authorizer","Autorisateur de prescriptions"),
 role("dose-witness","marwitness",home("M09"),"Medication dose witness","Témoin d’administration des médicaments"),
 role("hr-manager","hrmanager",home("M24"),"HR manager","Responsable RH"),
 role("hr-officer","hrofficer",home("M24"),"HR officer","Agent RH"),
 role("hr-approver","hrapprover",home("M24"),"HR approver","Approbateur RH"),
 role("roster-planner","rosterplanner",home("M24"),"Roster planner","Planificateur des plannings"),
 role("roster-reviewer","rosterreviewer",home("M24"),"Roster reviewer (publishes the roster)","Relecteur des plannings (publie le planning)"),
 role("payroll-officer","payrollofficer",home("M24"),"Payroll officer","Agent de paie"),
 role("payroll-approver","payrollapprover",home("M24"),"Payroll approver","Approbateur de paie"),
 role("procurement","procurement",home("M21"),"Procurement officer","Responsable des achats"),
 role("stores","storekeeper",home("M22"),"Stores","Magasin"),
 role("facilities","facilities",home("M23"),"Facilities / Maintenance","Installations / Maintenance"),
 role("driver","driver",home("M25"),"Driver / Transport","Chauffeur / Transport"),
 role("dietitian","dietitian",home("M26"),"Dietitian","Diététicien"),
 role("blood-bank-technician","bloodtech",home("M15"),"Blood bank technician","Technicien de la banque de sang"),
 role("blood-bank-reviewer","bloodscreenreviewer",home("M15"),"Blood bank screening reviewer","Réviseur du dépistage de la banque de sang"),
 role("transfusion-nurse","transfusionnurse",home("M15"),"Transfusion nurse","Infirmier ou infirmière de transfusion"),
 role("transfusion-physician","transfusionphysician",home("M15"),"Transfusion reaction reviewer","Réviseur des réactions transfusionnelles"),
 role("mortuary","mortuary",home("M27"),"Mortuary","Morgue"),
 role("hospital-director","analyticsviewer",home("management"),"Hospital director","Directeur de l’hôpital"),
 role("statistician","analyticsviewer",home("M28"),"Statistician","Statisticien"),
 role("statistics-approver","analyticschecker",home("M28"),"Statistics report approver","Approbateur des rapports statistiques"),
 role("statistics-submitter","orgeditor",home("M28"),"Statistics report submitter","Responsable de la transmission des rapports"),
 role("facility-admin","orgeditor",home("M29"),"Facility administrator (settings)","Administrateur de l’établissement (paramètres)"),
 role("facility-approver","orgreviewer",home("M29"),"Facility settings approver","Approbateur des paramètres de l’établissement"),
 role("evidence-requester","evidencerequester",home("M29"),"Change evidence requester (settings)","Demandeur de preuves de changement (paramètres)"),
 role("evidence-issuer","evidenceissuer",home("M29"),"Change evidence issuer (settings)","Émetteur de preuves de changement (paramètres)"),
 role("it-admin","itadmin",home("M39"),"IT / Platform administrator","Administrateur informatique / plateforme"),
 role("reliability-approver","reliabilityapprover",home("M40"),"IT incident and backup verifier","Vérificateur des incidents et sauvegardes informatiques"),
 role("auditor","auditor",home("M34"),"Auditor","Auditeur"),
 role("audit-reviewer","auditreviewer",home("M34"),"Audit reviewer","Réviseur d’audit"),
 role("programmes-coverage","coveragemaker",home("programmes"),"Programmes coverage officer","Agent de couverture des programmes"),
 role("programmes-finance","financemaker",home("programmes"),"Programmes finance officer","Agent financier des programmes"),
 role("programmes-surveillance","surveillancemaker",home("programmes"),"Disease surveillance officer","Agent de surveillance épidémiologique"),
 role("portal-support","portalsupport",home("M18"),"Patient portal support officer (invites accounts)","Agent d’assistance du portail patient (invite les comptes)"),
 role("portal-verifier","portalverifier",home("M18"),"Patient portal identity verifier","Vérificateur d’identité du portail patient"),
 role("portal-activator","portalactivator",home("M18"),"Patient portal account activator (third person)","Activateur des comptes du portail patient (troisième personne)"),
 role("payer-configurer","payeradmin",home("M20"),"Insurance payer setup","Configuration des assureurs"),
 role("payer-activator","payeractivator",home("M20"),"Insurance payer approver","Approbateur des assureurs"),
 role("claims-adjudicator","claimsadjudicator",home("M20"),"Claims adjudicator","Évaluateur des demandes de remboursement"),
 role("adjudication-checker","adjudicationchecker",home("M20"),"Adjudication checker","Vérificateur des décisions de remboursement"),
]);
export function demoLoginEnabled(env){
 return env?.MEDICURIA_DEMO_LOGIN==="true"&&
  env?.MEDICURIA_OPS_OIDC_ISSUER?.replace(/\/$/,"")===SYNTHETIC_ISSUER&&
  !env?.MEDICURIA_OIDC_ISSUER;
}
export function demoRole(id){return DEMO_ROLES.find(r=>r.id===id)??null;}
