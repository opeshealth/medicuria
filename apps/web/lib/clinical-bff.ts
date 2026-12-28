/** Same-origin BFF client shared by the M01 registry and M04 bed screens. Never builds scope; the server derives it from the session. */
import {invalidateRequests} from "./request-cache.mjs";
import {uuidV4} from "./uuid.ts";
import {answerCode,sameCommand} from "./answer-lost.ts";
import {readTwice,unanswered} from "./read-again.mjs";
import {rememberPatientNumbers} from "./registry/patient-number.mjs";
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const reason=/^[A-Z][A-Z0-9_]{2,63}$/;
export const evidence=/^[A-Za-z0-9:._/-]{8,200}$/;
export type Result<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
/** The double-submit header for state-changing same-origin clinical calls. */
export function csrfHeader():Record<string,string>{return {"x-synq-ops-csrf":csrf()};}
const intentKeyShape=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
/** A new command id for one user intent. Create it when the person starts the action (opens the form, presses the button the first time). */
export function newIntentKey():string{return uuidV4();}
/**
 * Same-origin call to a clinical BFF proxy.
 *
 * POST is a command. Pass `idempotencyKey` so that one intent keeps ONE key: keep it while the person retries after a timeout, offline answer or 5xx,
 * and make a new one (newIntentKey) only after a success or when the inputs change. The server then applies the command at most once.
 * A save whose answer was lost comes back as <base>_answer_lost: it may be saved. The same call pressed again is then the same command, also when no
 * key is passed or the form made a new one (answer-lost.ts).
 * A successful POST forgets remembered patient reads (request-cache) so the next screen reads the change.
 */
export function bff<T>(base:Base,method:"GET"|"POST",route:string,opts?:Options):Promise<Result<T>>{
 // A service that starts slowly may miss the first question: a read is asked once more by itself, a command never.
 return method==="GET"?readTwice(()=>askOnce<T>(base,method,route,opts),{again:unanswered}):askOnce<T>(base,method,route,opts);
}
type Base="registry"|"beds"|"diagnoses"|"lab"|"pharmacy";
type Options={body?:unknown;query?:Record<string,number|string>;idempotencyKey?:string};
async function askOnce<T>(base:Base,method:"GET"|"POST",route:string,opts?:Options):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const qs=new URLSearchParams();
 Object.entries(opts?.query??{}).forEach(([k,v])=>qs.set(k,String(v)));
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";if(opts?.idempotencyKey!==undefined&&!intentKeyShape.test(opts.idempotencyKey))return {ok:false,error:"invalid_idempotency_key",status:0};
  headers["x-synq-ops-csrf"]=csrf();}
 const sent=method==="POST"?sameCommand(base,method,route,opts?.body??{},opts?.idempotencyKey??uuidV4()):null;
 if(sent)headers["Idempotency-Key"]=sent.command.key;
 const refused=(code:string,status:number)=>{const error=answerCode(base,method,route,code);sent?.settle(error);return {ok:false as const,error,status};};
 try{
  const res=await fetch("/api/"+base+"/proxy/"+route+(qs.size?"?"+qs.toString():""),{method,headers,cache:"no-store",credentials:"same-origin",
   body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return refused("invalid_response",503);}
  if(res.ok)rememberPatientNumbers(value);
  if(res.ok){sent?.settle(null);if(method==="POST")invalidateRequests();return {ok:true,data:value as T,status:res.status};}
  const err=value as {error?:unknown;code?:unknown};
  return refused(typeof err?.code==="string"?err.code:typeof err?.error==="string"?err.error:"request_failed",res.status);
 }catch{return refused(base+"_unavailable",0);}
}
