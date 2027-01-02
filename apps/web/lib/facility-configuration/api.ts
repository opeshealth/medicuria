/** Browser calls to the operations service through the web app's own address. A write carries the form token; the access token is never seen here. */
import {answerCode,sameCommand} from "../answer-lost.ts";
import {readAgain} from "../read-again.mjs";
export class OperationsError extends Error{status:number;/** The line of the form the refusal is about, when the service names one (a delivery of several lines). */line?:number;constructor(code:string,status:number){super(code);this.status=status;}}
export function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
/** A service that has just been started answers its first question late: these two answers mean "too slow or not reached", never a decision. */
const LATE=new Set(["operations_unavailable","operations_upstream_unavailable"]);
/** Asks a READ once more by itself when the first answer came too late (lib/read-again.mjs). A save is never repeated here. */
export {readAgain};
const lateAnswer=(e:unknown)=>!(e instanceof OperationsError)||[0,502,503,504].includes(e.status)&&LATE.has(e.message);
export async function call<T>(path:string,init?:{method:"POST"|"PUT";body:unknown}):Promise<T>{
 const ask=()=>once<T>(path,init);
 return init?ask():readAgain(ask,lateAnswer);
}
async function once<T>(path:string,init?:{method:"POST"|"PUT";body:unknown}):Promise<T>{
 // A save whose answer was lost is refused as operations_answer_lost: it may be saved. Pressed again, it is the same command (lib/answer-lost.ts).
 const method=init?.method??"GET",sent=init&&method!=="GET"?sameCommand("operations",method,path,init.body,""):null;
 const refused=(code:string,status:number)=>{const error=answerCode("operations",method,path,code);sent?.settle(error);return new OperationsError(error,status);};
 const asked=fetch("/api/operations/proxy/"+path,{method,credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json",...(init?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},
  ...(init?{body:JSON.stringify(sent?sent.command.body:init.body)}:{})});
 const res=sent?await asked.catch(()=>{throw refused("operations_unavailable",0);}):await asked;
 let value:unknown;
 try{value=await res.json();}catch{throw refused("operations_unavailable",res.ok?503:res.status);}
 if(!res.ok){
  const error=refused(value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable",res.status);
  const line=value&&typeof value==="object"&&"line" in value?Number((value as {line:unknown}).line):NaN;
  if(Number.isInteger(line)&&line>0)error.line=line;
  throw error;
 }
 sent?.settle(null);return value as T;
}
