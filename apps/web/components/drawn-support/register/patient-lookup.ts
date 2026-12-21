/**
 * The patient a drawn form of drawing 17 names: a patient reference, or a record number looked up in the hospital registry. Only one exact match
 * counts: never a name guess, never the first of several. A number that matches nobody stays as typed on the record and links no patient.
 */
import {csrfHeader} from "../../../lib/clinical-bff";
import {uuidV4} from "../../../lib/uuid";
import {asRows,str} from "./connect-util";
import type {Connector,Input} from "./types";

const PATIENT_REF=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function patientByNumber(v:unknown):Promise<string|null>{
 const x=str(v).trim();
 if(PATIENT_REF.test(x))return x.toLowerCase();
 if(x.length<2||x.length>80)return null;
 try{
  const res=await fetch("/api/registry/proxy/search",{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":uuidV4(),...csrfHeader()},body:JSON.stringify({query:x,limit:10})});
  if(!res.ok)return null;
  const want=x.toUpperCase();
  const hits=(asRows(await res.json())??[]).filter(r=>[r.mrn,r.recordNumber].some(n=>typeof n==="string"&&n.trim().toUpperCase()===want));
  const id=hits.length===1?str(hits[0].patientId??hits[0].id).toLowerCase():"";
  return PATIENT_REF.test(id)?id:null;
 }catch{return null;}
}
/** Set by withPatient before the record is made; it is not a drawn field, so it is never stored as one. */
const KEY="__patient";
export const linkedPatient=(input:Input)=>str(input[KEY])||null;
/** A register whose "New" form names a patient in this field: the patient is found first, then the record is made with the link. */
export const withPatient=(conn:Connector,field:string):Connector=>{
 const create=conn.create;
 return create?{...conn,create:async(input,ctx)=>create({...input,[KEY]:await patientByNumber(input[field])??""},ctx)}:conn;
};
