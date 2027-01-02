/**
 * BFF for patient arrivals at consultation points (M03, V484): the day's queue numbers, QR self-registration, gate and triage registration and the
 * facility's intake questions. Two fixed route tables in front of clinical-core, which decides capability, patient scope and evidence:
 * - staff routes admit the staff session and check origin and CSRF on writes;
 * - public self-registration routes carry no session and no cookie; clinical-core serves them with its configured self check-in identity, which
 *   holds no capability and no patient, and rate-limits each point.
 */
import {admission,configuredCellOrigin,ok,reject,safeFetch,validUuid} from "../clinical-cell.mjs";
import {csrfMatches} from "../clinical-csrf.mjs";
import {boundedText} from "../bounded-text.mjs";
import {webOrigin} from "../consultation-bff.mjs";

const BASE="/api/v1/triage/consultation-arrivals";
/** Reception's "Today's queue" (drawing 4): front-desk fields only, behind consultation:arrival (clinical-core ReceptionQueueHttpHandler). */
const DESK_QUEUE="/api/v1/triage/reception-queue";
const REFUSALS=["command_id_reused","conflict","stale_revision","state_conflict","point_inactive","serialization_conflict","already_arrived","invalid_request","constraint_violation","answer_required","self_check_in_not_configured",
 // V1157: an appointment marked Arrived becoming an arrival.
 "point_required","appointment_not_arrived","appointment_not_today",
 // A patient marked as deceased gets no ticket.
 "patient_deceased"];
const privacyHeaders={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const lower=id=>validUuid(id)&&id===id.toLowerCase();

/** Staff route table: browser segments to the one clinical-core path they may reach, or null. */
export function staffUpstream(method,segments,query){
 const [a,b,...rest]=segments;
 if(rest.length)return null;
 if(a===undefined){
  if(method==="GET")return !query?BASE:/^pointId=[0-9a-f-]{36}$/.test(query)&&lower(query.slice(8))?BASE+"?"+query:null;
  return query?null:BASE;
 }
 // queue: GET today's desk queue (optionally one point); POST /queue/{entryId} one desk action (Call, Call again, No answer, Gone in, Remove).
 if(a==="queue"){
  if(method==="GET")return b!==undefined?null:!query?DESK_QUEUE:/^pointId=[0-9a-f-]{36}$/.test(query)&&lower(query.slice(8))?DESK_QUEUE+"?"+query:null;
  return !query&&lower(b)?DESK_QUEUE+"/"+b:null;
 }
 if(query)return null;
 // V1157: the arrival settings (administrators), and an appointment marked Arrived that becomes an arrival.
 if(a==="settings")return b===undefined?BASE+"/settings":null;
 if(a==="from-appointment")return method==="POST"&&b===undefined?BASE+"/from-appointment":null;
 if(a==="questions"){
  if(b===undefined)return BASE+"/questions";
  return method==="POST"&&lower(b)?BASE+"/questions/"+b:null;
 }
 return method==="POST"&&lower(a)&&["identify","cancel","send-again"].includes(b)?BASE+"/"+a+"/"+b:null;
}

const DESK_FIELDS=new Set(["commandId","action","expectedRevision","reasonCode"]);
/** A desk queue action carries only its own members; clinical-core checks the values again. */
export function deskActionBody(value){
 return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).every(k=>DESK_FIELDS.has(k))&&lower(value.commandId)
  &&["CALL","CALL_AGAIN","NO_ANSWER","SENT_IN","REMOVE"].includes(value.action)&&Number.isInteger(value.expectedRevision);
}

/** Public route table: the point's questions, the self-registration and the ticket status. */
export function selfUpstream(method,segments,query){
 const [a,...rest]=segments;
 if(rest.length)return null;
 if(method==="POST")return a===undefined&&!query?BASE+"/self":null;
 if(a==="point")return /^token=[A-Za-z0-9_-]{43}$/.test(query)?BASE+"/self/point?"+query:null;
 if(a==="status")return /^receipt=[0-9a-f-]{36}$/.test(query)&&lower(query.slice(8))?BASE+"/self/status?"+query:null;
 return null;
}

const SELF_FIELDS=new Set(["commandId","pointToken","name","phone","language","answers"]);
/** Only the self-registration fields are forwarded; anything else refuses the request. */
export function selfBody(value){
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 if(!Object.keys(value).every(k=>SELF_FIELDS.has(k)))return null;
 if(!lower(value.commandId)||typeof value.pointToken!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(value.pointToken)||typeof value.name!=="string")return null;
 if(value.answers!==undefined&&(!Array.isArray(value.answers)||value.answers.length>50))return null;
 return value;
}

async function jsonBody(request,max){
 const text=await boundedText(request,max);
 if(text===null)return null;
 try{const v=JSON.parse(text);return v&&typeof v==="object"&&!Array.isArray(v)?v:null;}catch{return null;}
}
function writeChecks(request,env){
 const expected=webOrigin(request,env);
 if(!expected)return reject(503,"web_origin_not_configured");
 if(request.headers.get("origin")!==expected)return reject(403,"origin_denied");
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 return null;
}
function answer(result,method){
 if(result.status!==200)return reject(result.status,result.code??(result.status===401?"authentication_required":result.status===404?"not_found":result.status===429?"rate_limited":result.status===503?"arrivals_unavailable":"invalid_request"));
 if(method==="GET")return ok(result.body);
 const status=result.body.created===true?201:200;
 return status===200?ok(result.body):new Response(JSON.stringify(result.body),{status,headers:{...privacyHeaders,"Content-Type":"application/json; charset=utf-8"}});
}

/**
 * Handles the arrivals and desk queue routes of staff. A write needs the right origin and CSRF; clinical-core decides the right for each
 * route.
 */
export async function arrivals(request,segments,options={}){
 const method=request.method;
 if(method!=="GET"&&method!=="POST")return reject(405,"method_not_allowed");
 const path=staffUpstream(method,segments,new URL(request.url).search.slice(1));
 if(!path)return reject(404,"not_found");
 let body=null;
 if(method==="POST"){
  const refused=writeChecks(request,options.env??process.env);
  if(refused)return refused;
  if(!csrfMatches(request))return reject(403,"csrf_denied");
  body=await jsonBody(request,8192);
  if(!body)return reject(400,"invalid_request");
  if(path.startsWith(DESK_QUEUE+"/")&&!deskActionBody(body))return reject(400,"invalid_request");
 }
 const scope=await admission(request,{...options,capability:"facility:view"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method,body,maxBytes:3000000,acceptStatuses:[200,201],passthroughStatuses:[400,409,422],refusalCodes:REFUSALS});
 return answer(result,method);
}

/** Handles the public self check-in. It has no session, so it sends no staff token and reaches the self-registration routes only. */
export async function selfCheckIn(request,segments,options={}){
 const method=request.method,env=options.env??process.env;
 if(method!=="GET"&&method!=="POST")return reject(405,"method_not_allowed");
 const path=selfUpstream(method,segments,new URL(request.url).search.slice(1));
 if(!path)return reject(404,"not_found");
 let body=null;
 if(method==="POST"){
  const refused=writeChecks(request,env);
  if(refused)return refused;
  body=selfBody(await jsonBody(request,8192));
  if(!body)return reject(400,"invalid_request");
 }
 const origin=configuredCellOrigin(env);
 if(!origin)return reject(503,"cell_not_integrated");
 // No bearer and no cookie: the public request reaches only the self-registration routes.
 const result=await safeFetch(origin,path,null,options.fetcher??fetch,{method,body,maxBytes:60000,acceptStatuses:[200,201],passthroughStatuses:[400,409,422,429],refusalCodes:REFUSALS});
 return answer(result,method);
}
