/**
 * What must be known before a consultation is finished: the tests ordered at this visit and the critical results still open.
 * A read that failed is named; it is never counted as "no orders" or "no critical results". It warns and does not stop the doctor.
 * Each read is {status,body}; status 0 means there was no answer.
 */
const isObj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const low=v=>typeof v==="string"?v.toLowerCase():null;
const CLOSED=new Set(["ACKNOWLEDGED","RESOLVED","CLOSED"]);
/** The rows of a good answer; null when it was not a good answer or holds no such list. */
const rowsOf=(read,keys)=>{
 if(read?.status!==200||!isObj(read.body))return null;
 const lists=keys.map(k=>read.body[k]).filter(Array.isArray),list=lists.find(l=>l.length)??lists[0];
 return list&&list.every(isObj)?list:null;
};
/** Imaging is not switched on at this hospital: no request can exist, which is not a failed read. */
const notInUse=read=>read?.status===503&&isObj(read.body)&&[read.body.code,read.body.error].includes("module_not_authorized");

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const said=v=>typeof v==="string"&&v.trim()?v.trim():typeof v==="number"?String(v):"";
/**
 * Open critical results of one patient in a critical/open answer: the result's id and its test, value and unit as the laboratory sent them.
 * null when the answer could not be read (never counted as "none").
 */
export function criticalOpenFor(read,patient){
 const rows=rowsOf(read,["notifications"]),pat=low(patient);
 return rows?rows.filter(n=>low(n.patientId)===pat&&!CLOSED.has(String(n.status??"").toUpperCase()))
  .map(n=>({resultId:low(n.resultId)??"",words:[said(n.analyteCode)||said(n.testCode),said(n.value),said(n.unit)].filter(Boolean).join(" ")})):null;
}
/**
 * Open critical findings of the imaging department for one patient. The id carries a prefix: only laboratory ids may be sent with the finish, and
 * seenResults leaves anything else out. null when the list could not be read. Two hundred rows are all the service sends: more may exist, so a full
 * list without this patient counts as not read.
 */
export function imagingCriticalFor(read,patient){
 if(notInUse(read))return [];
 const rows=rowsOf(read,["items"]),pat=low(patient);
 if(!rows)return null;
 const mine=rows.filter(a=>low(a.patientId)===pat&&!CLOSED.has(String(a.status??"").toUpperCase()))
  .map(a=>({resultId:"imaging:"+(low(a.alertId)??""),words:said(a.procedureDisplay)||said(a.modalityCode)}));
 return mine.length===0&&rows.length>=200?null:mine;
}
/** The result ids sent with the finish once the doctor said "I have seen it": the service writes each one to the audit. At most 50, its own limit. */
export function seenResults(critical){return [...new Set((critical??[]).map(r=>r.resultId).filter(id=>UUID.test(id)))].slice(0,50);}
export function finishGate({lab,imaging,critical,imagingCritical},patient,encounter){
 const pat=low(patient),enc=low(encounter);
 const l=rowsOf(lab,["orders","items"]),i=notInUse(imaging)?[]:rowsOf(imaging,["items"]),c=criticalOpenFor(critical,patient),x=imagingCriticalFor(imagingCritical,patient);
 const unread=[...(l?[]:["lab"]),...(i?[]:["imaging"]),...(c!==null?[]:["critical"]),...(x!==null?[]:["imagingCritical"])];
 // An order that names no visit is counted, for the laboratory and for imaging alike.
 const here=o=>{const e=low(o.encounterId)??low(o.encounter);return e===null||e===enc;};
 // What was read is still told when another part failed.
 return {phase:unread.length?"failed":"ready",unread,
  tests:(l??[]).filter(here).length+(i??[]).filter(o=>low(o.patientId)===pat&&here(o)).length,
  critical:[...(c??[]),...(x??[])]};
}
