/**
 * The browser-safe half of calling patients (M03): reading the waiting-room board and the patient's status, and the words a patient hears and reads.
 * Kept apart from queue-calls.mjs (the BFF route) so client screens never pull the server session code (node:crypto) into the browser bundle.
 * Privacy: the display carries a queue number and a door only. Nothing here shows a name.
 */
/** Same UUID rule as clinical-cell.mjs validUuid (that module is server-only). */
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
const validUuid=id=>typeof id==="string"&&uuid.test(id);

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
   ||!["TRIAGE","CONSULTATION","LABORATORY"].includes(c.stage)||typeof c.calledAt!=="string"||Number.isNaN(Date.parse(c.calledAt)))return null;
  called.push({callId:c.callId,queueNumber:c.queueNumber,door:c.door??null,outcome:c.outcome,stage:c.stage,calledAt:c.calledAt});
 }
 if(!body.waiting.every(NUMBER))return null;
 const without=Number.isSafeInteger(body.waitingWithoutNumber)&&body.waitingWithoutNumber>=0?body.waitingWithoutNumber:0;
 // earlier (V1154): ticket numbers already called today, newest first. Optional so an older server still shows the board; anything else is ignored.
 const earlier=Array.isArray(body.earlier)?body.earlier.filter(NUMBER).slice(0,20):[];
 return {point:{pointId:p.pointId,nameEn:p.nameEn,nameFr:p.nameFr,door:p.door??null,active:p.active!==false},called,waiting:[...body.waiting],waitingWithoutNumber:without,earlier};
}

/** "Queue number 12, please go to door 3B." in the patient's language. Without a door the patient is asked to come forward; no door is assumed. */
export function callText(lang,{queueNumber,door,stage}){
 const n=NUMBER(queueNumber)?queueNumber:null,d=DOOR(door)?door:null;
 // A laboratory call has no door of a consultation point: the patient is sent to the laboratory.
 if(stage==="LABORATORY"&&!d)return lang==="fr"?(n?"Numéro "+n+", v":"V")+"euillez vous rendre au laboratoire.":(n?"Queue number "+n+", p":"P")+"lease go to the laboratory.";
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
 return {queueNumber:number,call:{queueNumber:NUMBER(c.queueNumber)?c.queueNumber:number,door:DOOR(c.door)?c.door:null,outcome:c.outcome,stage:c.stage==="TRIAGE"||c.stage==="LABORATORY"?c.stage:"CONSULTATION",calledAt:c.calledAt}};
}
