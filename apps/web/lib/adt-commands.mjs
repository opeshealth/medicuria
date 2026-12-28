/**
 * M04 ADT browser routes to the existing production commands. Only the commands that had no browser route are here: admission request and approval, bed proposal
 * (POST /api/v1/clinical/patients/{patient}/encounters/{encounter}/commands) and ward privilege grant (POST /api/v1/clinical/adt/wards/{ward}/staff-grants).
 * Consent record and bed assignment already go through /api/beds/proxy with the same Origin and CSRF checks.
 * Same-origin and CSRF-bound; the body is a closed allowlist with no scope member, and tenant, facility and actor come only from the verified staff session.
 * The service stays authoritative for capabilities, maker-checker, the admission stage and consent evidence.
 */
import {admission,safeFetch,validUuid,reject,ok} from "./clinical-cell.mjs";
import {csrfMatches} from "./clinical-csrf.mjs";
import {boundedText} from "./bounded-text.mjs";
import {authorizeEncounterDisclosure} from "./encounter-disclosure-authorization.mjs";

const MAX_BODY=16384;
const canonical=v=>validUuid(v)&&v===v.toLowerCase();
const printable=(v,max=1000)=>typeof v==="string"&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)&&(max>1000||!/[\n\r\t]/.test(v));
// A clinical reason is written in a box of several lines, and the doctor's page puts the condition, vital signs and plan on lines of their own.
const reasonText=v=>typeof v==="string"&&printable(v.replaceAll("\n"," "));
const OPERATIONS=new Map([
 // Maternity staff may ask for a woman in labour; the service looks whether her labour is open.
 ["encounter.request_admission",{keys:["reason"],valid:i=>reasonText(i.reason),capabilities:[],or:"maternity:write"}],
 ["encounter.approve_admission",{keys:[],valid:()=>true,capabilities:["encounter.admission.approve"]}],
 ["encounter.assign_clinician",{keys:["clinicianId"],valid:i=>canonical(i.clinicianId),capabilities:["encounter.assign"]}],
 // An accepted doctor handover: the receiver joins the care team, then answers for the visit.
 ["encounter.join_team",{keys:["clinicianId"],valid:i=>canonical(i.clinicianId),capabilities:[]}],
 ["encounter.change_responsible",{keys:["clinicianId"],valid:i=>canonical(i.clinicianId),capabilities:["encounter.assign"]}],
 ["encounter.propose_bed",{keys:["bedId"],valid:i=>canonical(i.bedId),capabilities:[]}],
 ["encounter.release_bed_proposal",{keys:[],valid:()=>true,capabilities:[]}],
 ["encounter.request_transfer",{keys:["destinationId"],valid:i=>canonical(i.destinationId),capabilities:[]}],
 ["encounter.accept_transfer",{keys:[],valid:()=>true,capabilities:["encounter.transfer.accept"]}],
 ["encounter.cancel_transfer",{keys:[],valid:()=>true,capabilities:[]}],
 ["encounter.record_accepted_transfer",{keys:[],valid:()=>true,capabilities:[]}],
 ["encounter.submit_discharge_plan",{keys:["plan"],valid:i=>printable(i.plan,4096),capabilities:[]}],
 ["encounter.authorize_discharge",{keys:["authority"],valid:i=>printable(i.authority,256),capabilities:["encounter.discharge.authorize"]}]
]);
/** The rights the service accepts (V040). */
const PRIVILEGES=new Set(["ADMIT","TRANSFER","DISCHARGE"]);
const INSTANT=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/;

/** Origin, CSRF and media type, before the body is read or any upstream is called. Returns a refusal or null. */
function refuseBrowser(request,env){
 const web=env.MEDICURIA_WEB_PUBLIC_ORIGIN;
 if(typeof web!=="string"||!web)return reject(503,"web_origin_not_configured");
 if(request.headers.get("origin")!==web)return reject(403,"origin_denied");
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 return null;
}
async function readObject(request){
 const length=request.headers.get("content-length");
 if(length!==null&&(!/^\d{1,5}$/.test(length)||Number(length)>MAX_BODY))return null;
 let text;
 text=await boundedText(request,MAX_BODY);if(text===null)return null;
 if(new TextEncoder().encode(text).byteLength>MAX_BODY)return null;
 try{
  const value=JSON.parse(text);
  return value&&typeof value==="object"&&!Array.isArray(value)?value:null;
 }catch{return null;}
}
function exactKeys(value,keys){return Object.keys(value).sort().join(",")===[...keys].sort().join(",");}
function upstreamRefusal(r,code){
 if(r.status===409||r.status===422)return reject(409,"state_conflict");
 return reject(r.status===401?401:r.status===404?404:503,code);
}

/**
 * Sends one admission, transfer or discharge command to clinical-core. Needs encounter.write, patient:view and the command's own rights.
 * An admission request is also passed on for maternity:write: the service accepts it only while the patient's labour is open.
 * A 409 or 422 is passed on, because staff must see why the step was refused.
 */
export async function writeAdtEncounterCommand(request,patientId,encounterId,options={}){
 const env=options.env??process.env;
 if(!canonical(patientId)||!canonical(encounterId))return reject(400,"invalid_request");
 const refused=refuseBrowser(request,env);
 if(refused)return refused;
 const v=await readObject(request);
 if(!v||!exactKeys(v,["commandId","expectedRevision","inputs","operation"])||!canonical(v.commandId)||
    !Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0||
    !v.inputs||typeof v.inputs!=="object"||Array.isArray(v.inputs))return reject(400,"invalid_request");
 const operation=OPERATIONS.get(v.operation);
 if(!operation||!exactKeys(v.inputs,operation.keys)||!operation.valid(v.inputs))return reject(400,"invalid_request");
 // One of two rights is enough for a request; the other checks stay the same for both.
 const either=operation.or?[operation.or]:[];
 const scope=await admission(request,{...options,capability:"patient:view",additionalCapabilities:operation.capabilities});
 if(scope.error)return scope.error;
 if(!["encounter.write",...either].some(c=>scope.staff.capabilities.includes(c)))return reject(404,"not_found");
 if(env.MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE==="1"){
  try{await authorizeEncounterDisclosure(scope.staff,patientId,encounterId,"summary",{origin:scope.origin,fetcher:scope.fetcher,nowMs:options.nowMs??Date.now()});}
  catch{return reject(404,"not_found");}
 }
 const inputs=Object.fromEntries(operation.keys.map(k=>[k,v.inputs[k]]));
 const r=await safeFetch(scope.origin,"/api/v1/clinical/patients/"+patientId+"/encounters/"+encounterId+"/commands",scope.staff.bearer,scope.fetcher,
  {method:"POST",body:{commandId:v.commandId,expectedRevision:v.expectedRevision,operation:v.operation,inputs},maxBytes:2048,passthroughStatuses:[409,422]});
 if(r.status!==200)return upstreamRefusal(r,"clinical_command_unavailable");
 const b=r.body;
 if(!exactKeys(b,["auditDigest","replay","revision"])||!Number.isSafeInteger(b.revision)||b.revision<1||typeof b.replay!=="boolean")return reject(503,"invalid_source_record");
 return ok({patientId,encounterId,facilityId:scope.staff.facilityId,operation:v.operation,revision:b.revision,replay:b.replay});
}

export async function readWardPrivilegeGrants(request,wardId,options={}){
 if(!canonical(wardId))return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"bed:read"});
 if(scope.error)return scope.error;
 const canManage=Array.isArray(scope.staff?.capabilities)&&scope.staff.capabilities.includes("bed:manage");
 // The service lists the grants for bed:manage only. Whoever may only read beds is told so, and the service is not asked for a list it refuses.
 if(!canManage)return ok({wardId,facilityId:scope.staff.facilityId,canManage:false,grants:[]});
 const r=await safeFetch(scope.origin,"/api/v1/clinical/adt/wards/"+wardId+"/staff-grants",scope.staff.bearer,scope.fetcher,{method:"GET",maxBytes:65536});
 if(r.status!==200)return upstreamRefusal(r,"ward_grant_unavailable");
 const grants=Array.isArray(r.body?.grants)?r.body.grants:[];
 return ok({wardId,facilityId:scope.staff.facilityId,canManage,grants});
}

/** Gives a staff member a right on one ward, with an end date if one is set. Needs bed:manage. */
export async function writeWardPrivilegeGrant(request,wardId,options={}){
 const env=options.env??process.env;
 if(!canonical(wardId))return reject(400,"invalid_request");
 const refused=refuseBrowser(request,env);
 if(refused)return refused;
 const v=await readObject(request);
 if(!v)return reject(400,"invalid_request");
 const keys=Object.keys(v);
 if(!keys.includes("staffId")||!keys.includes("privilege")||!keys.every(k=>["staffId","privilege","validUntil"].includes(k))||
    !canonical(v.staffId)||!PRIVILEGES.has(v.privilege))return reject(400,"invalid_request");
 if("validUntil" in v&&(typeof v.validUntil!=="string"||!INSTANT.test(v.validUntil)||!Number.isFinite(Date.parse(v.validUntil))))return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"bed:manage"});
 if(scope.error)return scope.error;
 const body={
  staffId:v.staffId,
  privilege:v.privilege,
  ...("validUntil" in v?{validUntil:v.validUntil}:{}),
 };
 const r=await safeFetch(scope.origin,"/api/v1/clinical/adt/wards/"+wardId+"/staff-grants",scope.staff.bearer,scope.fetcher,
  {method:"POST",body,maxBytes:1024,acceptStatuses:[201],passthroughStatuses:[409,422]});
 if(r.status!==200)return upstreamRefusal(r,"ward_grant_unavailable");
 if(!exactKeys(r.body,["grantId"])||!validUuid(r.body.grantId))return reject(503,"invalid_source_record");
 return ok({wardId,grantId:r.body.grantId,facilityId:scope.staff.facilityId});
}

/** Takes a ward right back. Needs bed:manage. */
export async function revokeWardPrivilegeGrant(request,wardId,options={}){
 const env=options.env??process.env;
 if(!canonical(wardId))return reject(400,"invalid_request");
 const refused=refuseBrowser(request,env);
 if(refused)return refused;
 const v=await readObject(request);
 if(!v||!exactKeys(v,["grantId"])||!canonical(v.grantId))return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"bed:manage"});
 if(scope.error)return scope.error;
 // The service serves revoke by grant id only (POST /adt/staff-grants/{id}/revoke with an empty body); RLS scopes it to the facility.
 const r=await safeFetch(scope.origin,"/api/v1/clinical/adt/staff-grants/"+v.grantId+"/revoke",scope.staff.bearer,scope.fetcher,
  {method:"POST",body:{},maxBytes:1024,passthroughStatuses:[404,409]});
 if(r.status!==200)return upstreamRefusal(r,"ward_grant_unavailable");
 return ok({wardId,grantId:v.grantId,revoked:true,facilityId:scope.staff.facilityId});
}
