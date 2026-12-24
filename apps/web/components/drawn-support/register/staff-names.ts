/** Who did a step, by name: the registered staff names shared by the drawn registers. */
import {bff} from "../../../lib/clinical-bff";
import {mayRead} from "../../../lib/app-shell/viewer-access";

/** Registered staff names by id. An empty map when the list cannot be read: the caller then shows the short staff reference. */
export async function staffNames():Promise<Map<string,string>>{
 if(!mayRead("staffNames"))return new Map();
 const r=await bff<{practitioners?:{practitionerId:string;displayName:string}[]}>("diagnoses","GET","practitioners/all");
 return new Map(r.ok&&Array.isArray(r.data?.practitioners)?r.data.practitioners.filter(p=>typeof p?.practitionerId==="string"&&typeof p.displayName==="string").map(p=>[p.practitionerId.toLowerCase(),p.displayName]):[]);
}
export const nameOf=(names:Map<string,string>,id:string|null|undefined)=>id?names.get(id.toLowerCase())??id.slice(0,8).toUpperCase():"";
