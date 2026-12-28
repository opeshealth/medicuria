// What the blood bank screens receive from the blood bank service, and the functions they call it with.
// The service decides compatibility, release and payment holds; these screens only show its answer.
import {answerCode,sameCommand} from "../answer-lost.ts";
import {readTwice} from "../read-again.mjs";
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const ref=/^[A-Za-z0-9_.:/-]{1,160}$/;
export type Result<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
export type Reservation={reservationId:string;patientRef:string;requestRef:string;status:string;reactionOpen:boolean;bedsideChecksPassed:number;issueReceiver:string|null;issuedAt:string|null;
 /** V1292: who received the bag on the ward, and when. */
 wardReceivedBy?:string|null;wardReceivedAt?:string|null;
 /** V1810: the registry says the patient has died; a person of the blood bank releases the bag. */
 patientDeceased?:boolean;
 /** V1334: reserved on a doctor's signed emergency release, before the group and cross-match were known. */
 emergencyRelease?:boolean;
 /** Of a finished transfusion: until when a reaction to it can still be reported (setting blood_reaction_report_days_after_end); null while it runs. */
 reactionReportUntil?:string|null;
 /** The bag is still kept although the hours of blood_reservation_hold_hours have passed (the service's own clock). Nothing frees it by itself. */
 holdEnded?:boolean;
 /** Until when the bag is kept for the patient. */
 holdUntil?:string|null};
/** A finished bag for which a reaction can still be reported: many reactions start hours or days after the last drop. */
export const lateReactionPossible=(r:Reservation|null|undefined,now=Date.now()):boolean=>r?.status==="COMPLETED"&&!r.reactionOpen&&!!r.reactionReportUntil&&Date.parse(r.reactionReportUntil)>now;
export type Unit={unitId:string;unitRef:string;productCode:string;groupCode:string;state:string;version:number;storageCode:string|null;receivedAt:string;expiresAt:string;expired:boolean;
 /** Its last day falls within the hospital's own warning days (setting blood_expiry_warning_days): the service says it, no page counts days. */
 expiringSoon?:boolean;reservation:Reservation|null;
 /** V1260: where the unit came from (NOT_RECORDED when added without one) and the place intended at intake. */
 originRef?:string|null;intakeStorageCode?:string|null;
 /** When the blood was collected, and how many screening results are recorded. */
 collectedAt?:string|null;screeningResults?:number;
 /** Billing's word on a reserved unit that may not leave before it is paid. Never there for an emergency or an admitted patient. */
 paymentState?:string|null;paymentHolds?:boolean};
export type Screening={testCode:string;resultCode:string;recordedBy:string;recordedAt:string};
export type TxEvent={kind:string;observationCode:string|null;observationRef:string|null;actorId:string;recordedAt:string;
 reactionCategory?:string|null;reactionSeverity?:string|null;reactionSigns?:string[]|null;reactionOnsetAt?:string|null;transfusionStopped?:boolean|null;imputability?:string|null;note?:string|null;volumeMl?:number|null};
/** A patient's grouping or a patient/unit crossmatch as the laboratory recorded it; it counts for a reservation only once VERIFIED by a second person. */
export type LabResult={resultId:string;kind:"GROUPING"|"CROSSMATCH";patientRef:string;groupCode:string|null;unitId:string|null;unitRef:string|null;resultCode:string|null;
 sampleRef:string;validUntil:string;recordedBy:string;recordedAt:string;status:"RECORDED"|"VERIFIED"|"REJECTED"|"REVOKED";decidedBy:string|null;decidedAt:string|null;note:string|null;
 revokedBy:string|null;revokedAt:string|null;revokeReason:string|null;version:number;
 /** V1334: recorded and validated by the same person; another person confirms it afterwards. */
 singlePerson?:boolean;secondCheckedBy?:string|null;secondCheckedAt?:string|null;
 /** The sample is used longer than the hospital's days, and why (V1690). */
 pastValidity?:boolean;pastValidityReason?:string|null};
export type OpenReaction={unitId:string;unitRef:string;productCode:string;groupCode:string;patientRef:string;version:number;category:string|null;severity:string|null;
 transfusionStopped:boolean|null;onsetAt:string|null;reportedBy:string|null;reportedAt:string|null};
export type Trace={version:number;action:string;fromState:string|null;toState:string;actorId:string;patientRef:string|null;occurredAt:string};
export type PolicyStatus={storageLocations:number;screeningRules:number;compatibilityRules:number;/** Units the hospital allows when the group is not known; absent from an older service. */emergencyRules?:number};
function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
type Asked={body?:unknown;query?:Record<string,number|string>};
/**
 * A write that was sent and never answered may be saved all the same: it comes back as blood_bank_answer_lost, so no form says "Nothing was saved", and the
 * same press again is the very same command, its first time included (lib/answer-lost.ts). A read keeps its code.
 */
export async function api<T>(method:"GET"|"POST",route:string,opts?:Asked):Promise<Result<T>>{
 if(method==="POST")return once<T>(method,route,opts);
 // A read without an answer is asked once more: the first call after a quiet night is slow. A module that is switched off, or no network, is an answer.
 let settled=false;
 return readTwice(async()=>{const r=await once<T>(method,route,opts);settled=!r.ok&&/^offline$|module|not_authori|not_configured|disabled/.test(r.error);return r;},{stopped:()=>settled});
}
/** One call, sent one time. */
async function once<T>(method:"GET"|"POST",route:string,opts?:Asked):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const qs=new URLSearchParams();
 Object.entries(opts?.query??{}).forEach(([k,v])=>qs.set(k,String(v)));
 const endpoint="/api/blood-bank/proxy/"+route+(qs.size?"?"+qs.toString():"");
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["x-synq-ops-csrf"]=csrf();}
 const sent=method==="POST"?sameCommand("blood_bank",method,route,opts?.body??{},""):null;
 const refused=(code:string,status:number)=>{const error=answerCode("blood_bank",method,route,code);sent?.settle(error);return {ok:false as const,error,status};};
 try{
  const res=await fetch(endpoint,{method,headers,cache:"no-store",credentials:"same-origin",body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return refused("invalid_response",503);}
  if(res.ok)sent?.settle(null);
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const err=value as {error?:unknown};
  return refused(typeof err?.error==="string"?err.error:"request_failed",res.status);
 }catch{return refused("blood_bank_unavailable",0);}
}
/** Every unit that matches, read page by page (200 at a time): a list is never cut short without saying so. */
export async function allUnits(query:Record<string,string>={}):Promise<Result<Unit[]>>{
 const seen=new Map<string,Unit>();
 for(let offset=0;;offset+=200){
  const r=await api<Unit[]>("GET","units",{query:{...query,limit:200,offset}});
  if(!r.ok)return r;
  if(!Array.isArray(r.data))return {ok:false,status:503,error:"invalid_response"};
  // A unit that moved while the pages were read is kept once.
  r.data.forEach(u=>seen.set(u.unitId,u));
  if(r.data.length<200)return {ok:true,data:[...seen.values()],status:r.status};
 }
}
