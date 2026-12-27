/**
 * The known hospital services and departments in English and French, by code, and the job titles. No other import than the job words, so the shell can use it on every page.
 */
import {frenchRoleTitle} from "./app-shell/role-titles-fr.mjs";
export const WORDS:Record<string,[string,string]>={
 GENERAL_CLINIC:["General clinic","Consultation générale"],GENERAL_MEDICINE:["General medicine","Médecine générale"],GENERAL_CONSULTATION:["General consultation","Consultation générale"],
 OPD:["Outpatients","Consultations externes"],OUTPATIENT:["Outpatients","Consultations externes"],OUTPATIENTS:["Outpatients","Consultations externes"],OUTPATIENT_CLINIC:["Outpatient clinic","Consultations externes"],
 INTERNAL_MEDICINE:["Internal medicine","Médecine interne"],MEDICINE:["Medicine","Médecine"],EMERGENCY:["Emergency","Urgences"],TRIAGE:["Triage","Triage"],
 PEDIATRICS:["Paediatrics","Pédiatrie"],PAEDIATRICS:["Paediatrics","Pédiatrie"],PEDIATRIC_CLINIC:["Paediatric clinic","Consultation de pédiatrie"],PAEDIATRIC_CLINIC:["Paediatric clinic","Consultation de pédiatrie"],
 MATERNITY:["Maternity","Maternité"],ANTENATAL:["Antenatal care","Consultation prénatale"],ANTENATAL_CLINIC:["Antenatal clinic","Consultation prénatale"],GYNAECOLOGY:["Gynaecology","Gynécologie"],GYNECOLOGY:["Gynaecology","Gynécologie"],
 OBSTETRICS:["Obstetrics","Obstétrique"],SURGERY:["Surgery","Chirurgie"],GENERAL_SURGERY:["General surgery","Chirurgie générale"],SURGICAL_CLINIC:["Surgical clinic","Consultation de chirurgie"],
 ORTHOPAEDICS:["Orthopaedics","Orthopédie"],ORTHOPEDICS:["Orthopaedics","Orthopédie"],CARDIOLOGY:["Cardiology","Cardiologie"],DERMATOLOGY:["Dermatology","Dermatologie"],NEUROLOGY:["Neurology","Neurologie"],
 OPHTHALMOLOGY:["Eye clinic","Ophtalmologie"],EYE_CLINIC:["Eye clinic","Ophtalmologie"],ENT:["Ear, nose and throat","ORL"],DENTAL:["Dental care","Soins dentaires"],DENTAL_CLINIC:["Dental clinic","Cabinet dentaire"],DENTISTRY:["Dental care","Soins dentaires"],
 DIALYSIS:["Dialysis","Dialyse"],NEPHROLOGY:["Kidney clinic","Néphrologie"],PSYCHIATRY:["Mental health","Santé mentale"],MENTAL_HEALTH:["Mental health","Santé mentale"],REHABILITATION:["Rehabilitation","Réadaptation"],
 DIABETES_CLINIC:["Diabetes clinic","Consultation de diabétologie"],VACCINATION:["Vaccination","Vaccination"],PHYSIOTHERAPY:["Physiotherapy","Kinésithérapie"],NUTRITION:["Nutrition","Nutrition"],
 IMAGING:["Imaging","Imagerie"],IMAGING_ROOM:["Imaging room","Salle d’imagerie"],RADIOLOGY:["Radiology","Radiologie"],ULTRASOUND:["Ultrasound","Échographie"],
 LABORATORY:["Laboratory","Laboratoire"],LAB:["Laboratory","Laboratoire"],PHARMACY:["Pharmacy","Pharmacie"],THEATRE:["Theatre","Bloc opératoire"],OPERATING_THEATRE:["Operating theatre","Bloc opératoire"],
 ICU:["Intensive care","Réanimation"],WARD:["Ward","Service d’hospitalisation"],MEDICAL_WARD:["Medical ward","Service de médecine"],SURGICAL_WARD:["Surgical ward","Service de chirurgie"],
 BLOOD_BANK:["Blood bank","Banque de sang"],RECEPTION:["Reception","Accueil"],CASHIER:["Cashier","Caisse"],NURSING:["Nursing","Soins infirmiers"],CLINICAL:["Clinical care","Soins cliniques"],
 HOUSEKEEPING:["Housekeeping","Entretien"],MAINTENANCE:["Maintenance","Maintenance"],ADMINISTRATION:["Administration","Administration"],MORTUARY:["Mortuary","Morgue"],
 // The departments of the staff register, as HR names them.
 NURSING_AND_WARDS:["Nursing and wards","Soins infirmiers et hospitalisation"],SURGERY_AND_THEATRE:["Surgery and theatre","Chirurgie et bloc opératoire"],FINANCE_AND_BILLING:["Finance and billing","Finances et facturation"],
 BIOMEDICAL_AND_FACILITIES:["Biomedical and facilities","Biomédical et installations"],CLINICAL_SERVICES:["Clinical services","Services cliniques"],HUMAN_RESOURCES:["Human resources","Ressources humaines"],
 INFORMATION_TECHNOLOGY:["Information technology","Informatique"],MEDICAL_RECORDS:["Medical records","Dossiers médicaux"],NUTRITION_AND_KITCHEN:["Nutrition and kitchen","Nutrition et cuisine"],
 STORES_AND_PROCUREMENT:["Stores and procurement","Magasin et achats"],TRANSPORT_AND_SECURITY:["Transport and security","Transport et sécurité"],
};
/** Whether these words are known in both languages; otherwise serviceWords only spells the code out. */
export const serviceKey=(code:string)=>code.trim().toUpperCase().replace(/[\s-]+/g,"_").replace(/^(?:SYNTHETIC|SYN|DEMO)_(?=.)/,"");
export const knownService=(code:unknown):boolean=>typeof code==="string"&&Object.hasOwn(WORDS,serviceKey(code));
/** The French names the hospital gave its own departments, by the name in the staff register: filled by the HR client from what the service answers. */
const OWN_FRENCH=new Map<string,string>();
const said=(v:unknown)=>typeof v==="string"?v.trim():"";
/** Keeps the French department names of an HR answer (departments, or the person's own employment). A name taken away is forgotten; an older service names none. */
export function learnFrenchNames(answer:unknown):void{
 const a=answer as {departments?:unknown;items?:unknown;employment?:Record<string,unknown>|null}|null;
 if(!a||typeof a!=="object")return;
 const own=a.employment,rows=[...(Array.isArray(a.departments)?a.departments:[]),...(Array.isArray(a.items)?a.items:[]),...(own?[{name:own.departmentName,...("departmentNameFr" in own?{nameFr:own.departmentNameFr}:{})}]:[])];
 for(const d of rows){
  if(!d||typeof d!=="object"||!said(d.name)||!("nameFr" in d))continue;
  if(said(d.nameFr))OWN_FRENCH.set(said(d.name),said(d.nameFr));else OWN_FRENCH.delete(said(d.name));
 }
}
/** A department as the staff record names it, in the reader's language: the hospital's own French name, else the known one ("General Medicine", "Laboratory department"); else as typed. */
export function departmentName(name:string,lang:"en"|"fr"):string;
export function departmentName(name:string|null|undefined,lang:"en"|"fr"):string|null;
export function departmentName(name:string|null|undefined,lang:"en"|"fr"):string|null{
 if(!name||lang==="en")return name??null;
 const own=OWN_FRENCH.get(name.trim());if(own)return own;
 const known=[name,name.replace(/\s+(?:department|service|unit)$/i,"")].find(knownService);
 return known?WORDS[serviceKey(known)][1]:name;
}
/** A title stored as "English|Français" in the reader's language; any other title as typed. */
export function titleIn(title:string,lang:"en"|"fr"):string{
 const both=title.split("|").map(x=>x.trim());
 return both.length===2&&both[0]&&both[1]?both[lang==="fr"?1:0]:title;
}
/** A job title in the reader's language: the two titles that were stored, else the French name of the job when it is known; else as typed. Display only. */
export function jobTitle(title:string,lang:"en"|"fr"):string;
export function jobTitle(title:string|null|undefined,lang:"en"|"fr"):string|null;
export function jobTitle(title:string|null|undefined,lang:"en"|"fr"):string|null{
 if(!title)return title??null;
 const own=titleIn(title,lang);
 return lang==="fr"&&own===title?frenchRoleTitle(title)??own:own;
}
