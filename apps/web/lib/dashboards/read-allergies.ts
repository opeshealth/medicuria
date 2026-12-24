/**
 * Reads the allergies of all patients of a ward for the nurse's bed board and the ward round.
 * Safety rule: allergies are read anew each time and a failed read says so. It is never shown as "no allergies".
 */
import {allergiesOf,allergiesUrl,allergyUrl,parserFor,readPhase,type Allergy,type Read} from "./nurse.mjs";
const ONE_BY_ONE=4;
type Get=(url:string,signal:AbortSignal)=>Promise<{status:number;body:unknown}>;
const plainGet:Get=async(url,signal)=>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {status:0,body:null};
 try{const r=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});return {status:r.status,body:await r.json().catch(()=>null)};}
 catch{return {status:0,body:null};}
};
/**
 * The allergies of one ward's patients: one read for all of them, always asked anew (safety data is never kept). Only a service that does not
 * know that read yet is asked patient by patient. found is told each answer; one that could not be read says so, never "no allergies".
 */
export async function readAllergies(patients:readonly string[],found:(m:Map<string,Read<Allergy>>)=>void,signal:AbortSignal,get:Get=plainGet){
 const url=allergiesUrl(patients);if(!url)return;
 const r=await get(url,signal);if(signal.aborted)return;
 const read=allergiesOf(r.status,r.body);
 if(read){found(new Map(patients.map(p=>[p,read.get(p.toLowerCase())??{phase:"unavailable"}])));return;}
 if(r.status!==404&&r.status!==400){const phase=r.status===200?"unavailable" as const:readPhase(r.status,r.body).phase;found(new Map(patients.map(p=>[p,{phase}])));return;}
 const queue=[...patients];
 await Promise.all(Array.from({length:Math.min(ONE_BY_ONE,queue.length)},async()=>{for(let p=queue.shift();p;p=queue.shift()){
  const a=await get(allergyUrl(p)!,signal);if(signal.aborted)return;
  found(new Map([[p,readPhase(a.status,a.body,parserFor("allergy")) as Read<Allergy>]]));
 }}));
}
