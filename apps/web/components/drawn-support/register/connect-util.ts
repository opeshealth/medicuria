/** Helpers shared by the connectors of the drawn registers. A read that fails is never an empty list; a refusal says which kind. */
import {readTwice} from "../../../lib/read-again.mjs";
import type {Bi,Phase,ReadResult,RegRow} from "./types";

export type Rec=Record<string,unknown>;
export const str=(v:unknown):string=>typeof v==="string"?v:typeof v==="number"||typeof v==="boolean"?String(v):"";
export const upper=(v:unknown)=>str(v).toUpperCase();
export const short=(v:unknown)=>str(v).slice(0,8).toUpperCase();
export const first=(r:Rec,keys:string[])=>{for(const k of keys){const v=str(r[k]);if(v)return v;}return "";};
export const day=(v:unknown)=>{const s=str(v);return /^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10):"";};
export const b=(en:string,fr:string):Bi=>({en,fr});
export const asRows=(body:unknown):Rec[]|null=>{
 if(Array.isArray(body))return body as Rec[];
 if(!body||typeof body!=="object")return null;
 const o=body as Rec;
 for(const k of ["items","rows","content","results","data","entries","cases","trips","vehicles"])if(Array.isArray(o[k]))return o[k] as Rec[];
 return null;
};
/** How a refused or failed answer reads: signed out, not allowed, the area switched off (a gated module), or unavailable. */
export const phaseOf=(status:number,error:string):Exclude<Phase,"loading"|"ready">=>
 status===401?"login":status===403||status===404?"denied":status===503&&/not_authorized|not_enabled|gate/.test(error)?"off":"unavailable";

/** A same-origin GET, asked once more by itself when the first got no answer (a service is slow the first time). Never for a save. */
export const getTwice=(url:string):Promise<Pick<Response,"ok"|"status"|"json">>=>readTwice(()=>fetch(url,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
 .catch(()=>({ok:false,status:0,json:async()=>null})));
/** A plain same-origin GET of a list through an allow-listed proxy. */
export async function getRows(url:string,map:(rows:Rec[],body:unknown)=>RegRow[]):Promise<ReadResult>{
 try{
  const res=await getTwice(url);
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  if(!res.ok)return {phase:phaseOf(res.status,body&&typeof body==="object"&&"error" in body?str((body as Rec).error):"")};
  const rows=asRows(body);
  return rows?{phase:"ready",rows:map(rows,body),...(rows.length>=Number(/[?&]limit=(\d+)/.exec(url)?.[1]??Infinity)?{cut:true}:{})}:{phase:"unavailable"};
 }catch{return {phase:"unavailable"};}
}
/** A result of one of the module clients (blood bank, referrals, insurance) as a read result. */
export function fromClient<T>(r:{ok:true;data:T}|{ok:false;error:string;status:number},map:(data:T)=>RegRow[],ctx?:(r:{ok:true;data:T})=>unknown):ReadResult{
 if(!r.ok)return {phase:phaseOf(r.status,r.error)};
 return {phase:"ready",rows:map(r.data),ctx:ctx?ctx(r):undefined};
}
export const log=(at:unknown,by:unknown,en:string,fr:string,note?:string)=>({at:str(at)||null,by:str(by)?short(by):undefined,what:b(en,fr),note});
/** A server state or code as plain words when no word is known: "RELEASE_AUTHORIZED" becomes "Release authorized". */
export const words=(code:string)=>{const t=code.replace(/_/g," ").toLowerCase();return t.charAt(0).toUpperCase()+t.slice(1);};
