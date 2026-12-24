/** Names, staff IDs and departments for the activity log and its paper: Human Resources first, then the sign-in accounts for a person without a file there
 * and for administrators who may not read HR. Each read is an extra: a person who may not make it sees the log without that part. */
import {mayRead} from "../app-shell/viewer-access.ts";
import {cachedGetJson} from "../request-cache.mjs";
import {call} from "./client.ts";
export type Person={ref:string;/** Null when only the staff ID is known. */name:string|null;/** The staff ID the person signs in with; the personnel number only where HR has given none. */number:string|null;department:string|null};
export type People={byRef:Map<string,Person>;/** Department code to name. */departments:Map<string,string>;/** The people the services were asked about and did not know. */nobody?:ReadonlySet<string>};
type Row=Record<string,unknown>;
const text=(v:unknown):string|null=>typeof v==="string"&&v.trim()?v.trim():null;
const STAFF_PAGES=20;
async function read(url:string,signal?:AbortSignal):Promise<unknown>{
 try{const r=await cachedGetJson(url,{signal,ttlMs:60_000});return r.status===200?r.body:null;}catch{return null;}
}
const rows=(v:unknown,key="items"):Row[]=>{const x=(v as Row|null)?.[key];return Array.isArray(x)?x as Row[]:[];};
export async function readPeople(signal?:AbortSignal):Promise<People>{
 const [directory,organisation,mine,accounts]=await Promise.all([read("/api/hr/proxy/staff-directory",signal),mayRead("hrStaff")?read("/api/hr/proxy/organisation",signal):null,read("/api/hr/proxy/me/departments",signal),
  mayRead("accessRequests")?read("/api/identity-and-access/workforce/staff-accounts",signal):null]);
 const departments=new Map<string,string>(),number=new Map<string,string>();
 const led=rows(mine).filter(d=>d.role==="HEAD"||d.role==="ASSISTANT");
 for(const d of [...led,...rows(organisation,"departments")]){const c=text(d.code),n=text(d.name);if(c&&n)departments.set(c,n);}
 const keep=(list:Row[])=>{for(const s of list){const id=text(s.id),n=text(s.staffId)??text(s.staffNumber);if(id&&n)number.set(id,n);}};
 if(mayRead("hrStaff")){
  for(let page=0;page<STAFF_PAGES;page++){const list=rows(await read("/api/hr/proxy/staff?size=100&page="+page,signal));keep(list);if(list.length<100||signal?.aborted)break;}
 }else await Promise.all(led.map(async d=>{const id=text(d.id);if(id)keep(rows(await read("/api/hr/proxy/departments/"+id+"/staff",signal)));}));
 const byRef=new Map<string,Person>();
 for(const e of rows(directory)){
  const ref=text(e.userRef),name=text(e.displayName);if(!ref||!name&&!number.has(text(e.id)??""))continue;
  byRef.set(ref.toLowerCase(),{ref:ref.toLowerCase(),name,number:number.get(text(e.id)??"")??null,department:text(e.department)});
 }
 for(const a of rows(accounts,"accounts")){
  const ref=text(a.user_ref)?.toLowerCase(),id=text(a.staff_id),name=[text(a.given_name),text(a.family_name)].filter(Boolean).join(" ")||null,held=ref?byRef.get(ref):undefined;
  if(!ref||!name&&!id)continue;
  byRef.set(ref,held?{...held,name:held.name??name,number:held.number??id}:{ref,name,number:id,department:null});
 }
 return {byRef,departments};
}
/** Name and staff ID of the people on these lines who are not known yet. The services answer only for people on lines this reader may see. Null when they could not be asked. */
export async function withLineNames(people:People,refs:readonly string[],signal?:AbortSignal):Promise<People|null>{
 const missing=[...new Set(refs.map(r=>r.toLowerCase()))].filter(r=>{const p=people.byRef.get(r);return !(p?.name&&p.number)&&!people.nobody?.has(r);});
 if(!missing.length)return people;
 const byRef=new Map(people.byRef),nobody=new Set(people.nobody);
 for(let n=0;n<missing.length;n+=200){
  const part=missing.slice(n,n+200),r=await call<{people?:Row[]}>("POST","activity/people",{body:{refs:part}});
  if(signal?.aborted||!r.ok||!Array.isArray(r.data?.people))return null;
  // Asked once: what the services do not know is not asked again for every page.
  for(const ref of part)nobody.add(ref);
  for(const p of r.data.people){
   const ref=text(p.ref)?.toLowerCase(),held=ref?byRef.get(ref):undefined;if(!ref)continue;
   byRef.set(ref,{ref,name:held?.name??text(p.name),number:text(p.staffId)??held?.number??null,department:held?.department??null});
  }
 }
 return {...people,byRef,nobody};
}
/** What stands in the place of the name: the name; "Staff member" beside a staff ID; plain words when nothing is known. Never a reference. */
export function shownName(people:People|null,ref:string,lang:"en"|"fr"):string{
 const i=lang==="fr"?1:0,key=ref.toLowerCase(),p=people?.byRef.get(key);
 return p?.name??(p?.number?["Staff member","Membre du personnel"]:people?.nobody?.has(key)?["Account without a name","Compte sans nom"]:["Name not available","Nom non disponible"])[i];
}
