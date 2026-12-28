/** Same-origin browser client for the M08 medication BFF. Never builds scope (tenant, facility, actor): the server derives it from the staff session. */
import {answerCode,sameCommand} from "../answer-lost.ts";
import {readTwice,unanswered} from "../read-again.mjs";
export type MedicationResult<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
/** A service that starts slowly may miss the first question: a read is asked once more by itself, a command never. */
export function medicationCall<T>(method:"GET"|"POST",route:string,body?:unknown):Promise<MedicationResult<T>>{
 return method==="GET"?readTwice(()=>askOnce<T>(method,route,body),{again:r=>!r.ok&&unanswered(r)}):askOnce<T>(method,route,body);
}
async function askOnce<T>(method:"GET"|"POST",route:string,body?:unknown):Promise<MedicationResult<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST")headers["Content-Type"]="application/json";
 // Pressed again after a lost answer, it is the first command with its own id and its own time (lib/answer-lost.ts).
 const sent=method==="POST"?sameCommand("medication",method,route,body??{},""):null;
 const told=(code:string)=>{const c=answerCode("medication",method,route,code);sent?.settle(c);return c;};
 try{
  const res=await fetch("/api/medication/proxy/"+route,{method,headers,cache:"no-store",credentials:"same-origin",body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return {ok:false,status:503,error:told("invalid_response")};}
  if(res.ok)sent?.settle(null);
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const err=value as {code?:unknown};
  return {ok:false,error:told(typeof err?.code==="string"?err.code:"request_failed"),status:res.status};
 }catch{return {ok:false,error:told("medication_unavailable"),status:0};}
}
