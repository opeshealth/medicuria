import {JOB_WORDS} from "../facility-configuration/job-words.ts";
import {ANNOUNCEMENT_GROUPS} from "../announcement-groups.ts";

/** The names of the roles that messages are sent to, in English and French. The keys are those of the notification service. */
export const ROLE_NAMES:Record<string,readonly [en:string,fr:string]>={DOCTOR:["Doctor on duty","Médecin de garde"],EMERGENCY_NURSE:["Emergency nurse","Infirmier des urgences"],M06_ON_DUTY_TEAM:["Team for critical vital signs","Équipe pour les constantes critiques"],
 PATIENT_PORTAL_DESK:["Messages from patients","Messages des patients"],CRITICAL_LIMIT_REVIEWER:["Review of critical limits","Revue des seuils critiques"],
 IMAGING_PRICE_REVIEWER:["Price requests from imaging","Demandes de prix de l’imagerie"],TRANSPORT_TEAM:["Emergency ambulance requests","Demandes d’ambulance en urgence"],
 STAFF_EMERGENCY_TEAM:["Announcements: Emergency team","Annonces : Équipe des urgences"],
 RECORDS_OFFICE:["Records office","Bureau des dossiers médicaux"],HOSPITAL_MANAGEMENT:["Hospital management","Direction de l’hôpital"],MAINTENANCE_TEAM:["Maintenance team","Équipe de maintenance"],
 INSURANCE_OFFICER:["Insurance reminders","Rappels des assurances"],REFERRAL_COORDINATOR:["Referral reminders","Rappels des références"],OHN_CONNECTION_ADMIN:["Connection to the health network","Connexion au réseau de santé"]};
/** A role or a job by name. STAFF_ and the code of a group: the announcements of that group. A key the hospital chose itself is written as plain words. */
export function roleName(key:string,lang:"en"|"fr"):string{
 const i=lang==="fr"?1:0,known=ROLE_NAMES[key]??JOB_WORDS[key];
 if(known)return known[i];
 const plain=(code:string)=>code.replaceAll("_"," ").toLowerCase();
 if(key.startsWith("STAFF_"))return ["Announcements: ","Annonces : "][i]+(ANNOUNCEMENT_GROUPS[key.slice(6)]?.[i]??plain(key.slice(6)));
 const words=plain(key.replace(/^(?:M\d{2}|JOB)_/,""));
 return words.charAt(0).toUpperCase()+words.slice(1);
}
