/** Same-origin BFF client shared by the M01 registry and M04 bed screens. Never builds scope; the server derives it from the session. */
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
export async function bff<T>(base:"registry"|"beds"|"diagnoses"|"lab"|"pharmacy",method:"GET"|"POST",route:string,opts?:{body?:unknown;query?:Record<string,number|string>}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const qs=new URLSearchParams();
 Object.entries(opts?.query??{}).forEach(([k,v])=>qs.set(k,String(v)));
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["Idempotency-Key"]=crypto.randomUUID();headers["x-synq-ops-csrf"]=csrf();}
 try{
  const res=await fetch("/api/"+base+"/proxy/"+route+(qs.size?"?"+qs.toString():""),{method,headers,cache:"no-store",credentials:"same-origin",
   body:method==="POST"?JSON.stringify(opts?.body??{}):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return {ok:false,status:503,error:"invalid_response"};}
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const err=value as {error?:unknown;code?:unknown};
  return {ok:false,error:typeof err?.code==="string"?err.code:typeof err?.error==="string"?err.error:"request_failed",status:res.status};
 }catch{return {ok:false,error:base+"_unavailable",status:0};}
}
