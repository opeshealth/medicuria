"use client";
/**
 * Browser client for the same-origin M10 nursing BFF (/api/nursing/proxy). Same contract as the call() inside NursingWorkbench:
 * CSRF header on POST, no scope ever sent, offline and unreadable answers reported as failures (never as an empty list or a success).
 */
import {answerCode,sameCommand} from "../answer-lost.ts";
import {readTwice,unanswered} from "../read-again.mjs";
export type NursingResult={ok:true;data:Record<string,unknown>;status:number}|{ok:false;error:string;status:number};
function csrf(){
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
/** A read without an answer is asked once more by itself (a service that starts slowly); a command never is. */
export function nursingCall(method:"GET"|"POST",route:string,body?:unknown,query?:string):Promise<NursingResult>{
 return method==="GET"?readTwice(()=>askOnce(method,route,body,query),{again:unanswered}):askOnce(method,route,body,query);
}
async function askOnce(method:"GET"|"POST",route:string,body?:unknown,query?:string):Promise<NursingResult>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["x-synq-ops-csrf"]=csrf();}
 // A save whose answer was lost comes back as nursing_answer_lost, and the same step pressed again is the same command (answer-lost.ts).
 const sent=method==="POST"?sameCommand("nursing",method,route,body??{},""):null;
 const refused=(code:string,status:number)=>{const error=answerCode("nursing",method,route,code);sent?.settle(error);return {ok:false as const,error,status};};
 try{
  const res=await fetch("/api/nursing/proxy/"+route+(query?"?"+query:""),{method,headers,cache:"no-store",credentials:"same-origin",body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return refused("invalid_response",503);}
  const o=(value&&typeof value==="object"?value:{}) as Record<string,unknown>;
  if(res.ok){sent?.settle(null);return {ok:true,data:o,status:res.status};}
  return refused(typeof o.code==="string"?o.code:typeof o.error==="string"?o.error:"request_failed",res.status);
 }catch{return refused("nursing_unavailable",0);}
}
