import {createHash} from "node:crypto";
import {serviceBearer} from "../service-token";

/**
 * What the top bar and the welcome cards say about the signed-in person, read on the server so the first picture already has it and nothing in the
 * bar is replaced afterwards: the name, position and department of their own staff record (the read of "My profile"), and whether the hospital's
 * server runs on its premises ("Server: Online (Local)", setting m01.facility.installationType). Words for display only; it grants nothing.
 */
export type ShellPerson={
 /** All three are null when the account has no staff record; the bar then keeps the account's own name. */
 name:string|null;title:string|null;department:string|null;
 /** The French name the hospital gave the department; absent when it gave none. */
 departmentFr?:string;
 /** null: the setting could not be read, so the bar says only "Online". */
 onPremises:boolean|null;
};

// Software timing, not hospital choices: how long a page may wait for the record, and how long an answer serves the next pages of the same sign-in.
const WAIT_MS=1500,KEEP_MS=60_000,KEEP_LAST_MS=3_600_000,KEEP_MAX=500;
const kept=new Map<string,{until:number;person:ShellPerson}>();
const text=(value:unknown)=>typeof value==="string"&&value.trim()?value.trim():null;

/** One GET on a service's own https origin with this person's service token; null when it is refused, late or not JSON. */
async function read(sessionToken:string,service:"hr"|"clinical",originEnv:string|undefined,path:string,signal:AbortSignal):Promise<unknown>{
 if(!originEnv)return null;
 try{
  const origin=new URL(originEnv);
  if(origin.protocol!=="https:"||origin.username||origin.password)return null;
  const bearer=await serviceBearer(sessionToken,service);
  if(!bearer.ok)return null;
  const res=await fetch(new URL(path,origin.origin),{headers:{Accept:"application/json",Authorization:"Bearer "+bearer.token},cache:"no-store",redirect:"error",signal});
  return res.ok?await res.json():null;
 }catch{return null;}
}

/** The staff record's words, or null when the answer is not a profile (the browser then reads it itself). */
export function personOf(profile:unknown):Omit<ShellPerson,"onPremises">|null{
 if(!profile||typeof profile!=="object")return null;
 const {linked,employment}=profile as {linked?:unknown;employment?:Record<string,unknown>|null};
 if(typeof linked!=="boolean")return null;
 if(!linked||!employment)return {name:null,title:null,department:null};
 const departmentFr=text(employment.departmentNameFr);
 return {name:[text(employment.givenName),text(employment.familyName)].filter(Boolean).join(" ")||null,title:text(employment.positionTitle),department:text(employment.departmentName),...(departmentFr?{departmentFr}:{})};
}
/** true or false from the reception settings answer, null when it does not say. */
export function onPremisesOf(body:unknown):boolean|null{
 const list=(body as {settings?:unknown}|null)?.settings;
 const value=Array.isArray(list)?list.find(x=>x?.key==="m01.facility.installationType")?.value:undefined;
 return typeof value==="string"?value==="ON_PREMISES":null;
}

export async function readShellPerson(sessionToken:string):Promise<ShellPerson|null>{
 // Kept under a hash: the token itself is never a key.
 const key=createHash("sha256").update(sessionToken).digest("hex"),now=Date.now(),hit=kept.get(key);
 if(hit&&hit.until>now)return hit.person;
 const signal=AbortSignal.timeout(WAIT_MS),late=new Promise<null>(resolve=>setTimeout(()=>resolve(null),WAIT_MS));
 const [profile,settings]=await Promise.all([
  Promise.race([read(sessionToken,"hr",process.env.MEDICURIA_HR_API_ORIGIN,"/api/v1/hr/me/profile",signal),late]),
  Promise.race([read(sessionToken,"clinical",process.env.MEDICURIA_CLINICAL_API_ORIGIN,"/api/v1/clinical/patients/reception-settings",signal),late]),
 ]);
 const words=personOf(profile);
 // Late or refused this time: the last answer of the same sign-in stays, so the bar does not fall back to the account's name between two pages.
 if(!words)return hit?.person??null;
 const person:ShellPerson={...words,onPremises:onPremisesOf(settings)??hit?.person.onPremises??null};
 for(const [k,v] of kept)if(kept.size>=KEEP_MAX||v.until+KEEP_LAST_MS<=now)kept.delete(k);
 // An answer without the hospital's setting is asked again on the next page.
 kept.set(key,{until:person.onPremises===null?now:now+KEEP_MS,person});
 return person;
}
