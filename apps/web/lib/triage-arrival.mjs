/**
 * M03 routine arrival BFF (POST): records the first arrival of an already registered patient (TriageIntakeHttpHandler) under triage:intake.
 * The browser sends the patient and the two ids that make a retry the same command; tenant, facility, actor and time are never read from it.
 */
import {csrfMatches} from "./clinical-csrf.mjs";
import {boundedText} from "./bounded-text.mjs";
import {admission,safeFetch,validUuid,reject,ok} from "./clinical-cell.mjs";
export function parseArrival(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).sort().join(",")!=="caseId,commandId,patientId")return null;
 return [v.caseId,v.commandId,v.patientId].every(x=>validUuid(x)&&x===x.toLowerCase())?v:null;
}
/** Puts a registered patient in the triage queue. Needs triage:intake. The command number makes a retry the same arrival. */
export async function writeArrival(request,options={}){
 const env=options.env??process.env;
 let web;
 try{web=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin).origin;}catch{return reject(503,"web_origin_not_configured");}
 if(request.headers.get("origin")!==web)return reject(403,"origin_denied");
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 let cmd=null;
 try{const text=await boundedText(request,512);if(text!==null)cmd=parseArrival(JSON.parse(text));}catch{cmd=null;}
 if(!cmd)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"triage:intake"});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/triage/patients/"+cmd.patientId+"/cases/"+cmd.caseId+"/intake",scope.staff.bearer,scope.fetcher,
  {method:"POST",body:{commandId:cmd.commandId,expectedRevision:0},maxBytes:1024,acceptStatus:[200,201],passthroughStatuses:[409,422],refusalCodes:["patient_deceased"]});
 if(r.code)return reject(r.status,r.code);
 if(r.status===409||r.status===422)return reject(r.status,"arrival_refused");
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"arrival_unavailable");
 return ok({caseId:cmd.caseId,replay:r.body.replay===true});
}
