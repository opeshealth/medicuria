// The patient summary card at the top of the clinical workspace (owner request 2026-12-12): pure helpers, unit tested without a browser.
// Nothing here invents a fact. A value the services did not send is "not recorded"; a read that failed is "not read", never "none".
// Only identifiers go in a URL or a QR code: no name, birth date or phone number.

import {patientNumber} from "../registry/patient-number.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.trim()?v.trim():null;
const same=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();

/** What the QR code on the card carries: the same patient label the wristband scanners already read (MEDICURIA:PATIENT:<reference>). */
export function patientQrPayload(patientId){
 return typeof patientId==="string"&&UUID.test(patientId)?"MEDICURIA:PATIENT:"+patientId.toLowerCase():null;
}

/** The hospital patient number, or null when this person has not been given it. */
export const recordNumber=patientId=>patientNumber(patientId)||null;

/** Up to two initials for the photo placeholder; "?" when no name was read. */
export function initials(name){
 const words=(str(name)??"").split(/\s+/).filter(w=>/\p{L}/u.test(w));
 if(!words.length)return "?";
 const first=words[0],last=words.length>1?words[words.length-1]:"";
 return ((first.match(/\p{L}/u)?.[0]??"")+(last.match(/\p{L}/u)?.[0]??"")).toUpperCase();
}

/** The patient's own phone among the contacts (not an emergency contact or next of kin), or null. */
export function phoneOf(contacts){
 if(!Array.isArray(contacts))return null;
 const own=c=>![c.use,c.labelEn,c.labelFr].some(x=>/emergenc|urgence|kin|proche|guardian|tuteur|relative|parent/i.test(str(x)??""));
 const hit=contacts.find(c=>isObj(c)&&str(c.value)&&own(c)&&[c.use,c.labelEn,c.labelFr].some(x=>/phone|mobile|t[ée]l/i.test(str(x)??"")));
 return hit?str(hit.value):null;
}

/** A phone number with its middle digits hidden: the country code or first digits and the last three stay readable. */
export function maskPhone(phone){
 const p=str(phone);
 if(!p)return null;
 const digits=[...p].filter(c=>/\d/.test(c)).length;
 if(digits<7)return p.replace(/\d/g,"•");
 let seen=0;const keepStart=p.startsWith("+")?4:2,keepEnd=3;
 return [...p].map(c=>{if(!/\d/.test(c))return c;seen++;return seen<=keepStart||seen>digits-keepEnd?c:"•";}).join("");
}

/**
 * The patient's blood group from the blood bank's laboratory results: only a VERIFIED grouping counts (checked by a second person).
 * "typed" with the group when every verified grouping agrees; "conflict" when they disagree; "none" when no verified grouping exists.
 * "beyond" when the answer is full (LAB_ROWS rows) and this patient is not in it: an older grouping may exist, so it is never called "not typed".
 * null when the answer is unreadable.
 */
/** The rows asked for at once. askedPatientRef: set by a service that answers for one patient, also for results kept under a record merged into it. */
export const LAB_ROWS=200;
export function bloodGroupOf(rows,patientId){
 const list=Array.isArray(rows)?rows:isObj(rows)&&Array.isArray(rows.data)?rows.data:null;
 if(!list||typeof patientId!=="string")return null;
 const groups=new Set(list.filter(r=>isObj(r)&&r.kind==="GROUPING"&&r.status==="VERIFIED"&&same(r.askedPatientRef??r.patientRef,patientId)).map(r=>str(r.groupCode)).filter(Boolean));
 if(groups.size===0)return {kind:list.length>=LAB_ROWS?"beyond":"none"};
 if(groups.size>1)return {kind:"conflict"};
 return {kind:"typed",group:[...groups][0]};
}

/** How long ago, in words: "12 min ago", "1 h 20 min ago", "2 d ago" (French: "il y a …"). null for a missing, unreadable or future time. */
export function sinceText(iso,now,lang){
 const at=Date.parse(iso??""),n=typeof now==="number"?now:Date.parse(now??"");
 if(!Number.isFinite(at)||!Number.isFinite(n)||at>n+60000)return null;
 const min=Math.max(0,Math.floor((n-at)/60000)),fr=lang==="fr";
 const text=min<1?(fr?"à l’instant":"just now"):min<60?min+" min":min<1440?Math.floor(min/60)+" h"+(min%60?" "+min%60+" min":""):Math.floor(min/1440)+(fr?" j":" d");
 return min<1?text:fr?"il y a "+text:text+" ago";
}

/**
 * This visit's place in the consultation queue: consultation point, when the patient was queued, the priority triage gave and who started
 * the consultation. Matched on the queue entry when known, otherwise on the patient and visit. null when no entry matches or the answer is unreadable.
 */
export function visitFromQueue(body,{entryId,patientId,encounterId}={}){
 const entries=isObj(body)&&Array.isArray(body.entries)?body.entries.filter(isObj):null;
 if(!entries)return null;
 const e=(entryId&&entries.find(x=>same(x.entryId,entryId)))
  ||entries.find(x=>same(x.patientId,patientId)&&(same(x.encounterId,encounterId)||x.encounterId==null));
 if(!e||(patientId&&!same(e.patientId,patientId)))return null;
 return {
  pointEn:str(e.pointNameEn),pointFr:str(e.pointNameFr),
  queuedAt:str(e.queuedAt),
  priorityEn:str(e.priorityLabelEn)??str(e.priorityCode),priorityFr:str(e.priorityLabelFr),priorityCode:str(e.priorityCode),emergency:e.emergency===true,
  startedBy:str(e.startedBy),
 };
}
