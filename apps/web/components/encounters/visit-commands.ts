/**
 * The visit's own commands, sent from the consultation without leaving it: the same routes as the admission page (EncounterCommands).
 * The visit's present state is read first, because every command names the revision it was decided on; clinical-core decides and writes the audit record.
 */
import {csrfHeader,uuid} from "../../lib/clinical-bff";

const LIMIT_MS=20000;
export type VisitState={revision:number;stage:string;admissionRequested:boolean;admissionApproved:boolean};
export type VisitAnswer={kind:"done"}|{kind:"refused";status:number}|{kind:"unknown"};
const base=(patient:string,encounter:string)=>"/api/clinical/longitudinal/"+patient.toLowerCase()+"/"+encounter.toLowerCase();

/** The visit as it is now; a number is the status of a refused read, 0 when there was no answer. */
export async function readVisit(patient:string,encounter:string):Promise<VisitState|number>{
 if(!uuid.test(patient)||!uuid.test(encounter))return 400;
 try{
  const r=await fetch(base(patient,encounter)+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(LIMIT_MS)});
  if(r.status!==200)return r.status;
  const d=(await r.json() as {data?:Record<string,unknown>}).data;
  return d&&Number.isSafeInteger(d.revision)&&typeof d.stage==="string"?{revision:d.revision as number,stage:d.stage,admissionRequested:d.admissionRequested===true,admissionApproved:d.admissionApproved===true}:0;
 }catch{return 0;}
}
/** One command at the revision that was read. "unknown": the answer did not arrive, so it is not known whether it was recorded. */
export async function sendVisitCommand(patient:string,encounter:string,route:"encounter-commands"|"adt-commands",command:{commandId:string;expectedRevision:number;operation:string;inputs:Record<string,string>}):Promise<VisitAnswer>{
 try{
  const r=await fetch(base(patient,encounter)+"/"+route,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(command),signal:AbortSignal.timeout(LIMIT_MS)});
  if(r.status===200)return {kind:"done"};
  return r.status>=500?{kind:"unknown"}:{kind:"refused",status:r.status};
 }catch{return {kind:"unknown"};}
}
/**
 * "Consult" was pressed for a patient whose visit is only planned: it is checked in and made active, as the queue's own START does, so the doctor
 * does not press two more buttons. A refusal leaves the visit as it is, and the page then shows those two buttons.
 */
export async function openPlannedVisit(patient:string,encounter:string,newId:()=>string):Promise<boolean>{
 for(const operation of ["encounter.checkin","encounter.activate"]){
  const now=await readVisit(patient,encounter);
  if(typeof now==="number")return false;
  if(now.stage==="ACTIVE")return true;
  if(now.stage!=="PLANNED")return false;
  const sent=await sendVisitCommand(patient,encounter,"encounter-commands",{commandId:newId(),expectedRevision:now.revision,operation,inputs:{}});
  // Checked in already: the second step may still be the one that is missing.
  if(sent.kind!=="done"&&operation==="encounter.activate")return false;
 }
 return true;
}
