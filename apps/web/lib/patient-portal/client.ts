/**
 * Browser calls to the patient portal service (staff side) through the web app's own address. A write carries the form token; the access token is never
 * seen here.
 */
import {clientIntents,requestIntent} from "../uuid.ts";
export type Failure={ok:false;status:number;code:string};
export type Success<T>={ok:true;status:number;data:T};
export type Result<T>=Failure|Success<T>;
const CSRF="__Host-synq_ops_csrf";
function token(){
 if(typeof document==="undefined")return "";
 const entry=document.cookie.split("; ").find(x=>x.startsWith(CSRF+"="));
 return entry?decodeURIComponent(entry.slice(CSRF.length+1)):"";
}
export async function call<T>(method:"GET"|"POST",route:string,opts?:{
 query?:Record<string,string|number>;body?:unknown;key?:string
}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)
  return {ok:false,status:0,code:"offline"};
 const query=new URLSearchParams();
 Object.entries(opts?.query||{}).forEach(([k,v])=>query.set(k,String(v)));
 const url="/api/patient-portal/proxy/"+route+(query.size?"?"+query.toString():"");
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){
  headers["Content-Type"]="application/json";
  headers["Idempotency-Key"]=opts?.key||clientIntents.id(requestIntent(method,route,opts?.body));
  headers["x-synq-ops-csrf"]=token();
 }
 try{
  const response=await fetch(url,{method,headers,cache:"no-store",credentials:"same-origin",
   body:method==="POST"?JSON.stringify(opts?.body||{}):undefined});
  if(method==="POST"&&!opts?.key)clientIntents.settle(requestIntent(method,route,opts?.body),response.status);
  let data:unknown;
  try{data=await response.json();}catch{return {ok:false,status:503,code:"invalid_response"};}
  if(response.ok)return {ok:true,status:response.status,data:data as T};
  const e=data as {error?:unknown};
  return {ok:false,status:response.status,
   code:typeof e?.error==="string"?e.error:"portal_unavailable"};
 }catch{return {ok:false,status:0,code:"portal_unavailable"};}
}
export type GrantRow={id:string;subject_ref:string;proxy_account_id:string;relationship_code:string;
 scopes:string[];status:string;version:number;effective_at:string;expires_at:string;created_at:string};
export const code=/^[A-Z][A-Z0-9_]{1,63}$/;
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

