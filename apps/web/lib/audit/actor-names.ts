/**
 * Names for the lines of an audit list. Name and job come from the names of the staff, which every signed-in member of staff may read. The staff ID, and
 * the name of an account without a staff file, come from the audit service, which answers only for people on lines this reader may see; a reader
 * it refuses keeps the name and the job.
 */
import {readStaffNames,type StaffNameEntry} from "../hr/staff-names.ts";
import {withLineNames,type People} from "./people.ts";
import type {ActorName} from "./actor-line.ts";

type Named=()=>Promise<StaffNameEntry[]>;
type Asked=(people:People,refs:readonly string[],signal?:AbortSignal)=>Promise<People|null>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function readActorNames(refs:readonly unknown[],signal?:AbortSignal,named:Named=readStaffNames,asked:Asked=withLineNames):Promise<Map<string,ActorName>>{
 const out=new Map<string,ActorName>(),people:People={byRef:new Map(),departments:new Map()};
 for(const e of await named().catch(()=>[] as StaffNameEntry[])){
  const ref=e.userRef.toLowerCase();
  out.set(ref,{name:e.displayName,job:e.role.trim()||null,number:null});
  people.byRef.set(ref,{ref,name:e.displayName,number:null,department:null});
 }
 const wanted=[...new Set(refs.flatMap(r=>typeof r==="string"&&UUID.test(r)?[r.toLowerCase()]:[]))];
 const more=wanted.length?await asked(people,wanted,signal).catch(()=>null):null;
 if(more)for(const ref of wanted){
  const p=more.byRef.get(ref),held=out.get(ref);
  if(p&&(p.name||p.number))out.set(ref,{name:held?.name??p.name,job:held?.job??null,number:p.number});
 }
 return out;
}
