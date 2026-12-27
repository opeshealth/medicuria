import {cachedGetJson,clearRequestCache} from "../request-cache.mjs";
import {mayRead} from "../app-shell/viewer-access.ts";
import {forgetPatientNumbers,rememberPatientNumbers} from "./patient-number.mjs";
/** Who a patient is, as the registry answers it: the same fields in the read of one patient and in the read of a whole list. */
export type NameRecord={patientId:string;legalName?:unknown;dateOfBirth?:unknown;estimatedAgeYears?:unknown;administrativeSex?:unknown;/** The hospital patient number (SPH-0000123). */patientNumber?:unknown;/** True while a death mark is in force (V1241). */deceased?:unknown};
/** The most patients the registry answers in one read (its OpenAPI contract). */
export const NAMES_PER_READ=50;
const ONE_BY_ONE=6;
/** How long a name already given to this person is drawn while it is read again. */
export const REMEMBER_MS=5*60_000;
const REMEMBER_MAX=1000;
const known=new Map<string,{record:NameRecord;at:number}>();
/** Everything this page's memory holds of patients is dropped, also when another person or another facility takes over the page. */
export function forgetNames():void{known.clear();forgetPatientNumbers();clearRequestCache();}
if(typeof window!=="undefined"&&typeof window.addEventListener==="function")window.addEventListener("medicuria:session-reset",forgetNames);
/**
 * The registry's last answer for a patient, while it is a few minutes old: a list opened again, or a second panel, is drawn with its names at once.
 * It never replaces the read, which still goes out each time; a refusal removes it. Browser memory only, never on the server or in storage.
 */
export function rememberedName(id:string,now=Date.now()):NameRecord|null{
 const hit=known.get(id.toLowerCase());return hit&&now-hit.at<REMEMBER_MS?hit.record:null;
}
function remember(answers:Record<string,NameRecord|null|undefined>){
 if(typeof window==="undefined")return;
 rememberPatientNumbers(Object.values(answers));
 for(const [id,v] of Object.entries(answers)){
  if(v===null)known.delete(id);
  else if(v){known.delete(id);known.set(id,{record:v,at:Date.now()});if(known.size>REMEMBER_MAX)known.delete(known.keys().next().value as string);}
 }
}
type Get=(url:string,options:{signal?:AbortSignal;ttlMs?:number})=>Promise<{status:number;body:unknown}>;
const record=(v:unknown,id:string):NameRecord|null=>v&&typeof v==="object"&&String((v as NameRecord).patientId).toLowerCase()===id?v as NameRecord:null;
/**
 * The names of one list in one read, so a list is drawn once with its names and does not fill in row by row.
 * tell is given each answer as it comes: a record, null when the registry gives none (refused, or no such patient), or undefined when the read
 * failed and may be asked again. A registry that does not know the list read yet is asked patient by patient instead.
 */
export async function readNamesTogether(ids:readonly string[],tell:(answers:Record<string,NameRecord|null|undefined>)=>void,{signal,ttlMs=0,get=cachedGetJson as Get}:{signal?:AbortSignal;ttlMs?:number;get?:Get}={}):Promise<void>{
 const found:typeof tell=answers=>{remember(answers);tell(answers);};
 const wanted=[...new Set(ids.map(id=>id.toLowerCase()))].sort(),parts:string[][]=[];
 // A job that may not read the names of patients is not asked to: the answer is the one a refusal gives.
 if(!mayRead("patientNames")){found(Object.fromEntries(wanted.map(id=>[id,null])));return;}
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
