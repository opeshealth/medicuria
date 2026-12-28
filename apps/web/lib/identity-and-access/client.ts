/** Browser calls to the access administration through the web app's own address. A write carries the form token; the access token is never seen here. */
import {uuidV4} from "../uuid.ts";
import {isWrite} from "../answer-lost.ts";
import {intentKey} from "../operations/intent-call.mjs";
export type Failure={ok:false;status:number;code:string};
export type Success<T>={ok:true;status:number;data:T};
export type Result<T>=Success<T>|Failure;
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
function csrf(){
 if(typeof document==="undefined")return "";
 const cookie=document.cookie.split("; ").find(c=>c.startsWith("__Host-synq_ops_csrf="));
 return cookie?decodeURIComponent(cookie.split("=").slice(1).join("=")):"";
}
const intents=new Map<string,string>();
/** What the access services and their proxies say when no usable answer came. On a write it may be done: the page then says that it is not known yet. */
const NO_USABLE=/^(?:unavailable|identity_unavailable|grant_admin_unavailable|m33_unavailable|invalid_response)$/;
const told=(method:string,path:string,code:string)=>isWrite(method,path)&&NO_USABLE.test(code)?"identity_answer_lost":code;
export async function call<T>(method:"GET"|"POST",path:string,opts?:{body?:unknown;key?:string;base?:string}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,code:"offline"};
 const headers:Record<string,string>={"Accept":"application/json"};
 let intent:string|null=null;
 if(method==="POST"){
  headers["Content-Type"]="application/json";
  // SY-12: one key per intent. Without a caller key, a retry of the same action (same address and content) after a lost or failed
  // answer reuses its key, so the service answers once; the key is dropped after a success or a definite refusal.
  intent=opts?.key?null:intentKey((opts?.base??"/api/identity-and-access/grant-admin/")+path,opts?.body??{});
  if(intent&&!intents.has(intent))intents.set(intent,uuidV4());
  headers["Idempotency-Key"]=opts?.key||intents.get(intent as string)!;
  headers["x-synq-ops-csrf"]=csrf();
 }
 try{
  const res=await fetch((opts?.base??"/api/identity-and-access/grant-admin/")+path,{method,headers,cache:"no-store",credentials:"same-origin",
   body:method==="POST"?JSON.stringify(opts?.body??{}):undefined});
  let body:unknown;
  try{body=await res.json();}catch{return {ok:false,status:503,code:told(method,path,"invalid_response")};}
  if(res.ok){if(intent)intents.delete(intent);return {ok:true,status:res.status,data:body as T};}
  // A definite refusal ends the intent; only a lost answer or a server failure keeps the key for the retry.
  if(intent&&res.status>=400&&res.status<500&&res.status!==401&&res.status!==408&&res.status!==429)intents.delete(intent);
  const e=body as {error?:unknown};
  return {ok:false,status:res.status,code:told(method,path,typeof e?.error==="string"?e.error:"grant_admin_unavailable")};
 }catch{return {ok:false,status:0,code:told(method,path,"grant_admin_unavailable")};}
}
export type RequestRow={request_id:string;actor_id:string;permissions:string[];shift_from:string;shift_until:string;
 valid_until:string;requested_by:string;status:"PENDING"|"APPROVED"|"REJECTED";decided_by:string|null;
 decided_at:string|null;created_at:string};
export type GrantRow={actor_id:string;grant_revision:string;permissions:string[];active:boolean;shift_from:string;
 shift_until:string;valid_until:string;approved_by:string;revoked_at:string|null;revoked_by:string|null;
 revocation_reason:string|null};
export type ProfileRow={profile_code:string;category:"CLINICAL"|"OPERATIONS"|"ADMINISTRATION";name_en:string;name_fr:string;
 audiences:string[];permissions:string[];version:number;active:boolean;usable:boolean};
export type AuditRow={seq:string;kind:string;request_id:string|null;actor_id:string;admin_id:string;
 occurred_at:string;prev_hash:string;entry_hash:string};
export const SCREENS="/api/identity-and-access/screens/";
