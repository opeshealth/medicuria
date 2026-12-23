/**
 * Clinical documents of one patient, brought together from the existing allow-listed BFF reads, newest first:
 * notes of each visit (clinical-core note index), discharges (confirmed ADT outcome of each visit), laboratory reports (orders with
 * verified or amended results), referral letters (referrals that were sent), prescriptions (medication orders past draft).
 * Pure helpers only: no clinical rule, values are shown as recorded. A source whose read fails is reported; it is never turned into
 * "no documents". Imaging reports have no patient-scoped read yet (see IMAGING_GAP).
 */
import {inChart} from "../patients/chart-of.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES=new Set(["DRAFT","REVIEW","READY","SIGNED","AMENDED","ENTERED_IN_ERROR"]);
/** At most this many visits are read, so a long history cannot flood the service. */
export const MAX_VISITS=12;
/** At most this many laboratory orders are opened to find their released results. */
export const MAX_LAB_ORDERS=20;
/** The facility referral list is read in pages of this size, at most MAX_REFERRAL_PAGES pages. */
export const REFERRAL_PAGE=100,MAX_REFERRAL_PAGES=5;
export const TYPES=Object.freeze(["note","lab","imaging","referral","discharge","prescription"]);
/** Referral states reached only after the referral was sent: the letter exists (same list as the P09 print helper). */
export const LETTER_REFERRAL_STATES=Object.freeze(["SENT","ACCEPTED","TRANSFERRED","ATTENDED","CLOSED"]);
/** Imaging: the only list read is the requester's own unacknowledged results inbox, which is not the patient's record. */
export const IMAGING_GAP="GET /api/v1/imaging/patients/{patientId}/reports";
const time=v=>{const t=Date.parse(typeof v==="string"?v:"");return Number.isFinite(t)?t:0;};
const same=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();
const isObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);

/** Signed (signed or amended), in progress (draft, review, ready to sign) or entered in error. */
export function statusGroup(status){
 if(status==="SIGNED"||status==="AMENDED")return "signed";
 if(status==="ENTERED_IN_ERROR")return "error";
 return "progress";
}

/** The patient's visits to read, most recent first. */
export function visitsToRead(rows,patient,max=MAX_VISITS){
 if(!Array.isArray(rows))return [];
 return rows.filter(r=>isObject(r)&&inChart(r,patient)&&UUID.test(r.encounterId??""))
  .sort((a,b)=>(time(b.startedAt)||time(b.updatedAt))-(time(a.startedAt)||time(a.updatedAt)))
  .slice(0,max);
}

/** Rows of one visit's note index; null when the answer is not this patient's and visit's note index. */
export function documentRows(body,patient,visit){
 if(!isObject(body)||!same(body.patientId,patient)||!same(body.encounterId,visit?.encounterId)||!isObject(body.data)||!Array.isArray(body.data.notes))return null;
 const rows=[];
 for(const n of body.data.notes){
  if(!isObject(n)||!UUID.test(n.id??"")||!STATUSES.has(n.status))return null;
  rows.push({key:"note:"+n.id,type:"note",at:visit.startedAt??visit.updatedAt??null,id:n.id,title:typeof n.title==="string"?n.title:"",status:n.status,group:statusGroup(n.status),confidential:n.confidential===true,
   parent:typeof n.parent==="string"&&UUID.test(n.parent)?n.parent:null,encounterId:visit.encounterId,visitStage:typeof visit.stage==="string"?visit.stage:"",
   visitAt:visit.startedAt??visit.updatedAt??null});
 }
 return rows;
}

/** Counts per document type, and "all". */
export function typeCounts(docs){
 const out={all:0,note:0,lab:0,imaging:0,referral:0,discharge:0,prescription:0};
 for(const d of docs??[]){out.all++;if(d.type in out)out[d.type]++;}
 return out;
}
export function filterByType(docs,type){return type==="all"?docs:docs.filter(d=>d.type===type);}

/**
 * Joins the reads of every visit. Each item is {kind:"ok",rows} or {kind:"failed",status}.
 * state: ready (all read), partial (some visits failed), failed / denied / login (none could be read).
 */
export function mergeVisitReads(reads){
 const ok=reads.filter(r=>r.kind==="ok"),failed=reads.filter(r=>r.kind!=="ok");
 const rows=ok.flatMap(r=>r.rows).sort((a,b)=>time(b.visitAt)-time(a.visitAt));
 let state="ready";
 if(failed.length&&!ok.length){
  state=failed.every(f=>f.status===401)?"login":failed.every(f=>f.status===403||f.status===404)?"denied":"failed";
 }else if(failed.length)state="partial";
 return {rows,failed:failed.length,state};
}

/** The opened note; null unless it is the requested document of this patient and visit. */
export function documentDetail(body,patient,encounter,id){
 if(!isObject(body)||!same(body.patientId,patient)||!same(body.encounterId,encounter))return null;
 const n=body.data;
 if(!isObject(n)||!same(n.id,id)||!STATUSES.has(n.status)||typeof n.title!=="string"||typeof n.body!=="string"||!isObject(n.sections))return null;
 if(!Object.values(n.sections).every(v=>typeof v==="string"))return null;
 return n;
}

/** The four sections the note editor writes, with their names in both languages. */
const SECTION_NAMES={history:{en:"History",fr:"Anamnèse"},examination:{en:"Examination",fr:"Examen"},assessment:{en:"Assessment",fr:"Évaluation"},plan:{en:"Plan",fr:"Plan"}};
/** A known section by its name; any other key ("chiefComplaint", "history_of_present_illness") as words. */
export function sectionLabel(key,lang="en"){
 const known=SECTION_NAMES[key];
 if(known)return known[lang==="fr"?"fr":"en"];
 const words=String(key??"").replace(/[_-]+/g," ").replace(/([a-z0-9])([A-Z])/g,"$1 $2").trim().toLowerCase();
 return words?words[0].toUpperCase()+words.slice(1):"";
}

// ---- other sources ----

const str=v=>typeof v==="string"?v.trim():"";
const id=v=>typeof v==="string"&&UUID.test(v)?v.toLowerCase():"";
const latest=(...values)=>values.map(v=>typeof v==="string"&&time(v)?v:null).filter(Boolean).sort((a,b)=>time(b)-time(a))[0]??null;

/** State of one source from the HTTP status of a read that failed. */
export function failureState(status){return status===401?"login":status===403||status===404?"denied":"failed";}

/** Discharge of one visit: only a confirmed outcome of this patient that is not a cancelled admission. */
export function dischargeDoc(body,patient,visit){
 if(!isObject(body)||!same(body.patientId,patient)||body.status!=="CONFIRMED"||body.outcome==="ADMISSION_CANCELLED"||!UUID.test(visit?.encounterId??""))return null;
 return {key:"discharge:"+visit.encounterId,type:"discharge",id:visit.encounterId,encounterId:visit.encounterId,title:"",status:str(body.outcome),
  at:latest(body.confirmedAt,body.proposedAt),visitAt:visit.startedAt??visit.updatedAt??null,
  data:{outcome:str(body.outcome),status:"CONFIRMED",reason:str(body.reason),proposedAt:body.proposedAt??null,proposedBy:id(body.proposedBy),confirmedAt:body.confirmedAt??null,confirmedBy:id(body.confirmedBy)}};
}

/** The patient's laboratory orders, newest first; null when the answer is not an order list. */
export function labOrders(body,patient){
 if(!isObject(body)||!Array.isArray(body.orders))return null;
 return body.orders.filter(o=>isObject(o)&&inChart(o,patient)&&UUID.test(o.orderId??""))
  .sort((a,b)=>time(b.requestedAt)-time(a.requestedAt));
}

const RELEASED=new Set(["VERIFIED","AMENDED"]);
/** One laboratory report: the order with its verified or amended results. undefined: the answer is not a result list; null: nothing released yet. */
export function labReportDoc(order,body){
 if(!isObject(body)||!Array.isArray(body.results))return undefined;
 const results=body.results.filter(r=>isObject(r)&&RELEASED.has(r.status)).map(r=>({
  id:id(r.resultId),testCode:str(r.testCode),analyteCode:str(r.analyteCode),
  value:r.valueNumeric!==null&&r.valueNumeric!==undefined&&r.valueNumeric!==""?String(r.valueNumeric):str(r.valueText),
  unit:str(r.unit),interpretation:str(r.interpretation),status:r.status,
  referenceLower:r.referenceLower??null,referenceUpper:r.referenceUpper??null,
  observedAt:r.observedAt??null,verifiedAt:r.verifiedAt??null,verifiedBy:id(r.verifiedBy)}));
 if(!results.length)return null;
 const tests=Array.isArray(order.testCodes)?order.testCodes.filter(t=>typeof t==="string"):[];
 return {key:"lab:"+order.orderId,type:"lab",id:order.orderId.toLowerCase(),encounterId:id(order.encounterId)||null,title:tests.join(", "),
  status:results.some(r=>r.status==="AMENDED")?"AMENDED":"VERIFIED",
  at:latest(...results.map(r=>r.verifiedAt),order.requestedAt),
  data:{requestedAt:order.requestedAt??null,priority:str(order.priority),indication:str(order.indication),orderedBy:id(order.orderingClinicianId),tests,results}};
}

/** Referral letters of the patient from one page of the facility referral list; null when the answer is not a page. */
export function referralDocs(body,patient){
 if(!isObject(body)||!Array.isArray(body.items))return null;
 return body.items.filter(r=>isObject(r)&&same(r.patient_ref,patient)&&UUID.test(r.id??"")&&LETTER_REFERRAL_STATES.includes(r.status)).map(r=>({
  key:"referral:"+r.id,type:"referral",id:r.id.toLowerCase(),encounterId:null,title:str(r.reason_code),status:r.status,at:latest(r.updated_at,r.created_at),
  data:{recipientFacility:str(r.recipient_facility),reasonCode:str(r.reason_code),urgency:str(r.urgency),createdAt:r.created_at??null,updatedAt:r.updated_at??null,
   responseDeadline:r.response_deadline??null,ownerSide:str(r.owner_side)}}));
}

/** Prescriptions of the patient (medication orders past draft); null when the answer is not an order list. */
export function prescriptionDocs(body,patient){
 if(!isObject(body)||!Array.isArray(body.items))return null;
 return body.items.filter(o=>isObject(o)&&same(o.patientId,patient)&&UUID.test(o.orderId??"")&&typeof o.status==="string"&&o.status!=="DRAFT").map(o=>({
  key:"prescription:"+o.orderId,type:"prescription",id:o.orderId.toLowerCase(),encounterId:null,title:str(o.medication),status:o.status,at:o.updatedAt??null,
  data:{medication:str(o.medication),priority:str(o.priority),prescriberId:id(o.prescriberId),updatedAt:o.updatedAt??null,reviewRequired:o.reviewRequired===true,openStop:o.openStop===true}}));
}

/**
 * Joins the sources. Each source is {type,state,docs} with state ready, partial, limited, failed, denied, login or unavailable.
 * Documents come back newest first; sources that are not "ready" are listed so the screen can say what is missing.
 */
export function combineSources(sources){
 const docs=sources.flatMap(s=>s.docs??[]).sort((a,b)=>time(b.at)-time(a.at)||String(a.key).localeCompare(String(b.key)));
 return {docs,problems:sources.filter(s=>s.state!=="ready").map(s=>({type:s.type,state:s.state}))};
}
