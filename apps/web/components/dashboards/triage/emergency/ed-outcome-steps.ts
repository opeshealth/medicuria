"use client";
/**
 * What the emergency file hands to the next person after an outcome (10-emergency.html, tab "Outcome and handover"):
 *  - an admission: the M04 admission request with the ward asked and the reason, so "Waiting for a bed" on the admissions desk shows it (V1163);
 *  - a death: the doctor's signed death confirmation, marked as sent to the mortuary, which is the mortuary's own list (V518, V1164);
 *  - a second opinion: the revised priority on the triage case itself, so every queue shows it.
 * Nothing is decided here. One command id per intent, kept until the service answers, so a retry after a lost reply makes no duplicate.
 */
import {bff,csrfHeader} from "../../../../lib/clinical-bff";
import {uuidV4} from "../../../../lib/uuid";
import {commandLedger as triageLedger,sendTriageSteps} from "../../../../lib/triage-handoff.mjs";
import {readRecordedAssessment} from "../../../triage/signed-cases";
import type {EncounterRow} from "../../../shared-pickers/pickers";
import {adtCommand,commandLedger,readEncounterSummary,refusedWords} from "../../doctor/drawn/encounter-commands";
import {sendAdmissionDetails} from "../../doctor/drawn/ward-handoffs";

type Tr=(en:string,fr:string)=>string;
const adtIds=commandLedger();
const triageIds=triageLedger(()=>uuidV4());
const deathIds=new Map<string,string>();

/** The wards of the hospital, for the "To" list of an admission; empty when they cannot be read (the ward is then typed). */
export async function readWards():Promise<[string,string][]>{
 const r=await bff<{wards?:{wardId?:unknown;name?:unknown;ward?:unknown}[]}>("beds","GET","occupancy");
 if(!r.ok||!Array.isArray(r.data?.wards))return [];
 return r.data.wards.flatMap(w=>{const name=typeof w.name==="string"?w.name:typeof w.ward==="string"?w.ward:null;return typeof w.wardId==="string"&&name?[[w.wardId,name] as [string,string]]:[];});
}

/** The patient's open visit, newest first; null when there is none, "unread" when it could not be read. */
async function openVisit(patientId:string):Promise<EncounterRow|null|"unread">{
 const r=await bff<{items:EncounterRow[]}>("beds","GET","encounter-worklist-patient/"+patientId);
 if(!r.ok||!Array.isArray(r.data?.items))return "unread";
 return r.data.items.filter(e=>e.stage==="ACTIVE").sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0]??null;
}

const visitIds=new Map<string,string>();
/** Opens a visit for a patient who never had one (admitted straight from the emergency room, brought in dead, or died before the consultation); its id, or null when refused. */
async function startVisit(patientId:string):Promise<string|null>{
 const patient=patientId.toLowerCase();let encounter=visitIds.get(patient);if(!encounter){encounter=uuidV4();visitIds.set(patient,encounter);}
 try{
  const r=await fetch("/api/clinical/longitudinal/"+patient+"/"+encounter+"/provision",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json",...csrfHeader()}});
  const v=r.status===200?await r.json() as {provisioned?:unknown;encounterId?:unknown}:null;
  if(v?.provisioned===true&&v.encounterId===encounter){visitIds.delete(patient);return encounter;}
 }catch{/* said by the caller; the same id is used again */}
 return null;
}

/** Asks the admissions desk for a bed. Null when asked (or already asked), else the sentence that says why not. */
export async function requestWardBed(patientId:string,wardId:string,reason:string,tr:Tr,L:"en"|"fr"):Promise<string|null>{
 const why=reason.replace(/\s+/g," ").trim().slice(0,400);
 const visit=await openVisit(patientId);
 if(visit==="unread")return tr("The visit could not be read, so no bed was requested.","La visite n’a pas pu être lue : aucun lit n’a été demandé.");
 // A patient treated in the emergency room often has no visit yet: it is opened here, so the bed is asked in the same press. The service decides who may.
 const encounterId=visit?visit.encounterId:await startVisit(patientId);
 if(!encounterId)return tr("No open visit yet, so no bed was requested: the doctor opens the consultation, then asks for the admission.","Aucune visite ouverte : aucun lit n’a été demandé. Le médecin ouvre la consultation, puis demande l’hospitalisation.");
 const sum=await readEncounterSummary(patientId,encounterId);
 if(!("revision" in sum))return refusedWords(sum.code,L);
 if(!sum.adt?.admissionRequested){
  const asked=await adtCommand(patientId,encounterId,"encounter.request_admission",{reason:why},adtIds,sum.revision);
  if(!asked.ok)return refusedWords(asked.code,L);
 }
 const details=await sendAdmissionDetails({patientId,encounterId},wardId,why,adtIds);
 return details.ok?null:tr("The bed was requested, but the ward and the reason were not saved with it.","Le lit est demandé, mais le service et le motif n’ont pas été enregistrés.");
}

/** Whether the bed of an admitted patient was certainly never asked for (no visit, or a visit without an admission request). False when it cannot be read: nothing is claimed. */
export async function bedNotAsked(patientId:string):Promise<boolean>{
 const visit=await openVisit(patientId);
 if(visit==="unread")return false;
 if(!visit)return true;
 const sum=await readEncounterSummary(patientId,visit.encounterId);
 return "revision" in sum&&!!sum.adt&&!sum.adt.admissionRequested;
}

/** The doctor's signed death confirmation; the body goes to the mortuary's list. Null when signed, else the sentence that says why not. */
export async function signDeath(patientId:string,v:Record<string,string>,tr:Tr,L:"en"|"fr"):Promise<string|null>{
 if(v.identity!=="1"||v.examined!=="1"||v.life!=="1")return tr("Tick the identity check, your examination and the absence of signs of life.","Cochez la vérification d’identité, votre examen et l’absence de signes de vie.");
 const visit=await openVisit(patientId);
 if(visit==="unread")return tr("The visit could not be read. Try again.","La visite n’a pas pu être lue. Réessayez.");
 const encounterId=visit?visit.encounterId:await startVisit(patientId);
 if(!encounterId)return tr("No open visit, and one could not be opened: open the consultation of this patient first, then sign.","Aucune visite ouverte, et elle n’a pas pu être ouverte : ouvrez d’abord la consultation de ce patient, puis signez.");
 const line=(x?:string)=>(x??"").replace(/\s+/g," ").trim()||null;
 const body={patientId,encounterId:encounterId.toLowerCase(),identityConfirmed:true,examined:true,noSignsOfLife:true,causeDirect:line(v.cause),causeDueTo:line(v.due),causeUnderlying:null,
  manner:v.manner,familyTold:v.family==="1",familyNextSteps:null,witnessName:line(v.witness),sentToMortuary:true,belongingsListed:v.belongings==="1"};
 const key=JSON.stringify(body);let id=deathIds.get(key);if(!id){id=uuidV4();deathIds.set(key,id);}
 const r=await bff("beds","POST","death-confirmations",{body:{commandId:id,...body},idempotencyKey:id});
 if(r.ok||(r.status>=400&&r.status<500&&r.status!==401))deathIds.delete(key);
 return r.ok?null:refusedWords(r.error,L);
}

/**
 * Makes the second opinion the priority of the triage case (CLINICIAN_PRIORITY_REVISED). "same" when it already is; "kept" when the case is past
 * triage or the service refused (the opinion itself is still recorded on the file); "lost" when it was sent and no answer came (the next press repeats the
 * same step); "failed" when it was certainly not changed: the case could not be read, or changed meanwhile.
 */
export async function revisePriority(patientId:string,caseId:string,current:string|null,code:string,reason:string):Promise<"done"|"same"|"kept"|"lost"|"failed">{
 if(current===code)return "same";
 const read=await readRecordedAssessment(patientId,caseId);
 if(read.state!=="ready")return "failed";
 if(!["PRIORITIZED","ASSIGNED"].includes(read.record.stage))return "kept";
 const r=await sendTriageSteps({ledger:triageIds,caseId,revision:read.record.revision,screen:"M03-S04",
  steps:[{action:"CLINICIAN_PRIORITY_REVISED",extra:{text:code,rationale:reason.replace(/\s+/g," ").trim().slice(0,500)}}],
  post:async(text:string)=>{const res=await fetch("/api/clinical/triage/commands/"+patientId+"/"+caseId,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:text,signal:AbortSignal.timeout(20_000)});return {status:res.status,json:()=>res.json()};}});
 return r.kind==="done"?"done":r.kind==="unreachable"?"lost":r.kind==="stale"?"failed":"kept";
}

/**
 * Marks the triage case itself as escalated, so the queues and the doctor's list show an emergency at once and the doctor on duty is alerted.
 * "already": an escalation is open on the case. "closed": the case is handed over, nothing in triage is left to mark. "lost": not confirmed.
 */
export async function raiseCaseEscalation(patientId:string,caseId:string,reason:string):Promise<"done"|"already"|"closed"|"lost">{
 const read=await readRecordedAssessment(patientId,caseId);
 if(read.state!=="ready")return "lost";
 if(["HANDED_OVER","CLOSED"].includes(read.record.stage))return "closed";
 const r=await sendTriageSteps({ledger:triageIds,caseId,revision:read.record.revision,screen:"M03-S03",
  steps:[{action:"ESCALATION_RAISED",extra:{rationale:reason.replace(/\s+/g," ").trim().slice(0,500)}}],
  post:async(text:string)=>{const res=await fetch("/api/clinical/triage/commands/"+patientId+"/"+caseId,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:text,signal:AbortSignal.timeout(20_000)});return {status:res.status,json:()=>res.json()};}});
 return r.kind==="done"?"done":r.kind==="refused"&&r.status===409?"already":"lost";
}
