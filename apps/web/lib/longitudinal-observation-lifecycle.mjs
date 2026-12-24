/**
 * M06 observation lifecycle command BFF (POST): verification, rejection, recheck request, correction capture/verification and invalidation
 * (M06-S03 and M06-S05). A separate route and allow-list from the capture BFF so the capture screen stays unable to verify or invalidate.
 * Every operation mirrors an EXISTING ObservationActions operation (a parity test compares the argument lists); nothing new exists backend-side.
 * Scope (tenant, facility, actor, time) is never read from the browser; the backend decides who may verify (never the author), what state allows
 * the transition, and records the audit trail. Fails closed (503 cell_not_integrated) until a trusted clinical cell with
 * LongitudinalHttpHandler production wiring is configured. No threshold, plausibility rule or clinical text lives here.
 */
import {admission,safeFetch,verifyPatient,validUuid,reject,ok} from "./clinical-cell.mjs";
import {authorizeEncounterDisclosure} from "./encounter-disclosure-authorization.mjs";
import {readBoundedJson,mutationPreflight,mapRefusal} from "./observation-bff-common.mjs";
import {OBSERVATION_REASON_CODES} from "./observations/source-reasons.mjs";
/** `extra` is the additional capability the backend requires on top of observation.write; checked here only to fail early (the backend re-checks). */
export const LIFECYCLE_COMMANDS=Object.freeze({
 "observation.verify":{in:["observationId"],extra:"observation.verify"},
 "observation.reject":{in:["observationId","reason"],extra:"observation.verify"},
 "observation.request_recheck":{in:["observationId","reason"],extra:null},
 "observation.capture_correction":{in:["observationId","priorId","code","unit","value","measuredAt"],extra:null},
 "observation.add_metadata":{in:["observationId","key","metadata"],extra:null},
 "observation.attach_source":{in:["observationId","source"],extra:null},
 "observation.request_verification":{in:["observationId"],extra:null},
 "observation.verify_correction":{in:["observationId"],extra:"observation.verify"},
 "observation.invalidate":{in:["observationId","reason"],extra:"observation.invalidate"}
});
/** The only free-form metadata key this BFF may write: the reason recorded with a correction. */
export const CORRECTION_REASON_KEY="correction-reason";
const maxLen={code:128,unit:64,value:256,reason:512,metadata:512,source:128};
const SOURCES=new Set(["MANUAL_ENTRY","PATIENT_REPORTED"]);
const instant=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/;
const plain=x=>typeof x==="string"&&x.length>0&&x===x.trim()&&!/[\u0000-\u001f]/.test(x);
/** Returns a frozen {commandId,expectedRevision,operation,inputs} or null. Unknown/extra members are refused. */
export function parseLifecycleCommand(v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 if(Object.keys(v).sort().join(",")!=="commandId,expectedRevision,inputs,operation")return null;
 const spec=typeof v.operation==="string"&&Object.hasOwn(LIFECYCLE_COMMANDS,v.operation)?LIFECYCLE_COMMANDS[v.operation]:null;
 if(!spec||!validUuid(v.commandId)||!Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0||v.expectedRevision>2147483647)return null;
 const i=v.inputs;
 if(!i||typeof i!=="object"||Array.isArray(i)||Object.keys(i).sort().join(",")!==[...spec.in].sort().join(","))return null;
 const out={};
 for(const k of spec.in){
  const x=i[k];
  if(typeof x!=="string"||x.length===0||x.includes("\u0000"))return null;
  if(k==="observationId"||k==="priorId"){if(!validUuid(x)||x!==x.toLowerCase())return null;}
  else if(k==="measuredAt"){if(!instant.test(x)||!Number.isFinite(Date.parse(x)))return null;}
  else if(k==="key"){if(x!==CORRECTION_REASON_KEY)return null;}
  else if(k==="source"){if(!SOURCES.has(x))return null;}
  else if(k==="reason"||k==="metadata"){if(!plain(x)||x.length>maxLen[k])return null;}
  else if(x.length>maxLen[k])return null;
  out[k]=x;
 }
 if(out.priorId&&out.priorId===out.observationId)return null;
 return Object.freeze({commandId:v.commandId.toLowerCase(),expectedRevision:v.expectedRevision,operation:v.operation,inputs:Object.freeze(out)});
}
/** Sends a later step of an observation to clinical-core. Needs observation.write, patient:view and the extra right of that step. */
export async function writeLifecycleCommand(request,patientId,encounterId,options={}){
 if(!validUuid(patientId)||!validUuid(encounterId))return reject(400,"invalid_request");
 const env=options.env??process.env;
 const pre=mutationPreflight(request,env);if(pre)return pre;
 const cmd=parseLifecycleCommand(await readBoundedJson(request,8192));
 if(!cmd)return reject(400,"invalid_request");
 const extra=LIFECYCLE_COMMANDS[cmd.operation].extra;
 const scope=await admission(request,{...options,capability:"observation.write",additionalCapabilities:extra?["patient:view",extra]:["patient:view"]});
 if(scope.error)return scope.error;
 if(env.MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE==="1"){
  try{await authorizeEncounterDisclosure(scope.staff,patientId,encounterId,"observations",{origin:scope.origin,fetcher:scope.fetcher,nowMs:options.nowMs??Date.now()});}
  catch{return reject(404,"not_found");}
 }
 const patient=await safeFetch(scope.origin,"/api/v1/patients/"+patientId,scope.staff.bearer,scope.fetcher);
 if(patient.status!==200)return reject(patient.status===401?401:patient.status===404?404:503,"patient_unavailable");
 if(!verifyPatient(patient.body,patientId))return reject(503,"invalid_source_record");
 const path="/api/v1/clinical/patients/"+patientId+"/encounters/"+encounterId+"/commands";
 const r=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:"POST",body:cmd,maxBytes:2048,passthroughStatuses:[409,422],refusalCodes:OBSERVATION_REASON_CODES});
 if(r.status!==200)return mapRefusal(r.status,r.code);
 const b=r.body;
 if(Object.keys(b).sort().join(",")!=="auditDigest,replay,revision"||!Number.isSafeInteger(b.revision)||b.revision<1||
    !/^[0-9a-f]{64}$/.test(b.auditDigest)||typeof b.replay!=="boolean")return reject(503,"invalid_source_record");
 return ok({patientId,encounterId,facilityId:scope.staff.facilityId,operation:cmd.operation,revision:b.revision,auditDigest:b.auditDigest,replay:b.replay});
}
