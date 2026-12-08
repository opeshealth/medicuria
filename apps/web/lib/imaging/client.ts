/** Same-origin client of the M12 imaging BFF. Never builds scope (the server derives it from the session). The Idempotency-Key is the body commandId. */
import {intentIds,uuidV4} from "../uuid";
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const reason=/^[A-Z][A-Z0-9_]{2,63}$/;
export type Result<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
/** One command id per user intent: see lib/uuid.ts. */
export const commandIds=()=>intentIds();
export async function imaging<T>(method:"GET"|"POST",route:string,body?:Record<string,unknown>):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){
  const command=typeof body?.commandId==="string"?body.commandId:uuidV4();
  headers["Content-Type"]="application/json";headers["Idempotency-Key"]=command;headers["x-synq-ops-csrf"]=csrf();
 }
 try{
  const res=await fetch("/api/imaging/proxy/"+route,{method,headers,cache:"no-store",credentials:"same-origin",
   body:method==="POST"?JSON.stringify(body??{}):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return {ok:false,status:503,error:"invalid_response"};}
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const err=value as {error?:unknown;code?:unknown};
  return {ok:false,error:typeof err?.code==="string"?err.code:typeof err?.error==="string"?err.error:"request_failed",status:res.status};
 }catch{return {ok:false,error:"imaging_unavailable",status:0};}
}
