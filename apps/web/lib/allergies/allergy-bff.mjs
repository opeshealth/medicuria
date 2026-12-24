/**
 * M07 allergies BFF. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * Same shape as the M05 note-command BFF: strict allow-list of routes and closed request bodies, origin + content-type + size checks, scope (tenant, facility,
 * actor, capabilities) NEVER read from the browser, the staff-session bearer never reaches the browser. Fails closed:
 *   503 module_not_authorized  unless MEDICURIA_M07_ENABLED=true AND MEDICURIA_M07_AUTHORIZATION_REF are both configured (checked first, for every route and method)
 *   503 cell_not_integrated    until a trusted clinical cell origin is configured
 * The backend (AllergyHttpHandler) remains authoritative for every rule; nothing here supplies clinical content.
 */
import {admission,validUuid,configuredCellOrigin} from "../clinical-cell.mjs";
import {ASK_HEADER,reasonPatient} from "../restricted-records/record-reason.mjs";
import {csrfMatches} from "../clinical-csrf.mjs";

const privacy={"Cache-Control":"no-store, private","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","X-Robots-Tag":"noindex, nofollow","Content-Type":"application/json; charset=utf-8"};
const reply=(status,value)=>new Response(JSON.stringify(value),{status,headers:privacy});
const problem=(status,code)=>reply(status,{status,code});
const REF=/^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$/;

/** Both an explicit enable flag and a non-empty authorization reference are required. */
export function moduleAuthorized(env=process.env){
 return env?.MEDICURIA_M07_ENABLED==="true"&&typeof env?.MEDICURIA_M07_AUTHORIZATION_REF==="string"&&REF.test(env.MEDICURIA_M07_AUTHORIZATION_REF.trim());
}

const P="/api/v1/clinical";
/** The browser-facing verbs and the exact upstream route each one maps to. */
export const VERBS=Object.freeze({
 summary:{method:"GET",subject:"patient",cap:"allergy:read",path:id=>P+"/patients/"+id+"/allergies"},
 history:{method:"GET",subject:"allergy",cap:"allergy:read",path:id=>P+"/allergies/"+id},
 reconciliations:{method:"GET",subject:"patient",cap:"allergy:read",path:id=>P+"/patients/"+id+"/allergy-reconciliations"},
 record:{method:"POST",upstreamMethod:"POST",subject:"patient",cap:"allergy:record",path:id=>P+"/patients/"+id+"/allergies"},
 correct:{method:"POST",upstreamMethod:"PATCH",subject:"allergy",cap:"allergy:correct",ifMatch:true,path:id=>P+"/allergies/"+id},
 assess:{method:"POST",upstreamMethod:"POST",subject:"patient",cap:"allergy:assess",path:id=>P+"/patients/"+id+"/allergy-assessments"},
 prepare:{method:"POST",upstreamMethod:"POST",subject:"patient",cap:"allergy:reconcile",path:id=>P+"/patients/"+id+"/allergy-reconciliations"},
 decide:{method:"POST",upstreamMethod:"POST",subject:"reconciliation",cap:"allergy:reconcile:check",path:id=>P+"/allergy-reconciliations/"+id+"/decision"},
 /** Checker worklist of the facility (audit R-W3-02): the only verb without a subject; the service also requires allergy:read. */
 /** The summaries of one list of patients, asked with ?patients=a,b (1 to 50); each patient is still checked and audited by the service. */
 summaries:{method:"GET",subject:"none",list:"patients",cap:"allergy:read",path:()=>P+"/allergy-summaries"},
 pending:{method:"GET",subject:"none",cap:"allergy:reconcile:check",path:()=>P+"/allergy-reconciliations"}
});

const TYPES=["allergy","intolerance"],CATEGORIES=["food","medication","environment","biologic"],CRITICALITY=["low","high","unable-to-assess"],CLINICAL=["active","inactive","resolved"];
const VERIFICATION=["unconfirmed","presumed","confirmed","refuted","entered-in-error"],SEVERITY=["mild","moderate","severe"],SOURCES=["PATIENT","CAREGIVER","CLINICIAN","EXTERNAL_RECORD","TRANSFER_DOCUMENT"];
const STATES=["UNKNOWN","NO_KNOWN_ALLERGIES","HAS_ALLERGIES"],CONTEXTS=["ADMISSION","TRANSFER","DISCHARGE"],DISPOSITIONS=["CONFIRM_CURRENT","RESOLVE","REFUTE","ENTER_IN_ERROR","ADD_INCOMING"],DECISIONS=["CONFIRM","REJECT","CANCEL"];
export const VOCABULARY=Object.freeze({TYPES,CATEGORIES,CRITICALITY,CLINICAL,VERIFICATION,SEVERITY,SOURCES,STATES,CONTEXTS,DISPOSITIONS,DECISIONS});
const SYSTEM=/^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$/,CODE=/^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$/,VERSION=/^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,63}$/,SREF=/^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,127}$/,REASON=/^[A-Z][A-Z0-9_]{2,63}$/,DATE=/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function closed(v,required,optional=[]){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const keys=Object.keys(v);
 if(!required.every(k=>keys.includes(k)))return null;
 const all=new Set([...required,...optional]);
 return keys.every(k=>all.has(k))?v:null;
}
const text=(x,max)=>typeof x==="string"&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
const opt=(v,k,test)=>v[k]===undefined||v[k]===null?true:test(v[k]);

/** Closed entry (record / correct / incoming). Returns a clean object or null. */
export function parseEntry(e){
 const v=closed(e,["type","verificationStatus","substance","sourceType"],["category","criticality","clinicalStatus","reactions","onsetOn","sourceRef","reasonCode"]);
 if(!v)return null;
 if(!TYPES.includes(v.type)||!VERIFICATION.includes(v.verificationStatus)||!SOURCES.includes(v.sourceType))return null;
 if(!opt(v,"category",x=>CATEGORIES.includes(x))||!opt(v,"criticality",x=>CRITICALITY.includes(x))||!opt(v,"clinicalStatus",x=>CLINICAL.includes(x)))return null;
 if(!opt(v,"onsetOn",x=>typeof x==="string"&&DATE.test(x))||!opt(v,"sourceRef",x=>typeof x==="string"&&SREF.test(x))||!opt(v,"reasonCode",x=>typeof x==="string"&&REASON.test(x)))return null;
 const s=closed(v.substance,[],["system","code","version","display","text"]);
 if(!s)return null;
 const coded=s.system!==undefined||s.code!==undefined;
 if(coded){
  if(typeof s.system!=="string"||!SYSTEM.test(s.system)||typeof s.code!=="string"||!CODE.test(s.code)||s.text!==undefined)return null;
  if(!opt(s,"version",x=>typeof x==="string"&&VERSION.test(x))||!opt(s,"display",x=>text(x,200)))return null;
 }else if(!text(s.text,200)||s.version!==undefined||s.display!==undefined)return null;
 const reactions=[];
 if(v.reactions!==undefined){
  if(!Array.isArray(v.reactions)||v.reactions.length>20)return null;
  for(const r of v.reactions){
   const c=closed(r,["system","code"],["display","severity"]);
   if(!c||typeof c.system!=="string"||!SYSTEM.test(c.system)||typeof c.code!=="string"||!CODE.test(c.code)||!opt(c,"display",x=>text(x,200))||!opt(c,"severity",x=>SEVERITY.includes(x)))return null;
   reactions.push(Object.fromEntries(Object.entries(c).filter(([,x])=>x!==null&&x!==undefined)));
  }
 }
 const out={type:v.type,verificationStatus:v.verificationStatus,substance:Object.fromEntries(Object.entries(s).filter(([,x])=>x!==null&&x!==undefined)),sourceType:v.sourceType};
 for(const k of ["category","criticality","onsetOn","sourceRef","reasonCode"])if(v[k]!==undefined&&v[k]!==null)out[k]=v[k];
 if(v.clinicalStatus!==undefined)out.clinicalStatus=v.clinicalStatus;   // explicit null is meaningful for entered-in-error (FHIR ait-2)
 if(reactions.length)out.reactions=reactions;
 return out;
}

/** Closed body per verb; returns a frozen clean object or null. commandId must be a canonical lower-case UUID the browser generated. */
export function parseBody(verb,v){
 const cmd=x=>validUuid(x)&&x===x.toLowerCase();
 switch(verb){
  case "record":case "correct":{
   if(!v||typeof v!=="object"||Array.isArray(v)||!cmd(v.commandId))return null;
   const {commandId,...rest}=v;const e=parseEntry(rest);
   if(!e||(verb==="correct"&&e.reasonCode===undefined))return null;
   return Object.freeze({commandId,...e});
  }
  case "assess":{
   const b=closed(v,["commandId","kind","sourceType"],["reasonCode","sourceRef"]);
   if(!b||!cmd(b.commandId)||!["NO_KNOWN_ALLERGIES","UNKNOWN"].includes(b.kind)||!SOURCES.includes(b.sourceType)||!opt(b,"reasonCode",x=>typeof x==="string"&&REASON.test(x))||!opt(b,"sourceRef",x=>typeof x==="string"&&SREF.test(x)))return null;
   if(b.kind==="UNKNOWN"&&!b.reasonCode)return null;
   return Object.freeze(Object.fromEntries(Object.entries(b).filter(([,x])=>x!==null&&x!==undefined)));
  }
  case "prepare":{
   const b=closed(v,["commandId","contextType","declaredState","sourceType","lines"],["contextRef","reasonCode","sourceRef"]);
   if(!b||!cmd(b.commandId)||!CONTEXTS.includes(b.contextType)||!STATES.includes(b.declaredState)||!SOURCES.includes(b.sourceType))return null;
   if(!opt(b,"contextRef",x=>cmd(x))||!opt(b,"reasonCode",x=>typeof x==="string"&&REASON.test(x))||!opt(b,"sourceRef",x=>typeof x==="string"&&SREF.test(x)))return null;
   if(b.declaredState==="UNKNOWN"&&!b.reasonCode)return null;
   if(!Array.isArray(b.lines)||b.lines.length>100)return null;
   const lines=[];
   for(const l of b.lines){
    const c=closed(l,["disposition"],["allergyId","observedVersion","reasonCode","incoming"]);
    if(!c||!DISPOSITIONS.includes(c.disposition)||!opt(c,"reasonCode",x=>typeof x==="string"&&REASON.test(x)))return null;
    if(c.disposition==="ADD_INCOMING"){
     const inc=parseEntry(c.incoming);
     if(!inc||c.allergyId!==undefined||c.observedVersion!==undefined)return null;
     lines.push({disposition:c.disposition,...(c.reasonCode?{reasonCode:c.reasonCode}:{}),incoming:inc});
    }else{
     if(c.incoming!==undefined||!cmd(c.allergyId)||!Number.isSafeInteger(c.observedVersion)||c.observedVersion<1||c.observedVersion>1000000)return null;
     if((c.disposition==="REFUTE"||c.disposition==="ENTER_IN_ERROR")&&!c.reasonCode)return null;
     lines.push({disposition:c.disposition,allergyId:c.allergyId,observedVersion:c.observedVersion,...(c.reasonCode?{reasonCode:c.reasonCode}:{})});
    }
   }
   return Object.freeze({...Object.fromEntries(Object.entries(b).filter(([k,x])=>k!=="lines"&&x!==null&&x!==undefined)),lines});
  }
  case "decide":{
   const b=closed(v,["commandId","decision"],["reasonCode"]);
   if(!b||!cmd(b.commandId)||!DECISIONS.includes(b.decision)||!opt(b,"reasonCode",x=>typeof x==="string"&&REASON.test(x)))return null;
   if(b.decision==="REJECT"&&!b.reasonCode)return null;
   return Object.freeze(Object.fromEntries(Object.entries(b).filter(([,x])=>x!==null&&x!==undefined)));
  }
  default:return null;
 }
}

const PASS=new Set([200,201,400,401,403,404,409,412,422,503]);
/**
 * One call to clinical-core with a time limit, no redirects and at most 1 MiB. A doubtful answer becomes 503, never an empty allergy
 * list. Of a refusal only its code reaches the browser, and for a missing opening reason also the patient it concerns.
 */
export async function upstream(origin,path,bearer,fetcher,{method,body,ifMatch}){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),9000);
 try{
  const headers={Accept:"application/json",Authorization:"Bearer "+bearer,...(method==="GET"?ASK_HEADER:{})};
  if(body!==undefined){headers["Content-Type"]="application/json";}
  if(ifMatch!==undefined)headers["If-Match"]='"'+ifMatch+'"';
  const r=await fetcher(origin+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)}),cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal});
  if(r.redirected===true||(r.url&&new URL(r.url).origin!==origin)||!PASS.has(r.status))return problem(503,"allergies_upstream_unavailable");
  if(!r.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return problem(503,"allergies_protocol_error");
  const length=r.headers.get("content-length");
  if(length!==null&&(!/^\d{1,7}$/.test(length)||Number(length)>1048576))return problem(503,"allergies_response_too_large");
  if(!r.body)return problem(503,"allergies_protocol_error");
  const reader=r.body.getReader();const chunks=[];let size=0;
  try{for(;;){const n=await reader.read();if(n.done)break;size+=n.value.byteLength;if(size>1048576){await reader.cancel();return problem(503,"allergies_response_too_large");}chunks.push(n.value);}}
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.length;}
  const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(!value||typeof value!=="object"||Array.isArray(value))return problem(503,"allergies_protocol_error");
  if(r.status>=400){   // only the stable refusal code crosses to the browser
   const code=typeof value.code==="string"&&/^[a-z][a-z0-9_]{2,63}$/.test(value.code)?value.code:"request_failed";
   const patientId=reasonPatient(r.status,value);
   return patientId?reply(409,{status:409,code,patientId}):problem(r.status,code); // the page asks for the reason and reads again
  }
  return reply(r.status,value);
 }catch{return problem(503,"allergies_unavailable");}
 finally{clearTimeout(timer);}
}

/**
 * Handles one browser request. `bodyText` is the already byte-bounded body (apps/web/lib/bounded-body.ts) for POST routes, otherwise null.
 * Order of refusal: module gate -> route -> origin -> content type -> body shape -> session/scope -> cell -> upstream.
 */
export async function handleAllergyRequest(request,verb,subjectId,bodyText,options={}){
 const env=options.env??process.env;
 if(!moduleAuthorized(env))return problem(503,"module_not_authorized");
 const spec=typeof verb==="string"&&Object.hasOwn(VERBS,verb)?VERBS[verb]:null;
 if(!spec||(spec.subject==="none"?subjectId!==null:!validUuid(subjectId)))return problem(404,"not_found");
 if(request.method!==spec.method)return problem(405,"method_not_allowed");
 const url=new URL(request.url);
 let query="";
 if(spec.list){
  const ids=url.searchParams.get(spec.list)?.split(",")??[];
  if(url.searchParams.size!==1||ids.length<1||ids.length>50||!ids.every(validUuid)||new Set(ids.map(x=>x.toLowerCase())).size!==ids.length)return problem(400,"invalid_request");
  query="?"+spec.list+"="+ids.join(",").toLowerCase();
 }else if(url.search!=="")return problem(400,"invalid_request");
 let body;
 if(spec.method==="POST"){
  let web;
  try{
   const u=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??url.origin);
   if(u.username||u.password||u.search||u.hash||u.pathname!=="/"||(u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname))))return problem(503,"web_origin_not_configured");
   web=u.origin;
  }catch{return problem(503,"web_origin_not_configured");}
  const origin=request.headers.get("origin");
  if(!origin||origin!==web)return problem(403,"origin_denied");
  if(!csrfMatches(request))return problem(403,"csrf_denied");
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return problem(415,"unsupported_media_type");
  if(typeof bodyText!=="string"||bodyText.length===0||bodyText.length>8192)return problem(400,"invalid_request");
  let parsed;try{parsed=JSON.parse(bodyText);}catch{return problem(400,"invalid_request");}
  body=parseBody(verb,parsed);
  if(!body)return problem(400,"invalid_request");
 }else if(request.headers.get("content-length")!==null&&request.headers.get("content-length")!=="0")return problem(400,"invalid_request");
 let ifMatch;
 if(spec.ifMatch){
  const m=/^"([1-9][0-9]{0,8})"$/.exec(request.headers.get("if-match")||"");
  if(!m)return problem(400,"invalid_request");
  ifMatch=Number(m[1]);
 }
 const capability=verb==="decide"&&body.decision==="CANCEL"?"allergy:reconcile":spec.cap;
 const scope=await admission(request,{...options,env,capability});
 if(scope.error)return scope.error;
 const path=spec.path(subjectId===null?null:subjectId.toLowerCase())+query;
 return upstream(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:spec.upstreamMethod??"GET",body,ifMatch});
}
export {configuredCellOrigin};
