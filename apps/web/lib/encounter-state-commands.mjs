/**
 * Encounter start commands (POST): only encounter.checkin and encounter.activate, both with no inputs. Scope comes from the verified staff session and the service stays
 * authoritative for encounter.write, consent evidence and the stage transition.
 */
import {admission,safeFetch,validUuid,reject,ok} from "./clinical-cell.mjs";
import {csrfMatches} from "./clinical-csrf.mjs";
import {boundedText} from "./bounded-text.mjs";
import {authorizeEncounterDisclosure} from "./encounter-disclosure-authorization.mjs";
const ALLOWED=new Set(["encounter.checkin","encounter.activate"]);
/** Checks a patient in or starts the encounter; no other command passes here. Needs encounter.write and patient:view. */
export async function writeEncounterStateCommand(request,patientId,encounterId,options={}){
 const env=options.env??process.env;
 if(!validUuid(patientId)||!validUuid(encounterId))return reject(400,"invalid_request");
 const web=env.MEDICURIA_WEB_PUBLIC_ORIGIN;
 if(typeof web!=="string"||!web)return reject(503,"web_origin_not_configured");
 if(request.headers.get("origin")!==web)return reject(403,"origin_denied");
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 let v;
 try{v=JSON.parse(await boundedText(request,4096)??"");}catch{return reject(400,"invalid_request");}
 if(!v||Object.keys(v).sort().join(",")!=="commandId,expectedRevision,inputs,operation"||!ALLOWED.has(v.operation)||!validUuid(v.commandId)||
    !Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0||!v.inputs||Array.isArray(v.inputs)||Object.keys(v.inputs).length!==0)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"encounter.write",additionalCapabilities:["patient:view"]});
 if(scope.error)return scope.error;
 if(env.MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE==="1"){
  try{await authorizeEncounterDisclosure(scope.staff,patientId,encounterId,"summary",{origin:scope.origin,fetcher:scope.fetcher,nowMs:options.nowMs??Date.now()});}
  catch{return reject(404,"not_found");}
 }
 const r=await safeFetch(scope.origin,"/api/v1/clinical/patients/"+patientId+"/encounters/"+encounterId+"/commands",scope.staff.bearer,scope.fetcher,
  {method:"POST",body:{commandId:v.commandId.toLowerCase(),expectedRevision:v.expectedRevision,operation:v.operation,inputs:{}},maxBytes:2048});
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"clinical_command_unavailable");
 const b=r.body;
 if(Object.keys(b).sort().join(",")!=="auditDigest,replay,revision"||!Number.isSafeInteger(b.revision)||b.revision<1)return reject(503,"invalid_source_record");
 return ok({patientId,encounterId,facilityId:scope.staff.facilityId,operation:v.operation,revision:b.revision,replay:b.replay});
}
