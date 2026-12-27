/** Who did a step, by name: the registered staff names shared by the drawn registers. */
import {bff} from "../../../lib/clinical-bff";
import {mayRead} from "../../../lib/app-shell/viewer-access";
import {readStaffNames} from "../../../lib/hr/staff-names";

type Named={id:string;name:string};
/** The clinical register: doctors, nurses and the other registered practitioners only. */
async function practitioners():Promise<Named[]>{
 if(!mayRead("staffNames"))return [];
 const r=await bff<{practitioners?:{practitionerId:string;displayName:string}[]}>("diagnoses","GET","practitioners/all");
 return r.ok&&Array.isArray(r.data?.practitioners)?r.data.practitioners.map(p=>({id:p?.practitionerId,name:p?.displayName})):[];
}
/** The names of the staff, which every member of staff may read (the HR service decides): the list also names those who are in no clinical register,
 * such as the mortuary attendant or the driver. A failed read leaves the other source. */
async function directory():Promise<Named[]>{
 return (await readStaffNames()).map(e=>({id:e.userRef,name:e.displayName}));
}
/** Staff names by id. An empty map when no list can be read: the caller then shows the short staff reference. The clinical register has the last word. */
export async function staffNames():Promise<Map<string,string>>{
 const lists=await Promise.all([directory(),practitioners()]);
 return new Map(lists.flat().filter(p=>typeof p.id==="string"&&!!p.id&&typeof p.name==="string"&&!!p.name.trim()).map(p=>[p.id.toLowerCase(),p.name.trim()]));
}
export const nameOf=(names:Map<string,string>,id:string|null|undefined)=>id?names.get(id.toLowerCase())??id.slice(0,8).toUpperCase():"";
/** The person in a line of a history: the name, or plain words when it cannot be read; never a code. */
export const personOf=(names:Map<string,string>,id:string|null|undefined):string|{en:string;fr:string}=>id?names.get(id.toLowerCase())??{en:"Name not shown",fr:"Nom non affiché"}:"";
