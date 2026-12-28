/**
 * Calls the patient portal service for the patient's own pages, through the web server's route.
 * A write keeps its idempotency key for a retry, so a request or message is never sent twice. Failures are returned, not thrown.
 */
import {clientIntents,requestIntent} from "../uuid.ts";
import {answerCode,sameCommand} from "../answer-lost.ts";
export type Failure={ok:false;status:number;code:string};
export type Success<T>={ok:true;status:number;data:T};
export type Result<T>=Failure|Success<T>;
export async function pcall<T>(method:"GET"|"POST",route:string,opts?:{
 query?:Record<string,string|undefined>;body?:unknown;key?:string
}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)
  return {ok:false,status:0,code:"offline"};
 const query=new URLSearchParams();
 Object.entries(opts?.query||{}).forEach(([k,v])=>{if(v)query.set(k,v);});
 const url="/api/patient-portal/patient/"+route+(query.toString()?"?"+query.toString():"");
 const headers:Record<string,string>={"Accept":"application/json"};
 // A write whose answer was lost may be saved: it comes back as portal_answer_lost, and the same press again is the same command (lib/answer-lost.ts).
 const asked=route+(query.toString()?"?"+query.toString():""),sent=method==="POST"?sameCommand("portal",method,asked,opts?.body||{},opts?.key||clientIntents.id(requestIntent(method,route,opts?.body))):null;
 const refused=(status:number,said:string):Failure=>{const code=answerCode("portal",method,asked,said);sent?.settle(code);return {ok:false,status,code};};
 if(sent){
  headers["Content-Type"]="application/json";
  headers["Idempotency-Key"]=sent.command.key;
  headers["X-Requested-With"]="synq-m18-patient";
 }
 try{
  const response=await fetch(url,{method,headers,cache:"no-store",credentials:"same-origin",
   body:sent?JSON.stringify(sent.command.body):undefined});
  if(method==="POST"&&!opts?.key)clientIntents.settle(requestIntent(method,route,opts?.body),response.status);
  let data:unknown;
  try{data=await response.json();}catch{return refused(503,"invalid_response");}
  if(response.ok)sent?.settle(null);
  if(response.ok)return {ok:true,status:response.status,data:data as T};
  const e=data as {error?:unknown};
  return refused(response.status,typeof e?.error==="string"?e.error:"portal_unavailable");
 }catch{return refused(0,"portal_unavailable");}
}
export const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const CODE=/^[A-Z][A-Z0-9_]{1,63}$/;
/** 403 codes that refuse ONE resource for a person the account may still act for: consent not confirmed (M32), a result not yet released,
 * a proxy grant that does not cover this one scope, a scope the hospital has not configured. The screen that asked says so; the rest of the
 * portal stays open. Any other 403 (account gone, proxy grant ended, unknown code), every 401 and every 404 still close the whole portal. */
export const RESOURCE_REFUSALS=new Set(["consent_unverified","result_not_released","scope_not_granted","scope_not_configured"]);
/** True when a failure means the session or the person acted for is no longer valid, so the whole portal is closed and the subject reset. */
export function losesScope(f:Failure):boolean{
 if(f.status===401||f.status===404)return true;
 return f.status===403&&!RESOURCE_REFUSALS.has(f.code);
}
/** Failure classes the screens render distinctly. */
export function classify(f:Failure):"signin"|"forbidden"|"unavailable"|"external"|"error"{
 if(f.status===401)return "signin";
 if(f.status===403)return "forbidden";
 if(["slots_unavailable","billing_unavailable"].includes(f.code))return "external";
 if(f.status===503||f.status===0)return "unavailable";
 return "error";
}
