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
 role("nurse","wardnurse",home("M10"),"Nurse","Infirmier ou infirmière"),
 role("triage-nurse","triagenurse",home("M03"),"Triage nurse","Infirmier ou infirmière de triage"),
 role("patient","patient","/portal/patient","Patient","Patient",true),
 role("pharmacist","pharmacist",home("M13"),"Pharmacist","Pharmacien"),
 role("lab-technician","labtech",home("M11"),"Lab technician","Technicien de laboratoire"),
 role("radiographer","imagingtech",home("M12"),"Radiographer","Manipulateur en radiologie"),
 role("radiologist","imagingreporter",home("M12"),"Radiologist","Radiologue"),
 role("receptionist","registrar",home("M01"),"Receptionist","Réceptionniste"),
 role("ward-manager","wardmanager",home("M04"),"Ward manager","Responsable de service"),
 role("admission-approver","admissionapprover",home("M04"),"Admission approver","Approbateur des admissions"),
 role("ward-clerk","wardclerk",home("M04"),"Ward clerk","Secrétaire de service"),
 role("accountant","billing",home("M19"),"Accountant / Billing","Comptable / Facturation"),
 role("cashier","cashier",home("M19"),"Cashier","Caissier(ère)"),
 role("billing-approver","billingapprover",home("M19"),"Billing approver","Approbateur de facturation"),
 role("lab-verifier","labverifier",home("M11"),"Lab result verifier","Valideur de résultats de laboratoire"),
 role("prescription-authorizer","medauthorizer",home("M08"),"Prescription authorizer","Autorisateur de prescriptions"),
 role("dose-witness","marwitness",home("M09"),"Medication dose witness","Témoin d’administration des médicaments"),
 role("hr-manager","hrmanager",home("M24"),"HR manager","Responsable RH"),
 role("procurement","procurement",home("M21"),"Procurement officer","Responsable des achats"),
 role("stores","storekeeper",home("M22"),"Stores","Magasin"),
 role("facilities","facilities",home("M23"),"Facilities / Maintenance","Installations / Maintenance"),
 role("driver","driver",home("M25"),"Driver / Transport","Chauffeur / Transport"),
 role("dietitian","dietitian",home("M26"),"Dietitian","Diététicien"),
 role("mortuary","mortuary",home("M27"),"Mortuary","Morgue"),
 role("facility-admin","orgeditor",home("M29"),"Facility administrator (settings)","Administrateur de l’établissement (paramètres)"),
 role("facility-approver","orgreviewer",home("M29"),"Facility settings approver","Approbateur des paramètres de l’établissement"),
 role("it-admin","itadmin",home("M40"),"IT / Platform administrator","Administrateur informatique / plateforme"),
 role("auditor","auditor",home("M34"),"Auditor","Auditeur"),
 role("programmes-coverage","coveragemaker",home("programmes"),"Programmes coverage officer","Agent de couverture des programmes"),
 role("programmes-finance","financemaker",home("programmes"),"Programmes finance officer","Agent financier des programmes"),
]);
export function demoLoginEnabled(env){
 return env?.MEDICURIA_DEMO_LOGIN==="true"&&
  env?.MEDICURIA_OPS_OIDC_ISSUER?.replace(/\/$/,"")===SYNTHETIC_ISSUER&&
  !env?.MEDICURIA_OIDC_ISSUER;
}
export function demoRole(id){return DEMO_ROLES.find(r=>r.id===id)??null;}
