/**
 * One reading of the allergy service's answer (M07 summary), shared by every screen and print that shows allergies.
 * Patient safety rule: "no known allergy" is said only when the service states that a complete assessment found none.
 * Not assessed, incomplete, unread, refused or unrecognised answers are "unknown", with the reason, and are shown in words
 * with a warning tone. Nothing here decides care: the services keep their own checks.
 */
const isObj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const INACTIVE_CLINICAL=new Set(["resolved","inactive"]);
const INACTIVE_VERIFICATION=new Set(["refuted","entered-in-error"]);
const low=v=>String(v??"").trim().toLowerCase();

/** Every entry counts as active unless the record says it was resolved, inactive, refuted or entered in error. */
export function activeAllergies(entries){
 return (Array.isArray(entries)?entries:[]).filter(e=>isObj(e)&&!INACTIVE_CLINICAL.has(low(e.clinicalStatus))&&!INACTIVE_VERIFICATION.has(low(e.verificationStatus)));
}

/** The substance of one entry in words; "" when the record names none. */
export function allergyName(entry){
 const s=isObj(entry)&&isObj(entry.substance)?entry.substance:null;
 const text=v=>typeof v==="string"?v.trim():"";
 return s?text(s.display)||text(s.text)||[text(s.system),text(s.code)].filter(Boolean).join(" "):"";
}

/** present | none | unknown (with why). Pass the patient asked for: an answer about someone else is never used. */
export function readAllergySummary(body,patientId){
 const gap=why=>({status:"unknown",why,active:[]});
 if(!isObj(body)||!Array.isArray(body.entries)||!body.entries.every(isObj))return gap("unread");
 if(patientId&&typeof body.patientId==="string"&&low(body.patientId)!==low(patientId))return gap("unread");
 const active=activeAllergies(body.entries);
 if(active.length||body.assessmentState==="HAS_ALLERGIES")return {status:"present",active};
 if(body.assessmentState==="NO_KNOWN_ALLERGIES")return {status:"none",active};
 return gap(body.assessmentState==="NOT_ASSESSED"?"not-assessed":body.assessmentState==="UNKNOWN"?"incomplete":"unread");
}

const GAP={
 reading:["Reading allergies…","Lecture des allergies…"],
 "not-assessed":["Allergies not yet assessed: ask the patient","Allergies non encore évaluées : interroger le patient"],
 incomplete:["Allergy assessment not complete: ask the patient","Évaluation des allergies incomplète : interroger le patient"],
 unread:["Allergies could not be read: this does not mean there are none","Les allergies n’ont pas pu être lues : cela ne veut pas dire qu’il n’y en a pas"],
 denied:["Your role cannot read allergies","Votre rôle ne permet pas de lire les allergies"],
};
/** Why the allergies are not known, in words. Never empty. */
export const allergyGapWords=(why,lang)=>(GAP[why]??["Allergies not verified","Allergies non vérifiées"])[lang==="fr"?1:0];

/** A whole allergy state in words: the substances, "no known allergies", or why it is not known. */
export function allergyWords(state,lang){
 if(state?.status==="present")return state.summary||(lang==="fr"?"Allergies enregistrées : ouvrir le dossier des allergies":"Allergies recorded: open the allergy record");
 if(state?.status==="none")return lang==="fr"?"Aucune allergie connue":"No known allergies";
 return allergyGapWords(state?.why,lang);
}
