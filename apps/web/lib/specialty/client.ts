/**
 * Calls the specialty-care service (episodes, assessments, follow-ups, paid sessions) for its screens.
 * The service decides the pathway steps and whether a session must be paid first; the screens show its answer.
 */
import {uuidV4} from "../uuid.ts";
import {answerCode} from "../answer-lost.ts";
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const code=/^[A-Z][A-Z0-9_]{1,63}$/;
export type Result<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
export type Row={id:string;patient_ref:string;package_code:string;status:string;version:number;
 responsible_clinician:string;episode_start:string;created_at:string;next_followup_due:string|null;followups_due:number};
export type Assessment={id:string;kind_code:string;content:string;content_sha256:string;supersedes_id:string|null;recorded_by:string;recorded_at:string};
export type Followup={id:string;due_on:string;purpose_code:string;status:string;resolved_at:string|null};
/** HISTORICAL: never attested by the owner. WITHDRAWN: attested when saved, since withdrawn or moved by the owner. */
export type OwnerStatus="CONFIRMED"|"HISTORICAL"|"WITHDRAWN";
export type OrderLink={id:string;link_kind:string;owner_module:string;external_ref:string;linked_at:string;owner_verified:boolean;owner_status:OwnerStatus};
export type Detail={id:string;patient_ref:string;package_code:string;pathway_id:string;status:string;version:number;
 referral_ref:string|null;referral_owner_status:OwnerStatus|null;
 episode_start:string;closure_reason_code:string|null;outcome:string|null;transfer_facility:string|null;
 assessments:Assessment[];followups:Followup[];orderLinks:OrderLink[]};
/** The session the patient came for, where the hospital asks for the payment first (V111). */
export type PlannedSession={waits:boolean;sessionId:string|null;state:"WAITING"|"STARTED"|null;paymentState:string|null;paysLater:boolean;paymentHolds:boolean};
export type History={from_status:string;to_status:string;actor_id:string;version:number;occurred_at:string;reason_code:string|null};
export type Config={packages:{id:string;package_code:string;protocol_ref:string;status:string;version:number;proposed_by?:string|null;approved_by?:string|null}[];
 pathways:{id:string;package_code:string;pathway_code:string;pathway_version:number;label_en:string;label_fr:string;status:string;version:number;proposed_by?:string|null;approved_by?:string|null}[];
 closureReasons:{code:string;label_en:string;label_fr:string;active:boolean}[];
 /** The hospital setting "one person may switch on" (V112); maySwitchOn: it is on and this person holds both rights. */
 onePerson?:{value:boolean;version:number;mayChange:boolean;maySwitchOn:boolean}};
export function sessionMarker(){
 if(typeof document==="undefined")return "";
 const cookies=document.cookie.split("; ");
 for(const name of ["medicuria_ops_csrf=","__Host-synq_ops_csrf="]){
  const value=cookies.find(cookie=>cookie.startsWith(name));
  if(value){try{return decodeURIComponent(value.slice(name.length));}catch{return "";}}
 }
 return "";
}
export type CommandAttempt=Readonly<{key:string;route:string;body:string;session:string}>;
/** Keep this exact in-memory attempt through an unknown outcome; never write it to browser storage. */
export function commandAttempt(route:string,body:unknown):CommandAttempt{
 return Object.freeze({key:uuidV4(),route,body:JSON.stringify(body),session:sessionMarker()});
}
/**
 * One call of the specialty pages. A write must be the prepared attempt, unchanged and in the same session; an answer that arrives after
 * a change of session is dropped.
 */
export async function api<T>(method:"GET"|"POST",route:string,opts?:{body?:unknown;query?:Record<string,number|string>;attempt?:CommandAttempt;signal?:AbortSignal}):Promise<Result<T>>{
 const readSession=sessionMarker();
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,error:"offline",status:0};
 const qs=new URLSearchParams();
 Object.entries(opts?.query??{}).forEach(([k,v])=>qs.set(k,String(v)));
 const endpoint="/api/specialty/proxy/"+route+(qs.size?"?"+qs.toString():"");
 const headers:Record<string,string>={"Accept":"application/json"};
 let body:string|undefined;
 if(method==="POST"){
  const attempt=opts?.attempt;
  if(!attempt||!uuid.test(attempt.key)||attempt.route!==route||attempt.body!==JSON.stringify(opts?.body??{}))return {ok:false,error:"command_attempt_mismatch",status:422};
  if(!attempt.session||attempt.session!==sessionMarker())return {ok:false,error:"session_changed",status:401};
  body=attempt.body;
  headers["Content-Type"]="application/json";
  headers["Idempotency-Key"]=attempt.key;
  headers["x-csrf-token"]=attempt.session;
  headers["x-synq-ops-csrf"]=attempt.session;
 }
 // A write whose answer was lost may be saved: it gets a code of its own, so no page says "Not saved". The prepared attempt is what is repeated.
 const refused=(code:string,status:number)=>({ok:false as const,error:answerCode("specialty",method,route,code),status});
 try{
  const res=await fetch(endpoint,{method,headers,cache:"no-store",credentials:"same-origin",
   redirect:"error",signal:opts?.signal,body});
  let value:unknown;
  try{value=await res.json();}catch{return refused("invalid_response",503);}
  if(readSession!==sessionMarker())return {ok:false,error:"session_changed",status:401};
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const err=value as {error?:unknown};
  return refused(typeof err?.error==="string"?err.error:"request_failed",res.status);
 }catch{return refused("specialty_unavailable",0);}
}
