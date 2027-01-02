"use client";
/**
 * What the doctor's inpatient pages hand to the next person, beyond the encounter commands (encounter-commands.ts):
 *  - the ward asked and the reason of an admission request (V1163), so that "Waiting for a bed" on the admissions desk can show them;
 *  - the proposed outcome of a signed discharge, so that the ward's "To authorise" list shows it and the bed is freed when it is confirmed;
 *    The doctor confirms it at once, unless the hospital asks for a second person (rule encounter.outcome_second_person, V1219);
 *  - the follow-up after a discharge (scheduling V100), so that Follow-ups and reception list it; its date is also written in the ward's
 *    discharge plan (V822), which the person who authorises reads: without it that plan said "Follow-up: —".
 * Nothing is decided here. One command id per intent: it is kept until the service answers, so a retry after a lost reply makes no duplicate.
 */
import {bff} from "../../../../lib/clinical-bff";
import {isDischargeWait} from "../../../../lib/beds/discharge-payment.mjs";
import {api as schedulingApi} from "../../../../lib/scheduling/client";
import type {CommandLedger} from "./encounter-commands";

export type Stay={patientId:string;encounterId:string};
export type HandOff={ok:true}|{ok:false;code:string};
/** A definite answer settles the intent; a lost or 5xx answer keeps its id for the retry. */
const settle=(ledger:CommandLedger,key:string,r:{ok:boolean;status:number;error?:string}):HandOff=>{
 if(r.ok||(r.status>=400&&r.status<500))ledger.done(key);
 return r.ok?{ok:true}:{ok:false,code:r.error??"unavailable"};
};

/** The ward asked and the reason, sent after encounter.request_admission was accepted. */
export async function sendAdmissionDetails(stay:Stay,wardId:string,reason:string,ledger:CommandLedger):Promise<HandOff>{
 const body={patientId:stay.patientId.toLowerCase(),reason:reason.trim().slice(0,1000),...(wardId?{wardId:wardId.toLowerCase()}:{})};
 const key="admission-details|"+stay.encounterId+"|"+JSON.stringify(body),id=ledger.id(key);
 return settle(ledger,key,await bff("beds","POST","admission-request/"+stay.encounterId.toLowerCase(),{body:{commandId:id,...body},idempotencyKey:id}));
}

/**
 * Does the ward know of an admission that was requested earlier? "told": in a bed, or on "Waiting for a bed" with its reason. "not-told": the
 * request is recorded but its reason and ward never arrived (the second message failed and the form was closed). "unread": it could not be
 * checked, or the list was cut at its limit; it is never guessed.
 */
export async function wardKnowsAdmission(stay:Stay):Promise<"told"|"not-told"|"unread">{
 const id=stay.encounterId.toLowerCase();
 const list=await bff<{items?:{encounterId?:string;reason?:string|null}[];truncated?:boolean}>("beds","GET","admission-requests");
 if(!list.ok||!Array.isArray(list.data?.items))return "unread";
 const row=list.data.items.find(x=>x.encounterId?.toLowerCase()===id);
 if(row)return row.reason?"told":"not-told";
 if(list.data.truncated)return "unread";
 // Not waiting: either in a bed already, or on nobody's list.
 const bed=await bff("beds","GET","placement/"+id);
 return bed.ok?"told":bed.status===404?"not-told":"unread";
}

/** Proposes how the stay ended. The same outcome already proposed or confirmed counts as sent; a different one is a refusal. */
export async function proposeStayOutcome(stay:Stay,outcome:"DISCHARGED"|"LEFT_AGAINST_ADVICE",reason:string,ledger:CommandLedger):Promise<HandOff>{
 const encounter=stay.encounterId.toLowerCase();
 // The service reads one line of at most 400 characters; a longer one ends with […], and its whole text stands in the note the form saved before.
 const line=reason.replace(/\s+/g," ").trim();
 const body={patientId:stay.patientId.toLowerCase(),outcome,reason:line.length>400?line.slice(0,396)+" […]":line};
 const key="outcome|"+encounter+"|"+JSON.stringify(body),id=ledger.id(key);
 const r=await bff("beds","POST","outcome/"+encounter,{body:{commandId:id,...body},idempotencyKey:id});
 if(!r.ok&&r.error==="outcome_exists"){
  const known=await bff<{outcome?:string}>("beds","GET","outcome/"+encounter);
  if(known.ok&&known.data?.outcome===outcome){ledger.done(key);return {ok:true};}
 }
 return settle(ledger,key,r);
}

type WardPlan={plannedDate:string|null;goingTo:string;medicines:string;followUp:string;awaitedResults:string};
/**
 * The follow-up date of a signed discharge, written in the ward's discharge plan (the lines the ward reads before it authorises). What the ward
 * already wrote there (date, destination, medicines, awaited results) is kept; only the follow-up changes. Sent while the patient still holds
 * the bed. A stay without a bed, or a job that may not write the plan, has no such plan: nothing is sent and the discharge goes on.
 */
export async function sendDischargeFollowUp(stay:Stay,followUp:string,ledger:CommandLedger):Promise<HandOff>{
 const encounter=stay.encounterId.toLowerCase(),follow=followUp.trim().slice(0,1000);
 if(!follow)return {ok:true};
 const cur=await bff<{revision?:number;plan?:WardPlan|null}>("beds","GET","discharge-plan/"+encounter);
 if(!cur.ok)return cur.status===403||cur.status===404?{ok:true}:{ok:false,code:cur.error??"unavailable"};
 if(typeof cur.data?.revision!=="number")return {ok:false,code:"unavailable"};
 const plan=cur.data.plan??null;
 if(plan?.followUp===follow)return {ok:true};
 const body={expectedRevision:cur.data.revision,plannedDate:plan?.plannedDate??null,goingTo:plan?.goingTo??"",medicines:plan?.medicines??"",followUp:follow,awaitedResults:plan?.awaitedResults??""};
 const key="discharge-follow-up|"+encounter+"|"+JSON.stringify(body),id=ledger.id(key);
 const r=await bff("beds","POST","discharge-plan/"+encounter,{body:{commandId:id,...body},idempotencyKey:id});
 if(!r.ok&&(r.status===403||r.status===404)){ledger.done(key);return {ok:true};}
 return settle(ledger,key,r);
}

/** Confirms the outcome proposed for a stay, which frees the bed. Already confirmed counts as done. waiting: this hospital, or this person's
 *  rights, leave the confirmation to somebody else, or the bed waits for the cashier; the discharge is signed and the proposal stays on the ward's list. */
export async function confirmStayOutcome(stay:Stay,ledger:CommandLedger):Promise<{ok:true}|{ok:false;code:string;waiting:boolean}>{
 const known=await bff<{outcomeId?:string;status?:string}>("beds","GET","outcome/"+stay.encounterId.toLowerCase());
 if(!known.ok)return {ok:false,code:known.error??"unavailable",waiting:false};
 if(known.data?.status==="CONFIRMED")return {ok:true};
 const outcome=known.data?.outcomeId;
 if(!outcome)return {ok:false,code:"unavailable",waiting:false};
 const key="outcome-confirm|"+outcome,id=ledger.id(key);
 const done=settle(ledger,key,await bff("beds","POST","outcome-confirm/"+outcome,{body:{commandId:id},idempotencyKey:id}));
 return done.ok?done:{...done,waiting:done.code==="maker_checker_required"||done.code==="permission_denied"||isDischargeWait(done.code)};
}

/** The follow-up the doctor asked for at discharge: due on that day, with why. No phone is asked on the discharge form. */
export async function askFollowUp(patientId:string,dueOn:string,reason:string,ledger:CommandLedger):Promise<HandOff>{
 const body={patientRef:patientId.toLowerCase(),dueOn,reason,contactPhone:null};
 const key="follow-up|"+JSON.stringify(body);
 return settle(ledger,key,await schedulingApi("POST","follow-ups",{body,idempotencyKey:ledger.id(key)}));
}
