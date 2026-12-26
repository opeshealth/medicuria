/**
 * M05 note command BFF (POST). Strict allowlist mirroring NoteActions; scope (tenant, facility, actor,
 * time) is never read from the browser. Fails closed (503 cell_not_integrated) until a trusted clinical
 * cell with LongitudinalHttpHandler production wiring is configured. The backend remains authoritative.
 */
import {csrfMatches} from "./clinical-csrf.mjs";
import {admission,safeFetch,verifyPatient,validUuid,reject,ok} from "./clinical-cell.mjs";
import {authorizeEncounterDisclosure} from "./encounter-disclosure-authorization.mjs";
export const NOTE_COMMANDS=Object.freeze({
 "note.create_draft":{in:["noteId"],cap:[]},
 "note.title_draft":{in:["noteId","title"],cap:[]},
 "note.write_draft":{in:["noteId","body"],cap:[]},
 "note.set_section":{in:["noteId","section","text"],cap:[]},
 "note.remove_section":{in:["noteId","section"],cap:[]},
 "note.add_diagnosis":{in:["noteId","code"],cap:[]},
 "note.remove_diagnosis":{in:["noteId","code"],cap:[]},
 "note.add_problem":{in:["noteId","problemId","text"],cap:[]},
 "note.rename_problem":{in:["noteId","problemId","text"],cap:[]},
 "note.attach_reference":{in:["noteId","reference"],cap:[]},
 "note.detach_reference":{in:["noteId","reference"],cap:[]},
 "note.mark_confidential":{in:["noteId","confidential"],cap:[]},
 "note.request_review":{in:["noteId","reviewerId"],cap:[]},
 "note.reviewer_comment":{in:["noteId","comment"],cap:[]},
 "note.request_revision":{in:["noteId"],cap:[]},
 "note.resume_draft":{in:["noteId"],cap:[]},
 "note.ready_to_sign":{in:["noteId"],cap:[]},
 "note.sign":{in:["noteId"],cap:["note.sign"]},
 "note.request_cosign":{in:["noteId","reviewerId"],cap:[]},
 "note.cosign":{in:["noteId"],cap:["note.cosign"]},
 "note.start_amendment":{in:["noteId","parentId"],cap:[]},
 "note.update_amendment":{in:["noteId","body"],cap:[]},
 "note.sign_amendment":{in:["noteId"],cap:["note.sign"]},
 "note.entered_in_error":{in:["noteId","reason"],cap:["note.error.flag"]}
});
const idFields=new Set(["noteId","parentId","reviewerId"]);
const maxLen={title:160,body:8192,section:80,text:4096,code:128,problemId:64,reference:128,confidential:5,comment:4096,reason:1024};
async function readBounded(request,max){
 if(!request.body)return null;
 const len=request.headers.get("content-length");
 if(len!==null&&(!/^\d{1,6}$/.test(len)||Number(len)>max))return null;
 const reader=request.body.getReader(),chunks=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>max){await reader.cancel();return null;}chunks.push(r.value);}}
 catch{return null;}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let o=0;for(const c of chunks){all.set(c,o);o+=c.length;}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));}catch{return null;}
}
/** Returns a frozen {commandId,expectedRevision,operation,inputs} or null. Unknown/extra members are refused. */
export function parseNoteCommand(v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 if(Object.keys(v).sort().join(",")!=="commandId,expectedRevision,inputs,operation")return null;
 const spec=typeof v.operation==="string"&&Object.hasOwn(NOTE_COMMANDS,v.operation)?NOTE_COMMANDS[v.operation]:null;
 if(!spec||!validUuid(v.commandId)||!Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0||v.expectedRevision>2147483647)return null;
 const i=v.inputs;
 if(!i||typeof i!=="object"||Array.isArray(i)||Object.keys(i).sort().join(",")!==[...spec.in].sort().join(","))return null;
 const out={};
 for(const k of spec.in){
  const x=i[k];
  if(typeof x!=="string"||x.length===0||x.includes("\u0000"))return null;
  if(idFields.has(k)){if(!validUuid(x)||x!==x.toLowerCase())return null;}
  else if(x.length>(maxLen[k]??0))return null;
  if(k==="confidential"&&x!=="true"&&x!=="false")return null;
  out[k]=x;
 }
 return Object.freeze({commandId:v.commandId.toLowerCase(),expectedRevision:v.expectedRevision,operation:v.operation,inputs:Object.freeze(out)});
}
/**
 * Sends one note command (write, sign, correct) to clinical-core. Needs note.write and the command's own right. A 409 means that the note
 * changed or the step is not allowed now, and the author must see it.
 */
export async function writeNoteCommand(request,patientId,encounterId,options={}){
 if(!validUuid(patientId)||!validUuid(encounterId))return reject(400,"invalid_request");
 const env=options.env??process.env;
 const originHeader=request.headers.get("origin");
 let web;
 try{
  const u=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin);
  if(u.username||u.password||u.search||u.hash||u.pathname!=="/"||(u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname))))return reject(503,"web_origin_not_configured");
  web=u.origin;
 }catch{return reject(503,"web_origin_not_configured");}
 if(!originHeader||originHeader!==web)return reject(403,"origin_denied");
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 const cmd=parseNoteCommand(await readBounded(request,32768));
 if(!cmd)return reject(400,"invalid_request");
 const spec=NOTE_COMMANDS[cmd.operation];
 const scope=await admission(request,{...options,capability:"note.write",additionalCapabilities:["patient:view",...spec.cap]});
 if(scope.error)return scope.error;
 if(env.MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE==="1"){
  try{await authorizeEncounterDisclosure(scope.staff,patientId,encounterId,"note",{origin:scope.origin,fetcher:scope.fetcher,nowMs:options.nowMs??Date.now()});}
  catch{return reject(404,"not_found");}
 }
 const patient=await safeFetch(scope.origin,"/api/v1/patients/"+patientId,scope.staff.bearer,scope.fetcher);
 if(patient.status!==200)return reject(patient.status===401?401:patient.status===404?404:503,"patient_unavailable");
 if(!verifyPatient(patient.body,patientId))return reject(503,"invalid_source_record");
 const path="/api/v1/clinical/patients/"+patientId+"/encounters/"+encounterId+"/commands";
 const r=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:"POST",body:cmd,maxBytes:2048,passthroughStatuses:[409,422],refusalCodes:["signing_authority_missing"]});
 // The signature was refused because the signer's own right is not confirmed: said as that, never as a note of somebody else.
 if(r.status===409&&r.code==="signing_authority_missing")return reject(403,"signing_authority_missing");
 // A refused step (stale revision, wrong note state, maker/checker rule) is a conflict the author must see, not an outage.
 if(r.status===409||r.status===422)return reject(409,"state_conflict");
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"clinical_command_unavailable");
 const b=r.body;
 if(Object.keys(b).sort().join(",")!=="auditDigest,replay,revision"||!Number.isSafeInteger(b.revision)||b.revision<1||
    !/^[0-9a-f]{64}$/.test(b.auditDigest)||typeof b.replay!=="boolean")return reject(503,"invalid_source_record");
 return ok({patientId,encounterId,facilityId:scope.staff.facilityId,operation:cmd.operation,revision:b.revision,auditDigest:b.auditDigest,replay:b.replay});
}
