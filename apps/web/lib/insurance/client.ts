/**
 * Calls the insurance service for the cover, authorisation and claim screens, and reads the lists a clerk types into rows.
 * Amounts are whole numbers in the smallest unit of the currency. A line that cannot be read is refused, never guessed.
 */
import {IntentKeys,intentOf} from "../billing-and-cashier/intent-key.ts";
import {answerCode,sameCommand} from "../answer-lost.ts";
import {readTwice} from "../read-again.mjs";
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const hex=/^[0-9a-f]{64}$/;
export const ident=/^[A-Za-z0-9_.-]{1,64}$/;
export type Result<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
export type Row=Record<string,unknown>&{id:string;status?:string;version?:number};
export type ServiceInput={codeSystem:string;serviceCode:string;quantity:number;estimatedMinor:number};
/** "system,code,quantity,estimatedMinor" per line; returns null when any line is malformed (nothing is guessed). */
export function parseServices(text:string):ServiceInput[]|null{
 const lines=text.split("\n").map(x=>x.trim()).filter(Boolean);
 if(!lines.length||lines.length>100)return null;
 const out:ServiceInput[]=[];
 for(const line of lines){
  const p=line.split(",").map(x=>x.trim());
  if(p.length!==4||!ident.test(p[0])||!ident.test(p[1])||!/^\d{1,6}$/.test(p[2])||!/^\d{1,15}$/.test(p[3])||Number(p[2])<1)return null;
  out.push({codeSystem:p[0],serviceCode:p[1],quantity:Number(p[2]),estimatedMinor:Number(p[3])});
 }
 return out;
}
/** "reference,sha256" per line. */
export function parseEvidence(text:string):{ref:string;sha256:string}[]|null{
 const lines=text.split("\n").map(x=>x.trim()).filter(Boolean);
 if(lines.length>50)return null;
 const out:{ref:string;sha256:string}[]=[];
 for(const line of lines){
  const p=line.split(",").map(x=>x.trim());
  if(p.length!==2||!p[0]||p[0].length>160||!hex.test(p[1]))return null;
  out.push({ref:p[0],sha256:p[1]});
 }
 return out;
}
function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
/** Keys for writes the server has not confirmed yet: a retry of the same request reuses its key; new inputs get a new one. */
const intents=new IntentKeys();
type ApiOptions={body?:unknown;query?:Record<string,number|string>};
/** One call to the insurance service. A read without an answer (the first one after a quiet time is slow) is asked once more by itself; a save never is. */
export async function api<T>(method:"GET"|"POST",route:string,opts?:ApiOptions):Promise<Result<T>>{
 return method==="GET"?readTwice(()=>apiOnce<T>(method,route,opts),{stopped:()=>typeof navigator!=="undefined"&&navigator.onLine===false}):apiOnce<T>(method,route,opts);
}
async function apiOnce<T>(method:"GET"|"POST",route:string,opts?:ApiOptions):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const qs=new URLSearchParams();
 Object.entries(opts?.query??{}).forEach(([k,v])=>qs.set(k,String(v)));
 const endpoint="/api/insurance/proxy/"+route+(qs.size?"?"+qs.toString():"");
 const headers:Record<string,string>={"Accept":"application/json"};
 let intent="",sent:ReturnType<typeof sameCommand>|null=null;
 const told=(code:string)=>{const c=answerCode("insurance",method,route,code);sent?.settle(c);return c;};
 if(method==="POST"){
  headers["Content-Type"]="application/json";
  intent=intentOf(method,route,opts?.body);
  // Pressed again after a lost answer, it is the first command, also when the form wrote the time of this press (lib/answer-lost.ts).
  sent=sameCommand("insurance",method,route,opts?.body??{},intents.keyFor(intent));
  headers["Idempotency-Key"]=sent.command.key;   // same intent, same key until the server confirms it
  headers["x-synq-ops-csrf"]=csrf();
 }
 try{
  const res=await fetch(endpoint,{method,headers,cache:"no-store",credentials:"same-origin",body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return {ok:false,status:503,error:told("invalid_response")};}
  if(res.ok){if(intent)intents.settle(intent);sent?.settle(null);return {ok:true,data:value as T,status:res.status};}
  const err=value as {error?:unknown};
  return {ok:false,error:told(typeof err?.error==="string"?err.error:"request_failed"),status:res.status};
 }catch{return {ok:false,error:told("insurance_unavailable"),status:0};}
}
