/** "Pause and see next" and "Continue" of the consultation pages (2-doctor.html). Sends both to the consultation queue service, which decides and
 * writes the audit record. */
import {newIntentKey} from "../../lib/clinical-bff";
import {parseQueue,type QueueTicket} from "../../lib/dashboards/doctor.mjs";
import {OWN_CONSULTATIONS_API,postQueueAction} from "../../lib/consultation/queue-client";
import {ownConsultations,queueCommand,sameCommand,sendQueueCommand,type OwnConsultation,type QueueAction,type QueueCommand,type QueueOutcome} from "../../lib/consultation/queue-commands.mjs";

/**
 * Setting a consultation aside and taking it up again (2-doctor.html, "Pause and see next"): the queue's own PAUSE and RESUME actions (V513,
 * contract medicuria-triage-to-consultation-v1). PAUSE needs a reason and keeps the ticket in consultation; clinical-core checks the permission,
 * the consultation point and the revision, and writes the audit row. Nothing is decided or kept in the browser.
 */

/** The clinician's own ticket with what the pause needs: its revision, why and since when it is paused. The three are absent for an older service. */
export type OwnTicket=OwnConsultation&{revision?:number;pausedReason?:string|null;pausedAt?:string|null};
const time=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v))?v:null;
export function ownTickets(body:unknown):OwnTicket[]|null{
 const own=ownConsultations(body);
 if(!own)return null;
 const raw=new Map(((body as {entries:Record<string,unknown>[]}).entries).filter(r=>r&&typeof r==="object").map(r=>[String(r.entryId).toLowerCase(),r]));
 return own.map(e=>{const r=raw.get(e.entryId);
  return {...e,...(Number.isInteger(r?.revision)?{revision:r!.revision as number}:{}),pausedReason:typeof r?.pausedReason==="string"&&r.pausedReason?r.pausedReason:null,pausedAt:time(r?.pausedAt)};});
}

/** The reason as the database keeps it: one line, 1 to 200 characters, without angle brackets; null when nothing is left. */
export function pauseReason(raw:string):string|null{
 const v=raw.replace(/[\u0000-\u001f\u007f<>]+/g," ").replace(/ {2,}/g," ").trim().slice(0,200).trim();
 return v||null;
}

/** PAUSE and RESUME are actions of the same route as START and COMPLETE; the shared type lists only the ones the queue rows use. */
const asQueueAction=(a:"PAUSE"|"RESUME")=>a as unknown as QueueAction;

/** The doctor's own consultations in progress, read now; null when they could not be read (never "none"). */
export async function readOwnTickets():Promise<OwnTicket[]|null>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const r=await fetch(OWN_CONSULTATIONS_API,{method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
  return r.status===200?ownTickets(await r.json()):null;
 }catch{return null;}
 finally{clearTimeout(timer);}
}

/**
 * Sends PAUSE or RESUME for one of the clinician's own tickets, at its current revision (read first, because the chart may have been open for long).
 * `kept` is the command of an earlier press whose answer never came: the same press sends it again unchanged, so it is never recorded twice.
 * "gone": the ticket is no longer in consultation. "unread": the revision could not be read, and nothing was sent.
 */
export async function setPause(entryId:string,action:"PAUSE"|"RESUME",reason:string|null,kept:QueueCommand|null):Promise<{outcome:QueueOutcome|{kind:"gone"}|{kind:"unread"};command:QueueCommand|null}>{
 const wanted=reason??undefined;
 let command=kept&&sameCommand(kept,{entryId,revision:kept.body.expectedRevision},asQueueAction(action),wanted)?kept:null;
 if(!command){
  const own=await readOwnTickets();
  if(!own)return {outcome:{kind:"unread"},command:null};
  const ticket=own.find(e=>e.entryId===entryId.toLowerCase());
  if(!ticket)return {outcome:{kind:"gone"},command:null};
  if(ticket.revision===undefined)return {outcome:{kind:"unread"},command:null};
  command=queueCommand({entryId,revision:ticket.revision},asQueueAction(action),newIntentKey(),wanted);
 }
 const sent=command,outcome=await sendQueueCommand(sent,body=>postQueueAction(sent.entryId,body));
 return {outcome,command:outcome.kind==="unreachable"?sent:null};
}

/** A waiting row with what the drawn list shows beside the name: why the patient came and the hospital's own priority words. */
export type WaitingTicket=QueueTicket&{reason:string|null;priorityCode:string|null;priorityLabelEn:string|null;priorityLabelFr:string|null};
export function parseWaitingQueue(body:unknown):WaitingTicket[]|null{
 const rows=parseQueue(body);
 if(!rows)return null;
 const raw=new Map(((body as {entries:Record<string,unknown>[]}).entries).filter(r=>r&&typeof r==="object").map(r=>[String(r.entryId),r]));
 const text=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():null;
 return rows.map(e=>{const r=raw.get(e.entryId);return {...e,reason:text(r?.reasonForVisit),priorityCode:text(r?.priorityCode),priorityLabelEn:text(r?.priorityLabelEn),priorityLabelFr:text(r?.priorityLabelFr)};});
}

/** START for one waiting patient, exactly as "Attend next patient" on My work sends it. */
export async function startConsultation(ticket:{entryId:string;revision:number},kept:QueueCommand|null):Promise<{outcome:QueueOutcome;command:QueueCommand|null}>{
 const command=kept&&sameCommand(kept,ticket,"START")?kept:queueCommand(ticket,"START",newIntentKey());
 const outcome=await sendQueueCommand(command,body=>postQueueAction(command.entryId,body));
 return {outcome,command:outcome.kind==="unreachable"?command:null};
}
