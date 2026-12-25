/** Who did a step, by name: the registered staff names shared by the drawn registers. */
import {bff} from "../../../lib/clinical-bff";
import {mayRead} from "../../../lib/app-shell/viewer-access";
import {cachedGetJson} from "../../../lib/request-cache.mjs";

type Named={id:string;name:string};
/** The clinical register: doctors, nurses and the other registered practitioners only. */
async function practitioners():Promise<Named[]>{
 if(!mayRead("staffNames"))return [];
 const r=await bff<{practitioners?:{practitionerId:string;displayName:string}[]}>("diagnoses","GET","practitioners/all");
 return r.ok&&Array.isArray(r.data?.practitioners)?r.data.practitioners.map(p=>({id:p?.practitionerId,name:p?.displayName})):[];
}
/** The hospital's staff directory, which every member of staff may read (the HR service decides): it also names those who are in no clinical register,
 * such as the mortuary attendant or the driver. A failed read leaves the other source. */
async function directory():Promise<Named[]>{
 const r=await cachedGetJson("/api/hr/proxy/staff-directory",{ttlMs:0,sameMoment:true}).catch(()=>null);
 const items=r?.status===200?(r.body as {items?:unknown}|null)?.items:null;
 return Array.isArray(items)?items.map((e:{userRef?:string;displayName?:string}|null)=>({id:e?.userRef??"",name:e?.displayName??""})):[];
}
/** Staff names by id. An empty map when no list can be read: the caller then shows the short staff reference. The clinical register has the last word. */
export async function staffNames():Promise<Map<string,string>>{
 const lists=await Promise.all([directory(),practitioners()]);
 return new Map(lists.flat().filter(p=>typeof p.id==="string"&&!!p.id&&typeof p.name==="string"&&!!p.name.trim()).map(p=>[p.id.toLowerCase(),p.name.trim()]));
}
export const nameOf=(names:Map<string,string>,id:string|null|undefined)=>id?names.get(id.toLowerCase())??id.slice(0,8).toUpperCase():"";
