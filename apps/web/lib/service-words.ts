/**
 * Words for the code of a hospital service, clinic room or department ("GENERAL_CLINIC"), used where the hospital has not typed a name for it
 * yet. Staff never read a code. The name typed by the hospital always comes first (serviceName in lib/scheduling/client.ts).
 */
import {stateLabel} from "./clinical/server-message.ts";
const WORDS:Record<string,[string,string]>={
 GENERAL_CLINIC:["General clinic","Consultation générale"],GENERAL_MEDICINE:["General medicine","Médecine générale"],GENERAL_CONSULTATION:["General consultation","Consultation générale"],
 OPD:["Outpatients","Consultations externes"],OUTPATIENT:["Outpatients","Consultations externes"],OUTPATIENTS:["Outpatients","Consultations externes"],OUTPATIENT_CLINIC:["Outpatient clinic","Consultations externes"],
 INTERNAL_MEDICINE:["Internal medicine","Médecine interne"],MEDICINE:["Medicine","Médecine"],EMERGENCY:["Emergency","Urgences"],TRIAGE:["Triage","Triage"],
 PEDIATRICS:["Paediatrics","Pédiatrie"],PAEDIATRICS:["Paediatrics","Pédiatrie"],PEDIATRIC_CLINIC:["Paediatric clinic","Consultation de pédiatrie"],PAEDIATRIC_CLINIC:["Paediatric clinic","Consultation de pédiatrie"],
 MATERNITY:["Maternity","Maternité"],ANTENATAL:["Antenatal care","Consultation prénatale"],ANTENATAL_CLINIC:["Antenatal clinic","Consultation prénatale"],GYNAECOLOGY:["Gynaecology","Gynécologie"],GYNECOLOGY:["Gynaecology","Gynécologie"],
 OBSTETRICS:["Obstetrics","Obstétrique"],SURGERY:["Surgery","Chirurgie"],GENERAL_SURGERY:["General surgery","Chirurgie générale"],SURGICAL_CLINIC:["Surgical clinic","Consultation de chirurgie"],
 ORTHOPAEDICS:["Orthopaedics","Orthopédie"],ORTHOPEDICS:["Orthopaedics","Orthopédie"],CARDIOLOGY:["Cardiology","Cardiologie"],DERMATOLOGY:["Dermatology","Dermatologie"],NEUROLOGY:["Neurology","Neurologie"],
 OPHTHALMOLOGY:["Eye clinic","Ophtalmologie"],EYE_CLINIC:["Eye clinic","Ophtalmologie"],ENT:["Ear, nose and throat","ORL"],DENTAL:["Dental care","Soins dentaires"],DENTAL_CLINIC:["Dental clinic","Cabinet dentaire"],
 DIABETES_CLINIC:["Diabetes clinic","Consultation de diabétologie"],VACCINATION:["Vaccination","Vaccination"],PHYSIOTHERAPY:["Physiotherapy","Kinésithérapie"],NUTRITION:["Nutrition","Nutrition"],
 IMAGING:["Imaging","Imagerie"],IMAGING_ROOM:["Imaging room","Salle d’imagerie"],RADIOLOGY:["Radiology","Radiologie"],ULTRASOUND:["Ultrasound","Échographie"],
 LABORATORY:["Laboratory","Laboratoire"],LAB:["Laboratory","Laboratoire"],PHARMACY:["Pharmacy","Pharmacie"],THEATRE:["Theatre","Bloc opératoire"],OPERATING_THEATRE:["Operating theatre","Bloc opératoire"],
 ICU:["Intensive care","Réanimation"],WARD:["Ward","Service d’hospitalisation"],MEDICAL_WARD:["Medical ward","Service de médecine"],SURGICAL_WARD:["Surgical ward","Service de chirurgie"],
 BLOOD_BANK:["Blood bank","Banque de sang"],RECEPTION:["Reception","Accueil"],CASHIER:["Cashier","Caisse"],NURSING:["Nursing","Soins infirmiers"],CLINICAL:["Clinical care","Soins cliniques"],
 HOUSEKEEPING:["Housekeeping","Entretien"],MAINTENANCE:["Maintenance","Maintenance"],ADMINISTRATION:["Administration","Administration"],MORTUARY:["Mortuary","Morgue"],
};
/** Whether these words are known in both languages; otherwise serviceWords only spells the code out. */
const key=(code:string)=>code.trim().toUpperCase().replace(/[\s-]+/g,"_").replace(/^(?:SYNTHETIC|SYN|DEMO)_(?=.)/,"");
export const knownService=(code:unknown):boolean=>typeof code==="string"&&Object.hasOwn(WORDS,key(code));
/** The code in words: "SYNTHETIC_GENERAL_CLINIC" reads "General clinic", in French "Consultation générale". Text that is not a code is returned as it is. */
export function serviceWords(code:unknown,lang:"en"|"fr"):string{
 if(typeof code!=="string"||!code.trim())return "";
 if(knownService(code))return WORDS[key(code)][lang==="fr"?1:0];
 if(!/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(code.trim()))return code; // a short reference such as "OPD2" or a typed name
 return stateLabel(key(code),lang);
}
