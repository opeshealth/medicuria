import {isPatientNumber,patientOfNumber,shownPatientNumber} from "../registry/patient-number.mjs";
/**
 * Bedside identity for a transfusion (W5-06, W1-06). The patient is identified by scanning the wristband, or by choosing the patient from the
 * registry list when the wristband cannot be read; a raw reference is never typed. The scan is read for the full patient reference it carries:
 * the bare reference, or a label such as "MEDICURIA:PATIENT:<reference>" or a link that ends with it. A scan that carries only the short record
 * number, several references or none at all is not guessed: the nurse scans again or chooses the patient. The service compares the identity
 * with the reservation and records a mismatch as a hard stop; the comparison shown here only helps the nurse see it before saving.
 */
const UUID_ANY=/[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}/gi;
export type WristbandRead={kind:"patient";patientId:string}|{kind:"recordNumberOnly"}|{kind:"unreadable"}|{kind:"empty"};
export function readWristband(scan:string):WristbandRead{
 const raw=scan.trim();
 if(!raw)return {kind:"empty"};
 if(raw.length>512)return {kind:"unreadable"};
 const found=[...new Set((raw.match(UUID_ANY)??[]).map(x=>x.toLowerCase()))];
 if(found.length===1)return {kind:"patient",patientId:found[0]};
 // The whole hospital number printed on the wristband names the patient when this page has read that patient; any other number is not guessed.
 const numbered=found.length===0?patientOfNumber(raw):null;
 if(numbered)return {kind:"patient",patientId:numbered};
 if(found.length===0&&(isPatientNumber(raw)||/^[A-F0-9]{8}$/i.test(raw)))return {kind:"recordNumberOnly"};
 return {kind:"unreadable"};
}
/** The hospital patient number shown beside the name (same rule as reception). */
export const shortRecord=(patientId:string)=>shownPatientNumber(patientId);
/** A blood product in words: a page never shows the service's code. An unknown code is shown without its underscores. */
const PRODUCTS:Record<string,{en:string;fr:string}>={WHOLE_BLOOD:{en:"Whole blood",fr:"Sang total"},PACKED_RED_CELLS:{en:"Red cells",fr:"Culot globulaire"},PLASMA:{en:"Plasma",fr:"Plasma"},PLATELETS:{en:"Platelets",fr:"Plaquettes"}};
export const productWords=(code:unknown,lang:"en"|"fr"):string=>{const c=typeof code==="string"?code:"";return PRODUCTS[c]?.[lang]??c.replaceAll("_"," ");};
/** The bag number read at the bedside. Small letters or a space typed for this same bag are not another bag: sent as typed they would be recorded as a mismatch
 * and stop the transfusion for good. Any other number is sent as read, so a wrong bag is still recorded. */
export const bagAsRead=(typed:string,bag:string):string=>{const v=typed.trim().replace(/\s+/g,"-");return v.toUpperCase()===bag.toUpperCase()?bag:v;};
/** "match" only when the full references are equal; the record number alone never decides. */
export function compareIdentity(reserved:string|null|undefined,scanned:string|null|undefined):"match"|"mismatch"|"unknown"{
 if(!reserved||!scanned)return "unknown";
 return reserved.toLowerCase()===scanned.toLowerCase()?"match":"mismatch";
}
