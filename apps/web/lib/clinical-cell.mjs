/** Verified server-side boundary for actual clinical reads. No fallback to demo data.
 * All requests are sent to a server-provisioned HTTPS cell (not caller-provided).
 * Browser requests never carry or receive upstream bearer tokens.
 */
import {readSessionCookie} from "./clinical-session.mjs";
import {authorizePatientDisclosure} from "./patient-disclosure-authorization.mjs";
import {authorizeAuditedPatientDisclosure} from "./audited-patient-disclosure.mjs";
import {requireClinicalRequestProvenance} from "./clinical-request-provenance.mjs";
import {requireClinicalCellAffinity} from "./clinical-cell-affinity.mjs";
import {createExchangedSessionResolver,exchangeSessionConfigured} from "./staff-session-resolver.mjs";
import {boundClinicalAuthority} from "./verified-staff-auth-route.mjs";
import {demoLoginEnabled} from "./demo-login.mjs";
import {readHandoffState} from "./triage-handoff.mjs";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
const triageStages=new Set(["ARRIVED","WAITING","CALLED","ASSESSING","ASSESSED","PRIORITIZED","ASSIGNED","HANDED_OVER","CLOSED"]);
const triageCaseKeys=["caseId","stage","revision","station","assignee","arrivedAt","paused","safetyHold","manualEscalation"];
const privacyHeaders={"Cache-Control":"no-store, private","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","X-Robots-Tag":"noindex, nofollow"};
export const validUuid=id=>typeof id==="string"&&uuid.test(id);
export const reject=(status,code)=>new Response(JSON.stringify({status,code}),{status,headers:{...privacyHeaders,"Content-Type":"application/json; charset=utf-8"}});
export const ok=(value)=>new Response(JSON.stringify(value),{status:200,headers:{...privacyHeaders,"Content-Type":"application/json; charset=utf-8"}});
export function configuredCellOrigin(env=process.env){
 const value=env.MEDICURIA_TRUSTED_CELL_ORIGIN;
 if(typeof value!=="string"||value.length>260)return null;
 try{
  const u=new URL(value);
  const hostname=u.hostname.toLowerCase();
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash||!hostname.includes(".")||hostname==="localhost"||hostname.endsWith(".localhost")||hostname.endsWith(".local")||hostname.endsWith(".invalid")||hostname.endsWith(".example")||hostname.endsWith(".test")||/^[0-9.]+$/.test(hostname)||hostname.includes(".."))return null;
  return u.origin;
 }catch{return null;}
}
/** The upstream refusal code when it is on the caller's list. Anything else, or a body over 1 KiB, gives null. */
async function refusalCode(r,allowed,member){
 if(!r.body||!r.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return null;
 const reader=r.body.getReader(),decoder=new TextDecoder();let text="",size=0;
 try{for(;;){const n=await reader.read();if(n.done)break;size+=n.value.byteLength;if(size>1024){await reader.cancel();return null;}text+=decoder.decode(n.value,{stream:true});}
  const body=JSON.parse(text),code=allowed.includes(body?.code)?body.code:null;if(!code)return null;
  // member: a list of ids that comes with the reason (which readings of a set are held); anything but ids is left out.
  const ids=member&&Array.isArray(body[member])&&body[member].length<=20&&body[member].every(validUuid)?body[member]:null;
  return ids?{code,ids}:{code};
 }catch{return null;}finally{reader.releaseLock();}
}
/**
 * One call to clinical-core with a limit on time and size, and without redirects. It never throws: a doubtful answer is status 503. A 403
 * is given back as 404, so that nobody learns whether a patient exists.
 */
export async function safeFetch(origin,path,bearer,fetcher,{method="GET",body=null,maxBytes=8192,timeoutMs=7000,requireNoStore=process.env.MEDICURIA_REQUIRE_UPSTREAM_NO_STORE==="1",acceptStatus=[200],acceptStatuses=acceptStatus,passthroughStatuses=[],refusalCodes=[],refusalIds=null,noContentType=false,extraHeaders={}}={}){
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),Math.min(Math.max(Number(timeoutMs)||7000,1000),25000));
 try{
  const headers={...extraHeaders,Accept:"application/json"};
  if(bearer)headers.Authorization="Bearer "+bearer;
  if(method==="POST"&&!noContentType)headers["Content-Type"]="application/json";
  const r=await fetcher(origin+path,{method,headers,...(body===null?{}:{body:JSON.stringify(body)}),cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal});
  if(r.redirected===true||(r.url&&new URL(r.url).origin!==origin))return {status:503};
  if(requireNoStore&&!r.headers.get("cache-control")?.toLowerCase().includes("no-store"))return {status:503};
  if(r.status===401)return {status:401};
  if(r.status===403||r.status===404)return {status:404};
  const code=refusalCodes.length&&[409,422,503].includes(r.status)?await refusalCode(r,refusalCodes,refusalIds):null;
  if(code)return {status:r.status,...code};
  if(r.status===503)return {status:503};
  if(passthroughStatuses.includes(r.status))return {status:r.status};
  if(!acceptStatuses.includes(r.status)||!r.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return {status:503};
  const length=r.headers.get("content-length");
  if(length!==null&&(!/^\d{1,7}$/.test(length)||Number(length)>maxBytes))return {status:503};
  if(!r.body)return {status:503};
  const reader=r.body.getReader();
  const chunks=[];let size=0;
  try{for(;;){const n=await reader.read();if(n.done)break;size+=n.value.byteLength;if(size>maxBytes){await reader.cancel();return {status:503};}chunks.push(n.value);}}
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let off=0;for(const chunk of chunks){bytes.set(chunk,off);off+=chunk.length;}
  const parsedBody=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(!parsedBody||typeof parsedBody!=="object"||Array.isArray(parsedBody))return {status:503};
  // 202: saved as a wish that waits for a second person; the caller hands that on.
  return {status:200,...(r.status===202?{waits:true}:{}),body:parsedBody};
 }catch{return {status:503};}
 finally{clearTimeout(timeout);}
}
function verifyFacility(dto,session){
 return dto&&Object.keys(dto).sort().join(",")==="facilityId,revision"&&dto.facilityId===session.facilityId&&Number.isSafeInteger(dto.revision)&&dto.revision>0;
}
export function verifyPatient(dto,id){
 return dto&&Object.keys(dto).sort().join(",")==="identityStatus,patientId,revision"&&dto.patientId===id&&["verified","provisional","merged"].includes(dto.identityStatus)&&Number.isSafeInteger(dto.revision)&&dto.revision>0;
}
export function verifyTriageCase(dto,caseId){
 if(!dto||Object.keys(dto).join(",")!=="case")return false;
 const x=dto.case;
 if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).sort().join(",")!==[...triageCaseKeys].sort().join(","))return false;
 return x.caseId===caseId&&triageStages.has(x.stage)&&Number.isSafeInteger(x.revision)&&x.revision>0&&x.revision<=2147483647&&
  (x.station===null||validUuid(x.station))&&(x.assignee===null||validUuid(x.assignee))&&
  typeof x.arrivedAt==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(x.arrivedAt)&&Number.isFinite(Date.parse(x.arrivedAt))&&
  ["paused","safetyHold","manualEscalation"].every(k=>typeof x[k]==="boolean");
}
/** A state-changing request must carry the web origin in its Origin header. Always on: no setting turns it off. */
function writeFromWebOrigin(request,env){
 if(["GET","HEAD"].includes(request.method))return true;
 try{
  // The deployment-owned address, never the caller's Host or forwarded headers.
  const expected=new URL(env?.MEDICURIA_WEB_PUBLIC_ORIGIN??env?.MEDICURIA_PUBLIC_ORIGIN??new URL(request.url).origin);
  if(expected.username||expected.password||expected.search||expected.hash||expected.pathname!=="/"||!["https:","http:"].includes(expected.protocol))return false;
  const site=request.headers.get("sec-fetch-site");
  if(site!==null&&!["same-origin","none"].includes(site))return false;
  return request.headers.get("origin")===expected.origin;
 }catch{return false;}
}
/**
 * The gate of every clinical route: request origin, session, right hospital and rights, then the facility as clinical-core itself reports
 * it. Gives {error} with the answer to send, or the person, origin and facility for the next reads. A missing right answers 404.
 */
export async function admission(request,{env=process.env,fetcher=fetch,capability="patient:view",additionalCapabilities=[],sessionResolver=null,auditWriter}={},{boundRuntime=false}={}){
 if(!writeFromWebOrigin(request,env))return {error:reject(403,"request_provenance_denied")};
 if(env?.MEDICURIA_REQUIRE_CLINICAL_SAME_ORIGIN==="1"){
  try{requireClinicalRequestProvenance(request,env.MEDICURIA_PUBLIC_ORIGIN);}
  catch{return {error:reject(403,"request_provenance_denied")};}
 }
 const opaqueRequired=env?.MEDICURIA_REQUIRE_OPAQUE_STAFF_SESSION==="1";
 // Only readers that name no patient or run the audited disclosure check opt in to the bound runtime. Every other caller stays closed.
 if(opaqueRequired&&sessionResolver===null){
  const authority=boundRuntime===true?boundClinicalAuthority(env):null;
  if(!authority)return {error:reject(503,"opaque_session_not_integrated")};
  sessionResolver=authority.authorize;
  auditWriter=authority.auditWriter;
 }
 let facilityRead=null;
 // Staff session cookie resolved through per-service token exchange. Only when the opaque session is not mandated and a real cell origin is configured.
 if(sessionResolver===null&&!opaqueRequired&&exchangeSessionConfigured(env)){
  const cellOrigin=configuredCellOrigin(env);
  if(!cellOrigin)return {error:reject(503,"cell_not_integrated")};
  // The facility read needs only the bearer, so it travels beside the session read instead of after it. Both are read afresh for every request,
  // and the facility's answer is looked at only after the session and its rights were accepted. safeFetch never rejects.
  sessionResolver=createExchangedSessionResolver({env,origin:cellOrigin,fetcher,beside:bearer=>{facilityRead={bearer,answer:safeFetch(cellOrigin,"/api/v1/facility/context",bearer,fetcher)};}});
 }
 if(opaqueRequired&&typeof sessionResolver!=="function")
  return {error:reject(503,"opaque_session_not_integrated")};
 let staff;
 if(sessionResolver!==null){
  if(typeof sessionResolver!=="function")
   return {error:reject(503,"session_resolver_invalid")};
  try{staff=await sessionResolver(request);}catch(e){
   // Not read is not signed out: 503 is read again by the page (lib/steady-reads.mjs).
   if(e?.status===503)return {error:reject(503,"session_unavailable")};
   if(e?.status===404)return {error:reject(404,"not_found")};
   return {error:reject(401,"authentication_required")};
  }
  const validSession=staff&&validUuid(staff.actorId)&&validUuid(staff.tenantId)&&
   validUuid(staff.facilityId)&&Number.isSafeInteger(staff.sessionExpiresAt)&&
   staff.sessionExpiresAt>Date.now()&&typeof staff.bearer==="string"&&
   /^[A-Za-z0-9_.~-]{16,8192}$/.test(staff.bearer)&&
   Array.isArray(staff.capabilities)&&staff.capabilities.length>0&&
   staff.capabilities.length<=512&&new Set(staff.capabilities).size===staff.capabilities.length&&
   staff.capabilities.every(x=>typeof x==="string"&&/^[a-z][a-z0-9:._-]{2,63}$/.test(x));
  if(!validSession)return {error:reject(401,"authentication_required")};
 }else staff=readSessionCookie(request.headers.get("cookie"),{env});
 if(!staff)return {error:reject(401,"authentication_required")};
 if(["production","staging"].includes(env?.MEDICURIA_RUNTIME_MODE)){
  try{requireClinicalCellAffinity(staff,env);}
  catch{return {error:reject(404,"not_found")};}
 }

 // Several rights in a list: any one of them opens the read (a settings page is read by who may change it too).
 if(![capability].flat().some(c=>staff.capabilities.includes(c))||!additionalCapabilities.every(c=>staff.capabilities.includes(c)))return {error:reject(404,"not_found")};
 const origin=configuredCellOrigin(env);
 if(!origin)return {error:reject(503,"cell_not_integrated")};
 const facility=await (facilityRead?.bearer===staff.bearer?facilityRead.answer:safeFetch(origin,"/api/v1/facility/context",staff.bearer,fetcher));
 if(facility.status!==200)return {error:reject(facility.status===401?401:facility.status===404?404:503,"facility_unavailable")};
 if(!verifyFacility(facility.body,staff))return {error:reject(404,"not_found")};
 return {staff,origin,fetcher,facility:facility.body,auditWriter};
}
export async function readFacility(request,options={}){
 const scope=await admission(request,{...options,capability:"facility:view"},{boundRuntime:true});
 if(scope.error)return scope.error;
 return ok({facilityId:scope.facility.facilityId,revision:scope.facility.revision});
}
/**
 * Confirms one patient for the person asking. Needs patient:view. Where disclosure control is on, a refusal answers 404 like an unknown
 * patient.
 */
export async function readPatient(request,patientId,options={}){
 if(!validUuid(patientId))return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"patient:view"},{boundRuntime:true});
 if(scope.error)return scope.error;
 const disclosureEnv=options.env??process.env;
 if(disclosureEnv.MEDICURIA_AUDIT_DENIED_PATIENT_DISCLOSURE==="1"&&
    disclosureEnv.MEDICURIA_REQUIRE_PATIENT_DISCLOSURE!=="1")
  return reject(503,"patient_policy_not_integrated");
 if(disclosureEnv.MEDICURIA_REQUIRE_PATIENT_DISCLOSURE==="1"){
  try{
   const args={origin:scope.origin,fetcher:scope.fetcher,
    nowMs:options.nowMs??Date.now()};
   if(disclosureEnv.MEDICURIA_AUDIT_DENIED_PATIENT_DISCLOSURE==="1")
    await authorizeAuditedPatientDisclosure(scope.staff,patientId,"patient.demographics",{
     ...args,auditWriter:scope.auditWriter
    });
   else await authorizePatientDisclosure(scope.staff,patientId,"patient.demographics",args);
  }catch{return reject(404,"not_found");}
 }
 const result=await safeFetch(scope.origin,"/api/v1/patients/"+encodeURIComponent(patientId),scope.staff.bearer,scope.fetcher);
 if(result.status!==200)return reject(result.status===401?401:result.status===404?404:503,result.status===404?"not_found":"patient_unavailable");
 if(!verifyPatient(result.body,patientId))return reject(503,"invalid_source_record");
 return ok({patientId,identityStatus:result.body.identityStatus,revision:result.body.revision,facilityId:scope.staff.facilityId});
}
/** Reads one triage case. Needs triage:read and patient:view. The patient is verified before the case is read. */
export async function readTriageCase(request,patientId,caseId,options={}){
 if(!validUuid(patientId)||!validUuid(caseId))return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"triage:read",additionalCapabilities:["patient:view"]});
 if(scope.error)return scope.error;
 if(!scope.staff.capabilities.includes("patient:view"))return reject(404,"not_found");
 const record=await safeFetch(scope.origin,"/api/v1/patients/"+encodeURIComponent(patientId),scope.staff.bearer,scope.fetcher);
 if(record.status!==200)return reject(record.status===401?401:record.status===404?404:503,"patient_unavailable");
 if(!verifyPatient(record.body,patientId))return reject(503,"invalid_source_record");
 const path="/api/v1/triage/patients/"+encodeURIComponent(patientId)+"/cases/"+encodeURIComponent(caseId);
 const result=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher);
 if(result.status!==200)return reject(result.status===401?401:result.status===404?404:503,"triage_unavailable");
 if(!verifyTriageCase(result.body,caseId))return reject(503,"invalid_source_record");
 return ok({case:result.body.case,facilityId:scope.staff.facilityId});
}
export async function readCellHealth(request,options={}){
 const env=options.env??process.env,fetcher=options.fetcher??fetch;
 const origin=configuredCellOrigin(env);
 if(!origin)return reject(503,"cell_not_integrated");
 const [live,ready]=await Promise.all([
  safeFetch(origin,"/health/live",null,fetcher),
  safeFetch(origin,"/health/ready",null,fetcher)
 ]);
 if(live.status!==200||live.body?.process!=="alive")return reject(503,"clinical_service_unavailable");
 if(ready.status!==200||ready.body?.status!=="ready")return reject(503,"clinical_integrations_not_ready");
 return ok({process:"alive",readiness:"ready",kind:"service_health_only",clinicalCertification:false});
}

const worklistViewNames=new Set(["FACILITY_QUEUE","STATION_QUEUE","PENDING_HANDOVERS","MANUAL_ESCALATIONS","PENDING_REASSESSMENTS","SAFETY_HOLDS","CLINICIAN_WORKLIST","ARRIVALS_SINCE"]);
export function validateTriageViewRequest(value){
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const allowed=new Set(["view","caseIds","stationOrClinician","after"]);
 if(Object.keys(value).some(x=>!allowed.has(x)))return null;
 if(!worklistViewNames.has(value.view)||!Array.isArray(value.caseIds)||value.caseIds.length<1||value.caseIds.length>50||!value.caseIds.every(validUuid)||new Set(value.caseIds).size!==value.caseIds.length)return null;
 const station=["STATION_QUEUE","CLINICIAN_WORKLIST"].includes(value.view),time=value.view==="ARRIVALS_SINCE";
 if(station!==("stationOrClinician" in value)||time!==("after" in value))return null;
 if(station&&!validUuid(value.stationOrClinician))return null;
 if(time&&(typeof value.after!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value.after)||!Number.isFinite(Date.parse(value.after))))return null;
 return Object.freeze({view:value.view,caseIds:Object.freeze([...value.caseIds]),...(station?{stationOrClinician:value.stationOrClinician}:{}),...(time?{after:value.after}:{})});
}
async function readBoundedJsonRequest(request,maxBytes=4096){
 if(!request.body)return null;
 const length=request.headers.get("content-length");
 if(length!==null&&(!/^\d{1,5}$/.test(length)||Number(length)>maxBytes))return null;
 const reader=request.body.getReader();const chunks=[];let size=0;
 try{
  for(;;){const entry=await reader.read();if(entry.done)break;size+=entry.value.byteLength;if(size>maxBytes){await reader.cancel();return null;}chunks.push(entry.value);}
 }catch{return null;}finally{reader.releaseLock();}
 try{
  const all=new Uint8Array(size);let offset=0;for(const x of chunks){all.set(x,offset);offset+=x.length;}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));
 }catch{return null;}
}
/**
 * Reads up to 50 named triage cases of one patient. Needs triage:read and patient:view. An answer with a case that was not asked for is
 * refused.
 */
export async function readTriageWorklist(request,patientId,options={}){
 if(!validUuid(patientId))return reject(400,"invalid_request");
 const originHeader=request.headers.get("origin");
 // Behind reverse proxies Next's internal request URL may use a different host
 // from the browser-visible origin. Compare against the deployment-owned URL,
 // never the caller-controlled Host/X-Forwarded-Host headers.
 const expectedOrigin=options.env?.MEDICURIA_WEB_PUBLIC_ORIGIN??process.env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin;
 let configuredWebOrigin;
 try {
  const u=new URL(expectedOrigin);
  if(u.username||u.password||u.search||u.hash||u.pathname!=="/"||
     (u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname))))
    return reject(503,"web_origin_not_configured");
  configuredWebOrigin=u.origin;
 }catch{return reject(503,"web_origin_not_configured");}
 if(!originHeader||originHeader!==configuredWebOrigin)return reject(403,"origin_denied");
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 const input=validateTriageViewRequest(await readBoundedJsonRequest(request));
 if(!input)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"triage:read",additionalCapabilities:["patient:view"]});
 if(scope.error)return scope.error;
 if(!scope.staff.capabilities.includes("patient:view"))return reject(404,"not_found");
 const patientRecord=await safeFetch(scope.origin,"/api/v1/patients/"+patientId,scope.staff.bearer,scope.fetcher);
 if(patientRecord.status!==200)return reject(patientRecord.status===401?401:patientRecord.status===404?404:503,"patient_unavailable");
 if(!verifyPatient(patientRecord.body,patientId))return reject(503,"invalid_source_record");
 const result=await safeFetch(scope.origin,"/api/v1/triage/patients/"+patientId+"/views/"+input.view,scope.staff.bearer,scope.fetcher,{method:"POST",body:Object.fromEntries(Object.entries(input).filter(([k])=>k!=="view")),maxBytes:32768});
 if(result.status!==200)return reject(result.status===401?401:result.status===404?404:503,"triage_unavailable");
 const entries=result.body.cases;
 if(Object.keys(result.body).length!==1||!Array.isArray(entries)||entries.length>input.caseIds.length||entries.length>50)return reject(503,"invalid_source_record");
 const seen=new Set();
 for(const row of entries){
  if(!row||typeof row.caseId!=="string"||!input.caseIds.includes(row.caseId)||seen.has(row.caseId)||!verifyTriageCase({case:row},row.caseId))return reject(503,"invalid_source_record");
  seen.add(row.caseId);
 }
 return ok({cases:entries,facilityId:scope.staff.facilityId,view:input.view});
}


/**
 * M03-S04: bounded patient-scoped reassessment/audit read. Never infers clinical
 * reassessment from an event name, and never permits an assessment write.
 * Facility, patient and case are verified before the audit source is queried.
 */
const auditOperation=/^[A-Z_]{2,80}$/;
const auditDigest=/^[0-9a-f]{64}$/;
const auditInstant=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/;
/** Accepts a page of triage history only when its revisions rise after the one asked for. Anything else is null and is not shown. */
export function validateTriageAuditPage(raw,afterRevision){
 if(!Number.isSafeInteger(afterRevision)||afterRevision<0||afterRevision>2147483647)return null;
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||
   Object.keys(raw).sort().join(",")!=="history,nextAfterRevision"||
   !Array.isArray(raw.history)||raw.history.length>100)return null;
 let prior=afterRevision;
 const result=[];
 for(const item of raw.history){
  if(!item||typeof item!=="object"||Array.isArray(item)||
    Object.keys(item).sort().join(",")!=="digest,occurredAt,operation,revision"||
    !Number.isSafeInteger(item.revision)||item.revision<=prior||item.revision>2147483647||
    typeof item.operation!=="string"||!auditOperation.test(item.operation)||
    typeof item.occurredAt!=="string"||!auditInstant.test(item.occurredAt)||
    !Number.isFinite(Date.parse(item.occurredAt))||
    typeof item.digest!=="string"||!auditDigest.test(item.digest))return null;
  prior=item.revision;
  result.push({revision:item.revision,operation:item.operation,occurredAt:item.occurredAt,digest:item.digest});
 }
 const next=raw.nextAfterRevision;
 if(next!==null&&(!Number.isSafeInteger(next)||next!==prior||result.length!==100||prior===afterRevision))return null;
 return {history:result,nextAfterRevision:next};
}
/** Reads one page of a triage case's history. Needs triage:read and patient:view. The patient and the case are verified first. */
export async function readTriageAudit(request,patientId,caseId,options={}){
 if(!validUuid(patientId)||!validUuid(caseId))return reject(400,"invalid_request");
 let afterRevision;
 try{
  const url=new URL(request.url);
  if([...url.searchParams.keys()].some(x=>x!=="afterRevision")||
   url.searchParams.getAll("afterRevision").length>1)return reject(400,"invalid_cursor");
  const raw=url.searchParams.get("afterRevision")??"0";
  if(!/^(?:0|[1-9]\d{0,9})$/.test(raw))return reject(400,"invalid_cursor");
  afterRevision=Number(raw);
  if(afterRevision>2147483647)return reject(400,"invalid_cursor");
 }catch{return reject(400,"invalid_cursor");}
 const scope=await admission(request,{...options,capability:"triage:read",additionalCapabilities:["patient:view"]});
 if(scope.error)return scope.error;
 if(!scope.staff.capabilities.includes("patient:view"))return reject(404,"not_found");
 const patientSource=await safeFetch(scope.origin,"/api/v1/patients/"+patientId,scope.staff.bearer,scope.fetcher);
 if(patientSource.status!==200)return reject(patientSource.status===401?401:patientSource.status===404?404:503,"patient_unavailable");
 if(!verifyPatient(patientSource.body,patientId))return reject(503,"invalid_source_record");
 const stem="/api/v1/triage/patients/"+patientId+"/cases/"+caseId;
 const caseSource=await safeFetch(scope.origin,stem,scope.staff.bearer,scope.fetcher);
 if(caseSource.status!==200)return reject(caseSource.status===401?401:caseSource.status===404?404:503,"case_unavailable");
 if(!verifyTriageCase(caseSource.body,caseId))return reject(503,"invalid_source_record");
 const history=await safeFetch(scope.origin,stem+"/history?afterRevision="+afterRevision,scope.staff.bearer,scope.fetcher,{maxBytes:32768});
 if(history.status!==200)return reject(history.status===401?401:history.status===404?404:503,"audit_unavailable");
 const verified=validateTriageAuditPage(history.body,afterRevision);
 if(!verified||verified.history.some(event=>event.revision>caseSource.body.case.revision))return reject(503,"invalid_source_record");
 // Only source-verified non-PHI audit metadata is projected to the browser.
 return ok({
  patientId,caseId,facilityId:scope.staff.facilityId,
  currentCaseRevision:caseSource.body.case.revision,
  history:verified.history,nextAfterRevision:verified.nextAfterRevision
 });
}

const FACILITY_QUEUE_VIEWS=new Set(["FACILITY_QUEUE","STATION_QUEUE","PENDING_HANDOVERS","MANUAL_ESCALATIONS","PENDING_REASSESSMENTS","SAFETY_HOLDS","CLINICIAN_WORKLIST","ARRIVALS_SINCE","AWAITING_PRIORITY","AWAITING_ASSIGNMENT","CONSULTATION_WAITING"]);
const QUEUE_ITEM_KEYS="arrivedAt,assignee,caseId,emergency,firstLook,manualEscalation,patientId,paused,paymentCheckedAt,paymentState,revision,safetyHold,stage,station";
const QUEUE_PAYMENT=new Set([null,"EMERGENCY_BYPASS","UNAVAILABLE","NO_ACCOUNT","NO_CHARGE","UNPAID","PARTIAL","DISPUTED","UNVERIFIED_ELECTRONIC","PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED","POLICY_NOT_CONFIGURED","FEE_NOT_CONFIGURED","PAY_LATER","EMERGENCY_PAYMENT_DEFERRED","TO_BE_PAID"]);
const optionalText=(v,max)=>v===undefined||v===null||(typeof v==="string"&&v.length<=max);
/** M03-S01 facility queue. Query is a closed allowlist; the service lists only patients in the verified actor's care scope, each with its own evidence. */
export async function readFacilityTriageQueue(request,options={}){
 const params=new URL(request.url).searchParams;
 for(const k of params.keys())if(!["view","stationOrClinician","after"].includes(k)||params.getAll(k).length!==1)return reject(400,"invalid_request");
 const view=params.get("view"),station=params.get("stationOrClinician"),after=params.get("after");
 if(!FACILITY_QUEUE_VIEWS.has(view)||(station!==null&&!validUuid(station))||(after!==null&&(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(after)||!Number.isFinite(Date.parse(after)))))return reject(400,"invalid_request");
 const needsStation=view==="STATION_QUEUE"||view==="CLINICIAN_WORKLIST",needsAfter=view==="ARRIVALS_SINCE";
 if(needsStation!==(station!==null)||needsAfter!==(after!==null))return reject(400,"invalid_request");
 const env=options.env??process.env;
 if(demoLoginEnabled(env)&&!configuredCellOrigin(env)){
  const minsAgo=m=>new Date(Date.now()-m*60_000).toISOString();
  const base=[
   {caseId:"33333333-3333-4333-8333-333333333301",patientId:"11111111-1111-4111-8111-111111111101",stage:"WAITING",revision:3,station:null,assignee:null,arrivedAt:minsAgo(42),paused:false,safetyHold:false,manualEscalation:true,emergency:true,firstLook:"EMERGENCY",paymentState:"EMERGENCY_BYPASS",paymentCheckedAt:minsAgo(40),priorityCode:"P1",consultationPoint:"Resus Bay 1"},
   {caseId:"33333333-3333-4333-8333-333333333302",patientId:"11111111-1111-4111-8111-111111111104",stage:"ASSESSING",revision:2,station:null,assignee:null,arrivedAt:minsAgo(27),paused:false,safetyHold:false,manualEscalation:false,emergency:false,firstLook:"NO_EMERGENCY_SIGNS",paymentState:"INSURED",paymentCheckedAt:minsAgo(25),priorityCode:"P2",consultationPoint:"Triage Room 2"},
   {caseId:"33333333-3333-4333-8333-333333333303",patientId:"11111111-1111-4111-8111-111111111102",stage:"WAITING",revision:1,station:null,assignee:null,arrivedAt:minsAgo(16),paused:false,safetyHold:false,manualEscalation:false,emergency:false,firstLook:null,paymentState:"PAID",paymentCheckedAt:minsAgo(14),priorityCode:"P3",consultationPoint:"Fast Track A"},
   {caseId:"33333333-3333-4333-8333-333333333304",patientId:"11111111-1111-4111-8111-111111111103",stage:"PRIORITIZED",revision:4,station:null,assignee:null,arrivedAt:minsAgo(58),paused:false,safetyHold:true,manualEscalation:false,emergency:false,firstLook:"NO_EMERGENCY_SIGNS",paymentState:"UNPAID",paymentCheckedAt:minsAgo(50),priorityCode:"P2",consultationPoint:"Consult Bay 4"}
  ];
  const filtered=view==="SAFETY_HOLDS"?base.filter(r=>r.safetyHold)
   :view==="MANUAL_ESCALATIONS"?base.filter(r=>r.manualEscalation)
   :view==="PENDING_REASSESSMENTS"?base.filter(r=>r.stage==="WAITING"&&r.emergency)
   :view==="PENDING_HANDOVERS"?base.filter(r=>r.stage==="PRIORITIZED")
   :base;
  return ok({items:filtered,truncated:false,facilityId:"00000000-0000-4000-8000-000000000001",view});
 }
 const scope=await admission(request,{...options,capability:"triage:read",additionalCapabilities:["patient:view"]});// Reading the list is triage:read (the doctor sees the waiting board); operating it is triage:queue on each command.
 if(scope.error)return scope.error;
 const query=new URLSearchParams({view,...(station?{stationOrClinician:station.toLowerCase()}:{}),...(after?{after}:{})});
 const result=await safeFetch(scope.origin,"/api/v1/triage/facility-queue?"+query.toString(),scope.staff.bearer,scope.fetcher,{maxBytes:2097152,timeoutMs:25000});
 if(result.status!==200)return reject(result.status===401?401:result.status===404?404:503,"triage_unavailable");
 const b=result.body;
 // consentUnanswered: how many patients are left out because the consent check gave no answer. Only a number, absent when there are none.
 const missing=b.consentUnanswered;
 if(missing!==undefined&&!(Number.isSafeInteger(missing)&&missing>0))return reject(503,"invalid_source_record");
 if(Object.keys(b).filter(k=>k!=="consentUnanswered").sort().join(",")!=="items,truncated"||!Array.isArray(b.items)||b.items.length>1000||typeof b.truncated!=="boolean")return reject(503,"invalid_source_record");
 for(const row of b.items){
  if(!row||Object.keys(row).filter(k=>k!=="priorityCode"&&k!=="consultationPoint"&&k!=="paymentCleared"&&k!=="arrivalChannel"&&k!=="signedAt"&&k!=="visitReason"&&k!=="standing").sort().join(",")!==QUEUE_ITEM_KEYS||!validUuid(row.patientId))return reject(503,"invalid_source_record");
  // paymentCleared: the live M19 answer the routine call gate also uses (null when not read, for example for an emergency). Display only.
  const {patientId:_patient,emergency,firstLook,paymentState,paymentCheckedAt,priorityCode,consultationPoint,paymentCleared,arrivalChannel,signedAt,visitReason,standing,...summary}=row;
  if(!(paymentCleared===undefined||paymentCleared===null||typeof paymentCleared==="boolean"))return reject(503,"invalid_source_record");
  // arrivalChannel: how the patient arrived (emergency arrival filter, 19 Dec). Display only.
  if(!optionalText(priorityCode,64)||!optionalText(consultationPoint,128)||!optionalText(arrivalChannel,64))return reject(503,"invalid_source_record");
  // signedAt: when the triage assessment was signed; null while unsigned, absent from an older service. Display only.
  if(!(signedAt===undefined||signedAt===null||typeof signedAt==="string"&&Number.isFinite(Date.parse(signedAt))))return reject(503,"invalid_source_record");
  // visitReason: what the patient came for, one short line. standing: on the lists of signed cases, the answer of the single handoff read
  // (null: it could not be read). Both are absent from an older service; the screens then ask case by case.
  if(!optionalText(visitReason,200)||!(standing===undefined||standing===null||readHandoffState(standing)!==null))return reject(503,"invalid_source_record");
  if(typeof emergency!=="boolean"||![null,"EMERGENCY","NO_EMERGENCY_SIGNS"].includes(firstLook)||!QUEUE_PAYMENT.has(paymentState)||!(paymentCheckedAt===null||typeof paymentCheckedAt==="string"&&Number.isFinite(Date.parse(paymentCheckedAt))))return reject(503,"invalid_source_record");
  if(!verifyTriageCase({case:summary},row.caseId))return reject(503,"invalid_source_record");
 }
 // Whether this session may send a patient on to a consultation point (triage:queue or triage:handover): the triage screens then offer
 // "Sign and send to the doctor". A display hint only; the command route and clinical-core check the right itself on every request.
 const canSendToConsultation=["triage:queue","triage:handover"].some(x=>scope.staff.capabilities.includes(x));
 // Whether the priority names may be read (triage:prioritize): without it the screens do not ask for them (lib/triage/priority-names.ts).
 const canReadPriorityNames=scope.staff.capabilities.includes("triage:prioritize");
 return ok({items:b.items,truncated:b.truncated,...(missing?{consentUnanswered:missing}:{}),facilityId:scope.staff.facilityId,view,canSendToConsultation,canReadPriorityNames});
}
/**
 * 19 Dec, My profile > Privileges: the signed-in person's OWN capabilities, as clinical-core resolved them for this bearer
 * (GET /api/v1/security/session, the same read the shell uses). Only the caller's own list; never another person's, no PHI.
 */
export async function readMyCapabilities(request,options={}){
 const scope=await admission(request,{...options,capability:"facility:view"},{boundRuntime:true});
 if(scope.error)return scope.error;
 return ok({capabilities:[...scope.staff.capabilities].sort()});
}
