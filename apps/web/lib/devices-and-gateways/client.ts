/**
 * Calls the medical-device service for the device and gateway screens, through the web server's own route.
 * Every write carries a command number that is kept for a retry, so a device or mapping is never created twice.
 */
import {clientIntents,requestIntent} from "../uuid.ts";
import {answerCode} from "../answer-lost.ts";
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const ref=/^[A-Za-z0-9_.:/-]{1,80}$/;
export const unitRe=/^[A-Za-z0-9_.:/%^*-]{1,40}$/;
/** X.509 SubjectPublicKeyInfo of an Ed25519 key (RFC 8410), base64. */
export const gatewayKey=/^MCowBQYDK2VwAyEA[A-Za-z0-9+/]{43}=$/;
export type Row=Record<string,unknown>;
export type Result<T>={ok:true;status:number;data:T}|{ok:false;status:number;error:string};
function csrf(){
 if(typeof document==="undefined")return "";
 const c=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return c?decodeURIComponent(c.slice("__Host-synq_ops_csrf=".length)):"";
}
/**
 * Every write carries a commandId (server-side idempotency key). Without an explicit `commandId`, ONE id is kept per intent (route + body):
 * a retry after a lost or 5xx answer reuses it, so a device, gateway or mapping is never created twice; a definite answer settles it.
 */
export async function api<T>(method:"GET"|"POST",route:string,opts?:{query?:Record<string,string|number>;body?:Record<string,unknown>;commandId?:string}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,error:"offline"};
 const q=new URLSearchParams();
 Object.entries(opts?.query??{}).forEach(([k,v])=>q.set(k,String(v)));
 const url="/api/devices-and-gateways/proxy/"+route+(q.size?"?"+q.toString():"");
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["x-synq-ops-csrf"]=csrf();}
 try{
  const intent=method==="POST"&&!opts?.commandId?requestIntent("POST","m36/"+route,opts?.body??{}):"";
  const commandId=opts?.commandId??(intent?clientIntents.id(intent):undefined);
  const r=await fetch(url,{method,headers,cache:"no-store",credentials:"same-origin",
   body:method==="POST"?JSON.stringify({...(opts?.body??{}),commandId}):undefined});
  if(intent)clientIntents.settle(intent,r.status);
  let data:unknown;
  try{data=await r.json();}catch{return {ok:false,status:503,error:answerCode("m36",method,route,"invalid_response")};}
  if(r.ok)return {ok:true,status:r.status,data:data as T};
  const e=data as {error?:unknown};
  return {ok:false,status:r.status,error:typeof e?.error==="string"?answerCode("m36",method,route,e.error):"request_failed"};
 }catch{return {ok:false,status:0,error:answerCode("m36",method,route,"m36_unavailable")};}
}
export function str(v:unknown):string{return v==null?"—":String(v);}
export function when(v:unknown,lang:string):string{
 if(typeof v!=="string")return "—";
 const d=new Date(v);return Number.isNaN(d.getTime())?"—":d.toLocaleString(lang);
}
