// Consultation points, administrator side (M29-S01): types, checks and calls. Pure, so it is unit tested without a browser.
// The service decides who may read or change a point; nothing here grants anything.
export type PointRole="DOCTOR"|"NURSE"|"TRIAGE_OFFICER";
export const ROLES:PointRole[]=["DOCTOR","NURSE","TRIAGE_OFFICER"];
export type Assigned={staffId:string;role:PointRole;displayName:string};
export type Point={pointId:string;code:string;nameEn:string;nameFr:string;department:string;active:boolean;revision:number;mine:boolean;qrToken:string|null;staff:Assigned[]};
export type Points={canManage:boolean;points:Point[]};
export type Practitioner={practitionerId:string;displayName:string;professionCode?:string};
export type Draft={code:string;nameEn:string;nameFr:string;department:string};
export type Reply<T>={ok:true;data:T}|{ok:false;status:number;code:string};
export const POINTS_BASE="/api/clinical/triage/consultation";
export const STAFF_PATH="/api/clinical/triage/consultation/points/staff-candidates";

/** The first field the service would refuse, or null. The same limits as the API; the service checks again. */
export function badField(d:Draft,creating:boolean):keyof Draft|null{
 const bad=(v:string,min:number)=>v.trim().length<min||v.trim().length>80||/[<>\u0000-\u001f\u007f]/.test(v);
 if(creating&&!/^[A-Z][A-Z0-9_]{1,39}$/.test(d.code))return "code";
 if(bad(d.nameEn,1))return "nameEn";
 if(bad(d.nameFr,1))return "nameFr";
 if(bad(d.department,0))return "department";
 return null;
}
/** The address printed in the QR: the configured web origin and the point's token. It names a point only, never a patient. Null when either part is unusable. */
export function checkInUrl(origin:string|null,token:string|null):string|null{
 if(!origin||!token||!/^https:\/\/[^/?#@\s]+$/.test(origin)||!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
 return origin+"/check-in?point="+token;
}
export async function request<T>(path:string,init?:{body:unknown;headers:Record<string,string>},get:typeof fetch=fetch):Promise<Reply<T>>{
 try{
  const res=await get(path,{method:init?"POST":"GET",credentials:"same-origin",cache:"no-store",
   headers:{"Accept":"application/json",...(init?{"Content-Type":"application/json",...init.headers}:{})},
   ...(init?{body:JSON.stringify(init.body)}:{})});
  const value=await res.json().catch(()=>null) as {code?:unknown;error?:unknown}|null;
  if(res.ok&&value&&typeof value==="object")return {ok:true,data:value as T};
  const code=typeof value?.code==="string"?value.code:typeof value?.error==="string"?value.error:"request_failed";
  return {ok:false,status:res.ok?503:res.status,code};
 }catch{return {ok:false,status:0,code:"unavailable"};}
}
/** An answer of the points list that is not the agreed shape is a failure, never an empty list. */
export function readPoints(v:unknown):Points|null{
 const p=v as Points|null;
 return p&&typeof p.canManage==="boolean"&&Array.isArray(p.points)&&p.points.every(x=>x&&typeof x.pointId==="string"&&Array.isArray(x.staff))?p:null;
}
