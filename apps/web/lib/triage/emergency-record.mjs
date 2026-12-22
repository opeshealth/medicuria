// What the emergency list and the emergency record say about one patient, decided in one place so the two never disagree.
// Pure functions only (no React, no fetch): unit-tested in tests/emergency_list_and_record_agree.test.mjs.
import {triageNextStep} from "../triage-handoff.mjs";

/** The nurse is assessing. A signed assessment is no longer triage work: that patient waits for the doctor, whether or not a priority is set yet. */
export const BEING_TRIAGED=Object.freeze(["ASSESSING"]);
export const WAITS_DOCTOR=Object.freeze(["ASSESSED","PRIORITIZED","ASSIGNED"]);

const OPEN=new Set(["ARRIVED","WAITING","CALLED","ASSESSING"]);
/**
 * The triage step this patient is at and the screen that does it ("queue": first look, queue, call; "assess": the assessment), or null once the
 * assessment is signed. The person's own right is not known here: the screen that opens, and the service, decide it.
 */
export function triageStepOf(row){
 if(!OPEN.has(row.stage))return null;
 const step=triageNextStep(row,true);
 return {step,screen:step==="start"||step==="continue"?"assess":"queue"};
}
const STEP={
 firstLook:["Do the first look","Faire le premier regard"],enqueue:["Add to the queue","Mettre dans la file"],call:["Call the patient","Appeler le patient"],
 start:["Start the assessment","Commencer l’évaluation"],continue:["Continue the assessment","Continuer l’évaluation"],held:["Open the triage queue","Ouvrir la file de triage"],
};
export const stepWords=(step,lang)=>(STEP[step]??STEP.held)[lang==="fr"?1:0];

/**
 * One order read: ready (with the kinds the service left out and why), denied, signIn or failed. The web also answers 404 when the job has no right.
 * `parse` turns the body into rows, or null when it is not the contract's shape.
 */
export function readOrders(status,body,parse){
 const none=state=>({state,rows:[],missing:[]});
 if(status===401)return none("signIn");
 if(status===403||status===404)return none("denied");
 const rows=status===200?parse(body):null;
 if(!rows)return none("failed");
 return {state:"ready",rows,missing:(Array.isArray(body?.unavailable)?body.unavailable:[]).filter(x=>x&&typeof x.kind==="string").map(x=>({kind:x.kind,reason:String(x.reason??"")}))};
}
const KIND={medication:["Medicines","Médicaments"],lab:["Laboratory","Laboratoire"],imaging:["Imaging","Imagerie"]};
const WHY={forbidden:["your job may not read them","votre poste ne permet pas de les lire"],module_not_authorized:["not switched on at this hospital","non activé dans cet hôpital"]};
const GAP={
 denied:[["Not for your job","Pas pour votre poste"],["Your job may not read the orders of this patient.","Votre poste ne permet pas de lire les prescriptions de ce patient."]],
 signIn:[["Session ended","Session terminée"],["Sign in again to read the orders.","Reconnectez-vous pour lire les prescriptions."]],
 failed:[["Not read","Non lues"],["The orders could not be read: the service did not answer. There may be orders. Open the record again in a moment.","Les prescriptions n’ont pas pu être lues : le service n’a pas répondu. Il peut y en avoir. Rouvrez le dossier dans un instant."]],
};
/** What is not shown and the one reason that is true; null when everything was read. */
export function ordersGap(read,lang){
 const i=lang==="fr"?1:0;
 if(!read)return null;
 if(read.state!=="ready")return {title:GAP[read.state][0][i],why:GAP[read.state][1][i]};
 if(!read.missing.length)return null;
 return {title:["Not shown","Non affichées"][i],why:read.missing.map(m=>(KIND[m.kind]?.[i]??m.kind)+(i?" : ":": ")+(WHY[m.reason]?.[i]??["could not be read","lecture impossible"][i])).join(". ")+"."};
}
