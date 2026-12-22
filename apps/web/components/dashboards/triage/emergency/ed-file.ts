"use client";
/**
 * Read-through for the drawn emergency patient file (10-emergency.html casePage): what is saved on the triage case (complaint and every
 * reading, corrected ones included) through GET /api/clinical/triage/{patientId}/{caseId}/assessment (contract readTriageAssessment), and the
 * patient's allergy record (M07) through GET /api/allergies/proxy/summary/{patientId}. Read only; the services decide who may read. A refusal is
 * "denied", any other failure "unavailable", never an empty list.
 */
import {useEffect,useState} from "react";
import {mayRead} from "../../../../lib/app-shell/viewer-access";
import {allergyUrl,parseAllergies,type AllergySummary} from "../../../../lib/consultation/patient-summary.mjs";

export type EdReading={id:string;code:string;value:string;unit:string;takenAt:string;replacedBy:string|null};
export type EdAssessment={stage:string;signed:boolean;arrivalReason:string|null;narrative:string|null;observations:EdReading[]};
export type FileRead<T>=T|"denied"|"unavailable"|undefined;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The web also answers 404 when the job has no right to a read: a refusal, not a service that failed.
const failed=(s:number)=>s===401||s===403||s===404?"denied" as const:"unavailable" as const;

async function getJson(url:string):Promise<{status:number;body:unknown}>{
 try{const r=await fetch(url,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error"});
  let body:unknown=null;try{body=await r.json();}catch{body=null;}return {status:r.status,body};}
 catch{return {status:0,body:null};}
}

export function parseAssessment(b:unknown):EdAssessment|null{
 if(!b||typeof b!=="object"||Array.isArray(b))return null;
 const x=b as Record<string,unknown>;
 if(typeof x.stage!=="string"||typeof x.signed!=="boolean"||!Array.isArray(x.observations))return null;
 const obs:EdReading[]=[];
 for(const o of x.observations){
  if(!o||typeof o!=="object")return null;
  const r=o as Record<string,unknown>;
  if(typeof r.id!=="string"||typeof r.code!=="string"||typeof r.value!=="string"||typeof r.takenAt!=="string")return null;
  obs.push({id:r.id,code:r.code,value:r.value,unit:typeof r.unit==="string"?r.unit:"",takenAt:r.takenAt,replacedBy:typeof r.replacedBy==="string"?r.replacedBy:null});
 }
 return {stage:x.stage,signed:x.signed,arrivalReason:typeof x.arrivalReason==="string"?x.arrivalReason:null,narrative:typeof x.narrative==="string"?x.narrative:null,observations:obs};
}

/** Current readings only (a corrected reading is replaced), grouped by the time they were taken, newest first. */
export function readingGroups(a:EdAssessment):{takenAt:string;items:EdReading[]}[]{
 const m=new Map<string,EdReading[]>();
 for(const o of a.observations)if(!o.replacedBy)m.set(o.takenAt,[...(m.get(o.takenAt)??[]),o]);
 return [...m.entries()].sort((x,y)=>y[0].localeCompare(x[0])).map(([takenAt,items])=>({takenAt,items}));
}

export function useEdAssessment(patientId:string|null,caseId:string|null,refresh=0):FileRead<EdAssessment>{
 const [v,setV]=useState<FileRead<EdAssessment>>(undefined);
 useEffect(()=>{
  if(!patientId||!caseId||!UUID.test(patientId)||!UUID.test(caseId)){setV(undefined);return;}
  let live=true;
  void getJson("/api/clinical/triage/"+patientId.toLowerCase()+"/"+caseId.toLowerCase()+"/assessment").then(r=>{
   if(!live)return;
   if(r.status===404){setV({stage:"",signed:false,arrivalReason:null,narrative:null,observations:[]});return;}
   if(r.status!==200){setV(failed(r.status));return;}
   setV(parseAssessment(r.body)??"unavailable");});
  return()=>{live=false;};
 },[patientId,caseId,refresh]);
 return v;
}

export function useEdAllergies(patientId:string|null):FileRead<AllergySummary>{
 const [v,setV]=useState<FileRead<AllergySummary>>(undefined);
 useEffect(()=>{
  const url=allergyUrl(patientId);if(!url){setV(undefined);return;}
  if(!mayRead("allergies")){setV("denied");return;}
  let live=true;
  void getJson(url).then(r=>{if(!live)return;setV(r.status===200?parseAllergies(r.body)??"unavailable":failed(r.status));});
  return()=>{live=false;};
 },[patientId]);
 return v;
}

/** The words for the allergy line of the file, the wristband and the record. */
export function allergyText(a:FileRead<AllergySummary>,fr:boolean):string{
 // Printed on the wristband: every gap is said in full, never as a dash or dots.
 if(a===undefined)return fr?"Pas encore lues":"Not read yet";
 if(a==="denied")return fr?"Votre poste ne lit pas les allergies : interroger le patient":"Your job does not read allergies: ask the patient";
 if(a==="unavailable")return fr?"Non lisibles":"Could not be read";
 if(a.state==="NO_KNOWN_ALLERGIES")return fr?"Aucune allergie connue":"No known allergies";
 if(a.state==="UNKNOWN")return fr?"Évaluation incomplète":"Assessment not complete";
 if(a.state==="NOT_ASSESSED")return fr?"Aucune information sur les allergies : interroger le patient":"No allergy information recorded: ask the patient";
 return a.items.map(i=>i.substance+(i.criticality==="high"?(fr?" (grave)":" (severe)"):"")).join(", ")||(fr?"Allergies enregistrées":"Allergies recorded");
}
