"use client";
/**
 * Nurse incident reports, coded to the incidents service contract:
 *   POST /api/incidents/proxy/reports  {encounterId?, category, severity, description, immediateAction?, place?, occurredAt?, witness?, hideReporter?, commandId}
 *   GET  /api/incidents/proxy/reports?scope=mine|unit|assigned   (the drawn open/closed tabs filter the unit list by status here)
 * The browser never sends scope (tenant/facility/actor come from the session); a failed read is
 * reported as failed, never as an empty list. Categories and severities are the drawn sets
 * (3-nurse.html "<INC>"); the hospital can rename them through its incident settings, the codes stay.
 */
import {LOST_CODE,answerCode,sameCommand} from "../answer-lost.ts";
import {answerLostText} from "../clinical/server-message.ts";
export type IncidentCategory="MEDICATION_ERROR"|"PATIENT_FALL"|"WRONG_PATIENT_OR_RECORD"|"NEEDLESTICK_INJURY"|"EQUIPMENT_FAILURE"|"MISSED_OR_DELAYED_CARE"|"VIOLENCE_OR_ABUSE"|"NEAR_MISS"|"PRIVACY_BREACH"|"OTHER";
export type IncidentSeverity="NO_HARM"|"MINOR"|"MODERATE"|"SEVERE"|"DEATH";
export type IncidentScope="open"|"mine"|"closed";
export type IncidentRow={id:string;/** The hospital's own report number (V1158); null from an older server. */number:number|null;category:string;severity:string;description:string;encounterId:string|null;status:string;createdAt:string|null;patientId:string|null;
 immediateAction:string|null;place:string|null;occurredAt:string|null;witness:string|null;whyItHappened:string|null;hideReporter:boolean;reportedById:string|null;reportedByMe:boolean;reviewDueAt:string|null;immediateAlert:boolean}&IncidentDetails;
/** The number people say and print: "IN-12", the same in English and French. A report without one shows a dash, never part of its id. */
export const incidentNo=(r:Pick<IncidentRow,"number">):string=>r.number===null?"—":"IN-"+r.number;
/** The rest of the drawn report (V920), every part optional. */
export const INCIDENT_DETAIL_KEYS=["affectedPerson","sequenceOfEvents","injuryAfter","vitalsAfter","examinedBy","whoWasTold","contributingFactors","prevention"] as const;
export type IncidentDetailKey=typeof INCIDENT_DETAIL_KEYS[number];
export type IncidentDetails={[K in IncidentDetailKey]:string|null};
const DETAIL_MAX:Record<IncidentDetailKey,number>={affectedPerson:200,sequenceOfEvents:2000,injuryAfter:1000,vitalsAfter:500,examinedBy:200,whoWasTold:300,contributingFactors:1000,prevention:1000};
/** Refusals that carry their own words. doctor_incident_reporting_off: the hospital switched off m10.doctor.mayReportIncidents
 *  (owner decision 2026-12-21), so a doctor may not report incidents or read their own reports until an administrator turns it on. */
export const INCIDENT_REFUSALS:Readonly<Record<string,{en:string;fr:string}>>={
 doctor_incident_reporting_off:{en:"This hospital has switched off incident reporting by doctors. Ask an administrator, or tell the ward manager.",fr:"Cet hôpital a désactivé le signalement d’incidents par les médecins. Demandez à un administrateur, ou informez le chef de service."},
};
/** The words for a refusal code, or null when the code has no words of its own. */
export function incidentRefusal(code:string|undefined,lang:"en"|"fr"):string|null{if(code&&LOST_CODE.test(code))return answerLostText(lang);const w=code?INCIDENT_REFUSALS[code]:undefined;return w?w[lang]:null;}
export type IncidentResult={ok:true;data:Record<string,unknown>;status:number}|{ok:false;error:string;status:number};

export const INCIDENT_CATEGORIES:ReadonlyArray<{code:IncidentCategory;en:string;fr:string}>=[
 {code:"MEDICATION_ERROR",en:"Medication error",fr:"Erreur de médicament"},
 {code:"PATIENT_FALL",en:"Patient fall",fr:"Chute d’un patient"},
 {code:"WRONG_PATIENT_OR_RECORD",en:"Wrong patient or record",fr:"Mauvais patient ou dossier"},
 {code:"NEEDLESTICK_INJURY",en:"Needlestick injury",fr:"Blessure par piqûre d’aiguille"},
 {code:"EQUIPMENT_FAILURE",en:"Equipment failure",fr:"Panne de matériel"},
 {code:"MISSED_OR_DELAYED_CARE",en:"Missed or delayed care",fr:"Soin manqué ou retardé"},
 {code:"VIOLENCE_OR_ABUSE",en:"Violence or abuse",fr:"Violence ou mauvais traitements"},
 {code:"NEAR_MISS",en:"Near miss",fr:"Presque-accident"},
 // Privacy breach: its own category on the server (reception incidents), no longer OTHER with a prefix.
 {code:"PRIVACY_BREACH",en:"Privacy breach",fr:"Atteinte à la confidentialité"},
 {code:"OTHER",en:"Other",fr:"Autre"},
];
export const INCIDENT_SEVERITIES:ReadonlyArray<{code:IncidentSeverity;en:string;fr:string}>=[
 {code:"NO_HARM",en:"No harm",fr:"Sans dommage"},
 {code:"MINOR",en:"Minor",fr:"Léger"},
 {code:"MODERATE",en:"Moderate",fr:"Modéré"},
 {code:"SEVERE",en:"Severe",fr:"Grave"},
 {code:"DEATH",en:"Death",fr:"Décès"},
];
export const isIncidentCategory=(v:string):v is IncidentCategory=>INCIDENT_CATEGORIES.some(c=>c.code===v);
export const isIncidentSeverity=(v:string):v is IncidentSeverity=>INCIDENT_SEVERITIES.some(c=>c.code===v);

/** The longest description the service accepts. A form uses it as its limit, so nothing typed is lost on the way. */
export const INCIDENT_DESCRIPTION_MAX=1000;
/** The create payload, or the first problem as a field name. Pure, so the screen and its test share it. */
export function incidentBody(input:{encounterId?:string|null;category:string;severity:string;description:string;immediateAction?:string|null;place?:string|null;occurredAt?:string|null;witness?:string|null;whyItHappened?:string|null;hideReporter?:boolean;details?:Partial<Record<IncidentDetailKey,string|null>>},commandId:string,
 /** Shortest description this screen accepts. The service itself takes any text of 1 character or more; the drawn reception form does too. */
 minDescription=10):
 {ok:true;body:Record<string,unknown>}|{ok:false;field:"category"|"severity"|"description"} {
 if(!isIncidentCategory(input.category))return {ok:false,field:"category"};
 if(!isIncidentSeverity(input.severity))return {ok:false,field:"severity"};
 // the service refuses control characters, so a multi-line text is sent as one line
 const line=(v:string|null|undefined,max:number)=>typeof v==="string"&&v.trim()?v.replace(/\s*[\r\n]+\s*/g,"; ").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,max):undefined;
 // The description is never cut without a word: a line break becomes "; ", or one space where that would make a full text too long; what is still
 // too long is refused, so the person can shorten it.
 const spelled=line(input.description,Infinity)??"";
 const description=spelled.length>INCIDENT_DESCRIPTION_MAX?line(input.description.replace(/\s*[\r\n]+\s*/g," "),Infinity)??"":spelled;
 if(description.length<minDescription||description.length>INCIDENT_DESCRIPTION_MAX)return {ok:false,field:"description"};
 return {ok:true,body:{commandId,...(input.encounterId?{encounterId:input.encounterId.toLowerCase()}:{}),category:input.category,severity:input.severity,description,
  ...(line(input.immediateAction,1000)?{immediateAction:line(input.immediateAction,1000)}:{}),
  ...(line(input.place,120)?{place:line(input.place,120)}:{}),
  ...(input.occurredAt&&Number.isFinite(Date.parse(input.occurredAt))?{occurredAt:input.occurredAt}:{}),
  ...(line(input.witness,200)?{witness:line(input.witness,200)}:{}),
   ...(line(input.whyItHappened,1000)?{whyItHappened:line(input.whyItHappened,1000)}:{}),
  ...Object.fromEntries(INCIDENT_DETAIL_KEYS.map(k=>[k,line(input.details?.[k],DETAIL_MAX[k])]).filter(([,v])=>v)),
  ...(input.hideReporter?{hideReporter:true}:{})}};
}

function csrf(){
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
export async function incidentsCall(method:"GET"|"POST",route:string,body?:unknown,query?:string):Promise<IncidentResult>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["x-synq-ops-csrf"]=csrf();}
 // A report whose answer was lost may be saved: it comes back as incidents_answer_lost, and the same press again is the same report (lib/answer-lost.ts).
 const sent=method==="POST"?sameCommand("incidents",method,route,body??{},""):null;
 const refused=(status:number,said:string)=>{const error=answerCode("incidents",method,route,said);sent?.settle(error);return {ok:false as const,error,status};};
 try{
  const res=await fetch("/api/incidents/proxy/"+route+(query?"?"+query:""),{method,headers,cache:"no-store",credentials:"same-origin",body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return refused(503,"invalid_response");}
  const o=(value&&typeof value==="object"?value:{}) as Record<string,unknown>;
  if(res.ok)sent?.settle(null);
  if(res.ok)return {ok:true,data:o,status:res.status};
  return refused(res.status,typeof o.code==="string"?o.code:typeof o.error==="string"?o.error:"request_failed");
 }catch{return refused(0,"incidents_unavailable");}
}
export async function listIncidents(scope:IncidentScope|"assigned"):Promise<{rows:IncidentRow[]|null;failed:boolean;/** HTTP status of a refused or failed read. */status?:number;/** refusal code of a failed read */error?:string}>{
 // The service scope is mine|unit; the drawn open/closed tabs filter the unit list by status here.
 // "assigned" is the list of incidents given to the signed-in person to follow up, whoever reported them.
 const svcScope=scope==="mine"?"mine":scope==="assigned"?"assigned":"unit";
 const r=await incidentsCall("GET","reports",undefined,"scope="+svcScope+"&limit=100");
 if(!r.ok)return {rows:null,failed:true,status:r.status,error:r.error};
 const items=Array.isArray(r.data.incidents)?r.data.incidents:null;
 if(!items)return {rows:null,failed:true};
 const str=(v:unknown)=>typeof v==="string"?v:"";
 const mapped=items.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object").map(x=>({
  id:str(x.incidentId),number:typeof x.number==="number"&&Number.isInteger(x.number)&&x.number>0?x.number:null,category:str(x.category),severity:str(x.severity),description:str(x.description),
  encounterId:typeof x.encounterId==="string"?x.encounterId:null,status:str(x.status),createdAt:typeof x.reportedAt==="string"?x.reportedAt:null,
  patientId:typeof x.patientId==="string"?x.patientId:null,
   immediateAction:typeof x.immediateAction==="string"?x.immediateAction:null,whyItHappened:typeof x.whyItHappened==="string"?x.whyItHappened:null,place:typeof x.place==="string"?x.place:null,
   occurredAt:typeof x.occurredAt==="string"?x.occurredAt:null,witness:typeof x.witness==="string"?x.witness:null,
   hideReporter:x.hideReporter===true,reportedById:typeof x.reportedById==="string"?x.reportedById:null,reportedByMe:x.reportedByMe===true,
   reviewDueAt:typeof x.reviewDueAt==="string"?x.reviewDueAt:null,immediateAlert:x.immediateAlert===true,
   ...Object.fromEntries(INCIDENT_DETAIL_KEYS.map(k=>[k,typeof x[k]==="string"?x[k] as string:null])) as IncidentDetails})).filter(x=>x.id);
 // An incident given to somebody (ASSIGNED) is still open: only CLOSED ends it.
 const rows=scope==="open"?mapped.filter(x=>x.status!=="CLOSED"):scope==="closed"?mapped.filter(x=>x.status==="CLOSED"):mapped;
 return {rows,failed:false};
}
