/** Staff role-home worklists served by the clinical cell. Read-only GETs; the cell decides scope from the verified bearer, never from the browser.
 * Only page and size cross from the browser, each at most once; the answer is checked against the contract before it is returned. */
import {admission,safeFetch,reject,ok,validUuid} from "./clinical-cell.mjs";

const PAGE=/^(?:0|[1-9][0-9]{0,3})$/,SIZE=/^(?:[1-9][0-9]?|100)$/;
/** page and size from the browser, in the order the cell accepts; null when anything else is present. */
export function pageQuery(url){
 const params=new URL(url).searchParams;
 for(const k of params.keys())if(!["page","size"].includes(k)||params.getAll(k).length!==1)return null;
 const page=params.get("page")??"0",size=params.get("size")??"25";
 if(!PAGE.test(page)||!SIZE.test(size))return null;
 return "page="+page+"&size="+size;
}
const instant=v=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const count=v=>Number.isSafeInteger(v)&&v>=0;
export function validSignaturePage(b){
 return !!b&&Object.keys(b).sort().join(",")==="items,page,size,total"&&Array.isArray(b.items)&&b.items.length<=100&&count(b.page)&&count(b.size)&&count(b.total)&&
  b.items.every(r=>r&&Object.keys(r).sort().join(",")==="encounterId,kind,noteId,patientId,since"&&validUuid(r.patientId)&&validUuid(r.encounterId)&&validUuid(r.noteId)&&["SIGN","COSIGN"].includes(r.kind)&&instant(r.since));
}
/** GET /api/clinical/notes/awaiting-signature -> /api/v1/clinical/notes/awaiting-signature (note.read). */
export async function readNoteSignatureWorklist(request,options={}){
 const query=pageQuery(request.url);
 if(query===null)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"note.read"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,"/api/v1/clinical/notes/awaiting-signature?"+query,scope.staff.bearer,scope.fetcher,{maxBytes:65536});
 if(result.status!==200)return reject(result.status===401?401:result.status===404?404:503,"notes_unavailable");
 if(!validSignaturePage(result.body))return reject(503,"invalid_source_record");
 return ok(result.body);
}

/** Diagnoses of a visit as {display, certainty}; null when the caller may not read diagnoses. */
const validDiagnosisNames=v=>v===null||Array.isArray(v)&&v.length<=100&&v.every(d=>d&&Object.keys(d).sort().join(",")==="certainty,display"&&typeof d.display==="string"&&typeof d.certainty==="string");
/** Signed-today page (V513, contract medicuria-m05-note-signature-worklist-v1 ?scope=signed-today): kind SIGNED and signedAt on every row. */
export function validSignedTodayPage(b){
 return !!b&&Object.keys(b).sort().join(",")==="items,page,size,total"&&Array.isArray(b.items)&&b.items.length<=100&&count(b.page)&&count(b.size)&&count(b.total)&&
  b.items.every(r=>r&&Object.keys(r).filter(k=>k!=="diagnoses").sort().join(",")==="encounterId,kind,noteId,patientId,signedAt,since"&&(!("diagnoses" in r)||validDiagnosisNames(r.diagnoses))&&validUuid(r.patientId)&&validUuid(r.encounterId)&&validUuid(r.noteId)&&r.kind==="SIGNED"&&instant(r.since)&&instant(r.signedAt));
}
/** GET /api/clinical/notes/signed-today -> /api/v1/clinical/notes/awaiting-signature?scope=signed-today (note.read): the notes the signed-in clinician signed today. */
export async function readNotesSignedToday(request,options={}){
 const query=pageQuery(request.url);
 if(query===null)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"note.read"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,"/api/v1/clinical/notes/awaiting-signature?scope=signed-today&"+query,scope.staff.bearer,scope.fetcher,{maxBytes:262144});
 if(result.status!==200)return reject(result.status===401?401:result.status===404?404:503,"notes_unavailable");
 if(!validSignedTodayPage(result.body))return reject(503,"invalid_source_record");
 return ok(result.body);
}

const DAY=/^\d{4}-\d{2}-\d{2}$/;
/** Consultation summary (contract medicuria-m05-consultation-summary-v1): grouped counts only. */
export function validConsultationSummary(b){
 const n=v=>Number.isSafeInteger(v)&&v>=0,s=v=>typeof v==="string"&&v.length>0&&v.length<=200;
 return !!b&&Object.keys(b).sort().join(",")==="consultationsThisWeek,diagnosesThisMonth,monthStart,weekStart,zone"&&s(b.zone)&&DAY.test(b.monthStart)&&DAY.test(b.weekStart)&&
  Array.isArray(b.diagnosesThisMonth)&&b.diagnosesThisMonth.length<=10&&b.diagnosesThisMonth.every(r=>r&&Object.keys(r).sort().join(",")==="code,codeSystem,count,display"&&s(r.code)&&s(r.codeSystem)&&(r.display===null||typeof r.display==="string")&&n(r.count))&&
  Array.isArray(b.consultationsThisWeek)&&b.consultationsThisWeek.length===7&&b.consultationsThisWeek.every(r=>r&&Object.keys(r).sort().join(",")==="count,day"&&DAY.test(r.day)&&n(r.count));
}
/** GET /api/clinical/consultations/summary -> /api/v1/clinical/consultations/summary (note.read). No query crosses. */
export async function readConsultationSummary(request,options={}){
 if(new URL(request.url).search)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"note.read"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,"/api/v1/clinical/consultations/summary",scope.staff.bearer,scope.fetcher,{maxBytes:16384});
 if(result.status!==200)return reject(result.status===401?401:result.status===403?403:result.status===404?404:503,"summary_unavailable");
 if(!validConsultationSummary(result.body))return reject(503,"invalid_source_record");
 return ok(result.body);
}
/** Paged history of the signed-in clinician's own consultations, one row per patient (contract medicuria-m05-consultation-summary-v1, /consultations/history). */
export function validConsultationHistory(b){
 return !!b&&Object.keys(b).sort().join(",")==="items,page,size,total"&&Array.isArray(b.items)&&b.items.length<=100&&count(b.page)&&count(b.size)&&count(b.total)&&
  b.items.every(r=>r&&Object.keys(r).sort().join(",")==="consultations,lastDiagnoses,lastEncounterId,lastReason,lastSignedAt,patientId"&&validUuid(r.patientId)&&validUuid(r.lastEncounterId)&&
   count(r.consultations)&&instant(r.lastSignedAt)&&(r.lastReason===null||typeof r.lastReason==="string")&&validDiagnosisNames(r.lastDiagnoses));
}
/** GET /api/clinical/consultations/summary?view=history -> /api/v1/clinical/consultations/history (note.read). Only page, size and up to 50 patient ids cross, each parameter at most once. */
export async function readConsultationHistory(request,options={}){
 const url=new URL(request.url),asked=url.searchParams.getAll("patients");
 if(asked.length>1||url.searchParams.getAll("view").length>1)return reject(400,"invalid_request");
 url.searchParams.delete("patients");url.searchParams.delete("view");
 const query=pageQuery(url.toString()),patients=asked.length?asked[0].toLowerCase().split(","):[];
 if(query===null||patients.length>50||!patients.every(validUuid))return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"note.read"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,"/api/v1/clinical/consultations/history?"+query+(patients.length?"&patients="+patients.join(","):""),scope.staff.bearer,scope.fetcher,{maxBytes:262144});
 if(result.status!==200)return reject(result.status===401?401:result.status===403?403:result.status===404?404:503,"history_unavailable");
 if(!validConsultationHistory(result.body))return reject(503,"invalid_source_record");
 return ok(result.body);
}
const PROGRESS_KEYS="diagnosis,encounterId,notes,patientId,results,sent,signed",yesNo=v=>v===null||typeof v==="boolean";
/** How far each own consultation in progress has got (contract medicuria-m05-consultation-summary-v1, /consultations/progress): yes, no, or null when the caller may not read the step. */
export function validConsultationProgress(b){
 return !!b&&Object.keys(b).join(",")==="items"&&Array.isArray(b.items)&&b.items.length<=200&&
  b.items.every(r=>r&&Object.keys(r).sort().join(",")===PROGRESS_KEYS&&validUuid(r.patientId)&&validUuid(r.encounterId)&&[r.notes,r.sent,r.results,r.diagnosis,r.signed].every(yesNo));
}
/** GET /api/clinical/consultations/summary?view=progress -> /api/v1/clinical/consultations/progress (note.read). One read for the whole list; nothing of the query crosses. */
export async function readConsultationProgress(request,options={}){
 if(new URL(request.url).search!=="?view=progress")return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"note.read"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,"/api/v1/clinical/consultations/progress",scope.staff.bearer,scope.fetcher,{maxBytes:65536});
 if(result.status!==200)return reject(result.status===401?401:result.status===403?403:result.status===404?404:503,"progress_unavailable");
 if(!validConsultationProgress(result.body))return reject(503,"invalid_source_record");
 return ok(result.body);
}
