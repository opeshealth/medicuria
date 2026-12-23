/** Names, staff IDs and departments for the activity log. Each read is an extra: a person who may not make it sees the log without that part. */
import {mayRead} from "../app-shell/viewer-access.ts";
import {cachedGetJson} from "../request-cache.mjs";
export type Person={ref:string;name:string;number:string|null;department:string|null};
export type People={byRef:Map<string,Person>;/** Department code to name. */departments:Map<string,string>};
type Row=Record<string,unknown>;
const text=(v:unknown):string|null=>typeof v==="string"&&v.trim()?v.trim():null;
const STAFF_PAGES=20;
async function read(url:string,signal?:AbortSignal):Promise<unknown>{
 try{const r=await cachedGetJson(url,{signal,ttlMs:60_000});return r.status===200?r.body:null;}catch{return null;}
}
const rows=(v:unknown,key="items"):Row[]=>{const x=(v as Row|null)?.[key];return Array.isArray(x)?x as Row[]:[];};
export async function readPeople(signal?:AbortSignal):Promise<People>{
 const [directory,organisation,mine]=await Promise.all([read("/api/hr/proxy/staff-directory",signal),mayRead("hrStaff")?read("/api/hr/proxy/organisation",signal):null,read("/api/hr/proxy/me/departments",signal)]);
 const departments=new Map<string,string>(),number=new Map<string,string>();
 const led=rows(mine).filter(d=>d.role==="HEAD"||d.role==="ASSISTANT");
 for(const d of [...led,...rows(organisation,"departments")]){const c=text(d.code),n=text(d.name);if(c&&n)departments.set(c,n);}
 const keep=(list:Row[])=>{for(const s of list){const id=text(s.id),n=text(s.staffNumber);if(id&&n)number.set(id,n);}};
 if(mayRead("hrStaff")){
  for(let page=0;page<STAFF_PAGES;page++){const list=rows(await read("/api/hr/proxy/staff?size=100&page="+page,signal));keep(list);if(list.length<100||signal?.aborted)break;}
 }else await Promise.all(led.map(async d=>{const id=text(d.id);if(id)keep(rows(await read("/api/hr/proxy/departments/"+id+"/staff",signal)));}));
 const byRef=new Map<string,Person>();
 for(const e of rows(directory)){
  const ref=text(e.userRef),name=text(e.displayName);if(!ref||!name)continue;
  byRef.set(ref.toLowerCase(),{ref:ref.toLowerCase(),name,number:number.get(text(e.id)??"")??null,department:text(e.department)});
 }
 return {byRef,departments};
}
