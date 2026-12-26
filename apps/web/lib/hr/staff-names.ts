// Who did something, by name: account reference, name and job title. The HR service answers it to every signed-in member of staff
// (GET /staff-names); nothing else of the staff file is in the answer.
import {cachedGetJson} from "../request-cache.mjs";

export type StaffNameEntry={userRef:string;displayName:string;role:string};
type Read=(path:string,options:object)=>Promise<{status:number;body:unknown}>;

/** The names, or an empty list when they cannot be read (the screen then keeps its own words). Panels that ask within a minute share one request. */
export async function readStaffNames(get:Read=cachedGetJson as Read):Promise<StaffNameEntry[]>{
 const r=await get("/api/hr/proxy/staff-names",{ttlMs:60_000}).catch(()=>null);
 const items=r?.status===200?(r.body as {items?:unknown}|null)?.items:null;
 return Array.isArray(items)?(items as (Partial<StaffNameEntry>|null)[]).flatMap(e=>typeof e?.userRef==="string"&&e.userRef&&typeof e.displayName==="string"&&e.displayName.trim()
  ?[{userRef:e.userRef,displayName:e.displayName.trim(),role:e.role??""}]:[]):[];
}
