/** Same-origin browser client for the M07 allergies BFF. Never builds scope (tenant, facility, actor): the server derives it from the staff session. */
import {csrfHeader} from "../clinical-bff";
import {answerCode} from "../answer-lost.ts";
export type AllergyResult<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
export async function allergyCall<T>(method:"GET"|"POST",route:string,opts?:{body?:unknown;ifMatch?:number}):Promise<AllergyResult<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";Object.assign(headers,csrfHeader());}
 if(opts?.ifMatch!==undefined)headers["If-Match"]='"'+String(opts.ifMatch)+'"';
 try{
  const res=await fetch("/api/allergies/proxy/"+route,{method,headers,cache:"no-store",credentials:"same-origin",body:method==="POST"?JSON.stringify(opts?.body??{}):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return {ok:false,status:503,error:answerCode("allergies",method,route,"invalid_response")};}
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const err=value as {code?:unknown;error?:unknown};
  return {ok:false,error:typeof err?.code==="string"?answerCode("allergies",method,route,err.code):typeof err?.error==="string"?err.error:"request_failed",status:res.status};
 }catch{return {ok:false,error:answerCode("allergies",method,route,"allergies_unavailable"),status:0};}
}
