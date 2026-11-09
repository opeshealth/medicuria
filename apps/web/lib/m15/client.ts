export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const ref=/^[A-Za-z0-9_.:/-]{1,160}$/;
export type Result<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
export type Reservation={reservationId:string;patientRef:string;requestRef:string;status:string;reactionOpen:boolean;bedsideChecksPassed:number;issueReceiver:string|null;issuedAt:string|null};
export type Unit={unitId:string;unitRef:string;productCode:string;groupCode:string;state:string;version:number;storageCode:string|null;receivedAt:string;expiresAt:string;expired:boolean;reservation:Reservation|null};
export type Screening={testCode:string;resultCode:string;recordedBy:string;recordedAt:string};
export type TxEvent={kind:string;observationCode:string|null;observationRef:string|null;actorId:string;recordedAt:string};
export type Trace={version:number;action:string;fromState:string|null;toState:string;actorId:string;patientRef:string|null;occurredAt:string};
export type PolicyStatus={storageLocations:number;screeningRules:number;compatibilityRules:number};
function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
export async function api<T>(method:"GET"|"POST",route:string,opts?:{body?:unknown;query?:Record<string,number|string>}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const qs=new URLSearchParams();
 Object.entries(opts?.query??{}).forEach(([k,v])=>qs.set(k,String(v)));
 const endpoint="/api/m15/proxy/"+route+(qs.size?"?"+qs.toString():"");
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["x-synq-ops-csrf"]=csrf();}
 try{
  const res=await fetch(endpoint,{method,headers,cache:"no-store",credentials:"same-origin",body:method==="POST"?JSON.stringify(opts?.body??{}):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return {ok:false,status:503,error:"invalid_response"};}
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const err=value as {error?:unknown};
  return {ok:false,error:typeof err?.error==="string"?err.error:"request_failed",status:res.status};
 }catch{return {ok:false,error:"blood_bank_unavailable",status:0};}
}
