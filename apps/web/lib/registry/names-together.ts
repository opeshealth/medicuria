import {cachedGetJson} from "../request-cache.mjs";
import {mayRead} from "../app-shell/viewer-access.ts";
/** Who a patient is, as the registry answers it: the same fields in the read of one patient and in the read of a whole list. */
export type NameRecord={patientId:string;legalName?:unknown;dateOfBirth?:unknown;estimatedAgeYears?:unknown;administrativeSex?:unknown};
/** The most patients the registry answers in one read (its OpenAPI contract). */
export const NAMES_PER_READ=50;
const ONE_BY_ONE=6;
type Get=(url:string,options:{signal?:AbortSignal;ttlMs?:number})=>Promise<{status:number;body:unknown}>;
const record=(v:unknown,id:string):NameRecord|null=>v&&typeof v==="object"&&String((v as NameRecord).patientId).toLowerCase()===id?v as NameRecord:null;
/**
 * The names of one list in one read, so a list is drawn once with its names and does not fill in row by row.
 * found is told each answer as it comes: a record, null when the registry gives none (refused, or no such patient), or undefined when the read
 * failed and may be asked again. A registry that does not know the list read yet is asked patient by patient instead.
 */
export async function readNamesTogether(ids:readonly string[],found:(answers:Record<string,NameRecord|null|undefined>)=>void,{signal,ttlMs=0,get=cachedGetJson as Get}:{signal?:AbortSignal;ttlMs?:number;get?:Get}={}):Promise<void>{
 const wanted=[...new Set(ids.map(id=>id.toLowerCase()))].sort(),parts:string[][]=[];
 // A job that may not read the patient registry is not asked to: the answer is the one a refusal gives.
 if(!mayRead("patients")){found(Object.fromEntries(wanted.map(id=>[id,null])));return;}
 for(let i=0;i<wanted.length;i+=NAMES_PER_READ)parts.push(wanted.slice(i,i+NAMES_PER_READ));
 const single:string[]=[];
 await Promise.all(parts.map(async part=>{
  const r=await get("/api/registry/proxy/names?ids="+part.join(","),{signal,ttlMs});
  if(signal?.aborted)return;
  const items=(r.body as {items?:unknown}|null)?.items;
  if(r.status===200&&Array.isArray(items)){
   found(Object.fromEntries(part.map(id=>[id,items.map(x=>record(x,id)).find(Boolean)??null])));return;
  }
  if(r.status===401||r.status===403){found(Object.fromEntries(part.map(id=>[id,null])));return;}
  single.push(...part);
 }));
 const worker=async()=>{for(let id=single.shift();id&&!signal?.aborted;id=single.shift()){
  const r=await get("/api/registry/proxy/read/"+id,{signal,ttlMs});
  if(signal?.aborted)return;
  found({[id]:r.status===200?record(r.body,id)??undefined:[401,403,404].includes(r.status)?null:undefined});
 }};
 await Promise.all(Array.from({length:Math.min(ONE_BY_ONE,single.length)},worker));
}
