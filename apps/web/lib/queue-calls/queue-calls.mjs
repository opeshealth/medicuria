/**
 * Calling patients (M03, clinical-core V490). The BFF in front of /api/v1/triage/queue-calls and the words a patient hears and reads.
 * A fixed route table: clinical-core decides capability, patient scope and evidence; this layer admits the staff session and checks origin and
 * CSRF on the one write (the door of a point is set through the consultation BFF, which already guards writes; see consultation-bff.mjs).
 * Privacy: the display carries a queue number and a door only. Nothing here shows a name.
 */
import {admission,ok,reject,safeFetch,validUuid} from "../clinical-cell.mjs";

const BASE="/api/v1/triage/queue-calls";
const lower=id=>validUuid(id)&&id===id.toLowerCase();

/** The browser path (segments under /api/clinical/triage/queue-calls) to the one clinical-core path it may reach, or null. GET only, no query. */
export function queueCallsUpstream(method,segments,query){
 if(method!=="GET"||query)return null;
 const [area,id,tail,...rest]=Array.isArray(segments)?segments:[];
 if(rest.length)return null;
 if(area==="display"&&lower(id)&&tail===undefined)return BASE+"/display/"+id;
 if(area==="patients"&&lower(id)&&tail===undefined)return BASE+"/patients/"+id;
 if(area==="subjects"&&lower(id)&&tail==="history")return BASE+"/subjects/"+id+"/history";
 if(area==="points"&&id===undefined)return BASE+"/points";
 return null;
}

export async function queueCalls(request,segments,options={}){
 if(request.method!=="GET")return reject(405,"method_not_allowed");
 const path=queueCallsUpstream("GET",segments,new URL(request.url).search.slice(1));
 if(!path)return reject(404,"not_found");
 const scope=await admission(request,{...options,capability:"facility:view"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:"GET",maxBytes:65536});
 if(result.status!==200)return reject(result.status,result.status===401?"authentication_required":result.status===404?"not_found":"queue_calls_unavailable");
 return ok(result.body);
}

const NUMBER=n=>Number.isSafeInteger(n)&&n>=1&&n<=99999;
const DOOR=d=>typeof d==="string"&&/^[^\u0000-\u001f\u007f<>]{1,24}$/u.test(d);
/** Keeps only what a waiting room may see. Anything malformed makes the whole answer unusable (null), never a partial board. */
export function readDisplay(body){
 if(!body||typeof body!=="object"||!body.point||typeof body.point!=="object"||!Array.isArray(body.called)||!Array.isArray(body.waiting))return null;
 const p=body.point;
 if(!validUuid(p.pointId)||typeof p.nameEn!=="string"||typeof p.nameFr!=="string"||(p.door!==null&&p.door!==undefined&&!DOOR(p.door)))return null;
 const called=[];
 for(const c of body.called){
  if(!c||!validUuid(c.callId)||!NUMBER(c.queueNumber)||(c.door!==null&&c.door!==undefined&&!DOOR(c.door))||!["CALLED","RECALLED"].includes(c.outcome)
   ||!["TRIAGE","CONSULTATION"].includes(c.stage)||typeof c.calledAt!=="string"||Number.isNaN(Date.parse(c.calledAt)))return null;
  called.push({callId:c.callId,queueNumber:c.queueNumber,door:c.door??null,outcome:c.outcome,stage:c.stage,calledAt:c.calledAt});
 }
 if(!body.waiting.every(NUMBER))return null;
 const without=Number.isSafeInteger(body.waitingWithoutNumber)&&body.waitingWithoutNumber>=0?body.waitingWithoutNumber:0;
 return {point:{pointId:p.pointId,nameEn:p.nameEn,nameFr:p.nameFr,door:p.door??null,active:p.active!==false},called,waiting:[...body.waiting],waitingWithoutNumber:without};
}

/** "Queue number 12, please go to door 3B." in the patient's language. Without a door the patient is asked to come forward; no door is assumed. */
export function callText(lang,{queueNumber,door}){
 const n=NUMBER(queueNumber)?queueNumber:null,d=DOOR(door)?door:null;
 if(lang==="fr")return (n?"Numéro "+n+", v":"V")+(d?"euillez vous rendre à la porte "+d+".":"euillez vous présenter.");
 return (n?"Queue number "+n+", p":"P")+(d?"lease go to door "+d+".":"lease come forward.");
}
/** What the waiting-room voice says: the number twice, so it is caught over the noise of the room. */
export function speechText(lang,call){
 const n=NUMBER(call.queueNumber)?call.queueNumber:null;
 if(!n)return "";
 const line=callText(lang,call);
 return lang==="fr"?"Numéro "+n+". "+line:"Number "+n+". "+line;
}
/** Calls not yet announced on this screen, oldest first. The first read only remembers what is already on the board (no announcement burst). */
export function toAnnounce(seen,called,first){
 const fresh=called.filter(c=>!seen.has(c.callId));
 fresh.forEach(c=>seen.add(c.callId));
 return first?[]:fresh.sort((a,b)=>Date.parse(a.calledAt)-Date.parse(b.calledAt)||a.callId.localeCompare(b.callId));
}

/** The patient portal answer (portal-core /me/queue-status): the number held today and the call to act on now, or null when malformed. */
export function readPatientStatus(body){
 if(!body||typeof body!=="object")return null;
 const number=NUMBER(body.queueNumber)?body.queueNumber:null;
 const c=body.call;
 if(c===null||c===undefined)return {queueNumber:number,call:null};
 if(typeof c!=="object"||!["CALLED","RECALLED"].includes(c.outcome)||typeof c.calledAt!=="string"||Number.isNaN(Date.parse(c.calledAt)))return null;
 return {queueNumber:number,call:{queueNumber:NUMBER(c.queueNumber)?c.queueNumber:number,door:DOOR(c.door)?c.door:null,outcome:c.outcome,stage:c.stage==="TRIAGE"?"TRIAGE":"CONSULTATION",calledAt:c.calledAt}};
}
