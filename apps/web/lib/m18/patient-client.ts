import {clientIntents,requestIntent} from "../uuid.ts";
export type Failure={ok:false;status:number;code:string};
export type Success<T>={ok:true;status:number;data:T};
export type Result<T>=Failure|Success<T>;
export async function pcall<T>(method:"GET"|"POST",route:string,opts?:{
 query?:Record<string,string|undefined>;body?:unknown;key?:string
}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)
  return {ok:false,status:0,code:"offline"};
 const query=new URLSearchParams();
 Object.entries(opts?.query||{}).forEach(([k,v])=>{if(v)query.set(k,v);});
 const url="/api/m18/patient/"+route+(query.toString()?"?"+query.toString():"");
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){
  headers["Content-Type"]="application/json";
  headers["Idempotency-Key"]=opts?.key||clientIntents.id(requestIntent(method,route,opts?.body));
  headers["X-Requested-With"]="synq-m18-patient";
 }
 try{
  const response=await fetch(url,{method,headers,cache:"no-store",credentials:"same-origin",
   body:method==="POST"?JSON.stringify(opts?.body||{}):undefined});
  if(method==="POST"&&!opts?.key)clientIntents.settle(requestIntent(method,route,opts?.body),response.status);
  let data:unknown;
  try{data=await response.json();}catch{return {ok:false,status:503,code:"invalid_response"};}
  if(response.ok)return {ok:true,status:response.status,data:data as T};
  const e=data as {error?:unknown};
  return {ok:false,status:response.status,
   code:typeof e?.error==="string"?e.error:"portal_unavailable"};
 }catch{return {ok:false,status:0,code:"portal_unavailable"};}
}
export const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const CODE=/^[A-Z][A-Z0-9_]{1,63}$/;
/** Failure classes the screens render distinctly. */
export function classify(f:Failure):"signin"|"forbidden"|"unavailable"|"external"|"error"{
 if(f.status===401)return "signin";
 if(f.status===403)return "forbidden";
 if(["slots_unavailable","billing_unavailable"].includes(f.code))return "external";
 if(f.status===503||f.status===0)return "unavailable";
 return "error";
}
