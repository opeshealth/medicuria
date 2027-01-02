/**
 * BFF for consultation points and queues (M03). A fixed route table in front of clinical-core, which decides the capability, patient
 * scope and evidence for each call; this layer admits the staff session, checks origin and CSRF on writes and forwards nothing else.
 */
import {randomUUID} from "node:crypto";
import {admission,ok,reject,safeFetch,validUuid} from "./clinical-cell.mjs";
import {csrfMatches} from "./clinical-csrf.mjs";
import {boundedText} from "./bounded-text.mjs";

const REFUSALS=["code_in_use","command_id_reused","conflict","stale_revision","state_conflict","point_inactive","serialization_conflict","invalid_request","constraint_violation",
 // First delivery (one live ticket per patient): a patient being seen cannot be moved, and a triage case already seen is not queued again.
 "in_consultation","already_consulted",
 // V1238: a colleague's consultation is taken over first; it is not finished or removed under them.
 "started_by_colleague",
 // A patient marked as deceased joins no queue.
 "patient_deceased"];
/** The one list scope a screen may ask for: the consultations the caller started and has not finished (the chart restores itself from it). */
const OWN_SCOPE="scope=mine-in-consultation";
/** A list holds up to 100 tickets of one to three kilobytes each (names, reason, pause). A lower limit would refuse the whole list of a busy point. */
const LIST_BYTES=524288,ACTION_BYTES=99999;
const privacyHeaders={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const TOKEN=/^token=[A-Za-z0-9_-]{43}$/;

/** The fixed route table: a browser path to the one clinical-core path it may reach, or null. Exported for the route test. */
export function upstream(method,segments,query){
 const [area,a,b,...rest]=segments;
 // What triage recorded for a visit opened from a list (no queue entry in hand). Read only, no query.
 if(area==="queue"&&a==="encounter")return method==="GET"&&!query&&rest.length===1&&rest[0]==="triage"&&validUuid(b)&&b===b.toLowerCase()?"/api/v1/triage/consultation-queue/encounter/"+b+"/triage":null;
 if(rest.length)return null;
 if(area==="points"){
  const base="/api/v1/triage/consultation-points";
  if(method==="GET"){
   if(a===undefined)return query?null:base;
   if(b!==undefined)return null;
   if(a==="resolve")return TOKEN.test(query)?base+"/resolve?"+query:null;
   // duty=today (V1157): only staff on duty today, when a published roster exists.
   return a==="staff-candidates"&&(!query||query==="duty=today")?base+"/staff-candidates"+(query?"?"+query:""):null;
  }
  if(query)return null;
  if(a===undefined)return base;
  if(!validUuid(a))return null;
  if(b===undefined)return base+"/"+a;
  // The room or door patients are called to (V490): a point setting kept by the calling service.
  if(b==="door")return a===a.toLowerCase()?"/api/v1/triage/queue-calls/points/"+a+"/door":null;
  return ["staff","staff-removal","qr-token"].includes(b)?base+"/"+a+"/"+b:null;
 }
 if(area!=="queue")return null;
 const base="/api/v1/triage/consultation-queue";
 if(method==="GET"){
  if(a===undefined)return !query||query===OWN_SCOPE?base+(query?"?"+query:""):query.startsWith("pointId=")&&validUuid(query.slice(8))?base+"?"+query:null;
  // My work (contract medicuria-m03-doctor-home-v1): the doctor's later stages and the hospital's settings of the page. Read only here, no query.
  if((a==="my-stages"||a==="home-settings")&&b===undefined)return query?null:base+"/"+a;
  // Reception, before a patient is queued again: finished consultations recent enough for a follow-up (V1340). Point, day and payment only.
  if(a==="earlier-visits")return !query&&validUuid(b)&&b===b.toLowerCase()?base+"/earlier-visits/"+b:null;
  return validUuid(a)&&b==="triage"&&!query?base+"/"+a+"/triage":null;
 }
 if(query||b!==undefined)return null;
 if(a===undefined)return base;
 // Changing the page's settings: clinical-core asks for consultation:manage, a reason and the version seen.
 if(a==="home-settings")return base+"/home-settings";
 // A patient of a finished or paused consultation is back (V1238).
 if(a==="returns")return base+"/returns";
 return validUuid(a)?base+"/"+a:null;
}

export function webOrigin(request,env){
 try{
  const u=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin);
  if(u.username||u.password||u.search||u.hash||u.pathname!=="/"||(u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname))))return null;
  return u.origin;
 }catch{return null;}
}

async function jsonBody(request){
 const text=await boundedText(request,4096);
 if(text===null)return null;
 try{const v=JSON.parse(text);return v&&typeof v==="object"&&!Array.isArray(v)?v:null;}catch{return null;}
}

/** Handles every consultation route: known path, origin and CSRF for a write, session, then clinical-core, which decides the right. */
export async function consultation(request,segments,options={}){
 const method=request.method;
 if(method!=="GET"&&method!=="POST")return reject(405,"method_not_allowed");
 const query=new URL(request.url).search.slice(1);
 const path=upstream(method,segments,query);
 // A queue list asked with a scope the table does not know is a malformed request (400, as clinical-core answers it), not an unknown path.
 if(!path&&method==="GET"&&segments.length===1&&segments[0]==="queue"&&new URLSearchParams(query).has("scope"))return reject(400,"invalid_request");
 if(!path)return reject(404,"not_found");
 let body=null;
 if(method==="POST"){
  const expected=webOrigin(request,options.env??process.env);
  if(!expected)return reject(503,"web_origin_not_configured");
  if(request.headers.get("origin")!==expected)return reject(403,"origin_denied");
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
  if(!csrfMatches(request))return reject(403,"csrf_denied");
  body=await jsonBody(request);
  if(!body)return reject(400,"invalid_request");
  // A ticket action may carry the screen's command id, which makes a retry after a lost reply the same command. It is forwarded unchanged.
  if(body.commandId!==undefined&&path.startsWith("/api/v1/triage/consultation-queue/")&&!(validUuid(body.commandId)&&body.commandId===body.commandId.toLowerCase()))return reject(400,"invalid_request");
  // A new point needs a command id: the caller's Idempotency-Key makes a retried save the same command.
  if(path==="/api/v1/triage/consultation-points"&&body.commandId===undefined){
   const key=request.headers.get("idempotency-key");
   body={commandId:validUuid(key)?key:randomUUID(),...body};
  }
 }
 const scope=await admission(request,{...options,capability:"facility:view"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method,body,maxBytes:method==="GET"?LIST_BYTES:ACTION_BYTES,acceptStatuses:[200,201,202],passthroughStatuses:[400,409,422],refusalCodes:REFUSALS});
 if(result.status!==200)return reject(result.status,result.code??(result.status===401?"authentication_required":result.status===404?"not_found":result.status===503?"consultation_unavailable":"invalid_request"));
 if(method==="GET")return ok(result.body);
 // The upstream status is rebuilt from its answer: created, held until eligible, or done.
 const status=path==="/api/v1/triage/consultation-points"||result.body.created===true?201:result.body.entryId===null?202:200;
 return status===200?ok(result.body):new Response(JSON.stringify(result.body),{status,headers:{...privacyHeaders,"Content-Type":"application/json; charset=utf-8"}});
}
