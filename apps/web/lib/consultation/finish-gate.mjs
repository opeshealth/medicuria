/**
 * What must be known before a consultation is finished: the tests ordered at this visit and the critical results still open.
 * A read that failed is named and stops the check; it is never counted as "no orders" or "no critical results".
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

export function finishGate({lab,imaging,critical},patient,encounter){
 const pat=low(patient),enc=low(encounter);
 const l=rowsOf(lab,["orders","items"]),i=notInUse(imaging)?[]:rowsOf(imaging,["items"]),c=rowsOf(critical,["notifications"]);
 const unread=[...(l?[]:["lab"]),...(i?[]:["imaging"]),...(c?[]:["critical"])];
 if(unread.length)return {phase:"failed",unread,tests:0,criticalOpen:0};
 // An order that names no visit is counted, for the laboratory and for imaging alike.
 const here=o=>{const e=low(o.encounterId)??low(o.encounter);return e===null||e===enc;};
 return {phase:"ready",unread,
  tests:l.filter(here).length+i.filter(o=>low(o.patientId)===pat&&here(o)).length,
  criticalOpen:c.filter(n=>low(n.patientId)===pat&&!CLOSED.has(String(n.status??"").toUpperCase())).length};
}
