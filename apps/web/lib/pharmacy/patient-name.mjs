// Whose medicine this is. A medicine is never given under a title without the patient's name, so the drawer waits for it and says so.
// Pure functions only: unit-tested in tests/pharmacy_patient_name_before_giving.test.mjs.
import {patientNumber} from "../registry/patient-number.mjs";

/** The registry's answer for one patient: a record, null (refused, or no such patient) or undefined (the read failed). */
export function patientNameOf(record){
 if(record===undefined)return {state:"failed",name:""};
 if(record===null)return {state:"refused",name:""};
 const name=typeof record.legalName==="string"?record.legalName.trim().slice(0,120):"";
 // Registered without a name (an unidentified emergency patient): an answer, not a gap. The title says it and care goes on.
 return name?{state:"known",name}:{state:"unrecorded",name:""};
}
const TITLE={reading:["Reading the patient’s name…","Lecture du nom du patient…"],failed:["Patient’s name not read","Nom du patient non lu"],
 refused:["Patient’s name not available","Nom du patient indisponible"],unrecorded:["Patient without a recorded name","Patient sans nom enregistré"]};
export function patientTitle({state,name},ref,lang){
 const short=patientNumber(ref);
 return (state==="known"?name:TITLE[state][lang==="fr"?1:0])+(short?" · "+short:"");
}
const HOLD={
 reading:["Wait: the patient’s name is being read.","Patientez : lecture du nom du patient."],
 failed:["The patient’s name could not be read. Nothing can be given without it. Trying again…","Le nom du patient n’a pas pu être lu. Rien ne peut être remis sans lui. Nouvel essai en cours…"],
 refused:["The patient’s name is not open to you. Nothing can be given without it. Ask reception to check the registration.","Le nom du patient ne vous est pas accessible. Rien ne peut être remis sans lui. Demandez à l’accueil de vérifier l’enregistrement."],
};
/** Why nothing can be given yet; empty once the name is known, or known to be missing from the registration. */
export const holdForName=(state,lang)=>HOLD[state]?.[lang==="fr"?1:0]??"";
