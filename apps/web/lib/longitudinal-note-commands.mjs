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
/** The checks of the request itself, before anybody is asked anything: the web origin, the CSRF pair and the kind of body. Null when it may go on. */
function refusedRequest(request,env){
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
 return null;
}
/**
 * The person, then the disclosure decision for this visit, then the patient: in that order, each only after the one before was accepted. Gives
 * {error} with the answer to send, or the scope and the instant the disclosure decision ends (null where disclosure control is off).
 */
async function openVisit(request,patientId,encounterId,options,env,rights){
 const scope=await admission(request,{...options,capability:"note.write",additionalCapabilities:["patient:view",...rights]});
 if(scope.error)return {error:scope.error};
 let until=null;
 if(env.MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE==="1"){
  try{until=(await authorizeEncounterDisclosure(scope.staff,patientId,encounterId,"note",{origin:scope.origin,fetcher:scope.fetcher,nowMs:options.nowMs??Date.now()})).expiresAt;}
  catch{return {error:reject(404,"not_found")};}
 }
 const patient=await safeFetch(scope.origin,"/api/v1/patients/"+patientId,scope.staff.bearer,scope.fetcher);
 if(patient.status!==200)return {error:reject(patient.status===401?401:patient.status===404?404:503,"patient_unavailable")};
 if(!verifyPatient(patient.body,patientId))return {error:reject(503,"invalid_source_record")};
 return {scope,until};
}
/** One command to clinical-core. Gives {status:200,revision,auditDigest,replay}, or the status and code of the refusal as the browser is told it. */
async function sendCommand(scope,patientId,encounterId,cmd){
 const path="/api/v1/clinical/patients/"+patientId+"/encounters/"+encounterId+"/commands";
 const r=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:"POST",body:cmd,maxBytes:2048,passthroughStatuses:[409,422],refusalCodes:["signing_authority_missing"]});
 // The signature was refused because the signer's own right is not confirmed: said as that, never as a note of somebody else.
 if(r.status===409&&r.code==="signing_authority_missing")return {status:403,code:"signing_authority_missing"};
 // A refused step (stale revision, wrong note state, maker/checker rule) is a conflict the author must see, not an outage.
 if(r.status===409||r.status===422)return {status:409,code:"state_conflict"};
 if(r.status!==200)return {status:r.status===401?401:r.status===404?404:503,code:"clinical_command_unavailable"};
 const b=r.body;
 if(Object.keys(b).sort().join(",")!=="auditDigest,replay,revision"||!Number.isSafeInteger(b.revision)||b.revision<1||
    !/^[0-9a-f]{64}$/.test(b.auditDigest)||typeof b.replay!=="boolean")return {status:503,code:"invalid_source_record"};
 return {status:200,revision:b.revision,auditDigest:b.auditDigest,replay:b.replay};
}
/**
 * Sends one note command (write, sign, correct) to clinical-core. Needs note.write and the command's own right. A 409 means that the note
 * changed or the step is not allowed now, and the author must see it.
 */
export async function writeNoteCommand(request,patientId,encounterId,options={}){
 if(!validUuid(patientId)||!validUuid(encounterId))return reject(400,"invalid_request");
 const env=options.env??process.env;
 const refused=refusedRequest(request,env);
 if(refused)return refused;
 const cmd=parseNoteCommand(await readBounded(request,32768));
 if(!cmd)return reject(400,"invalid_request");
 const visit=await openVisit(request,patientId,encounterId,options,env,NOTE_COMMANDS[cmd.operation].cap);
 if(visit.error)return visit.error;
 const r=await sendCommand(visit.scope,patientId,encounterId,cmd);
 if(r.status!==200)return reject(r.status,r.code);
 return ok({patientId,encounterId,facilityId:visit.scope.staff.facilityId,operation:cmd.operation,revision:r.revision,auditDigest:r.auditDigest,replay:r.replay});
}
/** At most this many commands in one sequence: create, title, text and signature of one document. */
export const NOTE_SEQUENCE_MAX=4;
/**
 * Returns the frozen commands of {commands:[...]} or null. One to four commands, each as parseNoteCommand accepts it, with different ids and each
 * at the revision the one before leaves behind (first, first+1, ...): a sequence is the steps of one form, never a free list.
 */
export function parseNoteCommandSequence(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).join(",")!=="commands")return null;
 const list=v.commands;
 if(!Array.isArray(list)||list.length<1||list.length>NOTE_SEQUENCE_MAX)return null;
 const out=list.map(parseNoteCommand);
 if(out.some(c=>!c)||new Set(out.map(c=>c.commandId)).size!==out.length)return null;
 if(out.some((c,i)=>c.expectedRevision!==out[0].expectedRevision+i))return null;
 return Object.freeze(out);
}
/**
 * The steps of one form (create, title, text, sign) in ONE call of the browser. The person, the disclosure decision and the patient are checked
 * once for the call, exactly as for a single command and in the same order; nothing of it is kept for a later call. Every command is still its
 * own request to clinical-core, which checks the right, the note and the revision and writes its own audit record. The sequence stops at the first
 * step that is not accepted: the steps before it are saved and are said, the refusal is said with its step, and nothing after it is sent. A step
 * whose own right the person lacks (note.sign) is refused there as it would be alone (404), after the text before it was saved.
 */
export async function writeNoteCommandSequence(request,patientId,encounterId,options={}){
 if(!validUuid(patientId)||!validUuid(encounterId))return reject(400,"invalid_request");
 const env=options.env??process.env;
 const refused=refusedRequest(request,env);
 if(refused)return refused;
 const commands=parseNoteCommandSequence(await readBounded(request,65536));
 if(!commands)return reject(400,"invalid_request");
 const started=Date.now();
 const visit=await openVisit(request,patientId,encounterId,options,env,[]);
 if(visit.error)return visit.error;
 const steps=[];let stopped=null;
 for(const [step,cmd] of commands.entries()){
  if(!NOTE_COMMANDS[cmd.operation].cap.every(c=>visit.scope.staff.capabilities.includes(c))){stopped={step,status:404,code:"not_found"};break;}
  // The disclosure decision lives at most a minute. A sequence that outlasts it stops; the next press asks for a new decision.
  if(visit.until!==null&&(options.nowMs??started)+(Date.now()-started)>=visit.until){stopped={step,status:503,code:"clinical_command_unavailable"};break;}
  const r=await sendCommand(visit.scope,patientId,encounterId,cmd);
  if(r.status!==200||r.revision!==cmd.expectedRevision+1){stopped=r.status!==200?{step,status:r.status,code:r.code}:{step,status:503,code:"invalid_source_record"};break;}
  steps.push({operation:cmd.operation,revision:r.revision,auditDigest:r.auditDigest,replay:r.replay});
 }
 return ok({patientId,encounterId,facilityId:visit.scope.staff.facilityId,steps,stopped});
}
