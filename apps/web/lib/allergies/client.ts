/** Same-origin browser client for the M07 allergies BFF. Never builds scope (tenant, facility, actor): the server derives it from the staff session. */
import {csrfHeader} from "../clinical-bff";
import {answerCode,sameCommand} from "../answer-lost.ts";
import {readTwice,unanswered} from "../read-again.mjs";
export type AllergyResult<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
/** A service that starts slowly may miss the first question: a read is asked once more by itself, a command never. */
export function allergyCall<T>(method:"GET"|"POST",route:string,opts?:{body?:unknown;ifMatch?:number}):Promise<AllergyResult<T>>{
 return method==="GET"?readTwice(()=>askOnce<T>(method,route,opts),{again:r=>!r.ok&&unanswered(r)}):askOnce<T>(method,route,opts);
}
async function askOnce<T>(method:"GET"|"POST",route:string,opts?:{body?:unknown;ifMatch?:number}):Promise<AllergyResult<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";Object.assign(headers,csrfHeader());}
 // Pressed again after a lost answer, it is the first command with its own id and its own time (lib/answer-lost.ts).
 const sent=method==="POST"?sameCommand("allergies",method,route,opts?.body??{},opts?.ifMatch===undefined?"":String(opts.ifMatch)):null;
 const told=(code:string)=>{const c=answerCode("allergies",method,route,code);sent?.settle(c);return c;};
 const version=sent?sent.command.key:opts?.ifMatch===undefined?"":String(opts.ifMatch);
 if(version)headers["If-Match"]='"'+version+'"';
 try{
  const res=await fetch("/api/allergies/proxy/"+route,{method,headers,cache:"no-store",credentials:"same-origin",body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return {ok:false,status:503,error:told("invalid_response")};}
  if(res.ok)sent?.settle(null);
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const err=value as {code?:unknown;error?:unknown};
  return {ok:false,error:told(typeof err?.code==="string"?err.code:typeof err?.error==="string"?err.error:"request_failed"),status:res.status};
 }catch{return {ok:false,error:told("allergies_unavailable"),status:0};}
}
