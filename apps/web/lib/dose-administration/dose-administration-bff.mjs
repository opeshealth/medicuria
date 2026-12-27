/**
 * M09 medication administration BFF. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * Same shape as the M05 note-command and M07 BFFs: strict allow-list of routes and closed request bodies, origin + content-type + size checks, scope never read from the browser, the
 * staff-session bearer never reaches the browser. Fails closed: 503 module_not_authorized unless MEDICURIA_M09_ENABLED=true AND MEDICURIA_M09_AUTHORIZATION_REF are both configured (checked
 * first, for every route and method); 503 cell_not_integrated until a trusted clinical cell origin is configured. The backend stays authoritative; nothing here supplies clinical content.
 */
import {createHash} from "node:crypto";
import {admission,validUuid,configuredCellOrigin} from "../clinical-cell.mjs";
import {signinBackChannel} from "../identity-and-access/pin-step-up.mjs";

const privacy={"Cache-Control":"no-store, private","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","X-Robots-Tag":"noindex, nofollow","Content-Type":"application/json; charset=utf-8"};
const reply=(status,value)=>new Response(JSON.stringify(value),{status,headers:privacy});
const problem=(status,code)=>reply(status,{status,code});
const REF=/^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$/;

export function moduleAuthorized(env=process.env){
 return env?.MEDICURIA_M09_ENABLED==="true"&&typeof env?.MEDICURIA_M09_AUTHORIZATION_REF==="string"&&REF.test(env.MEDICURIA_M09_AUTHORIZATION_REF.trim());
}

const P="/api/v1/clinical";
const A=P+"/medication-administrations";
/** The browser-facing verbs and the exact upstream route each one maps to. POST verbs that have no id in the upstream path bind the URL id to body.doseId. */
export const VERBS=Object.freeze({
 mar:{method:"GET",subject:"patient",cap:"medication:read",path:id=>P+"/patients/"+id+"/medication-administration-record"},
 history:{method:"GET",subject:"dose",cap:"medication:read",path:id=>A+"/"+id},
 fhir:{method:"GET",subject:"dose",cap:"medication:read",path:id=>A+"/"+id+"/fhir"},
 check:{method:"POST",upstreamMethod:"POST",subject:"dose",cap:"medication:check",bindDose:true,path:()=>P+"/medication-dose-checks"},
 witness:{method:"POST",upstreamMethod:"POST",subject:"dose",cap:"medication:witness",bindDose:true,path:()=>P+"/medication-dose-witnesses"},
 // The witness beside the nurse (drawing 3-nurse): staff ID and PIN go once to the sign-in service, and only its signed proof goes to the cell.
 witnessPin:{method:"POST",upstreamMethod:"POST",subject:"dose",cap:"medication:administer",bindDose:true,pinProof:true,path:()=>P+"/medication-dose-witnesses/bedside"},
 administer:{method:"POST",upstreamMethod:"POST",subject:"dose",cap:"medication:administer",bindDose:true,path:()=>A},
 outcome:{method:"POST",upstreamMethod:"POST",subject:"dose",cap:"medication:dose:outcome",bindDose:true,path:()=>P+"/medication-dose-outcomes"},
 correct:{method:"POST",upstreamMethod:"POST",subject:"dose",cap:"medication:correct",ifMatch:true,path:id=>A+"/"+id+"/corrections"},
 // Staff role home: due and overdue doses in the caller's care scope. No subject; only page and size cross, each at most once.
 worklist:{method:"GET",subject:"none",cap:"medication:read",paged:true,path:()=>P+"/medication-administration-worklist"},
 // "Doses awaiting my witness": other people's valid bedside checks that need a second person. The witness picks one; no identifier is typed.
 witnessRequests:{method:"GET",subject:"none",cap:"medication:witness",path:()=>P+"/medication-witness-requests"},
 // The checker's own check: has a second person witnessed it yet (the attestation is handed over, never copied).
 checkWitness:{method:"GET",subject:"check",cap:"medication:check",path:id=>P+"/medication-dose-checks/"+id+"/witness"},
 // Unused CORRECTION attestations by other people for one dose, picked by the witness's name.
 correctionWitnesses:{method:"GET",subject:"dose",cap:"medication:correct",path:id=>A+"/"+id+"/correction-witnesses"},
 // Identity methods and reason codes of the ACTIVE governed policy, with their reviewed wording.
 // "or": the people who propose or approve these lists read them too; no dose and no patient opens with it.
 pickLists:{method:"GET",subject:"none",cap:"medication:read",or:["medication:policy:propose","medication:policy:approve"],path:()=>P+"/medication-administration-pick-lists"},
 // Drawing 21: unwitnessed corrections nobody has countersigned yet (V1060), and the countersignature of one by a different person.
 countersignQueue:{method:"GET",subject:"none",cap:"medication:read",path:()=>P+"/medication-correction-countersigns"},
 countersign:{method:"POST",upstreamMethod:"POST",subject:"correction",cap:"medication:witness",path:id=>P+"/medication-correction-countersigns/"+id},
 // Drawing 3-nurse Reports: doses recorded in one hospital day, counted by outcome and route. Only from and to (UTC instants) cross.
 daySummary:{method:"GET",subject:"none",cap:"medication:read",window:true,path:()=>P+"/medication-administration-day-summary"}
});

const OUTCOMES=["OMITTED","REFUSED","HELD"],ENTRY_MODES=["REALTIME","LATE","DOWNTIME"],PURPOSES=["ADMINISTRATION","CORRECTION"],KINDS=["AMEND","ENTERED_IN_ERROR"];
export const VOCABULARY=Object.freeze({OUTCOMES,ENTRY_MODES,PURPOSES,KINDS});
const SYSTEM=/^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$/,CODE=/^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$/,REASON=/^[A-Z][A-Z0-9_]{2,63}$/,TOKEN=/^[A-Z][A-Z0-9_]{1,63}$/,DOSE=/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,6})?$/,INSTANT=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;

function closed(v,required,optional=[]){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const keys=Object.keys(v);
 if(!required.every(k=>keys.includes(k)))return null;
 const all=new Set([...required,...optional]);
 return keys.every(k=>all.has(k))?v:null;
}
const id=x=>typeof x==="string"&&validUuid(x)&&x===x.toLowerCase();
const ref=x=>typeof x==="string"&&REF.test(x);
const reason=x=>typeof x==="string"&&REASON.test(x);
const dose=x=>typeof x==="string"&&DOSE.test(x);
const when=x=>typeof x==="string"&&INSTANT.test(x)&&!Number.isNaN(Date.parse(x));
const version=x=>Number.isSafeInteger(x)&&x>=1;
const coded=x=>{const c=closed(x,["system","code"]);return !!c&&typeof c.system==="string"&&SYSTEM.test(c.system)&&typeof c.code==="string"&&CODE.test(c.code);};
const opt=(v,k,test)=>v[k]===undefined||test(v[k]);
/** Typed text, stored as entered: not blank, at most max characters, one line, no control characters. */
const text=max=>x=>typeof x==="string"&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
const EXPIRY=/^20[0-9]{2}-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?$/;
const given=b=>coded(b.medication)&&dose(b.doseValue)&&coded(b.unit)&&coded(b.route);

/** A standard reason or one the hospital added (V1621): the clinical service knows the list and refuses any other code. */
const SCAN_REASON=/^[A-Z][A-Z0-9_]{2,39}$/;
export const SCAN_UNAVAILABLE=Object.freeze(["SCANNER_UNAVAILABLE","WRISTBAND_UNREADABLE","PRODUCT_CODE_UNREADABLE","VERIFICATION_SERVICE_UNAVAILABLE"]);
/** Closed body per verb. commandId must be a canonical lower-case UUID. doseId is echoed from the order owner's record: the browser and this BFF never create one. */
export function parseBody(verb,v){
 switch(verb){
  case "check":{
   const b=closed(v,["commandId","doseId","patientId","orderVersion","identityMethod","medication","doseValue","unit","route"],["scanRef","scanUnavailableReason","givenAt","alreadyGiven"]);
   if(!b||!id(b.commandId)||!id(b.doseId)||!id(b.patientId)||!version(b.orderVersion)||typeof b.identityMethod!=="string"||!TOKEN.test(b.identityMethod)||!given(b)||!opt(b,"scanRef",ref)||!opt(b,"scanUnavailableReason",x=>typeof x==="string"&&SCAN_REASON.test(x))||!opt(b,"givenAt",when)||!opt(b,"alreadyGiven",x=>x===true&&b.givenAt!==undefined)||(b.scanRef!==undefined&&b.scanUnavailableReason!==undefined))return null;
   return Object.freeze({...b});
  }
  case "witness":{
   const b=closed(v,["commandId","doseId","patientId","purpose"],["checkId"]);
   if(!b||!id(b.commandId)||!id(b.doseId)||!id(b.patientId)||!PURPOSES.includes(b.purpose)||!opt(b,"checkId",id)||(b.purpose==="CORRECTION"&&b.checkId!==undefined))return null;
   return Object.freeze({...b});
  }
  case "witnessPin":{
   const b=closed(v,["commandId","doseId","patientId","checkId","staffId","pin"]);
   if(!b||!id(b.commandId)||!id(b.doseId)||!id(b.patientId)||!id(b.checkId)||!text(64)(b.staffId)||typeof b.pin!=="string"||!b.pin||b.pin.length>256)return null;
   return Object.freeze({...b});
  }
  case "administer":{
   const b=closed(v,["commandId","doseId","patientId","orderVersion","safetyRevision","medication","doseValue","unit","route","occurredAt","entryMode"],["checkId","site","witnessAttestationId","lateReasonCode","downtimeRef","batchNumber","productExpiry","rate","painScore","wastedAmount","comment","suppliedBy","detailsAsked","notKnownReason"]);
   if(!b||!id(b.commandId)||!id(b.doseId)||!id(b.patientId)||!version(b.orderVersion)||!version(b.safetyRevision)||!given(b)||!when(b.occurredAt)||!ENTRY_MODES.includes(b.entryMode))return null;
   if(!opt(b,"checkId",id)||!opt(b,"site",coded)||!opt(b,"witnessAttestationId",id)||!opt(b,"lateReasonCode",reason)||!opt(b,"downtimeRef",ref))return null;
   if(!opt(b,"batchNumber",text(64))||!opt(b,"productExpiry",x=>typeof x==="string"&&EXPIRY.test(x))||!opt(b,"rate",text(60))||!opt(b,"painScore",x=>Number.isInteger(x)&&x>=0&&x<=10)||!opt(b,"wastedAmount",text(60))||!opt(b,"comment",text(500))||!opt(b,"suppliedBy",x=>["HOSPITAL","FAMILY"].includes(x))||!opt(b,"detailsAsked",x=>typeof x==="boolean")||!opt(b,"notKnownReason",x=>text(200)(x)&&x.trim().length>2))return null;
   if((b.entryMode==="DOWNTIME")!==(b.downtimeRef!==undefined)||(b.entryMode==="REALTIME")!==(b.lateReasonCode===undefined))return null;
   return Object.freeze({...b});
  }
  case "outcome":{
   const b=closed(v,["commandId","doseId","patientId","orderVersion","outcome","reasonCode","occurredAt"],["escalationRef","reviewAt","details"]);
   if(!b||!id(b.commandId)||!id(b.doseId)||!id(b.patientId)||!version(b.orderVersion)||!OUTCOMES.includes(b.outcome)||!reason(b.reasonCode)||!when(b.occurredAt)||!opt(b,"escalationRef",ref)||!opt(b,"reviewAt",when)||!opt(b,"details",text(500)))return null;
   return Object.freeze({...b});
  }
  case "correct":{
   const b=closed(v,["commandId","kind","reasonCode"],["doseValue","unit","route","site","occurredAt","witnessAttestationId"]);
   if(!b||!id(b.commandId)||!KINDS.includes(b.kind)||!reason(b.reasonCode)||!opt(b,"doseValue",dose)||!opt(b,"unit",coded)||!opt(b,"route",coded)||!opt(b,"site",coded)||!opt(b,"occurredAt",when)||!opt(b,"witnessAttestationId",id))return null;
   if((b.doseValue===undefined)!==(b.unit===undefined))return null;
   const values=b.doseValue!==undefined||b.route!==undefined||b.site!==undefined||b.occurredAt!==undefined;
   if((b.kind==="AMEND")!==values)return null;
   return Object.freeze({...b});
  }
  case "countersign":{
   const b=closed(v,["commandId"],["note"]);
   if(!b||!id(b.commandId)||!opt(b,"note",x=>typeof x==="string"&&x.trim().length>0&&x.length<=512))return null;
   return Object.freeze({...b});
  }
  default:return null;
 }
}

/** page and size only, each at most once, in the order the M09 handler accepts. */
export function pagedQuery(url){
 for(const k of url.searchParams.keys())if(!["page","size"].includes(k)||url.searchParams.getAll(k).length!==1)return null;
 const page=url.searchParams.get("page")??"0",size=url.searchParams.get("size")??"25";
 return /^(?:0|[1-9][0-9]{0,3})$/.test(page)&&/^(?:[1-9][0-9]?|100)$/.test(size)?"page="+page+"&size="+size:null;
}
/** from and to only, each once: UTC instants at most 48 hours apart, to after from (the M09 handler checks again). */
export function windowQuery(url){
 for(const k of url.searchParams.keys())if(!["from","to"].includes(k)||url.searchParams.getAll(k).length!==1)return null;
 const from=url.searchParams.get("from")??"",to=url.searchParams.get("to")??"";
 const I=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
 if(!I.test(from)||!I.test(to))return null;
 const a=Date.parse(from),b=Date.parse(to);
 return Number.isFinite(a)&&Number.isFinite(b)&&b>a&&b-a<=48*3600e3?"from="+from+"&to="+to:null;
}
const PASS=new Set([200,201,400,401,403,404,409,412,422,503]);
/**
 * One call to the medication service with a time limit, no redirects and at most 1 MiB. A doubtful answer becomes 503, never an empty
 * list of doses. Of a refusal only its code reaches the browser.
 */
export async function upstream(origin,path,bearer,fetcher,{method,body,ifMatch}){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),9000);
 try{
  const headers={Accept:"application/json",Authorization:"Bearer "+bearer};
  if(body!==undefined)headers["Content-Type"]="application/json";
  if(ifMatch!==undefined)headers["If-Match"]='"'+ifMatch+'"';
  const r=await fetcher(origin+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)}),cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal});
  if(r.redirected===true||(r.url&&new URL(r.url).origin!==origin)||!PASS.has(r.status))return problem(503,"medication_upstream_unavailable");
  if(!r.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return problem(503,"medication_protocol_error");
  const length=r.headers.get("content-length");
  if(length!==null&&(!/^\d{1,7}$/.test(length)||Number(length)>1048576))return problem(503,"medication_response_too_large");
  if(!r.body)return problem(503,"medication_protocol_error");
  const reader=r.body.getReader();const chunks=[];let size=0;
  try{for(;;){const n=await reader.read();if(n.done)break;size+=n.value.byteLength;if(size>1048576){await reader.cancel();return problem(503,"medication_response_too_large");}chunks.push(n.value);}}
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.length;}
  const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(!value||typeof value!=="object"||Array.isArray(value))return problem(503,"medication_protocol_error");
  if(r.status>=400){   // only the stable refusal code crosses to the browser
   const code=typeof value.code==="string"&&/^[a-z][a-z0-9_]{2,63}$/.test(value.code)?value.code:"request_failed";
   return problem(r.status,code);
  }
  return reply(r.status,value);
 }catch{return problem(503,"medication_unavailable");}
 finally{clearTimeout(timer);}
}

/**
 * Sends the witness's staff ID and PIN once to the sign-in service (POST /internal/step-up, purpose MEDICATION_WITNESS) and returns the body for the cell:
 * who the witness is and the signed proof. The PIN is never sent to the cell, logged or kept. nurse is the subject of the verified session, never a browser value.
 * Returns {body} or {error}. The cell verifies the proof again; nothing is decided here.
 */
async function bedsideWitnessBody(b,nurse,env,fetcher){
 const channel=signinBackChannel(env);
 if(!channel)return {error:problem(503,"witness_pin_unavailable")};
 const requestHash=createHash("sha256").update(["m09-witness-v1",b.checkId,b.doseId,b.patientId,String(nurse).toLowerCase()].join("|"),"utf8").digest("hex");
 try{
  const r=await fetcher(channel.url+"/internal/step-up",{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000),
   headers:{Accept:"application/json",Authorization:"Bearer "+channel.secret,"Content-Type":"application/x-www-form-urlencoded"},
   body:new URLSearchParams({staff_id:b.staffId.trim(),pin:b.pin,purpose:"MEDICATION_WITNESS",request_hash:requestHash}).toString()});
  if(r.status===403){const a=await r.json().catch(()=>null);return {error:problem(403,a?.signOut===true?"witness_pin_locked":"witness_pin_refused")};}
  if(r.status!==200)return {error:problem(503,"witness_pin_unavailable")};
  const a=await r.json();
  const witnessId=typeof a?.user_ref==="string"?a.user_ref.toLowerCase():"";
  if(!validUuid(witnessId)||typeof a.proof!=="string"||!a.proof||a.proof.length>1024)return {error:problem(503,"witness_pin_unavailable")};
  return {body:{commandId:b.commandId,doseId:b.doseId,patientId:b.patientId,checkId:b.checkId,witnessId,pinProof:a.proof}};
 }catch{return {error:problem(503,"witness_pin_unavailable")};}
}

/** Order of refusal: module gate -> route -> origin -> content type -> body shape -> session/scope -> cell -> (witness PIN) -> upstream. */
export async function handleDoseAdministrationRequest(request,verb,subjectId,bodyText,options={}){
 const env=options.env??process.env;
 if(!moduleAuthorized(env))return problem(503,"module_not_authorized");
 const spec=typeof verb==="string"&&Object.hasOwn(VERBS,verb)?VERBS[verb]:null;
 if(!spec||(spec.subject==="none"?subjectId!==null:!validUuid(subjectId)))return problem(404,"not_found");
 if(request.method!==spec.method)return problem(405,"method_not_allowed");
 const url=new URL(request.url);
 let query="";
 if(spec.paged){const q=pagedQuery(url);if(q===null)return problem(400,"invalid_request");query="?"+q;}
 else if(spec.window){const q=windowQuery(url);if(q===null)return problem(400,"invalid_request");query="?"+q;}
 else if(url.search!=="")return problem(400,"invalid_request");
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
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return problem(415,"unsupported_media_type");
  if(typeof bodyText!=="string"||bodyText.length===0||bodyText.length>8192)return problem(400,"invalid_request");
  let parsed;try{parsed=JSON.parse(bodyText);}catch{return problem(400,"invalid_request");}
  body=parseBody(verb,parsed);
  if(!body)return problem(400,"invalid_request");
  if(spec.bindDose&&body.doseId!==subjectId.toLowerCase())return problem(400,"invalid_request");
 }else if(request.headers.get("content-length")!==null&&request.headers.get("content-length")!=="0")return problem(400,"invalid_request");
 let ifMatch;
 if(spec.ifMatch){
  const m=/^"([0-9]{1,9})"$/.exec(request.headers.get("if-match")||"");
  if(!m)return problem(400,"invalid_request");
  ifMatch=Number(m[1]);
 }
 const scope=await admission(request,{...options,env,capability:[spec.cap,...(spec.or??[])]});
 if(scope.error)return scope.error;
 if(spec.pinProof){
  const checked=await bedsideWitnessBody(body,scope.staff.actorId,env,scope.fetcher);
  if(checked.error)return checked.error;
  body=checked.body;
 }
 return upstream(scope.origin,spec.path(subjectId?.toLowerCase())+query,scope.staff.bearer,scope.fetcher,{method:spec.upstreamMethod??"GET",body,ifMatch});
}
export {configuredCellOrigin};
