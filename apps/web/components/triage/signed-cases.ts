import {notePriorityRight} from "../../lib/triage/priority-names.ts";
import {consentUnanswered} from "../../lib/triage/consent-unanswered.mjs";
import {cachedGetJson} from "../../lib/request-cache.mjs";
import {readHandoffState,signedPlacement,signedStanding,type HandoffState,type RecordedObservation,type SignedPlacement,type SignedStanding} from "../../lib/triage-handoff.mjs";

/**
 * Signed triage assessments and where each patient is now, read for the triage queue ("Waiting for the doctor at …") and for the form that
 * moves a patient to another consultation point. The cases come from the facility queue views AWAITING_ASSIGNMENT and AWAITING_PRIORITY.
 * The place comes first from the live tickets of every open consultation point; a case with no live ticket found is asked from the service
 * (the handoff read), which tells a patient held until payment from one who was never sent. Read only: clinical-core decides who may read
 * each list and who is queued. Nothing here works a place out from a payment state.
 */
export type SignedRow={patientId:string;caseId:string;stage:string;arrivedAt:string;emergency?:boolean;priorityCode?:string|null;/** When the triage was signed; null or absent when the service does not say. */signedAt?:string|null;
 /** What the patient came for, one short line; absent from an older service. */visitReason?:string|null;
 /** Where the patient stands, as the handoff read answers it; null when the service could not read it, absent from an older service. */standing?:unknown};
export type ConsultationPoint={pointId:string;nameEn:string;nameFr:string;active:boolean;staff:{staffId:string;role:string;displayName:string}[]};
type Entry={triageCaseId?:string|null;pointId:string;pointNameEn:string;pointNameFr:string;state:string};
export type SignedCases=
 |{state:"hidden"|"failed"}
 /**
  * `places` is what the live tickets say; it has no entry for a case whose place they could not settle (a point's queue could not be read
  * and the case was not found in the others). `standings` is what the screens show: the live ticket, else the handoff read; it has no
  * entry when neither could be read, and then the screen says the place could not be checked.
  */
 |{state:"ready";rows:SignedRow[];points:ConsultationPoint[];places:Partial<Record<string,SignedPlacement>>;standings:Partial<Record<string,SignedStanding>>;truncated:boolean;/** Patients left out because the consent check gave no answer. */unanswered:number};

/** Longer than the web service waits for clinical-core (25 s for the patient lists), so its own answer normally arrives first. */
const READ_WAIT_MS=30_000;
/** Handoff reads run a few at a time, and only for the first cases of a long list: the rest keep the wording that is true either way. */
const HANDOFF_READS=4,HANDOFF_ROWS=60;
const get=(url:string)=>fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(READ_WAIT_MS)});
const BASE="/api/clinical/triage/consultation";
/** The consultation points (names and staff of the hospital, not patient data): one read shared by every part of the page, kept for a minute. */
export async function readConsultationPoints():Promise<{status:number;points:ConsultationPoint[]|null}>{
 const {status,body}=await cachedGetJson(BASE+"/points",{ttlMs:60_000,signal:AbortSignal.timeout(READ_WAIT_MS)});
 const points=(body as {points?:ConsultationPoint[]}|null)?.points;
 return {status,points:status===200&&Array.isArray(points)?points:null};
}
const caseUrl=(patientId:string,caseId:string,part:string)=>"/api/clinical/triage/"+encodeURIComponent(patientId)+"/"+encodeURIComponent(caseId)+"/"+part;

/** Where the patient of one triage case stands, as the service says at this moment (contract operation readTriageHandoff). null when it could not be read: the caller says so and never guesses. */
export async function readCaseHandoff(patientId:string,caseId:string):Promise<HandoffState|null>{
 try{
  const r=await get(caseUrl(patientId,caseId,"handoff"));
  return r.status===200?readHandoffState(await r.json()):null;
 }catch{return null;}
}

/** The live tickets of the given consultation points. `unread` is true when at least one point's queue could not be read. */
async function readLiveTickets(points:readonly {pointId:string}[]):Promise<{entries:Entry[];unread:boolean}>{
 const entries:Entry[]=[];let unread=false;
 await Promise.all(points.map(async y=>{
  try{
   const r=await get(BASE+"/queue?pointId="+y.pointId);
   const body=r.status===200?await r.json() as {entries?:Entry[]}:null;
   if(body&&Array.isArray(body.entries))entries.push(...body.entries);else unread=true;
  }catch{unread=true;}
 }));
 return {entries,unread};
}

/**
 * Where one signed case stands, for the sentence shown after signing: the handoff read first; when it cannot be read, the live tickets of
 * the open points. undefined when neither says: nothing is then claimed.
 */
export async function locateSignedCase(patientId:string,caseId:string,points:readonly {pointId:string;nameEn:string;nameFr:string}[]):Promise<SignedStanding|undefined>{
 const state=await readCaseHandoff(patientId,caseId);
 if(state)return signedStanding(undefined,state,points);
 // Without the list of points no queue can be read, and nothing is said.
 if(!points.length)return undefined;
 const {entries,unread}=await readLiveTickets(points);
 const found=signedPlacement(caseId,entries);
 // "In no queue" is said only when every queue was read.
 return signedStanding(found.kind==="notSent"&&unread?undefined:found,null,points);
}

/** listsOnly: the signed cases themselves, for a report that counts them: where each patient stands is not asked (one read for each case), so the
 *  figure is there at once, and a patient the doctor has finished with still counts as triaged. */
export async function loadSignedCases(listsOnly=false):Promise<SignedCases>{
 try{
  if(listsOnly){
   const both=await Promise.all(["AWAITING_ASSIGNMENT","AWAITING_PRIORITY"].map(v=>get("/api/clinical/triage/facility-queue?view="+v)));
   if(both.some(r=>[401,403,404].includes(r.status)))return {state:"hidden"};
   if(both.some(r=>r.status!==200))return {state:"failed"};
   const lists=await Promise.all(both.map(r=>r.json() as Promise<{items?:SignedRow[];truncated?:boolean}>));
   notePriorityRight(lists[0]);
   if(lists.some(l=>!Array.isArray(l.items)))return {state:"failed"};
   const rows=[...new Map(lists.flatMap(l=>l.items as SignedRow[]).map(r=>[r.caseId,r] as const)).values()];
   return {state:"ready",rows,points:[],places:{},standings:{},truncated:lists.some(l=>l.truncated===true),unanswered:Math.max(...lists.map(consentUnanswered))};
  }
  const [q,u,p]=await Promise.all([get("/api/clinical/triage/facility-queue?view=AWAITING_ASSIGNMENT"),get("/api/clinical/triage/facility-queue?view=AWAITING_PRIORITY"),readConsultationPoints()]);
  // A role without access to either read is not offered this.
  if([q.status,u.status,p.status].some(s=>s===401||s===403||s===404))return {state:"hidden"};
  const v=q.status===200?await q.json() as {items?:SignedRow[];truncated?:boolean}:null;
  const x=u.status===200?await u.json() as {items?:SignedRow[];truncated?:boolean}:null;
  if(!v||!Array.isArray(v.items)||!x||!Array.isArray(x.items)||!p.points)return {state:"failed"};
  notePriorityRight(v);
  const points=p.points.filter(y=>y.active);
  const seen=new Set<string>(),rows=[...v.items,...x.items].filter(r=>!seen.has(r.caseId)&&!!seen.add(r.caseId));
  const places:Partial<Record<string,SignedPlacement>>={},standings:Partial<Record<string,SignedStanding>>={};
  const truncated=v.truncated===true||x.truncated===true;
  // Both lists count the same open cases.
  const unanswered=Math.max(consentUnanswered(v),consentUnanswered(x));
  const listed=()=>rows.filter(r=>standings[r.caseId]?.kind!=="consulted");
  // The lists carry where each patient stands: nothing more is asked, however many patients there are. A standing the service could not
  // read stays without an entry, and the screen says it could not be checked.
  if(rows.every(r=>r.standing!==undefined)){
   for(const r of rows){const standing=signedStanding(undefined,readHandoffState(r.standing),points);if(standing)standings[r.caseId]=standing;}
   return {state:"ready",rows:listed(),points,places,standings,truncated,unanswered};
  }
  // An older service: the live tickets of each point, then one handoff read for each case not found there.
  const {entries,unread}=await readLiveTickets(points);
  const ask:SignedRow[]=[];
  // A case found in a queue is known even when another queue could not be read; "not sent" is only said when every queue was read.
  for(const r of rows){
   const where=signedPlacement(r.caseId,entries);
   if(where.kind!=="notSent"||!unread)places[r.caseId]=where;
   if(where.kind!=="notSent")standings[r.caseId]=signedStanding(where,null,points);else ask.push(r);
  }
  // No live ticket found for the case: the service says whether the patient is held (and for what), queued under another case, or in no queue.
  const settle=(r:SignedRow,state:HandoffState|null)=>{const standing=signedStanding(places[r.caseId],state,points);if(standing)standings[r.caseId]=standing;};
  const first=ask.slice(0,HANDOFF_ROWS);
  await Promise.all(Array.from({length:Math.min(HANDOFF_READS,first.length)},async()=>{
   for(let r=first.shift();r;r=first.shift())settle(r,await readCaseHandoff(r.patientId,r.caseId));
  }));
  for(const r of ask.slice(HANDOFF_ROWS))settle(r,null);
  // A patient the doctor has finished with still reads as signed in triage. There is nothing left to do for them here, so they are not
  // listed, counted or offered for sending.
  return {state:"ready",rows:listed(),points,places,standings,truncated,unanswered};
 }catch{return {state:"failed"};}
}

/** What the nurse saved on one triage case, as the service returns it (contract operation readTriageAssessment), reduced by the web service to what this screen shows. */
export type RecordedAssessment={caseId:string;patientId:string;stage:string;revision:number;signed:boolean;arrivalReason:string|null;narrative:string|null;addenda:string[];
 declinedMeasurements:{code:string;reason:string}[];observations:RecordedObservation[]};
/**
 * Reads the recorded assessment of one case. "unreadable" is never the same as an empty record: the screen says the record could not be
 * read and offers to try again. An answer for another case is unreadable too.
 */
export async function readRecordedAssessment(patientId:string,caseId:string):Promise<{state:"ready";record:RecordedAssessment}|{state:"unreadable"}>{
 try{
  const r=await get(caseUrl(patientId,caseId,"assessment"));
  if(r.status!==200)return {state:"unreadable"};
  const b=await r.json() as RecordedAssessment;
  if(!b||b.caseId!==caseId.toLowerCase()||!Array.isArray(b.observations)||!Array.isArray(b.declinedMeasurements)||!Array.isArray(b.addenda))return {state:"unreadable"};
  return {state:"ready",record:b};
 }catch{return {state:"unreadable"};}
}
