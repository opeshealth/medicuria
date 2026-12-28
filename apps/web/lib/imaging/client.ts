/** Same-origin client of the M12 imaging BFF. Never builds scope (the server derives it from the session). The Idempotency-Key is the body commandId. */
import {intentIds,uuidV4} from "../uuid";
import {answerCode,sameCommand} from "../answer-lost";
import {readTwice} from "../read-again.mjs";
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
/** No usable answer to a read: the service was slow (often its first answer after a pause) or not reached. */
const SLOW=new Set(["imaging_unavailable","imaging_upstream_unavailable","service_token_unavailable","unavailable"]);
/** One call to the imaging service. A READ that found no answer is asked once more by itself; a save is never repeated here. */
export async function imaging<T>(method:"GET"|"POST",route:string,body?:Record<string,unknown>):Promise<Result<T>>{
 return method==="GET"?readTwice(()=>ask<T>(method,route),{again:r=>!r.ok&&SLOW.has(r.error)}):ask<T>(method,route,body);
}
async function ask<T>(method:"GET"|"POST",route:string,body?:Record<string,unknown>):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 // A save whose answer was lost comes back as imaging_answer_lost, and the same step pressed again is the same command (answer-lost.ts).
 const sent=method==="POST"?sameCommand("imaging",method,route,body??{},typeof body?.commandId==="string"?body.commandId:uuidV4()):null;
 if(sent){headers["Content-Type"]="application/json";headers["Idempotency-Key"]=sent.command.key;headers["x-synq-ops-csrf"]=csrf();}
 const refused=(code:string,status:number)=>{const error=answerCode("imaging",method,route,code);sent?.settle(error);return {ok:false as const,error,status};};
 try{
  const res=await fetch("/api/imaging/proxy/"+route,{method,headers,cache:"no-store",credentials:"same-origin",
   body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return refused("invalid_response",503);}
  if(res.ok){sent?.settle(null);return {ok:true,data:value as T,status:res.status};}
  const err=value as {error?:unknown;code?:unknown};
  return refused(typeof err?.code==="string"?err.code:typeof err?.error==="string"?err.error:"request_failed",res.status);
 }catch{return refused("imaging_unavailable",0);}
}
