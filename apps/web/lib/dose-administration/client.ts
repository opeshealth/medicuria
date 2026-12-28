/** Same-origin browser client for the M09 BFF. Never builds scope (tenant, facility, actor): the server derives it from the staff session. */
import {answerCode,sameCommand} from "../answer-lost.ts";
import {readTwice,unanswered} from "../read-again.mjs";
export type MedicationResult<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
type Options={body?:unknown;ifMatch?:number;signal?:AbortSignal};
/** A read without an answer is asked once more by itself (a service that starts slowly); a command never is. */
export function medicationCall<T>(method:"GET"|"POST",route:string,opts?:Options):Promise<MedicationResult<T>>{
 return method==="GET"?readTwice(()=>askOnce<T>(method,route,opts),{again:unanswered,stopped:()=>!!opts?.signal?.aborted}):askOnce<T>(method,route,opts);
}
async function askOnce<T>(method:"GET"|"POST",route:string,opts?:Options):Promise<MedicationResult<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST")headers["Content-Type"]="application/json";
 // Pressed again after a lost answer, it is the first command with its own id and its own time (lib/answer-lost.ts).
 // The version of the first press goes with it: the record may have moved on because that press was saved.
 const sent=method==="POST"?sameCommand("dose",method,route,opts?.body??{},opts?.ifMatch===undefined?"":String(opts.ifMatch)):null;
 const told=(code:string)=>{const c=answerCode("medication",method,route,code);sent?.settle(c);return c;};
 const version=sent?sent.command.key:opts?.ifMatch===undefined?"":String(opts.ifMatch);
 if(version)headers["If-Match"]='"'+version+'"';
 try{
  const res=await fetch("/api/dose-administration/proxy/"+route,{method,headers,cache:"no-store",credentials:"same-origin",signal:opts?.signal,body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return {ok:false,status:503,error:told("invalid_response")};}
  if(res.ok)sent?.settle(null);
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const err=value as {code?:unknown};
  return {ok:false,error:told(typeof err?.code==="string"?err.code:"request_failed"),status:res.status};
 }catch(e){if(opts?.signal?.aborted)return {ok:false,error:"aborted",status:0};return {ok:false,error:told("medication_unavailable"),status:0};}
}
