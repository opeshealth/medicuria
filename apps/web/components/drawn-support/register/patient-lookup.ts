/**
 * The patient a drawn form of drawing 17 names: a patient reference, or a record number looked up in the hospital registry. Only one exact match
 * counts: never a name guess, never the first of several. A number that matches nobody stays as typed on the record and links no patient.
 */
import {patientNumberSearch} from "../../../lib/registry/patient-number.mjs";
import {findPatients} from "../../../lib/registry/find-patients";
import {str} from "./connect-util";
import type {Connector,Input} from "./types";

const PATIENT_REF=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function patientByNumber(v:unknown):Promise<string|null>{
 const x=str(v).trim();
 if(PATIENT_REF.test(x))return x.toLowerCase();
 if(x.length<2||x.length>80)return null;
 try{
  // The patient number (SPH-0000123, also 123), or the eight characters printed on papers made before the numbers.
  const hits=patientNumberSearch(x)?(await findPatients(x)).patients:/^[0-9a-f]{8}$/i.test(x)?(await findPatients(x)).patients.filter(p=>p.id.startsWith(x.toLowerCase())):[];
  const id=hits.length===1?hits[0].id:"";
  return PATIENT_REF.test(id)?id:null;
 }catch{return null;}
}
/** Set by withPatient before the record is made; it is not a drawn field, so it is never stored as one. */
const KEY="__patient";
export const PATIENT_KEY=KEY;
export const linkedPatient=(input:Input)=>str(input[KEY])||null;
/** A register whose "New" form names a patient in this field: the patient chosen from the list is taken as chosen, a written number is looked up, then
 * the record is made with the link. */
export const withPatient=(conn:Connector,field:string):Connector=>{
 const create=conn.create;
 return create?{...conn,patientField:field,create:async(input,ctx)=>create({...input,[KEY]:await patientByNumber(str(input[KEY])||input[field])??""},ctx)}:conn;
};
