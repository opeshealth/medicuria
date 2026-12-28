/**
 * Calls the health-programmes service (malaria, surveillance, coverage and others) for its pages, through the web server's route.
 * A form keeps one idempotency key until it gets an answer, so a retry never reports the same case twice.
 */
import {uuidV4} from "../uuid.ts";
import {answerCode,sameCommand} from "../answer-lost.ts";
export type Failure={ok:false;status:number;code:string;details:string[]};
export type Result<T>={ok:true;status:number;data:T}|Failure;
function csrf(){
 if(typeof document==="undefined")return "";
 const c=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return c?decodeURIComponent(c.slice("__Host-synq_ops_csrf=".length)):"";
}
/** Expected failures are returned, not thrown. The caller keeps one key for each form so a repeat after a lost answer is the same command. */
export async function call<T>(method:"GET"|"POST",path:string,body?:object,key?:string):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,code:"offline",details:[]};
 // Pressed again after a lost answer, it is the first command with its own id and its own time (lib/answer-lost.ts).
 const sent=method==="POST"?sameCommand("programmes",method,path,body??{},key??uuidV4()):null;
 const told=(code:string)=>{const c=answerCode("programmes",method,path,code);sent?.settle(c);return c;};
 try{
  const r=await fetch("/api/programmes/proxy/"+path,{method,cache:"no-store",credentials:"same-origin",
   headers:sent?{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":sent.command.key,"x-synq-ops-csrf":csrf()}:{Accept:"application/json"},
   body:sent?JSON.stringify(sent.command.body):undefined});
  const data=await r.json() as {error?:unknown;details?:unknown};
  if(r.ok)sent?.settle(null);
  if(r.ok)return {ok:true,status:r.status,data:data as T};
  return {ok:false,status:r.status,code:told(typeof data?.error==="string"?data.error:"request_failed"),details:Array.isArray(data?.details)?data.details.map(String):[]};
 }catch{return {ok:false,status:0,code:told("programmes_unavailable"),details:[]};}
}
/** Same-origin proxies of the modules that own a list shown on a programme page (read only). */
const VIA={billing:"/api/billing-and-cashier/proxy/",insurance:"/api/insurance/proxy/"} as const;
/** A read through another module's browser proxy; same failure shape as call(). */
export async function readVia<T>(via:keyof typeof VIA,path:string):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,code:"offline",details:[]};
 try{
  const r=await fetch(VIA[via]+path,{method:"GET",cache:"no-store",credentials:"same-origin",headers:{Accept:"application/json"}});
  const data=await r.json() as {error?:unknown;details?:unknown};
  if(r.ok)return {ok:true,status:r.status,data:data as T};
  return {ok:false,status:r.status,code:typeof data?.error==="string"?data.error:"request_failed",details:Array.isArray(data?.details)?data.details.map(String):[]};
 }catch{return {ok:false,status:0,code:"programmes_unavailable",details:[]};}
}
/** A command through another module's browser proxy (a drawn step the owning module takes, e.g. insurance claim validation); same failure shape as call(). */
export async function writeVia<T>(via:keyof typeof VIA,path:string,body:object,key:string):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,code:"offline",details:[]};
 const sent=sameCommand(via,"POST",path,body,key);
 const told=(code:string)=>{const c=answerCode(via,"POST",path,code);sent.settle(c);return c;};
 try{
  const r=await fetch(VIA[via]+path,{method:"POST",cache:"no-store",credentials:"same-origin",
   headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":sent.command.key,"x-synq-ops-csrf":csrf()},body:JSON.stringify(sent.command.body)});
  const data=await r.json() as {error?:unknown;details?:unknown};
  if(r.ok)sent.settle(null);
  if(r.ok)return {ok:true,status:r.status,data:data as T};
  return {ok:false,status:r.status,code:told(typeof data?.error==="string"?data.error:"request_failed"),details:Array.isArray(data?.details)?data.details.map(String):[]};
 }catch{return {ok:false,status:0,code:told(via+"_unavailable"),details:[]};}
}
