/** Browser calls to the operations service through the web app's own address. A write carries the form token; the access token is never seen here. */
import {answerCode,sameCommand} from "../answer-lost.ts";
export class OperationsError extends Error{status:number;constructor(code:string,status:number){super(code);this.status=status;}}
export function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
export async function call<T>(path:string,init?:{method:"POST"|"PUT";body:unknown}):Promise<T>{
 // A save whose answer was lost is refused as operations_answer_lost: it may be saved. Pressed again, it is the same command (lib/answer-lost.ts).
 const method=init?.method??"GET",sent=init&&method!=="GET"?sameCommand("operations",method,path,init.body,""):null;
 const refused=(code:string,status:number)=>{const error=answerCode("operations",method,path,code);sent?.settle(error);return new OperationsError(error,status);};
 const asked=fetch("/api/operations/proxy/"+path,{method,credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json",...(init?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},
  ...(init?{body:JSON.stringify(sent?sent.command.body:init.body)}:{})});
 const res=sent?await asked.catch(()=>{throw refused("operations_unavailable",0);}):await asked;
 let value:unknown;
 try{value=await res.json();}catch{throw refused("operations_unavailable",res.ok?503:res.status);}
 if(!res.ok)throw refused(value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable",res.status);
 sent?.settle(null);return value as T;
}
