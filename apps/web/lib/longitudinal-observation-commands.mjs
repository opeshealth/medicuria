/**
 * M06 observation capture command BFF (POST, M06-S01). Strict allow-list mirroring ObservationActions; scope (tenant, facility,
 * actor, time) is never read from the browser. Fails closed (503 cell_not_integrated) until a trusted clinical cell with
 * LongitudinalHttpHandler production wiring is configured. Thresholds, plausibility and quarantine are decided by the backend only.
 */
import {admission,safeFetch,verifyPatient,validUuid,reject,ok} from "./clinical-cell.mjs";
import {authorizeEncounterDisclosure} from "./encounter-disclosure-authorization.mjs";
import {readBoundedJson,mutationPreflight,mapRefusal} from "./observation-bff-common.mjs";
import {OBSERVATION_REASON_CODES} from "./observations/source-reasons.mjs";
export const OBSERVATION_COMMANDS=Object.freeze({
 // opt "device": the device the reading came from (V1061/V1063 hold when the facility says device readings must be verified).
 "observation.capture_numeric":{in:["observationId","code","unit","value","measuredAt"],opt:["device"]},
 "observation.capture_text":{in:["observationId","code","unit","value","measuredAt"],opt:["device"]},
 "observation.capture_categorical":{in:["observationId","code","unit","value","measuredAt"],opt:["device"]},
 // One set of vital signs, saved together or not at all. The source is one a person can state: a device claim stays with the single reading.
 "observation.capture_vitals":{in:["measuredAt","source","readings"]},
 "observation.attach_device":{in:["observationId","device"]},
 "observation.record_context":{in:["observationId","context"]},
 "observation.attach_source":{in:["observationId","source"]},
 "observation.request_verification":{in:["observationId"]}
});
const maxLen={code:128,unit:64,value:256,device:128,context:256,source:128};
const MAX_READINGS=20,READING=["code","kind","observationId","unit","value"];
/** The readings of a set, or null: 1 to 20, exactly the known members, each id once. */
function readingsOf(list){
 if(!Array.isArray(list)||!list.length||list.length>MAX_READINGS)return null;
 const out=[],ids=new Set();
 for(const r of list){
  if(!r||typeof r!=="object"||Array.isArray(r))return null;
  const keys=Object.hasOwn(r,"context")?[...READING,"context"].sort():READING;
  if(Object.keys(r).sort().join(",")!==keys.join(",")||!["numeric","categorical"].includes(r.kind))return null;
  if(!validUuid(r.observationId)||r.observationId!==r.observationId.toLowerCase()||ids.has(r.observationId))return null;
  for(const k of keys)if(k!=="kind"&&k!=="observationId"&&(typeof r[k]!=="string"||!r[k].length||r[k].length>maxLen[k]||r[k].includes("\u0000")))return null;
  ids.add(r.observationId);out.push(Object.freeze(Object.fromEntries(keys.map(k=>[k,r[k]]))));
 }
 return Object.freeze(out);
}
const instant=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/;
/** Returns a frozen {commandId,expectedRevision,operation,inputs} or null. Unknown/extra members are refused. */
export function parseObservationCommand(v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 if(Object.keys(v).sort().join(",")!=="commandId,expectedRevision,inputs,operation")return null;
 const spec=typeof v.operation==="string"&&Object.hasOwn(OBSERVATION_COMMANDS,v.operation)?OBSERVATION_COMMANDS[v.operation]:null;
 if(!spec||!validUuid(v.commandId)||!Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0||v.expectedRevision>2147483647)return null;
 const i=v.inputs;
 if(!i||typeof i!=="object"||Array.isArray(i))return null;
 const keys=[...spec.in,...(spec.opt??[]).filter(k=>Object.hasOwn(i,k))];
 if(Object.keys(i).sort().join(",")!==[...keys].sort().join(","))return null;
 const out={};
 for(const k of keys){
  const x=i[k];
  if(k==="readings"){const list=readingsOf(x);if(!list)return null;out[k]=list;continue;}
  if(typeof x!=="string"||x.length===0||x.includes("\u0000"))return null;
  if(k==="observationId"){if(!validUuid(x)||x!==x.toLowerCase())return null;}
  else if(k==="measuredAt"){if(!instant.test(x)||!Number.isFinite(Date.parse(x)))return null;}
  else if(x.length>maxLen[k])return null;
  out[k]=x;
 }
 return Object.freeze({commandId:v.commandId.toLowerCase(),expectedRevision:v.expectedRevision,operation:v.operation,inputs:Object.freeze(out)});
}
/** Sends one observation command to clinical-core. Needs observation.write and patient:view, and the disclosure check where it is on. */
export async function writeObservationCommand(request,patientId,encounterId,options={}){
 if(!validUuid(patientId)||!validUuid(encounterId))return reject(400,"invalid_request");
 const env=options.env??process.env;
 const pre=mutationPreflight(request,env);if(pre)return pre;
 const cmd=parseObservationCommand(await readBoundedJson(request,16384));
 if(!cmd)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"observation.write",additionalCapabilities:["patient:view"]});
 if(scope.error)return scope.error;
 if(env.MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE==="1"){
  try{await authorizeEncounterDisclosure(scope.staff,patientId,encounterId,"observations",{origin:scope.origin,fetcher:scope.fetcher,nowMs:options.nowMs??Date.now()});}
  catch{return reject(404,"not_found");}
 }
 const patient=await safeFetch(scope.origin,"/api/v1/patients/"+patientId,scope.staff.bearer,scope.fetcher);
 if(patient.status!==200)return reject(patient.status===401?401:patient.status===404?404:503,"patient_unavailable");
 if(!verifyPatient(patient.body,patientId))return reject(503,"invalid_source_record");
 const path="/api/v1/clinical/patients/"+patientId+"/encounters/"+encounterId+"/commands";
 const r=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:"POST",body:cmd,maxBytes:2048,passthroughStatuses:[409,422],refusalCodes:OBSERVATION_REASON_CODES,refusalIds:"observationIds"});
 // Which readings of a set wait for a second person: the form sends the others again.
 if(r.status===409&&r.code==="observation_set_held"&&r.ids){const plain=reject(409,r.code);return new Response(JSON.stringify({status:409,code:r.code,observationIds:r.ids}),{status:409,headers:plain.headers});}
 if(r.status!==200)return mapRefusal(r.status,r.code);
 const b=r.body;
 if(Object.keys(b).sort().join(",")!=="auditDigest,replay,revision"||!Number.isSafeInteger(b.revision)||b.revision<1||
    !/^[0-9a-f]{64}$/.test(b.auditDigest)||typeof b.replay!=="boolean")return reject(503,"invalid_source_record");
 return ok({patientId,encounterId,facilityId:scope.staff.facilityId,operation:cmd.operation,revision:b.revision,auditDigest:b.auditDigest,replay:b.replay});
}
