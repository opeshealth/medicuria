/**
 * What was billed, in words, by the kind the charge carries (sourceKind). The words are those of the patient's bill ("folios.src..." in i18n.ts; a test
 * keeps the two the same); they stand here alone so that the director's pages do not load the whole billing dictionary.
 */
import {serviceWords} from "../service-words.ts";
const KIND:Record<string,readonly [string,string]>={
 BED_DAY:["Bed & ward stays","Lits & nuitées"],
 WARD_ROUND:["Ward rounds","Visites de garde"],
 EMAR_DOSE:["eMAR doses","Doses eMAR"],
 NURSING_TASK:["Nursing acts","Soins infirmiers"],
 MEDICATION:["Pharmacy","Pharmacie"],
 LAB_TEST:["Laboratory","Laboratoire"],
 IMAGING:["Imaging","Imagerie"],
 CLINICAL:["Clinical & orders","Actes & commandes"],
 PROCEDURE:["Theatre procedures","Interventions au bloc"],
 DISPENSE:["Pharmacy dispensing","Délivrance pharmacie"],
 CONSULTATION:["Consultations","Consultations"],
 REGISTRATION:["Registration","Enregistrement"],
 BED:["Bed assignment","Attribution de lit"],
 TRIAGE_ARRIVAL:["Consultation fee","Frais de consultation"],
 BIRTH:["Births","Accouchements"],
 ANTENATAL:["Antenatal visits","Consultations prénatales"],
 SPECIALTY:["Specialty sessions","Séances de spécialité"],
 TRANSFUSION:["Blood transfusions","Transfusions sanguines"],
 AMBULANCE:["Ambulance","Ambulance"],
 MORTUARY:["Mortuary","Morgue"],
 PHYSIOTHERAPY:["Physiotherapy","Kinésithérapie"],
 MANUAL:["Added by hand","Ajouté à la main"]};
/** A kind that is not known is spelled out in words, never shown as a code. */
export const chargeKind=(kind:unknown,lang:"en"|"fr"):string=>{const k=String(kind??"");return Object.hasOwn(KIND,k)?KIND[k][lang==="fr"?1:0]:serviceWords(k,lang)||"—";};
/** The department that carries a budget: a code of a known service in words in both languages, a name typed by the hospital as typed. */
export const costCentreName=(centre:unknown,lang:"en"|"fr"):string=>serviceWords(centre,lang);
