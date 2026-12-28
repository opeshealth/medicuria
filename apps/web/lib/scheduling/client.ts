/**
 * Calls the scheduling service for the appointment screens and names a service in the page language.
 * A booking keeps its idempotency key for a retry, so one request never books two appointments.
 */
import {clientIntents,requestIntent} from "../uuid.ts";
import {answerCode} from "../answer-lost.ts";
import {knownService,serviceWords} from "../service-words.ts";
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const code=/^[A-Z][A-Z0-9_]{1,63}$/;
export type Result<T>={ok:true;status:number;data:T}|{ok:false;status:number;error:string};
export type Row={id:string;status:string;version:number;created_at:string;starts_at?:string;ends_at?:string;
 patient_ref?:string;resource_id?:string;resource_code?:string;resource_type?:string;slot_id?:string;
 /* The resource's names (V567): name_* on a resource row, resource_name_* on the rows that point at one. */
 name_en?:string|null;name_fr?:string|null;resource_name_en?:string|null;resource_name_fr?:string|null;
 proof_id?:string;offered_slot_id?:string;appointment_id?:string;recurrence_rule_id?:string;
 roster_required?:boolean;required_qualification?:string;priority?:number;preferred_from?:string|null;
 preferred_until?:string|null;offer_expires_at?:string|null;block_reason?:string|null};
/** The name of a service (scheduling resource) in the page language; without one, the words of its
 * code, then its name in the other language. Never the raw code; "" when nothing is known. */
export const serviceName=(r:{resource_code?:string|null;name_en?:string|null;name_fr?:string|null;resource_name_en?:string|null;resource_name_fr?:string|null}|null|undefined,lang:"en"|"fr"):string=>
 (lang==="fr"?r?.resource_name_fr??r?.name_fr:r?.resource_name_en??r?.name_en)||(knownService(r?.resource_code)?"":r?.resource_name_en??r?.name_en??r?.resource_name_fr??r?.name_fr)||serviceWords(r?.resource_code,lang);
function csrf(){
 if(typeof document==="undefined")return "";
 const part=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return part?decodeURIComponent(part.slice("__Host-synq_ops_csrf=".length)):"";
}
const lost=(method:string,route:string,code:string)=>answerCode("scheduling",method,route,code);
/** One call of the scheduling pages. It never throws, and a write without an answer keeps its key for the next try. */
export async function api<T>(method:"GET"|"POST",route:string,
   options?:{body?:object;query?:Record<string,string|number>;signal?:AbortSignal;idempotencyKey?:string}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)
  return {ok:false,status:0,error:"offline"};
 const qs=new URLSearchParams();
 Object.entries(options?.query||{}).forEach(([k,v])=>qs.set(k,String(v)));
 const url="/api/scheduling/proxy/"+route+(qs.size?"?"+qs.toString():"");
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){
  headers["Content-Type"]="application/json";
  // One key per user intent: the caller keeps it across retries (SY-12). Without one, the same request reuses its key until a definite answer.
  if(options?.idempotencyKey!==undefined&&!uuid.test(options.idempotencyKey))return {ok:false,status:0,error:"invalid_idempotency_key"};
  headers["Idempotency-Key"]=options?.idempotencyKey??clientIntents.id(requestIntent(method,route,options?.body));
  headers["x-synq-ops-csrf"]=csrf();
 }
 try{
  const r=await fetch(url,{method,headers,credentials:"same-origin",cache:"no-store",signal:options?.signal,
   body:method==="POST"?JSON.stringify(options?.body??{}):undefined});
  if(method==="POST"&&!options?.idempotencyKey)clientIntents.settle(requestIntent(method,route,options?.body),r.status);
  let data:unknown;
  try{data=await r.json();}catch{return {ok:false,status:503,error:lost(method,route,"invalid_response")};}
  if(r.ok)return {ok:true,status:r.status,data:data as T};
  const e=data as {error?:unknown};
  return {ok:false,status:r.status,error:typeof e?.error==="string"?lost(method,route,e.error):"request_failed"};
 }catch{return {ok:false,status:0,error:lost(method,route,"scheduling_unavailable")};}
}
