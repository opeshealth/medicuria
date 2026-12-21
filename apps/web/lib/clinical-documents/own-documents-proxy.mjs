/**
 * Server side of two reads of the clinical cell (contract medicuria-m05-note-signature-worklist-v1, V1177), both on the path the
 * awaiting-signature route already forwards to: scope=mine (every note the signed-in clinician wrote, drafts included) and scope=numbers
 * (the document numbers of one patient). Each query name is checked here, crosses at most once, and none can name another person; the cell
 * decides the facility and the care scope from the verified bearer. The answer is checked against the contract before it is returned.
 */
import {admission,ok,reject,safeFetch,validUuid} from "../clinical-cell.mjs";

const INSTANT=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;
const SHAPES={scope:/^(?:mine|numbers)$/,state:/^(?:all|draft|signed)$/,from:INSTANT,to:INSTANT,
 patient:/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,page:/^(?:0|[1-9][0-9]{0,3})$/,size:/^(?:[1-9][0-9]?|100)$/};
const ALLOWED={mine:["scope","state","from","to","page","size"],numbers:["scope","patient","page","size"]};
/** True when the request asks for one of the two lists; every other query stays with readNoteSignatureWorklist. */
export function asksOwnDocuments(url){const s=new URL(url).searchParams.get("scope");return s==="mine"||s==="numbers";}
/** The query sent on, scope first (the cell reads it there); null when a name or a value is not in the contract. */
export function ownDocumentsQuery(url){
 const q=new URL(url).searchParams,scope=q.get("scope");
 if(scope!=="mine"&&scope!=="numbers"||(scope==="numbers"&&!q.get("patient")))return null;
 const out=["scope="+scope];
 for(const k of new Set(q.keys())){
  const v=q.getAll(k);
  if(!ALLOWED[scope].includes(k)||v.length!==1||!SHAPES[k].test(v[0]))return null;
  if(k!=="scope")out.push(k+"="+v[0]);
 }
 return out.join("&");
}
const count=v=>Number.isSafeInteger(v)&&v>=0,instant=v=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const STATES=[null,"DRAFT","REVIEW","READY","SIGNED","AMENDED","ENTERED_IN_ERROR"];
export function validOwnDocuments(b){
 return !!b&&typeof b==="object"&&Object.keys(b).sort().join(",")==="counts,items,page,size,total"&&count(b.page)&&count(b.size)&&count(b.total)
  &&!!b.counts&&count(b.counts.all)&&count(b.counts.draft)&&count(b.counts.signed)&&Array.isArray(b.items)&&b.items.length<=100
  &&b.items.every(r=>!!r&&Object.keys(r).sort().join(",")==="documentNumber,encounterId,noteId,patientId,signedAt,status,writtenAt"&&validUuid(r.patientId)&&validUuid(r.encounterId)
   &&validUuid(r.noteId)&&count(r.documentNumber)&&STATES.includes(r.status)&&instant(r.writtenAt)&&(r.signedAt===null||instant(r.signedAt)));
}
/** GET /api/clinical/notes/awaiting-signature?scope=mine|numbers (note.read). */
export async function readOwnDocuments(request,options={}){
 const query=ownDocumentsQuery(request.url);
 if(query===null)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"note.read"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,"/api/v1/clinical/notes/awaiting-signature?"+query,scope.staff.bearer,scope.fetcher,{maxBytes:65536});
 if(result.status!==200)return reject(result.status===401?401:result.status===404?404:503,"notes_unavailable");
 if(!validOwnDocuments(result.body))return reject(503,"invalid_source_record");
 return ok(result.body);
}
