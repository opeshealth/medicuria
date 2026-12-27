/**
 * M08 medication BFF. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * Same shape as the M05 note-command BFF: strict allow-list of routes and closed request bodies, origin + content-type + size checks, scope NEVER read from the browser, the staff bearer never reaches the browser. Fails closed:
 *   503 module_not_authorized  unless MEDICURIA_M08_ENABLED=true AND MEDICURIA_M08_AUTHORIZATION_REF are both configured (checked first, for every route and method)
 *   503 cell_not_integrated    until a trusted clinical cell origin is configured
 * The backend (MedicationHttpHandler) stays authoritative. No clinical content lives here. The M13 release routes are service-to-service and deliberately not exposed to the browser.
 */
import {admission,validUuid,configuredCellOrigin} from "../clinical-cell.mjs";
import {ASK_HEADER,reasonPatient} from "../restricted-records/record-reason.mjs";

const privacy={"Cache-Control":"no-store, private","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","X-Robots-Tag":"noindex, nofollow","Content-Type":"application/json; charset=utf-8"};
const reply=(status,value)=>new Response(JSON.stringify(value),{status,headers:privacy});
const problem=(status,code)=>reply(status,{status,code});
const REF=/^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$/;
export const MAX_BODY=16384;
/** The hospital's interaction list is the one body that may be long (5,000 pairs are about 1.1 MB). Same value as MedicationInteractions.MAX_LIST_BODY. */
export const MAX_LIST_BODY=1500000;
/** The most characters a call of this kind may send. */
export const bodyLimit=verb=>verb==="configPropose"?MAX_LIST_BODY:MAX_BODY;

export function moduleAuthorized(env=process.env){
 return env?.MEDICURIA_M08_ENABLED==="true"&&typeof env?.MEDICURIA_M08_AUTHORIZATION_REF==="string"&&REF.test(env.MEDICURIA_M08_AUTHORIZATION_REF.trim());
}

const P="/api/v1/medication";
export const VERBS=Object.freeze({
 worklist:{method:"GET",subject:"none",cap:"medication:read",path:()=>P+"/worklists/orders"},
 queue:{method:"GET",subject:"none",cap:"medication:read",path:()=>P+"/worklists/reassessment"},
 // Drawing 21 Medication reassessment: authorised orders whose review is due (hospital setting medication.review_after_hours, V961).
 reviewDue:{method:"GET",subject:"none",cap:"medication:read",path:()=>P+"/worklists/review-due"},
 // "or": the rights to change a hospital setting also read it, here and in the service; they open no order and no patient.
 reviewSettings:{method:"GET",subject:"none",cap:"medication:read",or:["clinical:workflow_rules"],path:()=>P+"/review-settings"},
 reviewSettingsChange:{method:"POST",subject:"none",cap:"clinical:workflow_rules",path:()=>P+"/review-settings"},
 patientOrders:{method:"GET",subject:"patient",cap:"medication:read",path:id=>P+"/patients/"+id+"/orders"},
 reconciliations:{method:"GET",subject:"patient",cap:"medication:read",path:id=>P+"/patients/"+id+"/reconciliations"},
 detail:{method:"GET",subject:"order",cap:"medication:read",path:id=>P+"/orders/"+id},
 draft:{method:"POST",subject:"none",cap:"medication:prescribe",path:()=>P+"/orders"},
 revise:{method:"POST",subject:"order",cap:"medication:prescribe",path:id=>P+"/orders/"+id+"/revise"},
 assess:{method:"POST",subject:"order",cap:"medication:assess",path:id=>P+"/orders/"+id+"/assessments"},
 check:{method:"POST",subject:"order",cap:"medication:order:check",path:id=>P+"/orders/"+id+"/independent-checks"},
 authorize:{method:"POST",subject:"order",cap:"medication:authorize",path:id=>P+"/orders/"+id+"/authorize"},
 reassess:{method:"POST",subject:"order",cap:"medication:assess",path:id=>P+"/orders/"+id+"/reassess"},
 // M08 -> M09 hand-over: the times a dose is due, supplied by the person issuing them (no schedule is worked out here). Service permission medication:dose:issue.
 doses:{method:"POST",subject:"order",cap:"medication:dose:issue",path:id=>P+"/orders/"+id+"/doses"},
 // One dose of an as-needed order, now, for the nurse at the bedside.
 asNeededDose:{method:"POST",subject:"order",cap:"medication:administer",path:id=>P+"/orders/"+id+"/as-needed-dose"},
 // The hospital's round times, from which the doses of a signed ward order are made.
 roundTimes:{method:"GET",subject:"none",cap:"medication:read",or:["clinical:workflow_rules"],path:()=>P+"/round-times"},
 // When the first dose would be given, for the prescriber who is still writing the order: at the next round, or now.
 firstDose:{method:"GET",subject:"frequency",cap:"medication:prescribe",path:id=>P+"/round-times/first-dose/"+id},
 roundTimesChange:{method:"POST",subject:"none",cap:"clinical:workflow_rules",path:()=>P+"/round-times"},
 // Medicines the hospital adds to those that always need a witness (V1507); read and changed on the hospital settings page.
 witnessList:{method:"GET",subject:"none",cap:"clinical:workflow_rules",path:()=>P+"/witness-list"},
 witnessListChange:{method:"POST",subject:"none",cap:"clinical:workflow_rules",path:()=>P+"/witness-list"},
 transition:{method:"POST",subject:"order",cap:"medication:lifecycle",path:id=>P+"/orders/"+id+"/transition"},
 contentReview:{method:"POST",subject:"none",cap:"medication:lifecycle",path:()=>P+"/content-review"},
 prepare:{method:"POST",subject:"patient",cap:"medication:reconcile",path:id=>P+"/patients/"+id+"/reconciliations"},
 decide:{method:"POST",subject:"reconciliation",cap:"medication:reconcile:check",path:id=>P+"/reconciliations/"+id+"/decision"},
 // Drug-drug interaction screening (mechanism only; the content is the hospital's governed M08_INTERACTION_CONTENT). The screen is display; authorize and the pharmacy review repeat it under the lock.
 interactionScreen:{method:"GET",subject:"order",cap:"medication:read",path:id=>P+"/orders/"+id+"/interaction-screen"},
 // Display only: the ACTIVE approved interaction pairs (drawn pharmacy interaction list). Decisions repeat the screening server-side.
 interactionList:{method:"GET",subject:"none",cap:"medication:read",path:()=>P+"/interaction-list"},
 // The routes the prescriber may choose for one formulary entry (browser subject "<entry id>-<version>"), and the patient's allergies to read before signing.
 entryRoutes:{method:"GET",subject:"entryVersion",cap:"medication:prescribe",path:id=>P+"/formulary/"+entryVersionPath(id)+"/routes"},
 allergyCheck:{method:"GET",subject:"patient",cap:"medication:read",path:id=>P+"/patients/"+id+"/allergy-check"},
 // Pharmacy role (M13): the prescription as the pharmacy sees it (dose, route, frequency, duration, indication, weight). Published M08 read, release-read capability.
 prescription:{method:"GET",subject:"order",cap:"medication:release:read",path:id=>P+"/orders/"+id+"/prescription"},
 // Pharmacy verification before a release ticket: acknowledge "not configured" or record a reviewed override reason. Same capability M13 uses to ask for a ticket.
 interactionReview:{method:"POST",subject:"order",cap:"medication:release:request",path:id=>P+"/orders/"+id+"/interaction-reviews"},
 // M08-S04 settings (governed configuration): versions are proposed with an evidence reference and used only after a DIFFERENT person approves them (service maker-checker).
 configList:{method:"GET",subject:"none",cap:"medication:read",or:["medication:config:propose","medication:config:approve"],path:()=>P+"/config"},
 configPropose:{method:"POST",subject:"none",cap:"medication:config:propose",path:()=>P+"/config"},
 configApprove:{method:"POST",subject:"configVersion",cap:"medication:config:approve",path:id=>P+"/config/"+configVersionPath(id)+"/approve"},
 configRetire:{method:"POST",subject:"configVersion",cap:"medication:config:approve",path:id=>P+"/config/"+configVersionPath(id)+"/retire"}
});
/** Browser subject "rules-3", "policy-3" or "interactions-3" (segments allow only letters, digits and dashes) to the service path "M08_RULE_PACKAGE/3". */
const CONFIG_SUBJECT=/^(rules|policy|interactions)-([1-9][0-9]{0,8})$/;
/** A frequency code as a part of an address: letters, digits and dashes (TWICE_DAILY is TWICE-DAILY). */
const FREQUENCY=/^[A-Za-z0-9-]{1,46}$/;
const ENTRY_VERSION=/^([0-9a-fA-F-]{36})-([1-9][0-9]{0,8})$/;
const entryVersion=x=>{const m=typeof x==="string"?ENTRY_VERSION.exec(x):null;return m&&validUuid(m[1])?m:null;};
function entryVersionPath(id){const m=entryVersion(id);return m?m[1]+"/versions/"+m[2]:id;}
const CONFIG_KINDS={rules:"M08_RULE_PACKAGE",policy:"M08_RELEASE_POLICY",interactions:"M08_INTERACTION_CONTENT"};
function configVersionPath(id){const m=CONFIG_SUBJECT.exec(id);return m?CONFIG_KINDS[m[1]]+"/"+m[2]:id;}

const PRIORITIES=["routine","urgent","asap","stat"],ACTIONS=["HOLD","COMPLETE","DISCONTINUE","CANCEL"],SOURCES=["REPORTED","PRESCRIBED","EXTERNAL"],DISPOSITIONS=["CONTINUE","CHANGE","STOP","UNRESOLVED"],DECISIONS=["CONFIRM","REJECT"];
/** The words a person sends to say "interaction screening is not configured: nothing was checked, I acknowledge it". */
export const INTERACTION_ACK="SCREENING_NOT_CONFIGURED";
const INTERACTION_SEVERITIES=["CONTRAINDICATED","MAJOR","MODERATE","MINOR"],INTERACTION_ACTIONS=["BLOCK","OVERRIDE_REQUIRED","INFORM"];
export const VOCABULARY=Object.freeze({PRIORITIES,ACTIONS,SOURCES,DISPOSITIONS,DECISIONS});
/** The interaction list's closed values (kept apart from VOCABULARY, whose values are single words). */
export const INTERACTION_VOCABULARY=Object.freeze({SEVERITIES:INTERACTION_SEVERITIES,ACTIONS:INTERACTION_ACTIONS});
const SYSTEM=/^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$/,CODE=/^[A-Za-z0-9][A-Za-z0-9._\-/%{}\[\]]{0,63}$/,REASON=/^[A-Z][A-Z0-9_]{2,63}$/,DECIMAL=/^[0-9]{1,12}(\.[0-9]{1,6})?$/,INSTANT=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?Z$/;

function closed(v,required,optional=[]){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const keys=Object.keys(v);
 if(!required.every(k=>keys.includes(k)))return null;
 const all=new Set([...required,...optional]);
 return keys.every(k=>all.has(k))?v:null;
}
const cmd=x=>validUuid(x)&&x===x.toLowerCase();
const text=(x,max)=>typeof x==="string"&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
const opt=(v,k,test)=>v[k]===undefined||v[k]===null?true:test(v[k]);
const count=x=>Number.isSafeInteger(x)&&x>=1;
const clean=o=>Object.fromEntries(Object.entries(o).filter(([,x])=>x!==null&&x!==undefined));
const reason=x=>typeof x==="string"&&REASON.test(x);
const coding=v=>{const c=closed(v,["system","code"]);return !!c&&typeof c.system==="string"&&SYSTEM.test(c.system)&&typeof c.code==="string"&&CODE.test(c.code);};
const quantity=v=>{const q=closed(v,["value","unitSystem","unitCode"]);return !!q&&typeof q.value==="string"&&DECIMAL.test(q.value)&&Number(q.value)>0&&typeof q.unitSystem==="string"&&SYSTEM.test(q.unitSystem)&&typeof q.unitCode==="string"&&CODE.test(q.unitCode);};
const ORDER_REQ=["commandId","patientId","encounterId","formularyEntryId","formularyVersion","priority","dose","route","frequency","asNeeded"],ORDER_OPT=["duration","dispenseQuantity","indicationDiagnosisId","indicationText","weight"];
function order(b){
 if(!b||!cmd(b.commandId)||!cmd(b.patientId)||!cmd(b.encounterId)||!cmd(b.formularyEntryId)||!count(b.formularyVersion)||!PRIORITIES.includes(b.priority)||!quantity(b.dose)||!coding(b.route)||!coding(b.frequency)||typeof b.asNeeded!=="boolean")return false;
 if(!opt(b,"duration",quantity)||!opt(b,"dispenseQuantity",quantity)||!opt(b,"weight",quantity)||!opt(b,"indicationDiagnosisId",cmd)||!opt(b,"indicationText",x=>text(x,400)))return false;
 return (b.indicationDiagnosisId??null)!==null||(b.indicationText??null)!==null;
}
function line(l){
 const c=closed(l,["sourceType","discrepancy","disposition"],["sourceRef","formularyEntryId","formularyVersion","reportedText","doseText","lastDoseAt","discrepancyNote"]);
 if(!c||!SOURCES.includes(c.sourceType)||!DISPOSITIONS.includes(c.disposition)||typeof c.discrepancy!=="boolean")return null;
 if(!opt(c,"sourceRef",x=>text(x,128))||!opt(c,"formularyEntryId",cmd)||!opt(c,"formularyVersion",count)||!opt(c,"reportedText",x=>text(x,400))||!opt(c,"doseText",x=>text(x,200))||!opt(c,"lastDoseAt",x=>typeof x==="string"&&INSTANT.test(x))||!opt(c,"discrepancyNote",x=>text(x,400)))return null;
 const ref=(c.formularyEntryId??null)!==null,ver=(c.formularyVersion??null)!==null,reported=(c.reportedText??null)!==null;
 if(ref!==ver||ref===reported||(c.discrepancy&&(c.discrepancyNote??null)===null))return null;
 return clean(c);
}
/**
 * Checks the body of one prescribing command: only the known fields, each in its range. Null means refuse; nothing is corrected or filled
 * in.
 */
export function parseBody(verb,v){
 switch(verb){
  case "draft":{const b=closed(v,ORDER_REQ,[...ORDER_OPT,"category"]);return b&&order(b)&&opt(b,"category",x=>["INPATIENT","OUTPATIENT","DISCHARGE"].includes(x))?Object.freeze(clean(b)):null;}
  case "revise":{const b=closed(v,[...ORDER_REQ,"ifVersion"],ORDER_OPT);return b&&order(b)&&count(b.ifVersion)?Object.freeze(clean(b)):null;}
  case "assess":case "check":{const b=closed(v,["commandId","ifVersion"]);return b&&cmd(b.commandId)&&count(b.ifVersion)?Object.freeze(b):null;}
  case "authorize":{const b=closed(v,["commandId","ifVersion","basisRevision"],["overrideReasonCode","interactionAcknowledgement","interactionOverrideReasonCode","allergiesReadDigest","acceptedUnknownInputs","allergyMatchReason"]);return b&&cmd(b.commandId)&&count(b.ifVersion)&&count(b.basisRevision)&&opt(b,"overrideReasonCode",reason)&&opt(b,"interactionAcknowledgement",x=>x===INTERACTION_ACK)&&opt(b,"interactionOverrideReasonCode",reason)&&opt(b,"allergyMatchReason",x=>typeof x==="string"&&x.trim().length>=2&&x.length<=300&&!/[\u0000-\u001f]/.test(x))&&opt(b,"allergiesReadDigest",x=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x))&&opt(b,"acceptedUnknownInputs",x=>Array.isArray(x)&&x.length>0&&x.length<=64&&x.every(i=>typeof i==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/.test(i)))?Object.freeze(clean(b)):null;}
  case "interactionReview":{const b=closed(v,["commandId","ifVersion"],["acknowledgement","overrideReasonCode"]);return b&&cmd(b.commandId)&&count(b.ifVersion)&&opt(b,"acknowledgement",x=>x===INTERACTION_ACK)&&opt(b,"overrideReasonCode",reason)?Object.freeze(clean(b)):null;}
  case "doses":{
   // Without times the service makes them from the frequency and the hospital's round times.
   const b=closed(v,["commandId","ifVersion"],["scheduledTimes","replacesDoseId","notGivenConfirmed","gapReason"]);
   // "Give a new time for the missed dose": exactly one time, chosen by the doctor, for one named dose.
   if(b&&b.replacesDoseId!==undefined&&(!cmd(b.replacesDoseId)||!Array.isArray(b.scheduledTimes)||b.scheduledTimes.length!==1))return null;
   // The doctor's words with it: the missed dose was not given, and why the next dose may follow sooner. The service refuses when one is missing.
   if(b&&b.replacesDoseId===undefined&&(b.notGivenConfirmed!==undefined||b.gapReason!==undefined))return null;
   if(b&&(!opt(b,"notGivenConfirmed",x=>x===true)||!opt(b,"gapReason",x=>typeof x==="string"&&x.trim().length>=2&&x.length<=300&&!/[\u0000-\u001f]/.test(x))))return null;
   if(b&&b.scheduledTimes===undefined)return cmd(b.commandId)&&count(b.ifVersion)?Object.freeze(b):null;
   if(!b||!cmd(b.commandId)||!count(b.ifVersion)||!Array.isArray(b.scheduledTimes)||b.scheduledTimes.length<1||b.scheduledTimes.length>100)return null;
   if(!b.scheduledTimes.every(x=>typeof x==="string"&&INSTANT.test(x)&&!Number.isNaN(Date.parse(x)))||new Set(b.scheduledTimes.map(x=>Date.parse(x))).size!==b.scheduledTimes.length)return null;
   return Object.freeze(b);
  }
  case "reviewSettingsChange":{const b=closed(v,["commandId","enabled","reviewAfterHours","reasonCode"],["expectedVersion"]);
   return b&&cmd(b.commandId)&&typeof b.enabled==="boolean"&&Number.isInteger(b.reviewAfterHours)&&b.reviewAfterHours>=12&&b.reviewAfterHours<=720&&reason(b.reasonCode)
    &&(b.expectedVersion===undefined||(Number.isInteger(b.expectedVersion)&&b.expectedVersion>=0))?Object.freeze(b):null;}
  // One name on each line; an empty list is a choice of the hospital. The service reads the names and refuses what is not a name.
  case "witnessListChange":{const b=closed(v,["commandId","words","reasonCode"],["expectedVersion"]);
   return b&&cmd(b.commandId)&&typeof b.words==="string"&&b.words.length<=3000&&!/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/.test(b.words)&&reason(b.reasonCode)
    &&(b.expectedVersion===undefined||(Number.isInteger(b.expectedVersion)&&b.expectedVersion>=0))?Object.freeze(b):null;}
  case "roundTimesChange":{
   const lists=["onceDaily","twiceDaily","threeTimesDaily","fourTimesDaily","bedtime"],b=closed(v,["commandId",...lists,"daysAhead","reasonCode"],["expectedVersion"]);
   return b&&cmd(b.commandId)&&lists.every(k=>typeof b[k]==="string"&&/^([01]\d|2[0-3]):[0-5]\d(\s*,\s*([01]\d|2[0-3]):[0-5]\d){0,3}$/.test(b[k].trim()))&&Number.isInteger(b.daysAhead)&&b.daysAhead>=1&&b.daysAhead<=30&&reason(b.reasonCode)
    &&(b.expectedVersion===undefined||(Number.isInteger(b.expectedVersion)&&b.expectedVersion>=0))?Object.freeze(b):null;}
  // The reason is asked by the service only when the medicine matches an allergy recorded since the signing.
  case "reassess":{const b=closed(v,["commandId"],["allergyMatchReason"]);return b&&cmd(b.commandId)&&(b.allergyMatchReason===undefined||(text(b.allergyMatchReason,300)&&b.allergyMatchReason.trim().length>=2))?Object.freeze(b):null;}
  case "contentReview":{const b=closed(v,["commandId"]);return b&&cmd(b.commandId)?Object.freeze(b):null;}
  // The reason is asked by the service only when the last dose was given more recently than the prescribed interval.
  case "asNeededDose":{const b=closed(v,["commandId"],["earlyReason"]);return b&&cmd(b.commandId)&&(b.earlyReason===undefined||(text(b.earlyReason,300)&&b.earlyReason.trim().length>=2))?Object.freeze(b):null;}
  case "transition":{const b=closed(v,["commandId","ifVersion","action","reasonCode","effectiveAt"]);return b&&cmd(b.commandId)&&count(b.ifVersion)&&ACTIONS.includes(b.action)&&reason(b.reasonCode)&&typeof b.effectiveAt==="string"&&INSTANT.test(b.effectiveAt)?Object.freeze(b):null;}
  case "prepare":{
   const b=closed(v,["commandId","encounterId","lines"]);
   if(!b||!cmd(b.commandId)||!cmd(b.encounterId)||!Array.isArray(b.lines)||b.lines.length<1||b.lines.length>50)return null;
   const lines=b.lines.map(line);
   return lines.every(Boolean)?Object.freeze({commandId:b.commandId,encounterId:b.encounterId,lines}):null;
  }
  case "decide":{
   const b=closed(v,["commandId","decision"],["reasonCode"]);
   if(!b||!cmd(b.commandId)||!DECISIONS.includes(b.decision)||!opt(b,"reasonCode",reason))return null;
   if((b.decision==="REJECT")!==((b.reasonCode??null)!==null))return null;
   return Object.freeze(clean(b));
  }
  case "configApprove":case "configRetire":{const b=closed(v,[]);return b?Object.freeze(b):null;}
  case "configPropose":{
   const b=closed(v,["kind","payload","evidenceRef"]);
   if(!b||typeof b.evidenceRef!=="string"||!REF.test(b.evidenceRef))return null;
   if(b.kind==="M08_RELEASE_POLICY"){const p=closed(b.payload,["ticketTtlSeconds"]);return p&&Number.isInteger(p.ticketTtlSeconds)&&p.ticketTtlSeconds>=1&&p.ticketTtlSeconds<=86400?Object.freeze(b):null;}
   if(b.kind==="M08_INTERACTION_CONTENT"){
    // Shape only; the service validates again. The pairs are the hospital's reviewed interaction source: nothing is suggested or filled in here.
    const p=closed(b.payload,["pairs","overrideReasonCodes"]);
    if(!p||!Array.isArray(p.pairs)||p.pairs.length<1||p.pairs.length>5000||!Array.isArray(p.overrideReasonCodes)||p.overrideReasonCodes.length>64||!p.overrideReasonCodes.every(reason))return null;
    const ids=x=>Array.isArray(x)&&x.length>=1&&x.length<=500&&x.every(cmd);
    if(!p.pairs.every(x=>{const q=closed(x,["a","b","severity","code","action"]);return !!q&&ids(q.a)&&ids(q.b)&&INTERACTION_SEVERITIES.includes(q.severity)&&INTERACTION_ACTIONS.includes(q.action)&&reason(q.code);}))return null;
    return Object.freeze(b);
   }
   if(b.kind==="M08_RULE_PACKAGE"){
    const p=closed(b.payload,["requiredInputIds","rules","overrideReasonCodes"]);
    if(!p||!Array.isArray(p.requiredInputIds)||p.requiredInputIds.length<1||p.requiredInputIds.length>32||new Set(p.requiredInputIds).size!==p.requiredInputIds.length||!p.requiredInputIds.every(x=>typeof x==="string"&&/^[a-z][a-z0-9_.]{2,63}$/.test(x)))return null;
    if(!Array.isArray(p.rules)||p.rules.length<1||!Array.isArray(p.overrideReasonCodes)||!p.overrideReasonCodes.every(reason))return null;
    return Object.freeze(b);
   }
   return null;
  }
  default:return null;
 }
}

const PASS=new Set([200,201,400,401,403,404,409,412,422,503]);
/**
 * One call to the medication service with a time limit, no redirects and at most 2 MiB. A doubtful answer becomes 503, never an empty
 * list of medicines. Of a refusal only its code reaches the browser.
 */
async function upstream(origin,path,bearer,fetcher,{method,body}){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),9000);
 try{
  const headers={Accept:"application/json",Authorization:"Bearer "+bearer,...(method==="GET"?ASK_HEADER:{})};
  if(body!==undefined)headers["Content-Type"]="application/json";
  const r=await fetcher(origin+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)}),cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal});
  if(r.redirected===true||(r.url&&new URL(r.url).origin!==origin)||!PASS.has(r.status))return problem(503,"medication_upstream_unavailable");
  if(!r.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return problem(503,"medication_protocol_error");
  const length=r.headers.get("content-length");
  if(length!==null&&(!/^\d{1,7}$/.test(length)||Number(length)>2097152))return problem(503,"medication_response_too_large");
  if(!r.body)return problem(503,"medication_protocol_error");
  const reader=r.body.getReader();const chunks=[];let size=0;
  try{for(;;){const n=await reader.read();if(n.done)break;size+=n.value.byteLength;if(size>2097152){await reader.cancel();return problem(503,"medication_response_too_large");}chunks.push(n.value);}}
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.length;}
  const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(!value||typeof value!=="object"||Array.isArray(value))return problem(503,"medication_protocol_error");
  if(r.status>=400){   // only the stable refusal code crosses to the browser
   const code=typeof value.code==="string"&&/^[a-z][a-z0-9_]{2,63}$/.test(value.code)?value.code:"request_failed";
   const patientId=reasonPatient(r.status,value);
   return patientId?reply(409,{status:409,code,patientId}):problem(r.status,code); // the page asks for the reason and reads again
  }
  return reply(r.status,value);
 }catch{return problem(503,"medication_unavailable");}
 finally{clearTimeout(timer);}
}

/** Order of refusal: module gate -> route -> origin -> content type -> body shape -> session/scope -> cell -> upstream. */
export async function handleMedicationRequest(request,verb,subjectId,bodyText,options={}){
 const env=options.env??process.env;
 if(!moduleAuthorized(env))return problem(503,"module_not_authorized");
 const spec=typeof verb==="string"&&Object.hasOwn(VERBS,verb)?VERBS[verb]:null;
 if(!spec)return problem(404,"not_found");
 if(spec.subject==="none"?subjectId!==null:spec.subject==="configVersion"?!(typeof subjectId==="string"&&CONFIG_SUBJECT.test(subjectId)):spec.subject==="entryVersion"?!entryVersion(subjectId):spec.subject==="frequency"?!(typeof subjectId==="string"&&FREQUENCY.test(subjectId)):!validUuid(subjectId))return problem(404,"not_found");
 if(request.method!==spec.method)return problem(405,"method_not_allowed");
 const url=new URL(request.url);
 if(url.search!=="")return problem(400,"invalid_request");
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
  if(typeof bodyText!=="string"||bodyText.length===0||bodyText.length>bodyLimit(verb))return problem(400,"invalid_request");
  let parsed;try{parsed=JSON.parse(bodyText);}catch{return problem(400,"invalid_request");}
  body=parseBody(verb,parsed);
  if(!body||bodyText.length>MAX_BODY&&body.kind!=="M08_INTERACTION_CONTENT")return problem(400,"invalid_request");
 }else if(request.headers.get("content-length")!==null&&request.headers.get("content-length")!=="0")return problem(400,"invalid_request");
 const scope=await admission(request,{...options,env,capability:[spec.cap,...(spec.or??[])]});
 if(scope.error)return scope.error;
 return upstream(scope.origin,spec.path(subjectId?subjectId.toLowerCase():""),scope.staff.bearer,scope.fetcher,{method:spec.method,body});
}
export {configuredCellOrigin};
