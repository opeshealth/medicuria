/** Same-origin browser client for the M09 BFF. Never builds scope (tenant, facility, actor): the server derives it from the staff session. */
import {answerCode} from "../answer-lost.ts";
export type MedicationResult<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
export async function medicationCall<T>(method:"GET"|"POST",route:string,opts?:{body?:unknown;ifMatch?:number;signal?:AbortSignal}):Promise<MedicationResult<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST")headers["Content-Type"]="application/json";
 if(opts?.ifMatch!==undefined)headers["If-Match"]='"'+String(opts.ifMatch)+'"';
 try{
  const res=await fetch("/api/dose-administration/proxy/"+route,{method,headers,cache:"no-store",credentials:"same-origin",signal:opts?.signal,body:method==="POST"?JSON.stringify(opts?.body??{}):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return {ok:false,status:503,error:answerCode("medication",method,route,"invalid_response")};}
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const err=value as {code?:unknown};
  return {ok:false,error:typeof err?.code==="string"?answerCode("medication",method,route,err.code):"request_failed",status:res.status};
 }catch(e){if(opts?.signal?.aborted)return {ok:false,error:"aborted",status:0};return {ok:false,error:answerCode("medication",method,route,"medication_unavailable"),status:0};}
}
