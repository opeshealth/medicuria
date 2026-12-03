/**
 * Demo sign-in catalogue for the synthetic stack. Each role names one seeded persona of deploy/synthetic; the persona's grants live only in that seed.
 * Off unless MEDICURIA_DEMO_LOGIN is exactly "true" AND the OIDC issuer is exactly the synthetic one AND no production identity issuer is configured.
 */
export const SYNTHETIC_ISSUER="https://oidc-synthetic.test";
const role=(id,persona,home,en,fr,portal=false)=>Object.freeze({id,persona,home,portal,en,fr});
const clinical=screen=>"/workforce/clinical/"+screen;
export const DEMO_ROLES=Object.freeze([
 role("doctor","clinician",clinical("M05-S01"),"Doctor","Médecin"),
 role("nurse","marnurse",clinical("M09-S01"),"Nurse","Infirmier ou infirmière"),
 role("patient","patient","/portal/patient","Patient","Patient",true),
 role("pharmacist","pharmacist",clinical("M13-S01"),"Pharmacist","Pharmacien"),
 role("lab-technician","labtech",clinical("M11-S01"),"Lab technician","Technicien de laboratoire"),
 role("radiographer","imagingtech",clinical("M12-S01"),"Radiographer","Manipulateur en radiologie"),
 role("receptionist","registrar",clinical("M01-S01"),"Receptionist","Réceptionniste"),
 role("ward-manager","wardmanager",clinical("M04-S01"),"Ward manager","Responsable de service"),
 role("accountant","billing","/workforce/revenue/billing","Accountant / Billing","Comptable / Facturation"),
 role("hr-manager","hrmanager","/workforce/hr","HR manager","Responsable RH"),
 role("procurement","procurement","/workforce/operations/M21","Procurement officer","Responsable des achats"),
 role("stores","storekeeper","/workforce/operations/M22","Stores","Magasin"),
 role("facilities","facilities","/workforce/operations/M23","Facilities / Maintenance","Installations / Maintenance"),
 role("driver","driver","/workforce/operations/M25","Driver / Transport","Chauffeur / Transport"),
 role("dietitian","dietitian","/workforce/nutrition","Dietitian","Diététicien"),
 role("mortuary","mortuary","/workforce/mortuary","Mortuary","Morgue"),
 role("it-admin","itadmin","/workforce/reliability","IT / Platform administrator","Administrateur informatique / plateforme"),
 role("auditor","auditor","/workforce/audit","Auditor","Auditeur"),
]);
export function demoLoginEnabled(env){
 return env?.MEDICURIA_DEMO_LOGIN==="true"&&
  env?.MEDICURIA_OPS_OIDC_ISSUER?.replace(/\/$/,"")===SYNTHETIC_ISSUER&&
  !env?.MEDICURIA_OIDC_ISSUER;
}
export function demoRole(id){return DEMO_ROLES.find(r=>r.id===id)??null;}
