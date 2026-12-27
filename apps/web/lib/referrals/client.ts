/** Browser calls to the referral service through the web app's own address. A write carries the form token; the access token is never seen here. */
import {answerCode} from "../answer-lost.ts";
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const code=/^[A-Z][A-Z0-9_]{1,63}$/;
export const hex=/^[0-9a-f]{64}$/;
export type Result<T>={ok:true;data:T;status:number;commandScope?:string}|{ok:false;error:string;status:number};
export type Row={id:string;patient_ref:string;recipient_facility:string;reason_code:string;
 summary_sha256:string;status:string;version:number;created_at:string;updated_at:string;
 urgency:string|null;response_deadline:string|null;owner_side:string};
export type History={from_status:string;to_status:string;actor_id:string;version:number;occurred_at:string;reason_code?:string|null};
export type Detail=Row&{link:{encounter_ref:string|null;appointment_ref:string|null;linked_at:string}|null;/** V569: the receiving hospital does not use Medicuria; it receives nothing by itself. */recipientOutside?:boolean;openEscalations:number;lastTransitionReason:string|null;
 attachments:{document_ref:string;kind_code:string;digest_sha256:string}[];
 stepDetails:{version:number;capacity_code:string|null;transport_code:string|null;risk_codes:string|null;outstanding_result_codes:string|null;returned_advice_sha256:string|null}[]};
export type Escalation={id:string;level:string;reason_code:string;raised_by:string;raised_at:string;acknowledged_by:string|null;acknowledged_at:string|null};
export type Page={items:Row[];nextCursor?:string};
function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
export async function api<T>(method:"GET"|"POST",route:string,opts?:{
 body?:unknown;query?:Record<string,number|string>;command?:{key:string;scope:string};signal?:AbortSignal
}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)
  return {ok:false,error:"offline",status:0};
 const qs=new URLSearchParams();
 Object.entries(opts?.query??{}).forEach(([k,v])=>qs.set(k,String(v)));
 const endpoint="/api/referrals/proxy/"+route+(qs.size?"?"+qs.toString():"");
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){
  headers["Content-Type"]="application/json";
  if(!opts?.command||!uuid.test(opts.command.key)||!hex.test(opts.command.scope))
   return {ok:false,error:"referral_intent_required",status:422};
  headers["Idempotency-Key"]=opts.command.key;
  headers["X-Referral-Scope"]=opts.command.scope;
  headers["x-synq-ops-csrf"]=csrf();
 }
 // A write whose answer was lost may be saved: it gets a code of its own, so no page says "Not saved". Its key is kept by the caller (intents.ts).
 const refused=(code:string,status:number)=>({ok:false as const,error:answerCode("referrals",method,route,code),status});
 try{
  const res=await fetch(endpoint,{method,headers,cache:"no-store",credentials:"same-origin",signal:opts?.signal,
   body:method==="POST"?JSON.stringify(opts?.body??{}):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return refused("invalid_response",503);}
  if(res.ok)return {ok:true,data:value as T,status:res.status,commandScope:res.headers.get("X-Referral-Scope")??undefined};
  const err=value as {error?:unknown};
  return refused(typeof err?.error==="string"?err.error:"request_failed",res.status);
 }catch{return refused("referrals_unavailable",0);}
}
