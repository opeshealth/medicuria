// The doctor's view of the whole registered patient (owner flow 2026-12-09, step 5). Pure parsers and URL builders, unit tested without a browser.
// Each read answers one of: ready, denied, off (module not switched on), unavailable. Only a recognisable answer is "ready"; nothing failed is
// ever shown as "none recorded". Only identifiers go in a path; no name, birth date or contact is put in a URL.

import {allergyName,readAllergySummary} from "../allergies/allergy-reading.mjs";
import {SEX_WORDS} from "../registry/sex-words.mjs";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.trim()?v.trim():null;
const list=v=>Array.isArray(v)?v.filter(isObj):null;

/** The summary read for a queue entry (preferred) or a visit; null when neither id is a UUID. */
export function summaryUrl({entryId,encounterId}={}){
 if(typeof entryId==="string"&&UUID.test(entryId))return "/api/clinical/triage/consultation-patient/entry/"+entryId.toLowerCase();
 if(typeof encounterId==="string"&&UUID.test(encounterId))return "/api/clinical/triage/consultation-patient/encounter/"+encounterId.toLowerCase();
 return null;
}
export const allergyUrl=patientId=>typeof patientId==="string"&&UUID.test(patientId)?"/api/allergies/proxy/summary/"+patientId.toLowerCase():null;

/** HTTP status to a phase for a failed read. */
export function failedPhase(status){
 if(status===401)return "login";
 if(status===403)return "denied";
 if(status===404)return "none";
 return "unavailable";
}

/** The clinical-core answer, or null when it is not recognisable (or not for the expected patient: wrong-patient check). */
export function parseSummary(body,expectedPatientId){
 if(!isObj(body)||typeof body.patientId!=="string"||!UUID.test(body.patientId)||!isObj(body.demographics))return null;
 if(expectedPatientId&&body.patientId.toLowerCase()!==String(expectedPatientId).toLowerCase())return null;
 const d=body.demographics;
 const group=(v,map)=>{const l=list(v);return l===null?null:l.map(map);};
 return {
  patientId:body.patientId.toLowerCase(),
  demographics:{legalName:str(d.legalName),dateOfBirth:str(d.dateOfBirth),ageYears:Number.isInteger(d.ageYears)?d.ageYears:null,ageEstimated:d.ageEstimated===true,
   administrativeSex:str(d.administrativeSex),language:str(d.language),identityStatus:str(d.identityStatus)},
  attributesStatus:["available","not_configured","outside_care_scope","unavailable"].includes(body.attributesStatus)?body.attributesStatus:"unavailable",
  occupations:group(body.occupations,o=>str(o.value))?.filter(Boolean)??null,
  addresses:group(body.addresses,a=>["line1","line2","locality","region","postalCode","country"].map(k=>str(a[k])).filter(Boolean).join(", "))?.filter(Boolean)??null,
  contacts:group(body.contacts,c=>({use:str(c.use),labelEn:str(c.labelEn),labelFr:str(c.labelFr),value:str(c.value)}))?.filter(c=>c.value)??null,
  identifiers:group(body.identifiers,i=>({type:str(i.type),labelEn:str(i.labelEn),labelFr:str(i.labelFr),value:str(i.value),issuer:str(i.issuer)}))?.filter(i=>i.value)??null,
  aliases:group(body.aliases,a=>str(a.value))?.filter(Boolean)??null,
 };
}

/** M07 allergy summary: assessment state and substances, or null when unrecognisable. */
export function parseAllergies(body){
 const read=readAllergySummary(body);
 // An answer without a readable list, or with a state nobody defined, is not an answer; an active allergy always wins over "none known".
 if(read.status==="unknown"&&read.why==="unread")return null;
 return {state:read.status==="present"?"HAS_ALLERGIES":body.assessmentState,items:read.active.map(e=>({substance:allergyName(e)||null,criticality:str(e.criticality),
  verification:str(e.verificationStatus)})).filter(e=>e.substance)};
}

/** M20 coverages of the patient: payer, policy and member references, period and status; payer names from the payer list when readable. */
export function parseCoverages(rows,payers){
 if(!Array.isArray(rows))return null;
 const names=new Map((Array.isArray(payers)?payers:[]).filter(isObj).map(p=>[String(p.id),str(p.name)]));
 return rows.filter(isObj).map(r=>({id:String(r.id??""),payer:str(r.payer_name)??names.get(String(r.payer_id))??null,policyRef:str(r.policy_ref),memberRef:str(r.member_ref),
  from:str(r.coverage_from),to:str(r.coverage_to),status:str(r.status)})).filter(r=>r.id);
}

/** A contact's governed label in the reader's language, or its code when the hospital gave no label. */
export const contactLabel=(c,lang)=>(lang==="fr"?c.labelFr??c.labelEn:c.labelEn??c.labelFr)??c.use??"";

/** The day's queue number of a row as text, or null. The queue read sends it as a JSON number (V484); a printed ticket may carry a text number. */
export function queueNumberText(entry){
 if(!isObj(entry))return null;
 return Number.isInteger(entry.queueNumber)&&entry.queueNumber>0?String(entry.queueNumber):str(entry.queueNumber);
}
/**
 * Whether a queue row already says who the patient is, so Call and Start may be pressed: the name has been read (or is known to be
 * unavailable), or the row shows the day's queue number, which is what the doctor calls. While neither is there the row is not acted on.
 */
export function rowIdentified(entry,nameLoading){
 return !nameLoading||queueNumberText(entry)!==null;
}

/** Biological sex: male or female only. A missing or any other value is left out of the row, never shown as a sex. */
const SEX=SEX_WORDS;
/**
 * The facts a doctor's queue row shows next to the name (owner flow 2026-12-09, step 5): queue number, age, sex. Each part is left out when the
 * server did not send it (a registry outage never prints a wrong value). Waiting time and priority are shown by the row itself.
 */
export function queueRowFacts(entry,lang){
 if(!isObj(entry))return "";
 const fr=lang==="fr",parts=[];
 const number=queueNumberText(entry);
 if(number)parts.push((fr?"N°\u00a0":"No. ")+number);
 if(Number.isInteger(entry.ageYears)&&entry.ageYears>=0)parts.push(entry.ageYears+(fr?" ans":" yrs")+(entry.ageEstimated===true?(fr?" (estimé)":" (est.)"):""));
 const sex=str(entry.administrativeSex)?.toLowerCase();
 if(sex&&Object.hasOwn(SEX,sex))parts.push(SEX[sex][fr?1:0]);
 return parts.join(" · ");
}
