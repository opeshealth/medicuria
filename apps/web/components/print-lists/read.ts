/** Reads for the printable lists: a list is printed whole or not at all, so every failed read stops it with the reason in words. */
import {rememberPatientNumbers} from "../../lib/registry/patient-number.mjs";
export type ReadProblem="unauthorized"|"forbidden"|"off"|"offline"|"unavailable";
export class ListReadError extends Error{kind:ReadProblem;constructor(kind:ReadProblem){super(kind);this.kind=kind;}}

/** Reads one address for a list. Offline, refused and failed are thrown as different errors, so a list is never printed empty by mistake. */
export async function readJson<T>(url:string,signal?:AbortSignal):Promise<T>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)throw new ListReadError("offline");
 let r:Response;
 try{r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal});}
 catch(e){if(signal?.aborted)throw e;throw new ListReadError("unavailable");}
 if(r.status===401)throw new ListReadError("unauthorized");
 if(r.status===403)throw new ListReadError("forbidden");
 if(r.status===404)throw new ListReadError("off");
 if(!r.ok)throw new ListReadError("unavailable");
 try{const body=await r.json() as T;rememberPatientNumbers(body);return body;}catch{throw new ListReadError("unavailable");}
}
/** A part that only adds a column (prices, names): null when it is refused or not there, so the column is left out and a note says so. */
export async function readExtra<T>(url:string,signal?:AbortSignal):Promise<T|null>{
 try{return await readJson<T>(url,signal);}catch(e){if(signal?.aborted)throw e;return null;}
}
/** Every page of a list. next gives the address after this page, or null at the end. Stops with an error rather than print a part as if it were all. */
export async function readAll<P,R>(first:string,rows:(p:P)=>R[],next:(p:P,read:number)=>string|null,signal?:AbortSignal,most=400):Promise<R[]>{
 const all:R[]=[];let url:string|null=first;
 for(let i=0;url;i++){
  if(i>=most)throw new ListReadError("unavailable");
  const p:P=await readJson<P>(url,signal);all.push(...rows(p));url=next(p,all.length);
 }
 return all;
}
export const DASH="–";
