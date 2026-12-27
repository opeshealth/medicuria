"use client";
/**
 * What the doctor's Orders and Results pages share (2-doctor.html): the hospital's settings of both pages (clinical-core V1173), the doctor's own
 * reviewed results (V1172), the drawn steps of each kind of order, and the internal message to a department (M37 compose, never to a patient).
 * The settings and reviews go through the beds proxy; until they can be read the drawing's own defaults apply. Nothing here decides access.
 */
import {csrfHeader} from "../../../lib/clinical-bff";
import {intentIds} from "../../../lib/uuid";
import {useJsonRead} from "./DrawnMore";

export type Lang="en"|"fr";
export type Kind="rx"|"lab"|"img"|"blood";
export type ReviewAction={code:string;en:string;fr:string};
export type Desk={orderButtons:"OTHER_SCREENS"|"PAGE_HEAD";resultLists:"OTHER_SCREENS"|"TABS";reviewActions:ReviewAction[];roles:Record<Kind,string>;/** The hospital's settings could not be read: the page works with the usual ones and says so. */unread?:boolean};
/** The drawing's own choices, the same as the service's install defaults (DoctorDeskSettings.DEFAULTS). */
export const DESK_DEFAULTS:Desk={orderButtons:"OTHER_SCREENS",resultLists:"OTHER_SCREENS",reviewActions:[
 {code:"PATIENT_INFORMED",en:"Patient informed",fr:"Patient informé"},{code:"TREATMENT_STARTED",en:"Treatment started",fr:"Traitement commencé"},
 {code:"PATIENT_ADMITTED",en:"Patient admitted",fr:"Patient hospitalisé"},{code:"REPEAT_ORDERED",en:"Repeat test ordered",fr:"Nouveau test demandé"},
 {code:"HANDED_OVER",en:"Handed to another doctor",fr:"Confié à un autre médecin"}],roles:{lab:"LABORATORY",img:"IMAGING",rx:"PHARMACY",blood:"BLOOD_BANK"}};
export const DESK_URL="/api/beds/proxy/doctor-desk-settings",REVIEWS_URL="/api/beds/proxy/result-reviews";
export const text=(v:unknown):string|null=>typeof v==="string"&&v.trim()?v.trim():null;
export const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k:string)=>String(v[k]??""));

export function parseDesk(body:unknown):Desk|null{
 const b=body as Record<string,unknown>|null;
 if(!b||typeof b!=="object"||!Array.isArray(b.reviewActions))return null;
 const actions=(b.reviewActions as Record<string,unknown>[]).flatMap(a=>text(a?.code)&&text(a?.en)&&text(a?.fr)?[{code:String(a.code),en:String(a.en),fr:String(a.fr)}]:[]);
 const role=(k:string,d:string)=>text(b[k])??d,d=DESK_DEFAULTS.roles;
 return {orderButtons:b.orderButtons==="PAGE_HEAD"?"PAGE_HEAD":"OTHER_SCREENS",resultLists:b.resultLists==="TABS"?"TABS":"OTHER_SCREENS",
  reviewActions:actions.length?actions:DESK_DEFAULTS.reviewActions,
  roles:{lab:role("laboratoryRole",d.lab),img:role("imagingRole",d.img),rx:role("pharmacyRole",d.rx),blood:role("bloodBankRole",d.blood)}};
}
const DESK_UNREAD:Desk={...DESK_DEFAULTS,unread:true};
export const deskUnreadWords=(lang:Lang)=>lang==="fr"?"Les réglages de cette page n’ont pas pu être lus : les réglages habituels sont utilisés.":"The settings of this page could not be read: the usual ones are used.";
export function useDesk():Desk{const r=useJsonRead<Desk>(DESK_URL,parseDesk);return r.data??(r.phase==="reading"?DESK_DEFAULTS:DESK_UNREAD);}

export type Source="LAB"|"LAB_CRITICAL"|"IMAGING"|"BLOOD";
/** One reviewed version of a result. sourceId: the laboratory order, the imaging request, or the blood bank result. */
export type Review={id:string;source:Source;sourceId:string;versionRef:string|null;/** The report released later with exactly the values that were read. */unchangedReportRef?:string|null;patientId:string;name:string;critical:boolean;action:string|null;at:string};
export type Reviews={rows:Review[];truncated:boolean};
export function parseReviews(body:unknown):Reviews|null{
 const b=body as {items?:unknown;truncated?:unknown}|null;
 if(!b||typeof b!=="object"||!Array.isArray(b.items))return null;
 return {truncated:b.truncated===true,rows:(b.items as Record<string,unknown>[]).flatMap(r=>text(r?.reviewId)&&text(r?.sourceId)&&text(r?.patientId)?[{id:String(r.reviewId),/* LAB_EARLIER: a LAB review of an earlier report, renamed for installed phones only. */source:(r.source==="LAB_EARLIER"?"LAB":String(r.source)) as Source,
  sourceId:String(r.sourceId).toLowerCase(),versionRef:text(r.versionRef)?.toLowerCase()??null,unchangedReportRef:text(r.unchangedReportRef)?.toLowerCase()??null,patientId:String(r.patientId).toLowerCase(),name:text(r.resultName)??"—",critical:r.critical===true,action:text(r.actionCode),at:String(r.reviewedAt??"")}]:[])};
}

/** What the drawer and the lists need to know of one result, whichever service it comes from. */
export type ResultItem={key:string;source:Source;/** Critical notification, or the blood result; else the same as sourceId. */ownId:string;sourceId:string;versionRef:string|null;patientId:string;
 name:string;dept:string;at:string|null;critical:boolean;/** The critical value in words, or a blood result. */value:string|null;/** Laboratory critical value: NOT_VALIDATED, VALIDATED or REPLACED. */state?:string|null;/** Validated by the laboratory, but not in a released report yet. */unreleased?:boolean;/** A critical imaging finding whose report nobody verified yet. */notVerified?:boolean;/** Its report was sent back or replaced. */finding?:import("../../../lib/imaging/finding-state.mjs").FindingState|null;/** The service says this person may acknowledge it. */mayAcknowledge:boolean;blood?:{kind:string;value:string}};

/** An internal message to a department's role. One command id per message until the service answers. ok:false carries the refusal code. */
const messages=intentIds();
/** Sends an internal message to a department's job (notifications service, never to a patient). The same words keep their key until a definite answer,
 * so a retry does not send the message twice. */
export async function askDepartment(role:string,title:string,body:string,lang:Lang):Promise<{ok:boolean;error:string}>{
 const intent=JSON.stringify([role,title,body]),key=messages.id(intent);
 try{
  const r=await fetch("/api/operations/proxy/connectors/M37/compose",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",cache:"no-store",
   body:JSON.stringify({recipientRef:"role:"+role,title:title.slice(0,150),body:body.slice(0,1000),severity:"MEDIUM",locale:lang,commandId:key})});
  messages.settle(intent,r.status);
  if(r.ok)return {ok:true,error:""};
  const j=await r.json().catch(()=>null) as {error?:unknown;code?:unknown}|null;
  return {ok:false,error:text(j?.code)??text(j?.error)??"request_failed"};
 }catch{return {ok:false,error:"operations_unavailable"};}
}

/** The four drawn steps of each kind (OSTEP). */
export const STEP_WORDS:Record<Kind,{en:readonly string[];fr:readonly string[]}>={
 rx:{en:["Sent","Pharmacy received","Being prepared","Dispensed"],fr:["Envoyée","Reçue par la pharmacie","En préparation","Délivrée"]},
 lab:{en:["Requested","Received","Sample taken","Result ready"],fr:["Demandée","Reçue","Échantillon prélevé","Résultat prêt"]},
 img:{en:["Requested","Scheduled","Scanned","Result ready"],fr:["Demandée","Programmée","Examen fait","Résultat prêt"]},
 blood:{en:["Requested","Sample taken","Cross-matching","Issued"],fr:["Demandée","Échantillon prélevé","Compatibilité en cours","Délivrée"]},
};
/** Where a stored state stands. `reached` -1: not sent yet. `word` only when the state is not simply the word of its step. `stopped`: cancelled or refused. */
export type Progress={reached:number;word?:readonly [string,string];stopped?:boolean};
const PROGRESS:Record<Kind,Record<string,Progress>>={
 // A prescription's own states, then the pharmacy's dispense states.
 rx:{DRAFT:{reached:-1,word:["Not sent yet","Pas encore envoyée"]},AUTHORIZED:{reached:0},HELD:{reached:0,word:["On hold","Suspendue"]},
  RESERVED:{reached:1},RELEASE_REQUESTED:{reached:1},CONSUME_PENDING:{reached:2},PREPARED:{reached:2},HANDED_OVER:{reached:3},RECONCILED:{reached:3},
  DENIED:{reached:1,word:["Pharmacy did not release it","Non délivrée par la pharmacie"]},CANCELLED:{reached:0,stopped:true}},
 lab:{REQUESTED:{reached:0},ACCEPTED:{reached:1},COLLECTED:{reached:2},RECEIVED:{reached:2},PROCESSED:{reached:2,word:["Being checked","En vérification"]},VERIFIED:{reached:3},
  RECOLLECT_REQUIRED:{reached:1,word:["New sample needed","Nouvel échantillon à prélever"]},CANCELLED:{reached:0,stopped:true}},
 img:{REQUESTED:{reached:0},DECLINED:{reached:0,word:["Declined","Refusée"],stopped:true},RETURNED:{reached:0,word:["Sent back to you","Renvoyée vers vous"]},SCHEDULED:{reached:1},ACQUIRED:{reached:2},
  REPORTED:{reached:2,word:["Report being checked","Compte rendu en vérification"]},VERIFIED:{reached:3},CANCELLED:{reached:0,stopped:true}},
 // The blood bank records no "sample taken" state; acknowledging only says it has the request.
 blood:{REQUESTED:{reached:0},ACKNOWLEDGED:{reached:0,word:["Blood bank has it","Reçue par la banque de sang"]},CROSSMATCHED:{reached:2},RESERVED:{reached:2,word:["Unit reserved","Poche réservée"]},ISSUED:{reached:3},CLOSED:{reached:3},
  REFUSED:{reached:0,word:["Cannot supply","Ne peut pas fournir"],stopped:true},CANCELLED:{reached:0,stopped:true}},
};
/** An unknown state stays on the first step and is shown in the service's own word, never as further than it is. */
export function progressOf(kind:Kind,status:string):Progress{return PROGRESS[kind][status]??{reached:0,word:[status,status]};}
